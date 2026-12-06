# BRASA 77 — review checkpoint after unified PostgreSQL proof

- Unified proof: https://github.com/luit77yak-dev/pizza-perfect-plate/actions/runs/47590546179 — PASS.
- Catalog transport tests: https://github.com/luit77yak-dev/pizza-perfect-plate/actions/runs/47589869737 — PASS.
- No production order, entitlement, role, gateway, domain, or deployment was created by these tests.

## Decision to resolve, not another synthetic milestone
Owner requested the existing commercial Supabase project. The current reviewed demo-target.mjs requires a physically separate project. The actual installed Food lifecycle requires ACTIVE subscription + completed provisioning + structural readiness. Shared-project DEMO support is therefore not compatible with the existing candidate. Do not weaken or bypass those gates or fabricate financial/lifecycle state.

An additive storage candidate is provided in brasa77-demo-storage-candidate.sql. It uses the existing Food order and instance IDs, does not create a new order backend, and has no runtime grants, activation state, or public API. It is deliberately NOT deployable yet. The remaining work is a single independently reviewed change covering DEMO lifecycle, explicit tenant isolation, identity/role and session enforcement, transaction adapter, and integration into the real Food runtime. Tests must exercise the actual commercial SQL baseline in a disposable environment, including A/B/DEMO negative access and financial non-interference. Do not count another standalone fixture as operational readiness.

Site source: the approved Sites project is not available to this session; preserve the current public MVP. UI integration must use the original editable project or an authorized export. No DNS replacement.

## Alternatives
A physically separate demo project preserves the original reviewed design, but requires owner's change of architecture and any cost approval. Shared project remains the requested target; no alternate project or production mutation is authorized by this checkpoint.

Acceptance: first real demonstration order under an explicitly admitted runtime, simulated receipt, kitchen transition, buyer readback, and verified isolation; not a synthetic payment or direct database override.
