import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {courierLocation,validCourierLocation} from '../src/delivery-location.js';
import {deliveryTracking} from '../src/delivery-dispatch.js';
import {deliveryFixture,orderId,jobId} from './delivery-fixture.mjs';
const env={NEON_ONLY_MODE:'true',EXPECTED_NEON_HOST:'ep-lively-leaf-za5rtfhs.c-2.eu-west-2.aws.neon.tech',DELIVERY_SERVICE_URL:'https://konexa-delivery-private-staging.pages.dev',DELIVERY_DISPATCH_ENABLED:'true',KOTA_DELIVERY_ORDER_SYNC_ENABLED:'true',DELIVERY_INTAKE_SECRET:'test-only-signing-'.repeat(4),DELIVERY_CF_ACCESS_CLIENT_ID:'test-client',DELIVERY_CF_ACCESS_CLIENT_SECRET:'test-private'};
const point=()=>({latitude:-27.75,longitude:29.93,accuracy_m:5,observed_at:new Date(Date.now()-1000).toISOString()});
test('only an active authorized delivery can request signed live location; browser tokens never leave Kota',async t=>{
 const f=await deliveryFixture();let calls=0;
 t.mock.method(globalThis,'fetch',async(url,init)=>{calls++;assert.equal(url,env.DELIVERY_SERVICE_URL+'/v1/delivery/source-tracking');assert.equal(init.redirect,'manual');assert.equal(init.headers.authorization,undefined);
  assert.deepEqual(JSON.parse(init.body),{version:1,source_order_id:orderId});
  const canonical=['konexa-delivery-tracking-v1','POST','/v1/delivery/source-tracking','kota',init.headers['x-konexa-timestamp'],createHash('sha256').update(init.body).digest('hex')].join('\n');
  assert.equal(init.headers['x-konexa-signature'],'v1='+createHmac('sha256',env.DELIVERY_INTAKE_SECRET).update(canonical).digest('hex'));
  return Response.json({location:point()});
 });
 try{
  await f.db.query("INSERT INTO kc_delivery_state(order_id,job_id,sequence,status,occurred_at) VALUES($1,$2,1,'enroute',now())",[orderId,jobId]);
  const r=await deliveryTracking(env,f.withDb,orderId,'guest:opaque-customer');assert.equal(r.status,200);assert.equal((await r.json()).delivery.location.latitude,-27.75);assert.equal(r.headers.get('cache-control'),'no-store');
  assert.equal((await deliveryTracking(env,f.withDb,orderId,'foreign-customer')).status,404);assert.equal(calls,1);
  await f.db.query("UPDATE kc_delivery_state SET status='delivered' WHERE order_id=$1",[orderId]);
  assert.equal((await (await deliveryTracking(env,f.withDb,orderId,'guest:opaque-customer')).json()).delivery.location,null);assert.equal(calls,1);
 }finally{await f.close();}
});
test('foreign targets, disabled configuration and non-active states do not send location requests',async t=>{
 t.mock.method(globalThis,'fetch',()=>assert.fail('Unexpected network request'));
 for(const patch of [{NEON_ONLY_MODE:'false'},{EXPECTED_NEON_HOST:'production.example'},{DELIVERY_SERVICE_URL:'https://foreign.example'},{KOTA_DELIVERY_ORDER_SYNC_ENABLED:'false'},{DELIVERY_INTAKE_SECRET:''},{DELIVERY_CF_ACCESS_CLIENT_SECRET:''}])assert.equal(await courierLocation({...env,...patch},orderId,'enroute'),null);
 for(const status of ['searching','assigned','ready','delivered','cancelled','failed'])assert.equal(await courierLocation(env,orderId,status),null);
});
test('tracking rejects stale, future, imprecise, malformed and overdisclosing location payloads',async t=>{
 let value=point(),status=200;
 t.mock.method(globalThis,'fetch',async()=>Response.json(value,{status}));
 for(const location of [{...point(),observed_at:new Date(Date.now()-90001).toISOString()},{...point(),observed_at:new Date(Date.now()+60000).toISOString()},{...point(),accuracy_m:101},{...point(),latitude:91},{...point(),longitude:'29'},{...point(),driver_email:'private@example.invalid'},null]){value={location};assert.equal(await courierLocation(env,orderId,'enroute'),null);}
 value={location:point(),secret:'must-not-return'};assert.equal(await courierLocation(env,orderId,'enroute'),null);
 value={location:point()};status=302;assert.equal(await courierLocation(env,orderId,'enroute'),null);
 status=200;assert.equal((await courierLocation(env,orderId,'enroute')).accuracy_m,5);
 assert.equal(validCourierLocation({...point(),accuracy_m:-1}),false);
});
test('location service failure/oversized bodies cannot break ordinary status tracking or expose upstream details',async t=>{
 const f=await deliveryFixture();let mode='throw';
 t.mock.method(globalThis,'fetch',async()=>{if(mode==='throw')throw Error('private endpoint detail');return new Response('x'.repeat(2049),{headers:{'content-type':'application/json'}});});
 try{await f.db.query("INSERT INTO kc_delivery_state(order_id,job_id,sequence,status,occurred_at) VALUES($1,$2,1,'collected',now())",[orderId,jobId]);
  for(mode of ['throw','oversized']){const r=await deliveryTracking(env,f.withDb,orderId,'guest:opaque-customer');assert.equal(r.status,200);const b=await r.json();assert.equal(b.delivery.status,'collected');assert.equal(b.delivery.location,null);assert(!JSON.stringify(b).includes('private endpoint'));}
 }finally{await f.close();}
});
