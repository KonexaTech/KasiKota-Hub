// Only generated, private staging Capacitor projects are supported.
import {readFileSync,writeFileSync,mkdirSync,cpSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
export function install(project){
  const root=resolve(project),source=dirname(fileURLToPath(import.meta.url));
  const gradle=readFileSync(resolve(root,'app/build.gradle'),'utf8');
  if(!/applicationId\s+["']za\.co\.(?:kotaconnect|konexadelivery)\.(?:staging|beta)["']/.test(gradle))throw Error('Private staging package required');
  const manifestPath=resolve(root,'app/src/main/AndroidManifest.xml');
  let manifest=readFileSync(manifestPath,'utf8');
  const permissions=['POST_NOTIFICATIONS','FOREGROUND_SERVICE','FOREGROUND_SERVICE_DATA_SYNC'];
  for(const permission of permissions)if(!manifest.includes('android.permission.'+permission))manifest=manifest.replace('</manifest>',`<uses-permission android:name="android.permission.${permission}" />\n</manifest>`);
  if(!manifest.includes('za.co.konexatech.stagingalerts.AlertService'))manifest=manifest.replace('</application>','<service android:name="za.co.konexatech.stagingalerts.AlertService" android:exported="false" android:foregroundServiceType="dataSync" android:stopWithTask="false" />\n</application>');
  const app=gradle.match(/applicationId\s+["']([^"']+)/)[1];
  const activityPath=resolve(root,'app/src/main/java',...app.split('.'),'MainActivity.java');
  let activity=readFileSync(activityPath,'utf8');
  if(!activity.includes('registerPlugin(za.co.konexatech.stagingalerts.KonexaAlertsPlugin.class)')){
    if(!/public class MainActivity extends BridgeActivity\s*\{\s*\}/.test(activity))throw Error('Review custom MainActivity before installing alerts');
    activity=activity.replace(/public class MainActivity extends BridgeActivity\s*\{\s*\}/,'public class MainActivity extends BridgeActivity {\n  @Override public void onCreate(android.os.Bundle state) {\n    registerPlugin(za.co.konexatech.stagingalerts.KonexaAlertsPlugin.class);\n    super.onCreate(state);\n  }\n}');
  }
  const target=resolve(root,'app/src/main/java/za/co/konexatech/stagingalerts');mkdirSync(target,{recursive:true});
  cpSync(resolve(source,'java/za/co/konexatech/stagingalerts'),target,{recursive:true});
  writeFileSync(activityPath,activity);writeFileSync(manifestPath,manifest);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))install(process.argv[2]||'android');
