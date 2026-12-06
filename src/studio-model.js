export const PAPERS={cream:'#fff6e5',white:'#ffffff',rose:'#fcecf0',night:'#18282e',sage:'#e8f0e3',lavender:'#f0eaf9',linen:'#f5f0e5',blue:'#e6effa'};
export const STICKERS=['✝','♡','☆','☀','❀','✦','☁','♪','☘','✧','🙏','🕊','🌿','🌷','📖'];
export const THEMES=[
 {name:'Faith and trust',refs:[['psalms',23,1,6],['proverbs',3,5,6],['matthew',6,25,34],['romans',8,28,30],['hebrews',11,1,6],['james',1,2,5],['philippians',4,6,9]]},
 {name:'Love and marriage',refs:[['genesis',2,18,24],['1corinthians',13,1,7],['ephesians',4,1,3],['colossians',3,12,17],['1john',4,7,12],['romans',12,9,18],['ecclesiastes',4,9,12]]},
 {name:'Peace in hardship',refs:[['psalms',46,1,5],['john',14,25,27],['isaiah',41,8,10],['matthew',11,28,30],['2corinthians',1,3,5],['1peter',5,6,10],['philippians',4,4,9]]}
];
export const uid=()=>globalThis.crypto?.randomUUID?.()??'p-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export const clone=x=>JSON.parse(JSON.stringify(x));
export function fresh(){const bible={id:uid(),name:'My Bible',edition:'web',cover:'#416d60',paper:'cream',font:'Georgia',ink:'#26332d'};const page={id:uid(),bible:bible.id,title:'Grace and truth',folder:'Scripture',kind:'scripture',ref:{slug:'john',chapter:1,first:1,last:5},paper:'inherit',ruling:'none',compare:false,objects:[]};return {version:1,revision:0,bibles:[bible],pages:[page],paths:[],readDays:[],folderColors:{},activeBible:bible.id,activePage:page.id};}
const goodId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const str=(x,n)=>typeof x==='string'&&x.length<=n;
const hex=x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x);
const finite=(x,a,b)=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
const refOK=r=>r&&typeof r.slug==='string'&&/^[a-z0-9]+$/.test(r.slug)&&Number.isInteger(r.chapter)&&r.chapter>=1&&r.chapter<=150&&Number.isInteger(r.first)&&Number.isInteger(r.last)&&r.first>=1&&r.last<=200&&r.last>=r.first&&r.last-r.first<=11;
export function validate(s){
 if(!s||s.version!==1||!Number.isSafeInteger(s.revision)||s.revision<0||!Array.isArray(s.bibles)||s.bibles.length<1||s.bibles.length>30||!Array.isArray(s.pages)||s.pages.length>500||!Array.isArray(s.paths)||s.paths.length>50)throw Error('Invalid studio backup');
 const ids=new Set(),bibles=new Set();
 for(const b of s.bibles){if(!goodId(b.id)||ids.has(b.id)||!str(b.name,80)||!['web','bsb'].includes(b.edition)||!hex(b.cover)||!hex(b.ink)||!Object.hasOwn(PAPERS,b.paper)||!['Georgia','Arial','monospace'].includes(b.font))throw Error('Invalid Bible');ids.add(b.id);bibles.add(b.id);}
 for(const p of s.pages){if(!goodId(p.id)||ids.has(p.id)||!bibles.has(p.bible)||!str(p.title,120)||!str(p.folder,80)||!['scripture','blank','cover'].includes(p.kind)||p.kind==='scripture'&&!refOK(p.ref)||!['inherit',...Object.keys(PAPERS)].includes(p.paper)||!['none','lines','dots'].includes(p.ruling)||typeof p.compare!=='boolean'||!Array.isArray(p.objects)||p.objects.length>1000)throw Error('Invalid page');ids.add(p.id);const objects=new Set();
 for(const o of p.objects){if(!goodId(o.id)||objects.has(o.id)||!['stroke','highlight','line','rect','ellipse','text','verse','sticker','photo'].includes(o.type)||!hex(o.color)||!finite(o.width,1,50)||!finite(o.x,-3000,3000)||!finite(o.y,-3000,6000))throw Error('Invalid drawing object');objects.add(o.id);
 if(['stroke','highlight','line','rect','ellipse'].includes(o.type)){if(!Array.isArray(o.points)||o.points.length<1||o.points.length>2400||o.points.some(a=>!Array.isArray(a)||a.length!==3||!finite(a[0],-3000,3000)||!finite(a[1],-3000,6000)||!finite(a[2],0,1)))throw Error('Invalid stroke');}
 else if(o.type==='photo'){if(typeof o.src!=='string'||o.src.length>1400000||!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(o.src)||!finite(o.w,20,900)||!finite(o.h,20,1600))throw Error('Invalid photo');}
 else if(!str(o.text,4000))throw Error('Invalid text');}}
 for(const p of s.paths){if(!goodId(p.id)||ids.has(p.id)||!str(p.name,100)||!bibles.has(p.bible)||!Array.isArray(p.days)||p.days.length<1||p.days.length>150||p.days.some(d=>!refOK(d.ref)||!str(d.prompt,500)||typeof d.done!=='boolean'||d.page!=null&&!goodId(d.page)))throw Error('Invalid path');ids.add(p.id);}
 if(s.readDays!=null&&(!Array.isArray(s.readDays)||s.readDays.length>3660||s.readDays.some(d=>typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))))throw Error('Invalid reading history');
 if(s.folderColors!=null&&(typeof s.folderColors!=='object'||Array.isArray(s.folderColors)||Object.keys(s.folderColors).length>1000||Object.entries(s.folderColors).some(([k,v])=>!str(k,190)||!hex(v))))throw Error('Invalid folder color');
 if(!bibles.has(s.activeBible)||s.activePage!==null&&!s.pages.some(p=>p.id===s.activePage&&p.bible===s.activeBible))throw Error('Invalid selection');
 if(JSON.stringify(s).length>24000000)throw Error('Studio backup exceeds 24 MB; export or remove large photos.');
 return s;
}
export function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open('adapt2us-bible-studio-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('studio');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Close other studio tabs'));});}
export function readState(db){return new Promise((resolve,reject)=>{const tx=db.transaction('studio','readonly'),r=tx.objectStore('studio').get('state');r.onsuccess=()=>{try{resolve(r.result?validate(r.result):null);}catch(e){reject(e);}};r.onerror=()=>reject(r.error);});}
export function writeState(db,s,expected){return new Promise((resolve,reject)=>{const tx=db.transaction('studio','readwrite'),store=tx.objectStore('studio'),r=store.get('state');let failure;tx.oncomplete=()=>resolve();tx.onerror=()=>reject(failure??tx.error);tx.onabort=()=>reject(failure??tx.error??Error('Storage transaction aborted'));r.onsuccess=()=>{try{if((r.result?.revision??0)!==expected)throw Error('Another studio tab saved changes. Export this copy and reload before editing.');store.put(validate(s),'state');}catch(e){failure=e;tx.abort();}};});}
export function planForBook(slug,chapters){if(!Number.isInteger(chapters)||chapters<1||chapters>150)throw Error('Invalid book');return Array.from({length:chapters},(_,i)=>({ref:{slug,chapter:i+1,first:1,last:1},prompt:'Read the whole chapter. What does this passage reveal about God? Record one response or prayer.',done:false,page:null}));}
export function localDay(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}

