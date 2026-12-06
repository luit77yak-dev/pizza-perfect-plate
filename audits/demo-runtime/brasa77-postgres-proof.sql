-- Disposable PostgreSQL proof only. NOT a Supabase migration.
-- No production schemas, credentials, admission changes, or financial records.
\set ON_ERROR_STOP on
BEGIN;
DO $guard$
BEGIN
 IF current_database() <> 'brasa77_test' THEN
  RAISE EXCEPTION 'Disposable database brasa77_test required';
 END IF;
 IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'neroxa_%') THEN
  RAISE EXCEPTION 'Existing NEROXA database is not a disposable fixture';
 END IF;
END $guard$;
CREATE SCHEMA brasa77_proof;
REVOKE ALL ON SCHEMA brasa77_proof FROM PUBLIC;
SET LOCAL search_path=brasa77_proof,pg_catalog;

-- Explicitly synthetic subset of the Food order contract, not a replacement backend.
CREATE TABLE demo_sessions (
 instance_id uuid NOT NULL,
 organization_id uuid NOT NULL,
 session_id uuid NOT NULL,
 expires_at timestamptz NOT NULL,
 revoked boolean NOT NULL DEFAULT false,
 PRIMARY KEY (instance_id,organization_id,session_id)
);
CREATE TABLE food_order_fixture (
 id uuid PRIMARY KEY,
 instance_id uuid NOT NULL,
 organization_id uuid NOT NULL,
 order_number bigint NOT NULL CHECK(order_number>0),
 fulfillment text NOT NULL CHECK(fulfillment IN ('DELIVERY','PICKUP')),
 status text NOT NULL CHECK(status IN ('RECEIVED','CONFIRMED','PREPARING','READY','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
 total_cents bigint NOT NULL CHECK(total_cents>0),
 idempotency_key uuid NOT NULL,
 UNIQUE(instance_id,idempotency_key),
 UNIQUE(instance_id,order_number),
 UNIQUE(id,instance_id,organization_id,total_cents)
);
CREATE TABLE demo_order_scope (
 order_id uuid PRIMARY KEY,
 instance_id uuid NOT NULL,
 organization_id uuid NOT NULL,
 session_id uuid NOT NULL,
 amount_cents bigint NOT NULL,
 FOREIGN KEY(instance_id,organization_id,session_id)
  REFERENCES demo_sessions(instance_id,organization_id,session_id),
 FOREIGN KEY(order_id,instance_id,organization_id,amount_cents)
  REFERENCES food_order_fixture(id,instance_id,organization_id,total_cents),
 UNIQUE(order_id,instance_id,organization_id,session_id,amount_cents)
);
CREATE TABLE demo_pix_receipts (
 receipt_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL UNIQUE,
 instance_id uuid NOT NULL,
 organization_id uuid NOT NULL,
 session_id uuid NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents>0),
 simulation boolean NOT NULL DEFAULT true CHECK(simulation IS TRUE),
 financial_confirmation boolean NOT NULL DEFAULT false CHECK(financial_confirmation IS FALSE),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(order_id,instance_id,organization_id,session_id,amount_cents)
  REFERENCES demo_order_scope(order_id,instance_id,organization_id,session_id,amount_cents)
);
REVOKE ALL ON ALL TABLES IN SCHEMA brasa77_proof FROM PUBLIC;
ALTER TABLE demo_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_order_fixture ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo_order_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE demo_pix_receipts ENABLE ROW LEVEL SECURITY;

-- These parameters represent a scope already authenticated by the server.
-- This fixture is NOT an authorization mechanism and is never exposed as an RPC.
CREATE FUNCTION brasa77_proof.confirm_simulation(p_instance uuid,p_org uuid,p_session uuid,p_order uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER
SET search_path=brasa77_proof,pg_catalog AS $fn$
DECLARE
 v_scope demo_order_scope%rowtype;
 v_order food_order_fixture%rowtype;
 v_session demo_sessions%rowtype;
 v_receipt uuid;
BEGIN
 SELECT * INTO v_session FROM demo_sessions
 WHERE instance_id=p_instance AND organization_id=p_org AND session_id=p_session
 FOR SHARE;
 IF NOT FOUND OR v_session.revoked OR v_session.expires_at <= clock_timestamp() THEN
  RAISE EXCEPTION 'Demo session denied' USING ERRCODE='42501';
 END IF;
 SELECT * INTO v_scope FROM demo_order_scope
 WHERE order_id=p_order AND instance_id=p_instance AND organization_id=p_org AND session_id=p_session
 FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Demo scope denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_order FROM food_order_fixture
 WHERE id=p_order AND instance_id=p_instance AND organization_id=p_org FOR UPDATE;
 IF NOT FOUND OR v_order.status='CANCELLED' THEN
  RAISE EXCEPTION 'Demo order denied' USING ERRCODE='42501';
 END IF;
 SELECT receipt_id INTO v_receipt FROM demo_pix_receipts WHERE order_id=p_order;
 IF FOUND THEN RETURN v_receipt; END IF;
 IF v_order.status <> 'RECEIVED' THEN
  RAISE EXCEPTION 'Demo order state denied' USING ERRCODE='42501';
 END IF;
 INSERT INTO demo_pix_receipts(order_id,instance_id,organization_id,session_id,amount_cents)
 VALUES(p_order,p_instance,p_org,p_session,v_order.total_cents)
 RETURNING receipt_id INTO v_receipt;
 RETURN v_receipt;
END $fn$;
REVOKE ALL ON FUNCTION brasa77_proof.confirm_simulation(uuid,uuid,uuid,uuid) FROM PUBLIC;

DO $test$
DECLARE
 i uuid := '11111111-1111-4111-8111-111111111111';
 o uuid := '22222222-2222-4222-8222-222222222222';
 s uuid := '33333333-3333-4333-8333-333333333333';
 s2 uuid := '44444444-4444-4444-8444-444444444444';
 p uuid := '55555555-5555-4555-8555-555555555555';
 p2 uuid := '66666666-6666-4666-8666-666666666666';
 i2 uuid := '77777777-7777-4777-8777-777777777777';
 o2 uuid := '88888888-8888-4888-8888-888888888888';
 r uuid;
 r2 uuid;
BEGIN
 INSERT INTO demo_sessions VALUES(i,o,s,now()+interval '15 minutes',false),
 (i,o,s2,now()+interval '15 minutes',false),(i2,o2,s2,now()+interval '15 minutes',false);
 INSERT INTO food_order_fixture VALUES(p,i,o,1,'DELIVERY','RECEIVED',2990,gen_random_uuid()),
 (p2,i,o,2,'PICKUP','RECEIVED',1490,gen_random_uuid());
 INSERT INTO demo_order_scope VALUES(p,i,o,s,2990),(p2,i,o,s,1490);
 RAISE NOTICE 'PASS synthetic order recorded';
 r := confirm_simulation(i,o,s,p);
 r2 := confirm_simulation(i,o,s,p);
 IF r IS NULL OR r IS DISTINCT FROM r2 OR (SELECT count(*) FROM demo_pix_receipts WHERE order_id=p)<>1 THEN RAISE EXCEPTION 'Idempotency failure'; END IF;
 RAISE NOTICE 'PASS idempotent receipt';
 IF NOT EXISTS(SELECT 1 FROM demo_pix_receipts WHERE receipt_id=r AND amount_cents=2990 AND simulation AND NOT financial_confirmation) THEN RAISE EXCEPTION 'Receipt projection failure'; END IF;
 RAISE NOTICE 'PASS simulated receipt, authoritative amount';
 BEGIN
  PERFORM confirm_simulation(i,o,s2,p);
  RAISE EXCEPTION 'Other session unexpectedly accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  PERFORM confirm_simulation(i2,o2,s2,p);
  RAISE EXCEPTION 'Other instance unexpectedly accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 RAISE NOTICE 'PASS explicit cross-session and cross-instance negative calls';
 BEGIN
  INSERT INTO demo_pix_receipts(order_id,instance_id,organization_id,session_id,amount_cents) VALUES(p2,i,o,s,1);
  RAISE EXCEPTION 'Incorrect amount unexpectedly accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
 BEGIN
  INSERT INTO demo_pix_receipts(order_id,instance_id,organization_id,session_id,amount_cents,financial_confirmation) VALUES(p2,i,o,s,1490,true);
  RAISE EXCEPTION 'Financial confirmation unexpectedly accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 RAISE NOTICE 'PASS database constraints protect amount and simulated flag';
 UPDATE food_order_fixture SET status='PREPARING' WHERE id=p;
 IF confirm_simulation(i,o,s,p) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Replay after status change failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM food_order_fixture f JOIN demo_order_scope d ON d.order_id=f.id WHERE d.instance_id=i AND d.organization_id=o AND d.session_id=s AND f.id=p AND f.status='PREPARING') THEN RAISE EXCEPTION 'Scoped read failed'; END IF;
 RAISE NOTICE 'PASS order readback and status update in fixture';
 BEGIN
  PERFORM confirm_simulation(i,o,s,p2);
  RAISE EXCEPTION 'Forced rollback' USING ERRCODE='P0002';
 EXCEPTION WHEN no_data_found THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM demo_pix_receipts WHERE order_id=p2) THEN RAISE EXCEPTION 'Rollback failure'; END IF;
 RAISE NOTICE 'PASS receipt rollback';
 UPDATE demo_sessions SET revoked=true WHERE instance_id=i AND organization_id=o AND session_id=s;
 BEGIN
  PERFORM confirm_simulation(i,o,s,p);
  RAISE EXCEPTION 'Revoked session unexpectedly accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 RAISE NOTICE 'PASS revoked-session replay denied';
END $test$;
ROLLBACK;
SELECT 'BRASA77_DISPOSABLE_POSTGRES_PROOF_PASS' AS result;
