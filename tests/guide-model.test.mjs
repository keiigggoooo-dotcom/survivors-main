import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createGuideModel, readGuideModelKey, MODEL_UNAVAILABLE } from "../server/guide-model.mjs";
import { createGuideRag } from "../server/guide-rag.mjs";

const rag = createGuideRag(JSON.parse(await readFile(new URL("../server/guide-corpus.json", import.meta.url))));
const question = "精煉有什麼風險？", result = rag.modelContext({ question });
const source = result.sources.find(source => source.title.startsWith("精煉（"));
const passed = { inScope: true, grounded: true, answersQuestion: true };
const block = (more = {}, from = source) => ({ title: "", text: "失敗時裝備會消失。", items: [], citations: [{ sourceId: from.id, quoteId: "first" }], ...more });
const draft = (...paragraphs) => ({ status: "answered", paragraphs });

// Plays the provider: replies in order, and turns "first" into a real quote id.
function modelWith(replies, options = {}) {
  const calls = [];
  const generate = createGuideModel({ endpoint: "https://model.example/v1/chat/completions", model: "test-ai", apiKey: "server-secret", maxCorrections: 0, ...options,
    async fetcher(url, request) {
      const body = JSON.parse(request.body), input = JSON.parse(body.messages[1].content);
      calls.push({ body, input, headers: request.headers });
      const reply = replies[calls.length - 1];
      if (typeof reply === "function") return reply(request);
      const value = structuredClone(reply);
      for (const { citations } of value.paragraphs ?? []) for (const citation of citations)
        if (citation.quoteId === "first") citation.quoteId = input.evidence.find(item => item.id === citation.sourceId).quotes[0].id;
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(value) } }] });
    } });
  return { calls, generate: (input = {}) => generate({ question, result, ...input }) };
}

test("an answer is written, checked and returned as blocks that point at their Wiki entries", async () => {
  const other = result.sources.find(item => item !== source && item.section !== "save");
  const { generate, calls } = modelWith([draft(block(), block({ title: "**怎麼降低風險**", text: "", items: ["- 先精煉到 +4", "2. 準備備用裝備 [1]"] }, other)), passed]);
  const answer = await generate();
  assert.deepEqual(answer.blocks, [
    { title: "", text: "失敗時裝備會消失。", items: [], sources: [0] },
    { title: "怎麼降低風險", text: "", items: ["先精煉到 +4", "準備備用裝備"], sources: [1] }]);
  assert.deepEqual(answer.sources.map(item => item.id), [source.id, other.id]);
  assert.equal(answer.sources[0].entry, source.entry);
  assert.equal(answer.answer, "失敗時裝備會消失。\n\n怎麼降低風險\n・先精煉到 +4\n・準備備用裝備");
  assert.ok(answer.verified && answer.generation === "ai");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.store, false);
  assert.equal(calls[0].headers.Authorization, "Bearer server-secret");
  assert.ok(!JSON.stringify(answer).includes("server-secret"));
});

test("every quote offered to the model comes from its source, including empty save values", async () => {
  const input = { question: "我的裝備是什麼？", progress: { job: "劍士", level: 15, kafra: 0, equipment: [], pets: [], talents: [] } };
  const context = rag.modelContext(input), save = context.sources[0], { generate, calls } = modelWith([draft(block({}, save)), passed]);
  assert.equal((await generate({ ...input, result: context })).sources[0].id, "save:current");
  for (const { id, quotes } of calls[0].input.evidence) for (const quote of quotes) assert.ok(context.sources.find(item => item.id === id).text.includes(quote.text));
  const facts = calls[0].input.evidence[0].quotes.map(quote => quote.text);
  for (const fact of ['"equipment":[]', '"pets":[]', '"kafra":0']) assert.ok(facts.includes(fact), fact);
});

test("a whole table can be listed and cited in one block", async () => {
  const items = Array.from({ length: 10 }, (_, i) => `+${i + 1}`);
  const { generate, calls } = modelWith([draft(block({ text: "各級如下。", items })), passed]);
  assert.deepEqual((await generate()).blocks[0].items, items);
  assert.equal(calls[0].input.evidence.find(item => item.id === source.id).quotes[0].text, source.text);
  // Every row may have its own quote.
  const citations = Array.from({ length: 10 }, (_, i) => ({ sourceId: source.id, quoteId: calls[0].input.evidence.find(item => item.id === source.id).quotes[i].id }));
  assert.deepEqual((await modelWith([draft(block({ items, citations })), passed]).generate()).blocks[0].sources, [0]);
  await assert.rejects(modelWith([draft(block({ items: Array(13).fill("x") }))]).generate(), { status: 503 });
});

test("advice is asked for, points may be invested, and one off-topic word is corrected", async () => {
  const advice = modelWith([draft(block()), passed]);
  await advice.generate({ question: "獵人該點什麼技能最好" });
  assert.ok(advice.calls.every(call => call.input.advice) && advice.calls[0].input.adviceRule);
  assert.equal((await modelWith([draft(block({ title: "優先投資 STR" })), passed]).generate()).status, "answered");
  assert.equal((await modelWith([draft(block({ title: "股票投資" })), draft(block()), passed], { maxCorrections: 1 }).generate()).status, "answered");
});

