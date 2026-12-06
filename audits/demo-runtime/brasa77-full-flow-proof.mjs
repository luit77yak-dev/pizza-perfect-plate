// Integration proof: existing Brasa cart + real disposable PostgreSQL + existing tracking/queues.
// It never connects to Supabase or uses a production credential.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {seed} from './brasa77-seed.mjs';
import {prepareCatalogInventory} from './brasa77-provision-inventory.mjs';
import {prepareBrasaCart} from './brasa77-cart.mjs';
import {simulateDemoPix} from './brasa77-demo-pix.mjs';
import {trackingView,operationalQueues} from './brasa77-presentation.mjs';

assert.equal(process.env.PGHOST,'127.0.0.1');
assert.equal(process.env.PGDATABASE,'brasa77_test');
assert.equal(process.env.PGUSER,'brasa77_test');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const instance=id(1),org=id(2),session=id(3),order=id(4),key=id(5);
const now=Date.now();
const draft=prepareCatalogInventory(seed);
assert.equal(draft.activation,false);
const categories=draft.categories.map((c,i)=>({...c,id:id(100+i),active:true}));
const products=draft.products.map((p,i)=>({...p,id:id(200+i),category_id:categories.find(c=>c.slug===p.category_slug).id,active:true,metadata:{...p.metadata,available:true}}));
const groups=draft.addon_groups.map((g,i)=>({...g,id:id(300+i),active:true,products:g.product_slugs.map(s=>({product_id:products.find(p=>p.slug===s).id,sort_order:0})),addons:g.addons.map((a,j)=>({...a,id:id(400+i*50+j),active:true}))}));
const catalog={selection_contract:'GROUP_ADDONS_V1',context:{domain:'mvp.neroxa.ia.br',instance_id:instance,organization_id:org,instance_status:'ACTIVE'},categories,products,addon_groups:groups,delivery_zones:draft.delivery_zones.map(z=>({...z,active:true})),availability:{contract:'INSTANCE_AVAILABILITY_V1',instance_id:instance,configured:true,open:true,checked_at:new Date(now).toISOString()},settings:seed.settings};
const burger=products.find(p=>p.metadata.kind==='BURGER');
const group=groups.find(g=>g.products.some(p=>p.product_id===burger.id));
const zone=catalog.delivery_zones[0];
const cart=prepareBrasaCart(catalog,[{productId:burger.id,quantity:2,addonIds:[group.addons[0].id]}],'DELIVERY',zone.neighborhoods[0],now);
const amount=Math.round(cart.expected_total*100);
assert.equal(amount,Math.round((burger.price+group.addons[0].price_delta)*200+zone.delivery_fee*100));
const scope={mode:'DEMO',paymentMode:'SIMULATED_ONLY',domain:catalog.context.domain,gatewayConfigured:false,revoked:false,instanceId:instance,sessionId:session,expiresAt:now+900000};
const projected=simulateDemoPix({scope,order:{id:order,instanceId:instance,sessionId:session,mode:'DEMO',status:'RECEIVED',amountCents:amount},request:{action:'SIMULATE_PIX',orderId:order},now});
assert.equal(projected.financialConfirmation,false);
assert.equal(projected.amountCents,amount);

const proof=readFileSync(new URL('./brasa77-postgres-proof.sql',import.meta.url),'utf8');
const boundary=proof.indexOf('DO $test$');
assert.ok(boundary>0,'Existing SQL fixture boundary missing');
// Existing fixture DDL and function definitions, not a parallel copy.
const prefix=proof.slice(0,boundary);
const sql=prefix+[
'INSERT INTO demo_sessions VALUES ('+q(instance)+','+q(org)+','+q(session)+",now()+interval '15 minutes',false);",
'INSERT INTO food_order_fixture VALUES ('+q(order)+','+q(instance)+','+q(org)+",1,'DELIVERY','RECEIVED',"+amount+','+q(key)+');',
'INSERT INTO demo_order_scope VALUES ('+q(order)+','+q(instance)+','+q(org)+','+q(session)+','+amount+');',
"SELECT json_build_object('first',confirm_simulation("+[instance,org,session,order].map(q).join(',')+"))::text;",
"SELECT json_build_object('repeat',confirm_simulation("+[instance,org,session,order].map(q).join(',')+"))::text;",
"UPDATE food_order_fixture SET status='PREPARING' WHERE id="+q(order)+' AND instance_id='+q(instance)+';',
"SELECT json_build_object('order',row_to_json(f),'receipt',row_to_json(r))::text FROM food_order_fixture f JOIN demo_pix_receipts r ON r.order_id=f.id WHERE f.id="+q(order)+' AND f.instance_id='+q(instance)+' AND r.session_id='+q(session)+';',
'ROLLBACK;'
].join('\n');
function q(s){assert.match(s,/^[a-f0-9-]{36}$/i);return "'"+s+"'::uuid";}
const run=spawnSync('psql',['-X','-qAt','--set','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',maxBuffer:1024*1024});
assert.equal(run.status,0,run.stderr);
const results=run.stdout.split('\n').filter(s=>s.startsWith('{')).map(s=>JSON.parse(s));
assert.equal(results.length,3);
assert.equal(results[0].first,results[1].repeat);
const record=results[2];
assert.equal(record.receipt.receipt_id,results[0].first);
assert.equal(record.receipt.amount_cents,amount);
assert.equal(record.receipt.simulation,true);
assert.equal(record.receipt.financial_confirmation,false);
assert.equal(record.order.total_cents,amount);
assert.equal(record.order.id,order);
const client=trackingView(record.order.status,record.order.fulfillment);
assert.equal(client.label,'Em preparo');
const queues=operationalQueues([record.order],instance);
assert.equal(queues.kitchen.length,1);
assert.equal(queues.kitchen[0].id,order);
assert.throws(()=>operationalQueues([record.order],id(999)));
console.log(JSON.stringify({result:'BRASA77_CART_POSTGRES_TRACKING_PASS',simulated:true,amountCents:amount,receiptCount:1,customerStatus:client.label,kitchenOrders:queues.kitchen.length,productionWrites:0}));
