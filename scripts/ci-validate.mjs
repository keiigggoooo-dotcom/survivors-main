import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {actionsContext,inputEnabled,writeOutputs} from "./actions-context.mjs";
import {ciPolicy,ciRouting,pullRequestFiles} from "./ci-policy.mjs";
import {contentPlan,githubGet,localGameTree} from "./game-content.mjs";
import {requireDatabase} from "./database-schema.mjs";
import {releaseReadiness} from "./publish-release.mjs";

export const UNRELEASED_MAINTENANCE="送到 main 的更新不能包含尚未上線的遊戲內容；遊戲變更請改送 dev，再從 dev 發布。";

// Every decision the Validate job needs, in one step: compare the game with
// the last successful deployment, guard release-branch maintenance PRs,
// confirm a release can fast-forward and its database is ready, then choose tests and deployment.
export async function ciValidate(context,{content,readiness,database,changedFiles}){
  const routing=ciRouting(context);
  const log=[];
  let gameChanged=null,announcementOnly=false;
  const comparePublishedContent=async()=>{
    try{return await content();}
    catch(error){throw new Error(`Game content comparison failed; deployment blocked: ${error.message}`);}
  };
  if(routing.compareContent){
    const plan=await comparePublishedContent();
    gameChanged=plan.changed;
    announcementOnly=plan.announcementOnly===true;
    log.push(`Game publication: ${plan.reason}; deploy=${plan.changed}. Baseline: ${plan.previousSha??"none"}.`);
  }
  if(routing.requireLive){
    const plan=await comparePublishedContent();
    if(plan.changed)throw new Error(UNRELEASED_MAINTENANCE);
    log.push("Release-branch maintenance keeps the already-live game.");
  }
  if(routing.releaseCheck){
    const updates=await readiness();
    log.push(`Release can fast-forward: ${updates.map(update=>update.branch).join(", ")||"already current"}.`);
  }
  // Unchanged game code already runs on this database, so news can go out
  // even while the database is unreachable.
  if(routing.databaseCheck && gameChanged && !announcementOnly){
    try{log.push(`Account database is ready: ${JSON.stringify(await database())}.`);}
    catch(error){
      if(routing.databaseCheck==="require")throw error;
      log.push(`::warning::${error.message}`);
    }
  }
  const policy=ciPolicy({
    repository:context.repository,
    eventName:context.eventName,
    ref:context.ref,
    defaultBranch:context.defaultBranch,
    skipFullTests:inputEnabled(context,"skip_full_tests"),
    changedFiles:context.eventName==="pull_request"?changedFiles():null,
    gameChanged,
  });
  log.push(`CI plan: ${policy.fullTests?"full tests":"lightweight checks"}; deployment ${policy.deploy?"enabled":"disabled"}.`);
  return {...policy,gameChanged,log};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const context=actionsContext();
    const result=await ciValidate(context,{
      content:()=>contentPlan({get:githubGet,repository:context.repository,branch:null,entries:localGameTree()}),
      readiness:()=>releaseReadiness({get:githubGet,repository:context.repository,sha:context.sha,defaultBranch:context.defaultBranch}),
      database:()=>requireDatabase(),
      changedFiles:()=>pullRequestFiles(),
    });
    for(const line of result.log)console.log(line);
    writeOutputs({full_tests:result.fullTests,deploy:result.deploy,game_changed:result.gameChanged??""});
  }catch(error){
    console.error(`::error::${error.message}`);
    process.exitCode=1;
  }
}
