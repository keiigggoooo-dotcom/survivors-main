import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {join,dirname} from "node:path";
import {tmpdir} from "node:os";
import {createGuildWar} from "../server/guild-war.mjs";
import {createWarCombat,prepareCombat,train,warSkillDamageMultiplier} from "../server/guild-war-combat.mjs";
import {defaults} from "../server/guild-war-settings.mjs";
import {ADVANCED_SKILL_EFFECT_EXPECTATIONS} from "./advanced-skill-effect-expectations.mjs";
import {profiles} from "../server/guild-war-data.mjs";
import {WAR_PROTOCOL,freshBuild as newBuild,warBaseStats,equipWeapon,warStats,CENTER,METAL_HP,WAR_MONSTERS,WAR_ACTIONS,WAR_WEAPONS,WAR_TALENTS,WAR_JOBS} from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rules.js";
import {advancedDamageScale,isAdvancedSkill} from "../ro-survivors-frontend-2026-12-02/standalone-advanced-skills.js";
import {levelHand,addLevel,chestHand,addChest} from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-rolls.js";

// Keep the combat reference values independent of the character used to join.
const freshBuild=job=>newBuild(job,{level:60,stats:warBaseStats(30)});
const soldier=()=>({...freshBuild("swordsman"),skills:["bash","magnum","endure","hp_recovery"]});
const user=(seat,guild=seat)=>({guild,seat,name:guild,emblem:1});
const hero=job=>({name:"test",look:{job,gender:"f"}});
function battle(t,{file,initial=defaults}={}){
  let at=0,roll=.5,arena,players;
  const start=()=>arena=createGuildWar({now:()=>at,random:()=>typeof roll==="function"?roll():roll,file,initial,
    combatFactory(context){players=context.players;return createWarCombat(context);}});
  start();
  t.after(()=>{arena.close();if(file)rmSync(dirname(file),{recursive:true,force:true});});
  function enter(seat,job="swordsman",build=soldier(),guild=seat,reconnect=false){
    const joined=arena.join(user(seat,guild),hero(job),build,arena.start,reconnect);
    assert.ok(joined.id,joined.error);
    let seq=0;
    const send=(fields={})=>arena.control(joined.id,{t:"native",life:joined.spawn[6],seq:++seq,...fields});
    send();
    return {...joined,send,cast:(skill,q,extra={})=>send({actions:[{skill,target:q?.id,life:q?.spawn[6],...extra}]}),
      hp:()=>arena.tick().entities.find(row=>row[0]===joined.id)[3]};
  }
  return {enter,place:(id,x,y)=>Object.assign(players.get(id),{x,y}),get arena(){return arena;},tick:()=>arena.tick(),time:n=>{at=n;},roll:n=>{roll=n;},
    restart:patch=>{arena.close();if(patch)patch();start();}};
}
function journal(){
  const dir=mkdtempSync(join(tmpdir(),"siege-engine-"));
  return join(dir,"match.json");
}

function advancedAttacker(g,id,seat="a"){
  const talent=id+".mastery",{job,branch}=WAR_TALENTS[talent];
  return g.enter(seat,job,{...freshBuild(job),skills:[id],spec:branch,
    advancedJob:WAR_JOBS[job].advancements.f,talents:{[talent]:1}});
}
for(const [id,skill] of Object.entries(ADVANCED_SKILL_EFFECT_EXPECTATIONS)){
  const seconds=skill.stun??skill.primaryStun;
  if(!seconds)continue;
  test(id+" uses the native stun at 30 VIT and blocks movement and actions until expiry",t=>{
    const g=battle(t),a=advancedAttacker(g,id),b=g.enter("b"),c=g.enter("c");
    g.time(2500);
    a.cast(id,b);
    const frame=g.tick(),deadline=2500+Math.round(seconds*700);
    const victim=frame.entities.find(row=>row[0]===b.id);
    assert.equal(victim[11],deadline);
    assert.equal(frame.events.find(e=>e.kind==="control"&&e.to===b.id)?.stun,(deadline-2500)/1000);
    if(skill.primaryStun){
      assert.ok(frame.events.some(e=>e.kind==="hurt"&&e.to===c.id));
      assert.equal(frame.entities.find(row=>row[0]===c.id)[11],undefined);
    }
    const move={x:victim[1]+3,y:victim[2],actions:[{skill:"atk_sword"},{skill:"endure"}]};
    g.time(deadline-1);
    assert.deepEqual(b.send(move).cooldowns,{});
    assert.equal(g.tick().entities.find(row=>row[0]===b.id)[1],victim[1]);
    g.time(deadline);
    const {cooldowns}=b.send(move);
    assert.ok(cooldowns.basic>deadline&&cooldowns.endure>deadline);
    const row=g.tick().entities.find(row=>row[0]===b.id);
    assert.equal(row[1],move.x);
    assert.equal(row[11],undefined);
  });
}
test("VIT from a card counts once and a shorter stun or reconnect cannot erase the deadline",t=>{
  const file=journal(),g=battle(t,{file});
  const a=advancedAttacker(g,"advanced_glacier_fist"),c=advancedAttacker(g,"advanced_spiral","c");
  const build={...soldier(),cards:[4212]},b=g.enter("b","swordsman",build);
  g.time(2500);a.cast("advanced_glacier_fist",b);
  const deadline=2500+952; // 1.4 seconds at 30 base VIT + 2 from the accessory.
  assert.equal(g.tick().entities.find(row=>row[0]===b.id)[11],deadline);
  g.time(2600);c.cast("advanced_spiral",b);
  assert.equal(g.tick().entities.find(row=>row[0]===b.id)[11],deadline);
  g.restart();
  const back=g.enter("b","swordsman",build,"b",true);
  assert.equal(back.spawn[11],deadline);
  assert.deepEqual(back.cast("endure").cooldowns,{});
  g.time(deadline);
  assert.ok(back.cast("endure").cooldowns.endure>deadline);
});
test("stun duration talents apply before defender VIT and a blocked hit never stuns",t=>{
  const g=battle(t);
  const talents={"taekwon.1.heel_dmg":5,"taekwon.1.kihop":2,"taekwon.1.heel_cd":3,"taekwon.1.concussion":3};
  const a=g.enter("a","taekwon",{...freshBuild("taekwon"),skills:["heel_drop"],talents}),b=g.enter("b");
  g.time(2500);a.cast("heel_drop",b);
  assert.equal(g.tick().entities.find(row=>row[0]===b.id)[11],2500+1435); // (1.15 + 0.9) * 70%
  g.time(15000);g.roll(0);a.cast("heel_drop",b);
  const frame=g.tick();
  assert.ok(frame.events.some(e=>e.kind==="miss"&&e.to===b.id));
  assert.equal(frame.entities.find(row=>row[0]===b.id)[11],undefined);
});
test("a skill-specific stun chance uses its selected talent rank, not the defender's VIT",t=>{
  const talents={"swordsman.0.bash_dmg":5,"swordsman.0.shout_weaken":5,"swordsman.0.fatal_blow":3};
  for(const [roll,ms] of [[.14,700],[.16,0]]){
    const g=battle(t),a=g.enter("a","swordsman",{...soldier(),talents}),b=g.enter("b");
    g.time(2500);g.roll(roll);a.cast("bash",b);
    const frame=g.tick();
    assert.ok(frame.events.some(e=>e.kind==="hurt"&&e.to===b.id));
    assert.equal(frame.entities.find(row=>row[0]===b.id)[11],ms?2500+ms:undefined);
  }
});

