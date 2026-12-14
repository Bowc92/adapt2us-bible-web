import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {detectReferences,verifyReferences} from '../src/sermon-model.js';
import {quotationIndex,quotationResults,scanQuotationBook} from '../src/sermon-quotations.js';
import {BOOKS} from '../src/books.js';
const corpus=new URL(existsSync(new URL('../dist/data/corpus/web/',import.meta.url))?'../dist/data/corpus/web/':'../data/corpus/web/',import.meta.url);
const read=slug=>JSON.parse(readFileSync(new URL(slug+'.json',corpus)));
const refs=async s=>(await verifyReferences(detectReferences(s),read)).map(x=>x.label);
test('continue through speech breaks, ranges, lists, chapters and book changes',async()=>{
 assert.deepEqual(await refs('John chapter three,\nverses sixteen through eighteen, twenty and twenty-two. Now go to verse 25. In chapter four, verse one. Second Timothy chapter three and verse sixteen. Look down to verse seventeen.'),
 ['John 3:16-18','John 3:20','John 3:22','John 3:25','John 4:1','2 Timothy 3:16','2 Timothy 3:17']);
 assert.deepEqual(await refs('First John 4:8. Romans 8 28, 29 and 30. Psalm 23. Look at verse four. Jude verse five. Jn. 3:16 and John 316. Mark 16:99.'),['1 John 4:8','Romans 8:28','Romans 8:29','Romans 8:30','Psalms 23:4','Jude 1:5','John 3:16']);
 assert.deepEqual(await refs('Genesis 1:1; 2:3; 3:4 and 1 Corinthians 13:1-3. Psalm one hundred and nineteen verse one hundred and five.'),['Genesis 1:1','Genesis 2:3','Genesis 3:4','1 Corinthians 13:1-3','Psalms 119:105']);
});
test('all 66 books, no 150 reference cutoff, reject invalid and unrelated numbers',async()=>{
 for(const book of BOOKS)assert.deepEqual(await refs(book.name+' 1:1'),[book.name+' 1:1']);
 const service='A sermon. '.repeat(11000)+Array.from({length:176},(_,i)=>'Psalm 119:'+(i+1)).join('. ');
 assert.equal((await refs(service)).length,176);
 assert.deepEqual(await refs('Verse 6. This is one reason. Mark 16:99. John 4000. Romans 8:28. '+'Example. '.repeat(300)+'Verse 29.'),['Romans 8:28']);
});
test('seven-word quotes must be distinctive and unique and late matches survive',()=>{
 const lines=Array.from({length:42},(_,i)=>'Give thanks for this beautiful morning number '+i);
 const idx=quotationIndex(lines.join('. '));
 scanQuotationBook(idx,{slug:'john',name:'John',chapters:[lines]},'web');
 assert.equal(quotationResults(idx).length,42);
 scanQuotationBook(idx,{slug:'mark',name:'Mark',chapters:[[lines[0]]]},'web');
 assert.equal(quotationResults(idx).length,41);
});
