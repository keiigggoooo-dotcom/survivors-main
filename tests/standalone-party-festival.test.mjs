import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {partyFestivalState,syncPartyFestivalBalls} from "../ro-survivors-frontend-2026-12-02/standalone-party-combat.js";
import {validateBattleData} from "../ro-survivors-frontend-2026-12-02/standalone-party-protocol.js";

const main=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
function extract(start,end){
  assert.equal(main.split(start).length-1,1,`unique start: ${start}`);
  const from=main.indexOf(start),to=main.indexOf(end,from+start.length);
  assert.ok(to>from);return main.slice(from,to);
}
const native=vm.createContext({
  er:false,Be:{},H:{play(){},music(){}},ns:{kill:[]},
  checkpointImportantRun(game){game.checkpoint=Array.from(game.runBalls);},
  jr:{zombie_prisoner:{race:"undead"},rybio:{race:"demon"}},
  sR:{dancing_dragon:0,rice_cake_boy:0,spring_rabbit:0,bacsojin:1,dark_snake_lord:2},
});
vm.runInContext(`class FestivalWorld {
  ${extract("netKill(e){","netZenyDrop(")}
  ${extract("bossDown(e) {","rareBossDown(e){")}
  ${extract("monsterCardExp(enemy) {","reflectHighOrcHit(")}
  ${extract("payKill(e){","replicaDeath(")}
  ${extract("replicaDeath(e){","damageMultiplier(")}
  ${extract("seasonBall(enemy){","\ndropPickup(e,t")}
  ${extract("killEnemy(e,t=!1){","if(e.netPaid=!0,this.t3Revenge")}}
};globalThis.FestivalWorld=FestivalWorld;`,native);

function fixture(){
  const drops=[],game=new native.FestivalWorld();
  Object.assign(game,{
    standaloneParty:{},localStageLoot:true,stageId:"louyang",script:{season:true},
    coop:{replica:true},runBalls:[],bosses:[],kills:0,bossKills:0,killsBy:new Map(),
    mvpsKilled:[],netDead:new Set(),dieSounds:new Map(),player:{dead:false},
    charExp:{kill(){}},stats:{ext:{}},runItems:{deityLevel:()=>false},
    events:{onBosses(){}},zenyPayout(){},rareBossDown(){},
    dropPickup:(...args)=>drops.push(args),
  });
  function enemy(id="bacsojin",group){
    const value={nid:game.bosses.length+1,def:{id,boss:"mvp",...(group?{group}:{})},
      x:100,y:200,sprite:{},setState(state){this.dead=state==="dead";}};
    game.bosses.push(value);return value;
  }
  return {game,drops,enemy};
}
const balls=game=>Array.from(game.runBalls);

test("Undead EXP cards raise each member's own EXP for local and shared kills",()=>{
  for(const shared of [false,true])for(const [id,expected] of [["zombie_prisoner",130],["rybio",120]]){
    const f=fixture(),gained=[];
    Object.assign(f.game,{script:{},charExp:{kill:(level,exp)=>gained.push(Math.round(exp))},
      stats:{ext:{killExpBonus:.2,undeadExp:.1}}});
    const mob=f.enemy(id);
    mob.def={id,level:70,exp:100};
    if(shared)f.game.netKill(mob);else f.game.killEnemy(mob);
    assert.deepEqual(gained,[expected],id);
  }
});

test("a solo festival checkpoint includes the awarded ball",()=>{
  const f=fixture();
  f.game.standaloneParty=null;
  f.game.coop=null;
  f.game.seasonBall(f.enemy());
  assert.deepEqual(f.game.checkpoint,[1]);
});

test("White Lady awards a ball to the host, the local finisher and a remote party member",()=>{
  const people=Array.from({length:3},()=>fixture());
  const host=people[0],finisher=people[1],remote=people[2];
  const boss=host.enemy();boss.setState("dead");host.game.seasonBall(boss);host.game.payKill(boss);
  finisher.game.killEnemy(finisher.enemy());
  remote.game.netKill(remote.enemy());
  assert.deepEqual(people.map(({game})=>balls(game)),[[1],[1],[1]]);
  assert.ok(people.every(({game})=>!game.checkpoint),"party rewards are saved at settlement");
});

test("host death echoes and repeated packets cannot duplicate a festival ball",()=>{
  for(const local of [false,true]){
    const f=fixture(),boss=f.enemy();
    if(local)f.game.killEnemy(boss);
    f.game.netKill(boss);f.game.netKill(boss);
    assert.deepEqual(balls(f.game),[1]);
    assert.equal(f.game.kills,1);
    assert.equal(f.drops.length,1);
  }
});

test("an MVP defeat cues one badge and sound even when the party echoes the killing blow",t=>{
  const play=t.mock.method(native.H,"play");
  for(const local of [false,true]){
    play.mock.resetCalls();
    const {game,enemy}=fixture(),boss=enemy();
    const restart=t.mock.fn();
    game.mvpBadge={restart,update(){return false;}};
    game.shake=()=>{};
    if(local)game.killEnemy(boss);
    else game.netKill(boss);
    assert.equal(game.mvpPending,true);
    game.state="reveal";
    game.renderMvp(.05);
    assert.equal(play.mock.callCount(),0);
    assert.equal(restart.mock.callCount(),0);
    game.state="playing";
    game.renderMvp(.05);
    game.netKill(boss);
    game.renderMvp(.05);
    assert.deepEqual(play.mock.calls.map(call=>call.arguments[0]),["mvp"]);
    assert.equal(restart.mock.callCount(),1);
    assert.equal(game.mvpPending,false);
    assert.equal(game.bossKills,1);
  }
});

