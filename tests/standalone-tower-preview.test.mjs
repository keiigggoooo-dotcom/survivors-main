import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const source=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
const stamp=source.indexOf("const Ie=Math.max(0,oe-J);");
assert.ok(stamp>=0,"reward preview clamps the frame time");
const begin=source.lastIndexOf("ne=oe=>{",stamp)+3;
const end=source.indexOf("requestAnimationFrame(ne)",stamp)+"requestAnimationFrame(ne)".length+1;
const callback=source.slice(begin,end);

function preview(timestamp,{active=true,connected=true}={}){
  const calls=[],scheduled=[];
  const canvas={clearRect(){},beginPath(){},ellipse(){},fill(){}};
  const context={V:active,A:{isConnected:connected,width:160,height:200},_:canvas,F:{},J:100,
    Ui:(...args)=>calls.push(args),requestAnimationFrame:fn=>scheduled.push(fn)};
  vm.createContext(context);vm.runInContext(`const ne=${callback};ne(${timestamp});`,context);
  return {calls,scheduled};
}

test("a reward frame timestamp before animation creation never selects a negative sprite direction",()=>{
  for(const timestamp of [99.5,100,1600]){
    const {calls,scheduled}=preview(timestamp);
    assert.equal(calls.length,1);assert.equal(scheduled.length,1);
    assert(calls[0][3]>=0&&calls[0][3]<8);
    assert(calls[0][4]>=0);
  }
});

test("closed or detached reward previews stop their animation",()=>{
  for(const options of [{active:false},{connected:false}]){
    const {calls,scheduled}=preview(99.5,options);
    assert.deepEqual(calls,[]);assert.deepEqual(scheduled,[]);
  }
});