test("all siege actions and issued basics have a finite combat profile and deterministic upgrade path",()=>{
  for(const id of [...Object.keys(WAR_ACTIONS),...Object.values(WAR_WEAPONS).map(w=>w.attack)]){
    const a=profiles[id];
    assert.ok(a.cd>0&&a.reach>=0&&a.damage>=0&&a.count>0,id);
    const kit=[id],levels={},loot={};
    for(let i=0;i<20;i++){
      const [card]=levelHand(931,i,kit,levels);
      assert.equal(card.id,id);
      assert.ok(card.upgrade.amount>0);
      addLevel(levels,card);
      const hand=chestHand(827,i,kit,loot);
      assert.equal(hand.length,3);
      assert.ok(hand.every(c=>Number.isFinite(c.value)));
      addChest(loot,hand[i%3]);
    }
  }
});
test("forged hit totals, healing, defense receipts and arbitrary rank/cooldown cannot change authoritative results",t=>{
  function run(tamper){
    const game=battle(t),a=game.enter("a"),b=game.enter("b");
    game.time(2300);
    const mixed=tamper?{hits:[[b.id,99999,1],[0,100000,0]],heal:9999,receipts:[[1,0]],support:[{src:"heal",heal:500}]}:{};
    a.send(mixed);
    assert.equal(b.hp(),b.spawn[3]);
    const reply=a.cast("bash",b,tamper?{damage:1e9,level:100,cd:0,crit:true,radius:99999}:{});
    b.send(mixed);
    const frame=game.tick();
    assert.ok(frame.entities[1][3]<b.spawn[3]);
    assert.equal(frame.hp,METAL_HP);
    assert.equal(frame.entities[0][3],a.spawn[3]);
    assert.equal(frame.events.filter(e=>e.kind==="hurt").length,1);
    assert.deepEqual(frame.events.find(e=>e.kind==="cast").cast.slice(0,2),["bash",1]);
    return {frame,reply};
  }
  assert.deepEqual(run(true),run(false));
});

test("a single skill has one server deadline across repeated packets, rejoin, build changes and restart",t=>{
  const file=journal(),g=battle(t,{file});
  let a=g.enter("a"),b=g.enter("b");g.time(2500);
  const deadline=a.cast("bash",b).cooldowns.bash;
  assert.ok(deadline>2500);
  for(let i=0;i<8;i++)a.cast("bash",b);
  assert.equal(g.tick().events.filter(e=>e.kind==="hurt").length,1);
  g.arena.leave(a.id);
  const other=soldier();other.gear.garment=1;
  a=g.enter("a","swordsman",other);
  assert.equal(a.progress.cooldowns.bash,deadline);
  a.cast("bash",b);
  assert.equal(g.tick().events.length,0);
  g.restart();
  a=g.enter("a","swordsman",other,"a",true);
  b=g.enter("b","swordsman",soldier(),"b",true);
  g.time(deadline-1);a.cast("bash",b);
  assert.equal(g.tick().events.length,0);
  g.time(deadline);a.cast("bash",b);
  assert.equal(g.tick().events.filter(e=>e.kind==="hurt").length,1);
});
test("server applies PvP setting, armor, shield, evasion and active Endure before the first frame",t=>{
  function damage({shield=0,endure=false,roll=.5,pvp=10}={}){
    const g=battle(t,{initial:{...defaults,pvp}}),a=g.enter("a");
    const kit=soldier();kit.gear.shield=shield;
    const b=g.enter("b","swordsman",kit);
    g.time(2500);
    if(endure)b.cast("endure");
    g.roll(roll);a.cast("bash",b);
    return b.spawn[3]-b.hp();
  }
  assert.equal(damage({pvp:0}),0);
  assert.equal(damage(),Math.round((defaults.pvpBurst-6)*.94*80/93));
  assert.ok(damage({shield:1})>damage());
  assert.ok(damage({endure:true})<damage());
  assert.equal(damage({roll:.05}),0);
  assert.ok(damage({roll:.12})>0);
  assert.equal(damage({roll:.12,shield:1}),0);
});
test("siege scales only second-job attacks, including original advanced exceptions, up to ten cards",()=>{
  for(const job of Object.values(WAR_JOBS)){
    for(const id of job.skills){
      const advanced=isAdvancedSkill(id);
      const second=job.base&&!WAR_JOBS[job.base].skills.includes(id);
      for(const [rank,normal,promoted] of [[1,1.05,1.10],[2,1.07,1.14],[11,1.25,1.50],[21,1.25,1.50]]){
        const expected=!profiles[id].damage||!second?1:advanced?advancedDamageScale(id)*promoted:normal;
        assert.ok(Math.abs(warSkillDamageMultiplier(id,rank)-expected)<1e-10,id+" rank "+rank);
      }
    }
  }
  assert.equal(warSkillDamageMultiplier("atk_sword",11),1);
  assert.equal(warSkillDamageMultiplier("advanced_acid_bomb"),1.2*1.1);
  assert.equal(warSkillDamageMultiplier("advanced_sphere_mine"),1.1);
});

