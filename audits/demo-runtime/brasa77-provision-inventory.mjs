// Offline projection only: no SQL, network, credentials, or activation.
export function prepareCatalogInventory(seed){
 const reject=()=>{throw new Error("Catálogo demonstrativo inválido.");};
 if(seed?.contract!=="BRASA77_CATALOG_DRAFT_V1"||seed.deploymentAuthorized!==false||seed.paymentMode!=="SIMULATED_ONLY"||seed.domain!=="mvp.neroxa.ia.br"||seed.availability?.enabled!==false||seed.availability.timezone!=="America/Sao_Paulo")reject();
 const price=n=>{if(typeof n!=="number"||!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.round(n*100))||Math.abs(n*100-Math.round(n*100))>1e-6)reject();return n;};
 const label=s=>{if(typeof s!=="string"||!s.trim()||s.length>120)reject();return s.trim();};
 const slug=s=>{if(typeof s!=="string"||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s))reject();return s;};
 if(!Array.isArray(seed.categories)||!Array.isArray(seed.products)||!Array.isArray(seed.proposed_addon_groups)||!Array.isArray(seed.proposed_delivery_zones)||seed.categories.length===0||seed.products.length===0)reject();
 const cats=seed.categories.map((c,i)=>({slug:slug(c.slug),name:label(c.name),sort_order:i,active:false}));
 const unique=(rows,key)=>{if(new Set(rows.map(r=>r[key])).size!==rows.length)reject();};unique(cats,"slug");
 const products=seed.products.map((p,i)=>{if(!cats.some(c=>c.slug===p.category)||!["BURGER","SIDE","DRINK"].includes(p.kind))reject();return {slug:slug(p.slug),category_slug:p.category,name:label(p.name),price:price(p.price),metadata:{kind:p.kind,available:false},sort_order:i,active:false};});unique(products,"slug");
 const groups=seed.proposed_addon_groups.map((g,i)=>{
  if(typeof g.required!=="boolean"||!Number.isSafeInteger(g.min_selections)||!Number.isSafeInteger(g.max_selections)||g.min_selections<0||g.max_selections<Math.max(g.min_selections,g.required?1:0)||!Array.isArray(g.addons)||g.max_selections>g.addons.length||!Array.isArray(g.products)||!g.products.length||new Set(g.products).size!==g.products.length||g.products.some(s=>!products.some(p=>p.slug===s)))reject();
  const addons=g.addons.map((a,j)=>({name:label(a.name),price_delta:price(a.price_delta),sort_order:j,active:false}));unique(addons,"name");
  return {name:label(g.name),required:g.required,min_selections:g.min_selections,max_selections:g.max_selections,sort_order:i,active:false,product_slugs:[...g.products],addons};
 });unique(groups,"name");
 const zones=seed.proposed_delivery_zones.map((z,i)=>{
  if(!Array.isArray(z.neighborhoods)||!z.neighborhoods.length||!Number.isSafeInteger(z.estimated_minutes)||z.estimated_minutes<1)reject();
  const neighborhoods=z.neighborhoods.map(label);if(new Set(neighborhoods.map(s=>s.toLowerCase())).size!==neighborhoods.length)reject();
  return {name:label(z.name),neighborhoods,delivery_fee:price(z.delivery_fee),minimum_order:price(z.minimum_order),estimated_minutes:z.estimated_minutes,sort_order:i,active:false};
 });unique(zones,"name");
 return {contract:"BRASA77_PROVISION_INVENTORY_DRAFT_V1",domain:seed.domain,mode:"SIMULATED_ONLY",activation:false,organization_id:null,instance_id:null,requiresReviewedProvisioning:true,categories:cats,products,addon_groups:groups,delivery_zones:zones,availability:{enabled:false,timezone:"America/Sao_Paulo"},weekly_hours:[]};
}
