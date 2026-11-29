import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyPrivateCourierSource} from './private-courier-source-acceptance.mjs';
const config={apiBase:'https://kota-connect-api-dev.siboniisozulu.workers.dev',sourceCommit:'a'.repeat(40),shopId:'shop',menuItemId:'menu',ownerSubject:'owner'};
const env={KOTA_TEST_VERIFY_COURIER_INTAKE:'true',KOTA_PREPARE_FRESH_TEST_SHOP:'true',GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/heads/feature/neon-only-cutover',GITHUB_SHA:config.sourceCommit,GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1'};
test('unapproved, foreign, obsolete and reused fixture contexts never initiate network requests',async()=>{
 for(const change of [{KOTA_TEST_VERIFY_COURIER_INTAKE:'false'},{KOTA_PREPARE_FRESH_TEST_SHOP:'false'},{GITHUB_REF:'refs/heads/main'},{GITHUB_SHA:'b'.repeat(40)},{GITHUB_RUN_ID:'bad'}]){
  let calls=0;await assert.rejects(verifyPrivateCourierSource({env:{...env,...change},config,call:()=>{calls++;}}));assert.equal(calls,0);
 }
});
test('a real or foreign shop cannot receive synthetic location or menu writes',async()=>{
 for(const shop of [{id:'shop',name:'Real shop',approved:true},{id:'shop',name:'TEST Kota QA 123-1',approved:true,owner_subject:'other'}]){
  let mutations=0;
  const call=async(path,principal,method='GET')=>{
   if(method!=='GET')mutations++;
   if(path==='/api/health')return {status:200,data:{ok:true,backend:'neon',sourceCommit:config.sourceCommit}};
   if(path==='/api/delivery-capabilities')return {status:200,data:{delivery_available:true}};
   return {status:200,data:{shops:[shop]}};
  };
  await assert.rejects(verifyPrivateCourierSource({env,config,call}),/foreign shop/);assert.equal(mutations,0);
 }
});
test('a previously weighted fresh-menu record is preserved and never overwritten',async()=>{
 let mutations=0;
 const call=async(path,principal,method='GET')=>{
  if(method!=='GET')mutations++;
  if(path==='/api/health')return {status:200,data:{ok:true,backend:'neon',sourceCommit:config.sourceCommit}};
  if(path==='/api/delivery-capabilities')return {status:200,data:{delivery_available:true}};
  if(path==='/api/owner/shops')return {status:200,data:{shops:[{id:'shop',name:'TEST Kota QA 123-1',approved:true}]}};
  return {status:200,data:{items:[{id:'menu',name:'TEST Kota item 123-1',weight_grams:400,price_cents:100}]}};
 };
 await assert.rejects(verifyPrivateCourierSource({env,config,call}),/untouched fresh TEST menu/);assert.equal(mutations,0);
});
test('transport failures report only the stage and HTTP status, never response details',async()=>{
 await assert.rejects(verifyPrivateCourierSource({env,config,call:async()=>({status:503,data:{error:'private-database-password'}})}),error=>!error.message.includes('private-database-password')&&error.message.includes('health returned HTTP 503'));
});
test('complete transport fixture keeps quotation, replay, transfer and authorization observations distinct from physical acceptance',async()=>{
 const creates=[],writes=[];
 const call=async(path,principal,method='GET',body)=>{
  const ok=data=>({status:200,data});
  if(method!=='GET')writes.push({path,principal,body});
  if(path==='/api/health')return ok({ok:true,backend:'neon',sourceCommit:config.sourceCommit});
  if(path==='/api/admin/delivery-health')return ok({intake_enabled:true,kota_source_configured:true});
  if(path==='/api/delivery-capabilities')return ok({delivery_available:true});
  if(path==='/api/owner/shops')return ok({shops:[{id:'shop',name:'TEST Kota QA 123-1',approved:true,owner_subject:'owner'}]});
  if(path==='/api/owner/shops/shop/menu')return ok({items:[{id:'menu',name:'TEST Kota item 123-1',weight_grams:null,price_cents:100}]});
  if(path==='/api/owner/shops/shop/pickup-location'||path.endsWith('/weight'))return ok({});
  if(path==='/api/orders'){
   if(body.deliveryLocation.lat===91||body.deliveryLocation.capturedAt===0)return {status:400,data:{}};
   const found=creates.find(p=>p.requestId===body.requestId);if(found)return ok({order:{id:'first',total_cents:1700}});
   creates.push(body);return {status:201,data:{order:{id:creates.length===1?'first':'second',total_cents:1700}}};
  }
  if(path==='/api/orders/first'&&principal==='otherCustomer')return {status:403,data:{}};
  if(path==='/api/owner/orders/first/status')return ['completed','out_for_delivery'].includes(body.status)?{status:409,data:{}}:ok({ok:true,dispatchAccepted:true,delivery:{delivery:{job_id:'job',status:'searching'}}});
  if(path==='/api/orders/first/delivery')return principal==='otherCustomer'?{status:404,data:{}}:ok({delivery:{job_id:'job',status:'searching',location:null}});
  if(path==='/api/orders/first/delivery-verification')return {status:principal==='otherCustomer'?404:409,data:{}};
  assert.fail('Unexpected route');
 };
 const result=await verifyPrivateCourierSource({env,config,call});
 assert.equal(creates.length,2);assert.equal(result.expectedFallbackWeightGrams,1000);assert.equal(result.expectedConfiguredWeightGrams,1500);
 assert.equal(result.physicalAcceptance,'PENDING PHYSICAL VERIFICATION');assert.equal(result.driverAssignment,'PENDING LIVE VERIFICATION');
 assert.equal(writes.filter(w=>w.path.includes('/shops/')&&w.principal!=='owner').length,0);
 assert(writes.filter(w=>w.path.includes('/shops/')).every(w=>w.path.includes('/shops/shop/')));
});
