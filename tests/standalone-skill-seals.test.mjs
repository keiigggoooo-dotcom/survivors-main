import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { toggleSkillSeal } from "../ro-survivors-frontend-2026-12-02/standalone-skill-seals.js";

// Exercise the same Deed Point ledger as the Chronicler, including the old perks.
const main = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
const upgrades = main.slice(main.indexOf("const Bi=["),main.indexOf("const bg="));
function chronicler(points, perks = {}, writable = true) {
  let account = { perks, perksOff: [] };
  const scope = {
    iC: () => points, wa: () => structuredClone(account),
    ad(next) { if (!writable) return false; account = next; return true; },
  };
  vm.runInNewContext(upgrades, scope);
  return {
    buy: expected => scope.PI("skill_seal", expected),
    balance: () => scope.kb(account),
    slots: () => scope.Yu(account, "skill_seal"),
    charges: () => scope._I(),
    revive: () => scope.PI("revive"),
  };
}

test("permanent slots share the point balance with roll perks but grant no per-run charges", () => {
  const npc = chronicler(84, { reroll: 1 });
  assert.equal(npc.balance(),81);
  assert.equal(npc.buy(0),true);
  assert.equal(npc.buy(0),false, "a repeated confirmation cannot buy a different slot");
  assert.equal(npc.balance(),71);
  assert.equal(npc.revive(),true);
  assert.equal(npc.buy(1),true);
  assert.equal(npc.balance(),31);
  assert.equal(npc.buy(2),true);
  assert.equal(npc.buy(3),false);
  assert.equal(npc.slots(),3);
  assert.equal(npc.balance(),1);
  assert.equal(npc.charges().reroll,1);
  assert.equal(npc.charges().revive,1);
  assert.equal(Object.hasOwn(npc.charges(),"skill_seal"),false);
});

test("purchases need sufficient points and a successful write and stop at three", () => {
  for (const [rank,spent] of [10,30,60].entries()) {
    const poor = chronicler(spent-1, {skill_seal:rank});
    assert.equal(poor.buy(rank),false);
    assert.equal(poor.slots(),rank);
    const exact = chronicler(spent, {skill_seal:rank});
    assert.equal(exact.buy(rank),true);
    assert.equal(exact.balance(),0);
  }
  const failed = chronicler(50, {}, false);
  assert.equal(failed.buy(0),false);
  assert.equal(failed.balance(),50);
  const capped = chronicler(100,{skill_seal:99});
  assert.equal(capped.slots(),3);
  assert.equal(capped.buy(3),false);
  assert.equal(capped.balance(),40);
});

test("legacy, duplicate, malformed and excess selections cannot add seals", () => {
  const rules = main.slice(main.indexOf("function savedSkillSeals("),main.indexOf("const skillSealTitle"));
  const scope = { we:{a:{},b:{},c:{},d:{},basic:{},potion:{}}, bn:id=>id==="basic" };
  vm.runInNewContext(rules,scope);
  const read = (ids,slots) => Array.from(scope.savedSkillSeals(ids,slots));
  assert.deepEqual(read(undefined,3),[]);
  assert.deepEqual(read("a",1),[]);
  assert.deepEqual(read(["a"],0),[]);
  assert.deepEqual(read(["unknown","basic","potion","a","a",{},"b","c","d"],3),["a","b","c"]);
  assert.deepEqual(read(["a","b"],1),["a"]);
});

test("an unavailable skill can be released after changing gear, but cannot be selected again", () => {
  const state = { selected:["shield_bash","bash","magnum"], capacity:3, available:["bash","magnum","endure"] };
  assert.equal(toggleSkillSeal(state,"endure"),null);
  const selected = toggleSkillSeal(state,"shield_bash");
  assert.deepEqual(selected,["bash","magnum"]);
  assert.equal(toggleSkillSeal({...state,selected},"shield_bash"),null);
  assert.deepEqual(toggleSkillSeal({...state,selected},"endure"),["bash","magnum","endure"]);
});
