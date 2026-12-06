// A journal view of the existing saved marks; no duplicate notes or storage migration.
export function markJournalRows(state){
 const rows=[];
 for(const [key,color] of Object.entries(state.highlights??{})){const m=/^([a-z0-9]+)\.(\d+)\.(\d+)$/.exec(key);if(!m||!Number(m[2])||!Number(m[3]))continue;rows.push({id:'highlight-'+key,edition:'web',slug:m[1],chapter:Number(m[2]),verse:Number(m[3]),color,kind:'highlight',quote:''});}
 for(const a of state.annotations??[]){if(!a||!['web','bsb'].includes(a.edition)||!a.slug||!Number.isInteger(a.chapter)||!Number.isInteger(a.verse)||typeof a.quote!=='string')continue;rows.push({id:a.id,edition:a.edition,slug:a.slug,chapter:a.chapter,verse:a.verse,color:a.background||a.foreground,kind:'annotation',quote:a.quote,category:a.category||''});}
 return rows;
}
export function journalSections(notes){return [...new Set(['Bible Study','Reflections','Sermons','Prayer',...notes.map(n=>n.notebook||'Reflections')])].sort((a,b)=>a.localeCompare(b));}
export function notesInSection(notes,section){return section==='all'?notes:notes.filter(n=>(n.notebook||'Reflections')===section);}
