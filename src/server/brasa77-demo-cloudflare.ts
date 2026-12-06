// Review candidate. No route, deployment, secrets, or database changes.
import { createBrasa77SiteWorker } from './brasa77-demo-site-worker.ts';
const project='iefaoaqzltvpfabyeelj', host='mvp.neroxa.ia.br', surface='brasa77-demo';
const role='neroxa_food_demo_runtime_v1';
const fields=['purpose','decision','project','artifactId','version','host','surface','releaseId','notBefore','keyId'];
const hex=/^[0-9a-f]{64}$/, uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Row=Record<string,unknown>;
type Statement={bind:(...v:unknown[])=>{first:()=>Promise<Row|null>;run:()=>Promise<{success:boolean;meta?:{changes?:number}}>}};
type Env={
 DEMO_CONTROL:{withSession:(mode:'first-primary')=>{prepare:(s:string)=>Statement}};
 DEMO_HYPERDRIVE:{connectionString:string};
 DEMO_VERSION:{id:string};
 DEMO_ARTIFACT_ID:string; DEMO_PUBLIC_KEY:string; DEMO_KEY_ID:string; DEMO_QUOTA_SECRET:string;
 ASSETS:{fetch:(request:Request)=>Promise<Response>};
};
type Client={connect:()=>Promise<void>;query:(sql:string,values?:unknown[])=>Promise<{rows:Row[]}>;end:()=>Promise<void>};
const exact=(o:unknown,keys:string[]):o is Row=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const encode=(b:Uint8Array)=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const bytes=(s:unknown,n:number)=>{if(typeof s!=='string'||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('encoding');const b=Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));if(b.length!==n||encode(b)!==s)throw Error('encoding');return b;};
const digest=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
export function brasa77Admission(env:Env,now=Date.now){
 return async()=>{
  const version=env.DEMO_VERSION?.id, artifact=env.DEMO_ARTIFACT_ID,keyId=env.DEMO_KEY_ID;
  if(!uuid.test(version??'')||!hex.test(artifact??'')||!hex.test(keyId??''))throw Error('admission absent');
  const row=await env.DEMO_CONTROL.withSession('first-primary').prepare('SELECT release_id, release_json, enabled, revoked_at FROM brasa77_demo_release_v1 WHERE version_id=?').bind(version).first();
  if(!row||row.enabled!==1||row.revoked_at!==null||typeof row.release_id!=='string'||!uuid.test(row.release_id)||typeof row.release_json!=='string'||row.release_json.length>4096)throw Error('admission absent');
  const obj=JSON.parse(row.release_json);
  if(!exact(obj,['payload','signature'])||!exact(obj.payload,fields))throw Error('invalid admission');
  const p=obj.payload;
  if(p.purpose!=='NEROXA_BRASA77_DEMO_RELEASE_V1'||p.decision!=='ALLOW_BRASA77_DEMO_RUNTIME'||p.project!==project||p.host!==host||p.surface!==surface||p.version!==version||p.artifactId!==artifact||p.keyId!==keyId||p.releaseId!==row.release_id||typeof p.notBefore!=='number'||!Number.isSafeInteger(p.notBefore)||p.notBefore<=0||p.notBefore>now())throw Error('invalid admission');
  const raw=bytes(env.DEMO_PUBLIC_KEY,32);
  if(digest(await crypto.subtle.digest('SHA-256',raw))!==keyId)throw Error('key mismatch');
  const key=await crypto.subtle.importKey('raw',raw,{name:'Ed25519'},false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',key,bytes(obj.signature,64),new TextEncoder().encode(JSON.stringify(fields.map(k=>p[k])))))throw Error('signature mismatch');
 };
}
export async function reserveBrasa77Ingress(request:Request,env:Env,now=Date.now):Promise<boolean>{
 try{
  const cf=(request as Request&{cf?:{colo?:string;worker?:{upstream_zone?:string}}}).cf;
  if(!cf||! /^[A-Z]{3}$/.test(cf.colo??'')||cf.worker?.upstream_zone||request.headers.has('cf-worker')||request.headers.has('cf-connecting-o2o'))return false;
  const ip=request.headers.get('cf-connecting-ip');
  if(!ip||ip.length>45||/[^0-9a-fA-F:.]/.test(ip))return false;
  let canonical=ip;
  if(ip.includes(':')){canonical=new URL('http://['+ip+']/').hostname.toLowerCase();if(!canonical.startsWith('[')||!canonical.endsWith(']'))return false;}
  else if(!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(ip)||ip.split('.').some(x=>Number(x)>255))return false;
  const secret=new TextEncoder().encode(env.DEMO_QUOTA_SECRET??'');if(secret.length<32)return false;
  const key=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const identity=digest(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(JSON.stringify([surface,canonical]))));
  const bucket=Math.floor(now()/60000);if(!Number.isSafeInteger(bucket)||bucket<=0)return false;
  // Provisional review limits, separate from all commercial quotas.
  const db=env.DEMO_CONTROL.withSession('first-primary');
  const sql='INSERT INTO brasa77_demo_ingress_v1(bucket,identity,hits) VALUES(?,?,1) ON CONFLICT(bucket,identity) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits';
  for(const [id,limit] of [['global',120],[identity,30]] as const){
   const row=await db.prepare(sql).bind(bucket,id,limit).first();
   if(!row||typeof row.hits!=='number'||!Number.isInteger(row.hits)||row.hits<1||row.hits>limit)return false;
  }
  return true;
 }catch{return false;}
}
function createBrasa77Connection(env:Env,makeClient:(connectionString:string)=>Client){
 const admit=brasa77Admission(env);
 const connect=async()=>{
  await admit();
  const url=env.DEMO_HYPERDRIVE?.connectionString;
  if(typeof url!=='string'||!url)throw Error('dedicated binding absent');
  const c=makeClient(url);
  try{
   await c.connect();
   const identity=await c.query('SELECT current_user AS role, session_user AS session_role, current_database() AS db');
   const row=identity.rows[0];
   if(identity.rows.length!==1||row?.role!==role||row.session_role!==role||row.db!=='postgres')throw Error('wrong database identity');
   await admit();
   return {query:(sql:string,values:unknown[])=>c.query(sql,values),release:()=>c.end()};
  }catch(e){try{await c.end();}catch{}throw e;}
 };
 return {admit,connect};
}
export function createBrasa77CloudflareWorker(env:Env,makeClient:(connectionString:string)=>Client){
 const {admit,connect}=createBrasa77Connection(env,makeClient);
 return createBrasa77SiteWorker({assertReviewedDemoAdmission:admit,reserveIngress:r=>reserveBrasa77Ingress(r,env),connect},env.ASSETS);
}
// Scheduled-only maintenance. No HTTP endpoint or caller-controlled cutoff.
// Closed/revoked versions must never mutate storage via this handler.
export async function runBrasa77Maintenance(env:Env,makeClient:(connectionString:string)=>Client,cron:string,now=Date.now){
 if(cron!=='*/5 * * * *')throw Error('Unexpected maintenance schedule');
 const {admit,connect}=createBrasa77Connection(env,makeClient);
 await admit();
 const cutoff=Math.floor(now()/60000)-1440;
 if(!Number.isSafeInteger(cutoff)||cutoff<=0)throw Error('Invalid cutoff');
 const result=await env.DEMO_CONTROL.withSession('first-primary').prepare(
  'DELETE FROM brasa77_demo_ingress_v1 WHERE (bucket,identity) IN (SELECT bucket,identity FROM brasa77_demo_ingress_v1 WHERE bucket<? ORDER BY bucket,identity LIMIT 1000)'
 ).bind(cutoff).run();
 if(!result.success)throw Error('Demo ingress maintenance failed');
 await admit();
 const client=await connect();
 try{
  await admit();
  const pg=await client.query('SELECT neroxa_food_demo_v1.cleanup_expired() AS result',[]);
  if(pg.rows.length!==1||!pg.rows[0]?.result)throw Error('Demo session maintenance failed');
  await admit();
  return {ingressDeleted:result.meta?.changes??null,sessionCleanup:pg.rows[0].result};
 }finally{await client.release();}
}
