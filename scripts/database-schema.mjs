import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {GAME_DIRECTORY} from "./game-content.mjs";

// The site is released by Actions, but these files are applied to the account
// database by hand. Each records its version there when it is applied, so a
// release can stop until the database has caught up. Listed in apply order:
// applying game-security.sql clears the versions of the files after it.
export const DATABASE_FILES=["game-security.sql","save-rejections.sql","account-deletion.sql","cloud-warehouse.sql","cloud-bag.sql"];
const MARKER=/^  values \('([\w.-]+)',(\d+)\)(;?) -- fingerprint ([a-f0-9]{12})$/gm;

// Comments and blank lines do not change what the database runs.
export function sqlFingerprint(text){
  const code=text.replace(MARKER,"").split("\n").map(line=>line.trimEnd()).filter(line=>line && !/^\s*--/.test(line));
  return createHash("sha256").update(code.join("\n")).digest("hex").slice(0,12);
}

export function sqlVersion(text,file){
  const markers=[...text.matchAll(MARKER)];
  if(markers.length!==1 || markers[0][1]!==file)throw new Error(`server/${file} 缺少資料庫版本標記。`);
  return {version:Number(markers[0][2]),fingerprint:markers[0][4]};
}

export function updateVersion(text,file){
  const {version,fingerprint}=sqlVersion(text,file);
  const current=sqlFingerprint(text);
  return current===fingerprint?text:text.replace(MARKER,(_,name,old,end)=>`  values ('${name}',${version+1})${end} -- fingerprint ${current}`);
}

export function expectedVersions(root=process.cwd()){
  return Object.fromEntries(DATABASE_FILES.map(file=>[file,sqlVersion(readFileSync(join(root,"server",file),"utf8"),file).version]));
}

// Only the public browser key is used. The function returns file names and
// version numbers, nothing about players.
export async function liveVersions({supabaseUrl,publishableKey},{request=fetch,attempts=3,wait=5000}={}){
  let problem;
  for(let attempt=1;attempt<=attempts;attempt++){
    if(attempt>1)await new Promise(done=>setTimeout(done,wait));
    try{
      const response=await request(`${supabaseUrl}/rest/v1/rpc/ro_schema_versions`,{
        headers:{apikey:publishableKey},signal:AbortSignal.timeout(10000),redirect:"error",
      });
      const body=await response.json().catch(()=>null);
      // The database answered, but has never had a versioned file applied.
      if(response.status===404 && body?.code==="PGRST202")return {};
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      if(!body || typeof body!=="object" || Array.isArray(body) || !Object.values(body).every(Number.isSafeInteger))throw new Error("回應格式不符");
      return body;
    }catch(error){problem=error;}
  }
  throw new Error(`讀不到正式帳號資料庫的版本（${problem.cause?.code??problem.message}），無法確認 SQL 是否已套用。請確認 ${supabaseUrl} 正常後重新執行。`);
}

// A database ahead of this revision is fine, so an older release can go out.
export function outdatedFiles(expected,live){
  const first=DATABASE_FILES.findIndex(file=>!(live[file]>=expected[file]));
  return first<0?[]:DATABASE_FILES.slice(first);
}

export async function requireDatabase({root=process.cwd(),...options}={}){
  const config=JSON.parse(readFileSync(join(root,GAME_DIRECTORY,"cloud-save-config.json"),"utf8"));
  const expected=expectedVersions(root);
  const live=await liveVersions(config,options);
  const files=outdatedFiles(expected,live);
  if(files.length)throw new Error(`正式帳號資料庫尚未套用這個版本的 SQL。請依序套用 ${files.map(file=>`server/${file}（需要版本 ${expected[file]}，目前 ${live[file]??"無"}）`).join("、")}，再重新執行。`);
  return expected;
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv[2]==="update"){
      for(const file of DATABASE_FILES){
        const path=join("server",file),text=readFileSync(path,"utf8"),next=updateVersion(text,file);
        if(next!==text)writeFileSync(path,next);
        console.log(`${path}：版本 ${sqlVersion(next,file).version}${next===text?"，不變":"，已更新"}`);
      }
    }else if(process.argv[2]==="check"){
      console.log(`正式帳號資料庫已套用需要的 SQL：${JSON.stringify(await requireDatabase())}`);
    }else throw new Error("用法：node scripts/database-schema.mjs check|update");
  }catch(error){console.error(error.message);process.exitCode=1;}
}
