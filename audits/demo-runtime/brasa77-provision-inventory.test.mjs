import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareCatalogInventory} from './brasa77-provision-inventory.mjs';
import {seed} from './brasa77-seed.mjs';
function fixture(){return {contract:"BRASA77_CATALOG_DRAFT_V1",domain:"mvp.neroxa.ia.br",deploymentAuthorized:false,paymentMode:"SIMULATED_ONLY",availability:{enabled:false,timezone:"America/Sao_Paulo"},categories:[{slug:"burgers",name:"Burgers"}],products:[{slug:"demo",name:"Demo",category:"burgers",price:29.9,kind:"BURGER"}],proposed_addon_groups:[{name:"Extras",required:false,min_selections:0,max_selections:1,products:["demo"],addons:[{name:"Queijo",price_delta:3}]}],proposed_delivery_zones:[{name:"Demo",neighborhoods:["Bairro Demo"],delivery_fee:5,minimum_order:0,estimated_minutes:45}]}}
const cases=[["domain",s=>s.domain="food.neroxa.ia.br"],
["payment",s=>s.paymentMode="LIVE"],
["activation",s=>s.deploymentAuthorized=true],
["availability",s=>s.availability.enabled=true],
["foreign category",s=>s.products[0].category="other"],
["foreign product",s=>s.proposed_addon_groups[0].products=["other"]],
["bad price",s=>s.products[0].price=1.001],
["duplicate product",s=>s.products.push(s.products[0])],
["negative fee",s=>s.proposed_delivery_zones[0].delivery_fee=-1]];
test('inventory remains inactive and unbound',()=>{const r=prepareCatalogInventory(fixture());assert.equal(r.activation,false);assert.equal(r.organization_id,null);assert.equal(r.instance_id,null);assert.ok(r.categories.every(c=>!c.active));assert.ok(r.products.every(p=>!p.active&&!p.metadata.available));assert.ok(r.addon_groups.every(g=>!g.active&&g.addons.every(a=>!a.active)));assert.ok(r.delivery_zones.every(z=>!z.active));});
test('existing draft seed maps without live writes',()=>{const r=prepareCatalogInventory(seed);assert.equal(r.categories.length,3);assert.equal(r.products.length,3);assert.equal(r.addon_groups.length,1);assert.equal(r.delivery_zones.length,1);});
for(const [n,m] of cases)test(n,()=>{const s=fixture();m(s);assert.throws(()=>prepareCatalogInventory(s));});
