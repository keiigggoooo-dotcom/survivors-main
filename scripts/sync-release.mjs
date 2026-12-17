import {execFileSync,spawnSync} from "node:child_process";
import {UPSTREAM_REPOSITORY} from "./ci-policy.mjs";

export const UPSTREAM_URL=`https://github.com/${UPSTREAM_REPOSITORY}.git`;
// Upstream's default branch only holds released versions.
export const UPSTREAM_RELEASE_BRANCH="main";
// A manual run from any other branch rehearses the sync here, never on main.
export const VALIDATION_BRANCH="codex/sync-validation";

// Errors only the fork owner can resolve. Auto Sync reports each one once per
// upstream release and fork revision instead of failing every scheduled run.
export function needsPlayer(message){
  const error=new Error(message);
  error.needsPlayer=true;
  return error;
}

const SYNC_FORK_HINT="請到自己 fork 的 Code → Sync fork → Update branch 更新一次（有衝突時先處理，不要選 Discard commits），之後 Auto Sync 會恢復自動更新。";

function pushFailure(error){
  const detail=`${error.stderr??""}${error.message??""}`;
  if(/workflows?`? permission|refusing to allow/i.test(detail)){
    return needsPlayer(`這次正式版更新了自動化設定（.github/workflows），GitHub 不允許 Auto Sync 代為寫入。${SYNC_FORK_HINT}`);
  }
  return new Error(`無法更新自己的分支：${detail.trim()}`);
}

// Fast-forward the fork's default branch to the upstream release. A fork with
// its own commits is merged like GitHub's Sync fork button; conflicts stop.
export async function syncRelease({cwd=process.cwd(),branch,defaultBranch,upstream=UPSTREAM_URL,mergeUpstream=null}){
  const git=(...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:"pipe"}).trim();
  if(!defaultBranch)throw new Error("Missing default branch");
  if(branch!==defaultBranch && branch!==VALIDATION_BRANCH)throw new Error(`同步只更新預設分支 ${defaultBranch} 或驗證分支 ${VALIDATION_BRANCH}。`);
  git("check-ref-format",`refs/heads/${branch}`);
  git("fetch","--no-tags",upstream,`refs/heads/${UPSTREAM_RELEASE_BRANCH}`);
  const target=git("rev-parse","FETCH_HEAD");
  const found=spawnSync("git",["ls-remote","--exit-code","--heads","origin",`refs/heads/${branch}`],{cwd,encoding:"utf8"});
  if(![0,2].includes(found.status))throw new Error("無法確認自己的分支，停止同步。");
  const push=()=>{
    try{git("push","origin",`${target}:refs/heads/${branch}`);}
    catch(error){throw pushFailure(error);}
  };
  if(found.status===2){
    if(branch===defaultBranch)throw needsPlayer(`找不到預設分支 ${branch}，停止同步。`);
    push();
    return {updated:true,sha:target,branch,reason:`已建立驗證分支 ${branch}，內容為上游正式版。`};
  }
  git("fetch","--no-tags","origin",`refs/heads/${branch}`);
  const previous=git("rev-parse","FETCH_HEAD");
  const ancestor=(older,newer)=>spawnSync("git",["merge-base","--is-ancestor",older,newer],{cwd,stdio:"pipe"}).status===0;
  if(previous===target || ancestor(target,previous)){
    return {updated:false,sha:previous,branch,reason:previous===target?"已是最新正式版，不需同步。":"已包含最新正式版，另有自己的修改，不需同步。"};
  }
  if(ancestor(previous,target)){
    push();
    return {updated:true,sha:target,branch,reason:`已把 ${branch} 更新到上游正式版 ${target}。`};
  }
  if(branch!==defaultBranch || !mergeUpstream){
    throw needsPlayer(`${branch} 有自己的修改，無法直接快轉到上游正式版。${SYNC_FORK_HINT}`);
  }
  const merged=await mergeUpstream(branch);
  return {updated:true,sha:merged.sha??null,branch,reason:`${branch} 有自己的修改，已像 Sync fork 一樣合併上游正式版。`};
}

async function github(method,path,body){
  const response=await fetch(`https://api.github.com${path}`,{
    method,headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2026-03-10",Authorization:`Bearer ${process.env.GH_TOKEN}`,...(body?{"Content-Type":"application/json"}:{})},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000),redirect:"error",
  });
  const text=await response.text();
  return {status:response.status,ok:response.ok,data:text?JSON.parse(text):null};
}

// GitHub's own Sync fork merge. Only used when this fork's parent is the
// upstream project, so a fork of a fork never merges from an unexpected source.
export async function githubMergeUpstream(repository,branch,request=github){
  if(!process.env.GH_TOKEN && request===github)throw new Error("Missing sync credential");
  const repo=await request("GET",`/repos/${repository}`);
  if(!repo.ok)throw new Error(`GitHub HTTP ${repo.status} while reading this fork`);
  if(repo.data?.parent?.full_name?.toLowerCase()!==UPSTREAM_REPOSITORY.toLowerCase()){
    throw needsPlayer(`${branch} 有自己的修改，而且這個 fork 不是直接 fork 自 ${UPSTREAM_REPOSITORY}，Auto Sync 不會自動合併。${SYNC_FORK_HINT}`);
  }
  const result=await request("POST",`/repos/${repository}/merge-upstream`,{branch});
  if(result.status===409)throw needsPlayer(`${branch} 的修改和上游正式版有衝突，Auto Sync 不會覆蓋。${SYNC_FORK_HINT}`);
  if(!result.ok){
    const message=result.data?.message??"";
    if(/workflow/i.test(message))throw pushFailure({message});
    throw new Error(`GitHub HTTP ${result.status} while merging the upstream release: ${message}`);
  }
  const head=await request("GET",`/repos/${repository}/git/ref/heads/${branch}`);
  return {sha:head.ok?head.data?.object?.sha??null:null};
}
