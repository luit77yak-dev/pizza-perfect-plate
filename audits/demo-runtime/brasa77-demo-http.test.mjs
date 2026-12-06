import test from 'node:test';
import assert from 'node:assert/strict';
import {createBrasa77DemoHandler} from '../../src/server/brasa77-demo-http.ts';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={instanceId:id(1),organizationId:id(2),sessionId:id(3),expiresAt:2000,mode:'DEMO',paymentMode:'SIMULATED_ONLY',gatewayConfigured:false};
const order={...scope,orderId:id(4),orderNumber:1,amountCents:3290,status:'RECEIVED',fulfillment:'PICKUP',customer_phone:'not-to-be-exposed'};
const origin='https://mvp.neroxa.ia.br';
function fixture(overrides={}){
 const calls=[];
 const ports={assertReviewedDemoAdmission:async()=>{},reserveIngress:async()=>true,authenticate:async(req,access)=>{calls.push(access);return scope;},execute:async c=>{calls.push(c.action);return c.action==='pix'?{...scope,orderId:id(4),receiptId:id(5),amountCents:3290,simulation:true,financialConfirmation:false}:c.action==='admin/list'?[order]:order;},...overrides};
 return {calls,handler:createBrasa77DemoHandler(ports,()=>1000)};
}
const req=(path,b,host=origin)=>new Request(host+'/api/demo/'+path,{method:'POST',headers:{origin:host,'content-type':'application/json'},body:JSON.stringify(b)});
test('checkout and tracking return public scoped DTO, no PII',async()=>{const f=fixture();const r=await f.handler(req('checkout',{intentId:id(8),fulfillment:'PICKUP',zoneId:null,items:[{productId:id(9),quantity:1,addonIds:[]}]}));assert.equal(r.status,200);assert.equal((await r.json()).customer_phone,undefined);const t=await f.handler(req('tracking',{orderId:id(4)}));assert.equal(t.status,200);assert.equal((await t.json()).orderId,id(4));});
test('simulated receipt and admin list use independent access modes',async()=>{const f=fixture();const p=await f.handler(req('pix',{orderId:id(4)}));assert.equal(p.status,200);assert.equal((await p.json()).financialConfirmation,false);const a=await f.handler(req('admin/list',{}));assert.equal(a.status,200);assert.deepEqual(f.calls,['customer','pix','admin','admin/list']);});
test('client price and real identity fields rejected',async()=>{const f=fixture();const r=await f.handler(req('checkout',{intentId:id(8),fulfillment:'PICKUP',zoneId:null,items:[{productId:id(9),quantity:1,addonIds:[]}],amountCents:1,customer_phone:'123'}));assert.equal(r.status,400);assert.equal(f.calls.length,0);});
test('no admission, no operation',async()=>{const f=fixture({assertReviewedDemoAdmission:async()=>{throw Error('not admitted');}});assert.equal((await f.handler(req('tracking',{orderId:id(4)}))).status,503);assert.deepEqual(f.calls,[]);});
test('expired session, no operation',async()=>{const f=fixture({authenticate:async()=>({...scope,expiresAt:999})});assert.equal((await f.handler(req('tracking',{orderId:id(4)}))).status,403);assert.deepEqual(f.calls,[]);});
test('foreign order response rejected',async()=>{const f=fixture({execute:async()=>({...order,instanceId:id(99)})});assert.equal((await f.handler(req('tracking',{orderId:id(4)}))).status,503);});
test('wrong host never invokes backend',async()=>{const f=fixture();assert.equal((await f.handler(req('tracking',{orderId:id(4)},'https://food.neroxa.ia.br'))).status,404);assert.deepEqual(f.calls,[]);});
test('customer cannot access admin when denied by trusted auth',async()=>{const f=fixture({authenticate:async(req,access)=>access==='admin'?null:scope});assert.equal((await f.handler(req('admin/list',{}))).status,403);assert.deepEqual(f.calls,[]);});
test('live payment result rejected',async()=>{const f=fixture({execute:async()=>({...scope,orderId:id(4),receiptId:id(5),amountCents:3290,simulation:true,financialConfirmation:true})});assert.equal((await f.handler(req('pix',{orderId:id(4)}))).status,503);});
