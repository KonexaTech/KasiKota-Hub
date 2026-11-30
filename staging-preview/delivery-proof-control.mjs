// Ephemeral proof display: never persist codes, and discard late responses after account/order changes.
export function mountDeliveryProof({after,label,purpose,request,currentOrder,automatic=false}){
 const button=document.createElement('button'),output=document.createElement('p');
 button.type='button';button.textContent=label;button.hidden=true;
 output.setAttribute('role','status');output.setAttribute('aria-live','polite');
 after.after(button,output);
 let id='',epoch=0,timer=null,retryTimer=null,pending=false,allowed=false,hasCode=false;
 const clear=()=>{epoch++;clearTimeout(timer);clearTimeout(retryTimer);timer=null;retryTimer=null;output.textContent='';pending=false;hasCode=false;button.disabled=false;};
 const update=(next,enabled)=>{const start=next!==id||!allowed;if(next!==id||!enabled)clear();id=next;allowed=enabled===true;button.hidden=!allowed;if(automatic&&start&&allowed&&!document.hidden){const revision=epoch;queueMicrotask(()=>{if(revision===epoch)void generate();});}};
 async function generate(){
  if(pending||hasCode||!allowed||!id||document.hidden)return;
  clear();pending=true;button.disabled=true;
  const revision=epoch,order=id;
  try{
   const data=await request(order);
   if(revision!==epoch||currentOrder()!==order||document.hidden||!allowed)return;
   if(!data||!/^\d{6}$/.test(data.pin)||data.purpose!==purpose||data.expires_in!==900)throw Error('Invalid verification response');
   output.textContent=(purpose==='collection'?'Pickup code: ':'Handover code: ')+data.pin+'. Share only with the assigned driver at '+(purpose==='collection'?'shop pickup':'your delivery')+'. Expires in 15 minutes.';
   hasCode=true;timer=setTimeout(clear,900000);
  }catch(e){if(revision===epoch&&currentOrder()===order&&!document.hidden){output.textContent=e.message||'Verification unavailable. Ask the delivery administrator to review.';if(automatic&&e.retryable===true)retryTimer=setTimeout(()=>{retryTimer=null;void generate();},10000);}}
  finally{if(revision===epoch){pending=false;button.disabled=hasCode;}}
 }
 button.addEventListener('click',()=>{void generate();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
 window.addEventListener('pagehide',clear);window.addEventListener('storage',clear);
 return {update,clear};
}
