// Pre-#450 playback for forks that replaced an existing timeline or texture.
// Only changed/removed files are archived here. Unchanged clips still come
// from the game. Never copy these defaults over a fork's own files.
import {cpSync,mkdirSync,readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const archive=fileURLToPath(new URL(".",import.meta.url));
const folder="str/skills/";
export const archivedSkills=new Set(readdirSync(archive)
  .filter(file=>/\.(json|png)$/.test(file)).map(file=>folder+file));

const legacy={
  holy_light: {name:"mix_holy_light",scale:1},
  signum_crucis: {name:"mix_signum_crucis",size:100,ground:true},
  chain_combo: {name:"mix_chain_combo",scale:1},
  brandish_spear: {name:"brandish",second:"brandish2",size:205},
  pierce: {name:"pierce",scale:.6},
  spear_boomerang: {name:"spearboomerang",scale:.65},
  bowling_bash: {name:"bowling",scale:.55},
  shield_charge: {name:"shield_charge",self:true,scale:.72},
  holy_cross: {name:"holy_cross",scale:.62},
  fire_pillar: {name:"firepillar",hit:"firepillarbomb",size:130},
  storm_gust: {name:"stormgust",size:200},
  lord_of_vermilion: {name:"lord",size:410},
  claymore_trap: {name:"claymore",size:215},
  sanctuary: {name:"sanctuary",size:240},
  safety_wall: {name:"safetywall",self:true,scale:.63},
  magnus_exorcismus: {name:"magnus",size:245},
  sonic_blow: {name:"sonicblow",scale:.76},
  venom_dust: {name:"venomdust",size:85},
  divest_weapon: {name:"strip_weapon",scale:.8},
  steal_coin: {name:"steal_coin",scale:.65},
  full_moon_kick: {name:"fullmoon_kick",size:205},
  advanced_assumptio: {name:"asum",self:true,scale:.57},
  advanced_shatter: {name:"melt",size:235},
  advanced_lex_aeterna: {name:"lexaeterna",scale:.6},
  advanced_poison_react: {name:"poisonreact",second:"poisonreact_1st",self:true,scale:.8},
  advanced_strip_armor: {name:"strip_armor",scale:.85},
  advanced_hammer_fall: {name:"black_hammerfall",size:235},
  advanced_soul_burn: {name:"soulburn",size:145},
  advanced_cart_boost: {name:"new_cartboost",bottom:"new_cartboost_bottom",self:true,scale:.45},
  shield_boomerang: {name:"mix_shield_boomerang",projectile:"mix_shield_flight",scale:1},
  venom_knife: {name:"mix_venom_knife",projectile:"mix_knife_flight",scale:1},
  auto_guard: {name:"mix_auto_guard",self:true,scale:1},
  earth_spike: {name:"mix_earth_spike",scale:1},
  heavens_drive: {name:"mix_heavens_drive",bottom:"mix_quake_ground",size:55},
  asura_strike: {name:"mix_asura_strike",scale:1},
  advanced_spider_web: {name:"mix_spider_web",size:100,ground:true},
  advanced_tarot: {name:"mix_tarot",scale:1},
};

export function stageSkillOverrides(assets,source,known,changed,str){
  const overrides=[...changed].filter(path=>path.startsWith(folder));
  if(!overrides.length && !str)return {};
  const restored=new Set();
  const clips=new Set();
  const skills={};
  const read=file=>JSON.parse(readFileSync(file,"utf8"));
  function restore(path){
    if(!archivedSkills.has(path) || changed.has(path) || restored.has(path))return;
    mkdirSync(join(assets,folder),{recursive:true});
    cpSync(join(archive,path.slice(folder.length)),join(assets,path));
    restored.add(path);
  }

  // Inspect the original, not the overlaid JSON. A PNG-only replacement can
  // refer to a layer that the current timeline no longer contains.
  const hasPng=overrides.some(path=>path.endsWith(".png"));
  const usesCustomPng=data=>data.layers.some(layer=>layer.tex.some(tex=>changed.has(folder+tex)));
  for(const path of known){
    if(!path.startsWith(folder) || !path.endsWith(".json"))continue;
    const name=path.slice(folder.length,-5);
    if(changed.has(path) || str?.["str_"+name]){
      clips.add(name);
    }else if(hasPng && !name.endsWith("_min")){
      // Reduced clips reuse many of the same PNGs. Only an explicit low
      // timeline should displace a custom high timeline on low quality.
      const data=read(archivedSkills.has(path)?join(archive,name+".json"):join(assets,path));
      if(usesCustomPng(data))clips.add(name);
    }
  }
  // Restore pairs as a unit, e.g. a custom cart floor needs the old cart too.
  for(const [id,spec] of Object.entries(legacy)){
    const names=[spec.name,spec.second,spec.bottom,spec.hit,spec.projectile].filter(Boolean);
    if(!names.some(name=>clips.has(name)))continue;
    skills[id]=spec;
    for(const name of names)restore(folder+name+".json");
  }
  // Some composites kept their name and playback but changed their layers.
  for(const name of clips)restore(folder+name+".json");
  for(const file of [...overrides,...restored]){
    if(!file.endsWith(".json"))continue;
    const data=read(join(changed.has(file)?source:assets,file));
    for(const layer of data.layers??[])for(const tex of layer.tex??[])restore(folder+tex);
  }
  return {clips:[...clips].sort(),skills,restored};
}