test("a cooldown card boosts only its own siege attack, without changing PK damage or healing",()=>{
  const job="alchemist",skill="acid_terror",acid="advanced_acid_bomb",heal="advanced_slim_pitcher";
  const build={...freshBuild(job),spec:0,secondarySpec:2,advancedJob:"creator",skills:[skill,acid,heal],
    talents:{"alchemist.0.s1":1,"advanced_acid_bomb.mastery":1,"advanced_slim_pitcher.mastery":1}};
  const kit=[WAR_WEAPONS[build.gear.weapon].attack,...build.skills];
  let seed=0,choice=-1;
  for(;seed<100;seed++){
    choice=levelHand(seed,0,kit,{}).findIndex(c=>c.id===skill&&c.upgrade.aspect==="cd");
    if(choice>=0)break;
  }
  assert.ok(choice>=0);
  function run(siege){
    const stats=warStats(job,build);
    const p={id:1,guild:1,look:{job},build,skills:build.skills,stats,mhp:stats.mhp,hp:100,
      picks:[],rollSeed:seed,ready:true,x:0,y:0,fields:{}};
    prepareCombat(p,0,true);
    assert.ok(train(p,2,0,choice));
    const hits=[];
    const combat=createWarCombat({siege,players:new Map([[p.id,p]]),targets:()=>[{id:2,hp:99999,x:10,y:0}],
      level:()=>2,random:()=>.5,record(){},strike:(_,id,amount)=>{hits.push(amount);return amount;}});
    for(const id of build.skills)combat.cast(p,id,null,1000);
    return {hits,healed:p.hp-100,cooldowns:p.cooldowns};
  }
  const pk=run(undefined),war=run(true);
  const melee=(1+.045*((134+90)/15.46)**2)*1.25;
  const hybrid=(1+.045*((134+120+190)/15.46)**2)*1.25;
  // Isolated Acid Terror has the shared adjustment in both modes.
  const raw=[46.8*melee*1.03*1.8844,52*hybrid*1.03*1.08];
  assert.deepEqual(pk.hits,raw.map(Math.round));
  assert.deepEqual(war.hits,[Math.round(raw[0]*1.07),Math.round(raw[1]*1.2*1.10)]);
  assert.deepEqual(war.cooldowns,pk.cooldowns);
  assert.equal(war.healed,pk.healed);
  assert.ok(Math.abs(war.healed-warStats(job,build).mhp*.12*1.08)<1e-9);
});

test("Spiral Pierce still respects the PvP burst cap after its siege bonuses",t=>{
  const g=battle(t,{initial:{...defaults,pvp:10,pvpBurst:200}});
  const knight=g.enter("a","knight",{...freshBuild("knight"),advancedJob:"lord_knight",spec:1,
    talents:{"advanced_spiral.mastery":1},skills:["advanced_spiral"]});
  const target=g.enter("b");
  g.time(2500);
  knight.cast("advanced_spiral",target);
  assert.equal(target.spawn[3]-target.hp(),Math.round((200-6)*.94*80/93));
});

// Record raw strikes before the target's defence and the per-player burst cap.
// The server aggregates the six segments of a combo into one such strike.
function castHits(siege,job,skill,positions){
  const build=freshBuild(job),stats=warStats(job,build);
  // Even when the strike recorder skips defence, on-hit stuns need the target's VIT.
  function player(id,x,y){
    const attacker=id===1,hp=attacker?stats.mhp:99999;
    const seat={id,guild:attacker?1:2,look:{job},build,skills:attacker?[skill]:[],stats,mhp:hp,hp,
      picks:[],ready:true,x,y,fields:{}};
    prepareCombat(seat,0,true);
    return seat;
  }
  const p=player(1,0,0),enemies=positions.map(([x,y],i)=>player(i+2,x,y));
  const players=new Map([p,...enemies].map(q=>[q.id,q])),hits=[];
  const combat=createWarCombat({siege,players,targets:()=>enemies,level:()=>1,
    random:()=>.5,record(){},strike:(_,id,amount)=>{hits.push([id,amount]);return amount;}});
  combat.cast(p,skill,2,1000);
  return hits;
}

