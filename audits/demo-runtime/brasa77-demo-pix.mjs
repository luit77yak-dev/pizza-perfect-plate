// Pure receipt projection, not a payment processor. Scope and order must be loaded and authorized server-side. No persistence, gateway, or runtime admission here.
export function simulateDemoPix({scope,order,request,now}) {
 const reject=()=>{throw new Error("Simulação indisponível.");};
 const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
 if(!scope||scope.mode!=="DEMO"||scope.paymentMode!=="SIMULATED_ONLY"||scope.domain!=="mvp.neroxa.ia.br"||scope.gatewayConfigured!==false||scope.revoked!==false||!uuid(scope.instanceId)||!uuid(scope.sessionId)||!Number.isFinite(now)||!Number.isFinite(scope.expiresAt)||now>=scope.expiresAt)reject();
 if(!order||!uuid(order.id)||order.instanceId!==scope.instanceId||order.sessionId!==scope.sessionId||order.mode!=="DEMO"||order.status!=="RECEIVED"||!Number.isSafeInteger(order.amountCents)||order.amountCents<1)reject();
 if(!request||Object.keys(request).length!==2||request.orderId!==order.id||request.action!=="SIMULATE_PIX")reject();
 return Object.freeze({contract:"BRASA77_DEMO_PIX_SIMULATION_V1",orderId:order.id,amountCents:order.amountCents,simulation:true,financialConfirmation:false,message:"Pix demonstrativo simulado. Nenhum valor foi cobrado."});
}
