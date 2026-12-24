import test from "node:test";
import assert from "node:assert/strict";
import { albumCards, albumProgress } from "../ro-survivors-frontend-2026-12-02/standalone-card-album.js";
import { compareCards, socketCounts } from "../ro-survivors-frontend-2026-12-02/standalone-card-catalog.js";
import { drawCard } from "../ro-survivors-frontend-2026-12-02/standalone-card-gacha.js";

const definitions = Object.fromEntries([4001, 4002, 4147, 94147, 94148].map(id => [id, {id}]));
const score = () => 10;

test("new albums are all gray, and arena variants never count toward the ordinary card", () => {
  const cards = albumCards(definitions, {cards:{}}, new Map(), score);
  assert.deepEqual(albumProgress(cards), {found:0,total:3,percent:0});
  assert.deepEqual(cards.map(card => card.group), ["missing","missing","missing"]);
  const prizes = albumCards(definitions, {cards:{94147:1,94148:1}}, new Map(), score);
  assert.equal(prizes.length, 5);
  assert.equal(albumProgress(prizes).found, 0);
  assert.equal(prizes.find(card => card.id === 4147).group, "missing");
});

test("only current copies count, even when a save contains a historical list", () => {
  const stash = {cards:{4001:0,4002:1},cardCollection:[4001,4002,4147]};
  const album = (...gear) => albumCards(definitions, stash, socketCounts(...gear), score);
  assert.equal(album()[0].group, "missing");
  assert.deepEqual(albumProgress(album()), {found:1,total:3,percent:33.3});
  const gear = [{cards:[4001,4002]}];
  assert.deepEqual(albumProgress(album(gear)), {found:2,total:3,percent:66.7});
  delete stash.cards[4002];
  assert.equal(album(gear)[1].group, "inserted");
  assert.equal(albumProgress(album(gear)).found, 2);
  assert.equal(albumProgress(album()).found, 0);
  stash.cards[4002] = 3;
  assert.equal(albumProgress(album()).found, 1);
});

test("spending the last copies in the gacha grays them out and counts the reward once", () => {
  let stash = {cards:{4001:39,4002:1,4147:1},kafra:500000};
  const album = () => albumCards(definitions, stash, new Map(), score);
  assert.equal(albumProgress(album()).found, 3);
  assert.equal(drawCard(new Map([[4001,39],[4002,1]]), {
    definitions, pool:[4147], readStash:()=>stash, saveStash:next=>{stash=next;return true;},
  }), 4147);
  assert.equal(albumProgress(album()).found, 1);
  assert.deepEqual(album().map(card=>card.group), ["missing","missing","available"]);
  assert.equal(album()[2].quantity, 2);
});

test("count duplicates once and sort by visible quantities", () => {
  const sockets = socketCounts([{cards:[4001,null,4002,4147]}],[{cards:[4147,94148]}],[{cards:[4147]}]);
  const stash = {cards:{4001:2}};
  const cards = albumCards(definitions,stash,sockets,score);
  const spare = cards.find(card=>card.id===4001);
  assert.deepEqual([spare.group,spare.quantity,spare.inserted],["available",2,1]);
  const inserted = cards.filter(card=>card.group==="inserted");
  inserted.sort((a,b)=>compareCards(a,b,{sort:"quantity",direction:-1}));
  assert.deepEqual(inserted.map(card=>card.quantity),[3,1,1]);
  assert.deepEqual(albumProgress(cards), {found:3,total:3,percent:100});
});
