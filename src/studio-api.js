import {trustedOrigin} from './account-client.js';
// Opt-in, user-controlled encrypted snapshot transfer. No token or passphrase persists.
const root='/api/adapt2us/studio-snapshot',max=8000000;
export class StudioServer{
 #origin;#token=null;#shared=null;
 static fromAccount(api){const info=api.info();if(!info)throw Error('Sign in first');const c=new StudioServer(info.origin);c.#shared={api,id:info.id,session:info.session};return c;}
 constructor(value){this.#origin=trustedOrigin(value);}
 async #request(path,method='GET',data){if(this.#shared){const {api,id,session}=this.#shared;if(api.info()?.id!==id||api.info()?.session!==session)throw Error('Account session ended. Reconnect.');return api.request(path,method,data);}const body=data==null?undefined:JSON.stringify(data);if(body&&body.length>max+100)throw Error('Remote backup limit is 8 MB encrypted; use local encrypted export for larger journals');const r=await fetch(this.#origin+path,{method,headers:{'Content-Type':'application/json',...(this.#token?{Authorization:this.#token}:{})},body,credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(60000)});if(r.status===409)throw Error('Remote revision changed. Neither copy was overwritten. Reconnect and inspect it.');if(!r.ok)throw Error('Server response '+r.status);const reader=r.body?.getReader();if(!reader)throw Error('No server response');let n=0,chunks=[];try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>max+1000)throw Error('Server response too large');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}const bytes=new Uint8Array(n);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
 async login(email,password){const r=await this.#request('/api/collections/users/auth-with-password','POST',{identity:email,password});if(typeof r.token!=='string'||!r.token)throw Error('Authentication failed');this.#token=r.token;}
 async inspect(){const r=await this.#request(root);if(!Number.isSafeInteger(r.revision)||r.revision<0||r.envelope!==null&&typeof r.envelope!=='string')throw Error('Invalid remote snapshot');return r;}
 upload(revision,envelope){if(!Number.isSafeInteger(revision)||revision<0||typeof envelope!=='string'||envelope.length>max)throw Error('Invalid or oversized remote backup');return this.#request(root,'POST',{revision,envelope});}
 remove(revision){if(!Number.isSafeInteger(revision)||revision<0)throw Error('Invalid revision');return this.#request(root,'DELETE',{revision});}
 disconnect(){this.#token=null;this.#shared=null;}
}
