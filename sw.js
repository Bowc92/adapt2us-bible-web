// Cache the full WEB corpus before activating a new release.
const PREFIX = 'adapt2us-bible-';
const VERSION = PREFIX + 'public-full-ui-r21-account-ai';
const INTERLINEAR_PACK=PREFIX+'interlinear-5de0a47f';
const PACK_ROOT='data/study/interlinear/';
const PACK_MARKER=new URL(PACK_ROOT+'__offline_complete__',self.registration.scope).href;
const SHELL = [
  './assets/shorts.html','./src/shorts.css','./src/shorts.js','./src/shorts-model.js','./src/shorts-storage.js','./data/shorts/stories.json',
  './', './index.html', './ministries/index.html', './manifest.webmanifest', './assets/icon.svg',
  './assets/icon-180.png', './assets/icon-192.png', './assets/icon-512.png',
  './assets/apple-touch-icon.png', './src/styles.css','./src/release-check.js','./src/workspace-ui.js','./src/account-client.js','./src/account-ui.js','./src/ai-assistant.js', './src/app.js','./src/context-study.js','./src/library-hub.js','./src/workspace.js','./src/journal-sections.js','./src/journal-marks.js','./src/reader-ink.js','./src/ink-engine.js','./src/reader-ink-model.js',
  './src/books.js', './src/reference.js', './src/store.js', './src/corpus.js',
  './src/merge.js','./src/audio.js','./src/reader-audio.js','./src/reader-audio-model.js','./data/audio/manifest.json','./src/study.js', './src/calendar.js', './src/domain.js', './src/annotations.js', './src/sync.js', './src/native-reminders.js', './data/corpus/index.json','./assets/word-study.html','./src/word-study.js','./src/word-study-model.js','./assets/studio.html','./src/studio.css','./src/studio-model.js','./src/journal-studio.js','./src/studio-crypto.js','./src/studio-api.js','./src/vendor/perfect-freehand/stroke.js','./src/vendor/perfect-freehand/LICENSE','./src/vendor/perfect-freehand/UPSTREAM.json','./assets/STUDIO-NOTICE.txt','./assets/sermon.html','./src/sermon.css','./src/sermon-model.js','./src/sermon-summary.js','./src/sermon-quotations.js','./src/sermon.js','./src/church-api.js','./src/sermon-audio.js','./src/speech-quality.js','./src/sermon-worklet.js'
];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    try {
      await cache.addAll(SHELL.map(path=>new Request(path,{cache:'reload'})));
      const response = await cache.match('./data/corpus/index.json');
      const index = await response.json();
      if (index.books.length !== 66 || new Set(index.books.map(b => b.slug)).size !== 66 ||
          index.books.some(b => !/^[a-z0-9]+$/.test(b.slug))) throw new Error('Invalid Scripture index');
      const studyFiles = [
        './data/corpus/bsb/manifest.json','./data/study/crossrefs/manifest.json',
        './data/study/strongs/manifest.json','./data/study/strongs/NOTICE.txt','./data/study/commentary/manifest.json','./data/study/concordance/manifest.json',
        './data/study/interlinear/manifest.json','./data/study/interlinear/3john.manifest.json','./data/study/interlinear/3john-1.json',
        './data/study/interlinear/obadiah.manifest.json','./data/study/interlinear/obadiah-1.json',
        ...Array.from({length:6},(_,i)=>'./data/study/strongs/G'+i+'.json'),
        ...Array.from({length:9},(_,i)=>'./data/study/strongs/H'+i+'.json')
      ];
      const files = [...index.books.flatMap(b=>['./data/corpus/web/'+b.slug+'.json','./data/corpus/bsb/'+b.slug+'.json']),'./data/corpus/bsb/manifest.json'];
      for(let i=0;i<files.length;i+=8) await cache.addAll(files.slice(i,i+8).map(path=>new Request(path,{cache:'reload'})));
      // Full study data is included; original-language chapters and other study files are cached on demand, with a separate full interlinear download.
    } catch (error) {
      await caches.delete(VERSION);
      throw error;
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== VERSION && k !== INTERLINEAR_PACK).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const {request} = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (!request.url.startsWith(self.registration.scope)) return;
  if(request.headers.has('Range')||/\/data\/shorts\/(?:[^/]+\.mp4|catalog\.json)$/.test(new URL(request.url).pathname))return;
  if(request.headers.has('Authorization')||request.cache==='no-store'||new URL(request.url).pathname.includes('/api/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    if(request.url.startsWith(new URL(PACK_ROOT,self.registration.scope).href)){const pack=await caches.open(INTERLINEAR_PACK);const found=await pack.match(request);if(found)return found;}
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch (error) {
      const fallback = await cache.match(new URL(request.url).pathname.endsWith('/assets/shorts.html')?'./assets/shorts.html':/\/ministries\/(?:index\.html)?$/.test(new URL(request.url).pathname)?'./ministries/index.html':new URL(request.url).pathname.endsWith('/assets/word-study.html')?'./assets/word-study.html':new URL(request.url).pathname.endsWith('/assets/studio.html')?'./assets/studio.html':new URL(request.url).pathname.endsWith('/assets/sermon.html')?'./assets/sermon.html':'./index.html');
      if (request.mode === 'navigate' && fallback) return fallback;
      throw error;
    }
  })());
});

