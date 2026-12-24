import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isIP } from 'node:net';
import { createGuideRag, isForbiddenGuideText, plainAnswer } from './guide-rag.mjs';
import { createAccountCheck } from './guide-account.mjs';
import { createGuideModel, readGuideModelKey, MODEL_UNAVAILABLE } from './guide-model.mjs';

const localOrigin = origin => { try {const url=new URL(origin);return url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)&&url.origin===origin;}catch{return false;} };
export function createGuideServer({corpus,allowedOrigins=[],allowLocalhost=false,rateLimit=30,now=Date.now,generate=null,trustProxy=false,requireModel=false,dailyModelLimit=1000,account=null,accountLimit=15,release=null}={}) {
  const rag=createGuideRag(corpus), buckets=new Map();
  let inFlight=0,modelQuestions=0,verifiedAnswers=0,lastVerifiedAt=null,today={day:'',site:0,players:new Map()};
  // The day turns at midnight in Taiwan, like the daily sign-in of the game.
  const usage=()=>{const day=new Date(now()+8*3600000).toISOString().slice(0,10);if(day!==today.day)today={day,site:0,players:new Map()};return today;};
  const quota=player=>{
    if(!player)return {limit:null,remaining:null};
    const {site,players}=usage(),own=Math.max(0,accountLimit-(players.get(player)??0)),left=Math.max(0,dailyModelLimit-site);
    return {limit:accountLimit,remaining:Math.min(own,left),...(own&&!left&&{siteFull:true})};
  };
  if(!Number.isInteger(dailyModelLimit)||dailyModelLimit<1||dailyModelLimit>10000)throw Error('GUIDE_DAILY_MODEL_LIMIT must be 1-10000');
  if(!Number.isInteger(accountLimit)||accountLimit<1||accountLimit>1000)throw Error('GUIDE_ACCOUNT_DAILY_LIMIT must be 1-1000');
  const origins=new Set(allowedOrigins);
  const server=http.createServer(async(req,res)=>{
    const origin=req.headers.origin;
    const allowed=!origin||origins.has(origin)||(allowLocalhost&&localOrigin(origin));
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Vary','Origin');
    const reply=(status,body)=>{if(res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body));};
    if(!allowed)return reply(403,{error:'不允許的遊戲來源。'});
    if(origin)res.setHeader('Access-Control-Allow-Origin',origin);
    const path=new URL(req.url,'http://guide.local').pathname;
    if(req.method==='OPTIONS'){
      res.setHeader('Access-Control-Allow-Methods','POST, GET, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.writeHead(204);return res.end();
    }
    if(path==='/health'&&req.method==='GET')return reply(requireModel&&!generate?503:200,{ok:!requireModel||!!generate,source:'wiki',sections:Object.keys(corpus.chapters).length,passages:corpus.docs.length,version:corpus.fingerprint,release,
      generation:{mode:generate?'ai':'retrieval',model:generate?.model??null,modelQuestions,verifiedAnswers,lastVerifiedAt}});
    if(path!=='/ask'&&path!=='/quota')return reply(404,{error:'找不到問答服務。'});
    if(req.method!=='POST'){res.setHeader('Allow','POST');return reply(405,{error:'請使用 POST。'});}
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))return reply(415,{error:'請傳送 JSON。'});
    // Enable only behind the dedicated internal proxy network. Caddy replaces
    // this header, so players have separate limits without trusting XFF.
    const clientIP=trustProxy&&isIP(req.headers['x-ro-client-ip']??'')?req.headers['x-ro-client-ip']:req.socket.remoteAddress;
    const time=now(),key=clientIP;
    let bucket=buckets.get(key);
    if(!bucket||time-bucket.start>=60000){bucket={start:time,count:0};if(buckets.size>=10000)for(const [ip,value]of buckets)if(time-value.start>=60000)buckets.delete(ip);if(buckets.size>=10000&&!buckets.has(key))return reply(503,{error:'問答服務忙碌，請稍後重試。'});buckets.set(key,bucket);}
    if(++bucket.count>rateLimit){res.setHeader('Retry-After',String(Math.max(1,Math.ceil((60000-(time-bucket.start))/1000))));return reply(429,{error:'詢問太頻繁，請稍後再試。'});}
    let player=null;
    try{
      if(Number(req.headers['content-length'])>65536){req.resume();return reply(413,{error:'問題或存檔摘要過大。'});}
      let bytes=0;const chunks=[];
      for await(const chunk of req){bytes+=chunk.length;if(bytes>65536){reply(413,{error:'問題或存檔摘要過大。'});req.resume();return;}chunks.push(chunk);}
      let body;
      try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return reply(400,{error:'JSON 格式不正確。'});}
      if(!body||Array.isArray(body)||typeof body!=='object')return reply(400,{error:'無效的問答請求。'});
      if(account&&!(player=await account(body.session)))return reply(401,{error:'請先登入帳號再發問。'});
      if(path==='/quota')return reply(200,quota(player));
      let question=body.question;
      // A follow-up is put into words of its own first. The page sends what was asked before; nothing is kept here.
      const earlier=rag.recall(body.history);
      const free=typeof question==='string'&&question.trim()&&question.length<=500&&!isForbiddenGuideText(question)&&inFlight<4&&quota(player).remaining!==0&&usage().site<dailyModelLimit;
      if(free&&generate?.rewrite&&earlier.length&&rag.continues(question)){
        const full=await generate.rewrite({question:question.trim(),earlier});
        if(!isForbiddenGuideText(full))question=full;
      }
      const asked=question!==body.question&&question!==body.question?.trim()?{asked:question}:{};
      // The model reads the question before anything is looked up, when no name in it is one of the game's.
      const heard=free&&generate?.recognize&&rag.lists.unclear(question)?await generate.recognize({question:question.normalize('NFKC').trim(),catalog:rag.lists.catalog}):null;
      let result=(generate||requireModel?rag.modelContext:rag.answer)({question,progress:body.progress,heard});
      question=result.question??question;
      const understood=result.understood;
      const explain=answer=>understood&&answer.status==='answered'&&answer.blocks?{...answer,blocks:[{title:'',text:understood,items:[],sources:[]},...answer.blocks],answer:`${understood}\n\n${answer.answer}`}:answer;
      const listed=result.generation==='wiki'; // Complete already: a question like any other, without the model.
      if(requireModel&&!generate&&result.status==='answered')return reply(503,{error:MODEL_UNAVAILABLE});
      if(generate&&(result.status==='answered'||result.scopeCheck)){
        if(!listed&&inFlight>=4)return reply(503,{error:'圖書館員忙碌中，請稍後重試。'});
        const count=usage(),used=count.players.get(player)??0;
        if(player&&used>=accountLimit)return reply(429,{error:`今天的 ${accountLimit} 題已經問完，台灣時間午夜後可以再問。`,...quota(player)});
        if(count.site>=dailyModelLimit)return reply(503,{error:'今天全站的題數已經用完，台灣時間午夜後可以再問。',...quota(player)});
        if(listed){
          count.site++;if(player)count.players.set(player,used+1);
          const {question:_,understood:__,...ready}=explain(result);
          return reply(200,{...ready,...asked,...quota(player)});
        }
        const controller=new AbortController(),disconnect=()=>controller.abort();
        res.once('close',disconnect);inFlight++;modelQuestions++;count.site++;if(player)count.players.set(player,used+1);
        try{
          const found=result.sources.filter(source=>source.section!=='save');
          result=await generate({question,result,signal:controller.signal});
          const rest=result.status==='answered'?rag.lists.missing(question,result.answer,result.sources):null;
          if(rest)result={...result,sources:rest.sources,blocks:[...result.blocks,rest.block],answer:`${result.answer}\n\n${plainAnswer([rest.block])}`};
          // No answer, but these entries matched: let the player read them.
          if(result.status==='unknown'&&found.length)result={...result,answer:'我沒有找到能直接回答的資料。你要問的是下面其中一個嗎？也可以換個名稱再問一次。',related:found.slice(0,3).map(({text,id,...entry})=>entry)};
          if(result.status==='answered'&&result.generation==='ai'&&result.verified){verifiedAnswers++;lastVerifiedAt=new Date(now()).toISOString();}
        }catch(error){
          // A question the service failed to answer is given back, unless the player left.
          if(player&&!controller.signal.aborted)count.players.set(player,count.players.get(player)-1);
          throw error;
        }
        finally{inFlight--;res.off('close',disconnect);}
      }
      const {scopeCheck,intent,summary,question:_,understood:__,...visible}=explain(result);
      return reply(200,{...visible,...asked,...quota(player)});
    }catch(error){return reply(error.status??500,{error:error.status?error.message:'問答服務暫時無法使用，請稍後重試。',...(player&&quota(player))});}
  });
  server.requestTimeout=15000;server.headersTimeout=10000;
  server.keepAliveTimeout=5000;
  return server;
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const host=process.env.GUIDE_HOST??'127.0.0.1',port=Number(process.env.GUIDE_PORT??8789);
  const corpus=JSON.parse(await readFile(new URL('./guide-corpus.json',import.meta.url),'utf8'));
  const allowedOrigins=(process.env.GUIDE_ALLOWED_ORIGINS??'').split(',').map(value=>value.trim()).filter(Boolean);
  if(host!=='127.0.0.1'&&!allowedOrigins.length)throw Error('Set GUIDE_ALLOWED_ORIGINS before exposing the guide service');
  const requireModel=process.env.GUIDE_REQUIRE_MODEL!=='0';
  if(requireModel&&(!process.env.GUIDE_MODEL_ENDPOINT||!process.env.GUIDE_MODEL))throw Error('Configure a dedicated GUIDE_MODEL_ENDPOINT, GUIDE_MODEL and model credential before enabling AI RAG');
  const apiKey=await readGuideModelKey({file:process.env.GUIDE_MODEL_API_KEY_FILE,inline:process.env.GUIDE_MODEL_API_KEY});
  const generate=process.env.GUIDE_MODEL_ENDPOINT?createGuideModel({endpoint:process.env.GUIDE_MODEL_ENDPOINT,model:process.env.GUIDE_MODEL,apiKey,reasoningEffort:process.env.GUIDE_MODEL_REASONING_EFFORT||undefined}):null;
  const account=process.env.GUIDE_REQUIRE_ACCOUNT==='0'?null:createAccountCheck({url:process.env.GUIDE_ACCOUNT_URL??'',key:process.env.GUIDE_ACCOUNT_KEY});
  const server=createGuideServer({corpus,account,accountLimit:Number(process.env.GUIDE_ACCOUNT_DAILY_LIMIT??15),allowedOrigins,allowLocalhost:host==='127.0.0.1',generate,requireModel,dailyModelLimit:Number(process.env.GUIDE_DAILY_MODEL_LIMIT??1000),trustProxy:process.env.GUIDE_TRUST_PROXY==='1',release:process.env.GUIDE_RELEASE??null});
  server.listen(port,host,()=>console.log(`Game guide listening on http://${host}:${server.address().port}/ (${corpus.docs.length} librarian passages)`));
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
}
