import {uiText} from "./standalone-ui-text.js";
import { warRanking } from "./standalone-guild-war-ranking.js";
import {warProgress} from "./standalone-guild-war-progress.js";
import {CENTER,HALL,CELL,WAR_GUARDIANS,warRespawnMs,targetNid,warXpNext,MAX_PERSONAL_LEVELS} from "./standalone-guild-war-rules.js";
import {aimAtLocked,aimAgain,playerAt,nextTarget,onTab,createReticle} from "./extensions/pk-arena/targets.js";
import {createTargetPanel} from "./extensions/pk-arena/target-panel.js";

// The castle renderer owns the model, its depth testing and its disposal.
function emperium(game,assets){
  const model=game.world3d.addSceneryModels(assets,[0],CENTER.x,CENTER.y);
  model.name="guild-war-emperium";
  model.scale.setScalar(2); // Visual only. The attack target keeps its original radius.
  const ground=model.position.y;
  const light=model.children[0].material.uniforms.ambient.value;
  let lastHit=-Infinity;
  return {
    hit(){lastHit=game.time;},
    hide(){model.visible=false;},
    update(){
      model.rotation.y=game.time*.65;
      model.position.y=ground+7+Math.sin(game.time*2)*5;
      light.setScalar(.55+Math.max(0,.45-(game.time-lastHit)*2.5));
    },
  };
}

export function metalWaitText(seconds,defense){
  return uiText("{0} 秒後{1}可攻擊華麗金屬",seconds,defense?uiText("敵方"):"");
}