for(const siege of [false,true]){
  const mode=siege?"Guild war":"PK arena";
  const expected=(job,skill,damage)=>{
    const s=warStats(job,freshBuild(job));
    const power=s.attack+(profiles[skill].school==="melee"?90:120);
    const scale=siege?warSkillDamageMultiplier(skill):1;
    return Math.round(damage*(1+.045*(power/15.46)**2)*1.25*(1+(s.damageMult??0))*scale);
  };
  test(mode+" applies isolated, crowded and poison damage once per victim",()=>{
    const spiral=damage=>expected("knight","advanced_spiral",18*5*damage);
    assert.deepEqual(castHits(siege,"knight","advanced_spiral",[[80,0],[261,0]]),[[2,spiral(2.14511)]]);
    // Outside the caster's reach but within 180 of the primary target.
    assert.deepEqual(castHits(siege,"knight","advanced_spiral",[[80,0],[260,0]]),[[2,spiral(1.9501)]]);
    assert.deepEqual(castHits(siege,"knight","brandish_spear",[[80,0]]),
      [[2,expected("knight","brandish_spear",59.8*3.6456)]]);
    assert.deepEqual(castHits(siege,"assassin","venom_dust",[[80,0]]),
      [[2,expected("assassin","venom_dust",15.6*6*1.6695)]]);
  });
  test(mode+" keeps Bowling Bash collisions behind the main target and inside the lane",()=>{
    const hit=d=>expected("knight","bowling_bash",119.6*d);
    assert.deepEqual(castHits(siege,"knight","bowling_bash",[[80,0]]),[[2,hit(2.4967)]]);
    // One at the lane's far corner, then one in front and two outside the lane.
    const hits=castHits(siege,"knight","bowling_bash",[[0,80],[40,300],[0,50],[41,300],[0,301]]);
    assert.deepEqual(hits,[[2,hit(2.4967+(2.036-2.4967)/4)],
      [3,hit((2.4967+2.036)/2*.6*1.75)]]);
  });
  test(mode+" distinguishes piercing hits and scales only the Chain Crush finisher",()=>{
    const shot=scale=>expected("hunter","advanced_sharpshot",74*scale);
    assert.deepEqual(castHits(siege,"hunter","advanced_sharpshot",[[90,0],[50,0]]),
      [[2,shot(1.505)],[3,shot(5.6474)]]);
    assert.deepEqual(castHits(siege,"monk","advanced_chain_crush",[[70,0]]),
      [[2,expected("monk","advanced_chain_crush",17*(5+1.8*5.9208))]]);
  });
}

test("Martyr pays 5% HP once, keeps the original base and gets the advanced rank bonus",t=>{
  const g=battle(t,{initial:{...defaults,pvp:10}});
  const paladin=g.enter("a","crusader",{...freshBuild("crusader"),advancedJob:"paladin",spec:0,
    talents:{"advanced_martyr.mastery":1},skills:["advanced_martyr"]});
  const target=g.enter("b"),nearby=g.enter("c");
  g.time(2500);
  paladin.cast("advanced_martyr",target);
  const spent=paladin.spawn[3]*.05;
  // Shown HP is rounded up.
  assert.equal(paladin.spawn[3]-paladin.hp(),Math.floor(spent));
  // The standard crusader has 132 ATK and 30 STR. Mastery and card rank are independent.
  const melee=(1+.045*((132+3*30)/15.46)**2)*1.25;
  const raw=Math.round((78+spent*2)*melee*1.08*1.10);
  assert.equal(target.spawn[3]-target.hp(),Math.round((raw*.1-6)*.94*80/93));
  assert.ok(nearby.hp()<nearby.spawn[3]);
});
test("assassin siege crit doubles the base, LUK and accessory only while a katar is equipped",t=>{
  function damage(attack,roll){
    // Use full damage so armor doesn't round both dagger hits down to 1 HP.
    const g=battle(t,{initial:{...defaults,pvp:100}}),kit=freshBuild("assassin");
    equipWeapon(kit,Object.values(WAR_WEAPONS).findIndex(w=>w.attack===attack));
    const a=g.enter("a","assassin",kit),b=g.enter("b");
    g.time(2500);
    g.roll(roll);
    a.cast(attack,b);
    return b.spawn[3]-b.hp();
  }
  // 3% + 30 LUK * 0.3% + 8% from the badge. Rolls straddle each threshold.
  for(const [attack,chance] of [["atk_dagger",.2],["atk_katar",.4]]){
    const regular=damage(attack,chance+.0001);
    assert.ok(regular>0 && damage(attack,chance-.0001)>regular*1.5,attack);
  }
});
test("same-guild healing, regeneration and cooldown use server time and never heal an enemy",t=>{
  const g=battle(t),a=g.enter("a"),b=g.enter("b");
  const priest=g.enter("c","acolyte",{...freshBuild("acolyte"),skills:["heal","blessing"]},"b");
  g.time(2500);a.cast("bash",b);b.cast("bash",a);
  const before=b.hp(),enemy=a.hp();
  b.send({heal:99999,receipts:[[1,0]]});
  assert.equal(b.hp(),before);
  priest.cast("heal");
  const after=b.hp();
  assert.ok(after>before&&after<b.spawn[3]);
  assert.ok(a.hp()<=enemy);
  priest.cast("heal");
  assert.equal(b.hp(),after);
  g.time(3500);
  assert.equal(b.hp(),after+7);
  g.time(100000);assert.equal(b.hp(),b.spawn[3]);
});
test("no cross-map, allied, protected, unlearned or stale-life damage and no multi-hit from repeated targets",t=>{
  const g=battle(t),a=g.enter("a"),b=g.enter("b"),ally=g.enter("c","swordsman",soldier(),"a");
  a.cast("bash",b);
  assert.equal(b.hp(),b.spawn[3]);
  g.time(2400);
  a.cast("meteor_storm",b);
  a.cast("bash",b,{life:0});
  a.cast("atk_bow",b);
  a.cast("bash",null,{target:0,life:0});
  assert.equal(g.tick().hp,METAL_HP);
  a.send({actions:Array(8).fill({skill:"magnum",target:b.id,life:1})});
  const frame=g.tick();
  assert.equal(frame.events.filter(e=>e.kind==="hurt").length,1);
  assert.equal(ally.hp(),ally.spawn[3]);
  g.roll(.99);const far=g.enter("far");
  g.time(5000);far.cast("bash",a);
  assert.equal(a.hp(),a.spawn[3]);
});
test("a target out of reach passes the skill to the nearest enemy, a target in reach keeps it",t=>{
  const g=battle(t),a=g.enter("a"),near=g.enter("b"),far=g.enter("c");
  g.time(2500);
  g.place(near.id,1000,1000);g.place(a.id,1040,1000);g.place(far.id,1100,1000);
  a.cast("bash",far);
  assert.ok(far.hp()<far.spawn[3]);
  assert.equal(near.hp(),near.spawn[3]);
  g.time(9000);
  g.place(far.id,1700,1000);
  const hp=far.hp();
  a.cast("bash",far);
  assert.equal(far.hp(),hp);
  assert.ok(near.hp()<near.spawn[3]);
});
test("a skill saved for the metal is not cast from too far away, heals and basic attacks still are",t=>{
  const g=battle(t),a=g.enter("a"),near=g.enter("b"),priest=g.enter("d","priest",freshBuild("priest"),"a");
  g.time(2500);
  const metal={target:0,life:g.tick().epoch};
  g.place(a.id,CENTER.x+400,CENTER.y);g.place(near.id,CENTER.x+430,CENTER.y);g.place(priest.id,CENTER.x+400,CENTER.y+20);
  const wait=a.cast("bash",null,metal);
  assert.equal(near.hp(),near.spawn[3]);
  assert.equal(wait.cooldowns.bash,undefined,"the skill stays ready");
  assert.ok(wait.reach.bash>0&&wait.reach.bash<400);
  assert.equal(wait.reach.endure,undefined,"buffs never wait");
  assert.equal(priest.cast("heal",null,metal).reach.heal,undefined);
  a.cast("atk_sword",null,metal);
  assert.ok(near.hp()<near.spawn[3],"the basic attack hits whoever stands close");
  const before=g.tick().hp;
  g.place(a.id,CENTER.x+50,CENTER.y);
  a.cast("bash",null,metal);
  assert.ok(g.tick().hp<before);
});
test("real monster contact uses server range, defense and attack timer without a host victim report",t=>{
  const file=journal(),g=battle(t,{file});
  g.enter("a");
  const snapshot=JSON.parse(readFileSync(file));
  // A fresh deterministic gate is chosen by the engine at the first tick.
  const gate=[64.5*32,37.5*32];
  g.restart(()=>writeFileSync(file,JSON.stringify(snapshot)));
  const game=g,p=game.enter("a","swordsman",soldier(),"a",true);
  game.place(p.id,...gate);
  const mob=game.tick().entities.find(q=>q[0]<0);
  assert.deepEqual(mob.slice(1,3),gate);
  game.time(2500);
  const hit=game.tick().events.find(e=>e.kind==="hurt");
  assert.equal(hit.from,mob[0]);
  assert.ok(hit.amount>0&&hit.amount<WAR_MONSTERS.orc_warrior.damage);
  const hp=p.hp();
  p.send({mobs:[[mob[0],mob[1],mob[2],0,p.id]],receipts:[[1,0]]});
  assert.equal(p.hp(),hp);
  p.cast("bash",null,{target:mob[0]});
  assert.ok(game.tick().entities.find(q=>q[0]===mob[0])[3]<mob[3]);
});

