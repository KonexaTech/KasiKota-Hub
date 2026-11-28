// Additive private-staging bindings; existing opaque credentials remain untouched for rollback.
export function stagingSourceCredentials(env){
 if(env.KOTA_STAGING_SOURCE_CREDENTIALS===undefined)return env;
 if(env.NEON_ONLY_MODE!=='true'||env.EXPECTED_NEON_HOST!=='ep-lively-leaf-za5rtfhs.c-2.eu-west-2.aws.neon.tech')throw Error('Private source target mismatch');
 let value;try{value=JSON.parse(env.KOTA_STAGING_SOURCE_CREDENTIALS);}catch{throw Error('Invalid private source configuration');}
 const strong=x=>typeof x==='string'&&/^[\x21-\x7e]{32,256}$/.test(x);
 if(!value||Object.keys(value).sort().join(',')!=='hmac,lookupToken'||!strong(value.hmac)||!strong(value.lookupToken)||value.hmac===value.lookupToken)throw Error('Invalid private source configuration');
 return {...env,DELIVERY_INTAKE_SECRET:value.hmac,DELIVERY_CALLBACK_SECRET:value.hmac,DELIVERY_LOOKUP_TOKEN:value.lookupToken};
}