function makeHud(game,session,emblem,quit,cast){
  const hud=document.getElementById("hud");
  const group=document.createElement("div");
  group.id="guild-war-hud";
  group.innerHTML=`<button type="button" class="ro-btn small war-focus">${uiText("鎖定金屬")}</button><button type="button" class="ro-btn small war-ranks" aria-expanded="false">${uiText("戰況")}</button><button type="button" class="ro-btn small war-leave">${uiText("離場")}</button><div class="war-progress"></div><div class="war-metal-wait" role="timer" hidden><span></span></div><div class="war-list ro-window" hidden></div>`;
  const protection=group.querySelector(".war-metal-wait"),waitLabel=protection.firstElementChild;
  const progress=group.querySelector(".war-progress"),cost=document.getElementById("chest-cost");
  const list=group.querySelector(".war-list"),button=group.querySelector(".war-ranks");
  const skills=document.createElement("div"),guardian=document.createElement("div");
  skills.className="war-skills";guardian.className="war-guardian";
  let skillState,pendingSkill,defending=false,blocked=true;
  function showSkills(){
    const state=session.skills;
    const key=JSON.stringify([state,defending,blocked,pendingSkill]);
    if(key===skillState)return;
    skillState=key;
    skills.replaceChildren();
    for(const [id,title,icon] of [["recall",uiText("緊急呼叫"),"emergencycall"],["guardian",uiText("召喚 MVP"),"guardresearch"]]){
      if(state?.[id]===undefined)continue;
      const reason=!state[id]?uiText("已用"):id==="guardian"&&!defending?uiText("限守方"):"";
      const action=document.createElement("button"),img=document.createElement("img");
      action.type="button";
      action.className="ro-btn small";
      action.dataset.skill=id;
      action.disabled=blocked||!!reason||!!pendingSkill;
      if(id===pendingSkill)action.setAttribute("aria-busy","true");
      action.title=uiText("全公會每場共用 1 次");
      img.src="./assets/icons/gd_"+icon+".png";
      img.alt="";
      action.append(img,title+(id===pendingSkill?"…":reason?" · "+reason:""));
      action.onclick=()=>cast(id);
      skills.append(action);
    }
  }
  const details=document.createElement("div");
  details.className="war-progress-details";
  const merit=document.createElement("strong");
  merit.className="war-merit";
  const focus=group.querySelector(".war-focus");
  group.querySelector(".war-leave").onclick=quit;
  button.onclick=()=>{list.hidden=!list.hidden;button.setAttribute("aria-expanded",String(!list.hidden));};
  const countdown=document.createElement("div");
  countdown.id="guild-war-respawn";
  countdown.hidden=true;
  countdown.setAttribute("role","status");
  countdown.innerHTML=`<span>${uiText("已陣亡")}</span><strong>${uiText("復活倒數")} <b></b> ${uiText("秒")}</strong><i aria-hidden="true"></i>`;
  const seconds=countdown.querySelector("b"),deathLabel=countdown.querySelector("span");
  let deaths;
  function respawn(ms,count=deaths,duration){
    countdown.hidden=ms<=0;
    if(ms<=0){
      deaths=undefined;
      return;
    }
    if(count!==deaths||count===undefined){
      deaths=count;
      deathLabel.textContent=count?uiText("第 {0} 次陣亡",count):uiText("已陣亡");
    }
    const left=String(Math.ceil(ms/1000));
    if(seconds.textContent!==left)seconds.textContent=left;
    countdown.style.setProperty("--remaining",Math.min(1,ms/(duration||warRespawnMs(count))));
  }
  hud.append(group,countdown);
  const objective={def:{boss:"mvp",name:uiText("華麗金屬"),id:"emperium"},maxHp:session.maxMetal,hp:session.metal};
  const bar=document.getElementById("boss-bar");
  const guilds=new Map();
  const name=id=>guilds.get(id)?.name??uiText("無");
  function rank(rows,guild){
    guilds.clear();
    for(const row of rows)guilds.set(row.id,row);
    list.replaceChildren(skills,guardian,details,warRanking(rows,emblem,uiText));
    const points=guilds.get(guild)?.merit;
    if(points!=null){
      merit.textContent=uiText("本場公會戰功 +{0}{1}",points.toLocaleString("zh-TW"),session.meritRules?.winner?uiText("　結算城主另得 {0} 點",session.meritRules.winner):"");
      list.prepend(merit);
    }
    if(session.holdPoints){
      const note=document.createElement("small");
      note.textContent=uiText("排名　結算時守方另得 {0} 分，尚未計入。",session.holdPoints);
      list.append(note);
    }
    return guilds;
  }
  rank(session.rows);
  return {focus,rank,name,respawn,
    pendingSkill(id){pendingSkill=id;showSkills();},
    guardian(row){
      const text=row?uiText("守城 · {0}　{1}/{2}",uiText(WAR_GUARDIANS[row.kind].name),row.hp,row.mhp):"";
      if(guardian.textContent!==text)guardian.textContent=text;
    },
    capture(banner){
      list.before(banner);
      focus.disabled=true;
      focus.textContent=uiText("金屬已破");
      focus.title="";
      protection.hidden=true;
      game.events.onBosses([]);
    },
    growth({base,bonus,limit,floor,personalXP}){
      const used=game.chestsOpened,free=Math.max(0,floor-used);
      const message=uiText("戰場 Lv.{0}　個人 +{1}　寶箱 {2}/{3}",base,bonus,used,limit);
      const price=free?uiText("保底 {0} 箱",free):used>=limit?uiText("寶箱已滿"):uiText("寶箱 {0} z",game.chestCost());
      if(progress.textContent!==message)progress.textContent=message;
      if(!list.hidden){
        const personal=bonus===MAX_PERSONAL_LEVELS?uiText("已達上限"):Math.floor(personalXP)+" / "+warXpNext(game.level);
        const info=uiText("全場經驗 {0} / {1}　個人經驗 {2}\n保底 {3} 箱　已開 {4} / {5} 箱",game.exp,game.expNext,personal,floor,used,limit);
        if(details.textContent!==info)details.textContent=info;
      }
      if(cost.textContent!==price)cost.textContent=price;
    },
    status(packet,defense,locked,respawnMs,metalWait,controlled){
      defending=defense;
      blocked=!!(packet.restartAt||packet.paused||controlled);
      showSkills();
      group.dataset.hp=Math.ceil(packet.hp);
      if(packet.restartAt){
        button.textContent=uiText("戰況 · {0}",name(packet.holder));
        button.title=uiText("{0} 已佔領",name(packet.holder));
        return;
      }
      objective.maxHp=session.maxMetal;
      objective.hp=packet.hp;
      game.events.onBosses([objective]);
      const title=bar.querySelector(".boss-name span:last-child");
      const hp=Math.ceil(packet.hp)+" / "+objective.maxHp;
      if(title)title.textContent=uiText("華麗金屬　{0}",hp);
      button.textContent=(title?uiText("戰況"):uiText("金屬 {0}",Math.ceil(packet.hp)))+" · "+name(packet.holder);
      button.title=uiText("華麗金屬 {0}　防守 {1}",hp,name(packet.holder));
      focus.disabled=defense||respawnMs>0||metalWait>0||controlled;
      protection.hidden=!metalWait;
      const message=metalWait?metalWaitText(metalWait,defense):"";
      if(waitLabel.textContent!==message)waitLabel.textContent=message;
      focus.textContent=metalWait>0?uiText("金屬無敵"):defense?uiText("防守金屬"):locked?uiText("解除鎖定"):uiText("鎖定金屬");
      focus.title=metalWait>0?uiText("華麗金屬無敵中，剩餘 {0} 秒",metalWait):defense?uiText("守方不能攻擊華麗金屬"):"";
    },
    destroy(){game.events.onBosses([]);group.remove();countdown.remove();},
  };
}

