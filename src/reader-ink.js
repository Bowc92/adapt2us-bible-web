import {openDB,readState,writeState,uid} from './studio-model.js';
import {inkPath,brushStyle,BRUSHES,PALETTE,addSamples} from './ink-engine.js';
import {getInkPage,appendInk,removeInk,INK_Y} from './reader-ink-model.js';
const ns='http://www.w3.org/2000/svg',node=(name,text)=>{const n=document.createElement(name);if(text!==undefined)n.textContent=text;return n;};
export async function mountReaderInk(host,ref,label){
 if(host.dataset.mounted)return;host.dataset.mounted='true';host.replaceChildren();
 const toolbar=node('div');toolbar.className='ink-toolbar';const tools=node('div');tools.className='ink-tools';
 let tool='pen',drawing=false,active=null,db,rows=[],queue=Promise.resolve(),pending=0,raf=0,preview=null,undoStack=[],redoStack=[],dirty=false;
 const optimistic=new Map();
 const buttons=new Map();
 for(const [id,name] of [['pen','Pen'],['fountain','Fountain'],['pencil','Pencil'],['marker','Marker'],['highlight','Highlight'],['erase','Eraser']]){const b=node('button',name);b.type='button';b.className='btn';b.dataset.brush=id;b.onclick=()=>{tool=id;drawing=true;toggleMode();if(BRUSHES[id])width.value=String(BRUSHES[id].size);};tools.append(b);buttons.set(id,b);}
 const toggle=node('button','Enable pen');toggle.className='btn primary';toggle.setAttribute('aria-pressed','false');toggle.onclick=()=>{drawing=!drawing;toggleMode();};
 const pen=node('input');pen.type='color';pen.value='#26332d';pen.setAttribute('aria-label','Ink color');
 const width=node('input');width.type='range';width.min='1';width.max='50';width.value='6';width.setAttribute('aria-label','Pen width');
 const colors=node('div');colors.className='ink-colors';for(const color of PALETTE){const b=node('button');b.type='button';b.className='ink-color';b.style.setProperty('--ink-color',color);b.setAttribute('aria-label','Ink '+color);b.onclick=()=>{pen.value=color;};colors.append(b);}
 const undo=node('button','Undo'),redo=node('button','Redo');for(const b of [undo,redo]){b.className='btn';b.disabled=true;}
 const finger=node('input');finger.type='checkbox';finger.checked=true;const fingerLabel=node('label','Finger ink ');fingerLabel.append(finger);
 const actions=node('div');actions.className='ink-actions';actions.append(toggle,undo,redo,fingerLabel,pen,width);toolbar.append(tools,colors,actions);
 const status=node('p','Loading handwriting…');status.setAttribute('role','status');status.className='small muted';
 const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 900 500');svg.setAttribute('aria-label','Handwriting area for '+label);svg.classList.add('reader-ink');
 const paper=node('div');paper.className='ink-paper';const layer=document.createElementNS(ns,'g'),live=document.createElementNS(ns,'g');svg.append(layer,live);paper.append(svg);
 host.append(toolbar,status,paper);
 const studio=node('a','Open page in Creative Studio');studio.className='btn ghost';studio.hidden=true;host.append(studio);
 function toggleMode(){toggle.setAttribute('aria-pressed',String(drawing));toggle.textContent=drawing?'Scroll mode':'Enable pen';svg.classList.toggle('drawing',drawing);for(const [id,b] of buttons)b.setAttribute('aria-pressed',String(drawing&&id===tool));}
 toggleMode();
 function path(o,finished){const p=document.createElementNS(ns,'path');p.setAttribute('d',inkPath(o,finished));p.setAttribute('fill',o.color);p.setAttribute('opacity',brushStyle(o).opacity);p.setAttribute('transform','translate('+(o.x??0)+' '+((o.y??INK_Y)-INK_Y)+')');p.dataset.inkId=o.id;return p;}
 function paint(){const visible=new Map(rows.map(o=>[o.id,o]));for(const [id,o] of optimistic){if(o)visible.set(id,o);else visible.delete(id);}layer.replaceChildren(...[...visible.values()].map(o=>path(o,true)));}
 function paintLive(){raf=0;live.replaceChildren();if(active)live.append(path(active.stroke,false));}
 function schedule(){if(!raf)raf=requestAnimationFrame(paintLive);}
 function refresh(s){const p=getInkPage(s,ref);rows=p?.objects.filter(o=>o.readerInk&&['stroke','highlight'].includes(o.type))??[];studio.hidden=!p;if(p)studio.href='assets/studio.html?page='+encodeURIComponent(p.id);paint();}
 function controls(){undo.disabled=pending>0||!undoStack.length;redo.disabled=pending>0||!redoStack.length;}
 try{db=await openDB();refresh(await readState(db));status.textContent='Choose a pen. Your writing saves automatically to the journal.';}catch(e){status.textContent=e.message;toggle.disabled=true;for(const b of buttons.values())b.disabled=true;return;}
 function coord(e){const m=svg.getScreenCTM();if(!m)return null;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());return [Math.max(0,Math.min(900,p.x)),Math.max(0,Math.min(500,p.y)),e.pointerType==='pen'?Math.max(.05,Math.min(1,e.pressure||.5)):.5];}
 function commit(action,onSuccess){const {stroke,remove}=action;optimistic.set(stroke.id,remove?null:stroke);paint();pending++;controls();status.textContent='Saving…';
 queue=queue.then(async()=>{for(let tries=0;tries<3;tries++){try{const prior=await readState(db),expected=prior?.revision??0,next=remove?removeInk(prior,ref,stroke.id):appendInk(prior,ref,label,stroke);next.revision=expected+1;await writeState(db,next,expected);optimistic.delete(stroke.id);refresh(next);onSuccess?.();status.textContent='Saved to Journal → Creative pages';return;}catch(e){if(tries===2||!String(e.message).includes('Another studio tab'))throw e;}}}).catch(async e=>{optimistic.delete(stroke.id);status.textContent='Not saved: '+e.message;try{refresh(await readState(db));}catch{paint();}}).finally(()=>{pending--;controls();});
 }
 function edit(stroke,remove){commit({stroke,remove},()=>{undoStack.push({stroke,remove});redoStack=[];});}
 undo.onclick=()=>{const a=undoStack.at(-1);if(a)commit({stroke:a.stroke,remove:!a.remove},()=>{undoStack.pop();redoStack.push(a);});};
 redo.onclick=()=>{const a=redoStack.at(-1);if(a)commit(a,()=>{redoStack.pop();undoStack.push(a);});};
 svg.onpointerdown=e=>{if(!drawing||active||e.button!==0||!db||e.pointerType==='touch'&&!finger.checked)return;const at=coord(e);if(!at)return;e.preventDefault();
 if(tool==='erase'){const id=e.target.closest?.('[data-ink-id]')?.dataset.inkId;const o=optimistic.has(id)?optimistic.get(id):rows.find(o=>o.id===id);if(o)edit(o,true);return;}
 active={id:e.pointerId,stroke:{id:uid(),type:tool==='highlight'?'highlight':'stroke',brush:tool,pressureMode:e.pointerType==='pen'?'real':'simulated',color:pen.value,width:Number(width.value),x:0,y:INK_Y,points:[at],readerInk:true}};svg.setPointerCapture(e.pointerId);schedule();};
 svg.onpointermove=e=>{if(!active||active.id!==e.pointerId)return;e.preventDefault();addSamples(active.stroke.points,e,coord);schedule();};
 svg.onpointerup=e=>{if(!active||active.id!==e.pointerId)return;const stroke=active.stroke;addSamples(stroke.points,e,coord);active=null;live.replaceChildren();edit(stroke,false);};
 svg.onpointercancel=svg.onlostpointercapture=e=>{if(active?.id===e.pointerId){active=null;live.replaceChildren();}};
}
export async function renderCreativeJournal(host,bookName){
 host.replaceChildren(node('p','Loading creative pages…'));let db;
 try{db=await openDB();const s=await readState(db);if(!host.isConnected)return;host.replaceChildren();const pages=(s?.pages??[]).filter(p=>p.kind!=='cover');host.append(node('p',pages.length+' creative pages stored on this device. Handwriting and full Studio pages use the same local database.'));const list=node('div');list.className='list';host.append(list);for(const p of pages){const item=node('article');item.className='item';const b=s.bibles.find(b=>b.id===p.bible);item.append(node('strong',p.title),node('p',[p.folder,b?.edition?.toUpperCase(),p.objects.length+' objects'].filter(Boolean).join(' · ')));const a=node('a','Open page');a.className='btn';a.href='assets/studio.html?page='+encodeURIComponent(p.id);item.append(a);if(p.kind==='scripture'){const r=node('a','Read '+bookName(p.ref.slug)+' '+p.ref.chapter+':'+p.ref.first);r.className='ref-line';r.href='#/'+(b?.edition==='bsb'?'edition':'read')+'/'+p.ref.slug+'/'+p.ref.chapter+'?v='+p.ref.first+(p.id.startsWith('reader-ink-')?'&ink=1':'');item.append(r);}list.append(item);}if(!pages.length)host.append(node('p','Write or draw beside a verse to create your first page.'));}catch(e){host.replaceChildren(node('p','Creative journal unavailable: '+e.message));}finally{db?.close();}
}