let packInProgress=null;
async function downloadInterlinear(notify){
 const cache=await caches.open(INTERLINEAR_PACK);
 const root=new URL(PACK_ROOT,self.registration.scope);
 const item=async file=>{
  if(!/^[a-z0-9.-]+\.json$/.test(file))throw Error('Invalid study file name');
  const url=new URL(file,root).href;
  let result=await cache.match(url);
  if(!result){result=await fetch(url,{cache:'reload'});if(!result.ok)throw Error('Missing '+file);await cache.put(url,result.clone());}
  return result.json();
 };
 await cache.delete(PACK_MARKER);
 const manifest=await item('manifest.json');
 if(manifest.ref!=='5de0a47f35f0fc13dfe1430d104e5db8a4285f9c'||manifest.books!==66||manifest.chapters!==1189)throw Error('Unexpected interlinear source manifest');
 const shell=await caches.open(VERSION),index=await (await shell.match('./data/corpus/index.json')).json();
 let done=0;
 for(const b of index.books){
  const m=await item(b.slug+'.manifest.json');
  if(m.ref!==manifest.ref)throw Error('Source manifest mismatch');
  for(const [chapter,file] of Object.entries(m.chapters)){
   if(file!==b.slug+'-'+chapter+'.json'||!/^\d+$/.test(chapter))throw Error('Invalid chapter file');
   await item(file);done++;if(done%20===0)notify({type:'progress',done,total:manifest.chapters});
  }
 }
 if(done!==manifest.chapters)throw Error('Incomplete chapter coverage');
 await cache.put(PACK_MARKER,new Response(JSON.stringify({done,ref:manifest.ref}),{headers:{'Content-Type':'application/json'}}));
 return {type:'complete',done,total:manifest.chapters};
}
self.addEventListener('message',event=>{
 const port=event.ports?.[0];if(!port)return;
 const type=event.data?.type;
 if(!['INTERLINEAR_PACK_STATUS','INTERLINEAR_PACK_DOWNLOAD','INTERLINEAR_PACK_DELETE'].includes(type))return;
 event.waitUntil((async()=>{
  try{
   if(type==='INTERLINEAR_PACK_STATUS'){const c=await caches.open(INTERLINEAR_PACK),marker=await c.match(PACK_MARKER);let complete=false;if(marker){const keys=await c.keys();const paths=keys.map(k=>new URL(k.url).pathname);complete=paths.filter(p=>/\/[^/]+-\d+\.json$/.test(p)).length===1189&&paths.filter(p=>p.endsWith('.manifest.json')).length===66;if(!complete)await c.delete(PACK_MARKER);}port.postMessage({type:'status',complete});return;}
   if(type==='INTERLINEAR_PACK_DELETE'){if(packInProgress)throw Error('Download in progress');await caches.delete(INTERLINEAR_PACK);port.postMessage({type:'deleted'});return;}
   if(packInProgress)throw Error('Download already in progress');
   packInProgress=downloadInterlinear(x=>port.postMessage(x));
   try{port.postMessage(await packInProgress);}finally{packInProgress=null;}
  }catch(e){port.postMessage({type:'error',message:e.message||'Storage or network error; retry online.'});}
 })());
});
