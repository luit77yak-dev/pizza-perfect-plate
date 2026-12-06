import test from 'node:test';
import assert from 'node:assert/strict';
import {createBrasa77SiteWorker} from '../../src/server/brasa77-demo-site-worker.ts';
const host='https://mvp.neroxa.ia.br';
function fixture(open=true){
 let hits=[];
 const worker=createBrasa77SiteWorker({assertReviewedDemoAdmission:async()=>{if(!open)throw Error('closed');},reserveIngress:async()=>false,connect:async()=>{throw Error('no database in asset test');}},{fetch:async r=>{hits.push(r);return new Response('asset');}});
 return {worker,hits};
}
test('only approved static assets, exact host and methods',async()=>{const {worker,hits}=fixture();assert.equal((await worker(new Request(host+'/admin',{headers:{cookie:'secret',authorization:'Bearer test'}}))).status,200);assert.equal(hits[0].url,host+'/admin.html');assert.equal(hits[0].headers.has('cookie'),false);assert.equal(hits[0].headers.has('authorization'),false);assert.equal((await worker(new Request(host+'/assets/hero.webp'))).status,200);assert.equal((await worker(new Request(host+'/api/commercial/catalog'))).status,404);assert.equal((await worker(new Request(host+'/README.md'))).status,404);assert.equal((await worker(new Request('https://food.neroxa.ia.br/'))).status,404);assert.equal((await worker(new Request(host+'/admin.html',{method:'POST'}))).status,405);assert.equal(hits.length,2);});
test('missing admission never serves private preview',async()=>{const {worker,hits}=fixture(false);assert.equal((await worker(new Request(host+'/'))).status,503);assert.equal(hits.length,0);});
test('API is routed to runtime and quota denial never touches static assets',async()=>{const {worker,hits}=fixture();const r=await worker(new Request(host+'/api/demo/catalog',{method:'POST',headers:{origin:host,'content-type':'application/json'},body:'{}'}));assert.equal(r.status,429);assert.equal(hits.length,0);});
