import test from 'node:test';
import assert from 'node:assert/strict';
import {brasa77Admission,reserveBrasa77Ingress,createBrasa77CloudflareWorker,runBrasa77Maintenance} from '../../src/server/brasa77-demo-cloudflare.ts';
const fields=['purpose','decision','project','artifactId','version','host','surface','releaseId','notBefore','keyId'];
const b64=b=>Buffer.from(b).toString('base64url');
async function fixture(){
 const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);
 const raw=await crypto.subtle.exportKey('raw',pair.publicKey);
 const keyId=Buffer.from(await crypto.subtle.digest('SHA-256',raw)).toString('hex');
 const version='11111111-1111-4111-8111-111111111111',releaseId='22222222-2222-4222-8222-222222222222';
 const payload={purpose:'NEROXA_BRASA77_DEMO_RELEASE_V1',decision:'ALLOW_BRASA77_DEMO_RUNTIME',project:'iefaoaqzltvpfabyeelj',artifactId:'a'.repeat(64),version,host:'mvp.neroxa.ia.br',surface:'brasa77-demo',releaseId,notBefore:Date.now()-1000,keyId};
 const signed=async p=>JSON.stringify({payload:p,signature:b64(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(JSON.stringify(fields.map(k=>p[k])))))});
 let row={release_id:releaseId,release_json:await signed(payload),enabled:1,revoked_at:null};
 const counts=new Map();let reads=0;
 const env={DEMO_ARTIFACT_ID:payload.artifactId,DEMO_PUBLIC_KEY:b64(raw),DEMO_KEY_ID:keyId,DEMO_VERSION:{id:version},DEMO_QUOTA_SECRET:'synthetic-only-'.repeat(3),DEMO_HYPERDRIVE:{connectionString:'synthetic-only'},ASSETS:{fetch:async()=>new Response('asset')},DEMO_CONTROL:{withSession(mode){assert.equal(mode,'first-primary');return {prepare(sql){return {bind(...args){return {async first(){if(sql.startsWith('SELECT')){reads++;return row;}const [bucket,id,limit]=args,key=bucket+':'+id,n=counts.get(key)||0;if(n>=limit)return null;counts.set(key,n+1);return {hits:n+1};}}}}}}}}};
 return {env,payload,signed,row,replace:r=>row=r,reads:()=>reads,counts};
}
test('signed exact admission, fresh revocation, no unsigned or mismatched version',async()=>{
 const f=await fixture(),admit=brasa77Admission(f.env);
 await admit();f.replace({...f.row,enabled:0});await assert.rejects(admit);assert.equal(f.reads(),2);
 f.replace({...f.row,release_json:await f.signed({...f.payload,host:'food.neroxa.ia.br'})});await assert.rejects(admit);
 f.replace(f.row);f.env.DEMO_VERSION.id='33333333-3333-4333-8333-333333333333';await assert.rejects(admit);
});
test('asset route fails closed without admission, never opens database',async()=>{
 const f=await fixture();let opens=0;const worker=createBrasa77CloudflareWorker(f.env,()=>{opens++;throw Error('unexpected');});
 const req=new Request('https://mvp.neroxa.ia.br/');
 assert.equal((await worker(req)).status,200);f.replace(null);assert.equal((await worker(req)).status,503);assert.equal(opens,0);
});
const req=()=>{const r=new Request('https://mvp.neroxa.ia.br/api/demo/catalog',{method:'POST',headers:{origin:'https://mvp.neroxa.ia.br','content-type':'application/json','cf-connecting-ip':'203.0.113.5'},body:'{}'});Object.defineProperty(r,'cf',{value:{colo:'GRU'}});return r;};
test('atomic quota denial and no raw IP persisted',async()=>{
 const f=await fixture();for(let n=0;n<30;n++)assert.equal(await reserveBrasa77Ingress(req(),f.env),true);
 assert.equal(await reserveBrasa77Ingress(req(),f.env),false);assert.ok([...f.counts.keys()].every(k=>!k.includes('203.0.113.5')));
 assert.equal(await reserveBrasa77Ingress(new Request('https://mvp.neroxa.ia.br/'),f.env),false);
});
test('wrong DB identity fails closed before any DEMO procedure',async()=>{
 const f=await fixture();let statements=[],closed=0;
 const worker=createBrasa77CloudflareWorker(f.env,()=>({connect:async()=>{},query:async(sql)=>{statements.push(sql);return {rows:[{role:'postgres',session_role:'postgres',db:'postgres'}]};},end:async()=>{closed++;}}));
 assert.equal((await worker(req())).status,503);assert.equal(statements.length,1);assert.equal(closed,1);
});

test('maintenance is scheduled-only, admitted, bounded, and checks dedicated database identity',async()=>{
 const f=await fixture(),operations=[];let closed=0;
 const original=f.env.DEMO_CONTROL.withSession;
 f.env.DEMO_CONTROL.withSession=mode=>{const db=original(mode);return {prepare(sql){if(!sql.startsWith('DELETE'))return db.prepare(sql);return {bind(cutoff){return {async run(){operations.push({sql,cutoff});return {success:true,meta:{changes:3}};}}}};}}};
 const now=()=>1800000000000;
 const makeClient=()=>({connect:async()=>{},query:async(sql)=>{operations.push({sql});return {rows:[sql.startsWith('SELECT current_user')?{role:'neroxa_food_demo_runtime_v1',session_role:'neroxa_food_demo_runtime_v1',db:'postgres'}:{result:{sessionsDeleted:2}}]};},end:async()=>{closed++;}});
 await assert.rejects(()=>runBrasa77Maintenance(f.env,makeClient,'* * * * *',now));assert.equal(operations.length,0);
 const result=await runBrasa77Maintenance(f.env,makeClient,'*/5 * * * *',now);
 assert.deepEqual(result,{ingressDeleted:3,sessionCleanup:{sessionsDeleted:2}});
 assert.equal(operations[0].cutoff,Math.floor(now()/60000)-1440);
 assert.match(operations[0].sql,/WHERE bucket<\? ORDER BY bucket,identity LIMIT 1000/);
 assert.equal(operations[2].sql,'SELECT neroxa_food_demo_v1.cleanup_expired() AS result');
 assert.equal(closed,1);f.replace(null);
 await assert.rejects(()=>runBrasa77Maintenance(f.env,makeClient,'*/5 * * * *',now));
 assert.equal(operations.length,3);
});
