import test from 'node:test';
import assert from 'node:assert/strict';
import {createTownArea} from '../ro-survivors-frontend-2026-12-02/standalone-town-protocol.js';
import {townCaptainPosition,captainSoloBlock,mountTownCaptain} from '../ro-survivors-frontend-2026-12-02/standalone-town-captain.js';

test('captain placement is deterministic and remains on connected walkable ground',()=>{
  const mask=new Uint8Array(400).fill(1);for(let y=0;y<20;y++)mask[y*20+12]=0;
  const area=createTownArea({w:20,h:20,mask},10,{x0:1,y0:1,x1:19,y1:19},{x:10,y:5});
  const point=townCaptainPosition(area);assert.equal(area.contains(point.x,point.y),true);assert.ok(point.x<120);
  assert.deepEqual(point,townCaptainPosition(area));
});

test('captain reuses party UI, requires consent before leaving, and keeps a fresh solo launch guard',()=>{
  const dialogs=[],launches=[];let opened=0,left=0,unready=0;
  const label={classList:{add(){}},dataset:{},setAttribute(){},addEventListener(){},removeEventListener(){}};
  const lobby={keys:new Set(),center:{x:100,y:100},npcs:[],closeMenu(){},setNpcAlert(){},addNpc(id,sheet,name,action,x,y,dir,onTalk){this.npcs.push({id,sheet,name,x:x+100,y:y+100,label,onTalk});}};
  const party={room:{code:'ABC234'},working:false,hide(){},editingCharacter(){unready++;},open(){opened++;},leave(){left++;this.room=null;return true;}};
  const controller=mountTownCaptain({lobby,area:{spawn:{x:100,y:100},cellSize:10,nearest:(x,y)=>({x,y})},getParty:()=>party,
    showDialog:(title,html,buttons)=>dialogs.push({title,html,buttons}),optionsRoot:()=>null,onSolo:guard=>launches.push(guard)});
  controller.open();assert.equal(unready,1);dialogs.at(-1).buttons[1].run();assert.equal(opened,1);
  controller.open();dialogs.at(-1).buttons[0].run();assert.equal(left,0);assert.equal(launches.length,0);
  dialogs.at(-1).buttons[0].run();assert.equal(left,0,'cancelling keeps the existing party');
  dialogs.at(-1).buttons[0].run();dialogs.at(-1).buttons[1].run();assert.equal(left,1);assert.equal(launches.length,1);
  assert.equal(launches[0](),null);party.room={code:'NEW234'};assert.ok(launches[0](),'joining a party while choosing cannot silently start a solo game');
  party.working=true;assert.ok(captainSoloBlock(party));party.working=false;party.room=null;assert.equal(captainSoloBlock(party),null);
  controller.destroy();const count=dialogs.length;controller.open();assert.equal(dialogs.length,count);
});
