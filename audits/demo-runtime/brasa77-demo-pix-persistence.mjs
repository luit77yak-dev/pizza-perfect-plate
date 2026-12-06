// Candidate application service; requires reviewed runtime admission and transaction adapter.
import {simulateDemoPix} from './brasa77-demo-pix.mjs';
function buildService(simulateDemoPix){
 return async function confirmDemoPix({request, runtime, repository, clock=Date.now}){
  const deny=()=>{throw Error("Simulação indisponível.");};
  const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
  if(!request||Object.keys(request).length!==2||request.action!=="SIMULATE_PIX"||!uuid(request.orderId)||typeof runtime?.assertAdmission!=="function"||typeof repository?.withTransaction!=="function")deny();
  await runtime.assertAdmission();
  return repository.withTransaction(async tx=>{
   // This port must authenticate and lock the session and resolve the order from a
   // server-owned demo entitlement. Never accept scope or price from request.body.
   const bound=await tx.lockAuthorizedDemoOrder(request.orderId);
   if(!bound||!bound.scope||!bound.order||bound.order.id!==request.orderId)deny();
   const {scope,order}=bound;
   const now=clock();
   // Validate current admission, session and ownership even on idempotent replay.
   // Prior confirmed receipts may be read after normal operational advancement.
   const validationOrder={...order,status:"RECEIVED"};
   const projected=simulateDemoPix({scope,order:validationOrder,request,now});
   const previous=await tx.readReceipt(order.id);
   const receiptKey={instanceId:scope.instanceId,sessionId:scope.sessionId,orderId:order.id,amountCents:projected.amountCents,simulation:true,financialConfirmation:false};
   const check=r=>{
    if(!r||r.instanceId!==receiptKey.instanceId||r.sessionId!==receiptKey.sessionId||r.orderId!==receiptKey.orderId||r.amountCents!==receiptKey.amountCents||r.simulation!==true||r.financialConfirmation!==false||!uuid(r.receiptId))deny();
    return Object.freeze({...projected,receiptId:r.receiptId});
   };
   if(previous){if(order.status==="CANCELLED")deny();await runtime.assertAdmission();return check(previous);}
   if(order.status!=="RECEIVED")deny();
   await runtime.assertAdmission();
   // UNIQUE(order_id), atomic insert-or-return under the locked scope. No payment
   // provider calls, payment state changes, or generic order mutation here.
   const saved=await tx.insertReceiptOnce(receiptKey);
   const result=check(saved);
   await runtime.assertAdmission();
   return result;
  });
 };
}
export const confirmDemoPix=buildService(simulateDemoPix);
