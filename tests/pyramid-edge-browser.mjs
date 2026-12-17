import assert from "node:assert/strict";

export async function verifyPyramidEdges(page) {
  const victory = await page.evaluate(async () => {
    const t=window.__roTest,c=t.make("knight");
    const character=structuredClone(c),account=structuredClone(t.Pt()),achievements=t.achievements();
    try {
      await t.start(c,undefined,{...t.An,bank:1},"pyramid");
      let w=t.getWorld();
      await w.world3d.whenReady();
      w.god=true;w.bossArena=true;w.nextBoss=w.script.bosses.length;
      w.events.onDrop=()=>{w.state="playing";};
      const [x,y]=w.walk.nearestWalkable(w.player.x+300,w.player.y);
      w.forceKill(w.spawnBoss("osiris",x,y));
      for(let i=0;i<80;i++)w.tick(.05);
      const deadline=w.closeAt,remaining=w.closeAt-w.time,resumes=[];
      for(let i=0;i<3;i++){
        const snapshot=JSON.parse(JSON.stringify(w.snapshot()));
        t.close();
        await t.start(t.st(c.id),snapshot,{...t.An,bank:1},"pyramid");
        w=t.getWorld();await w.world3d.whenReady();w.god=true;
        w.events.onDrop=()=>{w.state="playing";};
        resumes.push({saved:snapshot.closeAt,restored:w.closeAt,lootUntil:w.lootUntil,time:w.time});
        for(let j=0;j<20;j++)w.tick(.05);
      }
      for(let i=0;i<400&&w.state!=="over";i++)w.tick(.05);
      const saved=t.st(c.id),credited=JSON.stringify({account:t.Pt(),character:saved,achievements:t.achievements()});
      t.settle(true);
      return {deadline,remaining,resumes,finishTime:w.time,state:w.state,wins:saved.record.wins,
        settledOnce:credited===JSON.stringify({account:t.Pt(),character:t.st(c.id),achievements:t.achievements()})};
    }finally{
      t.close();t.hideGameover();
      t.io(character);t.Yo(account);t.saveAchievements(achievements);
    }
  });
  assert.ok(victory.remaining>10&&victory.remaining<12);
  for(const resume of victory.resumes){
    assert.equal(resume.saved,victory.deadline);
    assert.equal(resume.restored,victory.deadline);
    assert.equal(resume.lootUntil,victory.deadline);
  }
  assert.equal(victory.state,"over");
  assert.ok(victory.finishTime>=victory.deadline&&victory.finishTime<victory.deadline+.1);
  assert.equal(victory.wins,1);
  assert.ok(victory.settledOnce);
  if(await page.locator("#npc-dialog").isVisible())await page.locator("#npc-options button").last().click();

  const hardMode=await page.evaluate(async()=>{
    const t=window.__roTest,ids=["ghostring","deviling","osiris"],normal={};
    t.close();
    await t.start(t.make("knight"),undefined,{...t.An,bank:1},"pyramid");
    let w=t.getWorld();await w.world3d.whenReady();
    for(const id of ids){
      const boss=w.spawnBoss(id,w.player.x-40,w.player.y);
      normal[id]={skills:w.bossBrain(boss).skills.length,hp:boss.maxHp,damage:boss.damage};
    }
    t.close();
    await t.start(t.make("knight"),undefined,{...t.An,bank:1,bossUp:1},"pyramid");
    w=t.getWorld();await w.world3d.whenReady();
    w.god=true;w.bossArena=true;
    w.events.onDrop=()=>{w.state="playing";};
    const hits=[];
    let nativeImpacts=0;
    const addFx=w.addFx;
    w.addFx=function(effect,...args){
      if(effect.view?.children?.some(sprite=>sprite.sheet?.id==="fx_pyramid_blackbubble"))nativeImpacts++;
      return addFx.call(this,effect,...args);
    };
    w.hurtPlayer=(damage,boss,pure)=>hits.push({id:boss?.def.id,damage,pure,maxHp:w.stats.maxHp});
    const results=[];
    for(const id of ids){
      const [x,y]=w.walk.nearestWalkable(w.player.x-40,w.player.y);
      const boss=w.spawnBoss(id,x,y),brain=w.bossBrain(boss),extra=brain.skills.at(-1);
      w.bossBrains.delete(boss);
      const before=hits.length;
      const beforeEffects=nativeImpacts;
      boss.busyUntil=w.time+extra.run(w,boss,{aim:()=>({x:w.player.x,y:w.player.y}),rnd:()=>.25});
      for(let i=0;i<100;i++)w.tick(.05);
      const delivered=hits.slice(before).filter(hit=>hit.id===id&&hit.pure);
      extra.run(w,boss,{aim:()=>({x:w.player.x,y:w.player.y}),rnd:()=>.25});
      w.forceKill(boss);
      const afterKill=hits.length;
      for(let i=0;i<100;i++)w.tick(.05);
      w.renderWorld();
      results.push({id,normal:normal[id],skills:brain.skills.length,hp:boss.maxHp,damage:boss.damage,
        name:t.translate(extra.name),delivered,nativeImpacts:nativeImpacts-beforeEffects,canceledAfterDeath:hits.length===afterKill});
    }
    // Leave native impact frames and subsequent ring warnings visible together.
    const [x,y]=w.walk.nearestWalkable(w.player.x-40,w.player.y);
    const osiris=w.spawnBoss("osiris",x,y),skill=w.bossBrain(osiris).skills.at(-1);
    w.bossBrains.delete(osiris);
    skill.run(w,osiris,{aim:()=>({x:w.player.x,y:w.player.y}),rnd:()=>.25});
    for(let i=0;i<36;i++)w.tick(.05);
    w.renderWorld();
    return {enabled:w.t3Boss,maxHp:w.stats.maxHp,language:document.documentElement.lang,results};
  });
  assert.ok(hardMode.enabled);
  for(const boss of hardMode.results){
    assert.equal(boss.normal.skills,{ghostring:3,deviling:3,osiris:6}[boss.id]);
    assert.equal(boss.skills,boss.normal.skills+1);
    assert.ok(boss.hp>boss.normal.hp&&boss.damage>boss.normal.damage);
    assert.ok(boss.delivered.length>0,`${boss.id} enhanced attack never hit the target fixture`);
    assert.ok(boss.nativeImpacts>0,`${boss.id} did not render its native client impact`);
    assert.ok(boss.delivered.every(hit=>Math.abs(hit.damage-hit.maxHp*.3)<1e-8));
    assert.ok(boss.canceledAfterDeath,`${boss.id} attack continued after death`);
    if(hardMode.language==="zh-TW")assert.equal(boss.name,{ghostring:"墓穴迴響",deviling:"暗影之翼",osiris:"墓穴環陣"}[boss.id]);
  }
  return {victory,hardMode};
}
