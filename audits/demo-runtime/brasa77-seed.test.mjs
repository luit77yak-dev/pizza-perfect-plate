import test from 'node:test';
import assert from 'node:assert/strict';
import {seed,validate} from './brasa77-seed.mjs';
const cases = [["valid",null],
["live payment",s=>s.paymentMode="LIVE"],
["activation",s=>s.deploymentAuthorized=true],
["foreign domain",s=>s.domain="food.neroxa.ia.br"],
["open store",s=>s.availability.enabled=true],
["duplicate category",s=>s.categories.push(s.categories[0])],
["foreign category",s=>s.products[0].category="unknown"],
["invalid price",s=>s.products[0].price=1.001],
["foreign product addon",s=>s.proposed_addon_groups[0].products=["unknown"]],
["invalid addon maximum",s=>s.proposed_addon_groups[0].max_selections=9],
["invalid fee",s=>s.proposed_delivery_zones[0].delivery_fee=-1],
["pinned instance prohibited",s=>s.instance_id="example"]];
for (const [name, mutate] of cases) test(name,()=>{const s=JSON.parse(JSON.stringify(seed));if(mutate){mutate(s);assert.throws(()=>validate(s));}else assert.deepEqual(validate(s),{categories:3,products:3,addons:2,zones:1});});
