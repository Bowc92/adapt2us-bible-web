import {openDB,readState} from './studio-model.js';
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const link=(text,href,cls='btn')=>{const n=el('a',text);n.href=href;n.className=cls;return n;};
export async function mountLibraryHub(host,lastRead){
 let db;try{db=await openDB();const s=await readState(db);if(!host.isConnected)return;host.replaceChildren();
 const top=el('div');top.className='hub-head';top.append(el('h2','My Bible shelf'),link('+ Bible','assets/studio.html?action=new-bible','btn ghost'));host.append(top);
 const shelf=el('div');shelf.className='bible-shelf';
 for(const b of s?.bibles??[]){const card=el('article');card.className='shelf-book';const cover=el('a',b.name);cover.className='book-cover';cover.style.setProperty('--cover',b.cover);cover.href='assets/studio.html?bible='+encodeURIComponent(b.id);const ed=el('small',b.edition.toUpperCase());cover.append(ed);const slug=lastRead?.slug||'john',chapter=lastRead?.chapter||1,verse=lastRead?.verse||1;card.append(cover,link('Read','#/'+(b.edition==='bsb'?'edition':'read')+'/'+slug+'/'+chapter+'?v='+verse,'btn ghost'));shelf.append(card);}
 if(!s?.bibles?.length){shelf.append(link('Start your personal Bible','assets/studio.html','shelf-start'));}
 host.append(shelf);const head=el('div');head.className='hub-head';head.append(el('h2','Study paths'),link('+ Path','assets/studio.html?action=new-path','btn ghost'));host.append(head);
 const list=el('div');list.className='path-list';
 for(const p of s?.paths??[]){const done=p.days.filter(d=>d.done).length,day=p.days.findIndex(d=>!d.done),card=el('article');card.className='panel';const progress=el('progress');progress.max=p.days.length;progress.value=done;card.append(el('strong',p.name),el('p',done+' / '+p.days.length+' days complete'),progress,link(day<0?'Review path':'Continue day '+(day+1),'assets/studio.html?path='+encodeURIComponent(p.id)));list.append(card);}
 if(!s?.paths?.length)list.append(el('p','Start a chapter-by-chapter or themed study path.'));host.append(list);
 }catch(e){if(host.isConnected)host.replaceChildren(el('p','Local shelf unavailable: '+e.message));}finally{db?.close();}
}
