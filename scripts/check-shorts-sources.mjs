import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {validVideo} from '../src/shorts-model.js';
const rows=JSON.parse(await readFile('data/shorts/stories.json','utf8'));
assert.equal(rows.length,50);
async function verify(x){
 const r=await fetch(x.sourceUrl,{redirect:'error',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error(x.id+' source '+r.status);
 const page=await r.text(),url=[...new Set(page.match(/https:\/\/filedn\.com\/lD0GfuMvTstXgqaJfpLL87S\/en\/obs\/v6\/360p\/en_obs_\d{2}_360p\.mp4/g)||[])].find(u=>u.endsWith('/en_obs_'+String(x.number).padStart(2,'0')+'_360p.mp4'));
 if(!url)throw Error(x.id+' missing publisher MP4');
 validVideo({...x,url});
 const video=await fetch(url,{headers:{Range:'bytes=0-11'},redirect:'error',signal:AbortSignal.timeout(30000)});
 if(![200,206].includes(video.status)||!video.body)throw Error(x.id+' media '+video.status);
 const reader=video.body.getReader();let header=Buffer.alloc(0);try{while(header.length<12){const {value,done}=await reader.read();if(done)break;header=Buffer.concat([header,Buffer.from(value.subarray(0,12-header.length))]);}}finally{await reader.cancel().catch(()=>{});}
 if(header.length<12||header.toString('ascii',4,8)!=='ftyp')throw Error(x.id+' invalid MP4 header');return x.id;
}
const result=[];for(let i=0;i<rows.length;i+=4)result.push(...await Promise.allSettled(rows.slice(i,i+4).map(verify)));
for(const row of result)console.log(row.status==='fulfilled'?row.value+' verified':String(row.reason));assert.equal(result.filter(x=>x.status==='fulfilled').length,50,'50 media links must resolve to MP4 data');