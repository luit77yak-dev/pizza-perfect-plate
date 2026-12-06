// Server-only boundary for the BRASA 77 demonstration. Not wired into live runtime.
export const DEMO_HOST = "mvp.neroxa.ia.br";
export const DEMO_CONTRACT = "NEROXA_FOOD_DEMO_V1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROJECT = /^[a-z0-9]{20}$/;
const PATHS = new Set([
  "/api/commercial/catalog", "/api/commercial/checkout", "/api/commercial/tracking",
  "/api/commercial/admin/list", "/api/commercial/admin/detail", "/api/commercial/admin/transition"
]);
const deny = () => { throw new Error("Food demo target not admitted"); };

/**
 * All configuration and ports are supplied by the trusted server, never by the client.
 * readTarget must return a marker read over the exact isolated database connection
 * that will execute the operation. The caller must keep that same connection pinned.
 * The existing admission verifier is mandatory; this boundary does not replace it.
 */
export async function assertFoodDemoTarget(request, config, ports) {
  if (typeof window !== "undefined") deny();
  const url = new URL(request.url);
  if (url.origin !== "https://" + DEMO_HOST || request.method !== "POST" ||
      !PATHS.has(url.pathname) || url.search || request.headers.get("origin") !== url.origin ||
      (request.headers.has("host") && request.headers.get("host") !== DEMO_HOST)) deny();
  if (!config || config.contract !== DEMO_CONTRACT || config.paymentMode !== "SIMULATED_ONLY" ||
      config.gatewayConfigured !== false ||
      !PROJECT.test(config.demoProject ?? "") || !PROJECT.test(config.commercialProject ?? "") ||
      config.demoProject === config.commercialProject ||
      !UUID.test(config.instanceId ?? "") || !UUID.test(config.organizationId ?? "") ||
      typeof ports?.assertRuntimeAdmission !== "function" || typeof ports?.readTarget !== "function") deny();
  await ports.assertRuntimeAdmission();
  const target = await ports.readTarget();
  if (!target || target.contract !== DEMO_CONTRACT || target.project !== config.demoProject ||
      target.domain !== DEMO_HOST || target.instanceId !== config.instanceId ||
      target.organizationId !== config.organizationId || target.paymentMode !== "SIMULATED_ONLY") deny();
  await ports.assertRuntimeAdmission();
  return Object.freeze({domain: DEMO_HOST, instance_id: config.instanceId, organization_id: config.organizationId});
}
