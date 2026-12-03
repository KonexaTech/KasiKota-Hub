import {test} from 'node:test';
import assert from 'node:assert/strict';
import {retryExistingDispatch} from './private-delivery-health-existing-order.mjs';
const id='ab44d705-2172-4a8a-9d1a-c943aa356f36',reference='KC-551A1443-867';
const env={KOTA_RETRY_EXISTING_ORDER_ID:id,KOTA_RETRY_EXISTING_ORDER_NUMBER:reference,KOTA_TEST_OWNER_EMAIL:'fixture@test.invalid',KOTA_TEST_OWNER_PASSWORD:'private-fixture',KOTA_CF_ACCESS_CLIENT_ID:'fixture',KOTA_CF_ACCESS_CLIENT_SECRET:'private-access'};
function fixture({orders=[{id,order_number:reference,fulfillment_type:'delivery',status:'ready_for_collection'}],status=201,data={delivery:{job_id:'9890648c-4518-4995-971c-8060674224dd',status:'searching'}}}={}){
 const calls=[];return {calls,fetcher:async(url,init)=>{calls.push({url,init});const p=new URL(url).pathname;
  if(p.endsWith('/sign-in/email'))return new Response('{}',{headers:{'set-cookie':'fixture=private; HttpOnly; Secure'}});
  if(p.endsWith('/get-session'))return Response.json({user:{emailVerified:true}});
  if(p.endsWith('/token'))return Response.json({token:'fixture.signed.token'});
  if(p==='/api/owner/orders')return Response.json({orders});
  if(p==='/api/owner/orders/'+id+'/delivery')return Response.json(data,{status});
  if(p.endsWith('/sign-out'))return Response.json({success:true});throw Error('Unexpected request');
 }};
}
test('verified owner retries only the named existing order and never creates an order',async()=>{
 const f=fixture(),result=await retryExistingDispatch(env,f.fetcher);assert.equal(result.httpStatus,201);assert.equal(result.status,'searching');
 const writes=f.calls.filter(c=>c.url.includes('/api/')&&c.init.method==='POST');assert.equal(writes.length,1);assert(writes[0].url.endsWith('/'+id+'/delivery'));assert(f.calls.at(-1).url.endsWith('/sign-out'));assert(f.calls.every(c=>c.init.redirect==='manual'));
});
test('other owners, wrong references, collection orders and unready orders cannot be retried',async()=>{
 for(const orders of [[],[{id,order_number:'KC-OTHER-0000',fulfillment_type:'delivery',status:'ready_for_collection'}],[{id,order_number:reference,fulfillment_type:'collection',status:'ready_for_collection'}],[{id,order_number:reference,fulfillment_type:'delivery',status:'pending'}]]){
  const f=fixture({orders});await assert.rejects(retryExistingDispatch(env,f.fetcher),/exact existing ready order/);assert(!f.calls.some(c=>c.url.endsWith('/'+id+'/delivery')));
 }
});
test('upstream failures preserve only the safe support code, not private response data',async()=>{
 const f=fixture({status:503,data:{diagnostic:'upstream_http_401_unauthorized',error:'private-password'}}),r=await retryExistingDispatch(env,f.fetcher);assert.equal(r.diagnostic,'upstream_http_401_unauthorized');assert(!JSON.stringify(r).includes('private-password'));
 const bad=fixture({status:503,data:{diagnostic:'private-password'}});assert.equal((await retryExistingDispatch(env,bad.fetcher)).diagnostic,null);
});
test('explicit existing-order authorization is required before any sign-in',async()=>{await assert.rejects(retryExistingDispatch({...env,KOTA_RETRY_EXISTING_ORDER_ID:''},()=>{throw Error('must not fetch');}),/BLOCKED/);});
