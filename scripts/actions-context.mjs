import {appendFileSync,readFileSync} from "node:fs";

// Workflow files only start these scripts. Everything a decision needs comes
// from the runner's own environment and event payload, so changing CI behavior
// changes scripts, not .github/workflows. GitHub refuses to let Auto Sync push
// workflow-file changes into forks, so each workflow edit costs every fork
// owner a manual Sync fork.
export function actionsContext(env=process.env){
  let event={};
  if(env.GITHUB_EVENT_PATH){
    try{event=JSON.parse(readFileSync(env.GITHUB_EVENT_PATH,"utf8"))??{};}
    catch{event={};}
  }
  return {
    repository:env.GITHUB_REPOSITORY??"",
    eventName:env.GITHUB_EVENT_NAME??"",
    ref:env.GITHUB_REF??"",
    sha:env.GITHUB_SHA??"",
    baseRef:env.GITHUB_BASE_REF||event.pull_request?.base?.ref||"",
    defaultBranch:event.repository?.default_branch||"main",
    fork:event.repository?.fork===true,
    inputs:event.inputs&&typeof event.inputs==="object"?event.inputs:{},
  };
}

// workflow_dispatch payloads carry inputs as strings; accept real booleans too.
export function inputEnabled(context,name){
  return context.eventName==="workflow_dispatch" && String(context.inputs?.[name])==="true";
}

export function writeOutputs(outputs,env=process.env){
  if(!env.GITHUB_OUTPUT)return;
  const lines=Object.entries(outputs).map(([key,value])=>`${key}=${value??""}`);
  appendFileSync(env.GITHUB_OUTPUT,`${lines.join("\n")}\n`);
}

export function writeSummary(markdown,env=process.env){
  if(env.GITHUB_STEP_SUMMARY)appendFileSync(env.GITHUB_STEP_SUMMARY,markdown);
}
