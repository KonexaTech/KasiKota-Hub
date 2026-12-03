import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {prepare,finalize,config} from '../scripts/prepare-beta-wrapper.mjs';
test('approved beta wrapper is isolated, pinned and contains no signing material',()=>{
 const root=mkdtempSync(join(tmpdir(),'konexa-beta-contract-'));
 try{
  const metadata=prepare(root,7,'a'.repeat(40));const cap=JSON.parse(readFileSync(join(root,'capacitor.config.json'),'utf8'));
  assert.match(cap.appId,/^za\.co\.(kotaconnect|konexadelivery)\.beta$/);assert.equal(cap.server.url,config.url);assert.deepEqual(cap.server.allowNavigation,['siboniisozulu.cloudflareaccess.com']);assert.equal(metadata.minSdk,26);assert.equal(metadata.versionCode,7);
  assert(!JSON.stringify(metadata).includes('password'));assert.throws(()=>prepare(root,0,'a'.repeat(40)));assert.throws(()=>prepare(root,1,'invalid'));
  const android=join(root,'android'),java=join(android,'app/src/main/java',...cap.appId.split('.'));mkdirSync(java,{recursive:true});mkdirSync(join(android,'app'),{recursive:true});
  writeFileSync(join(android,'variables.gradle'),'ext { minSdkVersion = 23 }');writeFileSync(join(android,'app/build.gradle'),'android { defaultConfig { applicationId "'+cap.appId+'"\nversionCode 1\nversionName "1.0" } }');
  mkdirSync(join(android,'app/src/main'),{recursive:true});writeFileSync(join(android,'app/src/main/AndroidManifest.xml'),'<manifest><application android:icon="@mipmap/ic_launcher"></application></manifest>');writeFileSync(join(java,'MainActivity.java'),'public class MainActivity extends BridgeActivity {}');
  finalize(android,7);assert.match(readFileSync(join(android,'variables.gradle'),'utf8'),/minSdkVersion = 26/);assert.match(readFileSync(join(android,'app/build.gradle'),'utf8'),/versionCode 7/);
  assert.match(readFileSync(join(android,'app/src/main/AndroidManifest.xml'),'utf8'),/ACCESS_FINE_LOCATION/);assert(!readFileSync(join(android,'app/src/main/AndroidManifest.xml'),'utf8').includes('BACKGROUND_LOCATION'));
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('only the verified account Access gateway may stay in the beta WebView',()=>{
 const root=mkdtempSync(join(tmpdir(),'konexa-beta-gateway-')),saved=config.accessGateway;
 try{
  for(const gateway of ['*','*.cloudflareaccess.com','attacker.invalid','http://siboniisozulu.cloudflareaccess.com']){
   config.accessGateway=gateway;assert.throws(()=>prepare(root,7,'a'.repeat(40)),/Unapproved private Access gateway/);
  }
  const native=readFileSync(new URL('../android-alerts/java/za/co/konexatech/stagingalerts/KonexaAlertsPlugin.java',import.meta.url),'utf8');
  assert.match(native,/allowed.getHost\(\).equals\(url.getHost\(\)\)/);
  assert.match(native,/if\(!trusted\(\)\)\{call.reject/);
 }finally{config.accessGateway=saved;rmSync(root,{recursive:true,force:true});}
});