export function readingStreak(days,today=localDay()){
 const set=new Set(days??[]);let d=new Date(today+'T00:00:00Z'),n=0;if(!Number.isFinite(d.getTime()))return 0;
 if(!set.has(today))d.setUTCDate(d.getUTCDate()-1);
 while(set.has(d.toISOString().slice(0,10))){n++;d.setUTCDate(d.getUTCDate()-1);if(n>=3660)break;}return n;
}
export function snapStroke(o){
 if(!o||o.type!=='stroke'||o.points.length<3)return null;
 const p=o.points,a=p[0],b=p.at(-1),xs=p.map(x=>x[0]),ys=p.map(x=>x[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y,diag=Math.hypot(w,h);if(diag<18)return null;
 const distance=Math.hypot(b[0]-a[0],b[1]-a[1]);const dx=b[0]-a[0],dy=b[1]-a[1];
 if(distance>diag*.75&&p.every(q=>Math.abs(dy*(q[0]-a[0])-dx*(q[1]-a[1]))/distance<diag*.085))return {...o,type:'line',points:[a,b]};
 if(distance>diag*.25||w<15||h<15)return null;
 const closeToEdge=p.filter(q=>Math.min(Math.abs(q[0]-x),Math.abs(q[0]-x-w),Math.abs(q[1]-y),Math.abs(q[1]-y-h))<diag*.08).length/p.length;
 return {...o,type:closeToEdge>.82?'rect':'ellipse',points:[[x,y,.5],[x+w,y+h,.5]]};
}
