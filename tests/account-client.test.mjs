import test from 'node:test';import assert from 'node:assert/strict';import {AccountSession,trustedOrigin,newPassword,allowedShared} from '../src/account-client.js';
test('reject non-TLS and arbitrary shared endpoints',()=>{assert.throws(()=>trustedOrigin('http://example.com'));assert.throws(()=>trustedOrigin('https://x.test/path'));assert.equal(trustedOrigin('http://localhost:8090'),'http://localhost:8090');assert.equal(allowedShared('/api/collections/users/records','GET'),false);assert.throws(()=>newPassword('short','short'));});
test('verified in-memory login, scoped request and logout',async()=>{const calls=[];const s=new AccountSession(async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify(url.endsWith('auth-with-password')?{token:'test-token',record:{id:'123456789012345',email:'reader@example.com',verified:true}}:{revision:0,envelope:null}),{status:200});});await s.login('https://bible.example','reader@example.com','long password');assert.equal(s.info.email,'reader@example.com');await s.shared('/api/adapt2us/snapshot');assert.equal(calls[1].options.headers.Authorization,'test-token');assert.equal(calls[1].options.cache,'no-store');await assert.rejects(()=>s.shared('/api/collections/users/records'));s.logout();assert.equal(s.info,null);await assert.rejects(()=>s.shared('/api/adapt2us/snapshot'));});
test('unverified record cannot enter session',async()=>{const s=new AccountSession(async()=>new Response(JSON.stringify({token:'x',record:{id:'123456789012345',email:'x@example.com',verified:false}})));await assert.rejects(()=>s.login('https://bible.example','x@example.com','password'));assert.equal(s.info,null);});

test('registration includes explicit adult declaration and does not create a session',async()=>{let payload;const s=new AccountSession(async(url,options)=>{payload=JSON.parse(options.body);return new Response(JSON.stringify({accepted:true}),{status:202});});await s.register('https://bible.example','reader@example.com','correct horse battery','correct horse battery');assert.equal(payload.adult,true);assert.equal(s.info,null);});

import {discoverAccountOrigin} from '../src/account-client.js';
test('configured account origin takes precedence without probing other servers',async()=>{
 let called=0;const session={availability:async()=>{called++;return {registrationEnabled:true};}};
 assert.equal(await discoverAccountOrigin('https://accounts.example','https://bible.example',session),'https://accounts.example');assert.equal(called,0);
 await assert.rejects(()=>discoverAccountOrigin('http://untrusted.example','https://bible.example',session));
});
test('same-origin service discovery succeeds only with account status',async()=>{
 assert.equal(await discoverAccountOrigin(null,'http://localhost:4173',{availability:async origin=>{assert.equal(origin,'http://localhost:4173');return {registrationEnabled:false};}}),'http://localhost:4173');
 assert.equal(await discoverAccountOrigin(null,'https://example.github.io',{availability:async()=>({})}),null);
 assert.equal(await discoverAccountOrigin(null,'https://example.github.io',{availability:async()=>{throw Error('offline');}}),null);
 assert.equal(await discoverAccountOrigin(null,'http://192.168.1.20:4173',{availability:async()=>({registrationEnabled:true})}),null);
});

import {StudioServer} from '../src/studio-api.js';
import {ChurchClient} from '../src/church-api.js';
test('studio and church use one verified main session, including loopback',async()=>{
 const calls=[];let info={origin:'http://localhost:4173',id:'123456789012345',session:1};
 const api={info:()=>info,request:async(path,method)=>{calls.push([path,method]);return path.includes('studio-snapshot')?{revision:0,envelope:null}:{rooms:[]};}};
 const studio=StudioServer.fromAccount(api),church=ChurchClient.fromAccount(api);
 assert.deepEqual(await studio.inspect(),{revision:0,envelope:null});
 assert.deepEqual(await church.rooms(),{rooms:[]});
 assert.deepEqual(calls,[['/api/adapt2us/studio-snapshot','GET'],['/api/adapt2us/church/rooms','GET']]);
 info={...info,session:2};await assert.rejects(()=>studio.inspect());await assert.rejects(()=>church.rooms());assert.equal(calls.length,2);
});
