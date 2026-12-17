import assert from "node:assert/strict";

export async function verifyPyramidModifiers(page) {
  const result=await page.evaluate(async()=>{
    const t=window.__roTest,initial=t.make("knight"),account=structuredClone(t.Pt()),achievements=t.achievements();
    const flags={...t.An,bank:1,bossUp:1,totem:1,caster:1,revenge:1};
    let w;
    const prepare=async snapshot=>{
      t.close();
      await t.start(snapshot?t.st(initial.id):t.make("knight"),snapshot,flags,"pyramid");
      w=t.getWorld();await w.world3d.whenReady();w.god=true;w.bossArena=true;
      w.events.onDrop=()=>{w.state="playing";};
      w.walk.updateFlow(w.player.x,w.player.y);
    };
    const round=n=>Math.round(n*1e8)/1e8;
    const clock=enemy=>{
      const brain=w.bossBrains.get(enemy);
      return {ready:brain.ready.map(n=>round(Math.max(0,n))),gcd:round(Math.max(0,brain.gcd)),
        busy:round(Math.max(0,enemy.busyUntil-w.time)),hitGrace:round(Math.max(0,t.getSpecialHitUntil(enemy)-w.time))};
    };
    const state=()=>{
      const boss=w.bosses.find(e=>e.def.id==="ghostring");
      return {minute:w.t3.minute,mvp:w.t3.mvp,
        totems:w.t3.totems.filter(({e})=>!e.dead).map(({e,next})=>({hp:e.hp,maxHp:e.maxHp,next:round(next)})),
        casters:w.t3.casters.filter(e=>!e.dead).map(e=>({hp:e.hp,maxHp:e.maxHp,damage:e.damage,x:round(e.x),y:round(e.y),clock:clock(e)})),
        boss:{hp:boss.hp,damage:boss.damage,speed:boss.speedMult,revenge:round(boss.revUntil),totem:round(boss.totUntil),clock:clock(boss)}};
    };
    try{
      await prepare();
      w.time=120.1;w.t3.turns();
      const totem=w.t3.totems[0].e,caster=w.t3.casters[0];caster.hp=1234;
      const boss=w.spawnBoss("ghostring",w.player.x+40,w.player.y),brain=w.bossBrains.get(boss);
      const base={damage:boss.damage,speed:boss.speedMult};
      w.t3.avenge(boss,false);w.t3.pulse(totem);w.forceKill(totem);w.t3.update(.3,true);
      brain.ready=brain.skills.map(skill=>skill.cd/brain.cadence-1);brain.gcd=.8;
      boss.busyUntil=w.time+brain.skills.at(-1).run(w,boss,{aim:()=>({x:w.player.x,y:w.player.y}),rnd:()=>.25});
      for(let i=0;i<30;i++)w.tick(.05);
      const before=state(),snapshot=JSON.parse(JSON.stringify(w.snapshot()));
      await prepare(snapshot);
      const resumed=state();w.t3.update(.3,true);const afterUpdate=state();
      const until=Math.max(...w.bosses.map(e=>Math.max(e.revUntil,e.totUntil)))+.4;
      while(w.time<until)w.tick(.05);
      const restored=w.bosses.find(e=>e.def.id==="ghostring");
      const expired={damage:restored.damage,speed:restored.speedMult,revenge:restored.revUntil,totem:restored.totUntil};

      const legacy=structuredClone(snapshot);delete legacy.pyramidModifiers;
      legacy.bosses.forEach(e=>delete e.combat);
      await prepare(legacy);w.t3.update(.3,true);
      const legacyCounts={minute:w.t3.minute,totems:w.t3.totems.length,casters:w.t3.casters.length};
      w.time=600;w.nextBoss=w.script.bosses.length;
      const mvp=w.spawnBoss("osiris",w.player.x+100,w.player.y);
      w.t3.update(.3,true);w.forceKill(mvp);
      const finished=JSON.parse(JSON.stringify(w.snapshot())),stopped=[];
      for(const old of [false,true]){
        const saved=structuredClone(finished);if(old)delete saved.pyramidModifiers;
        await prepare(saved);w.t3.update(.3,true);
        stopped.push({old,mvp:w.t3.mvp,totems:w.t3.totems.length,casters:w.t3.casters.length});
      }

      await prepare();w.time=61.1;w.t3.turns();
      w.t3.totems[0].e.hp=7777;w.t3.totems[0].next=w.time+2;
      w.spawnBoss("ghostring",w.player.x+40,w.player.y);
      const due=w.t3.totems[0].next,pulseSave=JSON.parse(JSON.stringify(w.snapshot()));
      await prepare(pulseSave);
      const pulses=[],pulse=w.t3.pulse.bind(w.t3);
      w.t3.pulse=e=>{pulses.push(w.time);pulse(e);};
      const pulseDeadline=w.t3.totems[0].next;
      for(let i=0;i<36;i++)w.tick(.05);
      const early=pulses.length;
      for(let i=0;i<10;i++)w.tick(.05);
      const pulseResult={due,pulseDeadline,early,pulses,hp:w.t3.totems[0].e.hp};

      t.close();
      const repeat=t.make("knight"),previous=t.stage("goblin_throne").bosses.at(-1).id;
      repeat.mvpsDefeated=[previous,"osiris"];repeat.stagesCleared=["pyramid"];t.io(repeat);
      const gate=t.Ym(repeat,t.We.findIndex(stage=>stage.id==="pyramid"),370);
      await t.start(repeat,undefined,flags,"pyramid");w=t.getWorld();await w.world3d.whenReady();
      w.walk.updateFlow(w.player.x,w.player.y);w.time=61.1;w.t3.turns();
      const reentry={unlocked:gate.unlocked,closed:gate.closed,mvp:w.t3.mvp,totems:w.t3.totems.length};
      return {before,resumed,afterUpdate,base,expired,legacyCounts,stopped,pulseResult,reentry};
    }finally{
      t.close();t.hideGameover();t.io(initial);t.Yo(account);t.saveAchievements(achievements);
    }
  });
  assert.equal(result.before.casters[0].hp,1234);
  assert.ok(result.before.boss.clock.busy>0&&result.before.boss.clock.hitGrace>0);
  assert.deepEqual(result.resumed,result.before);
  assert.deepEqual(result.afterUpdate.totems,[]);
  assert.equal(result.afterUpdate.casters.length,1);
  assert.equal(result.afterUpdate.casters[0].hp,1234);
  assert.equal(result.expired.damage,result.base.damage);
  assert.equal(result.expired.speed,result.base.speed);
  assert.equal(result.expired.revenge,0);assert.equal(result.expired.totem,0);
  assert.deepEqual(result.legacyCounts,{minute:2,totems:0,casters:0});
  for(const phase of result.stopped){assert.ok(phase.mvp);assert.equal(phase.totems,0);assert.equal(phase.casters,0);}
  assert.equal(result.pulseResult.pulseDeadline,result.pulseResult.due);
  assert.equal(result.pulseResult.early,0);
  assert.equal(result.pulseResult.pulses.length,1);
  assert.ok(result.pulseResult.pulses[0]>=result.pulseResult.due&&result.pulseResult.pulses[0]<result.pulseResult.due+.3);
  assert.equal(result.pulseResult.hp,7777);
  assert.deepEqual(result.reentry,{unlocked:true,closed:false,mvp:false,totems:1});
  return result;
}
