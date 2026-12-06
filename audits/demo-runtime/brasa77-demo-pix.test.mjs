import test from 'node:test';
import assert from 'node:assert/strict';
import {simulateDemoPix} from './brasa77-demo-pix.mjs';
const scope={"mode":"DEMO","paymentMode":"SIMULATED_ONLY","domain":"mvp.neroxa.ia.br","gatewayConfigured":false,"revoked":false,"instanceId":"11111111-1111-4111-8111-111111111111","sessionId":"22222222-2222-4222-8222-222222222222","expiresAt":2000};
const order={"id":"33333333-3333-4333-8333-333333333333","instanceId":"11111111-1111-4111-8111-111111111111","sessionId":"22222222-2222-4222-8222-222222222222","mode":"DEMO","status":"RECEIVED","amountCents":2990};
const fixture=()=>({scope:{...scope},order:{...order},request:{orderId:order.id,action:"SIMULATE_PIX"},now:1000});
test('demo receipt is not a financial confirmation',()=>{const r=simulateDemoPix(fixture());assert.equal(r.simulation,true);assert.equal(r.financialConfirmation,false);assert.equal(r.amountCents,2990);});
const cases=[["commercial order",x=>x.order.mode="COMMERCIAL"],
["live gateway",x=>x.scope.gatewayConfigured=true],
["live mode",x=>x.scope.paymentMode="LIVE"],
["expired session",x=>x.now=2000],
["revoked session",x=>x.scope.revoked=true],
["foreign instance",x=>x.order.instanceId=x.scope.sessionId],
["foreign session",x=>x.order.sessionId=x.scope.instanceId],
["client supplied amount",x=>x.request.amountCents=1],
["foreign order",x=>x.request.orderId=x.scope.instanceId],
["invalid state",x=>x.order.status="CANCELLED"],
["invalid amount",x=>x.order.amountCents=0],
["wrong host",x=>x.scope.domain="food.neroxa.ia.br"]];
for(const [name,mutate] of cases)test(name,()=>{const x=fixture();mutate(x);assert.throws(()=>simulateDemoPix(x));});