test("a real lethal cast awards one kill immediately without defender confirmation or replay",t=>{
  const g=battle(t,{initial:{...defaults,pvp:100}}),a=g.enter("a"),b=g.enter("b");
  // One attacker cannot burst down a full life, so the guild strikes together.
  const allies=Array.from({length:7},(_,i)=>g.enter("ally"+i,"swordsman",soldier(),"a"));
  g.time(2500);
  a.cast("bash",b);
  b.send({heal:1e6,receipts:[[1,0]],actions:[{skill:"endure"}]});
  for(const ally of allies)ally.cast("bash",b);
  const frame=g.tick();
  const victim=frame.entities.find(row=>row[0]===b.id);
  assert.equal(victim[3],0);
  assert.ok(victim[5]>frame.at);
  assert.equal(frame.events.filter(e=>e.kind==="kill").length,1);
  assert.equal(g.arena.rank().find(row=>row.id==="a").kills,1);
});

test("two High Orc shields reflect exactly once, including when the attacker claims immunity",t=>{
  const g=battle(t,{initial:{...defaults,pvp:50}}),kit={...soldier(),cards:[4322]};
  const a=g.enter("a","swordsman",kit),b=g.enter("b","swordsman",kit);
  g.time(2500);
  a.cast("magnum",b,{immune:true});
  const injuries=g.tick().events.filter(e=>e.kind==="hurt");
  assert.deepEqual(injuries.map(e=>[e.from,e.to]),[[a.id,b.id],[b.id,a.id]]);
  assert.ok(injuries[1].amount<injuries[0].amount);
  assert.ok(a.hp()<a.spawn[3]&&b.hp()<b.spawn[3]);
});

test("the Sphinx cards raise physical hits and soften them, but leave magic alone",t=>{
  // The low PvP rate keeps the target alive, and the high cap leaves every hit whole.
  function hurt({job="swordsman",skill="sword_dance",own=[],cards=[]}={}){
    const g=battle(t,{initial:{...defaults,pvp:20,pvpBurst:3000}});
    const a=g.enter("a",job,{...freshBuild(job),skills:[skill],cards:own});
    const b=g.enter("b","swordsman",{...soldier(),cards});
    g.roll(()=>.5);
    g.time(2500);
    a.cast(skill,b);
    return g.tick().events.filter(e=>e.kind==="hurt"&&e.from===a.id).reduce((n,e)=>n+e.amount,0);
  }
  const magic={job:"mage",skill:"firebolt"}, plain=hurt(), spell=hurt(magic);
  assert.ok(plain>0&&spell>0);
  const near=(value,factor)=>assert.ok(Math.abs(value-factor)<.03,JSON.stringify([value,factor]));
  near(hurt({own:[4104]})/plain,1.06);
  near(hurt({cards:[4138]})/plain,.9);
  assert.equal(hurt({...magic,cards:[4138]}),spell);
  assert.equal(hurt({...magic,own:[4104]}),spell);
  // Pasana: 1 armor against everything, and 20% less from fire skills of either kind.
  const ice={job:"mage",skill:"coldbolt"}, cold=hurt(ice), blast=hurt({skill:"magnum"});
  const guarded=hurt({...ice,cards:[4099]})/cold;
  assert.ok(guarded>.95&&guarded<=1,guarded);
  near(hurt({...magic,cards:[4099]})/spell,guarded*.8);
  near(hurt({skill:"magnum",cards:[4099]})/blast,guarded*.8);
  // Marduk reduces both kinds. The VIT on the same card changes HP only.
  for(const rate of [hurt({cards:[4112]})/plain,hurt({...magic,cards:[4112]})/spell])assert.ok(Math.abs(rate-.97)<.01,rate);
});

