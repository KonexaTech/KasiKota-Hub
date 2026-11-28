import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {Client} from 'pg';
import {randomUUID} from 'node:crypto';
import {pendingTestDispatches} from '../src/delivery-dispatch.js';
test('actual restricted SQL roles split recovery selection and test-only authorization without widening bridge access',async()=>{
 const real=process.env.KOTA_LOCK_TEST_DATABASE_URL,suffix=randomUUID().replaceAll('-','').slice(0,16),schema='recovery_readers_'+suffix,bridgeRole='bridge_reader_'+suffix,appRole='app_reader_'+suffix;
 let engine,db;
 if(real){
  const url=new URL(real);assert(['localhost','127.0.0.1'].includes(url.hostname));assert.equal(url.pathname,'/kota_lock_test');assert.equal(url.username,'kota_test');assert.equal(url.search,'');
  engine=new Client({connectionString:real,connectionTimeoutMillis:5000});await engine.connect();db={query:(...args)=>engine.query(...args),exec:sql=>engine.query(sql)};
 }else{engine=new PGlite();db=engine;}
 try{
  await db.exec('CREATE SCHEMA '+schema+'; SET search_path TO '+schema);

  await db.exec([
   "CREATE TABLE kc_orders(id uuid,shop_id uuid,test_order boolean,fulfillment_type text,status text);",
   "CREATE TABLE kc_shops(id uuid,owner_subject text,approved boolean);",
   "CREATE TABLE kc_delivery_quotes(order_id uuid,dispatch_ready boolean,cash_on_delivery_approved boolean,approved_at timestamptz);",
   "CREATE TABLE kc_delivery_dispatches(order_id uuid);",
   "CREATE ROLE bridge_fixture; CREATE ROLE application_fixture;",
   "GRANT USAGE ON SCHEMA FIXTURE_SCHEMA TO bridge_fixture,application_fixture;",
   "GRANT SELECT(id,shop_id,fulfillment_type,status) ON kc_orders TO bridge_fixture;",
   "GRANT SELECT(id,owner_subject,approved) ON kc_shops TO bridge_fixture;",
   "GRANT SELECT ON kc_delivery_quotes,kc_delivery_dispatches TO bridge_fixture;",
   "GRANT SELECT(id,test_order) ON kc_orders TO application_fixture;",
   "INSERT INTO kc_shops VALUES('11111111-1111-4111-8111-111111111111','fixture-owner',true);",
   "INSERT INTO kc_orders VALUES('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111',true,'delivery','ready_for_collection'),('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111',false,'delivery','ready_for_collection');",
   "INSERT INTO kc_delivery_quotes SELECT id,true,true,now() FROM kc_orders;"
  ].join('\n').replaceAll('bridge_fixture',bridgeRole).replaceAll('application_fixture',appRole).replaceAll('FIXTURE_SCHEMA',schema));
  const reader=role=>async(_,fn)=>{await db.exec('SET ROLE '+role);try{return await fn(db);}finally{await db.exec('RESET ROLE');}};
  const bridge=reader(bridgeRole),application=reader(appRole);
  await assert.rejects(bridge({},c=>c.query('SELECT test_order FROM kc_orders')),{code:'42501'});
  const selected=await pendingTestDispatches({},bridge,application);
  assert.deepEqual(selected,[{id:'22222222-2222-4222-8222-222222222222',owner_subject:'fixture-owner'}]);
  await assert.rejects(pendingTestDispatches({},bridge),/Explicit bridge and application/);
  await assert.rejects(pendingTestDispatches({},bridge,()=>{throw Error('Application reader unavailable');}),/Application reader unavailable/);
  await application({},async c=>{await assert.rejects(c.query('SELECT * FROM kc_delivery_quotes'),{code:'42501'});});
 }finally{
  await db.exec('RESET ROLE; DROP SCHEMA IF EXISTS '+schema+' CASCADE; DROP ROLE IF EXISTS '+bridgeRole+'; DROP ROLE IF EXISTS '+appRole);
  if(real)await engine.end();else await engine.close();
 }
});
