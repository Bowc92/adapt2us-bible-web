// First-party account session. Credentials and bearer token remain in memory.
const ROOT='/api/collections/users/', ACCOUNT='/api/adapt2us/account/';
export function trustedOrigin(value){const u=new URL(value);if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||!(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('Use a trusted HTTPS server origin (loopback HTTP for development only).');return u.origin;}
// Discover only a configured trusted origin or an account API on the app's own origin.
export async function discoverAccountOrigin(configured,locationOrigin,session){
 if(configured)return trustedOrigin(configured);
 try{const origin=trustedOrigin(locationOrigin);const status=await session.availability(origin);
  if(typeof status?.registrationEnabled==='boolean')return origin;
 }catch{}
 return null;
}
export function emailValue(value){const s=String(value).trim().toLowerCase();if(s.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))throw Error('Enter a valid email address.');return s;}
export function newPassword(value,confirmation){if(typeof value!=='string'||value.length<12||new TextEncoder().encode(value).length>72)throw Error('Use at least 12 characters, at most 72 UTF-8 bytes.');if(value!==confirmation)throw Error('Passwords do not match.');return value;}
export function allowedShared(path,method){const p=path.split('?')[0];return ['GET','POST','DELETE'].includes(method)&&(/^\/api\/adapt2us\/(?:snapshot|studio-snapshot)$/.test(p)||p==='/api/adapt2us/church/messages'||p==='/api/adapt2us/church/rooms'&&method==='GET');}
export class AccountSession extends EventTarget{
 #origin=null;#token=null;#record=null;#generation=0;#abort=new AbortController();
 constructor(fetcher=globalThis.fetch){super();this.fetcher=fetcher;}
 get info(){return this.#record?{id:this.#record.id,email:this.#record.email,origin:this.#origin,verified:true,session:this.#generation}:null;}
 async #call(origin,path,method='GET',body,token,signal){const response=await this.fetcher(trustedOrigin(origin)+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),cache:'no-store',credentials:'omit',redirect:'error',signal:signal&&AbortSignal.any?AbortSignal.any([signal,AbortSignal.timeout(30000)]):signal||AbortSignal.timeout(30000)});if(!response.ok){const e=Error(response.status===409?'Remote revision changed; inspect before uploading.':response.status===401||response.status===403?'Access denied. Verify your email or sign in again.':response.status===429?'Too many requests. Try again later.':'Account service request failed ('+response.status+').');e.status=response.status;throw e;}if(response.status===204)return {};return response.json();}
 async availability(origin){return this.#call(origin,ACCOUNT+'status');}
 async register(origin,email,password,confirmation){email=emailValue(email);newPassword(password,confirmation);return this.#call(origin,ACCOUNT+'register','POST',{email,password,adult:true});}
 async verification(origin,email){return this.#call(origin,ROOT+'request-verification','POST',{email:emailValue(email)});}
 async reset(origin,email){return this.#call(origin,ROOT+'request-password-reset','POST',{email:emailValue(email)});}
 async login(origin,email,password){this.logout();const ticket=this.#generation;origin=trustedOrigin(origin);const data=await this.#call(origin,ROOT+'auth-with-password','POST',{identity:emailValue(email),password},undefined,this.#abort.signal);if(ticket!==this.#generation)throw Error('Sign-in canceled.');if(typeof data.token!=='string'||!data.token||!/^[a-zA-Z0-9]{15}$/.test(data.record?.id||'')||data.record.verified!==true)throw Error('Verified account required.');this.#origin=origin;this.#token=data.token;this.#record={id:data.record.id,email:emailValue(data.record.email)};this.dispatchEvent(new Event('change'));return this.info;}
 logout(){this.#generation++;this.#abort.abort();this.#abort=new AbortController();this.#origin=null;this.#record=null;this.#token=null;this.dispatchEvent(new Event('change'));}
 async shared(path,method='GET',body){if(!allowedShared(path,method)||!this.#token)throw Error('Sign in to your ADAPT2US account first.');const g=this.#generation;try{const result=await this.#call(this.#origin,path,method,body,this.#token,this.#abort.signal);if(g!==this.#generation)throw Error('Account session changed.');return result;}catch(e){if(g===this.#generation&&e.status===401)this.logout();throw e;}}
 async deleteAccount(password,confirmation){if(confirmation!=='DELETE MY ACCOUNT'||!this.#token)throw Error('Account confirmation required.');const g=this.#generation;await this.#call(this.#origin,ACCOUNT+'delete','POST',{password,confirmation},this.#token,this.#abort.signal);if(g===this.#generation)this.logout();}
}
export const account=new AccountSession();
export function parentAccount(){try{const api=window.top.Adapt2usAccount;return api?.info()?api:null;}catch{return null;}}
