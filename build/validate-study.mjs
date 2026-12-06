import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {BOOKS} from '../src/books.js';
const read=async p=>JSON.parse(await readFile(new URL('../'+p,import.meta.url),'utf8'));
const roots=['web','bsb'];
const xmanifest=await read('data/study/crossrefs/manifest.json');
const cm=await read('data/study/commentary/manifest.json');
const sm=await read('data/study/concordance/manifest.json');
const index=await read('data/corpus/index.json');
assert.equal(index.books.length,66);
const totals={web:0,bsb:0,crossrefs:0,commentary:0,addresses:0,glosses:0};
for(const b of BOOKS){
 for(const root of roots){
   const book=await read('data/corpus/'+root+'/'+b.slug+'.json');
   assert.equal(book.slug,b.slug);
   assert.ok(Array.isArray(book.chapters)&&book.chapters.length>0);
   for(const c of book.chapters){assert.ok(Array.isArray(c));for(const v of c){assert.ok(v===null||typeof v==='string');if(v!==null&&v.trim())totals[root]++;}}
 }
 const refs=await read('data/study/crossrefs/'+b.slug+'.json');
 for(const [key,list] of Object.entries(refs)){
   assert.match(key,/^\d+\.\d+$/);assert.ok(Array.isArray(list));
   for(const r of list){assert.ok(Array.isArray(r)?[4,7].includes(r.length)&&Number.isInteger(r[0])&&r[0]>=0&&r[0]<66:r.target&&typeof r.target.slug==='string');totals.crossrefs++;}
 }
 const comments=await read('data/study/commentary/'+b.slug+'.json');
 assert.ok(Array.isArray(comments)&&comments.length>0);
 for(const e of comments){assert.ok([e.c1,e.v1,e.c2,e.v2].every(Number.isInteger));assert.ok(typeof e.text==='string'&&e.text.length>0);assert.ok(e.c1*1000+e.v1<=e.c2*1000+e.v2);totals.commentary++;}
 const tags=await read('data/study/concordance/'+b.slug+'.json');
 for(const [key,words] of Object.entries(tags)){
   assert.match(key,/^\d+\.\d+$/);assert.ok(Array.isArray(words)&&words.length);
   totals.addresses++;
   for(const w of words){assert.match(w[0],/^[GH]\d{1,5}$/);assert.equal(typeof w[1],'string');totals.glosses++;}
 }
}
assert.equal(totals.crossrefs,xmanifest.retained);
assert.equal(totals.commentary,cm.sections);
assert.equal(totals.addresses,sm.addresses);
assert.equal(totals.glosses,sm.tokens);
const lex=await read('data/study/strongs/manifest.json');
for(const [prefix,groups] of [['G',6],['H',9]]){
 let n=0;for(let i=0;i<groups;i++){
  const entries=await read('data/study/strongs/'+prefix+i+'.json');
  for(const [id,e] of Object.entries(entries)){
   assert.match(id,new RegExp('^'+prefix+'\\d+$'));assert.equal(Math.floor(Number(id.slice(1))/1000),i);assert.ok(e&&typeof e==='object');n++;
  }
 }
 assert.equal(n,lex.entries[prefix]);totals[prefix]=n;
}
console.log(JSON.stringify(totals,null,2));
