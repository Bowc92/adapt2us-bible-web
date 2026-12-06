import {fresh,uid,validate} from './studio-model.js';
export const INK_Y=1000;
export function inkPageId(ref){if(!['web','bsb'].includes(ref.edition)||! /^[a-z0-9]+$/.test(ref.slug)||!Number.isInteger(ref.chapter)||ref.chapter<1||ref.chapter>150||!Number.isInteger(ref.verse)||ref.verse<1||ref.verse>200)throw Error('Invalid Scripture address');return 'reader-ink-'+ref.edition+'-'+ref.slug+'-'+ref.chapter+'-'+ref.verse;}
export function getInkPage(state,ref){return state?.pages.find(p=>p.id===inkPageId(ref))??null;}
export function appendInk(state,ref,label,stroke){
 const s=state??fresh(),id=inkPageId(ref);let p=getInkPage(s,ref);
 if(!p){let b=s.bibles.find(b=>b.edition===ref.edition);if(!b){b={id:uid(),name:ref.edition.toUpperCase()+' Bible',edition:ref.edition,cover:'#416d60',paper:'cream',font:'Georgia',ink:'#26332d'};s.bibles.push(b);}
 p={id,bible:b.id,title:label.slice(0,120),folder:'Handwritten notes',kind:'scripture',ref:{slug:ref.slug,chapter:ref.chapter,first:ref.verse,last:ref.verse},paper:'white',ruling:'lines',compare:false,objects:[]};s.pages.push(p);}
 if(p.kind!=='scripture'||p.ref?.slug!==ref.slug||p.ref.chapter!==ref.chapter||p.ref.first!==ref.verse||p.ref.last!==ref.verse||s.bibles.find(b=>b.id===p.bible)?.edition!==ref.edition)throw Error('Handwriting page address changed. Open the Creative Studio to review.');
 if(!p.objects.some(o=>o.id===stroke.id))p.objects.push({...stroke,type:stroke.type==='highlight'?'highlight':'stroke',x:stroke.x??0,y:stroke.y??INK_Y,readerInk:true});
 return validate(s);
}
export function removeInk(state,ref,id){const p=getInkPage(state,ref);if(p)p.objects=p.objects.filter(o=>o.id!==id||!o.readerInk);return validate(state);}
