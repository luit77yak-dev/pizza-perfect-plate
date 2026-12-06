// Candidate entrypoint. The isolated build must pin and lock pg before upload.
import pg from 'pg';
import { createBrasa77CloudflareWorker } from '../../src/server/brasa77-demo-cloudflare.ts';
export default {
 fetch(request, env) {
  return createBrasa77CloudflareWorker(env, connectionString =>
   new pg.Client({connectionString,connectionTimeoutMillis:5000,query_timeout:10000})
  )(request);
 }
};
