package za.co.konexatech.stagingalerts;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name="KonexaAlerts",permissions={@Permission(alias="notifications",strings={Manifest.permission.POST_NOTIFICATIONS})})
public class KonexaAlertsPlugin extends Plugin {
  private final ConcurrentHashMap<String,Long> pending=new ConcurrentHashMap<>();
  private boolean trusted() {
    try {
      Uri url=Uri.parse(getBridge().getWebView().getUrl()),allowed=Uri.parse(AlertState.origin(getContext()));
      return "https".equals(url.getScheme())&&allowed.getHost().equals(url.getHost())&&
        (url.getPort()==-1||url.getPort()==443)&&url.getUserInfo()==null;
    } catch(Exception e){return false;}
  }
  @PluginMethod public void start(PluginCall call) {
    getActivity().runOnUiThread(()->{
      if(!trusted()){call.reject("Private staging page required");return;}
      pending.put(call.getCallbackId(),AlertState.generation.get());
      if(Build.VERSION.SDK_INT>=33&&getPermissionState("notifications")!=PermissionState.GRANTED)
        requestPermissionForAlias("notifications",call,"permissionResult");
      else permissionResult(call);
    });
  }
  @PermissionCallback private void permissionResult(PluginCall call) {
    getActivity().runOnUiThread(()->{
      Long expected=pending.remove(call.getCallbackId());
      if(expected==null||expected!=AlertState.generation.get()||!trusted()){call.reject("Account or page changed; enable alerts again");return;}
      if(Build.VERSION.SDK_INT>=33&&getPermissionState("notifications")!=PermissionState.GRANTED){call.reject("Notification permission denied; the app remains usable");return;}
      String mode=call.getString("mode","session"),screen=call.getString("screen","customer"),order=call.getString("orderId","");
      if(!mode.equals("session")&&!mode.equals("guest")){call.reject("Invalid alert context");return;}
      if(!screen.equals("customer")&&!screen.equals("owner")&&!screen.equals("admin")&&!screen.equals("delivery")){call.reject("Invalid alert screen");return;}
      if(mode.equals("guest")) {
        if(AlertState.delivery(getContext())||!"/neon-customer.html".equals(Uri.parse(getBridge().getWebView().getUrl()).getPath())||!screen.equals("customer")||!order.matches("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")){call.reject("Select a tracked order before enabling alerts");return;}
        // Read the fixed same-origin storage key natively. No guest secret is passed in bridge arguments or logs.
        getBridge().getWebView().evaluateJavascript("window.localStorage.getItem('kota_connect_guest_checkout_v1')",value->{
          try {
            String token=new JSONArray("["+value+"]").optString(0,"");
            if(!token.matches("[a-f0-9]{64}"))throw new Exception();
            begin(call,mode,screen,order,token,expected);
          }catch(Exception e){call.reject("Guest order context unavailable; open your tracked order");}
        });
      } else begin(call,mode,screen,order,"",expected);
    });
  }
  private void begin(PluginCall call,String mode,String screen,String order,String guest,long expected) {
    if(!trusted()||AlertState.generation.get()!=expected){call.reject("Account changed; enable alerts again");return;}
    try {
      if(!getContext().getSystemService(NotificationManager.class).areNotificationsEnabled())throw new SecurityException();
      JSONObject value=new JSONObject().put("mode",mode).put("screen",screen).put("orderId",order).put("guest",guest);
      AlertState.start(getContext(),value);
      Intent intent=new Intent(getContext(),AlertService.class);
      getContext().startForegroundService(intent);
      call.resolve(new JSObject().put("enabled",true));
    }catch(Exception e){AlertState.clear(getContext());call.reject("Android alerts could not start; keep the app open");}
  }
  @PluginMethod public void stop(PluginCall call) {
    AlertState.clear(getContext());getContext().stopService(new Intent(getContext(),AlertService.class));
    NotificationManager manager=getContext().getSystemService(NotificationManager.class);manager.cancel(7431);manager.cancel(7434);
    call.resolve(new JSObject().put("enabled",false));
  }
  @PluginMethod public void status(PluginCall call) {
    getActivity().runOnUiThread(()->call.resolve(new JSObject().put("enabled",trusted()&&AlertService.running&&AlertState.read(getContext())!=null)));
  }
  @Override protected void handleOnResume() {
    AlertState.visible=true;
    Intent intent=getActivity().getIntent();
    if(intent!=null&&intent.getBooleanExtra("KONEXA_ALERT_OPEN",false)){
      intent.removeExtra("KONEXA_ALERT_OPEN");
      Uri uri=intent.getData();
      try {
        String origin=AlertState.origin(getContext());
        String path=uri==null?"":uri.getPath();
        if(uri!=null&&origin.equals(uri.getScheme()+"://"+uri.getHost())&&uri.getQuery()==null&&uri.getFragment()==null&&
           (path.equals("/")||path.equals("/neon-customer.html")||path.equals("/neon-owner.html")||path.equals("/neon-admin.html")))
          getBridge().getWebView().postDelayed(()->getBridge().getWebView().loadUrl(uri.toString()),400);
      }catch(Exception ignored){}
    }
  }
  @Override protected void handleOnPause(){AlertState.visible=false;}
  @Override protected void handleOnDestroy(){AlertState.visible=false;}
  @Override public Boolean shouldOverrideLoad(Uri url) {
    try {
      Uri allowed=Uri.parse(AlertState.origin(getContext()));
      if(!"https".equals(url.getScheme())||!allowed.getHost().equals(url.getHost())){
        AlertState.clear(getContext());getContext().stopService(new Intent(getContext(),AlertService.class));
    NotificationManager manager=getContext().getSystemService(NotificationManager.class);manager.cancel(7431);manager.cancel(7434);
      }
    }catch(Exception ignored){}
    return null;
  }
}
