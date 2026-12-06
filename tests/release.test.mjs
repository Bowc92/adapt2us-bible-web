import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,stat} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {BOOKS} from '../src/books.js';
import {detectReferences,verifyReferences} from '../src/sermon-model.js';
import {searchCorpus} from '../src/corpus.js';
import {fresh,validate} from '../src/studio-model.js';
import {encryptStudio,decryptStudio} from '../src/studio-crypto.js';
import {getStroke} from '../src/vendor/perfect-freehand/stroke.js';
import {normalize,initial} from '../src/store.js';
const read=async p=>JSON.parse(await readFile(p,'utf8'));
test('complete public corpus: 66 books per translation, valid verse data',async()=>{
 const index=await read('data/corpus/index.json');assert.equal(index.books.length,66);assert.equal(new Set(index.books.map(b=>b.slug)).size,66);
 for(const edition of ['web','bsb']){let count=0;for(const b of BOOKS){const book=await read('data/corpus/'+edition+'/'+b.slug+'.json');assert.equal(book.slug,b.slug);assert.ok(book.chapters.length>0);for(const chapter of book.chapters){assert.ok(Array.isArray(chapter));for(const verse of chapter){assert.ok(verse===null||typeof verse==='string');if(typeof verse==='string'&&verse.trim())count++;}}}assert.ok(count>30000);console.log(edition,count);}
});
test('all runtime modules parse and relative imports exist',async()=>{
 async function walk(p){for(const e of await readdir(p,{withFileTypes:true})){const f=p+'/'+e.name;if(e.isDirectory())await walk(f);else if(f.endsWith('.js')){const r=spawnSync(process.execPath,['--check',f],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);const s=await readFile(f,'utf8');for(const m of s.matchAll(/(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]/g)){assert.ok((await stat(resolve(dirname(f),m[1]))).isFile(),f+': '+m[1]);}}}}
 await walk('src');
});
test('service worker shell files exist',async()=>{const s=await readFile('sw.js','utf8'),shell=s.match(/const SHELL\s*=\s*\[([\s\S]*?)\];/)[1];for(const m of shell.matchAll(/['"](\.\/[^'"]*)['"]/g))assert.ok(await stat(m[1]),m[1]);});
test('search and spoken references use real data',async()=>{const b=await read('data/corpus/web/john.json');assert.ok(searchCorpus([b],'God so loved',60,{mode:'phrase'}).some(r=>r.chapter===3&&r.verse===16));const refs=await verifyReferences(detectReferences('First John chapter four, verse eight. Mark 16:99.'),slug=>read('data/corpus/web/'+slug+'.json'));assert.deepEqual(refs.map(r=>r.label),['1 John 4:8']);});
test('encrypted studio round trip, wrong password rejected',async()=>{const s=fresh(),pw='test-only-long-passphrase';const env=await encryptStudio(s,pw);assert.deepEqual(validate(await decryptStudio(env,pw)),s);await assert.rejects(()=>decryptStudio(env,'wrong-password-123'));});
test('ink and note metadata',()=>{const outline=getStroke([[0,0,.2],[50,4,.5],[100,0,.8]],{size:6,last:true,simulatePressure:false});assert.ok(outline.length>3&&outline.every(p=>p.every(Number.isFinite)));const s=initial();s.notes=[{id:'sermon-test',body:'Private',notebook:'Sermons',tags:['sermon']}];assert.equal(normalize(s).notes[0].notebook,'Sermons');});

import {quotationIndex,scanQuotationBook,quotationResults} from '../src/sermon-quotations.js';
test('quotation matching deduplicates translations and rejects ambiguous verses',()=>{const a={slug:'john',name:'John',chapters:[['In the beginning was the Word and the Word was with God.']]};const x=quotationIndex('In the beginning was the Word and the Word was with God.');scanQuotationBook(x,a,'web');scanQuotationBook(x,a,'bsb');assert.equal(quotationResults(x).length,1);scanQuotationBook(x,{...a,slug:'genesis'},'web');assert.equal(quotationResults(x).length,0);});
