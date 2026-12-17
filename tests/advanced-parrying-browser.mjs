import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const repo=new URL('../',import.meta.url);
const server=spawn('python3',['serve_local.py','--no-browser','--port','0'],{cwd:fileURLToPath(repo)});
let browser;
try {
  const url=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Game server did not start')),10000);
    server.stdout.on('data',bytes=>{
      const match=String(bytes).match(/http:\/\/127\.0\.0\.1:\d+\//);
      if(match){clearTimeout(timer);resolve(match[0]);}
    });
    server.once('error',reject);
  });
  const main=await readFile(new URL('ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js',repo),'utf8');
  const native=await readFile(new URL('ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js',repo),'utf8');
  const rng=Object.fromEntries(['Ha','lJ'].map(name=>[name,native.match(new RegExp('\\b'+name+' as (\\w+)'))[1]]));
  browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({locale:'zh-TW',serviceWorkers:'block'}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://**',route=>route.abort());
  await page.route('**/build/main-B5fPZH1M.js',route=>route.fulfill({contentType:'text/javascript',body:main+`
    window.verifyAdvancedParrying=async()=>{
      const engine=await import('./soul_linker-JI7_ZzFw.js');
      const rng=${JSON.stringify(rng)};
      const chooseRoll=blocked=>{
        for(let seed=0;seed<1000;seed++){
          engine[rng.lJ](seed);
          const first=engine[rng.Ha](),second=engine[rng.Ha]();
          if([first,second].every(roll=>blocked?roll<0.25:roll>=0.25)){engine[rng.lJ](seed);return;}
        }
        throw Error('Could not select a deterministic block roll');
      };
      Gt.hide();document.getElementById('splash').classList.add('hidden');
      const hero={...OI('knight',true),job:'knight',id:'parrying',name:'格擋驗證',slot:0,
        level:99,jobLevel:100,spec:2,secondarySpec:0,advancedJob:'lord_knight',
        look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II()};
      await Zi(hero,undefined,An,'prontera');await W.world3d.whenReady();Es.ticker.stop();
      const game=W,rows=[];game.addWeapon('advanced_parrying');
      const weapon=game.weapons.find(weapon=>weapon.id==='advanced_parrying');
      const attacker=game.spawnEnemy('poring',1,false,{x:game.player.x+90,y:game.player.y});
      attacker.hp=attacker.maxHp=1e8;game.rebuildGrid();
      const prepare=()=>{
        game.god=false;game.state='playing';game.pickShieldUntil=0;
        Object.assign(game.stats,{maxHp:10000,flee:0,armor:0,def:0,damageReduction:0});
        game.stats.ext={};game.hp=10000;
      };
      const hit=(name,blocked,expected,raw=false)=>{
        prepare();chooseRoll(blocked);game.hurtPlayer(100,attacker,raw);
        const lost=10000-game.hp;rows.push({name,lost,expected});
        if(lost!==expected)throw Error(name+': expected '+expected+' HP lost, got '+lost);
      };
      {
        game.buffs.clear();game.time=10;
        hit('Before casting',true,100);
        if(!weapon.fire(game))throw Error('Could not cast Parrying');
        hit('Successful block',true,0);
        hit('Failed block',false,100);
        hit('Successful block on direct damage',true,0,true);
        game.time=15.01;
        hit('After the five-second effect expires',true,100);
        game.buffs.clear();game.time=20;
        weapon.fire(game,{kind:'self',r:0},true);
        hit('Remote visual does not grant protection',true,100);

        game.loadout=yg({...hero,talents:{'advanced_parrying.mastery':5}});
        game.recomputeStats();game.buffs.clear();game.time=30;prepare();
        if(!weapon.fire(game))throw Error('Could not cast mastered Parrying');
        const effect=[...game.buffs.values()].find(buff=>buff.skill==='advanced_parrying');
        if(Math.abs(effect.until-37.5)>1e-8)throw Error('Mastery must extend duration to 7.5 seconds');
        game.time=35.01;hit('Mastery remains active beyond five seconds',true,0);
        game.time=37.51;hit('Mastery effect expires after 7.5 seconds',true,100);
        return rows;
      }
    };
  `}));
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.verifyAdvancedParrying&&!document.querySelector('#sp-play').disabled,null,{timeout:90000});
  const rows=await page.evaluate(()=>window.verifyAdvancedParrying());
  assert.equal(rows.length,8);assert.deepEqual(errors,[]);
  const output=new URL('test-results/advanced-parrying/',repo);await mkdir(output,{recursive:true});
  await writeFile(new URL('verification.json',output),JSON.stringify({passed:true,rows},null,2)+'\n');
  console.log('Parrying native damage verification passed: successful and failed blocks, duration, mastery, and remote visuals.');
} finally {await browser?.close();server.kill();}
