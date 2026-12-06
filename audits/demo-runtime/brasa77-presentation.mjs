// BRASA 77: presentation-only adapters for the existing Food order contract.
// No network access, authorization, payment or status mutation here.
const STATUSES = Object.freeze({
  RECEIVED: 'Pedido recebido', CONFIRMED: 'Pedido confirmado',
  PREPARING: 'Em preparo', READY: 'Pronto', OUT_FOR_DELIVERY: 'Saiu para entrega',
  DELIVERED: 'Concluído', CANCELLED: 'Cancelado',
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const valid = (status) => typeof status === 'string' && Object.hasOwn(STATUSES, status);
export function trackingView(status, fulfillment) {
  if (!valid(status) || !['DELIVERY','PICKUP'].includes(fulfillment)) throw new Error('Pedido inválido.');
  if (fulfillment === 'PICKUP' && status === 'OUT_FOR_DELIVERY') throw new Error('Status incompatível com retirada.');
  const steps = ['RECEIVED','CONFIRMED','PREPARING','READY',...(fulfillment === 'DELIVERY' ? ['OUT_FOR_DELIVERY'] : []),'DELIVERED'];
  const label = (s) => fulfillment === 'PICKUP' && s === 'READY' ? 'Pronto para retirada' : fulfillment === 'PICKUP' && s === 'DELIVERED' ? 'Retirado' : STATUSES[s];
  return Object.freeze({label:label(status),terminal:['DELIVERED','CANCELLED'].includes(status),cancelled:status === 'CANCELLED',steps:status === 'CANCELLED' ? [] : steps.map((s,i)=>Object.freeze({status:s,label:label(s),complete:i<steps.indexOf(status),current:s===status}))});
}
export function operationalQueues(orders, instanceId) {
  if (!UUID.test(instanceId ?? '') || !Array.isArray(orders) || orders.length>100) throw new Error('Lista inválida.');
  const seen=new Set();
  for(const o of orders){
    if(!o || !UUID.test(o.id??'') || o.instance_id!==instanceId || !valid(o.status) || !['PICKUP','DELIVERY'].includes(o.fulfillment) || seen.has(o.id)) throw new Error('Pedido fora do escopo ou inválido.');
    if(o.fulfillment==='PICKUP' && o.status==='OUT_FOR_DELIVERY') throw new Error('Status incompatível com retirada.');
    seen.add(o.id);
  }
  const select=(predicate)=>orders.filter(predicate).map(o=>Object.freeze({id:o.id,status:o.status,fulfillment:o.fulfillment,label:trackingView(o.status,o.fulfillment).label}));
  return Object.freeze({incoming:select(o=>o.status==='RECEIVED'),kitchen:select(o=>['CONFIRMED','PREPARING'].includes(o.status)),pickup:select(o=>o.fulfillment==='PICKUP'&&o.status==='READY'),dispatch:select(o=>o.fulfillment==='DELIVERY'&&o.status==='READY'),inDelivery:select(o=>o.fulfillment==='DELIVERY'&&o.status==='OUT_FOR_DELIVERY'),history:select(o=>['DELIVERED','CANCELLED'].includes(o.status))});
}
