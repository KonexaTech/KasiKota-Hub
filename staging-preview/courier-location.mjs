const valid=(p,now)=>p&&!Array.isArray(p)&&Object.keys(p).sort().join(',')==='accuracy_m,latitude,longitude,observed_at'&&Number.isFinite(p.latitude)&&Math.abs(p.latitude)<=90&&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180&&Number.isFinite(p.accuracy_m)&&p.accuracy_m>=0&&p.accuracy_m<=100&&typeof p.observed_at==='string'&&Number.isFinite(Date.parse(p.observed_at))&&now-Date.parse(p.observed_at)>=0&&now-Date.parse(p.observed_at)<90000;
export function mountCourierLocation({after,currentOrder}){
 const element=document.createElement('p');element.className='hint';element.setAttribute('role','status');element.hidden=true;after.after(element);let timer,epoch=0;
 const clear=()=>{epoch++;clearTimeout(timer);element.textContent='';element.hidden=true;};
 const update=(id,location,version)=>{if(version!==epoch)return;clear();if(document.hidden||id!==currentOrder()||!valid(location,Date.now()))return;
  element.textContent='Courier location: '+location.latitude.toFixed(5)+', '+location.longitude.toFixed(5)+' (accuracy ±'+Math.round(location.accuracy_m)+' m), updated '+new Date(location.observed_at).toLocaleTimeString()+'.';element.hidden=false;
  timer=setTimeout(clear,Math.max(0,90000-(Date.now()-Date.parse(location.observed_at))));
 };
 document.addEventListener('visibilitychange',clear);window.addEventListener('storage',clear);window.addEventListener('pagehide',clear);
 return {update,clear,snapshot:()=>epoch};
}
