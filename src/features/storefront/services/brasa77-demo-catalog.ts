// BRASA 77 read-only UI integration. This check is presentation defense only:
// the server must independently authenticate and authorize every operation.
// No mutation, fallback, live gateway, or change to the existing admission gate.
import { fetchCommercialCatalog, commercialStoreStatus } from "./commercial-catalog.ts";

const DEMO_ORIGIN = "https://mvp.neroxa.ia.br";
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
type Row = Record<string, unknown>;
const invalid = (): never => { throw Error("Catálogo demonstrativo indisponível."); };
const record = (x: unknown): Row => {
  if (!x || typeof x !== "object" || Array.isArray(x)) return invalid();
  return x as Row;
};
const rows = (x: unknown): Row[] => Array.isArray(x) ? x.map(record) : invalid();
const id = (x: unknown): string => typeof x === "string" && UUID.test(x) ? x : invalid();
const label = (x: unknown): string => typeof x === "string" && x.trim() && x.length <= 300 ? x : invalid();
const integer = (x: unknown): number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0 ? x : invalid();
const money = (x: unknown): number => {
  if (typeof x !== "number" && !(typeof x === "string" && /^\d+(?:\.\d{1,2})?$/.test(x))) return invalid();
  const n = Number(x);
  if (!Number.isFinite(n) || n < 0 || !Number.isSafeInteger(Math.round(n * 100)) || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) return invalid();
  return n;
};
export async function loadBrasa77Catalog(origin: string, fetcher: typeof fetch = fetch, now = Date.now()) {
  if (origin !== DEMO_ORIGIN) return invalid();
  const data = await fetchCommercialCatalog(origin, fetcher);
  const ctx = record(data.catalog["context"]);
  const demo = record(data.catalog["demo"]);
  const instanceId = id(ctx["instance_id"]), organizationId = id(ctx["organization_id"]);
  // Proposed explicit backend response contract; a commercial catalog alone is never sufficient.
  if (demo["contract"] !== "NEROXA_FOOD_DEMO_V1" || demo["mode"] !== "DEMO" ||
      demo["payment_mode"] !== "SIMULATED_ONLY" || demo["gateway_configured"] !== false ||
      demo["instance_id"] !== instanceId || demo["organization_id"] !== organizationId ||
      demo["domain"] !== "mvp.neroxa.ia.br") return invalid();
  const categoryIds = new Set<string>();
  const categories = rows(data.catalog["categories"]).filter(c => c["active"] === true).map(c => {
    const key = id(c["id"]);
    if (categoryIds.has(key)) return invalid();
    categoryIds.add(key);
    return { id: key, name: label(c["name"]), sortOrder: integer(c["sort_order"]) };
  }).sort((a,b) => a.sortOrder - b.sortOrder);
  const products = rows(data.catalog["products"]).filter(p => {
    const metadata = record(p["metadata"]);
    return p["active"] === true && metadata["available"] !== false &&
      (p["category_id"] === null || (typeof p["category_id"] === "string" && categoryIds.has(p["category_id"])));
  }).map(p => ({
    id: id(p["id"]), name: label(p["name"]), categoryId: p["category_id"] === null ? null : id(p["category_id"]),
    price: money(p["price"]), sortOrder: integer(p["sort_order"]),
    description: typeof p["description"] === "string" ? p["description"] : null,
    addonGroups: data.addonGroups.filter(g => g.products.some(link => link.product_id === p["id"])),
  })).sort((a,b) => a.sortOrder - b.sortOrder);
  const availability = commercialStoreStatus(data.availability, now);
  return {instanceId, organizationId, categories, products, availability, paymentLabel: "Pagamento apenas demonstrativo", checkoutEnabled: false as const};
}
