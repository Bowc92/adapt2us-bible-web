// Explicit encrypted snapshot transfer. No persistent auth token or passphrase.
const SYNC_ITERATIONS=600000;
const syncBytesToBase64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
const syncBase64ToBytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function syncKey(passphrase,salt){
 if(typeof passphrase!=='string'||passphrase.length<12)throw Error('Use a passphrase of at least 12 characters.');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:SYNC_ITERATIONS,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function encryptSnapshot(text,passphrase){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await syncKey(passphrase,salt);
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(text));
 return JSON.stringify({version:1,iterations:SYNC_ITERATIONS,salt:syncBytesToBase64(salt),iv:syncBytesToBase64(iv),ciphertext:syncBytesToBase64(new Uint8Array(ciphertext))});
}
export async function decryptSnapshot(envelope,passphrase){
 const x=JSON.parse(envelope);
 if(x.version!==1||x.iterations!==SYNC_ITERATIONS||typeof x.ciphertext!=='string'||x.ciphertext.length>8000000)throw Error('Unsupported encrypted snapshot');
 const salt=syncBase64ToBytes(x.salt),iv=syncBase64ToBytes(x.iv);
 if(salt.length!==16||iv.length!==12)throw Error('Invalid encrypted snapshot');
 const key=await syncKey(passphrase,salt);
 return new TextDecoder('utf-8',{fatal:true}).decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,syncBase64ToBytes(x.ciphertext)));
}
export function syncEndpoint(input){
 const url=new URL(input);
 if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||!(url.protocol==='https:'||(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))))throw Error('Use the HTTPS origin of your own PocketBase server (HTTP only for local development).');
 return url.origin;
}
export async function syncRequest(origin,path,body,token,method='POST'){
 const res=await fetch(syncEndpoint(origin)+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),cache:'no-store',credentials:'omit',redirect:'error'});
 if(res.status===409)throw Error('A newer server revision exists. Download and reconcile it before uploading.');
 if(!res.ok)throw Error('Server request failed ('+res.status+').');
 return res.json();
}
