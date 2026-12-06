import {uid,fresh,validate,clone} from './studio-model.js';
// One shared studio page per edition and verse, with a blank writing area below its title.
export function findInkPage(s,ref){if(!s)return null;return s.pages.find(p=>p.kind==='blank'&&p.folder==='Handwritten verses'&&p.ref?.slug===ref.slug&&p.ref.chapter===ref.chapter&&p.ref.first===ref.verse&&p.ref.last===ref.verse&&s.bibles.some(b=>b.id===p.bible&&b.edition===ref.edition))??null;}
export function mutateInk(input,ref,label,op){
 const s=clone(input??fresh());let p=findInkPage(s,ref);
 if(!p){if(op.type!=='add')throw Error('No handwritten page yet');let b=s.bibles.find(b=>b.id===s.activeBible&&b.edition===ref.edition)??s.bibles.find(b=>b.edition===ref.edition);if(!b){b={id:uid(),name:ref.edition.toUpperCase()+' Bible',edition:ref.edition,cover:'#416d60',paper:'cream',font:'Georgia',ink:'#26332d'};s.bibles.push(b);}p={id:uid(),bible:b.id,title:label,folder:'Handwritten verses',kind:'blank',ref:{slug:ref.slug,chapter:ref.chapter,first:ref.verse,last:ref.verse},paper:'white',ruling:'none',compare:false,objects:[]};s.pages.push(p);}
 if(op.type==='add'){if(!p.objects.some(o=>o.id===op.object.id))p.objects.push(clone(op.object));}
 else if(op.type==='remove'){p.objects=p.objects.filter(o=>o.id!==op.id);}
 else throw Error('Invalid ink operation');
 s.revision=(input?.revision??0)+1;return {state:validate(s),pageId:p.id};
}
