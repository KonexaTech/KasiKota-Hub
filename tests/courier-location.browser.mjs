// Actual Chromium DOM with synthetic GPS only; no physical/location-service claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright';
test('courier position expires and clears on order/account/visibility changes; late responses cannot restore it',async()=>{
 const module=await readFile('staging-preview/courier-location.mjs','utf8');
 const html='<input id="order" value="test"><p id="anchor"></p><script type="module">import {mountCourierLocation} from "/view.mjs";window.view=mountCourierLocation({after:document.querySelector("#anchor"),currentOrder:()=>document.querySelector("#order").value});window.locationPoint=()=>({latitude:-27.75,longitude:29.93,accuracy_m:5,observed_at:new Date(Date.now()-1000).toISOString()});</script>';
 const server=http.createServer((req,res)=>{res.setHeader('content-type',req.url==='/view.mjs'?'application/javascript':'text/html');res.end(req.url==='/view.mjs'?module:html);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844}});await page.clock.install();await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.view);
  const hint=page.getByRole('status');
  await page.evaluate(()=>window.view.update('test',window.locationPoint(),window.view.snapshot()));assert.match(await hint.textContent(),/-27.75000, 29.93000/);
  await page.clock.runFor(90001);assert.equal(await hint.isVisible(),false);
  await page.evaluate(()=>{window.oldVersion=window.view.snapshot();window.dispatchEvent(new Event('storage'));window.view.update('test',window.locationPoint(),window.oldVersion);});assert.equal(await hint.isVisible(),false);
  await page.evaluate(()=>{document.querySelector('#order').value='other';window.view.update('test',window.locationPoint(),window.view.snapshot());});assert.equal(await hint.isVisible(),false);
  await page.evaluate(()=>{document.querySelector('#order').value='test';window.view.update('test',window.locationPoint(),window.view.snapshot());});assert.equal(await hint.isVisible(),true);
  await page.evaluate(()=>{window.oldVersion=window.view.snapshot();document.dispatchEvent(new Event('visibilitychange'));window.view.update('test',window.locationPoint(),window.oldVersion);});assert.equal(await hint.isVisible(),false);
  await page.evaluate(()=>window.view.update('test',{...window.locationPoint(),driver_secret:'private'},window.view.snapshot()));assert.equal(await hint.isVisible(),false);
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
