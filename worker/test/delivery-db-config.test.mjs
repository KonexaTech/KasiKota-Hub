import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deliveryDatabaseConnectionString } from "../src/deliveryDb.mjs";
const host="ep-lively-leaf-za5rtfhs.c-2.eu-west-2.aws.neon.tech";
const env={EXPECTED_NEON_HOST:host,KOTA_DELIVERY_DATABASE_URL:"postgresql://kc_delivery_bridge:fake-test-password@"+host+"/neondb?sslmode=require"};
test("delivery bridge accepts only its dedicated restricted role and exact staging Neon target",()=>{
 assert.equal(deliveryDatabaseConnectionString(env),env.KOTA_DELIVERY_DATABASE_URL);
 const pooled=host.replace(/^([^.]+)\./,"$1-pooler.");
 assert.equal(deliveryDatabaseConnectionString({...env,KOTA_DELIVERY_DATABASE_URL:"postgresql://kc_delivery_bridge:fake-test-password@"+pooled+"/neondb?sslmode=require"}).includes(pooled),true);
});
test("delivery bridge fails closed for missing, wrong-role, wrong-database and wrong-host connections",()=>{
 for(const patch of [
  {KOTA_DELIVERY_DATABASE_URL:""},
  {KOTA_DELIVERY_DATABASE_URL:"postgresql://neondb_owner:fake@"+host+"/neondb"},
  {KOTA_DELIVERY_DATABASE_URL:"postgresql://kc_delivery_bridge:fake@"+host+"/other"},
  {KOTA_DELIVERY_DATABASE_URL:"postgresql://kc_delivery_bridge:fake@other.neon.tech/neondb"},
  {KOTA_DELIVERY_DATABASE_URL:"http://kc_delivery_bridge:fake@"+host+"/neondb"},
  {EXPECTED_NEON_HOST:"",KOTA_DELIVERY_DATABASE_URL:env.KOTA_DELIVERY_DATABASE_URL}
 ])assert.throws(()=>deliveryDatabaseConnectionString({...env,...patch}));
});

const dispatchSource = readFileSync(new URL("../src/delivery-dispatch.js", import.meta.url), "utf8");
const callbackSource = readFileSync(new URL("../src/delivery-events.js", import.meta.url), "utf8");
const bridgeGrants = readFileSync(new URL("../../docs/release/delivery-bridge-role-grants.PROPOSED.sql", import.meta.url), "utf8");
test("delivery bridge serializes source-order writes without UPDATE privilege on customer orders",()=>{
 assert.ok(dispatchSource.includes("pg_advisory_xact_lock(hashtextextended($1, 0))"));
 assert.ok(callbackSource.includes("pg_advisory_xact_lock(hashtextextended($1, 0))"));
 assert.ok(!dispatchSource.includes("kc_orders WHERE id=$1 FOR UPDATE"));
 assert.ok(!callbackSource.includes("FOR UPDATE OF o"));
});
test("bridge grants are column-scoped and cannot read customer PII or unrelated business tables",()=>{
 assert.ok(bridgeGrants.includes("REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public"));
 assert.ok(bridgeGrants.includes("GRANT SELECT (id, customer_subject, fulfillment_type, status, delivery_cents, shop_id)"));
 assert.ok(bridgeGrants.includes("GRANT SELECT (id, owner_subject, approved)"));
 assert.ok(!bridgeGrants.includes("GRANT SELECT ON public.kc_orders"));
 assert.ok(!bridgeGrants.includes("GRANT SELECT ON public.kc_shops"));
 assert.ok(!bridgeGrants.includes("GRANT SELECT ON public.kc_admins"));
});

test('optional display grants add only shop pickup context to the restricted bridge',async()=>{
 const {deliveryFixture}=await import('./delivery-fixture.mjs');
 const f=await deliveryFixture(),role=f.schema+'_display';
 try{
  await f.db.exec(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS; GRANT USAGE ON SCHEMA ${f.schema} TO ${role}; GRANT SELECT(id,owner_subject,approved) ON kc_shops TO ${role}; SET ROLE ${role}`);
  await assert.rejects(f.db.query('SELECT name,address,pickup_lat,pickup_lon FROM kc_shops'),e=>e.code==='42501');
  await f.db.exec('RESET ROLE');
  const sql=readFileSync(new URL('../../docs/release/delivery-display-grants.sql',import.meta.url),'utf8');
  await f.db.exec(sql.replaceAll('public.',f.schema+'.').replaceAll('kc_delivery_bridge',role));
  await f.db.exec('SET ROLE '+role);
  const rows=(await f.db.query('SELECT name,address,pickup_lat,pickup_lon FROM kc_shops')).rows;
  assert.equal(rows[0].name,'TEST delivery');assert.equal(rows[0].pickup_lat,null);
  await assert.rejects(f.db.query('SELECT customer_phone FROM kc_orders'),e=>e.code==='42501');
  await assert.rejects(f.db.query("UPDATE kc_shops SET name='forbidden'"),e=>e.code==='42501');
 }finally{await f.db.exec('RESET ROLE');await f.close();}
});
