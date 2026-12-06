-- Candidate additive storage for a future reviewed DEMO entitlement.
-- NOT a production migration; do not execute against the commercial project.
-- No modification of Food lifecycle, grants, subscriptions, payment or order tables.
CREATE SCHEMA neroxa_demo_private;
REVOKE ALL ON SCHEMA neroxa_demo_private FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE neroxa_demo_private.entitlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instance_id uuid NOT NULL UNIQUE REFERENCES public.neroxa_system_instances(id) ON DELETE RESTRICT,
  organization_id uuid NOT NULL REFERENCES public.neroxa_organizations(id) ON DELETE RESTRICT,
  host text NOT NULL UNIQUE CHECK(host = 'mvp.neroxa.ia.br'),
  mode text NOT NULL DEFAULT 'DEMO' CHECK(mode = 'DEMO'),
  payment_mode text NOT NULL DEFAULT 'SIMULATED_ONLY' CHECK(payment_mode = 'SIMULATED_ONLY'),
  state text NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','REVOKED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id,instance_id,organization_id)
);

CREATE TABLE neroxa_demo_private.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entitlement_id uuid NOT NULL,
  instance_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  capability_digest bytea NOT NULL UNIQUE CHECK(octet_length(capability_digest)=32),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK(expires_at>created_at AND expires_at<=created_at+interval '2 hours'),
  CHECK(revoked_at IS NULL OR revoked_at>=created_at),
  FOREIGN KEY(entitlement_id,instance_id,organization_id)
    REFERENCES neroxa_demo_private.entitlements(id,instance_id,organization_id) ON DELETE RESTRICT,
  UNIQUE(id,entitlement_id,instance_id,organization_id)
);

CREATE TABLE neroxa_demo_private.order_scope (
  order_id uuid PRIMARY KEY REFERENCES public.neroxa_orders(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL,
  entitlement_id uuid NOT NULL,
  instance_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  amount_cents bigint NOT NULL CHECK(amount_cents>0),
  FOREIGN KEY(session_id,entitlement_id,instance_id,organization_id)
    REFERENCES neroxa_demo_private.sessions(id,entitlement_id,instance_id,organization_id) ON DELETE RESTRICT,
  UNIQUE(order_id,session_id,entitlement_id,instance_id,organization_id,amount_cents)
);

CREATE TABLE neroxa_demo_private.pix_receipts (
  receipt_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE,
  session_id uuid NOT NULL,
  entitlement_id uuid NOT NULL,
  instance_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  amount_cents bigint NOT NULL CHECK(amount_cents>0),
  simulation boolean NOT NULL DEFAULT true CHECK(simulation IS TRUE),
  financial_confirmation boolean NOT NULL DEFAULT false CHECK(financial_confirmation IS FALSE),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(order_id,session_id,entitlement_id,instance_id,organization_id,amount_cents)
    REFERENCES neroxa_demo_private.order_scope(order_id,session_id,entitlement_id,instance_id,organization_id,amount_cents) ON DELETE RESTRICT
);

-- Defense in depth: no policy, no runtime role, no public RPC, no activation.
ALTER TABLE neroxa_demo_private.entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE neroxa_demo_private.entitlements FORCE ROW LEVEL SECURITY;
ALTER TABLE neroxa_demo_private.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE neroxa_demo_private.sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE neroxa_demo_private.order_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE neroxa_demo_private.order_scope FORCE ROW LEVEL SECURITY;
ALTER TABLE neroxa_demo_private.pix_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE neroxa_demo_private.pix_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA neroxa_demo_private FROM PUBLIC, anon, authenticated, service_role;

-- Required before review can accept this design:
-- 1. Enforce instance/organization consistency with the existing Food instance and
--    order rows on the same locked transaction; single-column FKs alone do not prove that.
-- 2. Prove admission, database identity, current session, revocation, expiry and
--    an explicit DEMO lifecycle, without relying on user-supplied scope.
-- 3. Prove role ACLs and tenant/session isolation against actual installed SQL.
-- 4. Preserve commercial guard, never mark fictitious subscription/job/payment as complete.
-- Until then the only entitlement states permitted are DRAFT and REVOKED.
