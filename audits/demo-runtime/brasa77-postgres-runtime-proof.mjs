// Real PostgreSQL integration via psql in disposable CI only. No production endpoint.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createBrasa77PostgresRuntime} from '../../src/server/brasa77-demo-postgres.ts';
assert.equal(process.env.PGHOST,'127.0.0.1');
assert.equal(process.env.PGDATABASE,'brasa77_test');
const literal=v=>"'"+String(v).replaceAll("'","''")+"'";
const run=(sql,role=true)=>{
 const p=spawnSync('psql',['-X','-qAt','--set','ON_ERROR_STOP=1'],{encoding:'utf8',input:(role?'SET ROLE neroxa_food_demo_runtime_v1;\n':'')+sql});
 if(p.status!==0)throw Error('SQL failed: '+p.stderr);
 return p.stdout.trim();
};
const query=async(sql,values)=>{
 // Test-only driver: fixed SQL from runtime, quote literals, no user-controlled SQL.
 const s=sql.replace(/\$(\d+)/g,(_,n)=>literal(values[Number(n)-1]));
 const raw=run(s);
 return {rows:[{result:raw?JSON.parse(raw):null}]};
};
const runtime=createBrasa77PostgresRuntime({assertReviewedDemoAdmission:async()=>{},reserveIngress:async()=>true,connect:async()=>({query,release(){}})});
const host='https://mvp.neroxa.ia.br';
const req=async(action,body={},cookie='')=>runtime(new Request(host+'/api/demo/'+action,{method:'POST',headers:{origin:host,'content-type':'application/json',cookie},body:JSON.stringify(body)}));
let r=await req('catalog');assert.equal(r.status,503,'DRAFT must stay closed');
run("UPDATE neroxa_food_demo_v1.shop SET state='READY' WHERE host='mvp.neroxa.ia.br';",false);
r=await req('catalog');assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];const catalog=(await r.json()).catalog;
assert.equal(catalog.products.length,6);assert.equal(catalog.demo.gateway_configured,false);
const burger=catalog.products.find(x=>x.slug==='brasa-double'),addon=catalog.addon_groups[0].addons[0],zone=catalog.delivery_zones[0];
const payload={intentId:'00000000-0000-4000-8000-000000000999',fulfillment:'DELIVERY',zoneId:zone.id,items:[{productId:burger.id,quantity:1,addonIds:[addon.id]}]};
r=await req('checkout',payload,cookie);assert.equal(r.status,200);const order=await r.json();assert.equal(order.amountCents,5080);
r=await req('checkout',payload,cookie);assert.equal((await r.json()).orderId,order.orderId);
r=await req('admin/transition',{orderId:order.orderId,expectedStatus:'RECEIVED',nextStatus:'CONFIRMED'},cookie);assert.notEqual(r.status,200);
r=await req('pix',{orderId:order.orderId},cookie);assert.equal(r.status,200);const receipt=await r.json();assert.equal(receipt.financialConfirmation,false);
r=await req('pix',{orderId:order.orderId},cookie);assert.equal((await r.json()).receiptId,receipt.receiptId);
let from='RECEIVED';for(const to of ['CONFIRMED','PREPARING','READY','OUT_FOR_DELIVERY','DELIVERED']){
 r=await req('admin/transition',{orderId:order.orderId,expectedStatus:from,nextStatus:to},cookie);assert.equal(r.status,200,to);assert.equal((await r.json()).status,to);from=to;
}
r=await req('tracking',{orderId:order.orderId},cookie);assert.equal((await r.json()).status,'DELIVERED');
r=await req('catalog');const other=r.headers.get('set-cookie').split(';')[0];
r=await req('tracking',{orderId:order.orderId},other);assert.notEqual(r.status,200);
r=await req('admin/list',{},other);assert.deepEqual((await r.json()).orders,[]);
assert.notEqual((await req('pix',{orderId:order.orderId},other)).status,200);
assert.notEqual((await req('admin/transition',{orderId:order.orderId,expectedStatus:'DELIVERED',nextStatus:'CONFIRMED'},other)).status,200);
assert.equal(run('SELECT count(*) FROM neroxa_food_demo_v1.sessions;',false),'2');
assert.throws(()=>run('SELECT * FROM neroxa_food_demo_v1.orders;'));
assert.throws(()=>run("UPDATE neroxa_food_demo_v1.shop SET state='REVOKED';"));
assert.equal(run('SELECT count(*) FROM neroxa_food_demo_v1.orders;',false),'1');
assert.equal(run('SELECT count(*) FROM neroxa_food_demo_v1.receipts;',false),'1');
assert.equal(run('SELECT count(*) FROM neroxa_food_demo_v1.history;',false),'5');
// Expiry must deny every order action and allow only a fresh catalog capability.
run("UPDATE neroxa_food_demo_v1.sessions SET created_at=statement_timestamp()-interval '3 hours',expires_at=statement_timestamp()-interval '1 hour' WHERE id=(SELECT session_id FROM neroxa_food_demo_v1.orders LIMIT 1);",false);
assert.notEqual((await req('tracking',{orderId:order.orderId},cookie)).status,200);
assert.notEqual((await req('admin/list',{},cookie)).status,200);
r=await req('catalog',{},cookie);assert.equal(r.status,200);
const renewed=r.headers.get('set-cookie').split(';')[0];assert.notEqual(renewed,cookie);
r=await req('admin/list',{},renewed);assert.deepEqual((await r.json()).orders,[]);
assert.notEqual((await req('tracking',{orderId:order.orderId},renewed)).status,200);
r=await req('catalog',{},renewed);assert.equal(r.status,200);assert.equal(r.headers.get('set-cookie'),null);
// Expired but within retention remains; cleanup cannot delete active sessions.
assert.equal(JSON.parse(run('SELECT neroxa_food_demo_v1.cleanup_expired();')).sessionsDeleted,0);
assert.throws(()=>run('DELETE FROM neroxa_food_demo_v1.sessions;'));
assert.throws(()=>run('UPDATE neroxa_food_demo_v1.sessions SET retention_hold=true;'));
// Preserve a separate pinned synthetic evidence session; purge the old order graph.
run("UPDATE neroxa_food_demo_v1.sessions SET retention_hold=true,created_at=statement_timestamp()-interval '28 hours',expires_at=statement_timestamp()-interval '26 hours' WHERE id NOT IN (SELECT session_id FROM neroxa_food_demo_v1.orders) AND id=(SELECT id FROM neroxa_food_demo_v1.sessions WHERE id NOT IN (SELECT session_id FROM neroxa_food_demo_v1.orders) ORDER BY created_at LIMIT 1);",false);
run("UPDATE neroxa_food_demo_v1.sessions SET created_at=statement_timestamp()-interval '28 hours',expires_at=statement_timestamp()-interval '26 hours' WHERE id=(SELECT session_id FROM neroxa_food_demo_v1.orders LIMIT 1);",false);
assert.equal(JSON.parse(run('SELECT neroxa_food_demo_v1.cleanup_expired();')).sessionsDeleted,1);
assert.equal(run('SELECT count(*) FROM neroxa_food_demo_v1.orders;',false),'0');
assert.equal(run('SELECT count(*) FROM neroxa_food_demo_v1.receipts;',false),'0');
assert.equal(run('SELECT count(*) FROM neroxa_food_demo_v1.history;',false),'0');
assert.equal(run('SELECT count(*) FROM neroxa_food_demo_v1.sessions WHERE retention_hold;',false),'1');
assert.equal(run('SELECT count(*) FROM neroxa_food_demo_v1.sessions;',false),'2');
assert.equal(JSON.parse(run('SELECT neroxa_food_demo_v1.cleanup_expired();')).sessionsDeleted,0);
run("UPDATE neroxa_food_demo_v1.shop SET state='REVOKED';",false);
assert.notEqual((await req('tracking',{orderId:order.orderId},cookie)).status,200);
console.log('BRASA77_POSTGRES_HTTP_PASS order persisted, simulated Pix, full transition, isolated sessions, runtime grants');
