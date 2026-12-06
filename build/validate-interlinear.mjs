// Release gate: full original-language coverage is not inferred from a sample.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {BOOKS} from '../src/books.js';
const root=new URL('../data/study/interlinear/',import.meta.url);
const read=async name=>JSON.parse(await readFile(new URL(name,root),'utf8'));
let manifest;
try{manifest=await read('manifest.json');}catch{throw Error('Full interlinear not installed. Run npm run import:interlinear first.');}
assert.equal(manifest.books,66);
assert.equal(manifest.license,'CC BY 4.0');
let total=0,chapterCount=0;
for(const b of BOOKS){
 const m=await read(b.slug+'.manifest.json');
 assert.equal(m.ref,manifest.ref);assert.equal(m.license,'CC BY 4.0');
 assert.ok(Object.keys(m.chapters).length>0);
 let tokens=0;
 for(const [chapter,file] of Object.entries(m.chapters)){
  assert.match(chapter,/^[1-9][0-9]*$/);
  assert.equal(file,b.slug+'-'+chapter+'.json');
  const verses=await read(file);
  for(const [address,rows] of Object.entries(verses)){
   assert.match(address,new RegExp('^'+chapter+'\\.[0-9]+$'));
   assert.ok(Array.isArray(rows)&&rows.length>0);
   for(const row of rows){assert.ok(Array.isArray(row)&&row.length===8&&row.every(v=>typeof v==='string'));assert.ok(row[0]&&row[1]);tokens++;}
  }
  chapterCount++;
 }
 assert.equal(tokens,m.tokens);
 total+=tokens;
}
assert.equal(total,manifest.tokens);assert.ok(total>=300000);
console.log(JSON.stringify({books:66,chapters:chapterCount,tokens:total,alignment:'Source numbering; independent WEB alignment remains unverified'}));
