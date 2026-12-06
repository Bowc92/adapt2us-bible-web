// Local microphone PCM chunks; no third-party network calls.
export function pcmWav(samples,rate){
 const count=Math.floor(samples.length*16000/rate),buffer=new ArrayBuffer(44+count*2),d=new DataView(buffer);
 const tag=(at,t)=>{for(let i=0;i<t.length;i++)d.setUint8(at+i,t.charCodeAt(i));};
 tag(0,'RIFF');d.setUint32(4,36+count*2,true);tag(8,'WAVE');tag(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,16000,true);d.setUint32(28,32000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);tag(36,'data');d.setUint32(40,count*2,true);
 for(let i=0;i<count;i++){const a=Math.floor(i*rate/16000),z=Math.max(a+1,Math.floor((i+1)*rate/16000));let sum=0,n=0;for(let j=a;j<Math.min(z,samples.length);j++){sum+=samples[j];n++;}d.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,sum/(n||1)))*32767),true);}return buffer;
}
export class LocalWhisper{
 #stream;#ctx;#node;#queue=Promise.resolve();#pending=0;#active=false;#finishing=false;#flush=null;#abort=new AbortController();
 async start(onText,onError){
  if(!['localhost','127.0.0.1','[::1]'].includes(location.hostname))throw Error('Local Whisper requires the local Bible server');
  const ready=await fetch('/api/whisper/status',{cache:'no-store'});if(!ready.ok||!(await ready.json()).enabled)throw Error('Start the local Bible with --whisper and run whisper-server first.');
  this.#stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true},video:false});if(this.#abort.signal.aborted){this.stop();throw Error('Capture canceled');}
  try{
   this.#ctx=new AudioContext();await this.#ctx.audioWorklet.addModule('../src/sermon-worklet.js');await this.#ctx.resume();if(this.#abort.signal.aborted){this.stop();throw Error('Capture canceled');}
   this.#node=new AudioWorkletNode(this.#ctx,'sermon-chunks');const source=this.#ctx.createMediaStreamSource(this.#stream),mute=this.#ctx.createGain();mute.gain.value=0;source.connect(this.#node);this.#node.connect(mute).connect(this.#ctx.destination);this.#active=true;
   this.#node.port.onmessage=e=>{if(e.data==='finished'){this.#flush?.();return;}if(!this.#active||!(e.data instanceof Float32Array))return;if(this.#pending>=2&&!this.#finishing){this.stop();onError(Error('Local transcription cannot keep up; capture stopped.'));return;}const samples=e.data,rate=this.#ctx.sampleRate;this.#pending++;this.#queue=this.#queue.then(async()=>{try{if(this.#abort.signal.aborted)return;const r=await fetch('/api/whisper',{method:'POST',headers:{'Content-Type':'audio/wav'},body:pcmWav(samples,rate),cache:'no-store',signal:this.#abort.signal});if(!r.ok)throw Error('Local Whisper request failed: '+r.status);const x=await r.json();if(this.#active&&typeof x.text==='string')onText(x.text.trim());}catch(e){if(!this.#abort.signal.aborted){this.stop();onError(e);}}finally{this.#pending--;}});};
  }catch(e){this.stop();throw e;}
 }
 async finish(){if(!this.#active||!this.#node){this.stop();return;}this.#finishing=true;this.#stream?.getTracks().forEach(t=>t.stop());let timer;try{await new Promise((resolve,reject)=>{this.#flush=resolve;timer=setTimeout(()=>reject(Error('Final audio flush timed out')),2500);this.#node.port.postMessage('finish');});clearTimeout(timer);await this.#queue;if(this.#abort.signal.aborted)throw Error('Final transcription interrupted');}finally{clearTimeout(timer);this.#flush=null;this.stop();}}
 stop(){this.#active=false;this.#abort.abort();this.#stream?.getTracks().forEach(t=>t.stop());this.#node?.disconnect();this.#ctx?.close().catch(()=>{});}
}