test("the dragon cards ward and resist magic from players, and raise the two wizard fire spells",t=>{
  const wizard={spec:0,talents:{"wizard.0.s1":1}};
  const caster=(job,skill,cards=[])=>({...freshBuild(job),...job==="wizard"?wizard:{},skills:[skill],cards});
  // One hit on a target wearing `cards`. Only draw number `lucky` comes out as `low`.
  // The low PvP rate keeps the target alive, so its HP never caps the hit.
  function duel(cards,{job="mage",skill="firebolt",own,lucky=-1,low=.5,pvp=10,pvpBurst=defaults.pvpBurst}={}){
    const g=battle(t,{initial:{...defaults,pvp,pvpBurst}});
    const a=g.enter("a",job,caster(job,skill,own)),c=g.enter("c",job,caster(job,skill,own));
    const b=g.enter("b","swordsman",{...soldier(),cards});
    const hit=(from,at)=>{
      g.time(at);
      from.cast(skill,b);
      const events=g.tick().events;
      return {hurt:events.filter(e=>e.kind==="hurt"&&e.from===from.id).reduce((n,e)=>n+e.amount,0),
        miss:events.some(e=>e.kind==="miss"&&e.to===b.id)};
    };
    let n=0;
    g.roll(()=>n++===lucky?low:.5);
    return {first:hit(a,2500),later:at=>hit(c,at)};
  }
  const plain=duel([]).first.hurt,resisted=duel([4386]).first.hurt;
  assert.ok(plain>0);
  assert.ok(Math.abs(resisted/plain-.9)<.02,JSON.stringify({plain,resisted}));
  // A melee hit is not magic.
  const melee={job:"swordsman",skill:"bash"};
  assert.equal(duel([4386],melee).first.hurt,duel([],melee).first.hurt);
  // The only draw that turns a hit into a miss just for the card's wearer is the card's own.
  const draws=(card,low,options)=>Array.from({length:14},(_,lucky)=>lucky).filter(lucky=>
    duel([card],{...options,lucky,low}).first.miss&&!duel([],{...options,lucky,low}).first.miss);
  const [ward]=draws(4386,.049),[spell]=draws(4384,.079);
  assert.ok(ward>=0&&spell>=0);
  assert.deepEqual([draws(4386,.05),draws(4384,.08),draws(4386,.049,melee),draws(4384,.079,melee)],[[],[],[],[]]);
  // Detardeurus stops the next caster too for two seconds. Hydrolancer stops one hit.
  assert.equal(duel([4386],{lucky:ward,low:.049}).later(4400).miss,true);
  assert.equal(duel([4386],{lucky:ward,low:.049}).later(4600).miss,false);
  assert.equal(duel([4384],{lucky:spell,low:.079}).later(4400).miss,false);
  // Meteor Storm hits the default cap at 10%. Halve the rate so neither the cap nor the target's HP hides its 8% bonus.
  for(const [skill,factor] of [["meteor_storm",1.08],["firebolt",1]]){
    const fire=own=>duel([],{job:"wizard",skill,own,pvp:5,pvpBurst:1000}).first.hurt;
    assert.ok(Math.abs(fire([4380])/fire([])-factor)<.01,skill);
  }
});

test("Phendark's card drains 1% of melee hits on players, not ranged hits or the Emperium",t=>{
  function drain(card,skill,target){
    const g=battle(t,{initial:{...defaults,pvp:50}}),build={...soldier(),cards:card?[4329]:[]};
    const a=g.enter("a","swordsman",build),b=g.enter("b");
    g.time(2500);
    // The drain needs missing HP.
    b.cast("bash",a);
    g.tick();
    if(target==="metal")a.send({actions:[{skill,target:0}]});
    else a.cast(skill,b);
    const events=g.tick().events;
    const hurt=events.filter(e=>e.kind==="hurt"&&e.from===a.id).reduce((n,e)=>n+e.amount,0);
    return {hurt,heals:events.filter(e=>e.src==="phendark").map(e=>[e.to===a.id,e.amount/hurt])};
  }
  const melee=drain(true,"bash");
  assert.ok(melee.hurt>0);
  assert.equal(melee.heals.length,1);
  assert.ok(melee.heals[0][0]&&Math.abs(melee.heals[0][1]-.01)<.002,JSON.stringify(melee));
  assert.deepEqual(drain(false,"bash").heals,[]);
  assert.deepEqual(drain(true,"bash","metal").heals,[]);
});

