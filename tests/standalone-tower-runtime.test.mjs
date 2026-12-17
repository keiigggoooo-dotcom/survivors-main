import test from "node:test";
import assert from "node:assert/strict";
import { encodeTowerMoves, towerPicksAt, createStandaloneTowerRuntime } from "../ro-survivors-frontend-2026-12-02/standalone-tower-runtime.js";

function fixture(options = {}) {
  const calls = [], errors = [];
  const game = {
    moves: [0,0,0,0,1024,-1024], replayMoves: null, player: {dead:false},
    runItems: {slots:new Map([["deity",{item:"bash"}]])},
    endless: {floors:false,state:"fight",score:130,waveScore:30,picks:[0,1,2,0,3,2],build:[{id:"bash"}],resumeTick:()=>2},
  };
  const store = {
    saveCheckpoint(...args) { calls.push(["checkpoint",...args]);return true; },
    clearFloor(...args) { calls.push(["clear",...args]);return {credited:true}; },
    suspend(...args) { calls.push(["suspend",...args]);return true; },
    finish(...args) { calls.push(["finish",...args]);return {status:"saved"}; },
  };
  const runtime = createStandaloneTowerRuntime({
    store,characterId:"hero",started:{run:"test-run"},schedule:()=>0,cancel(){},
    onError:(error,operation)=>errors.push({error,operation}),...options,
  });
  return {runtime,game,calls,errors};
}

test("tower replay encodes only the floor-boundary moves and preserves same-tick choices",()=>{
  assert.deepEqual(encodeTowerMoves([0,0,0,0,1024,-1024],2),[0,0,2]);
  assert.deepEqual(encodeTowerMoves([0,0,0,0,1024,-1024],3),[0,0,2,1024,-1024,1]);
  assert.deepEqual(encodeTowerMoves([],0),[]);
  assert.deepEqual(towerPicksAt([0,0,0,1,2,2,4,1],2),[0,0,0,1,2,2]);
  assert.throws(()=>encodeTowerMoves([0,0],2));
  assert.throws(()=>encodeTowerMoves([1025,0],1));
});

test("checkpoint is inert before attach and during replay, including its final boundary choice",()=>{
  const f=fixture();assert.equal(f.runtime.checkpoint(),false);
  f.game.replayMoves=[0,0];f.runtime.attach(f.game);
  assert.deepEqual(f.calls,[]);
  assert.equal(f.runtime.clearFloor(1,1),false);
  f.game.replayMoves=null;f.runtime.checkpoint();
  assert.equal(f.calls.length,1);
  assert.deepEqual(f.calls[0][3],{ticks:2,runs:[0,0,2],picks:[0,1,2,0],score:100});
});

test("intro/rest checkpoint retains the previous floor score instead of subtracting it twice",()=>{
  const f=fixture();f.game.endless.state="rest";f.runtime.attach(f.game);
  assert.equal(f.calls[0][3].score,130);
});

test("attach never overwrites a resumed checkpoint before the replay finishes",()=>{
  const f=fixture({resumed:true});f.runtime.attach(f.game);
  assert.deepEqual(f.calls,[]);
  assert.equal(f.runtime.checkpoint(),false);
  f.runtime.restored();
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0][3].ticks,2);
});

test("only completed-floor hooks credit points and only floor mode captures the cleared build",()=>{
  const f=fixture();f.game.endless.floors=true;f.runtime.attach(f.game);
  assert.deepEqual(f.calls,[]);
  f.runtime.clearFloor(1,1);
  assert.deepEqual(f.calls[0],["clear","hero","test-run",1,1,{score:130,deity:"bash",cards:[{id:"bash"}]}]);
  f.game.endless.build[0].id="changed";
  assert.equal(f.calls[0][5].cards[0].id,"bash");
});

test("first score exit checkpoints and suspends; resumed/floor/dead exits finish immediately",()=>{
  const f=fixture();f.runtime.attach(f.game);f.calls.length=0;
  assert.equal(f.runtime.suspendNow({score:130},2),true);
  assert.deepEqual(f.calls.map(c=>c[0]),["checkpoint","suspend"]);
  for(const kind of ["resumed","floors","dead","done"]){
    const next=fixture({resumed:kind==="resumed"});
    if(kind==="floors")next.game.endless.floors=true;
    if(kind==="dead")next.game.player.dead=true;
    if(kind==="done")next.game.endless.state="done";
    next.runtime.attach(next.game);next.calls.length=0;
    assert.equal(next.runtime.suspendNow({score:140},2),true);
    assert.deepEqual(next.calls,[["finish","hero","test-run",140]]);
  }
});

test("failed checkpoint reports the failure without replacing a valid saved checkpoint",()=>{
  const f=fixture();f.game.moves=[];f.runtime.attach(f.game);
  assert.deepEqual(f.calls,[]);assert.equal(f.errors.length,1);
  assert.equal(f.runtime.suspendNow({score:130},2),false);
  assert.deepEqual(f.calls,[]);
});
