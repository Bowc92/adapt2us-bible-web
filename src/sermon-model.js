import {summaryBody} from './sermon-summary.js';
import {BOOKS} from './books.js';
import {formatReference} from './reference.js';
const nums={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
function spokenNumbers(s){return s.replace(/\b(first|second|third)\b/gi,x=>({first:'1',second:'2',third:'3'})[x.toLowerCase()]).replace(/\b(?:one hundred(?: and)?(?: (?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?| (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen))?|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/gi,x=>{const p=x.toLowerCase().split(/[- ]+/).filter(y=>y!=='and');if(p.some(y=>y!=='hundred'&&!Object.hasOwn(nums,y)))return x;return String(p.includes('hundred')?100+p.slice(2).reduce((n,k)=>n+nums[k],0):p.reduce((n,k)=>n+nums[k],0));});}
const singleChapter=new Set(['jude','2john','3john','philemon','obadiah']);
const titles=new Map(), short=new Set();
for(const b of BOOKS){
 for(const alias of [b.name,b.slug,b.abbrev,...b.aliases]){
  const key=alias.toLowerCase().replace(/^([123])\s+/,'$1');
  titles.set(key,b);
  if(![b.name.toLowerCase(),b.slug,'psalm','revelations','song of songs','canticles'].includes(key))short.add(key);
 }
}
// Abbreviations require numeric notation. Avoid treating ordinary words like "is" as a book.
const booksRX=[...titles.keys()].sort((a,b)=>b.length-a.length).map(s=>s.replace(/^([123])/,'$1\\s*').replaceAll(' ','\\s+')).join('|');
const chapterRX='(?:chapters?|ch(?:ap)?\\.?)';
const verseRX='(?:verses?|versus|v{1,2}\\.?|vs\\.?)';
const eventRX=new RegExp('\\b(?:('+booksRX+')\\b\\.?|('+chapterRX+'|'+verseRX+')(?=\\s|\\d))','gi');
const firstNumber=/^[\s,;:.-]*(?:(?:the|in|at|from|and|of|beginning|starting|reading|with|go|to|look|down)\s+){0,5}(?:(chapter|chap\.?|ch\.?|verses?|versus|vv?\.?|vs\.?)\s*)?(?:number\s+)?(\d{1,3})(?:st|nd|rd|th)?\b(?:\s+(chapter)\b)?/i;
const verseNumber=/^(?:\s*(?:(?:[.,;:–—-]\s*)?(?:(?:and|in|at|from|beginning|starting|reading|with|go|to|look|down|the)\s+){0,5}(?:verses?|versus|vv?\.?|vs\.?)\s*(?:number\s+)?|[:,.]\s*|colon\s+)|\s+)(\d{1,3})\b/i;
const rangeRX=/^\s*(?:[-–—]|through\b|thru\b|to\b|until\b)\s*(?:(?:verses?|versus)\s+)?(\d{1,3})\b/i;
const nextRX=/^\s*(?:[,;]\s*(?:and\s+)?|(?:and|also)\s+)(?:(?:verses?|versus)\s+)?(\d{1,3})\b(?:\s*:\s*(\d{1,3})\b)?/i;
function normalizeSpeech(raw){
 return spokenNumbers(raw.toLowerCase()
  .replace(/\b(1st|2nd|3rd|iii|ii|i)\s+(?=(?:john|peter|kings|samuel|corinthians|chronicles|thessalonians|timothy)\b)/g,(_,x)=>(Number(x[0])||x.length)+' ')
  .replace(/\b(psalm|psalms)\s+(?:a\s+)?hundred\b/g,'$1 one hundred')
  .replace(/\bthe (fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) chapter\b/g,(_,n)=>'chapter '+('fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split(' ').indexOf(n)+4))
  .replace(/\b(the )?book of\s+/g,'')
  .replace(/\b(saint|st\.)\s+(john|luke|matthew|mark)\b/g,'$2')
  .replace(/\b(?:chapter|verse)\s+(?:number\s+)?(too|to|for|won|ate)\b/g,x=>x.replace(/\w+$/,w=>({too:'2',to:'2',for:'4',won:'1',ate:'8'})[w]))
  .replace(/\b(\d{1,3})\s*[,;]\s*(?=verses?\b)/g,'$1 '));
}
export function detectReferences(text){
 const s=normalizeSpeech(String(text??'').slice(0,120000));
 const out=[], seen=new Set();
 let book, chapter, until=-1, end=0;
 function add(verse,verseEnd=null){
  if(!book||!chapter||chapter>150||verse!==null&&(verse<1||verse>176)||verseEnd!==null&&(verseEnd<verse||verseEnd>176))return;
  const ref={slug:book.slug,chapter,verse,verseEnd};
  const label=formatReference(ref);
  if(!seen.has(label)){seen.add(label);out.push({...ref,label});}
 }
 for(const event of s.matchAll(eventRX)){
  if(event.index<end)continue;
  const offset=event.index+event[0].length;
  const key=event[1]?.replace(/^([123])\s+/,'$1').replace(/\s+/g,' ');
  const named=key&&titles.get(key);
  const first=firstNumber.exec(s.slice(offset,offset+110));
  if(!first){
   if(named&&!short.has(key)&&/^\s*(?:[,:.]|\bin\b|\bsays\b|\bwe\b|\bturn\b)/.test(s.slice(offset,offset+20))){
    book=named; chapter=singleChapter.has(book.slug)?1:null; until=offset+320;
   }
   continue;
  }
  if(named&&short.has(key)&&!(/^\s*\d{1,3}\s*[:.]\s*\d/.test(s.slice(offset,offset+18))||/^\s*chapter/.test(first[0])))continue;
  if(!named&&(!book||event.index>until))continue;
  if(named){book=named;chapter=null;}
  const verseOnly=/^v/i.test(event[2]||first[1]||'');
  const number=Number(first[2]);
  end=offset+first[0].length;
  let verse=null;
  if(verseOnly){
   if(singleChapter.has(book.slug))chapter=1;
   if(!chapter)continue;
   verse=number;
  }else{
   chapter=number;
   const second=verseNumber.exec(s.slice(end,end+110));
   if(second){
    verse=Number(second[1]);end+=second[0].length;
   }else if(singleChapter.has(book.slug)&&chapter>1){
    verse=chapter;chapter=1;
   }else if(named&&number>150&&!first[1]&&!first[3]){
    // Speech engines often collapse "John three sixteen" into "John 316".
    chapter=Math.floor(number/100);verse=number%100;
   }
  }
  if(!chapter||chapter>150){until=-1;continue;}
  for(;;){
   let last=null;
   if(verse!==null){
    const range=rangeRX.exec(s.slice(end,end+55));
    if(range){last=Number(range[1]);end+=range[0].length;}
   }
   add(verse,last);
   const more=nextRX.exec(s.slice(end,end+60));
   if(!more||verse===null&&!more[2]||/^\s*(?:years?|days?|times?|people|minutes?|hours?|things?|points?|reasons?|corinthians|john|peter|timothy|kings|samuel|chronicles|thessalonians)\b/.test(s.slice(end+more[0].length,end+more[0].length+20)))break;
   if(more[2]){chapter=Number(more[1]);verse=Number(more[2]);}else verse=Number(more[1]);
   end+=more[0].length;
  }
  until=end+2400;
 }
 return out;
}

export async function verifyReferences(refs,readBook){const out=[];const cache=new Map();for(const r of refs){try{if(!cache.has(r.slug))cache.set(r.slug,await readBook(r.slug));const chapter=cache.get(r.slug).chapters[r.chapter-1];if(!Array.isArray(chapter)||r.verse!==null&&(r.verse>chapter.length||typeof chapter[r.verse-1]!=='string')||r.verseEnd!==null&&r.verseEnd>chapter.length)continue;out.push({...r,excerpt:r.verse===null?chapter.slice(0,2).filter(x=>typeof x==='string').join(' '):chapter.slice(r.verse-1,r.verseEnd??r.verse).filter(x=>typeof x==='string').join(' ')});}catch{}}return out;}
export function localDate(d=new Date()){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
export function extractPoints(text){const lines=String(text).split(/(?<=[.!?])\s+|\n+/).map(x=>x.trim()).filter(x=>x.length>=35&&x.length<=450);const score=s=>/\b(remember|learn|means|faith|grace|love|pray|forgive|trust|hope|God|Jesus|Christ|Lord|therefore|we must|we need|application)\b/i.test(s)?2:1;return [...new Set(lines)].map((s,i)=>({s,i,score:score(s)})).sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,8).sort((a,b)=>a.i-b.i).map(x=>x.s);}
export function journalBody(s){return ['Service: '+s.date+' · '+s.title,'',summaryBody(s.summary),'', 'Detected Scripture (review against sermon):',...s.refs.map(r=>r.label+(r.matchType==='exact-quotation'?' (possible quotation; '+r.edition.toUpperCase()+')':'')+(r.excerpt?' — '+r.excerpt:'')),'','Extracted sermon excerpts (not an AI interpretation):',...s.points.map(x=>'• '+x),'','Personal reflection:',s.reflection||'','', 'Transcript is stored separately in Sermon Studio.'].join('\n').slice(0,20000);}
