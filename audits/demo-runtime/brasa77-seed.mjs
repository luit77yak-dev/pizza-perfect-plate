/** Draft catalog only; never imported automatically into a live database. */
export const seed = {
  "contract": "BRASA77_CATALOG_DRAFT_V1",
  "deploymentAuthorized": false,
  "source": "Referência visual e demonstração anterior; catálogo integral do site ainda não recuperado.",
  "domain": "mvp.neroxa.ia.br",
  "name": "BRASA 77",
  "theme": {
    "tagline": "Fogo. Carne. Atitude.",
    "primary": "amber",
    "background": "dark"
  },
  "paymentMode": "SIMULATED_ONLY",
  "settings": {
    "delivery_enabled": true,
    "pickup_enabled": true,
    "min_order_amount": 0,
    "estimated_delivery_minutes": 45,
    "estimated_pickup_minutes": 20
  },
  "availability": {
    "timezone": "America/Sao_Paulo",
    "enabled": false,
    "weekly_hours": []
  },
  "categories": [
    {
      "slug": "classicos",
      "name": "Clássicos"
    },
    {
      "slug": "acompanhamentos",
      "name": "Acompanhamentos"
    },
    {
      "slug": "bebidas",
      "name": "Bebidas"
    }
  ],
  "products": [
    {
      "slug": "brasa-classico",
      "category": "classicos",
      "name": "Brasa clássico",
      "price": 29.9,
      "kind": "BURGER"
    },
    {
      "slug": "batata-crocante",
      "category": "acompanhamentos",
      "name": "Batata crocante",
      "price": 14.9,
      "kind": "SIDE"
    },
    {
      "slug": "refrigerante",
      "category": "bebidas",
      "name": "Refrigerante",
      "price": 6.9,
      "kind": "DRINK"
    }
  ],
  "proposed_addon_groups": [
    {
      "name": "Extras do hambúrguer (exemplo)",
      "products": [
        "brasa-classico"
      ],
      "required": false,
      "min_selections": 0,
      "max_selections": 2,
      "addons": [
        {
          "name": "Queijo extra",
          "price_delta": 3
        },
        {
          "name": "Bacon extra",
          "price_delta": 5
        }
      ]
    }
  ],
  "proposed_delivery_zones": [
    {
      "name": "Região demonstrativa",
      "neighborhoods": [
        "Bairro Demo"
      ],
      "delivery_fee": 7.9,
      "minimum_order": 0,
      "estimated_minutes": 45
    }
  ],
  "notes": [
    "Produtos e preços recuperados da demonstração institucional; conferir com o site Brasa 77 aprovado antes de importar.",
    "Adicionais e bairro são dados sintéticos propostos, não dados reais nem preços aprovados.",
    "Horário mantido vazio e disponibilidade desabilitada até configuração autorizada.",
    "Não contém identificadores de instância ou organização. Importação somente pelo fluxo de provisionamento autorizado. Nenhuma assinatura cobrável ou gateway real."
  ]
};
export function validate(s){
 const deny=()=>{throw Error("Seed inválido");};
 const money=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&Number.isSafeInteger(Math.round(n*100))&&Math.abs(n*100-Math.round(n*100))<1e-6;
 const unique=a=>Array.isArray(a)&&a.length>0&&a.every(x=>typeof x.slug==="string"&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x.slug)&&typeof x.name==="string"&&x.name.trim())&&new Set(a.map(x=>x.slug)).size===a.length;
 if(s.contract!=="BRASA77_CATALOG_DRAFT_V1"||s.deploymentAuthorized!==false||s.domain!=="mvp.neroxa.ia.br"||s.paymentMode!=="SIMULATED_ONLY"||s.availability?.enabled!==false||s.availability.timezone!=="America/Sao_Paulo"||!Array.isArray(s.availability.weekly_hours)||s.availability.weekly_hours.length||"organization_id" in s||"instance_id" in s)deny();
 if(!unique(s.categories)||!unique(s.products)||!s.products.every(p=>s.categories.some(c=>c.slug===p.category)&&money(p.price)&&["BURGER","SIDE","DRINK"].includes(p.kind)))deny();
 if(!Array.isArray(s.proposed_addon_groups)||!s.proposed_addon_groups.every(g=>Array.isArray(g.products)&&g.products.length>0&&g.products.every(p=>s.products.some(x=>x.slug===p))&&typeof g.required==="boolean"&&Number.isInteger(g.min_selections)&&Number.isInteger(g.max_selections)&&g.min_selections>=0&&g.max_selections>=Math.max(g.min_selections,g.required?1:0)&&Array.isArray(g.addons)&&g.max_selections<=g.addons.length&&g.addons.every(a=>typeof a.name==="string"&&money(a.price_delta))))deny();
 if(!Array.isArray(s.proposed_delivery_zones)||!s.proposed_delivery_zones.every(z=>Array.isArray(z.neighborhoods)&&z.neighborhoods.length>0&&z.neighborhoods.every(n=>typeof n==="string"&&n.trim())&&money(z.delivery_fee)&&money(z.minimum_order)))deny();
 return {categories:s.categories.length,products:s.products.length,addons:s.proposed_addon_groups.reduce((n,g)=>n+g.addons.length,0),zones:s.proposed_delivery_zones.length};
}
