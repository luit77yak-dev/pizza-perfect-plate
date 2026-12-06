// Explicit composition for a future independently admitted DEMO Worker.
// Uses the Food SQL client port and private DEMO procedures, never the commercial
// payment/checkout routines. Importing this module creates no connection or route.
import {createHash,randomBytes} from 'node:crypto';
import {createBrasa77DemoHandler,type DemoRuntimePorts} from './brasa77-demo-http.ts';
import type {CommercialSqlClient} from './commercial-checkout.server.ts';
type Ports={
 connect:()=>Promise<CommercialSqlClient>;
 // Must prove the admitted artifact, version, dedicated database role and exact host.
 assertReviewedDemoAdmission:()=>Promise<void>;
 reserveIngress:(r:Request)=>Promise<boolean>;
};
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const name='__Host-neroxa-brasa-demo';
const host='https://mvp.neroxa.ia.br';
const readCookie=(request:Request)=>{
 const matches=(request.headers.get('cookie')??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));
 if(matches.length!==1)return null;
 const token=matches[0]!.slice(name.length+1);
 return /^[a-f0-9]{64}$/.test(token)?token:null;
};
export function createBrasa77PostgresRuntime(ports:Ports){
 return async(request:Request)=>{
  let token=readCookie(request),issued=false;
  const sql=async(statement:string,values:unknown[])=>{
   await ports.assertReviewedDemoAdmission();
   const client=await ports.connect();
   try{
    await ports.assertReviewedDemoAdmission();
    const result=await client.query(statement,values);
    await ports.assertReviewedDemoAdmission();
    if(result.rows.length!==1)throw Error('Demo database result unavailable');
    return result.rows[0]?.['result']??null;
   }finally{await client.release();}
  };
  const handler=createBrasa77DemoHandler({
   assertReviewedDemoAdmission:ports.assertReviewedDemoAdmission,
   reserveIngress:ports.reserveIngress,
   async authenticate(req,access){
    // An anonymous visitor is explicitly permitted to play both customer and
    // merchant INSIDE THEIR OWN disposable session only. No commercial admin role.
    // A session is issued only on catalog, after HTTP checks and ingress quota.
    if(token){
     const scope=await sql('SELECT neroxa_food_demo_v1.session_scope($1) AS result',[digest(token)]);
     if(scope!==null)return scope as Awaited<ReturnType<DemoRuntimePorts['authenticate']>>;
     // Expired/revoked/missing capabilities never authorize an action.
     // Only a fresh catalog request can establish a new isolated session.
    }
    if(access!=='customer'||req.url!==host+'/api/demo/catalog')return null;
    token=randomBytes(32).toString('hex');
    const result=await sql('SELECT neroxa_food_demo_v1.open_session($1) AS result',[digest(token)]);
    issued=true;
    return result as Awaited<ReturnType<DemoRuntimePorts['authenticate']>>;
   },
   async execute({scope,action,body}){
    if(!token)throw Error('Missing capability');
    return await sql('SELECT neroxa_food_demo_v1.run_action($1,$2::uuid,$3,$4::jsonb) AS result',[digest(token),scope.sessionId,action,JSON.stringify(body)]);
   }
  });
  const response=await handler(request);
  if(!issued||!token||!response.ok)return response;
  const headers=new Headers(response.headers);
  headers.append('Set-Cookie',name+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=7200');
  return new Response(response.body,{status:response.status,headers});
 };
}
