import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('../src/sermon.js',import.meta.url),'utf8');
test('hidden page drafts without stopping, reacquires on return and handles denied wake locks', async()=>{
 let change,drafts=0,releases=0,requests=0;
 const note={setAttribute(){}},document={hidden:false,createElement:()=>note,addEventListener:(name,fn)=>{change=fn}};
 const navigator={wakeLock:{request:async()=>{requests++;return {addEventListener(){},async release(){releases++}}}}};
 const context=vm.createContext({document,navigator,listening:true,draft:()=>drafts++,$:()=>({parentElement:{after(){}}})});
 vm.runInContext(code.slice(code.indexOf('let screenLock='),code.indexOf("window.addEventListener('pagehide'")),context);
 await context.protectScreen();
 document.hidden=true;change();
 assert.equal(drafts,1);assert.equal(releases,1);assert.equal(context.listening,true);
 document.hidden=false;change();await new Promise(setImmediate);
 assert.equal(requests,2);assert.match(note.textContent,/missing speech/);
 context.releaseScreen();delete navigator.wakeLock;
 await context.protectScreen();assert.match(note.textContent,/manually/);
 navigator.wakeLock={request:async()=>({async release(){releases++}})};
 const pending=context.protectScreen();context.listening=false;context.releaseScreen();await pending;
 assert.equal(releases,3);
});

