import test from "node:test";
import assert from "node:assert/strict";
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {publishRelease,releaseReadiness} from "../scripts/publish-release.mjs";
import {syncRelease,githubMergeUpstream,VALIDATION_BRANCH} from "../scripts/sync-release.mjs";
import {GAME_DIRECTORY} from "../scripts/game-content.mjs";
import {UPSTREAM_REPOSITORY} from "../scripts/ci-policy.mjs";

const a="a".repeat(40),b="b".repeat(40),c="c".repeat(40);
const entries=[{path:`${GAME_DIRECTORY}/index.html`,mode:"100644",type:"blob",sha:a}];
const missing=()=>{const error=new Error("Not found");error.status=404;throw error;};

function releaseFixture({main=c,published=c,status={},tree=entries,deploymentRef="dev"}={}){
  const writes=[];
  const refs={main,published};
  const get=async path=>{
    if(path.includes("/deployments?"))return [{id:1,sha:b,ref:deploymentRef,environment:"github-pages"}];
    if(path.includes("/statuses?"))return [{state:"success"}];
    if(path.includes("/git/trees/"))return {truncated:false,tree};
    const ref=path.match(/\/git\/ref\/heads\/(.+)$/);
    if(ref)return refs[ref[1]]?{object:{sha:refs[ref[1]]}}:missing();
    const compare=path.match(/\/compare\/([a-f0-9]{40})\.\.\.([a-f0-9]{40})$/);
    if(compare)return {status:status[compare[1]]??"ahead"};
    assert.fail(path);
  };
  return {writes,input:{get,write:async(...args)=>writes.push(args),repository:UPSTREAM_REPOSITORY,sha:a,entries}};
}

test("a release fast-forwards main, which forks copy, and mirrors it to published for older forks",async()=>{
  const {input,writes}=releaseFixture();
  assert.deepEqual(await publishRelease(input),{updated:true,sha:a,branches:["main","published"]});
  assert.deepEqual(writes,[
    ["PATCH",`/repos/${UPSTREAM_REPOSITORY}/git/refs/heads/main`,{sha:a,force:false}],
    ["PATCH",`/repos/${UPSTREAM_REPOSITORY}/git/refs/heads/published`,{sha:a,force:false}],
  ]);
});

test("a release deployed from dev is found as the live baseline",async()=>{
  for(const deploymentRef of ["dev","main","refs/heads/dev"]){
    const {input}=releaseFixture({deploymentRef});
    assert.equal((await publishRelease(input)).updated,true);
  }
});

test("repeating a release writes nothing, and a missing published mirror is created",async()=>{
  const same=releaseFixture({main:a,published:a});
  assert.deepEqual(await publishRelease(same.input),{updated:false,sha:a,branches:[]});
  assert.deepEqual(same.writes,[]);
  const fresh=releaseFixture({main:a,published:null});
  await publishRelease(fresh.input);
  assert.deepEqual(fresh.writes,[["POST",`/repos/${UPSTREAM_REPOSITORY}/git/refs`,{ref:"refs/heads/published",sha:a}]]);
});

test("main or published with commits outside the release is never overwritten",async()=>{
  for(const status of ["behind","diverged"]){
    for(const branch of ["main","published"]){
      const fixture=releaseFixture({[branch]:b,status:{[b]:status}});
      await assert.rejects(publishRelease(fixture.input),new RegExp(`${branch} 有發布版本以外的提交`));
      assert.deepEqual(fixture.writes,[]);
    }
  }
});

test("the pre-deployment check reports which branches the release will move",async()=>{
  const {input}=releaseFixture({published:a});
  assert.deepEqual(await releaseReadiness(input),[{branch:"main",previous:c}]);
  const diverged=releaseFixture({status:{[c]:"diverged"}});
  await assert.rejects(releaseReadiness(diverged.input),/合併回 dev/);
  const noMain=releaseFixture({main:null});
  await assert.rejects(releaseReadiness(noMain.input),/Missing main/);
});

test("unpublished game bytes and an absent successful deployment cannot advance a release",async()=>{
  const changed=releaseFixture({tree:[{...entries[0],sha:c}]});
  await assert.rejects(publishRelease(changed.input),/not been successfully deployed/);
  assert.deepEqual(changed.writes,[]);
  const first=releaseFixture();
  const original=first.input.get;
  first.input.get=async path=>path.includes("/deployments?")?[]:original(path);
  await assert.rejects(publishRelease(first.input),/not been successfully deployed/);
  assert.deepEqual(first.writes,[]);
});

