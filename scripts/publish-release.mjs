import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {contentPlan,githubGet,localGameTree} from "./game-content.mjs";
import {LEGACY_RELEASE_BRANCH,UPSTREAM_REPOSITORY} from "./ci-policy.mjs";
import {actionsContext} from "./actions-context.mjs";

// The default branch is the release forks copy and sync. The legacy branch
// mirrors it for older downstream Auto Sync copies until they update once.
export function releaseBranches(defaultBranch="main"){
  return [defaultBranch,LEGACY_RELEASE_BRANCH];
}

async function currentRef(get,repository,branch){
  try{
    const current=await get(`/repos/${repository}/git/ref/heads/${branch}`);
    const sha=current.object?.sha;
    if(!/^[a-f0-9]{40}$/.test(sha))throw new Error(`Invalid ${branch} branch revision`);
    return sha;
  }catch(error){
    if(error.status===404)return null;
    throw error;
  }
}

// Every release branch must reach the new revision by fast-forward. Checked
// before deployment, so a hotfix left on main cannot strand a live release.
export async function releaseReadiness({get,repository,sha,defaultBranch="main"}){
  if(repository.toLowerCase()!==UPSTREAM_REPOSITORY.toLowerCase())throw new Error("Only the upstream project publishes the release channel");
  if(!/^[a-f0-9]{40}$/.test(sha))throw new Error("Invalid release revision");
  const updates=[];
  for(const branch of releaseBranches(defaultBranch)){
    const previous=await currentRef(get,repository,branch);
    if(previous===sha)continue;
    if(previous){
      const comparison=await get(`/repos/${repository}/compare/${previous}...${sha}`);
      if(comparison.status!=="ahead")throw new Error(`${branch} 有發布版本以外的提交或已超前；請先把 ${branch} 合併回 dev，再重新發布。`);
    }else if(branch===defaultBranch){
      throw new Error(`Missing ${branch} branch`);
    }
    updates.push({branch,previous});
  }
  return updates;
}

export async function publishRelease({get,write,repository,sha,entries,defaultBranch="main"}){
  const updates=await releaseReadiness({get,repository,sha,defaultBranch});
  // Also permits publishing maintenance-only commits whose game bytes are
  // already live. No Pages redeployment or duplicate Bot announcement is needed.
  const plan=await contentPlan({get,repository,branch:null,entries});
  if(plan.changed)throw new Error("This game content has not been successfully deployed; release channel unchanged");
  for(const {branch,previous} of updates){
    if(previous)await write("PATCH",`/repos/${repository}/git/refs/heads/${branch}`,{sha,force:false});
    else await write("POST",`/repos/${repository}/git/refs`,{ref:`refs/heads/${branch}`,sha});
  }
  return {updated:updates.length>0,sha,branches:updates.map(update=>update.branch)};
}

async function githubWrite(method,path,body){
  if(!process.env.GH_TOKEN)throw new Error("Missing release-channel write credential");
  const response=await fetch(`https://api.github.com${path}`,{
    method,headers:{Accept:"application/vnd.github+json","Content-Type":"application/json",Authorization:`Bearer ${process.env.GH_TOKEN}`,"X-GitHub-Api-Version":"2026-03-10"},
    body:JSON.stringify(body),signal:AbortSignal.timeout(30000),redirect:"error",
  });
  if(!response.ok)throw new Error(`GitHub HTTP ${response.status} while publishing the release channel`);
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const context=actionsContext();
    const sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
    if(sha!==context.sha)throw new Error("Checkout does not match the validated workflow revision");
    const result=await publishRelease({get:githubGet,write:githubWrite,repository:context.repository,sha,defaultBranch:context.defaultBranch,entries:localGameTree()});
    console.log(`Published release ${result.sha}; updated ${result.branches.join(", ")||"nothing"}.`);
  }catch(error){console.error(error.message);process.exitCode=1;}
}
