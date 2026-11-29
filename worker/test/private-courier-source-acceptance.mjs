// Actual staging runner invoked only after existing real-role and fresh-fixture checks.
import {randomUUID} from 'node:crypto';
import {assertCandidateHealth} from './live-acceptance-guard.mjs';
export async function verifyPrivateCourierSource({env,config,call}){
 const marker=env.GITHUB_RUN_ID+'-'+env.GITHUB_RUN_ATTEMPT;
 if(env.KOTA_TEST_VERIFY_COURIER_INTAKE!=='true'||env.KOTA_PREPARE_FRESH_TEST_SHOP!=='true'||env.GITHUB_ACTIONS!=='true'||env.GITHUB_EVENT_NAME!=='workflow_dispatch'||env.GITHUB_REF!=='refs/heads/feature/neon-only-cutover'||env.GITHUB_SHA!==config.sourceCommit||!/^\d{1,20}-[1-9]\d{0,7}$/.test(marker)||config.apiBase!=='https://kota-connect-api-dev.siboniisozulu.workers.dev')throw Error('Courier acceptance requires exact-source approved fresh private fixtures');
 const expect=(result,status,label)=>{if(result.status!==status)throw Error('Courier acceptance '+label+' returned HTTP '+result.status+'; expected '+status);return result.data;};
 assertCandidateHealth(config,expect(await call('/api/health'),200,'health'));
 if(expect(await call('/api/delivery-capabilities'),200,'capabilities').delivery_available!==true)throw Error('Courier acceptance requires enabled private delivery prerequisites');
 const shops=expect(await call('/api/owner/shops','owner'),200,'owned shops').shops;
 const shop=shops?.find(s=>s.id===config.shopId);
 if(!shop||shop.name!=='TEST Kota QA '+marker||shop.approved!==true||shop.owner_subject!==undefined&&shop.owner_subject!==config.ownerSubject)throw Error('Courier acceptance refuses an existing or foreign shop');
 const items=expect(await call('/api/owner/shops/'+config.shopId+'/menu','owner'),200,'fresh menu').items;
 if(!Array.isArray(items)||items.length!==1||items[0].id!==config.menuItemId||items[0].name!=='TEST Kota item '+marker||items[0].weight_grams!=null||items[0].price_cents!==100)throw Error('Courier acceptance requires the untouched fresh TEST menu');
 const receiver=expect(await call('/api/admin/delivery-health','admin'),200,'receiver readiness');
 if(receiver.intake_enabled!==true||receiver.kota_source_configured!==true)throw Error('Courier receiver readiness failed: intake_enabled='+String(receiver.intake_enabled)+', kota_source_configured='+String(receiver.kota_source_configured));
 const location=(lat,lon)=>({lat,lon,accuracyM:5,capturedAt:Date.now()});
 expect(await call('/api/owner/shops/'+config.shopId+'/pickup-location','owner','PATCH',location(-27.75,29.93)),200,'synthetic fixture pickup');
 const payload=()=>({requestId:randomUUID(),shopId:config.shopId,items:[{itemId:config.menuItemId,quantity:2}],customerName:'TEST synthetic courier '+marker,customerPhone:'0000000000',area:'Newcastle CBD',deliveryAddress:'TEST ONLY synthetic route; no real delivery',fulfillmentType:'delivery',paymentMethod:'cash_on_delivery',deliveryLocation:location(-27.76,29.94),feeCents:0,packageWeightGrams:1});
 // These requests must fail before persistence or routing; device GPS is not simulated as field evidence.
 expect(await call('/api/orders','customer','POST',{...payload(),deliveryLocation:location(91,29)}),400,'invalid GPS');
 expect(await call('/api/orders','customer','POST',{...payload(),deliveryLocation:{...location(-27.76,29.94),capturedAt:0}}),400,'stale GPS');
 const fallback=payload(),first=expect(await call('/api/orders','customer','POST',fallback),201,'fallback quotation').order;
 if(!first?.id||first.total_cents!==1700)throw Error('Courier acceptance trusted pricing failed');
 const replay=expect(await call('/api/orders','customer','POST',fallback),200,'checkout replay').order;
 if(replay.id!==first.id||replay.total_cents!==1700)throw Error('Courier acceptance checkout duplicated or changed price');
 expect(await call('/api/orders/'+first.id,'otherCustomer'),403,'other guest order isolation');
 const statusPath='/api/owner/orders/'+first.id+'/status';
 for(const status of ['accepted','preparing'])expect(await call(statusPath,'owner','PATCH',{status,note:'TEST ONLY synthetic courier acceptance'}),200,status);
 const ready=expect(await call(statusPath,'owner','PATCH',{status:'ready_for_collection',approveCashOnDelivery:true,note:'TEST ONLY no real payment'}),200,'source dispatch');
 const linked=ready.delivery?.delivery;
 if(ready.dispatchAccepted!==true||!linked?.job_id||!['searching','assigned','ready'].includes(linked.status)){const diagnostic=ready.delivery?.diagnostic;throw Error('Courier acceptance signed API transfer was not accepted'+(/^[a-z0-9_]{1,80}$/.test(diagnostic||'')?': '+diagnostic:''));}
 const again=expect(await call(statusPath,'owner','PATCH',{status:'ready_for_collection',approveCashOnDelivery:true}),200,'dispatch replay');
 if(again.dispatchAccepted!==true||again.delivery?.delivery?.job_id!==linked.job_id)throw Error('Courier acceptance duplicated delivery');
 const tracked=expect(await call('/api/orders/'+first.id+'/delivery','customer'),200,'customer delivery tracking').delivery;
 if(tracked?.job_id!==linked.job_id)throw Error('Courier acceptance tracking link mismatch');
 if(tracked.status==='searching'&&tracked.location!==null)throw Error('Courier acceptance exposed location before collection');
 expect(await call('/api/orders/'+first.id+'/delivery','otherCustomer'),404,'other guest tracking isolation');
 for(const status of ['out_for_delivery','completed'])expect(await call(statusPath,'owner','PATCH',{status}),409,'owner cannot forge '+status);
 expect(await call('/api/orders/'+first.id+'/delivery-verification','otherCustomer','POST',{}),404,'other guest PIN isolation');
 expect(await call('/api/orders/'+first.id+'/delivery-verification','customer','POST',{}),409,'premature customer handover');
 // Owned fresh synthetic fixture only. Preserve real merchant records and configured menu weights elsewhere.
 expect(await call('/api/owner/shops/'+config.shopId+'/menu/'+config.menuItemId+'/weight','owner','PATCH',{weightGrams:750}),200,'measured synthetic item weight');
 const weighted=expect(await call('/api/orders','customer','POST',payload()),201,'configured-weight quote').order;
 if(!weighted?.id||weighted.total_cents!==1700)throw Error('Courier acceptance configured-weight quotation failed');
 return {scope:'ACTUAL PRIVATE STAGING API; synthetic coordinates, not physical GPS',sourceCommit:config.sourceCommit,shopId:config.shopId,fallbackOrderId:first.id,weightedOrderId:weighted.id,jobId:linked.job_id,expectedFallbackWeightGrams:1000,expectedConfiguredWeightGrams:1500,feeCents:1500,payoutCents:1000,driverAssignment:'PENDING LIVE VERIFICATION',physicalAcceptance:'PENDING PHYSICAL VERIFICATION'};
}
