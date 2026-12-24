// The PK arena's adjustable limits. Like the war page: a one-use pass goes to the
// battle service, the account token never does. There are no rounds here, so a change
// always applies at once.
const el=id=>document.getElementById("pk-"+id);
const groups={
  hours:{openFrom:"開放時間（台灣時間）",openUntil:"結束時間（台灣時間）"},
  damage:{pvp:"玩家傷害（%）",pvpBurst:"瞬間傷害上限",pvpRefill:"每秒恢復額度"},
  respawn:{respawn:"基礎復活（秒）",respawnStep:"每次增加（秒）",respawnMax:"復活上限（秒）"},
  entry:{perAddress:"同一網路人數上限"},
};
const labels=Object.assign({},...Object.values(groups));
// Kept as minutes of the day.
const isTime=name=>name in groups.hours;
const clock=minute=>String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0");
const errors={
  invalid:"請檢查數值範圍，復活上限不能短於基礎復活時間。",rate:"操作太頻繁，請稍後再試。",
  changed:"設定已由其他管理員變更，請重新整理並核對後再送出。",
  unavailable:"設定無法讀取或儲存，請檢查戰鬥服務的紀錄。",
  offline:"連不上 PK 場設定。戰鬥服務可能尚未更新、未開啟 PK 場，或暫時離線。",
};
const levels=["未滿 2000","2000–2499","2500 以上"];
const number=n=>n.toLocaleString("zh-TW");
const display=at=>new Date(at+8*3600000).toISOString().slice(0,16).replace("T"," ");
const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
export function pkDashboard({rpc,denied}){
  const form=el("form"),fields=form.elements,dialog=el("confirm");
  for(const [group,names] of Object.entries(groups))for(const [name,text] of Object.entries(names)){
    const label=make("label",text),input=document.createElement("input");
    Object.assign(input,isTime(name)?{name,type:"time",required:true}:{name,type:"number",step:1,required:true});
    label.append(input);el(group).append(label);
  }
  let endpoint,state,version,draft,timer,dirty=false,posting=false,serial=0;
  // An older battle service does not know every rule: those are neither shown nor sent.
  const known=()=>Object.keys(labels).filter(name=>state.limits[name]);
  const read=()=>Object.fromEntries(known().map(name=>[name,isTime(name)?fields[name].valueAsNumber/60000:fields[name].valueAsNumber]));
  const shown=(name,value)=>isTime(name)?clock(value):number(value);
  const changes=(from,to)=>known().filter(name=>from[name]!==to[name]).map(name=>labels[name]+"　"+shown(name,from[name])+" → "+shown(name,to[name]));
  function say(text="",error=false){el("status").textContent=text;el("status").toggleAttribute("data-error",error);}
  function hints(){
    const r=read();
    fields.respawnMax.setCustomValidity(r.respawnMax<r.respawn?"上限不能短於基礎復活時間。":"");
    el("example").textContent=Object.values(r).some(Number.isNaN)?"":
      "同一人持續打同一目標：瞬間最多 "+number(r.pvpBurst)+"，5 秒內最多 "+number(r.pvpBurst+5*r.pvpRefill)+"，10 秒內最多 "+number(r.pvpBurst+10*r.pvpRefill)+"。";
    const waits=[1,2,3,4].map(n=>Math.min(r.respawnMax,r.respawn+r.respawnStep*(n-1)));
    el("waits").textContent=waits.some(Number.isNaN)?"":"第 1 至 4 次倒下分別等待 "+waits.join("、")+" 秒。";
    const span=(r.openUntil-r.openFrom+1440)%1440,hour=Math.floor(span/60);
    el("span").textContent=Number.isNaN(span)?"":!span?"公開場全天開放。":
      "公開場每天開放 "+(hour?hour+" 小時":"")+(hour&&span%60?" ":"")+(span%60?span%60+" 分鐘":"")+(r.openUntil&&r.openUntil<r.openFrom?"，到隔天 ":"，到 ")+clock(r.openUntil||1440)+"。";
  }
  function fill(rules){
    for(const name of known()){
      const [min,max]=state.limits[name];
      if(isTime(name))fields[name].value=clock(rules[name]);
      else Object.assign(fields[name],{min,max,value:rules[name]});
    }
    el("times").hidden=!state.limits.openFrom;
    for(const name of Object.keys(groups.hours))fields[name].disabled=!state.limits[name];
    version=state.version;hints();
  }
  function load(rules){
    fill(rules);dirty=true;say("已載入草稿，核對後按「確認變更」才會生效。");
    form.scrollIntoView({block:"start"});
  }
  function show(data,reset){
    state=data;
    el("open").textContent=data.players?"對戰中":"目前無人";
    el("open").classList.toggle("idle",!data.players);
    el("players").textContent=data.players+" 人 / "+data.rooms+" 場";
    el("levels").textContent=(data.hours?.open===false?"公開場（未開放）　":"公開場　")+levels.map((name,i)=>name+"："+data.levels[i]+" 人").join("　");
    el("synced").textContent="台灣時間 "+display(data.now);
    if(reset||!dirty){fill(data.rules);dirty=false;}
    else if(version!==data.version)say(errors.changed,true);
    form.hidden=false;
    el("history").replaceChildren(...data.history.map(job=>{
      const item=make("div",""),back=make("button","還原變更前設定");
      back.type="button";back.onclick=()=>load(job.prior);
      item.append(make("strong","#"+job.id+"　"+job.actor),make("p",display(job.at)),
        ...changes(job.prior,job.rules).map(line=>make("p",line)),back);
      return item;
    }));
    if(!data.history.length)el("history").append(make("p","目前沒有操作紀錄。"));
  }
  async function run(cmd,reset=false){
    if(!endpoint||posting)return;
    const current=++serial,write=cmd.mode!=="read";
    if(write){posting=true;form.inert=true;}
    el("refresh").disabled=true;
    try{
      const pass=await rpc("ro_war_admin_pass",{});
      if(!pass||serial!==current)return;
      const res=await fetch(endpoint,{method:"POST",cache:"no-store",credentials:"omit",redirect:"error",
        headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(10000),body:JSON.stringify({...cmd,pass})});
      if(serial!==current)return;
      const data=await res.json();
      if(serial!==current)return;
      if(!res.ok){
        if(res.status===403)return denied();
        return say(errors[data.error]??errors.unavailable,true);
      }
      show(data,reset||write);
      if(write)say("設定已生效。");
      else if(reset)say();
    }catch(e){
      if(serial!==current)return;
      if(e.code==="42501"||e.status===401||e.status===403)return denied();
      if(!state)el("open").textContent="無法連線";
      say(errors.offline,true);
    }finally{
      if(current===serial){posting=false;form.inert=false;el("refresh").disabled=false;}
    }
  }
  form.oninput=()=>{dirty=true;hints();};
  form.onsubmit=e=>{
    e.preventDefault();
    if(!state||posting)return;
    if(state.version!==version)return say(errors.changed,true);
    draft=read();
    const lines=changes(state.rules,draft);
    if(!lines.length)return say("設定沒有變更。");
    el("changes").replaceChildren(...lines.map(line=>make("li",line)));
    dialog.showModal();el("back").focus();
  };
  el("confirm-form").onsubmit=e=>{e.preventDefault();dialog.close();void run({mode:"now",version,rules:draft});};
  el("back").onclick=()=>dialog.close();
  el("reset").onclick=()=>{fill(state.rules);dirty=false;say();};
  el("defaults").onclick=()=>load(state.defaults);
  el("refresh").onclick=()=>{if(!dirty||confirm("重新整理會捨棄未儲存的修改。確定繼續？"))void run({mode:"read"},true);};
  function close(){
    serial++;clearInterval(timer);dialog.close();endpoint=state=draft=null;
    dirty=posting=false;form.inert=false;form.hidden=true;form.reset();
    for(const name of ["status","players","levels","history","changes","synced","example","waits","span"])el(name).replaceChildren();
  }
  return {close,open(url){
    close();
    el("open").textContent="讀取中…";el("open").classList.add("idle");
    if(!url)return say(errors.offline,true);
    endpoint=url;void run({mode:"read"},true);
    timer=setInterval(()=>{if(!document.hidden&&!posting&&!dialog.open&&!el("refresh").disabled)void run({mode:"read"});},15000);
  }};
}
