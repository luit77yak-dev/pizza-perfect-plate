// Brasa 77 V3 static asset and DEMO API composition. No production binding
// is created here. The caller must supply the reviewed admission, ingress quota
// and dedicated PostgreSQL connection via createBrasa77PostgresRuntime.
import {createBrasa77PostgresRuntime} from './brasa77-demo-postgres.ts';
type RuntimePorts=Parameters<typeof createBrasa77PostgresRuntime>[0];
type Assets={fetch:(request:Request)=>Promise<Response>};
const origin='https://mvp.neroxa.ia.br';
const assets=new Map([
 ['/','/index.html'],['/index.html','/index.html'],['/admin','/admin.html'],['/admin.html','/admin.html'],
 ['/demo.js','/demo.js'],['/food-api.mjs','/food-api.mjs'],['/customer.mjs','/customer.mjs'],['/admin.mjs','/admin.mjs'],
 ...['hero','classic','bacon','chicken','fries','drink'].map(x=>['/assets/'+x+'.webp','/assets/'+x+'.webp'] as [string,string])
]);
const api=new Set(['catalog','checkout','pix','tracking','admin/list','admin/transition'].map(x=>'/api/demo/'+x));
const deny=(status:number)=>Response.json({error:'Demonstração indisponível.'},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export function createBrasa77SiteWorker(ports:RuntimePorts,staticAssets:Assets){
 const demo=createBrasa77PostgresRuntime(ports);
 return async(request:Request):Promise<Response>=>{
  try{
   const url=new URL(request.url);
   if(url.origin!==origin||url.username||url.password||url.search||url.hash)return deny(404);
   if(api.has(url.pathname))return await demo(request);
   const path=assets.get(url.pathname);
   if(!path)return deny(404);
   if(request.method!=='GET'&&request.method!=='HEAD')return deny(405);
   await ports.assertReviewedDemoAdmission();
   // Never forward browser cookies/authorization to static storage.
   const result=await staticAssets.fetch(new Request(origin+path,{method:request.method,redirect:'manual'}));
   if(result.status!==200||result.headers.has('set-cookie'))return deny(503);
   await ports.assertReviewedDemoAdmission();
   const headers=new Headers(result.headers);
   headers.set('Cache-Control','no-store');headers.set('X-Content-Type-Options','nosniff');headers.set('Referrer-Policy','no-referrer');headers.set('X-Frame-Options','DENY');
   return new Response(request.method==='HEAD'?null:result.body,{status:200,headers});
  }catch{return deny(503);}
 };
}
