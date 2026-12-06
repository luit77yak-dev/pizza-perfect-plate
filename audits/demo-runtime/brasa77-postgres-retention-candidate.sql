-- REVIEW ONLY. Additive migration for the installed private DEMO schema.
-- Proposed retention: 24 hours after session expiry; keep the pre-public E2E record.
-- No commercial schema, public endpoint, pg_cron extension, or runtime table grants.
BEGIN;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM neroxa_food_demo_v1.shop WHERE host='mvp.neroxa.ia.br' AND state='DRAFT')<>1
 OR (SELECT count(*) FROM neroxa_food_demo_v1.sessions)>1
 THEN RAISE EXCEPTION 'Unexpected pre-public DEMO baseline'; END IF;
END $guard$;
ALTER TABLE neroxa_food_demo_v1.sessions ADD COLUMN retention_hold boolean NOT NULL DEFAULT false;
-- Preserve the homologation record if present. No visitor or runtime can set this flag.
UPDATE neroxa_food_demo_v1.sessions SET retention_hold=true;
CREATE INDEX brasa77_demo_expiry_cleanup_idx ON neroxa_food_demo_v1.sessions(expires_at,id) WHERE NOT retention_hold;
GRANT DELETE ON neroxa_food_demo_v1.sessions,neroxa_food_demo_v1.orders,neroxa_food_demo_v1.receipts,neroxa_food_demo_v1.history TO neroxa_food_demo_owner_v1;
CREATE FUNCTION neroxa_food_demo_v1.cleanup_expired() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,neroxa_food_demo_v1,pg_temp AS $fn$
DECLARE ids uuid[]; n integer; cutoff timestamptz:=clock_timestamp()-interval '24 hours';
BEGIN
 -- No arbitrary cutoff, scope or SQL from a caller. The same session row locks
 -- as run_action serialize cleanup with requests. Batch bounds every transaction.
 SELECT array_agg(id) INTO ids FROM (
  SELECT id FROM sessions WHERE NOT retention_hold AND expires_at<cutoff
   ORDER BY expires_at,id LIMIT 1000 FOR UPDATE SKIP LOCKED
 ) expired;
 IF ids IS NULL THEN RETURN jsonb_build_object('sessionsDeleted',0); END IF;
 DELETE FROM history h USING orders o WHERE h.order_id=o.id AND o.session_id=ANY(ids);
 DELETE FROM receipts WHERE session_id=ANY(ids);
 DELETE FROM orders WHERE session_id=ANY(ids);
 DELETE FROM sessions WHERE id=ANY(ids) AND NOT retention_hold AND expires_at<cutoff;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>cardinality(ids) THEN RAISE EXCEPTION 'Cleanup scope changed'; END IF;
 RETURN jsonb_build_object('sessionsDeleted',n);
END $fn$;
REVOKE ALL ON FUNCTION neroxa_food_demo_v1.cleanup_expired() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION neroxa_food_demo_v1.cleanup_expired() TO neroxa_food_demo_runtime_v1;
GRANT CREATE ON SCHEMA neroxa_food_demo_v1 TO neroxa_food_demo_owner_v1;
GRANT neroxa_food_demo_owner_v1 TO CURRENT_USER WITH SET TRUE;
ALTER FUNCTION neroxa_food_demo_v1.cleanup_expired() OWNER TO neroxa_food_demo_owner_v1;
REVOKE CREATE ON SCHEMA neroxa_food_demo_v1 FROM neroxa_food_demo_owner_v1;
REVOKE SET OPTION FOR neroxa_food_demo_owner_v1 FROM CURRENT_USER;
COMMIT;
