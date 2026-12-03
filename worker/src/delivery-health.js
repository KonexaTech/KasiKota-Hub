// Read-only, private-staging observability. Caller authorization lives in neon-api.
import {signedDeliveryIntake,DELIVERY_INTAKE_PATH} from './delivery-intake-request.js';
const service='https://konexa-delivery-private-staging.pages.dev';
const api='https://kota-connect-api-dev.siboniisozulu.workers.dev';
const unavailable=(diagnostic='configuration')=>Response.json({ok:false,error:'Delivery health unavailable',diagnostic},{status:503,headers:{'cache-control':'no-store'}});
export async function deliveryHealth(request,env,fetcher=globalThis.fetch){
 if(env.NEON_ONLY_MODE!=='true'||new URL(request.url).origin!==api||![service,service+'/'].includes(env.DELIVERY_SERVICE_URL)||![env.DELIVERY_CF_ACCESS_CLIENT_ID,env.DELIVERY_CF_ACCESS_CLIENT_SECRET].every(x=>typeof x==='string'&&x.length>0&&x.length<=1024&&!/[^\x21-\x7e]/.test(x)))return unavailable();
 try{
  const response=await fetcher(service+'/v1/health',{method:'GET',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{accept:'application/json','cf-access-client-id':env.DELIVERY_CF_ACCESS_CLIENT_ID,'cf-access-client-secret':env.DELIVERY_CF_ACCESS_CLIENT_SECRET}});
  if(response.status!==200){
   let phase='';
   if(response.status===503){try{const d=await response.json();const allowed=['expected_neon_host_validation','hyperdrive_binding_validation','hyperdrive_connection_initialization','service_runtime_initialization','api_health_or_request','database_connection','database_probe','driver_audit_catalog','auth_schema_catalog','status_outbox_catalog','recovery_audit_catalog'];if(allowed.includes(d?.stage))phase='_'+d.stage;}catch{}}
   return unavailable('upstream_http_'+response.status+phase);
  }
  const text=await response.text();if(text.length>4096)return unavailable('invalid_response');const data=JSON.parse(text);
  if(data?.ok!==true||data.service!=='konexa-delivery'||data.payments_enabled!==false||data.driver_schema_ready!==true||data.auth_schema_ready!==true||data.status_schema_ready!==true||typeof data.sourceCommit!=='string'||!/^[a-f0-9]{40}$/.test(data.sourceCommit))return unavailable('invalid_readiness');
  let intakeVerified=false;
  if(data.intake_enabled===true&&data.kota_source_configured===true){
   // Authenticated transport with deliberately invalid schema: no order ID means
   // validation must stop before source lookup, job creation or dispatch.
   const intake=await fetcher(service+DELIVERY_INTAKE_PATH,await signedDeliveryIntake(env,'{}'));
   if(intake.status!==400){await intake.body?.cancel();return unavailable('intake_auth_http_'+intake.status);}
   const type=intake.headers.get('content-type')||'';
   const text=await intake.text();
   if(!type.includes('application/json')||text.length>1024||JSON.parse(text)?.error!=='invalid_request')return unavailable('intake_auth_unverified');
   intakeVerified=true;
  }
  return Response.json({ok:true,delivery_source_commit:data.sourceCommit,payments_enabled:false,...(intakeVerified?{intake_auth_verified:true}:{}),...(typeof data.intake_enabled==='boolean'?{intake_enabled:data.intake_enabled}:{}),...(typeof data.kota_source_configured==='boolean'?{kota_source_configured:data.kota_source_configured}:{})},{headers:{'cache-control':'no-store'}});
 }catch{return unavailable('transport_or_invalid_response');}
}