test("only a how-to question asks for steps", async () => {
  for (const [text, steps] of [["精煉要怎麼做？", true], ["How do I refine?", true], ["精煉有什麼風險？", false]]) {
    const { generate, calls } = modelWith([draft(block()), passed]);
    await generate({ question: text });
    assert.equal("layout" in calls[0].input, steps, text);
  }
});

test("invented quotes, empty blocks and failed checks never reach the player", async () => {
  await assert.rejects(modelWith([draft(block({ citations: [{ sourceId: source.id, quoteId: "q9-99" }] }))]).generate(), { status: 503 });
  await assert.rejects(modelWith([draft(block({ text: "", items: [] }))]).generate(), { status: 503 });
  await assert.rejects(modelWith([draft()]).generate(), { status: 503 });
  assert.equal((await modelWith([draft(block()), { ...passed, grounded: false }]).generate()).status, "unknown");
  assert.equal((await modelWith([draft(block()), { ...passed, inScope: false }]).generate()).status, "refused");
  // The policy also reads the headings and list items.
  for (const more of [{ title: "修改程式碼" }, { items: ["部署到 GitHub"] }]) assert.equal((await modelWith([draft(block(more))]).generate()).status, "refused");
});

test("one correction is allowed and is checked again", async () => {
  const { generate, calls } = modelWith([draft(block({ text: "保證成功。" })), { ...passed, grounded: false }, draft(block()), passed], { maxCorrections: 1 });
  const answer = await generate();
  assert.equal(answer.blocks[0].text, "失敗時裝備會消失。");
  assert.ok(answer.evidenceCorrected);
  assert.ok(calls[2].input.revision.correction);
  assert.equal(calls.length, 4);
});

test("an author that gives up is asked once more, and the second answer is checked like any other", async () => {
  const unknown = { status: "unknown", paragraphs: [] }, found = modelWith([unknown, draft(block()), passed], { maxCorrections: 1 });
  assert.equal((await found.generate()).status, "answered");
  assert.ok(found.calls[1].input.revision.correction);
  const none = modelWith([unknown, unknown], { maxCorrections: 1 });
  assert.equal((await none.generate()).status, "unknown");
  assert.equal(none.calls.length, 2);
  assert.equal((await modelWith([unknown, draft(block()), { ...passed, grounded: false }], { maxCorrections: 1 }).generate()).status, "unknown");
});

test("a question about a named item's drop rate is not answered with the player's own stat", async () => {
  const ask = "洛奇的指甲掉率多少", { generate, calls } = modelWith([draft(block()), passed]), context = rag.modelContext({ question: ask });
  await generate({ question: ask, result: context }).catch(() => {});
  assert.match(calls[0].input.wording, /每次擊殺/);
});

test("a bare topic reaches the writer and the checker as an introduction", async () => {
  const context = rag.modelContext({ question: "寶石" }), { generate, calls } = modelWith([draft(block({}, context.sources[0])), passed]);
  assert.equal((await generate({ question: "寶石", result: context })).status, "answered");
  for (const { input } of calls) { assert.equal(input.queryIntent.kind, "overview"); assert.equal(input.originalQuestion, "寶石"); }
});

test("with no evidence the model may only sort the question", async () => {
  const input = { question: "晚餐吃什麼", result: rag.modelContext({ question: "晚餐吃什麼" }) };
  assert.equal((await modelWith([{ inScope: false }]).generate(input)).status, "refused");
  assert.equal((await modelWith([{ inScope: true }]).generate(input)).status, "unknown");
});

test("provider failures stay generic and a departed player cancels the request", async () => {
  for (const reply of [() => new Response("secret provider detail", { status: 429 }), () => { throw Error("secret"); }, () => new Response("x".repeat(40000))])
    await assert.rejects(modelWith([reply]).generate(), error => error.status === 503 && error.message === MODEL_UNAVAILABLE);
  const controller = new AbortController();
  const waiting = modelWith([request => new Promise((_, reject) => request.signal.addEventListener("abort", () => reject(request.signal.reason)))]).generate({ signal: controller.signal });
  controller.abort();
  await assert.rejects(waiting, { status: 499 });
});

test("the key file must be private and the endpoint secure", async t => {
  const folder = await mkdtemp(join(tmpdir(), "guide-key-")), file = join(folder, "key");
  t.after(() => rm(folder, { recursive: true }));
  await writeFile(file, "test-key\n", { mode: 0o600 });
  assert.equal(await readGuideModelKey({ file }), "test-key");
  await chmod(file, 0o644);
  await assert.rejects(readGuideModelKey({ file }), /private/);
  for (const endpoint of ["http://model.example/", "https://user:pass@model.example/"]) assert.throws(() => createGuideModel({ endpoint, model: "x" }));
  assert.throws(() => createGuideModel({ endpoint: "https://api.openai.com/v1/chat/completions", model: "x" }), /KEY/);
});
