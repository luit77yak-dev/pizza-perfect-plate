// Candidate entrypoint. The isolated build must pin and lock pg before upload.
import pg from 'pg';
import { createBrasa77CloudflareWorker, runBrasa77Maintenance } from '../../src/server/brasa77-demo-cloudflare.ts';
const makeClient=connectionString=>new pg.Client({connectionString,connectionTimeoutMillis:5000,query_timeout:10000});
export default {
 fetch(request, env) {
  return createBrasa77CloudflareWorker(env,makeClient)(request);
 },
 async scheduled(controller,env){
  const result=await runBrasa77Maintenance(env,makeClient,controller.cron);
  console.log('BRASA77_MAINTENANCE',JSON.stringify(result));
 }
};
