import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {deliveryHealth} from '../src/delivery-health.js';
const api='https://kota-connect-api-dev.siboniisozulu.workers.dev',service='https://konexa-delivery-private-staging.pages.dev';
const env={NEON_ONLY_MODE:'true',DELIVERY_SERVICE_URL:service,DELIVERY_CF_ACCESS_CLIENT_ID:'fixture-access',DELIVERY_CF_ACCESS_CLIENT_SECRET:'private-access',DELIVERY_INTAKE_SECRET:'s'.repeat(64)};
const ready={ok:true,service:'konexa-delivery',sourceCommit:'a'.repeat(40),payments_enabled:false,driver_schema_ready:true,auth_schema_ready:true,status_schema_ready:true,intake_enabled:true,kota_source_configured:true};
const request=new Request(api+'/api/admin/delivery-health');
test('health verifies the actual protected intake using signed invalid schema with no order identifier',async()=>{
 const calls=[];const result=await deliveryHealth(request,env,async(url,init)=>{
  calls.push({url,init});assert.equal(init.redirect,'manual');
  if(url===service+'/v1/health')return Response.json(ready);
  assert.equal(url,service+'/v1/delivery/jobs');assert.equal(init.method,'POST');assert.equal(init.body,'{}');
  const h=new Headers(init.headers);assert.equal(h.get('cf-access-client-secret'),'private-access');assert.equal(h.get('authorization'),null);assert.equal(h.get('cookie'),null);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('{}'));
  const hex=Buffer.from(digest).toString('hex'),canonical=['konexa-delivery-v1','POST','/v1/delivery/jobs','kota',h.get('x-konexa-timestamp'),hex].join('\n');
  assert.equal(h.get('x-konexa-signature'),'v1='+createHmac('sha256',env.DELIVERY_INTAKE_SECRET).update(canonical).digest('hex'));
  return Response.json({error:'invalid_request'},{status:400});
 });
 assert.equal(result.status,200);const data=await result.json();assert.equal(data.intake_auth_verified,true);assert.equal(calls.length,2);assert(!JSON.stringify(data).includes('private-access'));
});
test('healthy root cannot conceal a more-specific intake denial, redirect, or signature mismatch',async()=>{
 for(const status of [302,401,403,503]){
  const result=await deliveryHealth(request,env,async(url)=>url.endsWith('/health')?Response.json(ready):new Response(null,{status}));
  assert.equal(result.status,503);assert.equal((await result.json()).diagnostic,'intake_auth_http_'+status);
 }
});
test('unexpected acceptance or private response content never counts as authenticated readiness',async()=>{
 for(const [status,body,type] of [[200,'{"job_id":"must-not-accept"}','application/json'],[400,'private-upstream-password','text/plain'],[400,'{"error":"private-upstream-password"}','application/json']]){
  const result=await deliveryHealth(request,env,async(url)=>url.endsWith('/health')?Response.json(ready):new Response(body,{status,headers:{'content-type':type}}));
  assert.equal(result.status,503);assert(!JSON.stringify(await result.json()).includes('private-upstream-password'));
 }
});
test('disabled or unconfigured intake is not probed or falsely certified',async()=>{
 for(const changed of [{intake_enabled:false},{kota_source_configured:false}]){
  let calls=0;const result=await deliveryHealth(request,env,async()=>{calls++;return Response.json({...ready,...changed});});
  assert.equal(result.status,200);assert.equal((await result.json()).intake_auth_verified,undefined);assert.equal(calls,1);
 }
});
