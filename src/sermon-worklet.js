// Buffers 12 seconds of mono PCM in memory. Never records to disk.
class SermonChunks extends AudioWorkletProcessor{
 constructor(){super();this.buffer=new Float32Array(Math.round(sampleRate*12));this.used=0;}
 process(inputs){const mono=inputs[0]?.[0];if(mono)for(let i=0;i<mono.length;i++){this.buffer[this.used++]=mono[i];if(this.used===this.buffer.length){this.port.postMessage(this.buffer,[this.buffer.buffer]);this.buffer=new Float32Array(Math.round(sampleRate*12));this.used=0;}}return true;}
}
registerProcessor('sermon-chunks',SermonChunks);
