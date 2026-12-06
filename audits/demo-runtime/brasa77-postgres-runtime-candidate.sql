-- Review candidate, not applied to Supabase. Additive DEMO-only storage in the same project.
-- Deliberately no commercial subscription, order, payment, instance or activation mutation.
-- Role creation and external grants require independent review on the installed baseline.
BEGIN;
CREATE ROLE neroxa_food_demo_runtime_v1 NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE neroxa_food_demo_owner_v1 NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE SCHEMA neroxa_food_demo_v1;
REVOKE ALL ON SCHEMA neroxa_food_demo_v1 FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA neroxa_food_demo_v1 TO neroxa_food_demo_runtime_v1, neroxa_food_demo_owner_v1;
GRANT CREATE ON SCHEMA neroxa_food_demo_v1 TO neroxa_food_demo_owner_v1;
CREATE TABLE neroxa_food_demo_v1.shop (
  host text PRIMARY KEY CHECK(host='mvp.neroxa.ia.br'),
  instance_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  state text NOT NULL DEFAULT 'DRAFT' CHECK(state IN('DRAFT','READY','REVOKED')),
  catalog jsonb NOT NULL CHECK(jsonb_typeof(catalog)='object')
);
CREATE TABLE neroxa_food_demo_v1.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host text NOT NULL REFERENCES neroxa_food_demo_v1.shop(host),
  digest text UNIQUE NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  revoked boolean NOT NULL DEFAULT false,
  CHECK(expires_at>created_at AND expires_at<=created_at+interval '2 hours')
);
CREATE TABLE neroxa_food_demo_v1.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES neroxa_food_demo_v1.sessions(id),
  order_number bigint NOT NULL CHECK(order_number>0),
  intent_id uuid NOT NULL,
  payload jsonb NOT NULL,
  items jsonb NOT NULL,
  amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 10000000),
  fulfillment text NOT NULL CHECK(fulfillment IN('PICKUP','DELIVERY')),
  status text NOT NULL DEFAULT 'RECEIVED' CHECK(status IN('RECEIVED','CONFIRMED','PREPARING','READY','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(session_id,intent_id), UNIQUE(session_id,order_number),
  UNIQUE(id,session_id,amount_cents),
  CHECK(fulfillment<>'PICKUP' OR status<>'OUT_FOR_DELIVERY')
);
CREATE TABLE neroxa_food_demo_v1.receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE,
  session_id uuid NOT NULL,
  amount_cents bigint NOT NULL,
  simulation boolean NOT NULL DEFAULT true CHECK(simulation),
  financial_confirmation boolean NOT NULL DEFAULT false CHECK(NOT financial_confirmation),
  FOREIGN KEY(order_id,session_id,amount_cents) REFERENCES neroxa_food_demo_v1.orders(id,session_id,amount_cents)
);
CREATE TABLE neroxa_food_demo_v1.history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES neroxa_food_demo_v1.orders(id),
  from_status text NOT NULL,
  to_status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON ALL TABLES IN SCHEMA neroxa_food_demo_v1 FROM PUBLIC, anon, authenticated, service_role;
DO $rls$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['shop','sessions','orders','receipts','history'] LOOP
 EXECUTE format('ALTER TABLE neroxa_food_demo_v1.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE neroxa_food_demo_v1.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY demo_runtime_only ON neroxa_food_demo_v1.%I TO neroxa_food_demo_owner_v1 USING (true) WITH CHECK (true)',t);
 END LOOP;
END $rls$;
-- Runtime has EXECUTE only. NOLOGIN non-bypass owner is limited to the private tables.
-- Visitor capability is rechecked in every operation; no public RPC or public schema grants.
GRANT SELECT,UPDATE(host) ON neroxa_food_demo_v1.shop TO neroxa_food_demo_owner_v1;
GRANT SELECT,INSERT,UPDATE(revoked) ON neroxa_food_demo_v1.sessions TO neroxa_food_demo_owner_v1;
GRANT SELECT,INSERT,UPDATE(status) ON neroxa_food_demo_v1.orders TO neroxa_food_demo_owner_v1;
GRANT SELECT,INSERT ON neroxa_food_demo_v1.receipts,neroxa_food_demo_v1.history TO neroxa_food_demo_owner_v1;

