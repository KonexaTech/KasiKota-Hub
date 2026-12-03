import {stagingSourceCredentials} from './staging-source-credentials.js';
export const DELIVERY_INTAKE_PATH='/v1/delivery/jobs';
const path=DELIVERY_INTAKE_PATH,source='kota';
const hex=value=>[...new Uint8Array(value)].map(x=>x.toString(16).padStart(2,'0')).join('');
// Shared by actual dispatch and the mutation-free intake authentication probe.
export async function signedDeliveryIntake(env,body){
 env=stagingSourceCredentials(env);
 const timestamp=String(Math.floor(Date.now()/1000)),encode=x=>new TextEncoder().encode(x);
 const digest=hex(await crypto.subtle.digest('SHA-256',encode(body))),canonical=['konexa-delivery-v1','POST',path,source,timestamp,digest].join('\n');
 const key=await crypto.subtle.importKey('raw',encode(env.DELIVERY_INTAKE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature='v1='+hex(await crypto.subtle.sign('HMAC',key,encode(canonical)));
 return {method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'content-type':'application/json','x-konexa-source':source,'x-konexa-timestamp':timestamp,'x-konexa-signature':signature,'CF-Access-Client-Id':env.DELIVERY_CF_ACCESS_CLIENT_ID,'CF-Access-Client-Secret':env.DELIVERY_CF_ACCESS_CLIENT_SECRET},body};
}
