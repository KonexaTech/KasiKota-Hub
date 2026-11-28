package za.co.konexatech.stagingalerts;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.webkit.CookieManager;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

public class AlertService extends Service {
  static volatile boolean running=false;
  private static final String DUTY="konexa_private_alert_service",ACTIVITY="konexa_private_activity";
  private static final int ONGOING=7431;
  private ScheduledExecutorService worker;
  private String cachedToken="",cookieSnapshot="";
  private long tokenExpiry=0,boundEpoch=-1;
  private static class Denied extends Exception {}
  private static class Event { final String key;final boolean first;Event(String k,boolean f){key=k;first=f;} }
  @Override public IBinder onBind(Intent intent){return null;}
  @Override public int onStartCommand(Intent intent,int flags,int id) {
    if(intent!=null&&"STOP".equals(intent.getAction())){finish();return START_NOT_STICKY;}
    try{
      JSONObject state=AlertState.read(this);if(state==null){stopSelf();return START_NOT_STICKY;}
      AlertState.generation.updateAndGet(v->Math.max(v,state.optLong("generation")));
      NotificationManager manager=getSystemService(NotificationManager.class);
      manager.createNotificationChannel(new NotificationChannel(DUTY,"Background alert service",NotificationManager.IMPORTANCE_LOW));
      manager.createNotificationChannel(new NotificationChannel(ACTIVITY,"Account activity",NotificationManager.IMPORTANCE_DEFAULT));
      startForeground(ONGOING,ongoing("Background alerts enabled. Android may pause them."));running=true;
      if(worker==null){worker=Executors.newSingleThreadScheduledExecutor();worker.scheduleWithFixedDelay(this::poll,0,AlertState.delivery(this)?10:30,TimeUnit.SECONDS);}
      return START_STICKY;
    }catch(Exception ignored){finish();return START_NOT_STICKY;}
  }
  private PendingIntent open(JSONObject state) {
    String path="/";
    if(!AlertState.delivery(this)){String screen=state.optString("screen","customer");path=screen.equals("admin")?"/neon-admin.html":screen.equals("owner")?"/neon-owner.html":"/neon-customer.html";}
    Intent launch=getPackageManager().getLaunchIntentForPackage(getPackageName());if(launch==null)launch=new Intent();
    launch.setPackage(getPackageName()).setData(Uri.parse(AlertState.origin(this)+path)).putExtra("KONEXA_ALERT_OPEN",true).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_NEW_TASK);
    return PendingIntent.getActivity(this,7432,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  }
  private Notification ongoing(String text) {
    JSONObject state=AlertState.read(this);if(state==null)state=new JSONObject();
    PendingIntent stop=PendingIntent.getService(this,7433,new Intent(this,AlertService.class).setAction("STOP"),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    return new Notification.Builder(this,DUTY).setSmallIcon(android.R.drawable.ic_dialog_info)
      .setContentTitle(getApplicationInfo().loadLabel(getPackageManager())).setContentText(text).setContentIntent(open(state))
      .setOngoing(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PRIVATE)
      .addAction(new Notification.Action.Builder(0,"Stop alerts",stop).build()).build();
  }
  private String cookies() throws Exception {
    FutureTask<String> task=new FutureTask<>(()->CookieManager.getInstance().getCookie(AlertState.origin(this)));
    new Handler(Looper.getMainLooper()).post(task);String value=task.get(3,TimeUnit.SECONDS);return value==null?"":value;
  }
  private JSONObject request(String path,String bearer,String method) throws Exception {
    String origin=AlertState.origin(this);
    boolean permitted=path.equals("/auth/token")||path.equals("/api/me")||path.equals("/api/notifications")||path.matches("/api/orders/[0-9a-fA-F-]{36}")||
      path.equals("/v1/me")||path.equals("/v1/driver/offers/refresh")||path.equals("/v1/jobs")||path.equals("/v1/admin/drivers");
    if(!permitted)throw new Denied();
    HttpsURLConnection connection=(HttpsURLConnection)new URL(origin+path).openConnection();
    connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(10000);connection.setReadTimeout(10000);
    connection.setRequestMethod(method);connection.setRequestProperty("Accept","application/json");connection.setRequestProperty("Origin",origin);
    connection.setRequestProperty("User-Agent","KonexaTech-Private-Staging-Alerts/1");
    String cookie=cookies();if(!cookie.isEmpty())connection.setRequestProperty("Cookie",cookie);if(!bearer.isEmpty())connection.setRequestProperty("Authorization",bearer);
    try{
      if(method.equals("POST")){connection.setDoOutput(true);connection.setRequestProperty("Content-Type","application/json");try(OutputStream out=connection.getOutputStream()){out.write("{}".getBytes(StandardCharsets.UTF_8));}}
      int code=connection.getResponseCode();if(code==401||code==403||code==404||code/100==3)throw new Denied();if(code!=200)throw new IOException();
      List<String> setCookies=connection.getHeaderFields().get("Set-Cookie");if(setCookies!=null)for(String value:setCookies)CookieManager.getInstance().setCookie(origin,value);
      ByteArrayOutputStream bytes=new ByteArrayOutputStream();
      try(InputStream in=connection.getInputStream()){byte[] chunk=new byte[4096];int count;while((count=in.read(chunk))!=-1){if(bytes.size()+count>131072)throw new IOException();bytes.write(chunk,0,count);}}
      return new JSONObject(bytes.toString("UTF-8"));
    }finally{connection.disconnect();}
  }
  private static String hash(String input) throws Exception {
    byte[] bytes=MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));StringBuilder result=new StringBuilder();
    for(byte b:bytes)result.append(String.format(Locale.ROOT,"%02x",b&255));return result.toString();
  }
  private JSONObject tokenIdentity(JSONObject state) throws Exception {
    String cookie=cookies();long now=System.currentTimeMillis();
    if(cachedToken.isEmpty()||now+30000>=tokenExpiry||!cookie.equals(cookieSnapshot)){
      JSONObject token=request("/auth/token","","GET");cachedToken=token.optString("token","");
      if(cachedToken.isEmpty()&&token.optJSONObject("data")!=null)cachedToken=token.getJSONObject("data").optString("token","");
      if(!cachedToken.matches("[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+"))throw new Denied();
      JSONObject claims=new JSONObject(new String(android.util.Base64.decode(cachedToken.split("\\.")[1],android.util.Base64.URL_SAFE|android.util.Base64.NO_WRAP),StandardCharsets.UTF_8));
      tokenExpiry=claims.optLong("exp")*1000;
      // Server verification is required before accepting this identity binding.
      JSONObject me=request(AlertState.delivery(this)?"/v1/me":"/api/me","Bearer "+cachedToken,"GET");
      String actor=hash(claims.getString("sub")),previous=state.optString("actor","");if(!previous.isEmpty()&&!actor.equals(previous))throw new Denied();
      if(AlertState.delivery(this)&&!"delivery".equals(me.optString("source")))throw new Denied();
      state.put("actor",actor).put("admin",me.optBoolean("administrator",false));cookieSnapshot=cookies();
    }
    return state;
  }
  private void poll() {
    JSONObject state=AlertState.read(this);if(state==null){finish();return;}
    long epoch=AlertState.generation.get();if(state.optLong("generation")!=epoch)return;
    if(boundEpoch!=epoch){cachedToken="";cookieSnapshot="";tokenExpiry=0;boundEpoch=epoch;}
    // Bounded supervised pilot session; do not exhaust the shared free Worker quota.
    if(System.currentTimeMillis()-state.optLong("startedAt")>=1800000){finishIfCurrent(epoch);return;}
    if(AlertState.visible)return;
    try{
      boolean guest="guest".equals(state.optString("mode")),terminal=false;
      String bearer;if(guest)bearer="Guest "+state.getString("guest");else{state=tokenIdentity(state);bearer="Bearer "+cachedToken;}
      List<Event> events=new ArrayList<>();
      if(AlertState.delivery(this)){
        if(state.optBoolean("admin")){
          JSONArray drivers=request("/v1/admin/drivers",bearer,"GET").optJSONArray("drivers");
          if(drivers!=null)for(int i=0;i<drivers.length();i++){JSONObject d=drivers.getJSONObject(i);if("pending".equals(d.optString("approval_status")))events.add(new Event("application:"+d.getString("id"),true));}
        }else{
          JSONArray offers=request("/v1/driver/offers/refresh",bearer,"POST").optJSONArray("offers");
          if(offers!=null)for(int i=0;i<offers.length();i++)events.add(new Event("offer:"+offers.getJSONObject(i).getString("id"),true));
          JSONArray jobs=request("/v1/jobs",bearer,"GET").optJSONArray("jobs");
          if(jobs!=null)for(int i=0;i<jobs.length();i++){JSONObject j=jobs.getJSONObject(i);events.add(new Event("job:"+j.getString("id")+":"+j.getString("status"),false));}
        }
      }else{
        JSONArray notices=request("/api/notifications",bearer,"GET").optJSONArray("notifications");
        if(notices!=null)for(int i=0;i<notices.length();i++){
          JSONObject n=notices.getJSONObject(i);if(!n.isNull("read_at"))continue;
          long created=0;try{created=OffsetDateTime.parse(n.optString("created_at")).toInstant().toEpochMilli();}catch(Exception ignored){}
          events.add(new Event("notification:"+n.getString("id"),created>=state.optLong("startedAt")-30000));
        }
        if(guest&&System.currentTimeMillis()-state.optLong("lastOrderCheck")>=120000){
          JSONObject order=request("/api/orders/"+state.getString("orderId"),bearer,"GET").getJSONObject("order");
          terminal=Arrays.asList("completed","rejected").contains(order.optString("status"));state.put("lastOrderCheck",System.currentTimeMillis());
        }
      }
      LinkedHashSet<String> seen=new LinkedHashSet<>();JSONArray stored=state.optJSONArray("seen");if(stored!=null)for(int i=0;i<stored.length();i++)seen.add(stored.getString(i));
      boolean initialized=state.optBoolean("initialized");int fresh=0;
      for(Event event:events){String key=hash(event.key);if(!seen.contains(key)&&(initialized||event.first))fresh++;seen.remove(key);seen.add(key);}
      while(seen.size()>256)seen.remove(seen.iterator().next());state.put("seen",new JSONArray(seen)).put("initialized",true);
      synchronized(AlertState.class){
      if(!AlertState.save(this,state,epoch)||AlertState.generation.get()!=epoch)return;
      NotificationManager manager=getSystemService(NotificationManager.class);
      if(fresh>0&&AlertState.generation.get()==epoch){
        manager.notify(7434,new Notification.Builder(this,ACTIVITY).setSmallIcon(android.R.drawable.ic_dialog_info)
          .setContentTitle(getApplicationInfo().loadLabel(getPackageManager())).setContentText("New account activity. Open the app to review.")
          .setContentIntent(open(state)).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).build());
      }
      if(terminal)finishIfCurrent(epoch);else manager.notify(ONGOING,ongoing("Background alerts enabled. No background GPS."));
      }
    }catch(Denied e){finishIfCurrent(epoch);}
    catch(Exception ignored){synchronized(AlertState.class){if(AlertState.generation.get()==epoch&&running)getSystemService(NotificationManager.class).notify(ONGOING,ongoing("Connection unavailable; open the app to refresh."));}}
  }
  private void finishIfCurrent(long epoch){synchronized(AlertState.class){if(AlertState.generation.get()==epoch)finish();}}
  private void finish(){AlertState.clear(this);running=false;stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();}
  @Override public void onTimeout(int startId,int foregroundServiceType){finish();}
  @Override public void onDestroy(){running=false;if(worker!=null){worker.shutdownNow();worker=null;}cachedToken="";cookieSnapshot="";super.onDestroy();}
}