test("the abbey cards raise damage on players and shorten stuns",t=>{
  function cast(skill,own=[],worn=[],job="mage"){
    const g=battle(t,{initial:{...defaults,pvp:60}});
    const a=g.enter("a",job,{...freshBuild(job),skills:[skill],cards:own}),b=g.enter("b","swordsman",{...soldier(),cards:worn});
    g.time(2500);
    a.cast(skill,b);
    const events=g.tick().events;
    return {hurt:events.filter(e=>e.kind==="hurt"&&e.to===b.id).reduce((n,e)=>n+e.amount,0),stun:events.find(e=>e.kind==="control"&&e.to===b.id)?.stun};
  }
  for(const [card,skill,factor,job] of [[4441,"firebolt",1.06],[4441,"bash",1,"swordsman"],[4438,"soul_strike",1.15],[4438,"firebolt",1],
    [4435,"firebolt",1.03],[4436,"soul_strike",1.05]]){
    const plain=cast(skill,[],[],job).hurt,boosted=cast(skill,[card],[],job).hurt;
    assert.ok(plain>0&&Math.abs(boosted/plain-factor)<.012,JSON.stringify({card,skill,plain,boosted}));
  }
  const stun=[[],[4439]].map(worn=>cast("frost_diver",[],worn).stun);
  assert.ok(stun[0]>0);
  assert.ok(Math.abs(stun[1]/stun[0]-.7)<1e-9);
});

test("a healing field uses server ticks and does not grant its effect to an enemy",t=>{
  const g=battle(t),a=g.enter("a"),b=g.enter("b");
  const ally=g.enter("c","acolyte",{...freshBuild("acolyte"),skills:["aqua_benedicta"]},"b");
  g.time(2500);
  a.cast("bash",b);
  ally.cast("aqua_benedicta");
  const before=b.hp();
  g.time(3499);
  assert.equal(g.tick().events.some(e=>e.src==="aqua_benedicta"),false);
  g.time(3500);
  const effects=g.tick().events.filter(e=>e.src==="aqua_benedicta");
  assert.deepEqual(effects.map(e=>e.to),[b.id]);
  assert.ok(b.hp()>before+7);
  g.time(9500);
  g.tick();
  g.time(10500);
  assert.equal(g.tick().events.some(e=>e.src==="aqua_benedicta"),false);
});

test("only the credited owner can redeem food, once, with a server-calculated amount",t=>{
  const file=journal(),g=battle(t,{file});
  g.enter("a");
  g.enter("b");
  g.arena.save();
  const snapshot=JSON.parse(readFileSync(file));
  for(const [id,seat] of snapshot.seats){
    seat.hp=100;
    if(id==="a")seat.food[-42]=true;
  }
  g.restart(()=>writeFileSync(file,JSON.stringify(snapshot)));
  const a=g.enter("a","swordsman",soldier(),"a",true),b=g.enter("b","swordsman",soldier(),"b",true);
  g.arena.collect(b.id,[],[-42]);
  g.arena.collect(a.id,[],[-1,{id:-42,amount:9999}]);
  assert.equal(b.hp(),100);
  assert.equal(a.hp(),100);
  g.arena.collect(a.id,[],[-42,-42]);
  const expected=Math.ceil(100+g.arena.roster().find(row=>row.id===a.id).mhp*.15*1.6);
  assert.equal(a.hp(),expected);
  g.arena.collect(a.id,[],[-42]);
  assert.equal(a.hp(),expected);
});

test("a seat can select each earned upgrade once and its cooldown bonus survives a restart",t=>{
  const file=journal(),g=battle(t,{file});
  const start=g.enter("a");
  assert.equal(g.arena.upgrade(start.id,0,0),false);
  assert.equal(g.arena.upgrade(start.id,0,0,"bash"),false);
  const snapshot=JSON.parse(readFileSync(file));
  const seat=snapshot.seats[0][1];
  snapshot.round.level=2;
  let choice=-1;
  for(let seed=0;seed<100&&choice<0;seed++){
    seat.rollSeed=seed;
    choice=levelHand(seed,0,start.progress.kit,{}).findIndex(c=>c.id==="bash"&&c.upgrade.aspect==="cd");
  }
  assert.ok(choice>=0);
  g.restart(()=>writeFileSync(file,JSON.stringify(snapshot)));
  let a=g.enter("a","swordsman",soldier(),"a",true);
  assert.equal(g.arena.upgrade(a.id,1,choice),false);
  assert.equal(g.arena.upgrade(a.id,0,3),false);
  assert.ok(g.arena.upgrade(a.id,0,choice));
  assert.ok(g.arena.upgrade(a.id,0,choice));
  assert.equal(g.arena.upgrade(a.id,0,(choice+1)%3),false);
  assert.equal(g.arena.upgrade(a.id,1,choice),false);
  g.restart();
  a=g.enter("a","swordsman",soldier(),"a",true);
  const b=g.enter("b");
  assert.deepEqual(a.progress.training,[choice]);
  g.time(2500);
  const enhanced=a.cast("bash",b).cooldowns.bash;
  assert.ok(enhanced>2500&&enhanced<b.cast("bash",a).cooldowns.bash);
});

test("an attack on the Emperium uses the server basic power, current epoch and server cooldown",t=>{
  const file=journal(),g=battle(t,{file});
  g.enter("a");
  const snapshot=JSON.parse(readFileSync(file));
  g.restart(()=>writeFileSync(file,JSON.stringify(snapshot)));
  const a=g.enter("a","swordsman",soldier(),"a",true);
  g.place(a.id,CENTER.x,CENTER.y+52);
  const attack=life=>a.cast("atk_sword",null,{target:0,life,damage:1e9});
  attack(1);
  assert.equal(g.tick().hp,METAL_HP);
  const until=attack(0).cooldowns.basic;
  const loss=METAL_HP-g.tick().hp;
  assert.ok(loss>0&&loss<100);
  g.time(until-1);attack(0);
  assert.equal(g.tick().hp,METAL_HP-loss);
  g.time(until);attack(0);
  assert.equal(g.tick().hp,METAL_HP-loss*2);
});

