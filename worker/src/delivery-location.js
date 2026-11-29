import {stagingSourceCredentials} from './staging-source-credentials.js';
const origin='https://konexa-delivery-private-staging.pages.dev',path='/v1/delivery/source-tracking';
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
export function validCourierLocation(value,now=Date.now()){
 if(!value||Array.isArray(value)||Object.keys(value).sort().join(',')!=='accuracy_m,latitude,longitude,observed_at')return false;
 const {latitude,longitude,accuracy_m,observed_at}=value,age=now-Date.parse(observed_at);
 return Number.isFinite(latitude)&&Math.abs(latitude)<=90&&Number.isFinite(longitude)&&Math.abs(longitude)<=180&&Number.isFinite(accuracy_m)&&accuracy_m>=0&&accuracy_m<=100&&typeof observed_at==='string'&&Number.isFinite(age)&&age>=0&&age<90000;
}
// No browser identity or location cache crosses this server-to-server boundary.
export async function courierLocation(env,id,status){
 if(!['collected','enroute'].includes(status)||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).test(id))return null;
 try{
  env=stagingSourceCredentials(env);
  if(env.NEON_ONLY_MODE!=='true'||env.EXPECTED_NEON_HOST!=='ep-lively-leaf-za5rtfhs.c-2.eu-west-2.aws.neon.tech'||env.DELIVERY_SERVICE_URL!==origin||env.DELIVERY_DISPATCH_ENABLED!=='true'||env.KOTA_DELIVERY_ORDER_SYNC_ENABLED!=='true'||typeof env.DELIVERY_INTAKE_SECRET!=='string'||new TextEncoder().encode(env.DELIVERY_INTAKE_SECRET).length<32||![env.DELIVERY_CF_ACCESS_CLIENT_ID,env.DELIVERY_CF_ACCESS_CLIENT_SECRET].every(x=>typeof x==='string'&&x.trim()))return null;
  const encode=x=>new TextEncoder().encode(x),body=JSON.stringify({version:1,source_order_id:id}),timestamp=String(Math.floor(Date.now()/1000));
  const digest=hex(await crypto.subtle.digest('SHA-256',encode(body)));
  const key=await crypto.subtle.importKey('raw',encode(env.DELIVERY_INTAKE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature='v1='+hex(await crypto.subtle.sign('HMAC',key,encode(['konexa-delivery-tracking-v1','POST',path,'kota',timestamp,digest].join('\n'))));
  const response=await fetch(origin+path,{method:'POST',body,redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'content-type':'application/json','x-konexa-source':'kota','x-konexa-timestamp':timestamp,'x-konexa-signature':signature,'CF-Access-Client-Id':env.DELIVERY_CF_ACCESS_CLIENT_ID,'CF-Access-Client-Secret':env.DELIVERY_CF_ACCESS_CLIENT_SECRET}});
  if(response.status!==200||!response.headers.get('content-type')?.includes('application/json')||!response.body)return null;
  const reader=response.body.getReader();let bytes=new Uint8Array();
  try{while(true){const chunk=await reader.read();if(chunk.done)break;if(bytes.length+chunk.value.length>2048){await reader.cancel();return null;}const next=new Uint8Array(bytes.length+chunk.value.length);next.set(bytes);next.set(chunk.value,bytes.length);bytes=next;}}finally{reader.releaseLock();}
  const result=JSON.parse(new TextDecoder().decode(bytes));
  return result&&Object.keys(result).join(',')==='location'&&validCourierLocation(result.location)?result.location:null;
 }catch{return null;}
}
