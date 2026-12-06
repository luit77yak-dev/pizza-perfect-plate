import test from "node:test";
import assert from "node:assert/strict";
import {assertFoodDemoTarget, DEMO_CONTRACT, DEMO_HOST} from "./demo-target.mjs";
const instanceId="11111111-1111-4111-8111-111111111111",organizationId="22222222-2222-4222-8222-222222222222";
const config={contract:DEMO_CONTRACT,paymentMode:"SIMULATED_ONLY",gatewayConfigured:false,demoProject:"aaaaaaaaaaaaaaaaaaaa",commercialProject:"bbbbbbbbbbbbbbbbbbbb",instanceId,organizationId};
const target={contract:DEMO_CONTRACT,paymentMode:"SIMULATED_ONLY",project:config.demoProject,domain:DEMO_HOST,instanceId,organizationId};
const req=(path="/api/commercial/catalog",origin="https://"+DEMO_HOST)=>new Request("https://"+DEMO_HOST+path,{method:"POST",headers:{origin}});
const ports=(changes={})=>({assertRuntimeAdmission:async()=>{},readTarget:async()=>({...target,...changes})});
test("accepts only pinned isolated target",async()=>assert.deepEqual(await assertFoodDemoTarget(req(),config,ports()),{domain:DEMO_HOST,instance_id:instanceId,organization_id:organizationId}));
for(const [name,request,c,p] of [
 ["foreign origin",req(undefined,"https://food.example"),config,ports()],
 ["unknown endpoint",req("/api/gateway/pay"),config,ports()],
 ["production project",req(),{...config,demoProject:config.commercialProject},ports()],
 ["real gateway",req(),{...config,gatewayConfigured:true},ports()],
 ["payment enabled",req(),{...config,paymentMode:"LIVE"},ports()],
 ["wrong actual DB",req(),config,ports({project:config.commercialProject})],
 ["wrong instance",req(),config,ports({instanceId:organizationId})],
 ["wrong organization",req(),config,ports({organizationId:instanceId})],
 ["wrong marker",req(),config,ports({contract:"COMMERCIAL"})],
 ["admission unavailable",req(),config,{...ports(),assertRuntimeAdmission:async()=>{throw Error("denied")}}],
 ["missing marker",req(),config,{...ports(),readTarget:async()=>null}],
 ["wrong URL host",new Request("https://food.example/api/commercial/catalog",{method:"POST",headers:{origin:"https://food.example"}}),config,ports()]
]) test("rejects "+name,()=>assert.rejects(()=>assertFoodDemoTarget(request,c,p)));
