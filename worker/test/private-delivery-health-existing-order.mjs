// Runner-only: repeat an owner-authorized dispatch for one explicit existing order.
import {stagingAccessFetch} from './staging-access-fetch.mjs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const site='https://kota-connect-neon-staging.pages.dev',api='https://kota-connect-api-dev.siboniisozulu.workers.dev';
export async function retryExistingDispatch(env,fetcher=globalThis.fetch){
 const id=env.KOTA_RETRY_EXISTING_ORDER_ID,reference=env.KOTA_RETRY_EXISTING_ORDER_NUMBER;
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id||'')||!/^KC-[A-F0-9-]{8,40}$/.test(reference||'')||!env.KOTA_TEST_OWNER_EMAIL||!env.KOTA_TEST_OWNER_PASSWORD)throw Error('BLOCKED: explicit existing order and private owner credentials required');
 const access=stagingAccessFetch(env,fetcher);let cookie='';
 try{
  const login=await access(site+'/auth/sign-in/email',{method:'POST',headers:{origin:site,'content-type':'application/json'},body:JSON.stringify({email:env.KOTA_TEST_OWNER_EMAIL,password:env.KOTA_TEST_OWNER_PASSWORD}),signal:AbortSignal.timeout(20000)});
  cookie=login.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');if(!login.ok||!cookie)throw Error('BLOCKED: existing owner sign-in failed');
  const session=await access(site+'/auth/get-session',{headers:{cookie},signal:AbortSignal.timeout(20000)});
  if(!session.ok||(await session.json())?.user?.emailVerified!==true)throw Error('BLOCKED: verified owner session required');
  const signed=await access(site+'/auth/token',{headers:{cookie},signal:AbortSignal.timeout(20000)}),value=await signed.json();
  const token=value?.token||value?.data?.token;if(!signed.ok||typeof token!=='string'||token.split('.').length!==3)throw Error('BLOCKED: signed owner token unavailable');
  const headers={authorization:'Bearer '+token};
  const list=await access(api+'/api/owner/orders',{headers,signal:AbortSignal.timeout(20000)});
  const order=list.ok?(await list.json())?.orders?.find(x=>x.id===id):null;
  if(!order||order.order_number!==reference||order.fulfillment_type!=='delivery'||order.status!=='ready_for_collection')throw Error('BLOCKED: exact existing ready order unavailable to this owner');
  const response=await access(api+'/api/owner/orders/'+id+'/delivery',{method:'POST',headers:{...headers,'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(20000)});
  const data=await response.json().catch(()=>null),delivery=data?.delivery;
  const safe=/^(?:private_source_configuration|(?:bridge_read|eligibility|signing|upstream_request|acknowledgement|bridge_persistence)(?:_(?:28p01|42501|3d000|econnrefused|etimedout|enotfound))?|upstream_http_[0-9]{3}(?:_(?:unauthorized|integration_not_configured|temporarily_unavailable|order_not_eligible|invalid_order_snapshot|invalid_source_config|forbidden))?)$/;
  const job=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(delivery?.job_id||'')?delivery.job_id:null;
  return {orderId:id,reference,httpStatus:response.status,diagnostic:safe.test(data?.diagnostic||'')?data.diagnostic:null,jobId:job,status:['searching','assigned','ready','collected','enroute','delivered','failed','cancelled'].includes(delivery?.status)?delivery.status:null};
 }finally{if(cookie){const out=await access(site+'/auth/sign-out',{method:'POST',headers:{cookie,origin:site,'content-type':'application/json'},body:'{}',signal:AbortSignal.timeout(20000)});if(!out.ok)throw Error('FAIL: diagnostic owner session sign-out not confirmed');}}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){retryExistingDispatch(process.env).then(result=>{console.log(JSON.stringify(result));if(![200,201].includes(result.httpStatus)||!result.jobId)process.exitCode=1;}).catch(error=>{console.error(/^(FAIL|BLOCKED):/.test(error.message)?error.message:'BLOCKED: existing-order retry unavailable');process.exitCode=1;});}
