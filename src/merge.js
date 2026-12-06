// Conservative three-way snapshot merge. Deletions are represented by absence relative to an agreed base.
// No last-write-wins, no guessed common ancestor, no silent conflict resolution.
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const collections=['notes','deletedNotes','prayers','bookmarks','annotations'];
function byId(rows){const out=new Map();for(const item of rows??[]){if(typeof item?.id!=='string'||out.has(item.id))throw Error('Invalid or duplicate record ID');out.set(item.id,item);}return out;}
export function mergeSnapshots(base,local,remote){
 if(!base||!local||!remote||[base,local,remote].some(x=>x.version!==2))throw Error('An agreed schema-v2 common ancestor is required.');
 const conflicts=[];
 function choose(path,b,l,r){if(equal(l,r))return l;if(equal(b,l))return r;if(equal(b,r))return l;conflicts.push(path);return l;}
 function dict(path,b={},l={},r={}){const out=Object.create(null);for(const k of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){const v=choose(path+'.'+k,b[k],l[k],r[k]);if(v!==undefined)out[k]=v;}return out;}
 const result={version:2};
 for(const key of collections){const b=byId(base[key]),l=byId(local[key]),r=byId(remote[key]),out=[];for(const id of new Set([...l.keys(),...r.keys(),...b.keys()])){const v=choose(key+'.'+id,b.get(id),l.get(id),r.get(id));if(v!==undefined)out.push(v);}result[key]=out;}
 const active=new Set(result.notes.map(x=>x.id));for(const n of result.deletedNotes)if(active.has(n.id))conflicts.push('journal.active-and-deleted.'+n.id);
 for(const key of ['prefs','highlights','extras'])result[key]=dict(key,base[key],local[key],remote[key]);
 for(const key of ['lastRead','searchHistory'])result[key]=choose(key,base[key],local[key],remote[key]);
 return {merged:conflicts.length?null:result,conflicts};
}