CREATE FUNCTION neroxa_food_demo_v1.open_session(p_digest text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,neroxa_food_demo_v1,pg_temp AS $fn$
DECLARE s shop%rowtype; v sessions%rowtype; t timestamptz:=clock_timestamp();
BEGIN
 SELECT * INTO s FROM shop WHERE host='mvp.neroxa.ia.br' AND state='READY' FOR SHARE;
 IF NOT FOUND OR p_digest IS NULL OR p_digest !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Demo denied' USING ERRCODE='42501'; END IF;
 INSERT INTO sessions(host,digest,created_at,expires_at) VALUES(s.host,p_digest,t,t+interval '2 hours') RETURNING * INTO v;
 RETURN jsonb_build_object('instanceId',s.instance_id,'organizationId',s.organization_id,'sessionId',v.id,'expiresAt',floor(extract(epoch FROM v.expires_at)*1000)::bigint,'mode','DEMO','paymentMode','SIMULATED_ONLY','gatewayConfigured',false);
END $fn$;

CREATE FUNCTION neroxa_food_demo_v1.session_scope(p_digest text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,neroxa_food_demo_v1,pg_temp AS $fn$
 SELECT jsonb_build_object('instanceId',s.instance_id,'organizationId',s.organization_id,'sessionId',v.id,'expiresAt',floor(extract(epoch FROM v.expires_at)*1000)::bigint,'mode','DEMO','paymentMode','SIMULATED_ONLY','gatewayConfigured',false)
 FROM sessions v JOIN shop s ON s.host=v.host
 WHERE v.digest=p_digest AND v.expires_at>clock_timestamp() AND NOT v.revoked AND s.state='READY'
$fn$;

CREATE FUNCTION neroxa_food_demo_v1.order_dto(p neroxa_food_demo_v1.orders,p_shop neroxa_food_demo_v1.shop) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog,neroxa_food_demo_v1,pg_temp AS $fn$
 SELECT jsonb_build_object('instanceId',p_shop.instance_id,'organizationId',p_shop.organization_id,'sessionId',p.session_id,'orderId',p.id,'orderNumber',p.order_number,'amountCents',p.amount_cents,'status',p.status,'fulfillment',p.fulfillment,'simulation',true,'financialConfirmation',false)
$fn$;

CREATE FUNCTION neroxa_food_demo_v1.run_action(p_digest text,p_session uuid,p_action text,p_body jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,neroxa_food_demo_v1,pg_temp AS $fn$
DECLARE
 s shop%rowtype; v sessions%rowtype; o orders%rowtype; r receipts%rowtype;
 line jsonb; product jsonb; grp jsonb; addon jsonb; zone jsonb;
 chosen text; unit bigint; total bigint:=0; fee bigint:=0; qty int; lines jsonb:='[]';
 canonical jsonb; allowed text; result jsonb;
BEGIN
 SELECT * INTO s FROM shop WHERE host='mvp.neroxa.ia.br' AND state='READY' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Demo denied' USING ERRCODE='42501'; END IF;
 -- Row lock serializes all writes and checks the same visitor capability again.
 SELECT * INTO v FROM sessions WHERE host=s.host AND digest=p_digest AND id=p_session
 AND NOT revoked AND expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Demo denied' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_body) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid body'; END IF;
 IF p_action='catalog' AND p_body='{}'::jsonb THEN
   RETURN jsonb_build_object('catalog',s.catalog||jsonb_build_object('selection_contract','GROUP_ADDONS_V1',
    'context',jsonb_build_object('domain',s.host,'instance_id',s.instance_id,'organization_id',s.organization_id,'instance_status','ACTIVE'),
    'demo',jsonb_build_object('contract','NEROXA_FOOD_DEMO_V1','mode','DEMO','payment_mode','SIMULATED_ONLY','gateway_configured',false,'instance_id',s.instance_id,'organization_id',s.organization_id,'domain',s.host),
    'availability',jsonb_build_object('contract','INSTANCE_AVAILABILITY_V1','instance_id',s.instance_id,'configured',true,'open',true,'checked_at',clock_timestamp())));
 ELSIF p_action='admin/list' AND p_body='{}'::jsonb THEN
   SELECT coalesce(jsonb_agg(order_dto(q,s) ORDER BY q.order_number DESC),'[]') INTO result
   FROM (SELECT * FROM orders WHERE session_id=v.id ORDER BY order_number DESC LIMIT 100) q;
   RETURN result;
 ELSIF p_action='checkout' THEN
   IF p_body-'intentId'-'fulfillment'-'zoneId'-'items'<>'{}' OR NOT (p_body ?& ARRAY['intentId','fulfillment','zoneId','items'])
     OR p_body->>'intentId' IS NULL OR p_body->>'fulfillment' IS NULL
     OR p_body->>'fulfillment' NOT IN ('PICKUP','DELIVERY') OR jsonb_typeof(p_body->'items') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_body->'items') NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Invalid checkout'; END IF;
   IF p_body->>'fulfillment'='DELIVERY' THEN
     SELECT z INTO zone FROM jsonb_array_elements(s.catalog->'delivery_zones') z WHERE z->>'id'=p_body->>'zoneId' AND z->>'active'='true';
     IF zone IS NULL OR s.catalog#>>'{settings,delivery_enabled}' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Invalid delivery'; END IF;
     fee:=(zone->>'delivery_fee')::numeric*100;
   ELSIF p_body->'zoneId' IS DISTINCT FROM 'null'::jsonb OR s.catalog#>>'{settings,pickup_enabled}' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Invalid pickup'; END IF;
   FOR line IN SELECT value FROM jsonb_array_elements(p_body->'items') LOOP
    IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR line-'productId'-'quantity'-'addonIds'<>'{}'
     OR NOT (line ?& ARRAY['productId','quantity','addonIds']) OR jsonb_typeof(line->'quantity') IS DISTINCT FROM 'number'
     OR (line->>'quantity') !~ '^[0-9]+$' OR jsonb_typeof(line->'addonIds') IS DISTINCT FROM 'array'
     OR jsonb_array_length(line->'addonIds')>2 THEN RAISE EXCEPTION 'Invalid item'; END IF;
    qty:=(line->>'quantity')::int; IF qty NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;
    SELECT p INTO product FROM jsonb_array_elements(s.catalog->'products') p WHERE p->>'id'=line->>'productId' AND p->>'active'='true' AND p#>>'{metadata,available}'='true';
    IF product IS NULL THEN RAISE EXCEPTION 'Invalid product'; END IF;
    unit:=(product->>'price')::numeric*100;
    IF (SELECT count(DISTINCT a) FROM jsonb_array_elements_text(line->'addonIds') a)<>jsonb_array_length(line->'addonIds') THEN RAISE EXCEPTION 'Duplicate addons'; END IF;
    FOR chosen IN SELECT jsonb_array_elements_text(line->'addonIds') LOOP
     SELECT a INTO addon FROM jsonb_array_elements(s.catalog->'addon_groups') g
       CROSS JOIN LATERAL jsonb_array_elements(g->'addons') a
       WHERE g->>'active'='true' AND a->>'active'='true' AND a->>'id'=chosen
       AND EXISTS(SELECT 1 FROM jsonb_array_elements(g->'products') p WHERE p->>'product_id'=product->>'id');
     IF addon IS NULL THEN RAISE EXCEPTION 'Invalid addon'; END IF;
     unit:=unit+(addon->>'price_delta')::numeric*100;
    END LOOP;
    total:=total+unit*qty;
    lines:=lines||jsonb_build_array(jsonb_build_object('productId',product->>'id','quantity',qty,'addonIds',line->'addonIds','unitCents',unit));
   END LOOP;
   IF total<=0 OR total+fee>10000000 OR (zone IS NOT NULL AND total<greatest(coalesce((zone->>'minimum_order')::numeric,0),coalesce((s.catalog#>>'{settings,min_order_amount}')::numeric,0))*100) THEN RAISE EXCEPTION 'Invalid total'; END IF;
   canonical:=p_body-'intentId';
   SELECT * INTO o FROM orders WHERE session_id=v.id AND intent_id=(p_body->>'intentId')::uuid;
   IF FOUND THEN
    IF o.payload IS DISTINCT FROM canonical THEN RAISE EXCEPTION 'Intent conflict'; END IF;
    RETURN order_dto(o,s);
   END IF;
   IF (SELECT count(*) FROM orders WHERE session_id=v.id)>=30 THEN RAISE EXCEPTION 'Demo quota'; END IF;
   INSERT INTO orders(session_id,order_number,intent_id,payload,items,amount_cents,fulfillment)
   VALUES(v.id,(SELECT coalesce(max(order_number),0)+1 FROM orders WHERE session_id=v.id),(p_body->>'intentId')::uuid,canonical,lines,total+fee,p_body->>'fulfillment') RETURNING * INTO o;
   RETURN order_dto(o,s);
 ELSIF p_action IN ('tracking','pix','admin/transition') THEN
   IF p_body->>'orderId' IS NULL OR (p_action IN('tracking','pix') AND p_body-'orderId'<>'{}') OR
      (p_action='admin/transition' AND (p_body-'orderId'-'expectedStatus'-'nextStatus'<>'{}' OR NOT(p_body ?& ARRAY['orderId','expectedStatus','nextStatus']))) THEN RAISE EXCEPTION 'Invalid action'; END IF;
   SELECT * INTO o FROM orders WHERE id=(p_body->>'orderId')::uuid AND session_id=v.id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Demo denied' USING ERRCODE='42501'; END IF;
   IF p_action='tracking' THEN RETURN order_dto(o,s); END IF;
   SELECT * INTO r FROM receipts WHERE order_id=o.id AND session_id=v.id;
   IF p_action='pix' THEN
    IF o.status='CANCELLED' OR (r.id IS NULL AND o.status<>'RECEIVED') THEN RAISE EXCEPTION 'Invalid receipt state'; END IF;
    IF r.id IS NULL THEN INSERT INTO receipts(order_id,session_id,amount_cents) VALUES(o.id,v.id,o.amount_cents) RETURNING * INTO r; END IF;
    RETURN jsonb_build_object('instanceId',s.instance_id,'organizationId',s.organization_id,'sessionId',v.id,'orderId',o.id,'receiptId',r.id,'amountCents',r.amount_cents,'simulation',true,'financialConfirmation',false);
   END IF;
   allowed:=CASE o.status WHEN 'RECEIVED' THEN 'CONFIRMED' WHEN 'CONFIRMED' THEN 'PREPARING' WHEN 'PREPARING' THEN 'READY' WHEN 'READY' THEN CASE o.fulfillment WHEN 'DELIVERY' THEN 'OUT_FOR_DELIVERY' ELSE 'DELIVERED' END WHEN 'OUT_FOR_DELIVERY' THEN 'DELIVERED' END;
   IF r.id IS NULL OR allowed IS NULL OR p_body->>'expectedStatus' IS DISTINCT FROM o.status OR p_body->>'nextStatus' IS DISTINCT FROM allowed THEN RAISE EXCEPTION 'Invalid transition'; END IF;
   INSERT INTO history(order_id,from_status,to_status) VALUES(o.id,o.status,allowed);
   UPDATE orders SET status=allowed WHERE id=o.id AND session_id=v.id RETURNING * INTO o;
   RETURN order_dto(o,s);
 END IF;
 RAISE EXCEPTION 'Invalid demo action';
END $fn$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA neroxa_food_demo_v1 FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION neroxa_food_demo_v1.open_session(text),neroxa_food_demo_v1.session_scope(text),neroxa_food_demo_v1.run_action(text,uuid,text,jsonb) TO neroxa_food_demo_runtime_v1;
-- PostgreSQL 16+: role creators do not automatically receive SET permission.
-- Temporarily allow only the installing role to transfer ownership to the new NOLOGIN owner.
GRANT neroxa_food_demo_owner_v1 TO CURRENT_USER WITH SET TRUE;
ALTER FUNCTION neroxa_food_demo_v1.open_session(text) OWNER TO neroxa_food_demo_owner_v1;
ALTER FUNCTION neroxa_food_demo_v1.session_scope(text) OWNER TO neroxa_food_demo_owner_v1;
ALTER FUNCTION neroxa_food_demo_v1.order_dto(neroxa_food_demo_v1.orders,neroxa_food_demo_v1.shop) OWNER TO neroxa_food_demo_owner_v1;
ALTER FUNCTION neroxa_food_demo_v1.run_action(text,uuid,text,jsonb) OWNER TO neroxa_food_demo_owner_v1;
REVOKE CREATE ON SCHEMA neroxa_food_demo_v1 FROM neroxa_food_demo_owner_v1;
REVOKE SET OPTION FOR neroxa_food_demo_owner_v1 FROM CURRENT_USER;


-- Candidate stays DRAFT. Demo UUIDs are never commercial organization/instance identifiers.
-- Catalog is the fixed original V3 menu; add-ons and delivery zone explicitly simulated.
INSERT INTO neroxa_food_demo_v1.shop(host,catalog) VALUES('mvp.neroxa.ia.br',$catalog${"categories":[{"id":"00000000-0000-4000-8000-000000000010","name":"Burgers","active":true,"sort_order":0},{"id":"00000000-0000-4000-8000-000000000011","name":"Acompanhamentos","active":true,"sort_order":1},{"id":"00000000-0000-4000-8000-000000000012","name":"Bebidas","active":true,"sort_order":2}],"products":[{"id":"00000000-0000-4000-8000-000000000020","name":"Brasa Double","slug":"brasa-double","price":39.9,"category_id":"00000000-0000-4000-8000-000000000010","description":"Dois smash burgers, cheddar duplo, cebola caramelizada, picles e molho da casa.","active":true,"sort_order":0,"metadata":{"kind":"BURGER","available":true}},{"id":"00000000-0000-4000-8000-000000000021","name":"Classic 77","slug":"classic-77","price":29.9,"category_id":"00000000-0000-4000-8000-000000000010","description":"Blend artesanal, cheddar, alface crocante, tomate e molho especial.","active":true,"sort_order":1,"metadata":{"kind":"BURGER","available":true}},{"id":"00000000-0000-4000-8000-000000000022","name":"Bacon Smoke","slug":"bacon-smoke","price":42.9,"category_id":"00000000-0000-4000-8000-000000000010","description":"Double smash, bacon crocante, cheddar e barbecue defumado.","active":true,"sort_order":2,"metadata":{"kind":"BURGER","available":true}},{"id":"00000000-0000-4000-8000-000000000023","name":"Crispy Chicken","slug":"crispy-chicken","price":32.9,"category_id":"00000000-0000-4000-8000-000000000010","description":"Frango empanado crocante, coleslaw e maionese da casa.","active":true,"sort_order":3,"metadata":{"kind":"BURGER","available":true}},{"id":"00000000-0000-4000-8000-000000000024","name":"Fritas Brasa","slug":"fritas-brasa","price":24.9,"category_id":"00000000-0000-4000-8000-000000000011","description":"Batatas douradas com cheddar cremoso e bacon crocante.","active":true,"sort_order":4,"metadata":{"kind":"SIDE","available":true}},{"id":"00000000-0000-4000-8000-000000000025","name":"Cola artesanal","slug":"cola-artesanal","price":9.9,"category_id":"00000000-0000-4000-8000-000000000012","description":"Cola gelada, servida com muito gelo.","active":true,"sort_order":5,"metadata":{"kind":"DRINK","available":true}}],"addon_groups":[{"id":"00000000-0000-4000-8000-000000000091","name":"Adicionais de demonstração","required":false,"min_selections":0,"max_selections":2,"active":true,"sort_order":0,"products":[{"product_id":"00000000-0000-4000-8000-000000000020","sort_order":0},{"product_id":"00000000-0000-4000-8000-000000000021","sort_order":0},{"product_id":"00000000-0000-4000-8000-000000000022","sort_order":0},{"product_id":"00000000-0000-4000-8000-000000000023","sort_order":0}],"addons":[{"id":"00000000-0000-4000-8000-000000000092","name":"Cheddar extra","price_delta":3,"active":true,"sort_order":0},{"id":"00000000-0000-4000-8000-000000000093","name":"Bacon extra","price_delta":5,"active":true,"sort_order":1}]}],"delivery_zones":[{"id":"00000000-0000-4000-8000-000000000090","name":"Bairro fictício","active":true,"delivery_fee":7.9,"minimum_order":0}],"settings":{"delivery_enabled":true,"pickup_enabled":true,"min_order_amount":0}}$catalog$::jsonb);
COMMIT;
