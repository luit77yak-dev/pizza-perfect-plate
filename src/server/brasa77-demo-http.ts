// Shared-project DEMO HTTP composition candidate. Not registered in the Worker.
// Requires independent admission and transaction adapter; no fallback to commercial
// checkout, a fake paid subscription, or a browser-supplied identity.
import {readBoundedJson, RequestBodyTooLarge} from './bounded-json.ts';
type Row=Record<string,unknown>;
type Scope={instanceId:string;organizationId:string;sessionId:string;expiresAt:number;mode:"DEMO";paymentMode:"SIMULATED_ONLY";gatewayConfigured:false};
type Action="catalog"|"checkout"|"pix"|"tracking"|"admin/list"|"admin/transition";
type Context={scope:Scope;action:Action;body:Row};
export type DemoRuntimePorts={
  // Trusted runtime verifier: exact reviewed version, artifact, host, DB and role.
  // No boolean from the request may substitute for the verifier.
  assertReviewedDemoAdmission:()=>Promise<void>;
  reserveIngress:(request:Request)=>Promise<boolean>;
  // Server-owned session authentication; admin operations require an admin-authorized
  // session, not just a customer session. Reject revoked/expired capabilities.
  authenticate:(request:Request,access:"customer"|"admin")=>Promise<Scope|null>;
  // The adapter must recheck scope on the locked transaction, recompute prices from
  // the catalog, enforce state transitions and return only authorized data.
  execute:(context:Context)=>Promise<unknown>;
};
const host="https://mvp.neroxa.ia.br";
const paths=new Map<string,Action>([
 ["/api/demo/catalog","catalog"],["/api/demo/checkout","checkout"],
 ["/api/demo/pix","pix"],["/api/demo/tracking","tracking"],
 ["/api/demo/admin/list","admin/list"],["/api/demo/admin/transition","admin/transition"]
]);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const isId=(x:unknown):x is string=>typeof x==="string"&&UUID.test(x);
const record=(x:unknown):x is Row=>!!x&&typeof x==="object"&&!Array.isArray(x);
const keys=(x:Row,allowed:string[])=>Object.keys(x).every(k=>allowed.includes(k));
const states=["RECEIVED","CONFIRMED","PREPARING","READY","OUT_FOR_DELIVERY","DELIVERED","CANCELLED"];
const validState=(x:unknown)=>typeof x==="string"&&states.includes(x);
const positive=(x:unknown)=>typeof x==="number"&&Number.isSafeInteger(x)&&x>0;
function validBody(action:Action,b:Row){
 if(action==="catalog"||action==="admin/list")return Object.keys(b).length===0;
 if(action==="pix"||action==="tracking")return keys(b,["orderId"])&&isId(b["orderId"]);
 if(action==="admin/transition")return keys(b,["orderId","expectedStatus","nextStatus"])&&isId(b["orderId"])&&validState(b["expectedStatus"])&&validState(b["nextStatus"])&&b["expectedStatus"]!==b["nextStatus"];
 // Only synthetic customer scenarios; no names, phones, real addresses, notes,
 // arbitrary money, organization IDs, or provider/gateway parameters accepted.
 return keys(b,["intentId","fulfillment","items","zoneId"])&&isId(b["intentId"])&&
   (b["fulfillment"]==="PICKUP"?b["zoneId"]===null:b["fulfillment"]==="DELIVERY"&&isId(b["zoneId"]))&&
   Array.isArray(b["items"])&&b["items"].length>=1&&b["items"].length<=40&&b["items"].every(x=>record(x)&&keys(x,["productId","quantity","addonIds"])&&isId(x["productId"])&&positive(x["quantity"])&&Number(x["quantity"])<=10&&Array.isArray(x["addonIds"])&&x["addonIds"].length<=50&&x["addonIds"].every(isId)&&new Set(x["addonIds"]).size===x["addonIds"].length);
}
function projectOrder(x:unknown,scope:Scope){
 if(!record(x)||x["instanceId"]!==scope.instanceId||x["organizationId"]!==scope.organizationId||x["sessionId"]!==scope.sessionId||!isId(x["orderId"])||!positive(x["orderNumber"])||!positive(x["amountCents"])||!validState(x["status"])||!["DELIVERY","PICKUP"].includes(String(x["fulfillment"])))throw Error("Invalid result");
 return {orderId:x["orderId"],orderNumber:x["orderNumber"],amountCents:x["amountCents"],status:x["status"],fulfillment:x["fulfillment"],simulation:true,financialConfirmation:false};
}
function project(action:Action,x:unknown,scope:Scope,body:Row){
 if(action==="catalog"){
  // The existing Food catalog adapter validates product and grouped-addon fields.
  // A dedicated adapter must supply a public projection, never raw DB rows.
  if(!record(x)||!record(x["catalog"])||!record(x["catalog"]["context"])||!record(x["catalog"]["demo"]))throw Error("Invalid catalog");
  const c=x["catalog"],ctx=c["context"] as Row,d=c["demo"] as Row;
  if(ctx["instance_id"]!==scope.instanceId||ctx["organization_id"]!==scope.organizationId||ctx["domain"]!=="mvp.neroxa.ia.br"||d["contract"]!=="NEROXA_FOOD_DEMO_V1"||d["mode"]!=="DEMO"||d["payment_mode"]!=="SIMULATED_ONLY"||d["gateway_configured"]!==false)throw Error("Invalid catalog scope");
  // Catalog is a separately validated public DTO, not a generic row serializer.
  return {catalog:c};
 }
 if(action==="admin/list"){
  if(!Array.isArray(x)||x.length>100)throw Error("Invalid list");
  return {orders:x.map(o=>projectOrder(o,scope))};
 }
 if(action==="pix"){
  if(!record(x)||x["instanceId"]!==scope.instanceId||x["organizationId"]!==scope.organizationId||x["sessionId"]!==scope.sessionId||x["orderId"]!==body["orderId"]||!isId(x["receiptId"])||!positive(x["amountCents"])||x["simulation"]!==true||x["financialConfirmation"]!==false)throw Error("Invalid receipt");
  return {receiptId:x["receiptId"],orderId:x["orderId"],amountCents:x["amountCents"],simulation:true,financialConfirmation:false};
 }
 const result=projectOrder(x,scope);
 if(action!=="checkout"&&result.orderId!==body["orderId"])throw Error("Invalid order");
 return result;
}
export function createBrasa77DemoHandler(ports:DemoRuntimePorts,clock=Date.now){
 const reply=(status:number,body:unknown)=>Response.json(body,{status,headers:{"Cache-Control":"no-store, private","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Vary":"Origin"}});
 const deny=(status=503)=>reply(status,{error:"Demonstração indisponível."});
 return async(request:Request)=>{
  try{
   const url=new URL(request.url),action=paths.get(url.pathname);
   if(url.origin!==host||url.search||url.hash||url.username||url.password||!action)return deny(404);
   if(request.method!=="POST")return deny(405);
   if(request.headers.get("origin")!==host||request.headers.has("forwarded")||request.headers.has("x-forwarded-host")||(request.headers.has("host")&&request.headers.get("host")!==url.host)||!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")??""))return deny(403);
   await ports.assertReviewedDemoAdmission();
   if(!await ports.reserveIngress(request))return deny(429);
   const body=await readBoundedJson(request,16384);
   if(!record(body)||!validBody(action,body))return deny(400);
   const scope=await ports.authenticate(request,action.startsWith("admin/")?"admin":"customer");
   if(!scope||scope.mode!=="DEMO"||scope.paymentMode!=="SIMULATED_ONLY"||scope.gatewayConfigured!==false||!isId(scope.instanceId)||!isId(scope.organizationId)||!isId(scope.sessionId)||!Number.isFinite(scope.expiresAt)||scope.expiresAt<=clock())return deny(403);
   await ports.assertReviewedDemoAdmission();
   const result=await ports.execute({scope,action,body});
   await ports.assertReviewedDemoAdmission();
   return reply(200,project(action,result,scope,body));
  }catch(e){return deny(e instanceof RequestBodyTooLarge?413:503);}
 };
}
