// Only publisher-verified videos, with attribution. Do not strip or crop third-party players.
const obs={provider:'unfoldingWord',license:'CC BY-SA 4.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',credit:'Illustrations © Sweet Publishing. Unmodified publisher video.',type:'youtube',category:'Illustrated Bible story'};
export const catalog=Object.freeze([
{...obs,id:'creation',title:'The Creation',reference:'Genesis 1–2',slug:'genesis',chapter:1,verse:1,videoId:'E1JbBr4KBiI'},
{...obs,id:'exodus',title:'The Exodus',reference:'Exodus 12:33–15:21',slug:'exodus',chapter:12,verse:33,videoId:'ZE_AjcX3rvk'},
{...obs,id:'walk-water',title:'Jesus Walks on Water',reference:'Matthew 14:22–33',slug:'matthew',chapter:14,verse:22,videoId:'y0RYWZZw9Nc'},
{...obs,id:'stephen-philip',title:'Stephen and Philip',reference:'Acts 6–8',slug:'acts',chapter:6,verse:1,videoId:'UvNubKM0DTU'}
]);
export function readerURL(item,kind='read'){
 if(!/^[a-z0-9]+$/.test(item.slug)||!Number.isSafeInteger(item.chapter)||item.chapter<1||!Number.isSafeInteger(item.verse)||item.verse<1)throw Error('Invalid Scripture reference');
 if(kind==='journal')return '../index.html#/journal/new/'+item.slug+'/'+item.chapter+'/'+item.verse;
 return '../index.html#/read/'+item.slug+'/'+item.chapter+'?v='+item.verse;
}
export function embedURL(item){if(item.type!=='youtube'||!/^[A-Za-z0-9_-]{11}$/.test(item.videoId))throw Error('Invalid video');return 'https://www.youtube-nocookie.com/embed/'+item.videoId+'?playsinline=1&rel=0';}
export function validateLocal(item){
 if(!item||item.type!=='local'||!/^[-a-z0-9]+$/.test(item.id)||!/^[-a-z0-9]+\.mp4$/.test(item.file)||!item.title||!item.reference||!item.credit||!item.provider||!item.sourceUrl||!item.license||!item.licenseUrl||item.reviewed!==true)throw Error('Unapproved local media');
 for(const key of ['sourceUrl','licenseUrl'])if(new URL(item[key]).protocol!=='https:')throw Error('Invalid provenance URL');
 readerURL(item);return item;
}
