// Offline search over existing licensed Open Scriptures dictionary shards.
export const SHARDS=[...Array.from({length:6},(_,i)=>'G'+i),...Array.from({length:9},(_,i)=>'H'+i)];
export const fold=s=>String(s??'').normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase('en').trim();
export function strongId(s){const m=/^([GH])0*(\d{1,5})$/i.exec(String(s).trim());return m&&Number(m[2])>0?m[1].toUpperCase()+Number(m[2]):null;}
export function searchLexicon(shards,q,lang='all',limit=100){
 const query=fold(q),id=strongId(q);if(!query)return {total:0,rows:[]};const tokens=query.split(/\s+/),out=[];
 for(const shard of shards)for(const [key,e] of Object.entries(shard)){
  const k=strongId(key);if(!k||!e||typeof e!=='object'||lang!=='all'&&!k.startsWith(lang))continue;
  const fields=[e.lemma,e.translit,e.strongs_def,e.kjv_def,e.derivation].map(fold);const hay=fields.join(' ');
  if(id?k===id:tokens.every(t=>hay.includes(t))){const rank=id?0:fields[0]===query||fields[1]===query?1:fields[0].startsWith(query)||fields[1].startsWith(query)?2:3;out.push({id:k,entry:e,rank});}
 }
 out.sort((a,b)=>a.rank-b.rank||a.id[0].localeCompare(b.id[0])||Number(a.id.slice(1))-Number(b.id.slice(1)));
 return {total:out.length,rows:out.slice(0,limit)};
}
export function occurrences(book,id){
 const key=strongId(id);if(!key||!book||typeof book!=='object')return [];
 const out=[];for(const [address,tokens] of Object.entries(book)){
  const m=/^(\d+)\.(\d+)$/.exec(address);if(!m||!Array.isArray(tokens))continue;
  const matches=tokens.filter(t=>Array.isArray(t)&&strongId(t[0])===key);
  if(matches.length)out.push({chapter:Number(m[1]),verse:Number(m[2]),count:matches.length,glosses:matches.map(t=>String(t[1]??''))});
 }return out.sort((a,b)=>a.chapter-b.chapter||a.verse-b.verse);
}
