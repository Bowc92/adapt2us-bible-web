// Promote ONLY reviewed, licensed study JSON from a local private Git checkout.
// Usage: node scripts/promote-study.mjs /path/to/private-checkout [ref] [--apply]
// Dry run is default; no credentials, network, Git push, or private server source is copied.
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,mkdir,readFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {BOOKS} from '../src/books.js';
const args=process.argv.slice(2).filter(a=>a!=='--apply'),apply=process.argv.includes('--apply');
if(!args[0])throw Error('Supply a local checkout of Bowc92/Adapt2us-bible');
const source=resolve(args[0]),ref=args[1]||'distribution/local-web-2026-12-06',target=fileURLToPath(new URL('../',import.meta.url));
const git=(...a)=>execFileSync('git',['-C',source,...a],{maxBuffer:64*1024*1024});
const commit=git('rev-parse','--verify','--end-of-options',ref+'^{commit}').toString().trim();
if(!/^[a-f0-9]{40}$/.test(commit))throw Error('Invalid source commit');
const pinned={interlinear:'72c847a0df5a6411437834d6f02a0ea90889de32',commentary:'cffda643133c2dc21f46ebff67f2fdf9597cb3eb',concordance:'1f8ebe59b00ed20e56709f69fd184b1dbda66586'};
const temp=await mkdtemp(resolve(tmpdir(),'adapt2us-study-')),files=new Map();
async function get(path){if(!/^data\/study\/(interlinear|commentary|concordance)\/[a-z0-9.-]+\.json$/.test(path))throw Error('Path not allowlisted');const bytes=git('show',commit+':'+path);const data=JSON.parse(bytes.toString('utf8'));const out=resolve(temp,path);await mkdir(dirname(out),{recursive:true});await writeFile(out,bytes);files.set(path,out);return data;}
try{
 for(const [kind,sha] of Object.entries(pinned)){const path='data/study/'+kind+'/manifest.json';if(git('rev-parse',commit+':'+path).toString().trim()!==sha)throw Error('Unreviewed source manifest: '+kind);await get(path);}
 let chapters=0;
 for(const b of BOOKS){if(!/^[a-z0-9]+$/.test(b.slug))throw Error('Invalid book slug');for(const kind of ['commentary','concordance'])await get('data/study/'+kind+'/'+b.slug+'.json');
 const m=await get('data/study/interlinear/'+b.slug+'.manifest.json');if(m.ref!=='5de0a47f35f0fc13dfe1430d104e5db8a4285f9c'||!m.chapters||typeof m.chapters!=='object')throw Error('Invalid interlinear manifest: '+b.slug);
 for(const [n,name] of Object.entries(m.chapters)){if(!/^\d+$/.test(n)||name!==b.slug+'-'+n+'.json')throw Error('Invalid chapter address');await get('data/study/interlinear/'+name);chapters++;}
 }
 if(chapters!==1189||files.size!==1390)throw Error('Coverage check failed: '+chapters+' chapters, '+files.size+' files');
 console.log('Validated',files.size,'licensed JSON files from',commit,'including',chapters,'interlinear chapters.');
 if(!apply){console.log('Dry run only. Rerun with --apply to copy the validated files.');}
 else{for(const [path,from] of files){const to=resolve(target,path);await mkdir(dirname(to),{recursive:true});await copyFile(from,to);}console.log('Copied only allowlisted study files. Review git diff and run npm test before committing. Nothing was pushed.');}
}finally{await rm(temp,{recursive:true,force:true});}
