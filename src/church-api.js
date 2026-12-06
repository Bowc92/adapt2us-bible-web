export class ChurchClient{
 #origin;#token=null;#shared=null;
 static fromAccount(api){const info=api.info();if(!info)throw Error('Sign in first');const c=new ChurchClient(info.origin);c.#shared={api,id:info.id,session:info.session};return c;}
 constructor(value){const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('Use your church HTTPS server origin');this.#origin=u.origin;}
 async request(path,method='GET',data){if(this.#shared){const {api,id,session}=this.#shared;if(api.info()?.id!==id||api.info()?.session!==session)throw Error('Account session ended. Reconnect.');return api.request(path,method,data);}const r=await fetch(this.#origin+path,{method,headers:{'Content-Type':'application/json',...(this.#token?{Authorization:this.#token}:{})},body:data==null?undefined:JSON.stringify(data),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Church server response '+r.status);const reader=r.body?.getReader();if(!reader)throw Error('Empty server response');const decoder=new TextDecoder();let text='',n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2500000)throw Error('Server response too large');text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}return JSON.parse(text);}
 async login(email,password){const r=await this.request('/api/collections/users/auth-with-password','POST',{identity:email,password});if(typeof r.token!=='string')throw Error('Login failed');this.#token=r.token;}
 rooms(){return this.request('/api/adapt2us/church/rooms');}
 messages(room,date){return this.request('/api/adapt2us/church/messages?room='+encodeURIComponent(room)+'&date='+encodeURIComponent(date));}
 send(room,date,text){return this.request('/api/adapt2us/church/messages','POST',{room,date,text});}
 remove(id){return this.request('/api/adapt2us/church/messages','DELETE',{id});}
 disconnect(){this.#token=null;this.#shared=null;}
}
