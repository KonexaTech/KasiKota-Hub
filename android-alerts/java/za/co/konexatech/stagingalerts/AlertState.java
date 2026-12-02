package za.co.konexatech.stagingalerts;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.atomic.AtomicLong;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

final class AlertState {
  static final AtomicLong generation = new AtomicLong();
  static volatile boolean visible = false;
  static String origin(Context c) {
    switch (c.getPackageName()) {
      case "za.co.kotaconnect.beta":
      case "za.co.kotaconnect.staging": return "https://kota-connect-neon-staging.pages.dev";
      case "za.co.konexadelivery.beta":
      case "za.co.konexadelivery.staging": return "https://konexa-delivery-private-staging.pages.dev";
      default: throw new SecurityException("Private staging application required");
    }
  }
  static boolean delivery(Context c) { return c.getPackageName().equals("za.co.konexadelivery.staging") || c.getPackageName().equals("za.co.konexadelivery.beta"); }
  private static SecretKey key(Context c) throws Exception {
    String alias=c.getPackageName()+".private.alerts.v1";
    KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
    if (!store.containsAlias(alias)) {
      KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
      generator.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
      generator.generateKey();
    }
    return (SecretKey)store.getKey(alias,null);
  }
  static synchronized JSONObject read(Context c) {
    try {
      String value=c.getSharedPreferences("private_staging_alerts",Context.MODE_PRIVATE).getString("encrypted",null);
      if(value==null)return null;
      String[] parts=value.split(":");
      Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(Cipher.DECRYPT_MODE,key(c),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
      return new JSONObject(new String(cipher.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8));
    } catch(Exception e) { clear(c); return null; }
  }
  static synchronized boolean save(Context c,JSONObject value,long expected) throws Exception {
    if(generation.get()!=expected)return false;
    Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key(c));
    String encrypted=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+":"+
      Base64.encodeToString(cipher.doFinal(value.toString().getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
    if(!c.getSharedPreferences("private_staging_alerts",Context.MODE_PRIVATE).edit().putString("encrypted",encrypted).commit())throw new java.io.IOException("Private state unavailable");
    return true;
  }
  static synchronized long start(Context c,JSONObject value) throws Exception {
    long next=generation.incrementAndGet();value.put("generation",next);value.put("startedAt",System.currentTimeMillis());
    save(c,value,next);return next;
  }
  static synchronized void clear(Context c) {
    generation.incrementAndGet();
    c.getSharedPreferences("private_staging_alerts",Context.MODE_PRIVATE).edit().remove("encrypted").commit();
  }
}
