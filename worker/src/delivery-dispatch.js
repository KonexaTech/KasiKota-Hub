import {stagingSourceCredentials} from "./staging-source-credentials.js";
import {eligibleDeliverySnapshot} from './delivery-source-orders.js';
import { deliveryDatabaseConnectionString } from './deliveryDb.mjs';
import {courierLocation} from './delivery-location.js';
const prefix='kc',source='kota',path='/v1/delivery/jobs';
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
const states=['searching','assigned','ready','collected','enroute','delivered','cancelled','failed'];
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hex=value=>[...new Uint8Array(value)].map(x=>x.toString(16).padStart(2,'0')).join('');
function config(env){
 try{env=stagingSourceCredentials(env);}catch{return null;}
 if(env.DELIVERY_DISPATCH_ENABLED!=='true'||env.DELIVERY_SOURCE_LOOKUP_ENABLED!=='true'||typeof env.DELIVERY_LOOKUP_TOKEN!=='string'||new TextEncoder().encode(env.DELIVERY_LOOKUP_TOKEN).length<32||typeof env.DELIVERY_INTAKE_SECRET!=='string'||new TextEncoder().encode(env.DELIVERY_INTAKE_SECRET).length<32||typeof env.DELIVERY_CF_ACCESS_CLIENT_ID!=='string'||!env.DELIVERY_CF_ACCESS_CLIENT_ID||typeof env.DELIVERY_CF_ACCESS_CLIENT_SECRET!=='string'||!env.DELIVERY_CF_ACCESS_CLIENT_SECRET)return null;
 try{const url=new URL(env.DELIVERY_SERVICE_URL);if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/')return null;return url.origin;}catch{return null;}
}
// Shared by actual dispatch and the mutation-free intake authentication probe.
export async function signedDeliveryIntake(env,body){
 env=stagingSourceCredentials(env);
 const timestamp=String(Math.floor(Date.now()/1000)),encode=x=>new TextEncoder().encode(x);
 const digest=hex(await crypto.subtle.digest('SHA-256',encode(body))),canonical=['konexa-delivery-v1','POST',path,source,timestamp,digest].join('\n');
 const key=await crypto.subtle.importKey('raw',encode(env.DELIVERY_INTAKE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature='v1='+hex(await crypto.subtle.sign('HMAC',key,encode(canonical)));
 return {method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'content-type':'application/json','x-konexa-source':source,'x-konexa-timestamp':timestamp,'x-konexa-signature':signature,'CF-Access-Client-Id':env.DELIVERY_CF_ACCESS_CLIENT_ID,'CF-Access-Client-Secret':env.DELIVERY_CF_ACCESS_CLIENT_SECRET},body};
}
export function deliveryCapabilities(env){let databaseReady=false;try{deliveryDatabaseConnectionString(env);databaseReady=true;}catch{}return {dispatch_enabled:Boolean(config(env)&&databaseReady)};}
async function participant(db,id,subject,ownerOnly){
 const row=(await db.query('SELECT o.id,o.customer_subject,s.owner_subject,EXISTS(SELECT 1 FROM '+prefix+'_admins WHERE subject=$2) AS admin FROM '+prefix+'_orders o LEFT JOIN '+prefix+'_shops s ON s.id=o.shop_id WHERE o.id=$1',[id,subject])).rows[0];
 return row&&(ownerOnly?row.owner_subject===subject:(row.customer_subject===subject||row.owner_subject===subject||row.admin===true));
}
async function tracking(db,id){const row=(await db.query('SELECT COALESCE(s.job_id,d.job_id) AS job_id,COALESCE(s.status,d.intake_status) AS status,s.occurred_at FROM '+prefix+'_orders o LEFT JOIN '+prefix+'_delivery_dispatches d ON d.order_id=o.id LEFT JOIN '+prefix+'_delivery_state s ON s.order_id=o.id WHERE o.id=$1',[id])).rows[0];return {job_id:row?.job_id||null,status:row?.status||'not_requested',occurred_at:row?.occurred_at||null,queued:row?.status==='searching',message:row?.status==='searching'?'Queued: no courier assignment confirmed.':null};}
export async function deliveryTracking(env,withDb,id,subject){try{const delivery=await withDb(env,async db=>await participant(db,id,subject,false)?tracking(db,id):null);if(!delivery)return json({error:'Order not found'},404);return json({delivery:{...delivery,location:await courierLocation(env,id,delivery.status)}});}catch{return json({error:'Delivery tracking unavailable'},503);}}
async function upstreamDiagnostic(response){
 let diagnostic='upstream_http_'+response.status;
 const allowed=new Set(['unauthorized','integration_not_configured','temporarily_unavailable','order_not_eligible','invalid_order_snapshot','invalid_source_config','forbidden']);
 if(!response.headers.get('content-type')?.includes('application/json')||!response.body)return diagnostic;
 const reader=response.body.getReader();let bytes=new Uint8Array();
 try{while(true){const part=await reader.read();if(part.done)break;if(bytes.length+part.value.length>1024){await reader.cancel();return diagnostic;}const next=new Uint8Array(bytes.length+part.value.length);next.set(bytes);next.set(part.value,bytes.length);bytes=next;}
  const code=JSON.parse(new TextDecoder().decode(bytes))?.error;if(allowed.has(code))diagnostic+='_'+code;
 }catch{}finally{reader.releaseLock();}
 return diagnostic;
}
export async function dispatchDelivery(env,withDb,id,subject){
 try{env=stagingSourceCredentials(env);}catch{return json({error:'Delivery dispatch unavailable',diagnostic:'private_source_configuration'},503);}
 let stage='bridge_read';
 const origin=config(env);if(!origin)return json({error:'Delivery dispatch unavailable'},503);
 try{
 const existing=await withDb(env,async db=>{if(!await participant(db,id,subject,true))return {denied:true};const row=(await db.query('SELECT job_id FROM '+prefix+'_delivery_dispatches WHERE order_id=$1',[id])).rows[0];return row?{delivery:await tracking(db,id)}:null;});
 if(existing?.denied)return json({error:'Order not found'},404);if(existing?.delivery)return json(existing);
 stage='eligibility';
 const eligible=await eligibleDeliverySnapshot(env,withDb,id);if(!eligible.ok)return eligible;
 stage='signing';
 const init=await signedDeliveryIntake(env,JSON.stringify({version:1,source_order_id:id}));
 stage='upstream_request';
 const response=await fetch(origin+path,init);
 if(![200,201].includes(response.status))return json({error:response.status===409?'Delivery source conflict; review required':'Delivery service unavailable; retry safely',diagnostic:await upstreamDiagnostic(response)},response.status===409?409:503);
 stage='acknowledgement';
 const result=await response.json();if(typeof result?.job_id!=='string'||!uuid.test(result.job_id)||!states.includes(result.status))return json({error:'Invalid delivery acknowledgement; retry safely'},502);
 stage='bridge_persistence';
 return await withDb(env,async db=>{await db.query('BEGIN');try{
  // Serialize delivery writes without granting UPDATE on source orders or locking customer rows.
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',[id]);
  if(!await participant(db,id,subject,true)){await db.query('ROLLBACK');return json({error:'Order not found'},404);}
  const pinned=(await db.query('SELECT job_id FROM '+prefix+'_delivery_dispatches WHERE order_id=$1',[id])).rows[0],state=(await db.query('SELECT job_id FROM '+prefix+'_delivery_state WHERE order_id=$1',[id])).rows[0];
  if((pinned&&pinned.job_id!==result.job_id)||(state&&state.job_id!==result.job_id)){await db.query('ROLLBACK');return json({error:'Delivery job conflict; review required'},409);}
  await db.query('INSERT INTO '+prefix+'_delivery_dispatches(order_id,job_id,intake_status) VALUES($1,$2,$3) ON CONFLICT(order_id) DO NOTHING',[id,result.job_id,result.status]);
  if(!pinned&&!state){
   const parties=(await db.query('SELECT o.customer_subject,s.owner_subject FROM kc_orders o JOIN kc_shops s ON s.id=o.shop_id WHERE o.id=$1',[id])).rows[0];
   const message=result.status==='searching'?'Delivery queued: no courier assignment confirmed.':'Delivery status: '+result.status;
   for(const recipient of new Set([parties?.customer_subject,parties?.owner_subject].filter(Boolean)))await db.query("INSERT INTO kc_notifications(recipient_subject,order_id,kind,title,body) VALUES($1,$2,'order_status','Delivery update',$3)",[recipient,id,message]);
  }
  const delivery=await tracking(db,id);await db.query('COMMIT');return json({delivery},pinned?200:201);
 }catch(error){await db.query('ROLLBACK');throw error;}});
 }catch(error){const code=['28P01','42501','3D000','ECONNREFUSED','ETIMEDOUT','ENOTFOUND'].includes(error?.code)?'_'+error.code.toLowerCase():'';return json({error:'Delivery dispatch unavailable; retry safely',diagnostic:stage+code},503);}
}

// Bounded staging-only recovery; every attempt rechecks eligibility and owner binding.
export async function recoverPendingDispatches(env,withDeliveryDb,withAppDb){
 if(env.KOTA_STAGING_ROUTING_APPROVED!=='true'||env.KOTA_STAGING_DISPATCH_RECOVERY_ENABLED!=='true'||!config(env))return {attempted:0,accepted:0};
 const pending=await pendingTestDispatches(env,withDeliveryDb,withAppDb);
 let accepted=0;for(const row of pending){const response=await dispatchDelivery(env,withDeliveryDb,row.id,row.owner_subject);if(response.ok)accepted++;}return {attempted:pending.length,accepted};
}

// Keep test-order authorization on the application reader; bridge grants stay unchanged.
export async function pendingTestDispatches(env,withDeliveryDb,withAppDb){
 if(typeof withDeliveryDb!=="function"||typeof withAppDb!=="function")throw Error("Explicit bridge and application recovery readers are required");
 const pending=await withDeliveryDb(env,async db=>(await db.query("SELECT o.id,s.owner_subject FROM kc_orders o JOIN kc_shops s ON s.id=o.shop_id JOIN kc_delivery_quotes q ON q.order_id=o.id LEFT JOIN kc_delivery_dispatches d ON d.order_id=o.id WHERE o.fulfillment_type='delivery' AND o.status='ready_for_collection' AND s.approved AND q.dispatch_ready AND q.cash_on_delivery_approved AND d.order_id IS NULL ORDER BY q.approved_at,o.id LIMIT 3")).rows);
 if(!pending.length)return [];
 const allowed=new Set((await withAppDb(env,async db=>(await db.query("SELECT id FROM kc_orders WHERE id=ANY($1::uuid[]) AND test_order=true",[pending.map(row=>row.id)])).rows)).map(row=>row.id));
 return pending.filter(row=>allowed.has(row.id));
}
