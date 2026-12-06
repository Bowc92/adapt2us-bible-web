export function speechGroups(verses,from=1,to=verses.length,max=320){const out=[];let g=null;for(let i=Math.max(1,from);i<=Math.min(to,verses.length);i++){const t=verses[i-1];if(typeof t!=='string'||!t.trim())continue;if(g&&g.text.length+t.length+1>max){out.push(g);g=null;}if(!g)g={text:t,start:i,end:i};else{g.text+=' '+t;g.end=i;}if(g.text.length>=max){out.push(g);g=null;}}if(g)out.push(g);return out;}
export function chooseVoice(voices,uri=''){const list=voices.filter(v=>/^en(?:[-_]|$)/i.test(v.lang));const score=v=>(/natural|enhanced|premium|neural/i.test(v.name)?20:0)+(/en[-_]us/i.test(v.lang)?5:0)+(v.localService?4:0)-(/compact|novelty|robot/i.test(v.name)?15:0);return list.find(v=>v.voiceURI===uri)||[...list].sort((a,b)=>score(b)-score(a))[0]||null;}
export function rate(v){v=Number(v);return Number.isFinite(v)&&v>=.65&&v<=1.75?v:1;}

// Exact selection takes precedence over chapter-only audio without verse timing.
export function initialAudioMode(verses,selected,recording){const n=Number(selected);return recording&&(!Number.isInteger(n)||n<=1||typeof verses[n-1]!=='string')?'recorded':'speech';}
export function verseSpeechGroups(verses,from=1,to=verses.length){return speechGroups(verses,from,to,1);}
export function listeningCheckpoint(value,label,edition,verses){if(!value||value.label!==label||value.edition!==edition)return null;if(value.mode==='speech'&&Number.isInteger(value.verse)&&typeof verses[value.verse-1]==='string'&&verses[value.verse-1].trim())return {mode:'speech',verse:value.verse};if(value.mode==='recorded'&&Number.isFinite(value.seconds)&&value.seconds>=0)return {mode:'recorded',seconds:value.seconds};return null;}

export function versePlaybackPlan(verses,from,single=false){const groups=verseSpeechGroups(verses,single?from:1,single?from:verses.length);const position=groups.findIndex(g=>g.start>=from);return {groups,position};}