test("a broken MVP effect is dropped instead of stopping every later frame",t=>{
  const {game,enemy}=fixture(),boss=enemy();
  native.pE=t.mock.fn();
  t.after(()=>{delete native.pE;});
  const update=t.mock.fn(()=>{throw new TypeError("missing clip");});
  game.shake=()=>{};
  game.mvpBadge={restart(){throw new TypeError("missing clip");},update};
  game.killEnemy(boss);
  game.state="playing";
  for(let frame=0;frame<3;frame++)game.renderMvp(.05);
  assert.equal(native.pE.mock.callCount(),1);
  assert.equal(update.mock.callCount(),0);
  assert.equal(game.mvpPending,false);
  assert.equal(game.mvpBadge,null);
  assert.equal(game.bossKills,1);
});

test("world and dungeon MVP cues wait for the winning player’s private receipt",t=>{
  const play=t.mock.method(native.H,"play");
  for(const mode of ["world","dungeon"])for(const won of [false,true]) {
    const {game,enemy}=fixture(),boss=enemy(mode==="world"?"maya":"phreeoni");
    const restart=t.mock.fn(),shake=t.mock.fn();
    game.mvpBadge={restart,update(){return false;}};
    game.shake=shake;
    const hunt=game.wbRun={mode,over:()=>null,landedLastHit:false};
    game.netKill(boss);
    play.mock.resetCalls();
    game.renderMvp(.05);
    assert.equal(restart.mock.callCount(),0);
    assert.equal(play.mock.callCount(),0);
    assert.equal(shake.mock.callCount(),0);
    hunt.over=()=>"defeated";
    hunt.landedLastHit=won;
    game.renderMvp(.05);
    game.netKill(boss);
    game.renderMvp(.05);
    assert.equal(game.bossKills,1);
    assert.equal(game.mvpPending,false);
    assert.equal(restart.mock.callCount(),Number(won));
    assert.equal(shake.mock.callCount(),Number(won));
    assert.deepEqual(play.mock.calls.map(c=>c.arguments[0]),won?["mvp"]:[]);
  }
});

test("the paired festival bosses award one ball only after both deaths",()=>{
  const f=fixture(),a=f.enemy("rice_cake_boy","pair"),b=f.enemy("spring_rabbit","pair");
  f.game.netKill(a);assert.deepEqual(balls(f.game),[]);
  f.game.netKill(b);f.game.netKill(a);f.game.netKill(b);
  assert.deepEqual(balls(f.game),[0]);
});

test("reconnecting replicas catch up even without a boss entity, without duplicating repeated snapshots",()=>{
  const f=fixture(),ledger=[0,0,0,0,0,1,2];
  syncPartyFestivalBalls(f.game,ledger);
  syncPartyFestivalBalls(f.game,ledger);
  syncPartyFestivalBalls(f.game,[0]);
  assert.deepEqual(balls(f.game),ledger);
  const snapshot=partyFestivalState(f.game);
  assert.deepEqual(snapshot,{balls:ledger});
  snapshot.balls.push(1);
  assert.deepEqual(balls(f.game),ledger,"packets own a copy of the ledger");
});

test("a delayed death packet after a reward snapshot does not award a second White Lady ball",()=>{
  const f=fixture(),boss=f.enemy();
  syncPartyFestivalBalls(f.game,[1]);
  f.game.netKill(boss);
  assert.deepEqual(balls(f.game),[1]);
  // A host handoff retains the ledger and records subsequent boss rewards.
  f.game.coop.replica=false;
  const snake=f.enemy("dark_snake_lord");snake.setState("dead");
  f.game.seasonBall(snake);f.game.payKill(snake);
  assert.deepEqual(partyFestivalState(f.game),{balls:[1,2]});
});

test("festival sync ignores other modes and invalid or legacy snapshots",()=>{
  for(const patch of [{standaloneParty:null},{localStageLoot:false},{script:{}}]){
    const f=fixture();Object.assign(f.game,patch);
    syncPartyFestivalBalls(f.game,[1]);
    assert.deepEqual(balls(f.game),[]);
    assert.deepEqual(partyFestivalState(f.game),{});
  }
  for(const bad of [undefined,null,{},[9],["1"],Array(33).fill(0)]){
    const f=fixture();syncPartyFestivalBalls(f.game,bad);
    assert.deepEqual(balls(f.game),[]);
    assert.equal(f.game.partyFestivalSynced,undefined);
  }
});

test("battle snapshots and both settlement packets validate optional festival ledgers",()=>{
  for(const packet of [{k:"mobs",n:[],u:[],d:[],g:[]},{k:"win",secs:10},{k:"over",win:true}]){
    assert.equal(validateBattleData(packet),true,"older clients can omit balls");
    assert.equal(validateBattleData({...packet,balls:[0,0,0,0,0,1,2]}),true);
    for(const balls of [null,{},[9],["1"],Array(33).fill(0)])
      assert.equal(validateBattleData({...packet,balls}),false);
  }
});