test("forks and unexpected GitHub failures cannot publish the upstream channel",async()=>{
  const fixture=releaseFixture();
  await assert.rejects(publishRelease({...fixture.input,repository:"another/fork"}),/Only the upstream/);
  const original=fixture.input.get;
  fixture.input.get=async path=>{
    if(path.includes("/git/ref/")){const error=new Error("GitHub HTTP 403");error.status=403;throw error;}
    return original(path);
  };
  await assert.rejects(publishRelease(fixture.input),/403/);
  assert.deepEqual(fixture.writes,[]);
});

async function withFork(run,{branch="main"}={}){
  const directory=mkdtempSync(join(tmpdir(),"ro-release-sync-"));
  const upstream=join(directory,"upstream"),origin=join(directory,"fork.git"),checkout=join(directory,"checkout");
  mkdirSync(upstream);
  const git=(cwd,...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:"pipe"}).trim();
  try{
    git(upstream,"init","-b","main");git(upstream,"config","user.name","CI test");git(upstream,"config","user.email","ci-test@example.invalid");
    writeFileSync(join(upstream,"game.txt"),"released A");
    git(upstream,"add",".");git(upstream,"commit","-m","Release A");
    const initial=git(upstream,"rev-parse","HEAD");
    git(upstream,"branch","dev");
    git(directory,"init","--bare",`--initial-branch=${branch}`,origin);
    git(upstream,"push",origin,`HEAD:refs/heads/${branch}`);
    git(directory,"clone","--quiet",origin,checkout);
    git(checkout,"config","user.name","CI test");git(checkout,"config","user.email","ci-test@example.invalid");
    const commit=(text,ref="main")=>{
      git(upstream,"checkout","-q",ref);
      writeFileSync(join(upstream,"game.txt"),text);git(upstream,"commit","-am",text);
      const sha=git(upstream,"rev-parse","HEAD");
      git(upstream,"checkout","-q","main");
      return sha;
    };
    const customize=()=>{
      writeFileSync(join(checkout,"custom.txt"),"my changes");git(checkout,"add",".");git(checkout,"commit","-m","Fork customization");
      git(checkout,"push","-q","origin",`HEAD:refs/heads/${branch}`);
      return git(checkout,"rev-parse","HEAD");
    };
    await run({git,upstream,origin,checkout,initial,commit,customize,branch});
  }finally{rmSync(directory,{recursive:true,force:true});}
}

test("Auto Sync fast-forwards the fork's default branch to the upstream release only",async()=>{
  await withFork(async({git,upstream,origin,checkout,initial,commit})=>{
    commit("unreleased B","dev");
    assert.deepEqual(await syncRelease({cwd:checkout,upstream,branch:"main",defaultBranch:"main"}),{updated:false,sha:initial,branch:"main",reason:"已是最新正式版，不需同步。"});
    const released=commit("released C");
    const result=await syncRelease({cwd:checkout,upstream,branch:"main",defaultBranch:"main"});
    assert.equal(result.updated,true);
    assert.equal(git(origin,"rev-parse","refs/heads/main"),released);
    assert.equal(git(checkout,"rev-parse","HEAD"),initial);
    assert.equal(readFileSync(join(checkout,"game.txt"),"utf8"),"released A");
    assert.equal(git(origin,"for-each-ref","--format=%(refname)","refs/heads/published"),"");
  });
});

test("a renamed default branch is synced from upstream main",async()=>{
  await withFork(async({git,upstream,origin,checkout,commit})=>{
    const released=commit("released B");
    assert.equal((await syncRelease({cwd:checkout,upstream,branch:"release",defaultBranch:"release"})).updated,true);
    assert.equal(git(origin,"rev-parse","refs/heads/release"),released);
  },{branch:"release"});
});

test("a fork that already contains the release keeps its own commits without syncing",async()=>{
  await withFork(async({git,origin,upstream,checkout,customize})=>{
    const own=customize();
    const result=await syncRelease({cwd:checkout,upstream,branch:"main",defaultBranch:"main",mergeUpstream:()=>assert.fail("no merge needed")});
    assert.equal(result.updated,false);
    assert.match(result.reason,/另有自己的修改/);
    assert.equal(git(origin,"rev-parse","refs/heads/main"),own);
  });
});

test("customized forks are merged like Sync fork, and never force-pushed",async()=>{
  await withFork(async({git,origin,upstream,checkout,commit,customize})=>{
    const own=customize();
    commit("released B");
    const calls=[];
    const result=await syncRelease({cwd:checkout,upstream,branch:"main",defaultBranch:"main",mergeUpstream:async branch=>{calls.push(branch);return {sha:c};}});
    assert.deepEqual(calls,["main"]);
    assert.deepEqual([result.updated,result.sha],[true,c]);
    assert.equal(git(origin,"rev-parse","refs/heads/main"),own);
    await assert.rejects(syncRelease({cwd:checkout,upstream,branch:"main",defaultBranch:"main"}),/Sync fork/);
    assert.equal(git(origin,"rev-parse","refs/heads/main"),own);
  });
});