export function mountNativeWar({game:g,session,build,native,emblem,send,cast,quit,onRespawn}){
  const me=session.me, people=new Map(),targets=new Map(),byNid=new Map();
  g.guildPeers=people;
  const metal=emperium(g,native.emperium);
  const hud=makeHud(g,session,emblem,quit,cast);
  const panel=createTargetPanel("war-target",()=>lock(null)),reticle=createReticle(native);
  document.getElementById("hud").append(panel.node);
  let epoch=session.epoch,life=session.spawn[6],host=false,active=true,loaded=false,respawnAt=0;
  let world,nextRoster,received=performance.now(),lastSend=-Infinity,seq=0,actions=[];
  // One lock at a time: the id of a rival, 0 for the metal, or null.
  let selected=null,reach={};
  let friendlyGuard;
  let myGuild,oldHp=session.metal;
  const mates=new Map();
  const notify=copy=>g.events.onAnnounce(copy);
  const t=()=>(world?.at??session.now)+performance.now()-received;
  let ownPose=session.spawn;
  const controlled=()=>ownPose[11]>t();
  const remaining=()=>Math.max(0,(session.end-t())/1000);
  const moveTo=g.moveTo.bind(g);
  const resetPos=row=>{
    g.player.x=row[1];g.player.y=row[2];g.movePath=null;
    g.releaseKeys();g.walk.updateFlow(row[1],row[2]);g.updateCamera();
  };
  resetPos(session.spawn);
  // Frame HP is authoritative. Keep the native HUD in local display units.
  const baseHp=g.stats.maxHp,issuedHp=build.mhp;
  let serverHp=issuedHp;
  const hpScale=()=>g.stats.maxHp/serverHp;
  const recompute=g.recomputeStats.bind(g);
  g.recomputeStats=()=>{
    const ratio=g.hp/g.stats.maxHp;
    recompute();
    g.stats.maxHp=Math.max(1,Math.round(issuedHp*g.stats.maxHp/baseHp));
    g.hp=ratio*g.stats.maxHp;
  };
  g.stats.maxHp=issuedHp;
  g.hp=session.spawn[3];
  Object.assign(g,{bounds:{...HALL},openingDue:false,closeAt:-1,lootUntil:-1,mvpUntil:-1,
    autoPick:false,autoDeity:false,autoChest:false});
  // The server spawns monsters. Only pickups owned by this run are allowed.
  g.spawn=()=>{};
  const drop=g.dropPickup.bind(g);
  // The ledger issues combat pickups. Only non-combat loot is rolled locally.
  const allowed=new Set(["gem_blue","gem_yellow","gem_red","zeny","magnet"]);
  const growth=warProgress(g,session,native,send);
  g.dropPickup=(kind,...args)=>{if(allowed.has(kind))drop(kind,...args);};
  g.dropMeat=()=>{};
  g.perksMax=g.perksLeft={revive:0,banish:0,banish_up:0,reroll:0,reroll_card:0,focus:0};
  g.revivesUsed=Number.MAX_SAFE_INTEGER;
  const nativeDeath=g.killEnemy.bind(g);
  g.killEnemy=(enemy,...args)=>{
    if(enemy.warId===undefined)return nativeDeath(enemy,...args);
    // The ledger retires the shared instance. An individual player's overkill
    // must not hide it on this client or create loot before the next frame.
    if(enemy.hp<=0)enemy.hp=1;
  };
  // Everything takes the locked target first. Out of reach of a rival, a skill hits
  // someone nearby. Out of reach of the metal it waits instead: heals, buffs and
  // basic attacks are not in the server's list and carry on.
  aimAtLocked(g,()=>targets.get(selected),weapon=>selected===0&&reach[weapon.id]!==undefined);
  const runWeapons=g.updateRunWeapons.bind(g);
  g.updateRunWeapons=dt=>{
    const target=selected===0?targets.get(0):null,own=g.disabledSkills;
    if(!target)return runWeapons(dt);
    const far=Math.hypot(target.x-g.player.x,target.y-g.player.y);
    g.disabledSkills=new Set([...own??[],...Object.keys(reach).filter(id=>far>reach[id])]);
    try{return runWeapons(dt);}finally{g.disabledSkills=own;}
  };
  const origin=g.chaseTarget.bind(g);
  g.chaseTarget=enemy=>{
    let best=origin(enemy),distance=best.dead?Infinity:Math.hypot(enemy.x-best.x,enemy.y-best.y);
    for(const other of people.values()){
      if(!other.online||!other.hp||!other.avatar.player)continue;
      const d=Math.hypot(other.avatar.x-enemy.x,other.avatar.y-enemy.y);
      if(d<distance){best=other.avatar.player;distance=d;}
    }
    return best;
  };
  // Only living rivals and the metal have an entry here. Monsters cannot be locked.
  const lockable=id=>id===0||id>0?targets.get(id):undefined;
  function lock(id){
    if(id!==null&&!lockable(id)||id===selected)return;
    people.get(selected)?.avatar?.label.classList.remove("target-locked");
    selected=id;
    people.get(id)?.avatar?.label.classList.add("target-locked");
    if(id!==null){native.sound("ef_steal",.35);aimAgain(g);}
    showLock();
  }
  function showLock(){
    const other=selected>0?people.get(selected):null;
    panel.show(other&&{name:other.name,job:native.jobName(other.look),hp:other.hp,mhp:other.mhp});
    if(selected===0)reticle.follow({visible:true,x:CENTER.x,y:CENTER.y},130);
    else reticle.follow(other?.avatar?.player?.view,other?.look.peco?110:86);
  }
  const rivals=()=>[...people].filter(([id,p])=>id>0&&p.avatar?.player&&targets.has(id))
    .map(([,person])=>({person,at:g.world3d.project(person.avatar.x,person.avatar.y)}));
  const input=new AbortController();
  const ready=()=>active&&loaded&&!g.player.dead&&!g.guildWar.waiting;
  // Tab goes through the rivals only, never the monsters or the metal.
  onTab(ready,()=>{
    const next=nextTarget(rivals(),people.get(selected),g.player);
    if(next)lock(next.id);
  },input.signal);
  // A click on a rival or on the metal locks it without walking. The next one
  // walks there. The engine asks a scene for this before it moves.
  g.modScene={pick(x,y){
    if(!ready())return false;
    const id=playerAt(rivals(),x,y,native.touch)?.id??(targets.has(0)?
      playerAt([{person:{id:0},at:g.world3d.project(CENTER.x,CENTER.y)}],x,y,native.touch)?.id:undefined);
    if(id===undefined||id===selected)return false;
    lock(id);
    return true;
  }};
  function focusMetal(){
    if(controlled())return;
    lock(selected===0?null:0);
    if(selected!==0)return;
    const x=CENTER.x,y=CENTER.y+52;
    moveTo(x,y);
    // The shortest path from the wings hugs the walls. The native guide
    // route leaves space for turns between server movement samples.
    if(g.movePath?.length>1){
      const legs=g.walk.route(g.player.x,g.player.y,x,y);
      if(legs?.length===1&&legs[0].every(p=>g.walk.walkable(p.x,p.y)))g.movePath=legs[0];
    }
  }
  hud.focus.onclick=focusMetal;
  g.moveTo=(x,y)=>{
    if(!g.player.dead&&!controlled())moveTo(x,y);
  };
  // Native releases animate locally. The server selects legal victims and
  // sends back its absolute deadlines even when it rejected an early cast.
  const onCast=g.onSkillCast.bind(g);
  g.onSkillCast=weapon=>{
    if(controlled())return;
    onCast(weapon);
    if(!active||g.player.dead||actions.length>=8)return;
    const skill=native.skillId(g,weapon);
    const target=weapon.shot?.e?.warId??selected;
    actions.push({skill,target,life:target===0?epoch:people.get(target)?.life});
  };
  function timers({at,cooldowns,reach:ranges}){
    if(ranges)reach=ranges;
    for(const w of g.weapons){
      const key=w.id===g.basicAttack?"basic":w.id;
      const remaining=(cooldowns[key]-at)/1000;
      if(!Number.isFinite(remaining)||w.isCasting())continue;
      w.timer=Math.max(0,remaining-w.finalCastTime(g));
      w.cdTotal=Math.max(w.timer,w.cdTotal);
    }
  }
  timers({at:session.now,...session.progress});
  const number=g.addNumber.bind(g);
  // No local combat callbacks may change HP, create a second number, or
  // forward a support effect. Even healing from passive ticks is server-only.
  g.damageEnemy=g.hurtPlayer=g.healPlayer=g.trickleHeal=g.shareParty=()=>{};
  function remove(id){
    if(friendlyGuard?.warId===id){
      friendlyGuard.view.destroy({children:true});
      friendlyGuard=null;
      return;
    }
    const target=targets.get(id);
    if(!target)return;
    // A rival who falls or leaves is released. A card revives in the same moment, so
    // that rival never shows up here as down and stays locked.
    if(selected===id)lock(null);
    targets.delete(id);byNid.delete(target.nid);
    if(id<0)g.replicaDeath(target);
    else{target.removed=true;target.killed=true;target.setState("dead");target.view.visible=false;}
  }
  function guardSprite(row,x,y,hp){
    const {id,guardianGuild,kind,mhp}=row;
    let e=friendlyGuard??targets.get(id);
    if(!e){
      // Use the original MVP sprite without starting an expedition boss
      // encounter. All attacks and status effects arrive from the server.
      e=g.spawnEnemy(kind,1,false,{x,y});
      g.bossBrains.delete(e);
      e.warId=id;e.nid=targetNid(id);e.maxHp=mhp;
      e.def={...e.def,damage:0,exp:0,hp:mhp};
      e.damage=0;e.guardianGuild=guardianGuild;
      if(guardianGuild===myGuild){
        // Leave the sprite on the map, outside all hostile targeting,
        // collision and area damage queries (including on the host).
        g.enemies.splice(g.enemies.indexOf(e),1);
        friendlyGuard=e;
      }else{
        targets.set(id,e);byNid.set(e.nid,e);
      }
    }
    e.hp=hp;
    return e;
  }
  function ensure(id,kind,x,y,hp,mhp,elite=false){
    let target=targets.get(id);
    if(!target){
      const nid=targetNid(id);
      if(id<0){
        g.netSpawn(nid,kind,elite,mhp,x,y,hp);
        target=g.enemies.find(e=>e.nid===nid);
      }else{
        target=g.spawnEnemy("orc_warrior",1,false,{x,y});
        target.nid=nid;
        target.def={...target.def,id:id===0?"emperium":"pvp_player",name:id===0?uiText("華麗金屬"):people.get(id).name,
          speed:0,damage:0,exp:0,hp:mhp,radius:id===0?34:17};
        target.damage=0;target.maxHp=mhp;target.view.visible=false;
      }
      if(!target)return;
      target.warId=id;
      targets.set(id,target);byNid.set(nid,target);
    }
    target.hp=hp;
    return target;
  }
  function syncName(other,row,guild){
    // Monster spawns also refresh the roster. Keep unchanged crests in place.
    const last=other.badge;
    if(last&&guild&&other.name===row.name&&
       last.emblem===guild.emblem&&last.pixels===guild.pixels)return;
    other.name=row.name;
    other.badge=guild;
    if(guild)other.title.replaceChildren(emblem(guild.emblem,guild.pixels),row.name);
    else other.title.textContent=row.name;
  }
  function roster(packet,events){
    myGuild=packet.entities.find(row=>row.id===me)?.guild;
    const guilds=hud.rank(packet.rows,myGuild);
    const present=new Set();
    for(const row of packet.entities){
      present.add(row.id);
      if(row.id===me){
        serverHp=row.mhp;
        if(g.guildArtifact!==row.artifact){
          g.guildArtifact=row.artifact;
          g.recomputeStats();
        }
        continue;
      }
      const current=people.get(row.id);
      if(current){
        current.mhp=row.mhp;
        current.artifact=row.artifact;
        if(!current.avatar)continue;
        // A different character can return before the old avatar despawns.
        syncName(current,row,guilds.get(row.guild));
        current.avatar.name=row.name;
        const target=targets.get(row.id);
        if(target){
          target.def.name=row.name;
          target.def.hp=target.maxHp=row.mhp;
        }
        if(JSON.stringify(current.look)!==JSON.stringify(row.look)){
          current.look=row.look;
          current.avatar.setLook(row.look);
        }
        continue;
      }
      const other={...row};
      if(row.id>0||row.guardianGuild){
        const label=document.createElement("div");
        label.className="run-mate war-name";
        const title=document.createElement("b"),bar=document.createElement("i");
        bar.append(document.createElement("span"));label.append(title,bar);
        document.getElementById("run-labels").append(label);
        if(row.guardianGuild){
          title.textContent=uiText("守城 MVP · {0}",uiText(WAR_GUARDIANS[row.kind].name));
          label.classList.add("war-mvp");
          label.classList.toggle("war-rival",row.guardianGuild!==myGuild);
          other.label=label;
        }else{
          other.title=title;
          syncName(other,row,guilds.get(row.guild));
          other.avatar=native.avatar(g,row,label);
        }
      }
      people.set(row.id,other);
    }
    // Each roster precedes its matching frame. Credit a disappearing monster
    // once, before its native instance (including position and elite flag) goes.
    for(const event of events){
      if(event.kind!=="slain"||event.by!==me||!(event.id<0)||present.has(event.id))continue;
      const enemy=targets.get(event.id);
      if(!enemy||enemy.netPaid)continue;
      enemy.netPaid=true;
      g.kills++;
      g.killsBy.set(enemy.def.id,(g.killsBy.get(enemy.def.id)??0)+1);
      growth.reward(enemy,event);
    }
    for(const [id,record] of people)if(!present.has(id)){
      remove(id);record.label?.remove();record.avatar?.destroy();people.delete(id);mates.delete(id);
    }
  }
  function receive(packet){
    if(packet.t==="skills"){
      session.skills=packet.skills;
      const error={denied:uiText("無施放權限或尚未研發。"),used:uiText("本場已使用。"),empty:uiText("場內沒有陣亡的公會成員。"),
        holder:uiText("需佔領華麗金屬才能召喚。"),rate:uiText("請稍後再試。"),unavailable:uiText("目前無法施放公會技能。")}[packet.result];
      if(error)notify(error);
      return;
    }
    if(packet.t==="timers"){timers(packet);return;}
    if(growth.receive(packet))return;
    if(packet.t==="roster"){nextRoster=packet;return;}
    if(packet.t!=="frame"||packet.start!==session.start)return;
    session.end=packet.end??session.end;
    session.maxMetal=packet.maxMetal??session.maxMetal;
    session.holdPoints=packet.holdPoints??session.holdPoints;
    world=packet;received=performance.now();
    if(!loaded)return;
    const own=packet.entities.find(row=>row[0]===me);
    if(!own)return;
    ownPose=own;
    if(controlled()){
      actions=[];
      g.holdPvpPlayer(own[1],own[2]);
    }
    if(nextRoster){roster(nextRoster,packet.events);nextRoster=null;}
    const picking=g.state==="levelup";
    // Rejoining after a death can already have the new life number. The
    // authoritative HP still needs to restore the local character in that case.
    if(life!==own[6] || (own[3]>0 && g.player.dead)){
      life=own[6];actions=[];
      if(own[3]>0 && g.player.dead)g.perkRevive();
      resetPos(own);
    }
    if(!own[3]&&!g.player.dead){
      // Resolve any movement still in flight before displaying the countdown.
      resetPos(own);
      // The native revive announcement can outlast spawn protection.
      document.getElementById("announce")?.classList.remove("show");
      g.player.die();
      actions=[];
    }
    if(Math.hypot(g.player.x-own[1],g.player.y-own[2])>170)resetPos(own);
    g.hp=own[3]*hpScale();
    host=packet.host===me;
    const defense=packet.holder===myGuild;
    if(epoch!==packet.epoch){epoch=packet.epoch;remove(0);native.capture(g,CENTER);}
    // Keep the scenery visible without exposing an auto-attack or AoE target.
    const metalWait=Math.max(0,Math.ceil(((packet.metalProtectedUntil??0)-packet.at)/1000));
    if(packet.restartAt||defense||metalWait)remove(0);
    else ensure(0,null,CENTER.x,CENTER.y,packet.hp,session.maxMetal);
    let guardian;
    for(const [id,x,y,hp,face,,spawn,attack,ready,,,stunnedUntil] of packet.entities){
      if(id===me)continue;
      const other=people.get(id);if(!other)continue;
      other.hp=hp;
      if(id<0){
        if(other.guardianGuild){
          guardian=other;
          other.label.querySelector("i span").style.width=100*hp/other.mhp+"%";
        }
        const monster=other.guardianGuild?guardSprite(other,x,y,hp):ensure(id,other.kind,x,y,hp,other.mhp,other.elite);
        if(monster&&(!host||other.guardianGuild))g.netUpdate(monster,x,y,hp,attack>packet.at-300?1:0,0,false);
        if(monster&&stunnedUntil>packet.at){
          monster.stunUntil=g.time+(stunnedUntil-packet.at)/1000;
          if(host){monster.x=x;monster.y=y;}
        }
      }else{
        other.online=!!ready;other.life=spawn;other.stunnedUntil=stunnedUntil;
        if(ready&&other.guild===myGuild)mates.set(id,other);
        else mates.delete(id);
        const peer=other.avatar,alive=ready&&hp>0;
        if(!other.positioned){peer.x=x;peer.y=y;peer.samples.length=0;other.positioned=true;}
        peer.push(x,y,face);
        peer.label.hidden=!alive;
        peer.label.classList.toggle("war-rival",other.guild!==myGuild);
        peer.label.querySelector("i span").style.width=100*hp/other.mhp+"%";
        if(peer.player){
          peer.player.view.visible=!!ready;
          if(!hp&&!peer.player.dead)peer.player.die();
          if(alive&&peer.player.dead)peer.player.revive();
        }
        if(!alive||other.guild===myGuild)remove(id);
        else ensure(id,null,x,y,hp,other.mhp);
      }
    }
    hud.guardian(guardian);
    for(const event of packet.events){
      if(event.kind==="recall"&&event.guild===myGuild)notify(uiText("緊急呼叫！{0} 名成員已復活",event.count));
      if(event.kind==="guardian")notify(uiText("{0} 召喚了 {1}",hud.name(event.guild),uiText(WAR_GUARDIANS[event.monster].name)));
      if(event.kind==="defeated")notify(uiText("守城 MVP {0} 已被擊倒",uiText(WAR_GUARDIANS[event.monster].name)));
      if(event.kind==="pulse"&&targets.has(event.id))native.capture(g,targets.get(event.id));
      if(event.kind==="miss"&&event.to===me)native.miss(g);
      if(event.kind==="heal"&&event.to===me)
        number(Math.round(event.amount*hpScale()),g.player.x,g.player.y,95,0x82ff8b,1.45);
      if(event.kind==="hurt"&&event.to===me)
        number(Math.round(event.amount*hpScale()),g.player.x,g.player.y,75,0xff8888,1.5);
      if((event.kind==="impact"||event.kind==="hurt")&&event.from===me&&event.amount>0){
        const target=event.to===0?CENTER:people.get(event.to)?.avatar??targets.get(event.to);
        if(target)number(Math.round(event.amount),target.x,target.y,82,0xffda76,1.65);
      }
      if(event.kind==="control"&&event.to<0&&host){
        const e=targets.get(event.to);
        if(e){e.stunUntil=Math.max(e.stunUntil,g.time+event.stun);e.slowUntil=Math.max(e.slowUntil,g.time+event.slow);}
      }
      if(event.kind==="control"&&event.to===me){
        if(event.slow)g.addBuff("slow",.5,event.slow);
      }
      if(event.kind==="cast"&&event.from!==me){
        const other=people.get(event.from);
        if(other?.avatar?.player){
          other.avatar.player.attack();
          other.avatar.cast(event.cast,byNid,me);
        }
      }
      if(event.kind==="kill")g.events.onLoot(uiText("{0} 擊倒 {1}",event.by,event.victim));
      if(event.kind==="revive"&&event.to===me)native.capture(g,g.player);
    }
    if(packet.hp<oldHp)metal.hit();
    oldHp=packet.hp;
    const wait=Math.max(0,own[5]-packet.at);
    hud.respawn(wait,own[9],own[10]);
    if(respawnAt!==own[5]){
      respawnAt=own[5];
      onRespawn?.(wait,packet.epoch);
    }
    hud.status(packet,defense,selected===0,wait,metalWait,controlled());
    g.guildWar.waiting=packet.paused;
    g.state=picking?"levelup":packet.paused?"partywait":"playing";
    growth.sync(packet);
  }
  function update(dt){
    if(!active||!loaded)return;
    if(controlled())g.holdPvpPlayer(ownPose[1],ownPose[2]);
    g.renderPvpStun(g.player,controlled(),dt);
    metal.update();
    if(friendlyGuard){
      g.followHost(friendlyGuard,dt);
      friendlyGuard.updateView(dt*1000,g.time);
    }
    growth.update();
    hud.growth(growth);
    showLock();
    for(const [id,other] of people){
      if(other.guardianGuild){
        const mob=friendlyGuard??targets.get(id);
        if(mob)native.place(g,{label:other.label,x:mob.x,y:mob.y-48});
        continue;
      }
      if(!other.avatar||!other.positioned)continue;
      const a=other.avatar;
      a.update(dt);
      g.renderPvpStun(a.player,other.stunnedUntil>t(),dt);
      if(a.player)a.player.warPeer=id;
      native.place(g,a);
      const target=targets.get(id);
      if(target){target.x=a.x;target.y=a.y;}
    }
    if(performance.now()-lastSend<85)return;
    lastSend=performance.now();
    const mobs=[];
    if(host)for(const [id,e] of targets)if(id<0&&!e.guardianGuild)mobs.push([id,Math.round(e.x),Math.round(e.y),e.sprite.dir??0]);
    send({t:"native",seq:++seq,life,x:g.player.x,y:g.player.y,face:native.face(g.player),actions,mobs});
    actions=[];
  }
  function destroy(){
    if(!active)return;
    active=false;
    for(const p of people.values()){p.avatar?.destroy();p.label?.remove();}
    if(friendlyGuard)remove(friendlyGuard.warId);
    people.clear();targets.clear();hud.destroy();
    input.abort();panel.node.remove();reticle.destroy();
  }
  g.state="partywait";
  g.pvp={remaining,destroy,controlled};
  g.guildWar={quit,update,me,mates,growth,
    // The test and the console can read the lock. Nothing in the game uses it.
    get locked(){return selected;},
    drawMinimap(ctx,project,scale,size){
      // The castle minimap image only covers the story's outdoor section.
      // Fill the palace using the native walk mask and native zoom projection.
      ctx.save();
      ctx.fillStyle="#253044";ctx.fillRect(0,0,size,size);
      const [x0,y0]=project(0,0),cell=project(CELL,0)[0]-x0;
      ctx.fillStyle="#c1b097";
      for(let y=15;y<100;y++)for(let x=50;x<90;x++){
        if(g.walk.mask[y*g.walk.w+x])ctx.fillRect(x0+x*cell,y0+y*cell,cell+.5,cell+.5);
      }
      for(const p of people.values())if(p?.avatar&&p.online&&p.hp){
        const [x,y]=project(p.avatar.x,p.avatar.y);
        const mine=p===people.get(selected);
        ctx.fillStyle=mine?"#ffd23e":p.guild===myGuild?"#2d71db":"#ba152c";
        ctx.beginPath();ctx.arc(x,y,(mine?4.2:3)*scale,0,Math.PI*2);ctx.fill();
        if(mine){ctx.strokeStyle="#1d2d57";ctx.lineWidth=2*scale;ctx.stroke();}
      }
      if(friendlyGuard){
        const [x,y]=project(friendlyGuard.x,friendlyGuard.y);
        ctx.fillStyle="#77f6d0";ctx.beginPath();ctx.arc(x,y,4*scale,0,Math.PI*2);ctx.fill();
      }
      const [x,y]=project(CENTER.x,CENTER.y);
      ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.fillStyle="#ffdd62";ctx.strokeStyle="#865216";
      ctx.fillRect(-3*scale,-3*scale,6*scale,6*scale);ctx.strokeRect(-3*scale,-3*scale,6*scale,6*scale);
      ctx.restore();
    },
    follow(enemy,dt,ms){
      if(enemy.warId===undefined)return false;
      if(enemy.warId<0){
        if(host&&!enemy.guardianGuild)return false;
        g.followHost(enemy,dt);enemy.updateView(ms,g.time);
      }else{enemy.view.visible=false;enemy.kx=enemy.ky=0;}
      return true;
    },
    melee(){},
  };
  return {receive,notify,destroy,respawn:hud.respawn,pendingSkill:hud.pendingSkill,
    start(){loaded=true;update(0);},
    reconnect(next){
      session.skills=next.skills;
      growth.reconnect(next);
      seq=0;life=next.spawn[6];actions=[];
      ownPose=next.spawn;world=null;session.now=next.now;received=performance.now();
      timers({at:next.now,...next.progress});
      resetPos(next.spawn);update(0);
    },
    captured(banner){
      hud.respawn(0);
      remove(0);metal.hide();
      hud.capture(banner);
    },
    suspend(){
      g.releaseKeys();g.movePath=null;g.guildWar.waiting=true;
      if(g.state!=="levelup")g.state="partywait";
    },
  };
}
