import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const root=resolve('.'),prefix='/adapt2us-bible-web/',types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.txt':'text/plain'};
const server=http.createServer(async(req,res)=>{try{let p=new URL(req.url,'http://localhost').pathname;if(!p.startsWith(prefix))return res.writeHead(404).end();p=decodeURIComponent(p.slice(prefix.length))||'index.html';const path=resolve(root,p);if(!path.startsWith(root+sep))return res.writeHead(403).end();const bytes=await readFile(path);res.writeHead(200,{'Content-Type':types[extname(path)]??'application/octet-stream'}).end(bytes);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+prefix,browser=await chromium.launch({headless:true}),ctx=await browser.newContext({viewport:{width:1000,height:900}}),page=await ctx.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
try{
 await page.goto(url+'#/read/john/3?v=16');await page.locator('[data-v="16"]').waitFor();assert.match(await page.locator('[data-v="16"]').textContent(),/God so loved/i);
 await page.goto(url+'#/edition/john/3?v=16');await page.locator('[data-bsb="16"]').waitFor();assert.match(await page.locator('[data-bsb="16"]').textContent(),/God so loved/i);
 await page.goto(url+'#/search');await page.locator('#search-edition').selectOption('both');await page.locator('#search-mode').selectOption('phrase');await page.locator('#q').fill('God so loved');await page.locator('#search-form button[type=submit]').click();await page.locator('[data-goto$="/bsb"]').first().waitFor({timeout:90000});assert.ok(await page.locator('[data-goto$="/web"]').count());
 await page.goto(url+'assets/studio.html');await page.locator('#sheet text').first().waitFor();await page.locator('#tool').selectOption('pen');const box=await page.locator('#sheet').boundingBox();await page.mouse.move(box.x+box.width*.8,box.y+100);await page.mouse.down();await page.mouse.move(box.x+box.width*.85,box.y+130,{steps:12});await page.mouse.up();await page.locator('#sheet [data-id] path').first().waitFor();await page.waitForFunction(()=>document.querySelector('#status').textContent==='Saved on this device');await page.reload();await page.locator('#sheet [data-id] path').first().waitFor();
 await page.goto(url+'assets/sermon.html');await page.locator('#title').fill('Release gate test');await page.locator('#transcript').fill('First John chapter four, verse eight. We need to remember that God is faithful and we can trust him.');await page.locator('#save').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Saved private dated sermon'));await page.locator('#refs a').first().waitFor();assert.equal(await page.locator('#refs a').first().textContent(),'1 John 4:8');
 await page.goto(url+'#/journal');await page.getByText(/Release gate test/).first().waitFor();
 await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{timeout:90000});await ctx.setOffline(true);await page.goto(url+'#/read/john/3?v=16');await page.locator('[data-v="16"]').waitFor();await page.goto(url+'assets/studio.html');await page.locator('#sheet [data-id] path').first().waitFor();await ctx.setOffline(false);
 assert.deepEqual(errors,[]);console.log('Browser gates passed: WEB, BSB, dual search, ink, persistence, sermon journal, offline reader/studio');
}finally{await browser.close();server.close();}
