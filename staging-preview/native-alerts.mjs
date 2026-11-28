// No credentials enter bridge arguments. The native plugin reads its pinned origin.
export function mountNativeAlerts({after,context,document:doc=globalThis.document,capacitor=globalThis.Capacitor}){
  const plugin=capacitor?.Plugins?.KonexaAlerts;
  const stop=async()=>{if(plugin)await plugin.stop();};
  if(!plugin||!after)return {stop}; // Existing APKs and browsers keep their current UI.
  const box=doc.createElement('div'),enable=doc.createElement('button'),disable=doc.createElement('button'),status=doc.createElement('p');
  enable.type=disable.type='button';enable.textContent='Enable Android alerts for 30 minutes';disable.textContent='Stop Android alerts';
  status.setAttribute('role','status');status.textContent='Optional ongoing Android notification. No background GPS. Android may pause alerts; keep the app open for time-sensitive offers.';
  box.append(enable,disable,status);after.after(box);
  let revision=0;
  async function halt(){revision++;await stop();status.textContent='Android alerts stopped.';}
  enable.onclick=async()=>{
    const expected=++revision;enable.disabled=true;
    try{
      const value=await context();
      if(expected!==revision)return;
      // Deliberate allowlist: never copy tokens, email, password or other context properties.
      await plugin.start({mode:value.mode,screen:value.screen,orderId:value.orderId||''});
      if(expected!==revision){await stop();return;}
      status.textContent='Android alert service requested for 30 minutes. Check the ongoing system notification. Delivery on this device is not yet verified.';
    }catch{if(expected===revision)status.textContent='Android alerts unavailable or permission denied. Keep the app open and retry when ready.';}
    finally{enable.disabled=false;}
  };
  disable.onclick=()=>halt().catch(()=>{status.textContent='Could not confirm stop. Use Stop alerts in the Android notification.';});
  return {stop:halt};
}
