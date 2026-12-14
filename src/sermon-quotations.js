// Exact quotation matching: no model-generated Scripture. Only unique 7+ word matches.
const words=s=>String(s??'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
export function quotationIndex(transcript,min=7){
 if(!Number.isInteger(min)||min<7||min>16)throw Error('Invalid match width');
 const tokens=words(String(transcript??'').slice(0,120000)),queries=new Map();
 for(let i=0;i+min<=tokens.length;i++){const k=tokens.slice(i,i+min).join(' ');if((min>7||k.length>=24&&new Set(tokens.slice(i,i+min)).size>=5)&&!queries.has(k))queries.set(k,i);}
 return {min,queries,matches:new Map()};
}
export function scanQuotationBook(index,book,edition){
 if(!book||typeof book.slug!=='string'||!Array.isArray(book.chapters))return;
 for(let c=0;c<book.chapters.length;c++){
  const chapter=book.chapters[c];if(!Array.isArray(chapter))continue;
  for(let v=0;v<chapter.length;v++){
   if(typeof chapter[v]!=='string')continue;
   const ts=words(chapter[v]);for(let j=0;j+index.min<=ts.length;j++){
    const phrase=ts.slice(j,j+index.min).join(' ');if(!index.queries.has(phrase))continue;
    const location=book.slug+':'+(c+1)+':'+(v+1),old=index.matches.get(phrase);
    if(old===null)continue;
    if(old&&old.location!==location){index.matches.set(phrase,null);continue;}
    if(!old)index.matches.set(phrase,{location,slug:book.slug,chapter:c+1,verse:v+1,verseEnd:null,label:(book.name||book.slug)+' '+(c+1)+':'+(v+1),excerpt:chapter[v],edition,position:index.queries.get(phrase),matchType:'exact-quotation'});
   }
  }
 }
}
export function quotationResults(index,limit=Infinity){
 const byVerse=new Map();
 for(const match of index.matches.values()){if(!match)continue;const old=byVerse.get(match.location);if(!old||match.position<old.position)byVerse.set(match.location,match);}
 return [...byVerse.values()].sort((a,b)=>a.position-b.position).slice(0,limit).map(({location,position,...ref})=>ref);
}
export async function matchQuotations(transcript,books,readBook,editions=['web','bsb']){
 const index=quotationIndex(transcript);if(!index.queries.size)return [];
 // Sequential batches bound resource use; reject incomplete corpus rather than claiming uniqueness.
 for(const edition of editions)for(let i=0;i<books.length;i+=4){
  const batch=books.slice(i,i+4);const loaded=await Promise.all(batch.map(b=>readBook(edition,b.slug)));
  for(let n=0;n<batch.length;n++){if(loaded[n]?.slug!==batch[n].slug||!Array.isArray(loaded[n]?.chapters))throw Error('Quotation corpus incomplete');scanQuotationBook(index,{...loaded[n],name:batch[n].name},edition);}
 }
 return quotationResults(index);
}
