import test from 'node:test';
import {confirmDemoPix} from './brasa77-demo-pix-persistence.mjs';
function fixture(){
 const scope={mode:"DEMO",paymentMode:"SIMULATED_ONLY",domain:"mvp.neroxa.ia.br",gatewayConfigured:false,revoked:false,instanceId:"11111111-1111-4111-8111-111111111111",sessionId:"22222222-2222-4222-8222-222222222222",expiresAt:2000};
 const order={id:"33333333-3333-4333-8333-333333333333",instanceId:scope.instanceId,sessionId:scope.sessionId,mode:"DEMO",status:"RECEIVED",amountCents:2990};
 const state={receipt:null,inserts:0,denied:false};
 let tail=Promise.resolve();
 const runtime={assertAdmission:async()=>{if(state.denied)throw Error("denied");}};
 const repository={withTransaction:fn=>{
   const run=tail.then(async()=>{
    const before=state.receipt;const count=state.inserts;
    try{return await fn({lockAuthorizedDemoOrder:async id=>id===order.id?{scope,order}:null,readReceipt:async()=>state.receipt,insertReceiptOnce:async row=>{if(!state.receipt){state.inserts++;state.receipt={...row,receiptId:"44444444-4444-4444-8444-444444444444"};}return state.receipt;}});}
    catch(e){state.receipt=before;state.inserts=count;throw e;}
   });tail=run.catch(()=>{});return run;
 }};
 const args={runtime,repository,request:{action:"SIMULATE_PIX",orderId:order.id},clock:()=>1000};
 return {args,scope,order,state};
}
const cases=[["first receipt persists",async (f,call)=>{const r=await call(f.args);if(!r.simulation||r.financialConfirmation||f.state.inserts!==1)throw Error("bad receipt");}],
["replay uses same receipt",async(f,call)=>{const a=await call(f.args);const b=await call(f.args);if(a.receiptId!==b.receiptId||f.state.inserts!==1)throw Error("duplicate");}],
["concurrent attempts create one receipt",async(f,call)=>{const a=await Promise.all(Array.from({length:10},()=>call(f.args)));if(new Set(a.map(r=>r.receiptId)).size!==1||f.state.inserts!==1)throw Error("duplicate");}],
["existing receipt after order advances",async(f,call)=>{const a=await call(f.args);f.order.status="PREPARING";const b=await call(f.args);if(a.receiptId!==b.receiptId||f.state.inserts!==1)throw Error("duplicate");}],
["reject new receipt after advancement",async(f,call)=>{f.order.status="PREPARING";let rejected=false;try{await call(f.args)}catch{rejected=true}if(!rejected||f.state.inserts)throw Error("not denied");}],
["reject expired replay",async(f,call)=>{await call(f.args);f.scope.expiresAt=999;let rejected=false;try{await call(f.args)}catch{rejected=true}if(!rejected||f.state.inserts!==1)throw Error("not denied");}],
["reject cross-session",async(f,call)=>{f.order.sessionId=f.scope.instanceId;let rejected=false;try{await call(f.args)}catch{rejected=true}if(!rejected||f.state.inserts)throw Error("not denied");}],
["reject real gateway",async(f,call)=>{f.scope.gatewayConfigured=true;let rejected=false;try{await call(f.args)}catch{rejected=true}if(!rejected||f.state.inserts)throw Error("not denied");}],
["reject absent admission",async(f,call)=>{f.state.denied=true;let rejected=false;try{await call(f.args)}catch{rejected=true}if(!rejected||f.state.inserts)throw Error("not denied");}],
["reject client price",async(f,call)=>{f.args.request.amountCents=1;let rejected=false;try{await call(f.args)}catch{rejected=true}if(!rejected||f.state.inserts)throw Error("not denied");}],
["rollback when admission expires before return",async(f,call)=>{let calls=0;f.args.runtime.assertAdmission=async()=>{if(++calls===3)throw Error("expired");};let rejected=false;try{await call(f.args)}catch{rejected=true}if(!rejected||f.state.inserts||f.state.receipt!==null)throw Error("rollback failed");}],
["reject inconsistent stored receipt",async(f,call)=>{await call(f.args);f.state.receipt.amountCents=1;let rejected=false;try{await call(f.args)}catch{rejected=true}if(!rejected||f.state.inserts!==1)throw Error("not denied");}]];
for(const [name,fn] of cases)test(name,()=>fn(fixture(),confirmDemoPix));