test("a rejected workflow update explains the one-time Sync fork step",async()=>{
  await withFork(async({git,origin,upstream,checkout,commit})=>{
    commit("released B");
    writeFileSync(join(origin,"hooks","pre-receive"),"#!/bin/sh\necho \"refusing to allow a GitHub App to create or update workflow \\`.github/workflows/pages.yml\\` without \\`workflows\\` permission\" >&2\nexit 1\n",{mode:0o755});
    await assert.rejects(syncRelease({cwd:checkout,upstream,branch:"main",defaultBranch:"main"}),/更新了自動化設定.*Sync fork/);
    assert.equal(git(origin,"rev-parse","refs/heads/main"),git(checkout,"rev-parse","HEAD"));
  });
});

test("manual runs from other branches rehearse on the validation branch and never touch main",async()=>{
  await withFork(async({git,origin,upstream,checkout,initial,commit})=>{
    const released=commit("released B");
    assert.equal((await syncRelease({cwd:checkout,upstream,branch:VALIDATION_BRANCH,defaultBranch:"main"})).updated,true);
    assert.equal(git(origin,"rev-parse",`refs/heads/${VALIDATION_BRANCH}`),released);
    assert.equal(git(origin,"rev-parse","refs/heads/main"),initial);
    for(const branch of ["published","feature","dev"]){
      await assert.rejects(syncRelease({cwd:checkout,upstream,branch,defaultBranch:"main"}),/同步只更新/);
    }
    await assert.rejects(syncRelease({cwd:checkout,upstream,branch:"main"}),/Missing default branch/);
  });
});

function mergeRequests({parent=UPSTREAM_REPOSITORY,merge={status:200,ok:true,data:{merge_type:"merge"}}}={}){
  const calls=[];
  const request=async(method,path,body)=>{
    calls.push([method,path,body]);
    if(path==="/repos/a/fork")return {status:200,ok:true,data:{parent:parent?{full_name:parent}:undefined}};
    if(path.endsWith("/merge-upstream"))return merge;
    if(path.endsWith("/git/ref/heads/main"))return {status:200,ok:true,data:{object:{sha:c}}};
    assert.fail(path);
  };
  return {calls,request};
}

test("the Sync fork merge runs only for direct forks of upstream and reports conflicts",async()=>{
  const direct=mergeRequests();
  assert.deepEqual(await githubMergeUpstream("a/fork","main",direct.request),{sha:c});
  assert.deepEqual(direct.calls[1],["POST","/repos/a/fork/merge-upstream",{branch:"main"}]);
  for(const parent of ["someone/ro-survivors-github-page",null]){
    const other=mergeRequests({parent});
    await assert.rejects(githubMergeUpstream("a/fork","main",other.request),/不是直接 fork/);
    assert.equal(other.calls.length,1);
  }
  await assert.rejects(githubMergeUpstream("a/fork","main",mergeRequests({merge:{status:409,ok:false,data:{message:"conflict"}}}).request),/衝突/);
  await assert.rejects(githubMergeUpstream("a/fork","main",mergeRequests({merge:{status:422,ok:false,data:{message:"refusing to allow a GitHub App to create or update workflow"}}}).request),/更新了自動化設定/);
});

test("only problems the fork owner must fix are reported once instead of on every run",async()=>{
  await withFork(async({upstream,checkout,commit,customize,origin})=>{
    customize();
    commit("released B");
    const blocked=await syncRelease({cwd:checkout,upstream,branch:"main",defaultBranch:"main"}).catch(error=>error);
    assert.equal(blocked.needsPlayer,true);
    for(const merge of [{status:409,ok:false,data:{message:"conflict"}},{status:422,ok:false,data:{message:"refusing to allow a GitHub App to create or update workflow"}}]){
      const error=await githubMergeUpstream("a/fork","main",mergeRequests({merge}).request).catch(error=>error);
      assert.equal(error.needsPlayer,true);
    }
    const notDirect=await githubMergeUpstream("a/fork","main",mergeRequests({parent:"someone/else"}).request).catch(error=>error);
    assert.equal(notDirect.needsPlayer,true);
    const outage=await githubMergeUpstream("a/fork","main",mergeRequests({merge:{status:502,ok:false,data:{message:"Bad gateway"}}}).request).catch(error=>error);
    assert.equal(outage.needsPlayer,undefined);
    const unreachable=await syncRelease({cwd:checkout,upstream:join(origin,"missing"),branch:"main",defaultBranch:"main"}).catch(error=>error);
    assert.ok(unreachable instanceof Error);
    assert.equal(unreachable.needsPlayer,undefined);
  });
});
