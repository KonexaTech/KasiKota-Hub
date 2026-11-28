import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {install} from '../android-alerts/install.mjs';
import {mountNativeAlerts} from '../staging-preview/native-alerts.mjs';
class Element {
  children=[];disabled=false;
  append(...children){this.children.push(...children);}
  after(value){this.next=value;}
  setAttribute(){}
}
function fixture(plugin){
 const after=new Element(),document={createElement:()=>new Element()};
 return {after,document,capacitor:plugin?{Plugins:{KonexaAlerts:plugin}}:{}};
}
test('web and older APKs keep existing controls and do not invoke native methods',async()=>{
 const f=fixture();const ui=mountNativeAlerts({...f,context:()=>{throw Error('must not run');}});
 assert.equal(f.after.next,undefined);await ui.stop();
});
test('bridge start only receives non-secret, explicitly selected context',async()=>{
 const calls=[],f=fixture({start:async value=>calls.push(value),stop:async()=>{}});
 mountNativeAlerts({...f,context:async()=>({mode:'guest',screen:'customer',orderId:'order',password:'secret',token:'secret'})});
 await f.after.next.children[0].onclick();
 assert.deepEqual(calls,[{mode:'guest',screen:'customer',orderId:'order'}]);
 assert.equal(f.after.next.children[0].disabled,false);
});
test('account stop cancels a pending context lookup before native start',async()=>{
 let release,started=0,stopped=0;const f=fixture({start:async()=>started++,stop:async()=>stopped++});
 const ui=mountNativeAlerts({...f,context:()=>new Promise(resolve=>release=resolve)});
 const enabling=f.after.next.children[0].onclick();await ui.stop();release({mode:'session',screen:'delivery'});await enabling;
 assert.equal(started,0);assert.equal(stopped,1);
});
test('permission failure leaves app controls usable and reports no success',async()=>{
 const f=fixture({start:async()=>{throw Error('denied');},stop:async()=>{}});
 mountNativeAlerts({...f,context:async()=>({mode:'session',screen:'delivery'})});
 await f.after.next.children[0].onclick();assert.match(f.after.next.children[2].textContent,/permission denied/);assert.equal(f.after.next.children[0].disabled,false);
});
test('native installer is idempotent, preserves identity and requires review for custom activities',()=>{
 const root=mkdtempSync(join(tmpdir(),'native-alert-test-'));
 try{
  const path=join(root,'app/src/main/java/za/co/konexadelivery/staging');mkdirSync(path,{recursive:true});
  writeFileSync(join(root,'app/build.gradle'),'android { defaultConfig { applicationId "za.co.konexadelivery.staging" } }');
  const manifest=join(root,'app/src/main/AndroidManifest.xml');writeFileSync(manifest,'<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:label="Konexa Delivery"></application></manifest>');
  const activity=join(path,'MainActivity.java');writeFileSync(activity,'package za.co.konexadelivery.staging; import com.getcapacitor.BridgeActivity; public class MainActivity extends BridgeActivity {}');
  install(root);const result=readFileSync(manifest,'utf8'),java=readFileSync(activity,'utf8');install(root);
  assert.equal(readFileSync(manifest,'utf8'),result);assert.equal(readFileSync(activity,'utf8'),java);
  assert.match(result,/android:exported="false"/);assert.match(result,/FOREGROUND_SERVICE_DATA_SYNC/);assert.doesNotMatch(result,/BACKGROUND_LOCATION/);
  assert.ok(java.indexOf('registerPlugin(')<java.indexOf('super.onCreate('));
  writeFileSync(activity,'public class MainActivity extends BridgeActivity { public void custom(){} }');assert.throws(()=>install(root),/Review custom/);
  writeFileSync(join(root,'app/build.gradle'),'applicationId "za.co.konexadelivery.production"');assert.throws(()=>install(root),/Private staging/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('private plugin stays restricted to the canonical staging wrapper; legacy package identity is preserved',()=>{
 const generic=readFileSync(new URL('../.github/workflows/build-android-staging.yml',import.meta.url),'utf8');
 const canonical=readFileSync(new URL('../.github/workflows/build-neon-staging-apk.yml',import.meta.url),'utf8');
 assert.doesNotMatch(generic,/node android-alerts\/install\.mjs android/);
 assert.match(canonical,/node android-alerts\/install\.mjs android-staging\/android/);
 assert.match(readFileSync(new URL('../capacitor.config.ts',import.meta.url),'utf8'),/za\.co\.kotaconnect\.app/);
});
