// Diagnostic runner only. No order, driver, GPS or financial mutations.
import {stagingAccessFetch} from './staging-access-fetch.mjs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const site='https://kota-connect-neon-staging.pages.dev';
const api='https://kota-connect-api-dev.siboniisozulu.workers.dev';
export async function probeDeliveryHealth(env,fetcher=globalThis.fetch){
 if(!env.KOTA_TEST_ADMIN_EMAIL||!env.KOTA_TEST_ADMIN_PASSWORD)throw Error('BLOCKED: existing private staging administrator settings are required');
 const access=stagingAccessFetch(env,fetcher);let cookie='';
 const json=async response=>{try{return await response.json();}catch{return null;}};
 try{
  const login=await access(site+'/auth/sign-in/email',{method:'POST',headers:{origin:site,'content-type':'application/json'},body:JSON.stringify({email:env.KOTA_TEST_ADMIN_EMAIL,password:env.KOTA_TEST_ADMIN_PASSWORD}),signal:AbortSignal.timeout(20000)});
  cookie=login.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
  if(!login.ok||!cookie)throw Error('BLOCKED: existing staging administrator sign-in failed');
  const session=await access(site+'/auth/get-session',{headers:{cookie},signal:AbortSignal.timeout(20000)});
  if(!session.ok||!(await json(session))?.user?.emailVerified)throw Error('BLOCKED: verified staging administrator session unavailable');
  const tokenResponse=await access(site+'/auth/token',{headers:{cookie},signal:AbortSignal.timeout(20000)}),tokenData=await json(tokenResponse);
  const token=tokenData?.token||tokenData?.data?.token;
  if(!tokenResponse.ok||typeof token!=='string'||token.split('.').length!==3)throw Error('BLOCKED: signed staging token unavailable');
  const headers={authorization:'Bearer '+token};
  const identity=await access(api+'/api/me',{headers,signal:AbortSignal.timeout(20000)});
  if(!identity.ok||(await json(identity))?.admin!==true)throw Error('BLOCKED: administrator role not verified');
  const own=await access(api+'/api/health',{headers,signal:AbortSignal.timeout(20000)}),ownData=await json(own);
  const health=await access(api+'/api/admin/delivery-health',{headers,signal:AbortSignal.timeout(20000)}),data=await json(health);
  const diagnostic=/^(configuration|invalid_response|invalid_readiness|transport_or_invalid_response|intake_auth_(?:http_[0-9]{3}|unverified)|upstream_http_[0-9]{3}(?:_(?:expected_neon_host_validation|hyperdrive_binding_validation|hyperdrive_connection_initialization|service_runtime_initialization|api_health_or_request|database_connection|database_probe|driver_audit_catalog|auth_schema_catalog|status_outbox_catalog|recovery_audit_catalog))?)$/.test(data?.diagnostic||'')?data.diagnostic:'unavailable';
  return {kotaStatus:own.status,kotaSource:/^[a-f0-9]{40}$/.test(ownData?.sourceCommit||'')?ownData.sourceCommit:null,deliveryStatus:health.status,deliverySource:/^[a-f0-9]{40}$/.test(data?.delivery_source_commit||'')?data.delivery_source_commit:null,diagnostic:health.ok?null:diagnostic,intakeAuthVerified:data?.intake_auth_verified===true,intakeEnabled:data?.intake_enabled===true,kotaSourceConfigured:data?.kota_source_configured===true};
 }finally{
  if(cookie){const out=await access(site+'/auth/sign-out',{method:'POST',headers:{cookie,origin:site,'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(20000)});if(!out.ok)throw Error('FAIL: diagnostic session sign-out not confirmed');}
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 probeDeliveryHealth(process.env).then(result=>{console.log(JSON.stringify(result));if(result.deliveryStatus!==200)process.exitCode=1;}).catch(error=>{console.error(/^(FAIL|BLOCKED):/.test(error.message)?error.message:'BLOCKED: private staging health probe unavailable');process.exitCode=1;});
}
