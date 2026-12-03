import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {install} from '../android-alerts/install.mjs';
export const config=JSON.parse(readFileSync(new URL('../beta-android.json',import.meta.url),'utf8'));
const allowed={kota:['za.co.kotaconnect.beta','https://kota-connect-neon-staging.pages.dev/neon-customer.html'],delivery:['za.co.konexadelivery.beta','https://konexa-delivery-private-staging.pages.dev/']};
export function prepare(root,version,source){
 const expected=allowed[config.app];
 if(config.accessGateway!=='siboniisozulu.cloudflareaccess.com')throw Error('Unapproved private Access gateway');
 if(!expected||config.id!==expected[0]||config.url!==expected[1]||!/^[a-f0-9]{64}$/.test(config.certificateSha256)||!Number.isSafeInteger(version)||version<1||version>2100000000||!/^[a-f0-9]{40}$/.test(source))throw Error('Invalid isolated beta build');
 mkdirSync(resolve(root,'www'),{recursive:true});
 writeFileSync(resolve(root,'www/index.html'),'<!doctype html><html><body>Private beta requires an online staging connection. No offline dispatch or payouts.</body></html>');
 writeFileSync(resolve(root,'capacitor.config.json'),JSON.stringify({appId:config.id,appName:config.name,webDir:'www',server:{androidScheme:'https',url:config.url,allowNavigation:[config.accessGateway]}},null,2));
 const metadata={application:config.app,packageId:config.id,sourceCommit:source,versionCode:version,minSdk:26,privateUrl:config.url,certificateSha256:config.certificateSha256,icon:config.icon,accessGateway:config.accessGateway,signing:'UNSIGNED: local approved beta signing required'};
 writeFileSync(resolve(root,'beta-build.json'),JSON.stringify(metadata,null,2)+'\n');
 return metadata;
}
export function finalize(root,version){
 install(root);
 const variables=resolve(root,'variables.gradle');
 writeFileSync(variables,readFileSync(variables,'utf8').replace(/minSdkVersion = \d+/,'minSdkVersion = 26'));
 const path=resolve(root,'app/build.gradle');let gradle=readFileSync(path,'utf8');
 if(!gradle.includes('applicationId "'+config.id+'"'))throw Error('Unexpected beta identity');
 gradle=gradle.replace(/versionCode \d+/, 'versionCode '+version).replace(/versionName "[^"]+"/,'versionName "0.1.beta.'+version+'"');writeFileSync(path,gradle);
 const manifest=resolve(root,'app/src/main/AndroidManifest.xml');let xml=readFileSync(manifest,'utf8');
 for(const permission of ['ACCESS_COARSE_LOCATION','ACCESS_FINE_LOCATION'])if(!xml.includes('android.permission.'+permission))xml=xml.replace('</manifest>','<uses-permission android:name="android.permission.'+permission+'" />\n</manifest>');
 writeFileSync(manifest,xml);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [mode,root,raw]=process.argv.slice(2),version=Number(raw);
 if(mode==='prepare'){const source=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();if(process.env.GITHUB_SHA&&process.env.GITHUB_SHA!==source)throw Error('Source mismatch');prepare(root,version,source);}
 else if(mode==='finalize')finalize(root,version);else throw Error('Unknown beta operation');
}
