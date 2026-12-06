// Translation-specific character spans, guarded by exact text quote.
export const ANNOTATION_COLORS=['#00f5ff','#00a3ff','#ffd166','#7ee787','#ff9db1','#ffffff','#000000'];
export function normalizeAnnotations(raw){
 if(!Array.isArray(raw))return [];
 return raw.filter(a=>a&&typeof a==='object'&&typeof a.id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(a.id)&&['web','bsb'].includes(a.edition)&&typeof a.slug==='string'&&/^[a-z0-9]+$/.test(a.slug)&&Number.isSafeInteger(a.chapter)&&a.chapter>0&&Number.isSafeInteger(a.verse)&&a.verse>0&&Number.isSafeInteger(a.start)&&Number.isSafeInteger(a.end)&&a.start>=0&&a.end>a.start&&a.end<=10000&&typeof a.quote==='string'&&a.quote.length===a.end-a.start&&a.quote.length<=10000).slice(0,5000).map(a=>({id:a.id,edition:a.edition,slug:a.slug,chapter:a.chapter,verse:a.verse,start:a.start,end:a.end,quote:a.quote,foreground:ANNOTATION_COLORS.includes(a.foreground)?a.foreground:null,background:ANNOTATION_COLORS.includes(a.background)?a.background:null,category:typeof a.category==='string'?a.category.slice(0,80):''})).filter(a=>a.foreground||a.background);
}
export function createSpanAnnotation(ref,text,start,end,foreground,background,category,id){
 if(typeof text!=='string'||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>text.length||end<=start)throw Error('Select text within one verse.');
 const row=normalizeAnnotations([{...ref,id,start,end,quote:text.slice(start,end),foreground,background,category}])[0];
 if(!row)throw Error('Select a valid color and verse.');return row;
}
export function annotationSegments(text,annotations,ref){
 const matching=annotations.filter(a=>a.edition===ref.edition&&a.slug===ref.slug&&a.chapter===ref.chapter&&a.verse===ref.verse&&text.slice(a.start,a.end)===a.quote);
 const points=[...new Set([0,text.length,...matching.flatMap(a=>[a.start,a.end])])].sort((a,b)=>a-b);
 return points.slice(0,-1).map((start,i)=>{const end=points[i+1];const active=matching.filter(a=>a.start<=start&&a.end>=end);const foreground=active.findLast(a=>a.foreground)?.foreground??null;const background=active.findLast(a=>a.background)?.background??null;return{text:text.slice(start,end),foreground,background};});
}

// Whole-verse ranges become translation-specific exact text spans, not cross-edition offsets.
export function createRangeAnnotations(ref,verses,first,last,foreground,background,category,nextId){
 if(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||last>verses.length||last-first>199)throw Error('Choose a valid range in this chapter.');
 const out=[];for(let verse=first;verse<=last;verse++){const text=verses[verse-1];if(typeof text==='string'&&text.length)out.push(createSpanAnnotation({...ref,verse},text,0,text.length,foreground,background,category,nextId()));}
 if(!out.length)throw Error('No text in this range.');return out;
}
