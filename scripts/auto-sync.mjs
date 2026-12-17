import {spawnSync} from "node:child_process";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {actionsContext,writeOutputs,writeSummary} from "./actions-context.mjs";
import {UPSTREAM_REPOSITORY} from "./ci-policy.mjs";
import {githubMergeUpstream,syncRelease,UPSTREAM_RELEASE_BRANCH,UPSTREAM_URL,VALIDATION_BRANCH} from "./sync-release.mjs";

// .github/workflows/auto-sync.yml runs these commands in order:
//   plan     compare commit ids before the ~190 MB checkout
//   waiting  explain a blocked release that was already reported once
//   sync     update the fork from the upstream release
//   finish   start the Pages deployment when needed
// Steps share a small state file, so the workflow passes nothing but a token.

export function syncBranchFor(context){
  return context.ref===`refs/heads/${context.defaultBranch}`?context.defaultBranch:VALIDATION_BRANCH;
}

export async function autoSyncPlan(context,{latestRelease,compareFork}){
  const syncBranch=syncBranchFor(context);
  let release="";
  try{release=(await latestRelease())??"";}catch{release="";}
  let status="unknown";
  if(release && syncBranch===context.defaultBranch && release===context.sha){
    status="identical";
  }else{
    try{status=(await compareFork(syncBranch))||"unknown";}catch{status="unknown";}
  }
  const download=!["identical","ahead"].includes(status);
  // A stuck sync (conflict, workflow-file refusal) fails once per upstream
  // release and fork revision. Later scheduled runs find this marker and stay
  // green instead of emailing the fork owner every 20 minutes.
  const marker=release && syncBranch===context.defaultBranch?`auto-sync-blocked-${release}-${context.sha}`:"";
  return {
    syncBranch,release,status,download,marker,
    lookup:Boolean(marker) && download && context.eventName==="schedule",
    // A manual run from the default branch also retries the Pages deployment.
    redeploy:context.eventName==="workflow_dispatch" && syncBranch===context.defaultBranch,
  };
}

export function waitingMessage(release){
  return `上游正式版 ${String(release).slice(0,7)} 需要你手動處理，先前已通知過一次。請到 Code → Sync fork → Update branch 更新；處理完或上游發布新版本後會再自動檢查。`;
}

export function shouldDeploy(state){
  return state?.updated===true || state?.redeploy===true;
}

// Only problems the fork owner must fix leave a marker for the cache, so later
// scheduled runs wait quietly. Transient errors fail and retry next time.
export function recordFailure(error,state,env=process.env){
  if(error.needsPlayer && state.marker){
    const directory=join(env.GITHUB_WORKSPACE??".",".auto-sync-blocked");
    mkdirSync(directory,{recursive:true});
    writeFileSync(join(directory,"release"),`${state.release}\n`);
    writeOutputs({save_marker:true},env);
  }
  const followUp=error.needsPlayer?"\n\n同一個正式版只會通知這一次；排程會安靜等待，直到你更新自己的分支或上游發布新版本。":"";
  writeSummary(`### Auto Sync 沒有完成\n\n${error.message}${followUp}\n`,env);
}

async function github(method,path,body){
  const response=await fetch(`https://api.github.com${path}`,{
    method,headers:{Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2026-03-10",Authorization:`Bearer ${process.env.GH_TOKEN}`,...(body?{"Content-Type":"application/json"}:{})},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000),redirect:"error",
  });
  const text=await response.text();
  if(!response.ok)throw new Error(`GitHub HTTP ${response.status} for ${path}`);
  return text?JSON.parse(text):null;
}

function latestUpstreamRelease(){
  const result=spawnSync("git",["ls-remote",UPSTREAM_URL,`refs/heads/${UPSTREAM_RELEASE_BRANCH}`],{encoding:"utf8",timeout:60000});
  if(result.status!==0)return "";
  const sha=result.stdout.split("\t")[0].trim();
  return /^[a-f0-9]{40}$/.test(sha)?sha:"";
}

function compareWithUpstream(repository){
  const [upstreamOwner]=UPSTREAM_REPOSITORY.split("/");
  const [owner]=repository.split("/");
  return async branch=>(await github("GET",`/repos/${repository}/compare/${upstreamOwner}:${UPSTREAM_RELEASE_BRANCH}...${owner}:${encodeURIComponent(branch)}?per_page=1`))?.status;
}

function statePath(env=process.env){
  return join(env.RUNNER_TEMP??".","ro-auto-sync.json");
}
function readState(env){
  try{return JSON.parse(readFileSync(statePath(env),"utf8"));}catch{return {};}
}
function saveState(state,env){
  writeFileSync(statePath(env),JSON.stringify(state));
}

export async function runAutoSync(command,env=process.env){
  const context=actionsContext(env);
  if(command==="plan"){
    const plan=await autoSyncPlan(context,{latestRelease:latestUpstreamRelease,compareFork:compareWithUpstream(context.repository)});
    saveState(plan,env);
    console.log(plan.download
      ?`Upstream release check: ${plan.status}; running the full sync.`
      :`${plan.syncBranch} already includes the upstream release (${plan.status}); nothing to download.`);
    writeOutputs({download:plan.download,lookup:plan.lookup,marker:plan.marker},env);
    return;
  }
  const state=readState(env);
  if(command==="waiting"){
    const message=waitingMessage(state.release);
    console.log(message);
    writeSummary(`### Auto Sync 等待你處理\n\n${message}\n`,env);
    return;
  }
  if(command==="sync"){
    try{
      const result=await syncRelease({
        branch:state.syncBranch,
        defaultBranch:context.defaultBranch,
        mergeUpstream:branch=>githubMergeUpstream(context.repository,branch),
      });
      console.log(result.reason);
      saveState({...state,updated:result.updated},env);
      writeOutputs({updated:result.updated},env);
    }catch(error){
      console.error(error.message);
      recordFailure(error,state,env);
      process.exitCode=1;
    }
    return;
  }
  if(command==="finish"){
    if(!shouldDeploy(state)){
      console.log("No Pages deployment needed.");
      return;
    }
    // Pushes made with the workflow token do not start other workflows.
    await github("POST",`/repos/${context.repository}/actions/workflows/pages.yml/dispatches`,{ref:state.syncBranch});
    console.log(`Started the Pages deployment for ${state.syncBranch}.`);
    return;
  }
  throw new Error(`Unknown Auto Sync command: ${command}`);
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{await runAutoSync(process.argv[2]);}
  catch(error){console.error(error.message);process.exitCode=1;}
}
