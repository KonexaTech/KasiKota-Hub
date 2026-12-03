import {test} from 'node:test';
import assert from 'node:assert/strict';
import {probeDeliveryHealth} from './private-delivery-health.mjs';
const env={KOTA_TEST_ADMIN_EMAIL:'admin@fixture.test',KOTA_TEST_ADMIN_PASSWORD:'private-fixture-password',KOTA_CF_ACCESS_CLIENT_ID:'fixture-access',KOTA_CF_ACCESS_CLIENT_SECRET:'fixture-private-access'};
function fixture({admin=true,status=200,data}={}){
 const calls=[];
 const fetcher=async(url,init)=>{calls.push({url,init});const path=new URL(url).pathname;
  if(path.endsWith('/sign-in/email'))return new Response('{}',{headers:{'set-cookie':'session=fixture-cookie; HttpOnly; Secure'}});
  if(path.endsWith('/get-session'))return Response.json({user:{emailVerified:true}});
  if(path.endsWith('/token'))return Response.json({token:'fixture.signed.token'});
  if(path==='/api/me')return Response.json({admin});
  if(path==='/api/health')return Response.json({sourceCommit:'a'.repeat(40)});
  if(path==='/api/admin/delivery-health')return Response.json(data||{delivery_source_commit:'b'.repeat(40),intake_enabled:true,kota_source_configured:true},{status});
  if(path.endsWith('/sign-out'))return Response.json({success:true});
  throw Error('Unexpected request');
 };return {calls,fetcher};
}
test('private health probe uses real sign-in protocol, administrator check and read-only business routes',async()=>{
 const f=fixture(),result=await probeDeliveryHealth(env,f.fetcher);assert.equal(result.deliverySource,'b'.repeat(40));assert.equal(result.deliveryStatus,200);assert.equal(result.intakeEnabled,true);
 assert(f.calls.filter(c=>new URL(c.url).pathname.startsWith('/api/')).every(c=>(c.init.method||'GET')==='GET'));
 assert(f.calls.every(c=>c.init.redirect==='manual'));assert(f.calls.at(-1).url.endsWith('/auth/sign-out'));assert(!JSON.stringify(result).includes('fixture-cookie'));
});
test('probe exposes only allowlisted failure codes and never private upstream fields',async()=>{
 const f=fixture({status:503,data:{diagnostic:'upstream_http_503_database_probe',password:'private-do-not-print'}}),r=await probeDeliveryHealth(env,f.fetcher);assert.equal(r.diagnostic,'upstream_http_503_database_probe');assert(!JSON.stringify(r).includes('private-do-not-print'));
 const g=fixture({status:503,data:{diagnostic:'private-do-not-print'}});assert.equal((await probeDeliveryHealth(env,g.fetcher)).diagnostic,'unavailable');
});
test('missing credentials and unprivileged accounts cannot perform administrator health probe',async()=>{
 await assert.rejects(probeDeliveryHealth({},()=>{throw Error('must not fetch');}),/BLOCKED/);
 const f=fixture({admin:false});await assert.rejects(probeDeliveryHealth(env,f.fetcher),/role not verified/);assert(!f.calls.some(c=>c.url.endsWith('/api/admin/delivery-health')));assert(f.calls.at(-1).url.endsWith('/auth/sign-out'));
});
