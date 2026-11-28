import test from 'node:test';import assert from 'node:assert/strict';
import {stagingSourceCredentials} from '../src/staging-source-credentials.js';
const hmac='h'.repeat(64),lookupToken='l'.repeat(64);
const base={NEON_ONLY_MODE:'true',EXPECTED_NEON_HOST:'ep-lively-leaf-za5rtfhs.c-2.eu-west-2.aws.neon.tech',DELIVERY_INTAKE_SECRET:'existing-intake',DELIVERY_CALLBACK_SECRET:'existing-callback',DELIVERY_LOOKUP_TOKEN:'existing-lookup',unrelated:'preserved'};
test('absent additive binding preserves existing configuration and does not mutate it',()=>{assert.equal(stagingSourceCredentials(base),base);});
test('approved isolated binding pins paired protocol keys without replacing original opaque values',()=>{
 const configured={...base,KOTA_STAGING_SOURCE_CREDENTIALS:JSON.stringify({hmac,lookupToken})};const effective=stagingSourceCredentials(configured);
 assert.equal(effective.DELIVERY_INTAKE_SECRET,hmac);assert.equal(effective.DELIVERY_CALLBACK_SECRET,hmac);assert.equal(effective.DELIVERY_LOOKUP_TOKEN,lookupToken);assert.equal(effective.unrelated,'preserved');assert.equal(configured.DELIVERY_INTAKE_SECRET,'existing-intake');
});
test('foreign targets, weak/shared keys, malformed blobs and extra fields fail closed',()=>{
 for(const patch of [{NEON_ONLY_MODE:'false'},{EXPECTED_NEON_HOST:'production.neon.tech'},{KOTA_STAGING_SOURCE_CREDENTIALS:'{'},{KOTA_STAGING_SOURCE_CREDENTIALS:JSON.stringify({hmac:'short',lookupToken})},{KOTA_STAGING_SOURCE_CREDENTIALS:JSON.stringify({hmac,lookupToken:hmac})},{KOTA_STAGING_SOURCE_CREDENTIALS:JSON.stringify({hmac,lookupToken,disableAuthentication:true})}])assert.throws(()=>stagingSourceCredentials({...base,KOTA_STAGING_SOURCE_CREDENTIALS:JSON.stringify({hmac,lookupToken}),...patch}));
});
import {deliveryFixture,orderId} from './delivery-fixture.mjs';
import {deliveryOrderLookup} from '../src/delivery-source-orders.js';
test('actual source lookup requires the new paired token when configured, not the retained legacy token',async()=>{
 const f=await deliveryFixture();
 try{
  const configured={...base,NEON_AUTH_URL:'https://auth.example',DELIVERY_SOURCE_LOOKUP_ENABLED:'true',KOTA_STAGING_SOURCE_CREDENTIALS:JSON.stringify({hmac,lookupToken})};
  const request=token=>new Request('https://kota-connect-api-dev.siboniisozulu.workers.dev/internal/delivery/orders/'+orderId,{headers:{authorization:'Bearer '+token}});
  const denied=await deliveryOrderLookup(request(base.DELIVERY_LOOKUP_TOKEN),configured,f.withDb);assert.equal(denied.status,401);
  const accepted=await deliveryOrderLookup(request(lookupToken),configured,f.withDb);assert.equal(accepted.status,200);assert.equal((await accepted.json()).delivery.source_app,'kota');
 }finally{await f.close();}
});
