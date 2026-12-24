import test from "node:test";
import assert from "node:assert/strict";
import { cardGachaPool, drawCard, looseCards } from "../ro-survivors-frontend-2026-12-02/standalone-card-gacha.js";

const ids = [4001, 4002, 4003, 4146, 4147, 4196, 94147, 94148];
const definitions = Object.fromEntries(ids.map(id => [id, {id}]));
const pool = cardGachaPool(definitions);

function fixture(cards, kafra = 1_000_000) {
  const stash = {
    cards, inventory:[{cards:[4001,94147]}], kafra, zeny:900_000, prizeEnd:{94147:123456},
  };
  const writes = [];
  const options = {
    definitions, pool, readStash: () => stash, random: () => 0,
    saveStash: next => { writes.push(next); return true; },
  };
  return {
    stash, writes,
    draw: (payment, overrides) => drawCard(new Map(payment), {...options, ...overrides}),
  };
}

test("equal odds for all non-prize cards, including festival, world boss and shop cards", () => {
  assert.deepEqual(pool, [4001, 4002, 4003, 4146, 4147, 4196]);
  for (const [i, id] of pool.entries()) {
    for (const fraction of [0, .999]) {
      const {draw, writes} = fixture({4001:40});
      assert.equal(draw([[4001,40]], {random: () => (i + fraction) / pool.length}), id);
      assert.deepEqual(writes[0].cards, {[id]:1});
    }
  }
});

test("arena prizes and expired cards cannot pay for the draw, unlike regular Baphomet", () => {
  const cards = {4147:40, 94147:40, 94148:40, 99999:40};
  assert.deepEqual(looseCards(cards, definitions), [[4147,40]]);
  const {draw, writes} = fixture(cards);
  for (const id of [94147,94148,99999]) {
    assert.equal(draw([[id,40]]), null);
    assert.equal(draw([[4147,39],[id,1]]), null);
    assert.equal(draw([[4147,20],[id,20]]), null);
  }
  assert.equal(writes.length, 0);
  assert.equal(draw([[4147,40]]), 4001);
  assert.deepEqual(writes[0].cards, {4001:1, 94147:40, 94148:40, 99999:40});
});

test("one draw spends 40 loose cards and 500,000 Kafra Points, preserving gear, Zeny and prizes", () => {
  const {draw, writes, stash} = fixture({4001:38,4002:2,4147:3,94147:1},500_000);
  const before = structuredClone(stash);
  assert.equal(draw([[4001,38],[4002,2]], {random: () => .75}), 4147);
  assert.deepEqual(stash, before);
  assert.deepEqual(writes, [{...before, kafra:0, cards:{4147:4,94147:1}}]);
});

test("only exactly 40 cards can be exchanged and equipped cards cannot cover a shortfall", () => {
  const {draw, writes, stash} = fixture({4001:100,4002:40},5_000_000);
  for (const n of [0, 41, 1.5, -2, "9", NaN]) {
    assert.equal(draw([[4001,n],[4002,40-n]]), null);
  }
  for (const n of [0,1,10,19,20,21,29,30,39,41,60,80]) assert.equal(draw([[4001,n]]), null);
  stash.cards[4001] = 39;
  assert.equal(draw([[4001,40]]), null);
  assert.deepEqual(writes, []);
});

test("no pity or tier adjustment across successive draws, including rewards matching payment", () => {
  let stash = {cards:{4001:400},kafra:5_000_000};
  const options = { definitions, pool, random: () => 0, readStash: () => stash,
    saveStash: next => { stash = next; return true; } };
  for (let i=0; i<10; i++) assert.equal(drawCard(new Map([[4001,40]]), options), 4001);
  assert.deepEqual(stash, {cards:{4001:10},kafra:0});
});

test("80 cards and enough points still buy only one draw per confirmation", () => {
  const {draw, writes} = fixture({4001:80});
  let rolls = 0;
  const random = () => { rolls++; return .75; };
  assert.equal(draw([[4001,80]],{random}), null);
  assert.equal(draw([[4001,40]],{random}), 4147);
  assert.equal(rolls,1);
  assert.equal(writes.length,1);
  assert.equal(writes[0].kafra,500_000);
  assert.deepEqual(writes[0].cards,{4001:40,4147:1});
});

test("check the current Kafra balance before rolling", () => {
  const {draw, writes, stash} = fixture({4001:40});
  const random = () => assert.fail("insufficient points should not roll");
  for (const points of [undefined, null, -1, 499_999, NaN, Infinity, "1000000", 500000.5]) {
    stash.kafra = points;
    assert.equal(draw([[4001,40]], {random}),null);
  }
  assert.deepEqual(writes,[]);
});

test("neither a bad roll nor a failed save consumes any points or cards", () => {
  const {draw, stash, writes} = fixture({4001:40});
  const before = structuredClone(stash);
  assert.equal(draw([[4001,40]], {random: () => 1}),null);
  assert.equal(draw([[4001,40]], {saveStash: () => false}),null);
  assert.deepEqual(writes,[]);
  assert.deepEqual(stash,before);
});