test("the level 20 deity must match an equipped skill or the issued basic and cannot be changed",t=>{
  const file=journal(),g=battle(t,{file});
  g.enter("a");
  const snapshot=JSON.parse(readFileSync(file));
  snapshot.round.level=20;
  g.restart(()=>writeFileSync(file,JSON.stringify(snapshot)));
  const a=g.enter("a","swordsman",soldier(),"a",true);
  assert.equal(g.arena.upgrade(a.id,null,null,"atk_bow"),false);
  assert.equal(g.arena.upgrade(a.id,null,null,"atk_sword"),true);
  assert.equal(g.arena.upgrade(a.id,null,null,"bash"),false);
  assert.equal(g.arena.progression(a.id).deity,"atk_sword");
});

test("the live socket replies with private timers and ignores client combat results",{timeout:10000},async t=>{
  const {createPartyServer}=await import("../server/party-server.mjs");
  const {WebSocket}=await import("ws");
  const {on,once}=await import("node:events");
  const {randomUUID}=await import("node:crypto");
  const tokens=new Map();
  let at=0;
  const arena=createGuildWar({now:()=>at,random:()=>.5,initial:{...defaults,pvp:10}});
  const server=createPartyServer({guildWar:{arena,redeem:token=>tokens.get(token)}});
  const url=await server.listen();
  t.after(()=>server.close());
  async function enter(name){
    const token=randomUUID();
    tokens.set(token,user(name));
    const ws=new WebSocket(url.replace("http:","ws:")+"/guild-war/socket",{origin:"http://localhost:8214"});
    const messages=on(ws,"message");
    async function read(type,filter=()=>true){
      for(;;){
        const {value:[data]}=await messages.next();
        const packet=JSON.parse(data);
        assert.notEqual(packet.t,"error",packet.error);
        if(type===packet.t&&filter(packet))return packet;
      }
    }
    await once(ws,"open");
    const send=packet=>ws.send(JSON.stringify(packet));
    send({t:"join",v:WAR_PROTOCOL,token,start:0,profile:hero("swordsman"),build:soldier()});
    const {me,spawn}=await read("welcome");
    let seq=0;
    const frame=fields=>send({t:"native",seq:++seq,life:spawn[6],...fields});
    frame({});
    await read("frame",p=>p.entities.some(row=>row[0]===me&&row[8]));
    return {me,frame,read,spawn};
  }
  const a=await enter("a"),b=await enter("b");
  at=2500;
  const attack=()=>a.frame({actions:[{skill:"bash",target:b.me,life:b.spawn[6],cd:0,damage:1e8}],hits:[[0,1e9,0]]});
  attack();
  const first=await a.read("timers");
  assert.ok(first.cooldowns.bash>at);
  attack();
  assert.deepEqual(await a.read("timers"),first);
  b.frame({heal:1e6,receipts:[[1,0]],evade:true});
  const state=await b.read("frame",p=>p.events.some(e=>e.kind==="hurt"));
  assert.equal(state.events.filter(e=>e.kind==="hurt").length,1);
  assert.equal(state.hp,METAL_HP);
  assert.equal(state.entities.find(row=>row[0]===b.me)[3],b.spawn[3]-Math.round((defaults.pvpBurst-6)*.94*80/93));
  assert.equal(state.cooldowns,undefined);
  assert.equal(state.progress,undefined);
});

test("an evaded attack cannot trigger a stun and only an equipped card can speed up a basic",t=>{
  const g=battle(t);
  const a=g.enter("a","swordsman",{...soldier(),cards:[4017,4142]}),b=g.enter("b");
  g.time(2500);g.roll(0);
  const fast=a.cast("atk_sword",b).cooldowns.basic;
  const events=g.tick().events;
  assert.ok(events.some(e=>e.kind==="miss"&&e.to===b.id));
  assert.ok(!events.some(e=>e.kind==="hurt"||e.kind==="control"));
  const normal=b.cast("atk_sword",a,{basicAttackSpeed:100,haste:100}).cooldowns.basic;
  assert.ok(fast>2500&&normal>fast);
});

test("Taekwon kicks, Star Gladiator and Soul Linker skills carry their 6x damage bonus (Warmth of the Sun and New Moon Kick 8x) into the siege",()=>{
  // Unscaled damage of each skill, with the 1.3 second-job floor or the cooldown scale of the inherited kicks.
  const base={tornado_kick:24*1.5,heel_drop:30*1.5,roundhouse:22*1.5,warmth_sun:16*1.3,solar_burst:50*1.3,
    full_moon_kick:42*1.3*1.3,new_moon_kick:55*1.3*1.3,falling_star:24*1.3,esma:18*1.3,estin:26*1.3,estun:28*1.3};
  for(const [id,damage] of Object.entries(base)){
    const bonus=["warmth_sun","new_moon_kick"].includes(id)?8:6;
    assert.ok(Math.abs(profiles[id].damage-damage*bonus)<1e-5,id);
  }
});

for(const siege of [true,false])test((siege?"guild war":"PK")+" Safety Wall lasts until spent and Eternal Wall blocks two more hits",()=>{
  for(const eternal of [false,true]){
    const job="priest",build={...freshBuild(job),skills:["safety_wall"],talents:{"priest.0.s2":1,...eternal?{"priest.0.s2af":1}:{}}};
    const stats=warStats(job,build);
    const p={id:1,guild:1,look:{job},build,skills:build.skills,stats,mhp:stats.mhp,hp:100,
      picks:[],rollSeed:0,ready:true,x:0,y:0,fields:{}};
    prepareCombat(p,0,true);
    const combat=createWarCombat({siege,players:new Map([[p.id,p]]),targets:()=>[],level:()=>1,random:()=>.9,record(){},strike(){}});
    combat.cast(p,"safety_wall",null,1000);
    const hits=eternal?5:3;
    for(let i=0;i<hits;i++)assert.equal(combat.defend(p,500,16000+i,null),0);
    assert.ok(combat.defend(p,500,16000+hits,null)>0);
    combat.cast(p,"safety_wall",null,30000);
    combat.cast(p,"safety_wall",null,60000);
    assert.equal(p.effects.safety_wall.charges,hits,"refresh rather than stack");
  }
});
