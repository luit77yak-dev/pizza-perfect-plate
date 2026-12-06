// Presentation adapter only. The existing Food server owns authorization and pricing.
const HOST = 'mvp.neroxa.ia.br';
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const fail = () => { throw new Error('Revise o carrinho ou a disponibilidade da loja.'); };
const cents = value => {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+(?:\.\d{1,2})?$/.test(value))) fail();
  const n = Number(value), c = Math.round(n * 100);
  if (!Number.isFinite(n) || n < 0 || !Number.isSafeInteger(c) || Math.abs(n * 100 - c) > 1e-6) fail();
  return c;
};
const text = (v, max, required = false) => {
  if (v == null && !required) return null;
  if (typeof v !== 'string' || v.length > max || (required && !v.trim())) fail();
  return v.trim() || null;
};
const neighborhoodKey = s => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/\s+/g, ' ');
export function prepareBrasaCart(catalog, cart, fulfillment, neighborhood = null, now = Date.now()) {
  const ctx = catalog?.context, a = catalog?.availability, settings = catalog?.settings;
  if (catalog?.selection_contract !== 'GROUP_ADDONS_V1' || ctx?.domain !== HOST || ctx?.instance_status !== 'ACTIVE' || !UUID.test(ctx?.instance_id ?? '') || !UUID.test(ctx?.organization_id ?? '') || !settings) fail();
  const age = now - Date.parse(a?.checked_at);
  if (a?.contract !== 'INSTANCE_AVAILABILITY_V1' || a.instance_id !== ctx.instance_id || a.configured !== true || a.open !== true || !Number.isFinite(age) || age < -30000 || age > 90000) fail();
  if (!['DELIVERY','PICKUP'].includes(fulfillment) || (fulfillment === 'DELIVERY' ? settings.delivery_enabled !== true : settings.pickup_enabled !== true)) fail();
  if (!Array.isArray(cart) || cart.length < 1 || cart.length > 40 || !Array.isArray(catalog.products) || !Array.isArray(catalog.addon_groups) || !Array.isArray(catalog.categories)) fail();
  const items = cart.map(line => {
    const products = catalog.products.filter(p => p.id === line?.productId);
    const p = products[0];
    if (products.length !== 1 || !UUID.test(p.id) || p.active !== true || p.metadata?.available === false || p.metadata?.kind === 'COMBO' || (p.category_id != null && !catalog.categories.some(c => c.id === p.category_id && c.active === true))) fail();
    // Do not silently omit options not represented by the BRASA burger UI.
    if (p.metadata?.options != null && (!Array.isArray(p.metadata.options) || p.metadata.options.length)) fail();
    const ids = line.addonIds ?? [];
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 10 || !Array.isArray(ids) || ids.length > 50 || new Set(ids).size !== ids.length || ids.some(id => !UUID.test(id))) fail();
    const groups = catalog.addon_groups.filter(g => Array.isArray(g.products) && g.products.some(x => x.product_id === p.id));
    const available = new Map();
    for (const g of groups) {
      if (g.active !== true || typeof g.required !== 'boolean' || !Array.isArray(g.addons) || !Number.isSafeInteger(g.min_selections) || !Number.isSafeInteger(g.max_selections) || g.min_selections < 0 || g.max_selections < Math.max(g.min_selections, g.required ? 1 : 0)) fail();
      for (const add of g.addons.filter(x => x.active === true)) {
        if (!UUID.test(add.id) || available.has(add.id)) fail();
        available.set(add.id, cents(add.price_delta));
      }
      const chosen = g.addons.filter(x => x.active === true && ids.includes(x.id)).length;
      if (chosen < Math.max(g.min_selections, g.required ? 1 : 0) || chosen > g.max_selections) fail();
    }
    if (ids.some(id => !available.has(id))) fail();
    const unit = cents(p.price) + ids.reduce((sum,id) => sum + available.get(id), 0);
    if (!Number.isSafeInteger(unit)) fail();
    return {product_id:p.id,selection_contract:'GROUP_ADDONS_V1',quantity:line.quantity,expected_unit_price:unit/100,group_addon_ids:[...ids],size_id:null,crust_id:null,notes:text(line.notes,500)};
  });
  const subtotal = items.reduce((sum,i) => sum+cents(i.expected_unit_price)*i.quantity,0);
  let fee = 0, matched = null;
  if (fulfillment === 'DELIVERY') {
    const key = neighborhoodKey(text(neighborhood,120,true));
    const matches = (catalog.delivery_zones ?? []).filter(z => z.active === true && Array.isArray(z.neighborhoods) && z.neighborhoods.some(n => typeof n === 'string' && neighborhoodKey(n) === key));
    if (matches.length !== 1) fail();
    const z = matches[0]; matched = z.neighborhoods.find(n => typeof n === 'string' && neighborhoodKey(n) === key);
    fee = cents(z.delivery_fee);
    if (subtotal < Math.max(cents(settings.min_order_amount ?? 0),cents(z.minimum_order ?? 0))) fail();
  }
  if (!Number.isSafeInteger(subtotal+fee)) fail();
  return {instance_id:ctx.instance_id,organization_id:ctx.organization_id,store_domain:HOST,fulfillment,items,subtotal:subtotal/100,delivery_fee:fee/100,expected_total:(subtotal+fee)/100,neighborhood:matched};
}
