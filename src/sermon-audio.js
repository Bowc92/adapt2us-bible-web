import {mergeOverlap,signalLevel} from './speech-quality.js';
export function pcmWav(samples,rate){
 const count=Math.floor(samples.length*16000/rate),buffer=new ArrayBuffer(44+count*2),d=new DataView(buffer);
 const tag=(at,t)=>{for(let i=0;i<t.length;i++)d.setUint8(at+i,t.charCodeAt(i));};
 tag(0,'RIFF');d.setUint32(4,36+count*2,true);tag(8,'WAVE');tag(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,16000,true);d.setUint32(28,32000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);tag(36,'data');d.setUint32(40,count*2,true);
 for(let i=0;i<count;i++){const a=Math.floor(i*rate/16000),z=Math.max(a+1,Math.floor((i+1)*rate/16000));let sum=0,n=0;for(let j=a;j<Math.min(z,samples.length);j++){sum+=samples[j];n++;}d.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,sum/(n||1)))*32767),true);}return buffer;
}

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export class LocalWhisper{
 #stream;#ctx;#node;#queue=[];#worker=null;#active=false;#finishing=false;#flush=null;#abort=new AbortController();#previous='';#failure=null;#onText;#onError;#onStatus;#rate=48000;#max=60;
 get recoveryCount(){return this.#queue.length;}
 recoveryWavs(){return this.#queue.map(x=>pcmWav(x.samples,this.#rate));}
 clearRecovery(){this.#queue=[];}
 #report(){this.#onStatus?.({pending:this.#queue.length,seconds:this.#queue.reduce((n,x)=>n+x.samples.length/this.#rate,0),failure:this.#failure?.message||''});}
 async start(onText,onError,{deviceId='',profile='room',onStatus=()=>{},onLevel=()=>{}}={}){
  if(location.protocol!=='http:'||!['localhost','127.0.0.1'].includes(location.hostname))throw Error('Local Whisper requires the loopback Bible server');
  this.#onText=onText;this.#onError=onError;this.#onStatus=onStatus;
  const ready=await fetch('/api/whisper/status',{cache:'no-store',signal:AbortSignal.timeout(5000)});if(!ready.ok||!(await ready.json()).ready)throw Error('Start whisper-server with a loaded model and launch Bible with --whisper.');
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Microphone access is unavailable in this browser');
  this.#stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:profile!=='mixer',noiseSuppression:profile!=='mixer',autoGainControl:profile==='room',...(deviceId?{deviceId:{exact:deviceId}}:{})},video:false});if(this.#abort.signal.aborted){this.stop();throw Error('Capture canceled');}
  try{
   this.#ctx=new AudioContext();this.#rate=this.#ctx.sampleRate;await this.#ctx.audioWorklet.addModule('../src/sermon-worklet.js');await this.#ctx.resume();if(this.#abort.signal.aborted){this.stop();throw Error('Capture canceled');}
   this.#node=new AudioWorkletNode(this.#ctx,'sermon-chunks');const source=this.#ctx.createMediaStreamSource(this.#stream),mute=this.#ctx.createGain();mute.gain.value=0;source.connect(this.#node);this.#node.connect(mute).connect(this.#ctx.destination);this.#active=true;
   for(const track of this.#stream.getAudioTracks())track.addEventListener('ended',()=>{if(this.#active&&!this.#finishing)this.#fail(Error('Microphone disconnected; buffered audio remains available.'));});
   this.#node.port.onmessage=e=>{const data=e.data;if(data==='finished'){this.#flush?.();return;}if(data?.level!==undefined){onLevel(data.level);return;}if(!this.#active||!(data instanceof Float32Array))return;if(this.#queue.length>=this.#max){this.#fail(Error('Audio backlog limit reached. Recover buffered audio before restarting.'));return;}this.#queue.push({samples:data});this.#report();this.#pump();};
  }catch(e){this.stop();throw e;}
 }
 #fail(error){if(this.#failure)return;this.#failure=error;this.#active=false;this.#stream?.getTracks().forEach(t=>t.stop());this.#report();this.#onError?.(error);}
 #pump(){if(this.#worker||this.#failure||this.#abort.signal.aborted)return;this.#worker=(async()=>{while(this.#queue.length&&!this.#failure&&!this.#abort.signal.aborted){const item=this.#queue[0];try{let text='',ok=false;const level=signalLevel(item.samples);if(level.peak<.00005){ok=true;}else for(let attempt=0;attempt<3;attempt++){try{const r=await fetch('/api/whisper',{method:'POST',headers:{'Content-Type':'audio/wav'},body:pcmWav(item.samples,this.#rate),cache:'no-store',signal:this.#abort.signal});if(!r.ok)throw Error('Whisper response '+r.status);const x=await r.json();if(typeof x.text!=='string')throw Error('Invalid transcription');text=x.text.trim();ok=true;break;}catch(e){if(this.#abort.signal.aborted)throw e;if(attempt===2)throw e;await sleep(1000*2**attempt);}}if(!ok)throw Error('Transcription failed');if(this.#abort.signal.aborted)return;const merged=mergeOverlap(this.#previous,text);if(merged){this.#previous=(this.#previous+' '+merged).slice(-1600);this.#onText?.(merged);}this.#queue.shift();this.#report();}catch(e){if(!this.#abort.signal.aborted)this.#fail(Error('Transcription paused: '+e.message+'. Unprocessed audio is retained in memory.'));break;}}})().finally(()=>{this.#worker=null;});}
 async finish(){if(!this.#active||!this.#node){this.stop();if(this.#failure)throw this.#failure;return;}this.#finishing=true;let timer;try{await new Promise((resolve,reject)=>{this.#flush=resolve;timer=setTimeout(()=>reject(Error('Final audio flush timed out')),3500);this.#node.port.postMessage('finish');});clearTimeout(timer);this.#stream?.getTracks().forEach(t=>t.stop());await this.#worker;if(this.#failure)throw this.#failure;if(this.#queue.length)throw Error('Unprocessed audio remains');}finally{clearTimeout(timer);this.#flush=null;this.stop();}}
 stop(){this.#active=false;this.#abort.abort();this.#stream?.getTracks().forEach(t=>t.stop());this.#node?.disconnect();this.#ctx?.close().catch(()=>{});this.#report();}
}
