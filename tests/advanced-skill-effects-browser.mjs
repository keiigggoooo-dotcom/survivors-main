import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {ADVANCED_SKILL_EFFECT_EXPECTATIONS as expected} from './advanced-skill-effect-expectations.mjs';
import {auditAdvancedSkills} from './advanced-skill-audit-runtime.mjs';
const repo=new URL('../',import.meta.url),output=new URL(process.env.RO_AUDIT_OUTPUT??'test-results/advanced-skill-effects/',repo);
const server=spawn('python3',['serve_local.py','--no-browser','--port','0'],{cwd:fileURLToPath(repo)});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');let browser;
try {
 const local=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Game server did not start')),10000);
  server.stdout.on('data',bytes=>{const match=String(bytes).match(/http:\/\/127\.0\.0\.1:\d+\//);if(match){clearTimeout(timer);resolve(match[0]);}});
  server.once('error',reject);
 });
 const url=process.env.RO_AUDIT_URL??local,reference=process.env.RO_AUDIT_REF;
 if(reference)assert.ok(process.env.RO_AUDIT_URL,'A frozen reference requires a published audit URL');
 const sourceFile=path=>reference
  ? Promise.resolve(execFileSync('git',['show',reference+':ro-survivors-frontend-2026-12-02/'+path],{cwd:fileURLToPath(repo),maxBuffer:16*1024*1024}))
  : readFile(new URL('ro-survivors-frontend-2026-12-02/'+path,repo));
 const sourceHashes={};
 for(const path of ['build/main-B5fPZH1M.js','build/soul_linker-JI7_ZzFw.js','standalone-advanced-skills.js']){
  const localBytes=await sourceFile(path);
  const response=await fetch(new URL(path+'?audit=all-advanced-skills',url));
  assert.equal(response.status,200,path);const bytes=Buffer.from(await response.arrayBuffer());
  assert.equal(hash(bytes),hash(localBytes),'Audited source mismatch: '+path);sourceHashes[path]=hash(bytes);
 }
 const main=(await sourceFile('build/main-B5fPZH1M.js')).toString();
 const soul=(await sourceFile('build/soul_linker-JI7_ZzFw.js')).toString();
 const rng=Object.fromEntries(['Ha','lJ'].map(name=>[name,soul.match(new RegExp('\\b'+name+' as (\\w+)'))[1]]));
 browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
 const page=await browser.newPage({locale:'zh-TW',serviceWorkers:'block'}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.text().startsWith('Advanced audit:'))console.log(message.text());});
 await page.route('https://**',route=>route.request().url().startsWith(url)?route.continue():route.abort());
 await page.route('**/build/main-B5fPZH1M.js',async route=>{
  const response=await route.fetch();assert.equal(hash(await response.body()),hash(main),'Game source must match the audited version');
  await route.fulfill({contentType:'text/javascript',body:main+`
   window.runAdvancedSkillAudit=async()=>{
    const native=await import('./soul_linker-JI7_ZzFw.js'),protocol=await import('../standalone-party-protocol.js'),rng=${JSON.stringify(rng)};
    const hero=({job,gender})=>({...OI(job,true),job,id:'audit-'+job+gender,name:'技能實測',slot:0,
      level:99,jobLevel:100,spec:0,secondarySpec:1,talents:{},
      advancedJob:glastAdvancement({job,look:{gender}}).id,
      look:{gender,hair:1,hairColor:0,cloth:0},record:II(),stats:{str:20,agi:20,vit:20,int:20,dex:20,luk:10}});
    return (${auditAdvancedSkills.toString()})({hero,skills:advancedSkillsFor,weapons:we,loadout:yg,
      runStats:()=>yt.runStats,damageTakenLabel:d('Daño recibido'),
      damageRows:Dw,damagePanel:()=>yt.dps,damageSummary:g=>fC(g,true),
      partyDamage:g=>wR({time:g.time,coop:{skillTable:()=>[{mid:1,name:'隊友',skills:vR(g)}]}}),
      jobName:c=>glastAdvancement(c).zh,branchName:(c,branch)=>yc[c.job][branch].name,
      copyCandidates:c=>{
        const jobs=ao(c.job),talents=Object.values(It).filter(t=>jobs.includes(t.job));
        // Union of expedition cards across specializations and talent-granted starting skills.
        const learned=[...talents.map(t=>t.learn).filter(Boolean),...advancedSkillsFor(c).map(s=>s.id)];
        const cards=VE(Oc(c).id,learned).map(s=>s.id);
        return [...new Set([...cards,...talents.map(t=>t.start?.skill)])].filter(id=>we[id]?.create);
      },
      validHelp:effect=>protocol.validateBattleData({k:'help',x:0,y:0,h:effect}),
      seed:n=>native[rng.lJ](n),random:()=>native[rng.Ha](),
      progress:value=>console.log('Advanced audit: '+JSON.stringify(value)),
      start:async c=>{cl();Gt.hide();document.getElementById('splash').classList.add('hidden');
        await Zi(c,undefined,An,'prontera');await W.world3d.whenReady();Es.ticker.stop();return W;},
    },${JSON.stringify(expected)});
   };
  `});
 });
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.runAdvancedSkillAudit&&!document.querySelector('#sp-play').disabled,null,{timeout:120000});
 const result=await page.evaluate(()=>window.runAdvancedSkillAudit());
 result.url=url;result.sourceSha256=hash(main);result.sourceHashes=sourceHashes;result.reference=reference??'working-tree';result.baseRevision=execFileSync('git',['rev-parse','HEAD'],{cwd:fileURLToPath(repo)}).toString().trim();result.completedAt=new Date().toISOString();result.pageErrors=errors;
 await mkdir(output,{recursive:true});await writeFile(new URL('verification.json',output),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify({routes:result.routes.length,skills:result.uniqueSkills.length,checks:result.checks,failures:result.failures},null,2));
 assert.deepEqual(errors,[]);assert.equal(result.routes.length,13);assert.ok(result.passed,'Skill effect failures are recorded in verification.json');
}finally{await browser?.close();server.kill();}
