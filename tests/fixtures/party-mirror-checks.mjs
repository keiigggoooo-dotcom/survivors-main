import assert from "node:assert/strict";

// Mirror Image in a real three-client party. A member who is not the host casts it:
// every client shows the clone, the host steers monsters to it in place of that
// member, and the member's own game, which takes the hits aimed at them, puts those
// hits on the clone instead of on the player.
export async function runPartyMirrorChecks(people, hostOf, report) {
  const host = await hostOf(people);
  const caster = people.find(person => person !== host), other = people.find(person => person !== host && person !== caster);
  const casterMid = await caster.page.evaluate(() => window.__partyTest.world().coop.me);
  try {
    const decoy = await caster.page.evaluate(() => {
      const w = window.__partyTest.world();
      window.__mirrorFixture = { nearestEnemy: w.nearestEnemy, weapons: w.weapons.slice(), slots: w.slots.slice(), hp: w.hp, god: w.god };
      // The cast only needs a monster nearby; party mobs come and go with the host.
      w.nearestEnemy = () => ({ x: w.player.x + 50, y: w.player.y, def: {} });
      w.addWeapon("mirror_image");
      if (!w.weapons.at(-1).fire(w)) return null;
      const d = w.player.mirrorDecoy;
      return { x: d.x, y: d.y, hp: d.hp };
    });
    assert.ok(decoy, "a party member can cast Mirror Image");

    for (const person of [host, other]) await person.page.waitForFunction(({ mid, x, y }) => {
      const d = window.__partyTest.world().coop.mates.get(mid)?.avatar.mirrorDecoy;
      return !!d && !d.dead && Math.abs(d.x - x) < 2 && Math.abs(d.y - y) < 2;
    }, { mid: casterMid, x: decoy.x, y: decoy.y });
    report.partyMirrorShown = true;

    const steering = await host.page.evaluate(mid => {
      const w = window.__partyTest.world(), avatar = w.coop.mates.get(mid).avatar, d = avatar.mirrorDecoy;
      // The earlier checks leave everyone on one spot: make the caster the one each
      // monster picks, so the check is about what it chases in the caster's place.
      const x = w.player.x, allies = w.coop.allies;
      w.player.x += 5000;
      w.coop.allies = () => [avatar];
      try {
        const mob = { x: avatar.x + 4, y: avatar.y + 4, def: { boss: false } }, boss = { ...mob, def: { boss: true } };
        const target = w.chaseTarget(mob);
        return { mobChasesClone: target === d, stillCountsAsMember: mob.netTo === mid, bossChasesMember: w.chaseTarget(boss) === avatar };
      } finally {
        w.player.x = x;
        w.coop.allies = allies;
      }
    }, casterMid);
    assert.deepEqual(steering, { mobChasesClone: true, stillCountsAsMember: true, bossChasesMember: true });
    report.partyMirrorSteering = steering;

    const hit = await caster.page.evaluate(() => {
      const w = window.__partyTest.world(), d = w.player.mirrorDecoy;
      w.god = false;
      const hp = w.hp, before = d.hp;
      const e = w.spawnEnemy("lunatic", 1, false, { x: d.x, y: d.y });
      Object.assign(e, { netMine: true, netX: d.x, netY: d.y, netAge: 0, netVx: 0, netVy: 0, attackCd: 0, busyUntil: 0 });
      w.followHost(e, 0.05);
      const result = { playerHp: [hp, w.hp], cloneHp: [before, d.hp], damage: e.damage };
      e.removed = true;
      w.enemies.splice(w.enemies.indexOf(e), 1);
      e.view.destroy({ children: true });
      return result;
    });
    assert.equal(hit.playerHp[1], hit.playerHp[0], "the member is not hit while the clone stands in");
    assert.ok(hit.cloneHp[1] < hit.cloneHp[0], "the clone takes the hit");
    report.partyMirrorHit = hit;

    await caster.page.evaluate(() => window.__partyTest.world().player.mirrorDecoy.hit(1e9));
    for (const person of [host, other])
      await person.page.waitForFunction(mid => !window.__partyTest.world().coop.mates.get(mid).avatar.mirrorDecoy, casterMid);
    report.partyMirrorEnds = true;
    console.log("Three-client Mirror Image passed: shown to all, host steers mobs to it, hits land on the clone");
  } finally {
    await caster.page.evaluate(() => {
      const w = window.__partyTest.world(), old = window.__mirrorFixture;
      if (!old) return;
      if (w.player.mirrorDecoy) w.player.mirrorDecoy.hit(1e9);
      w.nearestEnemy = old.nearestEnemy; w.weapons.length = 0; w.weapons.push(...old.weapons); w.slots.length = 0; w.slots.push(...old.slots); w.hp = old.hp; w.god = old.god;
      delete window.__mirrorFixture;
    });
  }
}
