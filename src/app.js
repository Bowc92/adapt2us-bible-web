import {account} from './account-client.js';
import {mountPins,bindPanel,organizeStudy} from './workspace-ui.js';
import {mountLibraryHub} from './library-hub.js';
import {wordPreview,referencePreview,bindAutoScroll,strongNumber} from './context-study.js';
import {mountReaderInk,renderCreativeJournal} from './reader-ink.js';
import {renderMarkJournal,journalSections,notesInSection} from './journal-marks.js';
import {BOOKS, BOOK_BY_SLUG, bookName} from './books.js';
import {passageEvidence} from './study.js';
import {audioUrl,AUDIO_ROOT} from './audio.js';
import {mergeSnapshots} from './merge.js';
import {occursOn,occurrences,shiftDate,normalizeSchedule,validDate} from './calendar.js';
import {parseReference, formatReference, verseKey} from './reference.js';
import {
  load, save, initial, normalize, cryptoId, toggleHighlight, isBookmarked, toggleBookmark,
  notesForVerse, addPrayer, togglePrayer, cleanTags, PRAYER_CATEGORIES, deviceBackup, restoreDeviceBackup, eraseDeviceData, calendarICS, HIGHLIGHT_COLORS, THEMES, STORAGE_KEY,
} from './store.js';
import {ANNOTATION_COLORS, createSpanAnnotation, createRangeAnnotations, annotationSegments} from './annotations.js';
import {scheduleNativeReminders, clearNativeReminders, nativeNotificationPlugin} from './native-reminders.js';
import {encryptSnapshot, decryptSnapshot, syncEndpoint, syncRequest} from './sync.js';
import {loadIndex, loadChapter, loadAll, searchCorpus, loadEdition, loadEditionBook, identifierOccurrences} from './corpus.js';

const $ = sel => document.querySelector(sel);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

let state;
let corpusIndex = null;
let current = {slug: null, chapter: null, verses: []};
let searchState = {query: '', results: [], loading: false};
let speaking = null;
let toastTimer;

/* ---------------------------------------------------------------- boot */

const loaded = load();
state = loaded.state;
applyPrefs();

// Offline install only works where the app is served from its own origin (the PWA build).
// Single-file previews load Scripture from a public bundle and skip the service worker.
const offlineStatus=document.getElementById('offline-status');
function setOfflineStatus(message){if(offlineStatus)offlineStatus.textContent=message;}
if(globalThis.Capacitor?.isNativePlatform?.() || globalThis.__TAURI_INTERNALS__){
  setOfflineStatus('Local Scripture bundled');
}else if ('serviceWorker' in navigator && globalThis.isSecureContext && !globalThis.__A2U_BUNDLE__) {
  setOfflineStatus('Preparing offline study…');
  window.addEventListener('load',async()=>{
    try{
      const registration=await navigator.serviceWorker.register('sw.js',{updateViaCache:'none'});registration.update().catch(()=>{});
      function check(){
        const worker=registration.active;
        if(worker?.state==='activated'&&!registration.installing&&!registration.waiting){setOfflineStatus('Offline resources installed');return;}
        setOfflineStatus('Preparing offline study…');
      }
      const observe=worker=>worker?.addEventListener('statechange',()=>{
        if(worker.state==='redundant'&&!registration.active)setOfflineStatus('Offline setup failed; retry online');
        else check();
      });
      registration.addEventListener('updatefound',()=>{check();observe(registration.installing);});
      observe(registration.installing);observe(registration.waiting);navigator.serviceWorker.addEventListener('controllerchange',check);check();
    }catch{setOfflineStatus('Offline installation unavailable');}
  },{once:true});
}else setOfflineStatus('Online preview · HTTPS required for offline install');

window.addEventListener('hashchange', route);
window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY){const next=load();if(!next.warning){state=next.state;applyPrefs();if(location.hash==='#/journal')route();}}});
if (loaded.warning) toast(loaded.warning, 6000);

function persist() {
  const res = save(state);
  if (!res.ok) toast(res.error, 6000);
}

document.getElementById('appearance-open')?.addEventListener('click',()=>{const d=document.getElementById('appearance-dialog');for(const b of d.querySelectorAll('[data-look]'))b.setAttribute('aria-pressed',String(b.dataset.look===state.prefs.theme));d.showModal();});
document.getElementById('appearance-dialog')?.addEventListener('click',e=>{const b=e.target.closest('[data-look]');if(!b||!THEMES.includes(b.dataset.look))return;state.prefs.theme=b.dataset.look;applyPrefs();persist();for(const x of e.currentTarget.querySelectorAll('[data-look]'))x.setAttribute('aria-pressed',String(x===b));});
function applyPrefs() {
  const {theme, font, size, lineHeight} = state.prefs;
  document.documentElement.style.setProperty('--reading-margin',String(state.prefs.margin??0)+'px');
  document.documentElement.style.setProperty('--verse-spacing',String(state.prefs.verseSpacing??0)+'px');
  document.documentElement.dataset.blockVerses=String((state.prefs.verseSpacing??0)>0);
  let larger=false;try{larger=JSON.parse(localStorage.getItem('adapt2us-adapt-v1')??'{}').largerText===true;}catch{}
  document.documentElement.dataset.largerText=String(larger);
  document.documentElement.dataset.theme = theme;
  document.body.dataset.font = font;
  document.documentElement.style.setProperty('--reading-size', `${larger?Math.max(size,24):size}px`);
  document.documentElement.style.setProperty('--reading-line', String(lineHeight));
  document.querySelector('meta[name="theme-color"]').setAttribute('content',
    ({day:'#f7f9fc',sepia:'#f5ecdb',sanctuary:'#f7f1e5',garden:'#eaf0e7',lavender:'#f4edf9',midnight:'#151529',night:'#071634'})[theme]||'#071634');
}

function toast(message, ms = 2600) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/* ---------------------------------------------------------------- routing */

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, queryString] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(part=>{try{return decodeURIComponent(part);}catch{return part;}});
  const query = Object.fromEntries(new URLSearchParams(queryString ?? ''));
  return {name: parts[0] ?? 'home', parts: parts.slice(1), query};
}

const TAB_FOR = {home: 'home', edition: 'read', read: 'read', library: 'read', search: 'read', understand: 'read', journal: 'journal', pray: 'pray', more: 'more', settings: 'more', customize: 'more', saved: 'more', calendar: 'pray', profile: 'more', bookmarks: 'more', about: 'more'};

async function route() {
  const r = parseHash();
  if(r.name!=='customize')customizationBaseline=null;
  if (prayerTimer && r.name !== 'pray') { clearInterval(prayerTimer); prayerTimer = null; }
  stopSpeaking();
  const tab = TAB_FOR[r.name] ?? 'home';
  document.querySelectorAll('[data-tab]').forEach(a => {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  view.querySelector('#docked-study')?.dispatchEvent(new Event('workspace-dispose'));
  view.className = '';
  document.body.dataset.route=r.name;
  const priorSheet=$('#sheet');priorSheet.hidden=true;priorSheet.innerHTML='';priorSheet.onclick=null;
  try {
    if (r.name === 'home') await renderHome();
    else if (r.name === 'read') await renderReader(r);
    else if (r.name === 'edition') await renderAlternateEdition(r);
    else if (r.name === 'library') await renderLibrary(r);
    else if (r.name === 'search') renderSearch(r);
    else if (r.name === 'journal') renderJournal(r);
    else if (r.name === 'pray') renderPray();
    else if (r.name === 'more') renderMore();
    else if (r.name === 'understand') await renderUnderstand(r);
    else if (r.name === 'customize') renderCustomize();
    else if (r.name === 'saved') await renderSaved(r);
    else if (r.name === 'calendar') renderCalendar(r);
    else if (r.name === 'profile') renderProfile();
    else if (r.name === 'settings') renderSettings();
    else if (r.name === 'sync') renderSync();
    else if (r.name === 'bookmarks') await renderBookmarks();
    else if (r.name === 'about') renderAbout();
    else view.innerHTML = notFound();
  } catch (err) {
    view.innerHTML = `<h1>Something went wrong</h1><p class="muted">${esc(err.message)}</p>
      <a class="btn" href="#/home">Back home</a>`;
  }
  if(!['read','edition'].includes(r.name))window.scrollTo({top: 0});
}

const notFound = () => `<h1>Not found</h1><p class="muted">That page does not exist.</p><a class="btn" href="#/home">Back home</a>`;

/* ---------------------------------------------------------------- home */

const icon = {
  read: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5c3-1 5.5-.8 8 .8 2.5-1.6 5-1.8 8-.8v13c-3-1-5.5-.8-8 .8-2.5-1.6-5-1.8-8-.8z"/><path d="M12 6.3v13"/></svg>',
  listen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2.5" y="13" width="4.5" height="7" rx="2"/><rect x="17" y="13" width="4.5" height="7" rx="2"/></svg>',
  pray: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v17M7.5 8h9"/><path d="M6 20.5h12"/></svg>',
  journal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h9l4 4V20.5H6z"/><path d="M9 9h6M9 13h6M9 17h4"/></svg>',
};

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Still awake';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

async function renderHome() {
 const last=state.lastRead,ref=last?bookName(last.slug)+' '+last.chapter+(last.verse?':'+last.verse:''):'John 1';
 const href=last?'#/read/'+last.slug+'/'+last.chapter+(last.verse?'?v='+last.verse:''):'#/read/john/1';
 view.className='home-layout';view.innerHTML=
 '<section class="home-welcome"><div><p class="eyebrow">'+esc(greeting())+' · YOUR PERSONAL BIBLE</p><h1>Rooted in the Word.</h1><p class="lede">Make room for Scripture, reflection and prayer.</p></div><button class="btn ghost" id="home-appearance" aria-label="Change appearance">Appearance</button></section>'+
 '<section class="home-feature-grid"><a class="resume-book" href="'+href+'"><div class="resume-decoration" aria-hidden="true"><svg viewBox="0 0 180 200"><path d="M90 35v112M48 75h84" stroke="currentColor" stroke-width="3" fill="none"/><path d="M20 23h140v154H20zM28 31h124v138H28z" stroke="currentColor" fill="none"/><circle cx="90" cy="90" r="62" stroke="currentColor" fill="none" opacity=".35"/></svg></div><div><p class="eyebrow">PICK UP WHERE YOU LEFT OFF</p><h2>'+esc(ref)+'</h2><p>Your next moment with Scripture.</p><span class="resume-action">Continue reading <span aria-hidden="true">→</span></span></div></a>'+
 '<div class="daily-card" id="votd"><p class="eyebrow">VERSE OF THE DAY</p><p>Loading Scripture…</p></div></section>'+
 '<section id="my-tools" class="quick-pins"></section><section class="home-actions"><div class="hub-head"><h2>Make it yours</h2><a class="ref-line" href="#/more">All tools</a></div><div class="action-grid">'+
 [['#/read','Read','Open Scripture',icon.read,'read'],['assets/word-study.html','Study','Hebrew & Greek',icon.read,'study'],['#/journal','Journal','Notes & highlights',icon.journal,'journal'],['assets/studio.html','Create','Pens & artwork',icon.journal,'create'],['assets/sermon.html','Church','Sermon & fellowship',icon.listen,'church'],['#/pray','Pray','Your prayer life',icon.pray,'pray']].map(([url,title,desc,svg,kind])=>'<a class="action-tile" data-kind="'+kind+'" href="'+url+'"><span class="action-symbol">'+svg+'</span><strong>'+title+'</strong><small>'+desc+'</small></a>').join('')+'</div></section>'+
 '<section class="home-bottom"><div class="library-hub" id="library-hub"><p class="muted">Loading your Bible shelf…</p></div><div class="home-activity"><h2>Your quiet moments</h2><div class="activity-grid">'+[['Journal',state.notes.length,'#/journal'],['Highlights',Object.keys(state.highlights).length,'#/journal?section=__marks'],['Bookmarks',state.bookmarks.length,'#/bookmarks'],['Prayers',state.prayers.filter(p=>!p.answered).length,'#/pray']].map(([title,count,url])=>'<a class="activity-tile" href="'+url+'"><strong>'+count+'</strong><span>'+title+'</span></a>').join('')+'</div><p class="small muted">Your notes and marks stay on this device until you explicitly share or export them.</p></div></section>';
 document.getElementById('home-appearance').onclick=()=>document.getElementById('appearance-open').click();mountLibraryHub(document.getElementById('library-hub'),last);mountPins(document.getElementById('my-tools'));
 try{corpusIndex??=await loadIndex();const {slug,chapter,verse}=verseOfTheDay(corpusIndex),{verses}=await loadChapter(slug,chapter),el=document.getElementById('votd');if(!el)return;el.innerHTML='<p class="eyebrow">VERSE OF THE DAY</p><p class="daily-verse">'+esc(verses[verse-1])+'</p><a class="ref-line" href="#/read/'+slug+'/'+chapter+'?v='+verse+'">'+esc(formatReference({slug,chapter,verse}))+' · WEB <span aria-hidden="true">→</span></a>';}catch{}
}

function verseOfTheDay(index) {
  const day = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
  const book = index.books[(day * 7) % index.books.length];
  const chapter = (day % book.chapters) + 1;
  const verseCount = book.verseCounts[chapter - 1];
  const verse = ((day * 3) % verseCount) + 1;
  return {slug: book.slug, chapter, verse};
}

/* ---------------------------------------------------------------- reader */

function renderAnnotatedVerse(text,ref){
 return annotationSegments(text,state.annotations??[],ref).map(s=>{
   const style=[s.foreground?'color:'+s.foreground:'',s.background?'background-color:'+s.background:''].filter(Boolean).join(';');
   return style?'<span style="'+style+'">'+esc(s.text)+'</span>':esc(s.text);
 }).join('');
}
function renderAnnotationEditor(ref,text){
 const sheet=$('#sheet');sheet.onclick=null;sheet.hidden=false;
 const colorOptions='<option value="">None</option>'+ANNOTATION_COLORS.map(c=>'<option value="'+c+'">'+c+'</option>').join('');
 const existing=(state.annotations??[]).filter(a=>a.edition===ref.edition&&a.slug===ref.slug&&a.chapter===ref.chapter&&a.verse===ref.verse);
 sheet.innerHTML='<div class="sheet-card" role="dialog" aria-modal="true" aria-label="Word annotation"><div class="sheet-head"><h2>Word or phrase annotation · '+esc(ref.edition.toUpperCase())+'</h2><button class="btn" data-annotation-close>Close</button></div><p class="small muted">Select the exact words in the read-only text below. Your selection is tied to this translation and the exact source text.</p><textarea id="annotation-text" rows="5" readonly aria-label="Select passage text">'+esc(text)+'</textarea><form id="annotation-form" class="stack"><label>Text color<select name="foreground">'+colorOptions+'</select></label><label>Background color<select name="background">'+colorOptions+'</select></label><label>Category<input name="category" maxlength="80"></label><button class="btn primary" type="submit">Save selected words</button></form><div class="list">'+existing.map(a=>'<div class="item"><p>'+esc(a.quote)+'</p><button class="btn danger" data-remove-span="'+esc(a.id)+'">Remove mark</button></div>').join('')+'</div><button class="btn ghost" data-annotation-undo>Undo last change in this editor</button><p role="status"></p></div>';
 const output=sheet.querySelector('[role="status"]'),field=sheet.querySelector('#annotation-text');let start=0,end=0,undo=null;
 const capture=()=>{start=field.selectionStart;end=field.selectionEnd;};for(const event of ['select','keyup','mouseup','touchend','blur'])field.addEventListener(event,capture);
 const close=()=>{sheet.hidden=true;sheet.innerHTML='';route();};
 sheet.querySelector('[data-annotation-close]').onclick=close;
 sheet.querySelector('#annotation-form').onsubmit=ev=>{ev.preventDefault();try{const f=new FormData(ev.target);const row=createSpanAnnotation(ref,text,start,end,f.get('foreground'),f.get('background'),f.get('category'),cryptoId());undo=[...(state.annotations??[])];state.annotations=[...undo,row];persist();output.textContent='Saved. Close to see the annotation.';}catch(e){output.textContent=e.message;}};
 sheet.querySelectorAll('[data-remove-span]').forEach(b=>b.onclick=()=>{undo=[...(state.annotations??[])];state.annotations=undo.filter(a=>a.id!==b.dataset.removeSpan);persist();b.disabled=true;output.textContent='Removed.';});
 sheet.querySelector('[data-annotation-undo]').onclick=()=>{if(undo){state.annotations=undo;undo=null;persist();output.textContent='Last change undone.';}};
 field.focus();
}
function renderRangeEditor(ref,verses,first){
 const sheet=$('#sheet');sheet.onclick=null;sheet.hidden=false;const options='<option value="">None</option>'+ANNOTATION_COLORS.map(c=>'<option value="'+c+'">'+c+'</option>').join('');sheet.innerHTML='<div class="sheet-card" role="dialog" aria-modal="true" aria-label="Annotate verse range"><h2>Annotate verse range</h2><form class="stack"><label>First verse<input type="number" name="first" min="1" max="'+verses.length+'" value="'+first+'" required></label><label>Last verse<input type="number" name="last" min="1" max="'+verses.length+'" value="'+first+'" required></label><label>Text color<select name="foreground">'+options+'</select></label><label>Background<select name="background">'+options+'</select></label><label>Category<input name="category" maxlength="80"></label><button class="btn primary">Apply range</button></form><button class="btn" data-undo>Undo</button><button class="btn" data-close>Close</button><p role="status"></p></div>';let undo=null;const out=sheet.querySelector('[role=status]');sheet.querySelector('form').onsubmit=ev=>{ev.preventDefault();try{const f=new FormData(ev.target),rows=createRangeAnnotations(ref,verses,Number(f.get('first')),Number(f.get('last')),f.get('foreground'),f.get('background'),f.get('category'),cryptoId);if(state.annotations.length+rows.length>5000)throw Error('Annotation limit reached.');undo=[...state.annotations];state.annotations.push(...rows);persist();out.textContent='Saved '+rows.length+' verse marks.';}catch(e){out.textContent=e.message;}};sheet.querySelector('[data-undo]').onclick=()=>{if(undo){state.annotations=undo;undo=null;persist();out.textContent='Range change undone.';}};sheet.querySelector('[data-close]').onclick=()=>{sheet.hidden=true;sheet.innerHTML='';route();};
}
function renderDockedStudy(slug,chapter,verse,verses,mode='study',edition='web'){
 const aside=view.querySelector('aside');if(!aside)return;const previous=aside.querySelector('#docked-study');if(previous?.querySelector('textarea[name=body]')?.value.trim()&&!confirm('Move to another verse? Your current reflection draft stays in this session.'))return;previous?.dispatchEvent(new Event('workspace-dispose'));previous?.remove();
 const panel=document.createElement('section');panel.id='docked-study';panel.className='panel';const text=verses[verse-1],label=formatReference({slug,chapter,verse});
 panel.innerHTML='<div class="verse-workspace-head"><h2>Verse workspace</h2><button class="btn" data-close-dock>Done</button></div><div class="verse-step"><button class="btn ghost" data-verse-step="-1">‹ Previous verse</button><button class="btn ghost" data-verse-step="1">Next verse ›</button></div><p class="ref-line">'+esc(label)+'</p><p>'+esc(text)+'</p><div class="row"><button class="btn" data-mode="study">Study</button><button class="btn" data-mode="note">Journal</button><button class="btn" data-mode="ink">Handwrite</button></div><div data-study-area></div><div data-ink-area hidden></div><div data-note-area hidden><form class="stack"><label>Notebook<input name="notebook" maxlength="80" list="note-sections" value="Bible Study"></label><datalist id="note-sections">'+journalSections(state.notes).map(n=>'<option value="'+esc(n)+'"></option>').join('')+'</datalist><label>Reflection<textarea name="body" required maxlength="20000"></textarea></label><button class="btn primary">Save reflection</button><p role="status"></p></form><div data-linked-notes></div></div>';
 aside.prepend(panel);const cleanup=bindPanel(panel);panel.addEventListener('workspace-dispose',()=>cleanup?.(),{once:true});const study=panel.querySelector('[data-study-area]'),note=panel.querySelector('[data-note-area]'),form=note.querySelector('form');const draftKey='adapt2us-verse-draft:'+edition+':'+slug+':'+chapter+':'+verse;try{const draft=JSON.parse(sessionStorage.getItem(draftKey)||'null');if(draft&&typeof draft.body==='string'){form.elements.body.value=draft.body.slice(0,20000);form.elements.notebook.value=String(draft.notebook||'Bible Study').slice(0,80);form.querySelector('[role=status]').textContent='Restored unsaved session draft';}}catch{}form.addEventListener('input',()=>{try{if(form.elements.body.value.trim())sessionStorage.setItem(draftKey,JSON.stringify({body:form.elements.body.value.slice(0,20000),notebook:form.elements.notebook.value.slice(0,80)}));else sessionStorage.removeItem(draftKey);}catch{}});const refreshNotes=()=>{note.querySelector('[data-linked-notes]').innerHTML=notesForVerse(state,slug,chapter,verse).filter(n=>(n.ref?.edition||'web')===edition).map(n=>'<article class="item"><strong>'+esc(n.title||'Reflection')+'</strong><p>'+esc(n.body)+'</p></article>').join('');};refreshNotes();
 const setMode=m=>{study.hidden=m!=='study';note.hidden=m!=='note';const ink=panel.querySelector('[data-ink-area]');ink.hidden=m!=='ink';if(m==='ink')mountReaderInk(ink,{edition,slug,chapter,verse},label);for(const b of panel.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===m));};setMode(mode);panel.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;setMode(mode);});for(const b of panel.querySelectorAll('[data-verse-step]')){const step=Number(b.dataset.verseStep);let target=verse+step;while(target>=1&&target<=verses.length&&typeof verses[target-1]!=='string')target+=step;b.disabled=target<1||target>verses.length;b.onclick=()=>{if(!b.disabled)renderDockedStudy(slug,chapter,target,verses,mode,edition);};}
 panel.querySelector('[data-close-dock]').onclick=()=>{if(form.elements.body.value.trim()&&!confirm('Close this workspace? Your reflection draft stays in this session.'))return;cleanup?.();panel.remove();};
 form.onsubmit=e=>{e.preventDefault();const body=form.elements.body.value.trim();if(!body)return;const now=new Date().toISOString(),n={id:cryptoId(),title:label,body,ref:{edition,slug,chapter,verse,label},notebook:form.elements.notebook.value.trim()||'Bible Study',tags:[],createdAt:now,updatedAt:now};state.notes.unshift(n);const result=save(state);if(!result.ok){state.notes.shift();form.querySelector('[role=status]').textContent=result.error;return;}form.elements.body.value='';try{sessionStorage.removeItem(draftKey);}catch{}form.querySelector('[role=status]').textContent='Saved to '+n.notebook;refreshNotes();};
 const section=(title)=>{const d=document.createElement('details');const s=document.createElement('summary');s.textContent=title;const out=document.createElement('div');out.className='study-detail';out.textContent='Loading…';d.append(s,out);study.append(d);return out;};
 const json=async path=>{const r=await fetch(path);if(!r.ok)throw Error('Not installed');return r.json();};
 const load=(out,promise,render)=>promise.then(data=>{if(out.isConnected)render(data,out);}).catch(()=>{if(out.isConnected)out.textContent='Resource unavailable at this passage.';});
 const other=edition==='bsb'?'web':'bsb';const alt=section('Compare translation · '+other.toUpperCase());load(alt,loadEditionBook(slug,other),(b,o)=>o.textContent=b.chapters?.[chapter-1]?.[verse-1]||'No text at this numbered address.');
 const preview=document.createElement('div');preview.className='context-preview';preview.setAttribute('aria-live','polite');const cross=section('Related Scripture');cross.parentElement.append(preview);load(cross,json('data/study/crossrefs/'+slug+'.json'),(d,o)=>{o.replaceChildren();for(const raw of d[chapter+'.'+verse]??[]){const t=Array.isArray(raw)?{slug:BOOKS[raw[0]]?.slug,chapter:raw[1],verse:raw[2]}:raw.target;if(!t||!BOOK_BY_SLUG.has(t.slug)||!Number.isInteger(t.chapter)||!Number.isInteger(t.verse))continue;const link=document.createElement('button');link.className='btn ghost';link.textContent=bookName(t.slug)+' '+t.chapter+':'+t.verse;link.onclick=()=>referencePreview(preview,t,{bookName,loadEditionBook});o.append(link);}if(!o.children.length)o.textContent='No matching references.';});
 const dictionary=document.createElement('div');dictionary.className='context-preview';dictionary.setAttribute('aria-live','polite');const lex=section('Original-language words · Strong’s');lex.parentElement.append(dictionary);load(lex,json('data/study/concordance/'+slug+'.json'),(d,o)=>{o.replaceChildren();for(const w of d[chapter+'.'+verse]??[]){if(!Array.isArray(w)||!(/^[GH]\d{1,5}$/.test(w[0])))continue;const link=document.createElement('button');link.className='btn ghost';link.textContent=w[1]+' · '+w[0];link.onclick=()=>wordPreview(dictionary,w[0]);o.append(link);}if(!o.children.length)o.textContent='No tagged words at this address.';});
 const comm=section('Matthew Henry commentary');load(comm,json('data/study/commentary/'+slug+'.json'),(d,o)=>{const entries=d.filter(e=>(e.c1===chapter&&e.c2===chapter&&e.v1===0&&e.v2===0)||((chapter>e.c1||chapter===e.c1&&verse>=e.v1)&&(chapter<e.c2||chapter===e.c2&&verse<=e.v2)));o.textContent=entries.map(e=>e.text).join('\n\n')||'No commentary at this address.';});
 const original=section('Hebrew / Greek interlinear');load(original,json('data/study/interlinear/'+slug+'.manifest.json').then(m=>{const name=m.chapters?.[chapter];if(name!==slug+'-'+chapter+'.json')throw Error('Unavailable');return json('data/study/interlinear/'+name);}), (d,o)=>{o.replaceChildren();for(const w of d[chapter+'.'+verse]??[]){const p=document.createElement('div');p.className='original-word';const label=document.createElement('strong');label.textContent=w[1]||'';const meaning=document.createElement('span');meaning.textContent=[w[2],w[3],w[5]].filter(Boolean).join(' · ');p.append(label,meaning);for(const raw of String(w[4]||'').match(/[GH]\d{1,5}/g)||[]){const id=strongNumber(raw);if(!id)continue;const btn=document.createElement('button');btn.className='btn ghost';btn.textContent=id;const detail=document.createElement('div');detail.className='context-preview';btn.onclick=()=>wordPreview(detail,id);p.append(btn,detail);}o.append(p);}if(!o.children.length)o.textContent='No source words at this address.';});
 const footer=document.createElement('p');footer.className='small muted';footer.textContent='Source addresses may differ between translations. OpenBible.info cross-references; STEPBible.org / Tyndale House Cambridge CC BY 4.0; Matthew Henry public-domain commentary. Commentary is interpretation, not Scripture.';study.append(footer);organizeStudy(study);
 panel.querySelector('[data-close-dock]').focus({preventScroll:true});
}
async function renderAlternateEdition(r){
 const slug=r.parts[0],chapter=Number(r.parts[1]);const requestHash=location.hash;
 if(!BOOK_BY_SLUG.has(slug)||!Number.isInteger(chapter)||chapter<1)throw Error('Unknown passage');
 const book=await loadEditionBook(slug,'bsb'),verses=book.chapters[chapter-1];
 if(location.hash!==requestHash)return;
 if(!verses)throw Error('Chapter not available in BSB');
 let selected=Number(r.query.v)||1;if(typeof verses[selected-1]!=='string')selected=verses.findIndex(v=>typeof v==='string')+1;
 view.className='grid';
 view.innerHTML='<section><div class="reader-head"><div><p class="eyebrow">Berean Standard Bible</p><h1>'+esc(book.name+' '+chapter)+'</h1></div><div class="reader-nav"><button class="btn" id="bsb-pick">Choose passage / translation</button></div></div><div class="reader-quick"><button class="btn" data-bsb-mode="study">Study</button><button class="btn" data-bsb-mode="note">Note</button><button class="btn" data-bsb-mode="ink">Pen</button><button class="btn" id="bsb-compare" aria-pressed="false">Compare</button><button class="btn" id="bsb-autoscroll" aria-pressed="false">Auto-scroll</button><button class="btn" id="bsb-listen">Listen</button><button class="btn" id="bsb-stop">Stop</button></div><label class="scroll-speed">Scroll speed <input type="range" id="bsb-speed" min="8" max="100" value="25"></label><p id="bsb-status" class="small muted" role="status">Tap a verse to select it.</p><article class="passage" id="passage">'+verses.map((v,i)=>typeof v==='string'?'<span class="v bsb-verse" role="button" tabindex="0" data-bsb="'+(i+1)+'"><sup class="vn">'+(i+1)+'</sup> '+renderAnnotatedVerse(v,{edition:'bsb',slug,chapter,verse:i+1})+' </span>':'').join('')+'</article><div class="row"><button class="btn" id="bsb-annotate">Annotate words</button><button class="btn" id="bsb-range">Annotate range</button><a class="btn" href="assets/studio.html?slug='+slug+'&amp;chapter='+chapter+'&amp;edition=bsb">Creative chapter page</a></div><div class="row chapter-footer">'+(chapter>1?'<a class="btn" href="#/edition/'+slug+'/'+(chapter-1)+'">Previous chapter</a>':'')+(chapter<book.chapters.length?'<a class="btn" href="#/edition/'+slug+'/'+(chapter+1)+'">Next chapter</a>':'')+'</div><p class="small muted">BSB public domain. Annotations and notes retain their translation. Parallel verses use numbered addresses, not verified word alignment.</p></section><aside class="aside"><div class="panel"><p class="eyebrow">Verse workspace</p><p>Choose a verse, then study, note or handwrite.</p></div></aside>';
 const passage=$('#passage'),status=$('#bsb-status');
 function select(v){if(typeof verses[v-1]!=='string')return;selected=v;passage.querySelectorAll('[data-bsb]').forEach(n=>n.toggleAttribute('data-selected',Number(n.dataset.bsb)===v));status.textContent=bookName(slug)+' '+chapter+':'+v+' selected';}
 passage.addEventListener('click',e=>{const v=e.target.closest('[data-bsb]');if(v&&!window.getSelection()?.toString())select(Number(v.dataset.bsb));});
 passage.addEventListener('keydown',e=>{const v=e.target.closest('[data-bsb]');if(v&&(e.key==='Enter'||e.key===' ')){e.preventDefault();select(Number(v.dataset.bsb));}});
 const open=m=>renderDockedStudy(slug,chapter,selected,verses,m,'bsb');
 view.querySelectorAll('[data-bsb-mode]').forEach(b=>b.onclick=()=>open(b.dataset.bsbMode));
 $('#bsb-pick').onclick=()=>openPassagePicker({slug,chapter,verse:selected,edition:'bsb'});
 $('#bsb-annotate').onclick=()=>renderAnnotationEditor({edition:'bsb',slug,chapter,verse:selected},verses[selected-1]);
 $('#bsb-range').onclick=()=>renderRangeEditor({edition:'bsb',slug,chapter},verses,selected);
 $('#bsb-listen').onclick=()=>speakText(verses[selected-1]);
 const stopScroll=bindAutoScroll($('#bsb-autoscroll'),$('#bsb-speed'));$('#bsb-stop').onclick=()=>{stopScroll();stopSpeaking();};
 let run=0;const compare=$('#bsb-compare');
 compare.onclick=async()=>{const ticket=++run,on=compare.getAttribute('aria-pressed')!=='true';compare.setAttribute('aria-pressed',String(on));if(!on){for(const row of passage.querySelectorAll('.parallel-row'))row.replaceWith(row.querySelector('[data-bsb]'));passage.classList.remove('is-parallel');return;}try{const web=await loadEditionBook(slug,'web');if(ticket!==run||!passage.isConnected)return;for(const v of [...passage.querySelectorAll(':scope > [data-bsb]')]){const row=document.createElement('div'),alt=document.createElement('span');row.className='parallel-row';alt.className='parallel-text';alt.textContent=web.chapters?.[chapter-1]?.[Number(v.dataset.bsb)-1]||'No text at this address';v.replaceWith(row);row.append(v,alt);}passage.classList.add('is-parallel');}catch(e){if(ticket===run&&passage.isConnected){compare.setAttribute('aria-pressed','false');status.textContent=e.message;}}};
 select(selected);if(r.query.ink==='1')open('ink');if(r.query.v)passage.querySelector('[data-bsb="'+selected+'"]')?.scrollIntoView({block:'center'});
}

function openPassagePicker(ref){
 const dialog=document.getElementById('passage-dialog'),book=dialog.querySelector('[name=book]'),chapter=dialog.querySelector('[name=chapter]'),verse=dialog.querySelector('[name=verse]'),edition=dialog.querySelector('[name=edition]'),go=dialog.querySelector('[type=submit]'),status=dialog.querySelector('[role=status]');let serial=0,chapters=[];
 book.replaceChildren(...BOOKS.map(b=>new Option(b.name,b.slug)));book.value=ref.slug;edition.value=ref.edition;
 function fillVerses(preferred=1){const vs=chapters[Number(chapter.value)-1]||[];verse.replaceChildren(...vs.map((t,i)=>typeof t==='string'?new Option(String(i+1),String(i+1)):null).filter(Boolean));if([...verse.options].some(o=>Number(o.value)===preferred))verse.value=String(preferred);go.disabled=!verse.options.length;}
 async function refresh(c=1,v=1){const run=++serial;go.disabled=true;status.textContent='Loading passage…';try{const b=await loadEditionBook(book.value,edition.value);if(run!==serial||!dialog.open)return;chapters=b.chapters;chapter.replaceChildren(...chapters.map((_,i)=>new Option(String(i+1),String(i+1))));chapter.value=String(Math.min(Math.max(c,1),chapters.length));fillVerses(v);status.textContent='';}catch(e){if(run===serial)status.textContent=e.message;}}
 book.onchange=()=>refresh();edition.onchange=()=>refresh(Number(chapter.value)||1,Number(verse.value)||1);chapter.onchange=()=>fillVerses();
 dialog.querySelector('[data-picker-cancel]').onclick=()=>dialog.close();
 dialog.querySelector('form').onsubmit=e=>{e.preventDefault();if(go.disabled)return;const n=Number(chapter.value),v=Number(verse.value);if(!BOOK_BY_SLUG.has(book.value)||typeof chapters[n-1]?.[v-1]!=='string')return;const hash='#/'+(edition.value==='bsb'?'edition':'read')+'/'+book.value+'/'+n+'?v='+v;dialog.close();if(location.hash===hash)route();else location.hash=hash;};
 dialog.showModal();refresh(ref.chapter,ref.verse);
}

async function renderReader(r) {
  let slug = r.parts[0];
  let chapter = Number(r.parts[1]);
  if (!slug) {
    slug = state.lastRead?.slug ?? 'john';
    chapter = state.lastRead?.chapter ?? 1;
  }
  if (!BOOK_BY_SLUG.has(slug) || !Number.isInteger(chapter) || chapter < 1) throw new Error('Unknown passage');

  view.innerHTML = `<p class="muted">Loading ${esc(bookName(slug))} ${chapter}…</p>`;
  const requestHash=location.hash;
  const {book, verses} = await loadChapter(slug, chapter);
  if(location.hash!==requestHash)return;
  current = {slug, chapter, verses};

  state.lastRead = {slug, chapter, verse: state.lastRead?.slug === slug && state.lastRead?.chapter === chapter ? state.lastRead.verse : null};
  persist();

  const total = book.chapters.length;
  const body = verses.map((text, i) => {
    const v = i + 1;
    if (text === null) return ''; // omitted in the critical text; keep numbering aligned
    const k = verseKey(slug, chapter, v);
    const mark = state.highlights[k];
    const bm = isBookmarked(state, slug, chapter, v);
    const notes = notesForVerse(state, slug, chapter, v).length;
    return `<span class="v" role="button" tabindex="0" data-v="${v}"${mark ? ` data-mark="${esc(mark)}"` : ''}${bm ? ' data-bookmarked' : ''}${notes ? ' data-noted' : ''}><sup class="vn">${v}</sup>${renderAnnotatedVerse(text,{edition:'web',slug,chapter,verse:v})} </span>`;
  }).join('');

  const adapt=readAdapt();
  const sectionSize=5,sectionCount=Math.max(1,Math.ceil(verses.length/sectionSize));
  const targetVerse=Number(r.query.v)||state.lastRead?.verse;
  const section=Math.min(sectionCount-1,Math.max(0,r.query.section!==undefined?Math.floor(Number(r.query.section)||0):targetVerse?Math.floor((targetVerse-1)/sectionSize):0));
  const chapterMarks = verses.reduce((n, _t, i) => n + (state.highlights[verseKey(slug, chapter, i + 1)] ? 1 : 0), 0);
  const chapterNotes = verses.reduce((n, _t, i) => n + (notesForVerse(state, slug, chapter, i + 1).length ? 1 : 0), 0);

  view.className = 'grid';
  view.innerHTML = `
    <section>
    <div class="reader-head">
      <div>
        <p class="eyebrow">World English Bible</p>
        <h1 style="margin:0">${esc(book.name)} ${chapter}</h1>
      </div>
      <div class="reader-nav">
        <button class="btn" id="passage-picker" aria-label="Choose book, chapter or verse">${esc(book.name)} ${chapter} ▾</button><button class="btn ghost" id="version-picker">WEB ▾</button>
      </div>
    </div>
    <p class="ref-line" style="margin:8px 0 18px">${chapter} of ${total}</p>
    <div class="reader-quick" aria-label="Reading controls"><button class="btn" id="study-read">Study</button><button class="btn" id="note-read">Note</button><button class="btn" id="ink-read">Pen</button><button class="btn" id="parallel-read" aria-pressed="false">Compare</button><button class="btn" id="focus-read" aria-pressed="false">Focus</button><button class="btn" id="play-read">Listen</button><button class="btn" id="stop-read">Stop</button><button class="btn" id="auto-read" aria-pressed="false">Auto-scroll</button></div><label class="scroll-speed">Scroll speed <input type="range" id="scroll-speed" min="8" max="100" value="25"></label><p id="compare-status" class="small muted" role="status"></p>
    <article class="passage" id="passage">${body}</article><div class="row chapter-footer"><a class="btn" href="assets/studio.html?slug=${slug}&amp;chapter=${chapter}&amp;edition=web">Creative chapter page</a><a class="btn ghost" href="#/customize">Text &amp; appearance</a></div>
    <details class="panel"><summary>Human-narrated audio (WEB Classic)</summary><p class="small muted">Winfred W. Henson · eBible.org. Audio may reflect a different WEB revision. Streaming needs internet; no request is sent until you choose play.</p><button class="btn" id="recorded-play">Load recorded chapter</button><audio id="recorded-audio" controls preload="none" hidden></audio><p id="recorded-status" role="status"></p><a href="${AUDIO_ROOT}" target="_blank" rel="noopener noreferrer">Full source audio library</a></details>
    ${adapt.oneSection?`<div class="row"><a class="btn" href="#/read/${slug}/${chapter}?section=${Math.max(0,section-1)}">Previous section</a><span class="small">Section ${section+1} of ${sectionCount}</span><a class="btn" href="#/read/${slug}/${chapter}?section=${Math.min(sectionCount-1,section+1)}">Next section</a></div>`:""}
    <div class="verse-tools">
      ${chapter > 1 ? `<a class="btn" href="#/read/${slug}/${chapter - 1}">← Previous</a>` : ''}
      <button class="btn primary" id="listen-chapter">${adapt.readToMe?'Read to me':'Listen'}</button>
      ${chapter < total ? `<a class="btn" href="#/read/${slug}/${chapter + 1}">Next →</a>` : ''}
    </div>
    <p class="muted small" style="margin-top:20px">Tap any verse to highlight, bookmark or write a note. Scripture text: World English Bible, public domain.</p>
    </section>
    <aside class="aside">
      <div class="panel">
        <p class="eyebrow">This chapter</p>
        <div class="stack" style="gap:8px">
          <div class="row" style="justify-content:space-between"><span class="muted small">Book</span><strong>${esc(book.name)}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Chapter</span><strong>${chapter} of ${total}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Verses</span><strong>${verses.filter(v => v !== null).length}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Highlights</span><strong>${chapterMarks}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Notes</span><strong>${chapterNotes}</strong></div>
        </div>
      </div>
      <div class="panel panel-quiet">
        <p class="eyebrow">Keep reading</p>
        <div class="stack">
          <a class="btn wide ghost" href="#/library/${slug}">All chapters</a>
          ${chapter < total ? `<a class="btn wide" href="#/read/${slug}/${chapter + 1}">Next chapter →</a>` : `<span class="chip">Last chapter</span>`}
        </div>
      </div>
    </aside>`;

  if(adapt.oneSection)for(const v of document.querySelectorAll('#passage [data-v]'))v.hidden=Math.floor((Number(v.dataset.v)-1)/sectionSize)!==section;
  document.getElementById('passage').addEventListener('click', ev => {
    const v = ev.target.closest('.v');
    if (v && !window.getSelection()?.toString()) openVerseSheet(Number(v.dataset.v));
  });
  document.getElementById('passage').addEventListener('keydown', ev => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const v = ev.target.closest('.v');
    if (v) { ev.preventDefault(); openVerseSheet(Number(v.dataset.v)); }
  });
  document.getElementById('listen-chapter').addEventListener('click', () => {document.getElementById('recorded-audio')?.pause();speakChapter(0);});
  document.getElementById('recorded-play').onclick=async()=>{const out=document.getElementById('recorded-status'),player=document.getElementById('recorded-audio');try{const r=await fetch('data/audio/manifest.json');if(!r.ok)throw Error('Audio index not available.');const url=audioUrl(await r.json(),slug,chapter);if(!url)throw Error('Chapter not in the verified local audio index. Open the source library or use device read-aloud.');stopSpeaking();player.src=url;player.hidden=false;player.onplay=()=>stopSpeaking();player.onerror=()=>{out.textContent='Recording unavailable; use device read-aloud or open the source library.';};out.textContent='Recorded chapter ready. Press play on the audio controls.';}catch(e){out.textContent=e.message;}};

  const focus=$('#focus-read'),compare=$('#parallel-read'),passage=$('#passage');let compareRun=0;
  focus.onclick=()=>{const on=focus.getAttribute('aria-pressed')!=='true';focus.setAttribute('aria-pressed',String(on));view.classList.toggle('reader-focus',on);};
  compare.onclick=async()=>{const run=++compareRun,on=compare.getAttribute('aria-pressed')!=='true';compare.setAttribute('aria-pressed',String(on));
    if(!on){for(const row of passage.querySelectorAll('.parallel-row'))row.replaceWith(row.querySelector('.v'));passage.classList.remove('is-parallel');$('#compare-status').textContent='';return;}
    $('#compare-status').textContent='Loading comparison…';try{const b=await loadEditionBook(slug,'bsb');if(run!==compareRun||!passage.isConnected)return;const rows=b.chapters[chapter-1];if(!Array.isArray(rows))throw Error('Chapter unavailable');
    for(const v of [...passage.querySelectorAll(':scope > .v')]){const n=Number(v.dataset.v),wrap=document.createElement('div'),alt=document.createElement('span');wrap.className='parallel-row';wrap.hidden=v.hidden;alt.className='parallel-text';alt.textContent=typeof rows[n-1]==='string'?rows[n-1]:'No text at this numbered address';v.replaceWith(wrap);wrap.append(v,alt);}passage.classList.add('is-parallel');$('#compare-status').textContent='WEB / BSB · paired by verse number; translation versification can differ.';
    }catch(e){if(run===compareRun&&passage.isConnected){compare.setAttribute('aria-pressed','false');$('#compare-status').textContent=e.message;}}};
  const activeVerse=()=>{let n=Number(state.lastRead?.verse)||Number(r.query.v)||1;n=Math.max(1,Math.min(verses.length,n));return typeof verses[n-1]==='string'?n:verses.findIndex(t=>typeof t==='string')+1;};
  for(const [id,mode] of [['study-read','study'],['note-read','note'],['ink-read','ink']])$('#'+id).onclick=()=>{if(view.classList.contains('reader-focus'))focus.click();const n=activeVerse();if(n>0)renderDockedStudy(slug,chapter,n,verses,mode);};
  $('#play-read').onclick=()=>{document.getElementById('recorded-audio')?.pause();speakChapter(Math.max(0,activeVerse()-1));};
  for(const id of ['passage-picker','version-picker'])$('#'+id).onclick=()=>openPassagePicker({slug,chapter,verse:activeVerse(),edition:'web'});
  const stopScroll=bindAutoScroll($('#auto-read'),$('#scroll-speed'));$('#stop-read').onclick=()=>{stopScroll();stopSpeaking();$('#recorded-audio')?.pause();};
  if (r.query.listen === '1') speakChapter(0);
  const requestedVerse=Number(r.query.v)||state.lastRead?.verse;
  if(r.query.ink==='1'&&requestedVerse&&typeof verses[requestedVerse-1]==='string')renderDockedStudy(slug,chapter,requestedVerse,verses,'ink');
  if (requestedVerse && Number.isInteger(requestedVerse) && typeof verses[requestedVerse-1]==='string') {
    state.lastRead={slug,chapter,verse:requestedVerse};persist();
    const target = document.querySelector(`.v[data-v="${requestedVerse}"]`);
    target?.scrollIntoView({block: 'center'});
  }
}

function openVerseSheet(verse) {
  const {slug, chapter, verses} = current;
  const text = verses[verse - 1] ?? '';
  state.lastRead={slug,chapter,verse};persist();
  const k = verseKey(slug, chapter, verse);
  const marked = state.highlights[k];
  const bookmarked = isBookmarked(state, slug, chapter, verse);
  const notes = notesForVerse(state, slug, chapter, verse);

  const sheet = $('#sheet');
  sheet.hidden = false;
  sheet.innerHTML = `
    <div class="sheet-card" role="dialog" aria-modal="true" aria-label="Verse actions">
      <div class="sheet-head">
        <h2>${esc(formatReference({slug, chapter, verse}))}</h2>
        <button class="icon-btn" data-close aria-label="Close">✕</button>
      </div>
      <p class="passage" style="font-size:17px;margin:0 0 14px">${esc(text)}</p>
      <p class="eyebrow">Highlight</p>
      <div class="swatches">
        ${HIGHLIGHT_COLORS.map(c => `<button class="swatch" data-color="${c.id}" aria-pressed="${marked === c.id}" aria-label="${c.label}" style="background:${c.value}"></button>`).join('')}
        <button class="swatch none" data-color="" aria-pressed="${!marked}" aria-label="No highlight">None</button>
      </div>
      <div class="verse-action-group"><p class="eyebrow">Study & reflection</p><div class="stack"><button class="btn wide" data-action="dock">Study this verse</button><button class="btn wide" data-action="quick-note">Write note</button><button class="btn wide" data-action="ink">Handwrite</button><a class="btn wide" href="#/understand/${slug}/${chapter}/${verse}">Extended study</a></div></div><div class="verse-action-group"><p class="eyebrow">Mark & share</p><div class="stack">
        <button class="btn wide" data-action="annotate">Annotate words or phrase</button><button class="btn wide" data-action="range">Annotate verse range</button>
        <button class="btn wide" data-action="bookmark">${bookmarked ? 'Remove bookmark' : 'Bookmark verse'}</button>
        <button class="btn wide" data-action="listen">Listen to verse</button>
        <button class="btn wide ghost" data-action="copy">Copy verse</button><button class="btn wide ghost" data-action="share">Share verse</button>
      </div></div>
      ${notes.length ? `<div class="stack" style="margin-top:16px">
        <p class="eyebrow">Your notes</p>
        ${notes.map(n => `<div class="item"><div class="item-top"><h3>${esc(n.title || 'Note')}</h3></div><p>${esc(n.body)}</p></div>`).join('')}
      </div>` : ''}
    </div>`;

  const close = () => { sheet.hidden = true; sheet.innerHTML = ''; sheet.onclick=null; document.querySelector('#passage [data-v="'+verse+'"]')?.focus({preventScroll:true}); };
  sheet.onclick = ev => {
    if (ev.target === sheet || ev.target.closest('[data-close]')) return close();
    const swatch = ev.target.closest('[data-color]');
    if (swatch) {
      toggleHighlight(state, k, swatch.dataset.color || '__none__');
      if (!swatch.dataset.color) delete state.highlights[k];
      persist();
      close();
      toast(state.highlights[k] ? 'Highlight saved to Journal → Highlights' : 'Highlight removed');
      const el=document.querySelector('#passage [data-v="'+verse+'"]');if(el){if(state.highlights[k])el.dataset.mark=state.highlights[k];else delete el.dataset.mark;}return;
    }
    const action = ev.target.closest('[data-action]')?.dataset.action;
    if(action==='annotate'){close();renderAnnotationEditor({edition:'web',slug,chapter,verse},text);return;}
    if(action==='range'){close();renderRangeEditor({edition:'web',slug,chapter},verses,verse);return;}
    if(action==='dock'||action==='quick-note'||action==='ink'){close();if(view.classList.contains('reader-focus'))document.getElementById('focus-read')?.click();renderDockedStudy(slug,chapter,verse,verses,action==='ink'?'ink':action==='quick-note'?'note':'study');return;}
    if (action === 'bookmark') { toggleBookmark(state, slug, chapter, verse); persist(); close(); const el=document.querySelector('#passage [data-v="'+verse+'"]');if(el)el.toggleAttribute('data-bookmarked',!bookmarked);toast(bookmarked ? 'Bookmark removed' : 'Bookmarked'); }
    if (action === 'listen') { close(); speakText(text); }
    if(action==='share'){const value=text+' ('+formatReference({slug,chapter,verse})+' WEB)';if(navigator.share){navigator.share({text:value}).then(close).catch(e=>{if(e.name!=='AbortError')toast('Share unavailable');});}else if(navigator.clipboard){navigator.clipboard.writeText(value).then(()=>{close();toast('Verse copied for sharing');}).catch(()=>toast('Copy unavailable'));}else toast('Select and copy the displayed Scripture.');return;}
    if (action === 'copy') {
      navigator.clipboard?.writeText(`${text} (${formatReference({slug, chapter, verse})} WEB)`)
        .then(() => { toast('Verse copied'); close(); })
        .catch(() => toast('Copy not available'));
    }
  };
  sheet.querySelector('[data-close]')?.focus();
}

/* ---------------------------------------------------------------- audio */

function stopSpeaking() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  document.querySelectorAll('.v.reading').forEach(el => el.classList.remove('reading'));
  speaking = null;
}

function speakText(text) {
  if (!('speechSynthesis' in window)) return toast('Audio is not supported on this device.');
  stopSpeaking();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.95;
  u.onerror = () => toast('Audio unavailable or interrupted.');
  speechSynthesis.speak(u);
  speaking = u;
}

function speakChapter(from = 0) {
  if (!('speechSynthesis' in window)) return toast('Audio is not supported on this device.');
  stopSpeaking();
  const {verses, slug, chapter} = current;
  const queue = verses.slice(from);
  toast(`Reading ${bookName(slug)} ${chapter}`);
  queue.forEach((text, i) => {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    u.onstart = () => {
      document.querySelectorAll('.v.reading').forEach(el => el.classList.remove('reading'));
      document.querySelector(`.v[data-v="${from + i + 1}"]`)?.classList.add('reading');
    };
    u.onerror = () => toast('Audio unavailable or interrupted.');
    speechSynthesis.speak(u);
  });
}

/* ---------------------------------------------------------------- library */

async function renderLibrary(r) {
  corpusIndex ??= await loadIndex();
  const slug = r.parts[0];
  if (slug && BOOK_BY_SLUG.has(slug)) {
    const book = BOOK_BY_SLUG.get(slug);
    const counts = corpusIndex.books.find(b => b.slug === slug)?.verseCounts ?? [];
    view.className = 'grid';
    view.innerHTML = `
      <section>
      <a class="ref-line" href="#/library">← All books</a>
      <h1 style="margin-top:10px">${esc(book.name)}</h1>
      <p class="muted small">${counts.length} chapters · ${counts.reduce((a, b) => a + b, 0)} verses</p>
      <div class="chapter-grid" style="margin-top:16px">
        ${counts.map((_, i) => `<button data-chapter="${i + 1}"${state.lastRead?.slug === slug && state.lastRead?.chapter === i + 1 ? ' aria-current="true"' : ''}>${i + 1}</button>`).join('')}
      </div>
      </section>
      <aside class="aside">
        <div class="panel">
          <p class="eyebrow">This book</p>
          <div class="stack" style="gap:8px">
            <div class="row" style="justify-content:space-between"><span class="muted small">Testament</span><strong>${book.testament === 'OT' ? 'Old' : 'New'}</strong></div>
            <div class="row" style="justify-content:space-between"><span class="muted small">Chapters</span><strong>${counts.length}</strong></div>
            <div class="row" style="justify-content:space-between"><span class="muted small">Verses</span><strong>${counts.reduce((a, b) => a + b, 0)}</strong></div>
          </div>
        </div>
        <div class="panel panel-quiet">
          <p class="eyebrow">Start here</p>
          <div class="stack">
            <a class="btn wide primary" href="#/read/${slug}/1">Open chapter 1</a>
            <a class="btn wide ghost" href="#/library">All books</a>
          </div>
        </div>
      </aside>`;
    view.querySelector('.chapter-grid').addEventListener('click', ev => {
      const b = ev.target.closest('[data-chapter]');
      if (b) location.hash = `#/read/${slug}/${b.dataset.chapter}`;
    });
    return;
  }

  const testament = r.query.t ?? 'OT';
  view.className = 'grid';
  view.innerHTML = `
    <section>
    <p class="eyebrow">World English Bible</p>
    <h1>Choose a book</h1>
    <div class="seg" role="tablist">
      <button role="tab" data-t="OT" aria-selected="${testament === 'OT'}">Old Testament</button>
      <button role="tab" data-t="NT" aria-selected="${testament === 'NT'}">New Testament</button>
    </div>
    <div class="book-grid">
      ${BOOKS.filter(b => b.testament === testament).map(b => {
        const meta = corpusIndex.books.find(x => x.slug === b.slug);
        return `<button data-book="${b.slug}">${esc(b.name)}<small>${meta?.chapters ?? ''} chapters</small></button>`;
      }).join('')}
    </div>
    </section>
    <aside class="aside">
      <div class="panel">
        <p class="eyebrow">Library</p>
        <div class="stack" style="gap:8px">
          <div class="row" style="justify-content:space-between"><span class="muted small">Books</span><strong>66</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Verses</span><strong>31,098</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Translation</span><strong>WEB</strong></div>
        </div>
      </div>
      <div class="panel panel-quiet">
        <p class="eyebrow">Available offline</p>
        <p class="muted small" style="margin:0">Each book is stored on your device the first time you open it, so it reads the same on a plane as it does here.</p>
      </div>
    </aside>`;
  view.querySelector('.seg').addEventListener('click', ev => {
    const b = ev.target.closest('[data-t]');
    if (b) location.hash = `#/library?t=${b.dataset.t}`;
  });
  view.querySelector('.book-grid').addEventListener('click', ev => {
    const b = ev.target.closest('[data-book]');
    if (b) location.hash = `#/library/${b.dataset.book}`;
  });
}

/* ---------------------------------------------------------------- search */

function renderSearch(r) {
  view.innerHTML = `
    <h1>Search Scripture</h1><p><a class="btn" href="assets/studio.html">Creative Bible Studio — write, draw and journal</a></p>
    <form id="search-form" class="row" style="margin-bottom:8px">
      <input type="search" id="q" name="q" placeholder="Try “living water” or John 3:16" value="${esc(searchState.query)}" autocomplete="off" aria-label="Search words or a reference">
      <button class="btn primary" type="submit">Search</button>
      <button class="btn ghost" type="button" id="speak-search" aria-label="Speak a reference">🎙 Speak</button>
    </form>
    <div class="row" style="margin-bottom:10px">
      <label>Translation <select id="search-edition"><option value="web">WEB</option><option value="bsb">BSB</option><option value="both">Both</option></select></label>
      <label>Match <select id="search-mode"><option value="all">All words</option><option value="phrase">Exact phrase</option><option value="wildcard">Wildcard (* or ?)</option></select></label>
      <label>Testament <select id="search-testament"><option value="">Both</option><option value="OT">Old Testament</option><option value="NT">New Testament</option></select></label>
    </div>
    <p class="muted small">Type a word or phrase, or jump to a reference like <strong>first john 4:8</strong>.</p>
    <div id="results"></div>`;

  const input = document.getElementById('q');
  const form = document.getElementById('search-form');
  for(const id of ['search-edition','search-mode','search-testament']) document.getElementById(id).addEventListener('change',()=>runSearch(input.value,true));
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    runSearch(input.value);
  });
  document.getElementById('speak-search').addEventListener('click', () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return toast('Speaking a search is not supported in this browser.');
    const rec = new SR();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = ev => {
      const said = ev.results[0][0].transcript;
      input.value = said;
      toast(`Heard “${said}”`);
      runSearch(said, true);
    };
    rec.onerror = () => toast('Could not hear that. Type it instead.');
    rec.start();
    toast('Listening…');
  });
  // Search as you type, debounced so a full corpus scan does not run on every key.
  let searchTimer = null;
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runSearch(input.value, true), 350);
  });
  if (r.query.q) { input.value = r.query.q; runSearch(r.query.q, true); }
  else if (searchState.query) runSearch(searchState.query, true);
  else input.focus();
}

let searchGeneration=0;
async function runSearch(rawQuery, keep = false) {
  const generation=++searchGeneration;
  const query = String(rawQuery ?? '').trim();
  if (!query) {searchState.query='';const el=document.getElementById('results');if(el)el.innerHTML='';return;}
  searchState.query = query;
  const out = document.getElementById('results');
  if (!out) return;
  const active=()=>generation===searchGeneration&&out.isConnected;
  const edition=document.getElementById('search-edition')?.value??'web';
  const mode=document.getElementById('search-mode')?.value??'all';
  const testament=document.getElementById('search-testament')?.value??'';

  const ref = parseReference(query);
  const refHtml = ref
    ? `<a class="card" href="#/read/${ref.slug}/${ref.chapter}${ref.verse?'?v='+ref.verse:''}" style="display:block;text-decoration:none;color:inherit;margin-bottom:14px">
        <p class="eyebrow">Go to passage</p><h2 style="margin:0">${esc(ref.label)}</h2>
        ${ref.exact ? '' : '<p class="muted small" style="margin:6px 0 0">Closest match to what you typed.</p>'}
      </a>`
    : '';

  out.innerHTML = `${refHtml}<p class="muted small" id="search-status">${query.length < 2 ? 'Type at least two characters.' : 'Loading Scripture…'}</p>`;

  if (query.length < 2) return;
  try {
    const editions=edition==='both'?['web','bsb']:[edition];
    const results=[];
    for(const selected of editions){
      const books=await loadEdition(selected,p=>{
        const el=out.querySelector('#search-status');
        if(active()&&el)el.textContent='Loading '+selected.toUpperCase()+'… '+Math.round(p*100)+'%';
      });
      if(!active())return;
      results.push(...searchCorpus(books,query,60,{mode,testament}).map(r=>({...r,edition:selected})));
    }
    searchState.results = results;
    const status = document.getElementById('search-status');
    if (status) status.textContent = results.length ? `${results.length}${results.length >= 60 ? '+' : ''} verses` : 'No verses matched.';
    out.insertAdjacentHTML('beforeend', `<div class="list">${results.map(res => `
      <button class="result" data-goto="${res.slug}/${res.chapter}/${res.verse}/${res.edition}">
        <span class="ref-line">${esc(formatReference(res))} · ${esc(res.edition.toUpperCase())}</span>
        <span class="snippet">${esc(res.text)}</span>
      </button>`).join('')}</div>`);
    out.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => {
      const [slug, chapter, verse, edition] = b.dataset.goto.split('/');
      location.hash = edition==='bsb'?`#/edition/${slug}/${chapter}?v=${verse}`:`#/read/${slug}/${chapter}?v=${verse}`;
      state.lastRead = {slug, chapter: Number(chapter), verse: Number(verse)};
      persist();
    }));
  } catch (err) {
    const status = out.querySelector('#search-status');
    if (active()&&status) status.textContent = `Search unavailable: ${err.message}`;
  }
}

function highlightMatch(text, query) {
  const words = query.toLowerCase().split(/\s+/).filter(w => w.length > 1);
  let html = esc(text);
  for (const w of words.slice(0, 3)) {
    const safe = esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    html = html.replace(new RegExp(`(${safe})`, 'ig'), '<mark>$1</mark>');
  }
  return html;
}

/* ---------------------------------------------------------------- journal */

function renderJournal(r) {
  if (r.parts[0] === 'new' || r.parts[0] === 'edit') {
    const [, slug, chapter, verse] = r.parts;
    const editing = r.parts[0] === 'edit' ? state.notes.find(n => n.id === r.parts[1]) : null;
    const ref = editing?.ref ?? (slug ? {slug, chapter: Number(chapter), verse: verse ? Number(verse) : null,
      label: formatReference({slug, chapter: Number(chapter), verse: verse ? Number(verse) : null})} : null);
    view.innerHTML = `
      <a class="ref-line" href="#/journal">← Journal</a>
      <h1 style="margin-top:10px">${editing ? 'Edit entry' : 'New entry'}</h1>
      ${ref?.label ? `<p class="muted small">On ${esc(ref.label)}</p>` : ''}
      <form id="note-form" class="stack" style="margin-top:16px">
        <label class="field">Title
          <input type="text" name="title" value="${esc(editing?.title ?? '')}" placeholder="What is this about?" maxlength="200">
        </label>
        <label class="field">Passage
          <input type="text" name="reference" value="${esc(ref?.label ?? '')}" placeholder="e.g. Psalm 23:1" autocomplete="off">
        </label>
        <label class="field">Notebook<input name="notebook" maxlength="80" value="${esc(editing?.notebook ?? r.query.notebook ?? (slug?'Bible Study':'Reflections'))}" placeholder="e.g. Bible study"></label>
        <label class="field">Tags (comma separated)<input name="tags" maxlength="480" value="${esc((editing?.tags ?? []).join(', '))}"></label>
        <label class="field">Reflection
          <textarea name="body" required placeholder="What stood out? What will you do about it?">${esc(editing?.body ?? '')}</textarea>
        </label>
        <button class="btn primary wide" type="submit">${editing ? 'Save changes' : 'Save entry'}</button>
      </form>`;
    document.getElementById('note-form').addEventListener('submit', ev => {
      ev.preventDefault();
      const data = new FormData(ev.target);
      const body = String(data.get('body') ?? '').trim();
      if (!body) return toast('Write something first.');
      const parsed = parseReference(data.get('reference'));
      const parsedRef = parsed ? {edition:editing?.ref?.edition==='bsb'||r.query.edition==='bsb'?'bsb':'web',slug: parsed.slug, chapter: parsed.chapter, verse: parsed.verse, label: parsed.label} : null;
      const now = new Date().toISOString();
      const notebook=String(data.get('notebook')??'').trim().slice(0,80);
      const tags=cleanTags(data.get('tags'));
      if (editing) {
        Object.assign(editing, {title: String(data.get('title') ?? '').trim(), body, notebook, tags, ref: parsedRef, updatedAt: now});
        toast('Entry updated');
      } else {
        state.notes.unshift({id: cryptoId(), title: String(data.get('title') ?? '').trim(), body, notebook, tags, ref: parsedRef, createdAt: now, updatedAt: now});
        toast('Entry saved');
      }
      persist();
      location.hash = '#/journal';
    });
    return;
  }

  const linked = state.notes.filter(n => n.ref?.label).length;
  const sections=journalSections(state.notes),selected=r.query.section||'all',shownNotes=notesInSection(state.notes,selected);
  const deleted=state.deletedNotes??[];
  view.className = 'grid';
  view.innerHTML = `
    <section>
    <p class="eyebrow">Personal edition</p>
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <h1 style="margin:0">My Journal</h1>
      <a class="btn primary" href="#/journal/new">New entry</a>
    </div>
    <p class="muted small" style="margin-top:8px">${state.notes.length} ${state.notes.length === 1 ? 'entry' : 'entries'} saved on this device.</p>
    <nav class="journal-tabs" aria-label="Journal sections"><a class="btn" href="#/journal" aria-current="${selected==='all'?'page':'false'}">All notes</a><a class="btn" href="#/journal?section=__marks" aria-current="${selected==='__marks'?'page':'false'}">Highlights &amp; annotations</a>${sections.map(n=>`<a class="btn" href="#/journal?section=${encodeURIComponent(n)}" aria-current="${selected===n?'page':'false'}">${esc(n)}</a>`).join('')}<a class="btn" href="#/journal?section=__creative" aria-current="${selected==='__creative'?'page':'false'}">Creative pages</a><a class="btn" href="assets/studio.html">Full Studio</a><a class="btn" href="assets/sermon.html">Sermon journal</a></nav><div id="journal-creative" ${selected==='__creative'?'':'hidden'}></div><div id="journal-marks" ${selected==='__marks'?'':'hidden'}></div><label class="field" ${['__marks','__creative'].includes(selected)?'hidden':''}>Search notes, notebooks or tags<input id="journal-filter" type="search" placeholder="Search your journal"></label>
    <details class="panel"><summary>Recently deleted (${deleted.length})</summary>${deleted.map(n=>`<div class="item"><strong>${esc(n.title||"Untitled")}</strong><div class="row"><button class="btn" data-restore-note="${esc(n.id)}">Restore</button><button class="btn danger" data-purge-note="${esc(n.id)}">Delete permanently</button></div></div>`).join("")||"<p>No deleted entries.</p>"}</details>
    <div class="list" style="margin-top:16px" id="journal-list" ${['__marks','__creative'].includes(selected)?'hidden':''}>
      ${shownNotes.length ? shownNotes.map(n => `
        <article class="item" data-note="${esc(n.id)}">
          <div class="item-top">
            <h3>${esc(n.title || 'Untitled')}</h3>
            <span class="meta">${new Date(n.createdAt).toLocaleDateString()}</span>
          </div>
          ${n.ref?.label ? `<a class="ref-line" href="#/${n.ref.edition==='bsb'?'edition':'read'}/${n.ref.slug}/${n.ref.chapter}${n.ref.verse?'?v='+n.ref.verse:''}">${esc(n.ref.label)}</a>` : ''}
          <p class="small muted">${esc([n.notebook,...(n.tags??[])].filter(Boolean).join(" · "))}</p>
          <p>${esc(n.body.length > 240 ? n.body.slice(0, 240) + '…' : n.body)}</p>
          <div class="row tight">
            <a class="btn ghost" href="#/journal/edit/${n.id}">Edit</a>
            <button class="btn ghost danger" data-delete="${n.id}">Delete</button>
          </div>
        </article>`).join('') : `<div class="panel"><p class="muted" style="margin:0">No entries yet. Write your first reflection, or tap a verse while reading.</p></div>`}
    </div>
    </section>
    <aside class="aside">
      <div class="panel">
        <p class="eyebrow">This journal</p>
        <div class="stack" style="gap:8px">
          <div class="row" style="justify-content:space-between"><span class="muted small">Entries</span><strong>${state.notes.length}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Tied to a verse</span><strong>${linked}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Free-form</span><strong>${state.notes.length - linked}</strong></div>
        </div>
      </div>
      <div class="panel panel-quiet">
        <p class="eyebrow">Where it lives</p>
        <p class="muted small" style="margin:0">Every entry stays on this device. Nothing is uploaded, and nothing leaves when you close the app.</p>
      </div>
    </aside>`;

  if(selected==='__creative')renderCreativeJournal(document.getElementById('journal-creative'),bookName);
  if(selected==='__marks')renderMarkJournal(document.getElementById('journal-marks'),state,{bookName,loadEditionBook,formatReference});
  document.getElementById('journal-filter').addEventListener('input', ev=>{
    const q=ev.target.value.trim().toLowerCase();
    for(const el of document.querySelectorAll('#journal-list [data-note]')){
      const n=state.notes.find(n=>n.id===el.dataset.note);
      el.hidden=!n||![n.title,n.body,n.notebook,n.ref?.label,...(n.tags??[])].join(' ').toLowerCase().includes(q);
    }
  });
  view.querySelectorAll('[data-restore-note],[data-purge-note]').forEach(b=>b.onclick=()=>{const id=b.dataset.restoreNote??b.dataset.purgeNote;const n=state.deletedNotes.find(x=>x.id===id);if(!n)return;if(b.dataset.purgeNote&&!confirm('Permanently delete this reflection?'))return;if(b.dataset.restoreNote){if(state.notes.some(x=>x.id===id))return toast('An entry with this ID already exists.');const {deletedAt,...note}=n;state.notes.unshift(note);}state.deletedNotes=state.deletedNotes.filter(x=>x.id!==id);persist();renderJournal(r);});
  document.getElementById('journal-list').addEventListener('click', ev => {
    const del = ev.target.closest('[data-delete]');
    if (!del) return;
    const note=state.notes.find(n=>n.id===del.dataset.delete);if(!note)return;
    state.deletedNotes??=[];if(state.deletedNotes.length>=500)return toast('Recently deleted is full. Restore or permanently remove an entry first.');
    state.deletedNotes.unshift({...note,deletedAt:new Date().toISOString()});
    state.notes = state.notes.filter(n => n.id !== del.dataset.delete);
    persist();
    toast('Moved to Recently deleted');
    renderJournal(r);
  });
}

/* ---------------------------------------------------------------- prayer */

function renderPray() {
  const open = state.prayers.filter(p => !p.answered);
  const answered = state.prayers.filter(p => p.answered);
  view.className = 'grid';
  view.innerHTML = `
    <section>
    <p class="eyebrow">Personal edition</p>
    <h1>Prayer</h1>
    <form id="prayer-form" class="row" style="margin:10px 0 20px">
      <input type="text" name="text" placeholder="What are you praying for?" aria-label="Prayer request" maxlength="2000">
      <label>Category <select name="category">${PRAYER_CATEGORIES.map(c=>`<option>${esc(c)}</option>`).join("")}</select></label>
      <button class="btn primary" type="submit">Add</button>
    </form>
    <label>Filter prayer requests <select id="prayer-filter"><option value="">All categories</option>${PRAYER_CATEGORIES.map(c=>`<option>${esc(c)}</option>`).join("")}</select></label>
    <p class="eyebrow">Praying for (${open.length})</p>
    <div class="list" style="margin-bottom:22px">
      ${open.length ? open.map(p => `
        <article class="item" data-prayer-category="${esc(p.category??'Personal')}">
          <p class="eyebrow">${esc(p.category??'Personal')}</p><p style="color:var(--text)">${esc(p.text)}</p>${(p.followups??[]).map(f=>`<p class="small muted">${esc(new Date(f.at).toLocaleDateString())}: ${esc(f.text)}</p>`).join("")}<button class="btn ghost" data-followup="${esc(p.id)}">Add reflection or follow-up</button>
          <div class="row tight">
            <button class="btn ghost" data-answer="${p.id}">Mark answered</button>
            <button class="btn ghost danger" data-remove="${p.id}">Remove</button>
          </div>
        </article>`).join('') : `<div class="card"><p class="muted" style="margin:0">Nothing on your list yet.</p></div>`}
    </div>
    ${answered.length ? `<p class="eyebrow">Answered (${answered.length})</p>
      <div class="list">
        ${answered.map(p => `
          <article class="item" data-prayer-category="${esc(p.category??'Personal')}">
            <p class="eyebrow">${esc(p.category??'Personal')}</p><p style="color:var(--text)">${esc(p.text)}</p>${(p.followups??[]).map(f=>`<p class="small muted">${esc(new Date(f.at).toLocaleDateString())}: ${esc(f.text)}</p>`).join("")}<button class="btn ghost" data-followup="${esc(p.id)}">Add reflection or follow-up</button>
            <div class="row tight">
              <span class="meta">Answered ${p.answeredAt ? new Date(p.answeredAt).toLocaleDateString() : ''}</span>
              <button class="btn ghost" data-answer="${p.id}">Move back</button>
            </div>
          </article>`).join('')}
      </div>` : ''}
    </section>
    <aside class="aside">
      ${renderPrayerExtras()}
      <div class="panel">
        <p class="eyebrow">Your list</p>
        <div class="stack" style="gap:8px">
          <div class="row" style="justify-content:space-between"><span class="muted small">Praying for</span><strong>${open.length}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Answered</span><strong>${answered.length}</strong></div>
        </div>
      </div>
      <div class="panel panel-quiet">
        <p class="eyebrow">A quiet habit</p>
        <p class="muted small" style="margin:0">No streaks, no guilt. Add a request when it comes, and mark it answered when it does.</p>
      </div>
    </aside>`;

  bindPrayerExtras();
  document.getElementById('prayer-form').addEventListener('submit', ev => {
    ev.preventDefault();
    const data = new FormData(ev.target);
    const text = data.get('text');
    if (!addPrayer(state, text, data.get('category'))) return toast('Write your request first.');
    persist();
    toast('Prayer added');
    renderPray();
  });
  document.getElementById('prayer-filter').addEventListener('change',ev=>{
    for(const el of view.querySelectorAll('[data-prayer-category]')) el.hidden=!!ev.target.value&&ev.target.value!==el.dataset.prayerCategory;
  });
  view.querySelector('section').addEventListener('click', ev => {
    const follow=ev.target.closest('[data-followup]');if(follow){const p=state.prayers.find(x=>x.id===follow.dataset.followup);if(!p)return;p.followups??=[];if(p.followups.length>=100)return toast('Follow-up limit reached.');const text=prompt('Prayer reflection or follow-up');if(text?.trim()){p.followups.unshift({text:text.trim().slice(0,2000),at:new Date().toISOString()});persist();renderPray();}return;}
    const ans = ev.target.closest('[data-answer]');
    if (ans) { togglePrayer(state, ans.dataset.answer); persist(); renderPray(); return; }
    const rem = ev.target.closest('[data-remove]');
    if (rem && confirm('Remove this request?')) {
      state.prayers = state.prayers.filter(p => p.id !== rem.dataset.remove);
      persist(); renderPray();
    }
  });
}

/* ---------------------------------------------------------------- understand */

// Everything on this screen is computed from the verse itself and the corpus index.
// No commentary, no invented definitions: the passage is always shown unchanged.
function clauses(text) {
  return String(text).split(/(?<=[,;:])\s+/).filter(Boolean);
}

function wordsIn(text) {
  return String(text).toLowerCase().match(/[a-z']{4,}/g) ?? [];
}

const STOP = new Set(['that', 'which', 'with', 'have', 'shall', 'will', 'them', 'they', 'their', 'this', 'your', 'from', 'unto', 'into', 'were', 'been', 'also', 'then', 'than', 'when', 'what', 'because', 'therefore', 'would', 'could', 'should', 'every', 'there', 'these', 'those', 'about', 'after', 'before', 'through', 'himself', 'yourselves']);

async function renderUnderstand(r) {
  const slug = r.parts[0];
  const chapter = Number(r.parts[1]);
  const verse = Number(r.parts[2]);
  if (!BOOK_BY_SLUG.has(slug) || !Number.isInteger(chapter) || !Number.isInteger(verse)) throw new Error('Unknown passage');

  const {book, verses} = await loadChapter(slug, chapter);
  const text = verses[verse - 1];
  if (text == null) throw new Error('That verse is not in this chapter');

  const adapt=readAdapt();
  const depth = ['simple', 'context', 'deeper'].includes(r.query.d) ? r.query.d : adapt.explainSimply?'simple':adapt.exploreDeeply?'deeper':'simple';
  const label = formatReference({slug, chapter, verse});
  const before = verses[verse - 2];
  const after = verses[verse];
  const counts = new Map();
  for (const w of wordsIn(text)) if (!STOP.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  const keywords = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);

  const tab = (id, name) => `<button data-depth="${id}" role="tab" aria-selected="${depth === id}">${name}</button>`;

  const body = depth === 'simple'
    ? `<div class="stack">
         <p class="passage" style="font-size:calc(var(--reading-size) * 1.05);margin:0">${esc(text)}</p>
         <p class="eyebrow" style="margin-top:6px">One clause at a time</p>
         <div class="list">
           ${clauses(text).map(c => `<div class="item"><p style="margin:0">${esc(c)}</p></div>`).join('')}
         </div>
         <p class="muted small" style="margin:0">This is the verse itself, split where the text breaks. Nothing has been reworded.</p>
       </div>`
    : depth === 'context'
    ? `<div class="stack">
         <p class="passage" style="margin:0">${esc(text)}</p>
         <p class="eyebrow" style="margin-top:6px">Around it</p>
         <div class="list">
           ${before ? `<div class="item"><span class="meta">${verse - 1}</span><p style="margin:4px 0 0">${esc(before)}</p></div>` : ''}
           <div class="item" style="border-color:var(--accent)"><span class="meta">${verse} · this verse</span><p style="margin:4px 0 0">${esc(text)}</p></div>
           ${after ? `<div class="item"><span class="meta">${verse + 1}</span><p style="margin:4px 0 0">${esc(after)}</p></div>` : ''}
         </div>
         <div class="panel panel-quiet">
           <p class="eyebrow">Where it sits</p>
           <p class="small muted" style="margin:0">${esc(book.name)}, chapter ${chapter} of ${book.chapters.length}, verse ${verse} of ${verses.filter(v => v !== null).length}. ${book.testament === 'OT' ? 'Old Testament' : 'New Testament'}, World English Bible.</p>
         </div>
       </div>`
    : `<div class="stack">
         <p class="passage" style="margin:0">${esc(text)}</p>
         <p class="eyebrow" style="margin-top:6px">Words in this verse</p>
         <div class="list">
           ${keywords.length ? keywords.map(([w, n]) => `
             <a class="item" href="#/search?q=${encodeURIComponent(w)}" style="text-decoration:none;color:inherit">
               <div class="item-top"><h3 style="margin:0">${esc(w)}</h3><span class="meta">${n}×</span></div>
               <span class="muted small">Find this word across Scripture</span>
             </a>`).join('') : '<p class="muted small" style="margin:0">This verse has no repeated keywords.</p>'}
         </div>
         <p class="muted small" style="margin:0">Counts come from the verse text itself. For sourced dictionary entries and original-language details, use the study panels below.</p>
       </div>`;

  view.className = 'grid';
  view.innerHTML = `
    <section>
      <a class="ref-line" href="#/read/${slug}/${chapter}">← Back to ${esc(book.name)} ${chapter}</a>
      <p class="eyebrow" style="margin-top:12px">Let's understand it</p>
      <h1 style="margin-bottom:4px">${esc(label)}</h1>
      <p class="muted small">World English Bible</p>
      <div class="seg" role="tablist" aria-label="Depth" style="margin:14px 0 16px">
        ${tab('simple', 'Simple')}${tab('context', 'Context')}${tab('deeper', 'Deeper')}
      </div>
      ${body}
      <div class="tiles" style="margin-top:18px">
        <button class="tile" data-act="read"><span class="tile-icon">${icon.listen}</span><strong>Read aloud</strong><small>Hear this verse</small></button>
        <a class="tile" href="#/understand/${slug}/${chapter}/${verse}?d=simple"><span class="tile-icon">${icon.read}</span><strong>Make it simpler</strong><small>One clause at a time</small></a>
        <a class="tile" href="#/understand/${slug}/${chapter}/${verse}?d=context"><span class="tile-icon">${icon.read}</span><strong>Show more detail</strong><small>Verses around it</small></a>
        <a class="tile" href="#/journal/new/${slug}/${chapter}/${verse}"><span class="tile-icon">${icon.journal}</span><strong>Write a reflection</strong><small>Saved with this verse</small></a>
      </div>
    </section>
    <aside class="aside">
      <div class="panel">
        <p class="eyebrow">This verse</p>
        <div class="stack" style="gap:8px">
          <div class="row" style="justify-content:space-between"><span class="muted small">Book</span><strong>${esc(book.name)}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Chapter</span><strong>${chapter}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Verse</span><strong>${verse}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Highlighted</span><strong>${state.highlights[verseKey(slug, chapter, verse)] ? 'Yes' : 'No'}</strong></div>
        </div>
      </div>
      <div class="panel panel-quiet">
        <p class="eyebrow">Ground rules</p>
        <p class="small muted" style="margin:0">Scripture is shown exactly as published. Explanations here are structural: the text split, the verses around it, and word counts. Sourced historical commentary and concordance are shown separately from Scripture.</p>
      </div>
    </aside>`;

  const evidence=passageEvidence(book,chapter,verse);
  const localStudyPanel=document.createElement('div');localStudyPanel.className='panel';localStudyPanel.innerHTML='<p class="eyebrow">Ask about this passage</p><form class="stack"><label class="field">Question<textarea name="question" maxlength="1000" required></textarea></label><label><input type="checkbox" name="ai"> Use optional local AI (computer only; sends the question and displayed verses to local Ollama)</label><button class="btn" type="submit">Study question</button></form><div role="status" class="small muted"></div><details><summary>Verified WEB source context</summary>'+evidence.map(e=>'<p><strong>'+esc(e.id+' · '+e.reference)+'</strong> '+esc(e.text)+'</p>').join('')+'</details><p class="small muted">AI is optional and may misinterpret Scripture. It does not receive journals, prayers or profiles. It is not a substitute for Scripture or pastoral guidance.</p>';view.querySelector('section').append(localStudyPanel);
  localStudyPanel.querySelector('form').onsubmit=async ev=>{ev.preventDefault();const data=new FormData(ev.target),out=localStudyPanel.querySelector('[role=status]'),question=String(data.get('question')??'').trim();if(!question)return;if(!data.has('ai')){out.textContent='Read the verified context below. Consider who is speaking, what the surrounding verses say, and what question remains. Generative AI is off.';localStudyPanel.querySelector('details').open=true;return;}if(!['localhost','127.0.0.1'].includes(location.hostname)||location.protocol!=='http:'){out.textContent='Local AI requires the local computer server; not available on this hosted or native version.';return;}out.textContent='Asking the local model…';try{const result=await fetch('/api/study',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({slug,chapter,verse,question})});const x=await result.json();if(!result.ok)throw Error(x.error);out.textContent='AI interpretation (review against sources): '+x.answer+' · '+x.citations.join(', ');localStudyPanel.querySelector('details').open=true;}catch(e){out.textContent=e.message||'Local model unavailable.';}};
  const lex = document.createElement('div');
  lex.className = 'panel';
  lex.innerHTML = '<p class="eyebrow">Strong’s Hebrew &amp; Greek dictionary</p><form class="row"><label>Strong’s number <input type="text" name="strong" placeholder="G26 or H1" maxlength="12" required></label><button class="btn" type="submit">Look up</button></form><div aria-live="polite" class="small muted">Enter a known Strong’s identifier. This is a dictionary lookup, not a verse-to-word alignment.</div><p class="small muted">Open Scriptures · CC BY-SA. <a href="data/study/strongs/NOTICE.txt">Source and attribution</a></p>';
  view.querySelector('section').append(lex);
  let lookupVersion = 0;
  lex.querySelector('form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const out = lex.querySelector('[aria-live]');
    const version = ++lookupVersion;
    const input = String(new FormData(ev.currentTarget).get('strong') ?? '').trim().toUpperCase();
    const match = /^([GH])0*([0-9]{1,5})$/.exec(input);
    if (!match || Number(match[2]) < 1) { out.textContent = 'Enter a valid H or G identifier.'; return; }
    const id = match[1] + Number(match[2]);
    out.textContent = 'Loading dictionary…';
    try {
      const response = await fetch('data/study/strongs/' + match[1] + Math.floor(Number(match[2])/1000) + '.json');
      if (!response.ok) throw Error('Not available');
      const entry = (await response.json())[id];
      if (!lex.isConnected || version !== lookupVersion) return;
      if (!entry) { out.textContent = 'No dictionary entry for ' + id; return; }
      out.innerHTML = '<p><strong>' + esc(id + ' · ' + (entry.lemma ?? '')) + '</strong></p><p>' +
        esc([entry.translit ?? entry.xlit,entry.pron].filter(Boolean).join(' · ')) + '</p><p>' +
        esc(entry.strongs_def ?? '') + '</p><p>' + esc(entry.derivation ?? '') + '</p><p>KJV renderings: ' + esc(entry.kjv_def ?? '') + '</p>';
    } catch { if (lex.isConnected && version === lookupVersion) out.textContent = 'Dictionary entry unavailable.'; }
  });

  const commentary = document.createElement('div');
  commentary.className = 'panel';
  commentary.innerHTML='<p class="eyebrow">Matthew Henry’s Concise Commentary</p><p class="small muted">Loading…</p>';
  view.querySelector('section').append(commentary);
  fetch('data/study/commentary/' + slug + '.json').then(r=>{if(!r.ok)throw Error('Unavailable');return r.json();}).then(data=>{
    if(!commentary.isConnected)return;
    const overview=e=>e.c1===chapter&&e.c2===chapter&&e.v1===0&&e.v2===0;
    const entries=data.filter(e=>overview(e)||((chapter>e.c1||chapter===e.c1&&verse>=e.v1)&&(chapter<e.c2||chapter===e.c2&&verse<=e.v2)));
    commentary.innerHTML='<p class="eyebrow">Matthew Henry’s Concise Commentary</p>'+
      (entries.length?entries.map(e=>'<details><summary>'+esc(overview(e)?bookName(slug)+' '+chapter+' overview':bookName(slug)+' '+e.c1+':'+e.v1+'–'+e.c2+':'+e.v2)+'</summary><p>'+esc(e.text)+'</p></details>').join(''):'<p class="small muted">No commentary at this numbered address.</p>')+
      '<p class="small muted">Historical interpretation, not Scripture. Public domain; Christian Classics Ethereal Library, via ScriptureDesk. Verse numbering may differ.</p>';
  }).catch(()=>{if(commentary.isConnected)commentary.innerHTML='<p class="eyebrow">Matthew Henry’s Concise Commentary</p><p>Commentary unavailable.</p>';});

  const parallel = document.createElement('div');
  parallel.className = 'panel';
  parallel.innerHTML = '<p class="eyebrow">Parallel translation · BSB</p><p class="small muted">Loading…</p>';
  view.querySelector('section').append(parallel);
  fetch('data/corpus/bsb/' + slug + '.json').then(r => {
    if (!r.ok) throw Error('Unavailable');
    return r.json();
  }).then(b => {
    if (!parallel.isConnected) return;
    const comparison = b.chapters?.[chapter - 1]?.[verse - 1];
    parallel.innerHTML = '<p class="eyebrow">Parallel translation · Berean Standard Bible</p>' +
      (typeof comparison === 'string' ? '<p class="passage">' + esc(comparison) + '</p>' : '<p class="small muted">No verse at this address in BSB.</p>') +
      '<p class="small muted">Public domain · Same numbered address, not independently aligned for versification.</p>';
  }).catch(() => {
    if (parallel.isConnected) parallel.innerHTML = '<p class="eyebrow">Parallel translation · BSB</p><p class="small muted">Translation unavailable.</p>';
  });

  const study = document.createElement('div');
  study.className = 'panel';
  study.innerHTML = '<p class="eyebrow">Related Scripture</p><p class="small muted">Loading cross-references…</p>';
  view.querySelector('section').append(study);
  fetch('data/study/crossrefs/' + slug + '.json').then(r => {
    if (!r.ok) throw Error('Not installed');
    return r.json();
  }).then(data => {
    if (!study.isConnected) return;
    const refs = (data[chapter + '.' + verse] ?? []).map(r => Array.isArray(r) ? ({target:{slug:BOOKS[r[0]]?.slug,chapter:r[1],verse:r[2]},votes:r[3],end:r.length===7?{slug:BOOKS[r[4]]?.slug,chapter:r[5],verse:r[6]}:null}) : r);
    const valid = r => r && BOOK_BY_SLUG.has(r.slug) && Number.isSafeInteger(r.chapter) && r.chapter > 0 && Number.isSafeInteger(r.verse) && r.verse > 0;
    const label = r => bookName(r.slug) + ' ' + r.chapter + ':' + r.verse;
    const links = refs.filter(r => valid(r.target) && (!r.end || valid(r.end))).map(r => {
      const t = r.target;
      return '<a class="item" href="#/understand/' + t.slug + '/' + t.chapter + '/' + t.verse + '">' + esc(label(t) + (r.end ? ' – ' + label(r.end) : '')) + '</a>';
    }).join('');
    study.innerHTML = '<p class="eyebrow">Related Scripture</p><div class="list">' + (links || '<p>No matching references.</p>') + '</div><p class="small muted">OpenBible.info · Creative Commons Attribution. Community-voted references; ranges open at the first verse. Verify context and numbering.</p>';
  }).catch(() => {
    if (study.isConnected) study.innerHTML = '<p class="eyebrow">Related Scripture</p><p class="small muted">Cross-reference data is not installed or unavailable offline.</p>';
  });

  // Sourced historical commentary and identifier concordance. No generated quotations.
  const original=document.createElement('div');
  original.className='panel';
  original.innerHTML='<p class="eyebrow">Original-language interlinear</p><p class="small muted">Loading verified source records…</p>';
  view.querySelector('section').append(original);
  fetch('data/study/interlinear/'+slug+'.manifest.json').then(r=>{if(!r.ok)throw Error('Not installed');return r.json();}).then(async manifest=>{
    const shard=manifest.chapters?.[chapter];
    if(typeof shard!=='string'||! /^[a-z0-9]+-\d+\.json$/.test(shard))throw Error('No chapter data');
    const response=await fetch('data/study/interlinear/'+shard);if(!response.ok)throw Error('Unavailable');
    const data=await response.json(),words=data[chapter+'.'+verse]??[];
    if(!original.isConnected)return;
    original.innerHTML='<p class="eyebrow">Original-language interlinear · STEPBible</p>'+
      (words.length?'<div class="list">'+words.map(w=>'<details><summary><strong lang="'+(book.testament==='OT'?'he':'grc')+'">'+esc(w[1])+'</strong> · '+esc(w[3])+'</summary><p>'+esc(w[2])+'</p><p>Identifiers: '+esc(w[4])+'</p><p>Morphology: '+esc(w[5])+'</p><p>Source reference/type: '+esc(w[0])+'</p><p>'+esc(w[6])+'</p><p>'+esc(w[7])+'</p></details>').join('')+'</div>':'<p>No word records at this numbered address.</p>')+
      '<p class="small muted">Data created by STEPBible.org based on work at Tyndale House Cambridge · CC BY 4.0. Source edition and variants are shown, not mapped to individual WEB words. <a href="https://STEPBible.github.io/STEPBible-Data/">Source</a>.</p>';
  }).catch(()=>{if(original.isConnected)original.innerHTML='<p class="eyebrow">Original-language interlinear</p><p class="small muted">Original-language source data is unavailable for this numbered address. Check connectivity or source versification; no word alignment is inferred.</p>';});
  const concordance=document.createElement('div');
  concordance.className='panel';
  concordance.innerHTML='<p class="eyebrow">Original-language identifiers &amp; glosses</p><p class="small muted">Loading…</p>';
  view.querySelector('section').append(concordance);
  fetch('data/study/concordance/'+slug+'.json').then(r=>{if(!r.ok)throw Error('Unavailable');return r.json();}).then(data=>{
    if(!concordance.isConnected)return;
    const words=data[chapter+'.'+verse]??[];
    concordance.innerHTML='<p class="eyebrow">Original-language identifiers &amp; glosses</p><div class="list">'+
      (words.length?words.map(w=>'<button class="btn ghost" data-strong="'+esc(w[0])+'">'+esc(w[1])+' · '+esc(w[0])+'</button>').join(''):'<p>No indexed identifiers at this address.</p>')+
      '</div><div aria-live="polite" class="small"></div><button class="btn ghost" data-occurrences hidden>Find indexed occurrences</button><div data-occurrence-results aria-live="polite"></div><p class="small muted">STEPBible.org / Tyndale House Cambridge via ScriptureDesk · CC BY 4.0. Selected source identifiers and contextual glosses; not WEB word alignment or full morphology. Verify versification.</p>';
    const output=concordance.querySelector('[aria-live]');
    const occurrenceButton=concordance.querySelector('[data-occurrences]');
    const occurrenceResults=concordance.querySelector('[data-occurrence-results]');
    let currentId=null,occurrenceRun=0;
    occurrenceButton.addEventListener('click',async()=>{
      const id=currentId,run=++occurrenceRun;if(!id)return;
      occurrenceButton.disabled=true;occurrenceResults.textContent='Searching indexed concordance…';
      try{const books=[];for(const b of BOOKS){if(run!==occurrenceRun||!concordance.isConnected)return;const response=await fetch('data/study/concordance/'+b.slug+'.json');if(!response.ok)throw Error('Unavailable');books.push({slug:b.slug,entries:await response.json()});}
        if(run!==occurrenceRun||!concordance.isConnected)return;
        const matches=identifierOccurrences(books,id,200);
        occurrenceResults.innerHTML='<p>'+esc(id)+' · '+matches.length+(matches.length===200?' (first 200)':'')+' indexed verse addresses</p>'+matches.map(r=>'<a class="item" href="#/understand/'+r.slug+'/'+r.chapter+'/'+r.verse+'">'+esc(bookName(r.slug)+' '+r.chapter+':'+r.verse+' · '+r.count+' tag(s)')+'</a>').join('');
      }catch{if(run===occurrenceRun)occurrenceResults.textContent='Concordance search unavailable.';}finally{if(run===occurrenceRun)occurrenceButton.disabled=false;}
    });
    concordance.addEventListener('click',async ev=>{
      const b=ev.target.closest('[data-strong]');if(!b)return;
      const id=b.dataset.strong;if(!/^[GH][0-9]{1,5}$/.test(id))return;
      currentId=id;occurrenceRun++;occurrenceButton.hidden=false;occurrenceButton.disabled=false;occurrenceResults.textContent='';
      output.textContent='Loading '+id+'…';
      try{const shard=id[0]+Math.floor(Number(id.slice(1))/1000);
        const r=await fetch('data/study/strongs/'+shard+'.json');if(!r.ok)throw Error('Unavailable');
        const data=await r.json(),entry=data[id];
        output.textContent=entry?Object.entries(entry).filter(([k,v])=>typeof v==='string').map(([k,v])=>k+': '+v).join(' · '):'No dictionary entry for '+id;
      }catch{output.textContent='Dictionary unavailable.';}
    });
  }).catch(()=>{if(concordance.isConnected)concordance.innerHTML='<p class="eyebrow">Original-language identifiers</p><p class="small muted">Concordance unavailable.</p>';});

  view.querySelector('.seg').addEventListener('click', ev => {
    const b = ev.target.closest('[data-depth]');
    if (b) location.hash = `#/understand/${slug}/${chapter}/${verse}?d=${b.dataset.depth}`;
  });
  view.querySelector('[data-act="read"]').addEventListener('click', () => speakText(text));
}

/* ---------------------------------------------------------------- customize */

let customizationBaseline=null;
function renderCustomize() {
  customizationBaseline??={...state.prefs};
  const {theme, font, size, lineHeight} = state.prefs;
  view.innerHTML = `
    <a class="ref-line" href="#/more">← More</a>
    <p class="eyebrow" style="margin-top:12px">Make it yours</p>
    <h1>Customize</h1>
    <p class="lede">Type, spacing and colour for the reading screen. Everything applies as you move it.</p>

    <div class="card">
      <p class="eyebrow">Typeface</p>
      <div class="seg" role="tablist" aria-label="Typeface">
        ${['serif', 'sans'].map(f => `<button data-font-opt="${f}" role="tab" aria-selected="${font === f}">${f === 'serif' ? 'Aa Serif' : 'Aa Sans'}</button>`).join('')}
      </div>
      <label class="field" style="margin-top:14px">Text size · ${size}px
        <input type="range" id="size" min="16" max="40" step="1" value="${size}">
      </label>
      <label class="field">Line spacing · ${lineHeight.toFixed(2)}
        <input type="range" id="line" min="1.3" max="2.4" step="0.05" value="${lineHeight}">
      </label>
      <label class="field">Reading margins<input id="reading-margin" type="range" min="0" max="48" value="${state.prefs.margin??0}"></label><label class="field">Verse spacing<input id="verse-spacing" type="range" min="0" max="24" value="${state.prefs.verseSpacing??0}"></label>
      <div class="panel panel-quiet">
        <p class="eyebrow">Preview</p>
        <p class="passage" style="margin:0">For God so loved the world, that he gave his one and only Son.</p>
      </div>
    </div>

    <div class="card" style="margin-top:14px">
      <p class="eyebrow">Background</p>
      <div class="seg" role="tablist" aria-label="Theme">
        ${THEMES.map(t => `<button data-theme-opt="${t}" role="tab" aria-selected="${theme === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}
      </div>
      <p class="eyebrow" style="margin-top:16px">Highlight colours</p>
      <div class="swatches">
        ${HIGHLIGHT_COLORS.map(c => `<button class="swatch" data-color-preview="${c.id}" aria-label="${c.label}" style="background:${c.value}"></button>`).join('')}
      </div>
      <div class="row" style="margin-top:14px">
        <button class="btn primary" id="save-theme">Save theme</button>
        <button class="btn ghost" id="reset-theme">Reset</button><button class="btn ghost" id="undo-theme">Undo session changes</button>
      </div>
    </div>`;

  const setPref = (k, v) => { state.prefs[k] = v; applyPrefs(); persist(); };
  for(const [id,key] of [['reading-margin','margin'],['verse-spacing','verseSpacing']]){const input=document.getElementById(id);input.oninput=()=>{state.prefs[key]=Number(input.value);applyPrefs();};input.onchange=persist;}
  document.getElementById('undo-theme').onclick=()=>{state.prefs={...customizationBaseline};applyPrefs();persist();renderCustomize();};
  view.querySelectorAll('[data-font-opt]').forEach(b => b.addEventListener('click', () => { setPref('font', b.dataset.fontOpt); renderCustomize(); }));
  view.querySelectorAll('[data-theme-opt]').forEach(b => b.addEventListener('click', () => { setPref('theme', b.dataset.themeOpt); renderCustomize(); }));
  const sizeInput = document.getElementById('size');
  sizeInput.addEventListener('input', () => {
    state.prefs.size = Number(sizeInput.value);
    applyPrefs();
    sizeInput.closest('label').firstChild.textContent = `Text size · ${state.prefs.size}px `;
  });
  sizeInput.addEventListener('change', persist);
  const lineInput = document.getElementById('line');
  lineInput.addEventListener('input', () => {
    state.prefs.lineHeight = Number(lineInput.value);
    applyPrefs();
    lineInput.closest('label').firstChild.textContent = `Line spacing · ${state.prefs.lineHeight.toFixed(2)} `;
  });
  lineInput.addEventListener('change', persist);
  view.querySelectorAll('[data-color-preview]').forEach(b => b.addEventListener('click', () => toast(`${b.getAttribute('aria-label')} is used for highlights while reading`)));
  document.getElementById('save-theme').addEventListener('click', () => { persist(); customizationBaseline={...state.prefs}; toast('Theme saved'); });
  document.getElementById('reset-theme').addEventListener('click', () => {
    state.prefs.size = 21; state.prefs.lineHeight = 1.75; state.prefs.font = 'serif'; state.prefs.theme = 'night'; state.prefs.margin=0;state.prefs.verseSpacing=0;
    applyPrefs(); persist(); renderCustomize(); toast('Theme reset');
  });
}

/* ---------------------------------------------------------------- my library */

async function renderSaved(r) {
  const tab = ['highlights', 'bookmarks', 'notes'].includes(r.query.tab) ? r.query.tab : 'highlights';
  const hl = Object.entries(state.highlights).map(([k, color]) => {
    const [slug, chapter, verse] = k.split('.');
    return {slug, chapter: Number(chapter), verse: Number(verse), color, key: k};
  });
  const folders=[...new Set(state.bookmarks.map(b=>b.folder).filter(Boolean))].sort();
  const folder=r.query.folder??'';
  const filteredBookmarks=state.bookmarks.filter(b=>!folder||(folder==='__pinned__'?b.pinned:b.folder===folder)).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
  const tabs = [['highlights', `Highlights (${hl.length})`], ['bookmarks', `Bookmarks (${state.bookmarks.length})`], ['notes', `Notes (${state.notes.length})`]];

  let body = '';
  if (tab === 'highlights') {
    body = hl.length ? `<div class="list">${hl.slice(0, 300).map(h => {
      const swatch = HIGHLIGHT_COLORS.find(c => c.id === h.color)?.value ?? 'var(--accent-2)';
      return `<a class="item" href="#/read/${h.slug}/${h.chapter}" style="text-decoration:none;color:inherit">
        <div class="item-top"><h3 style="margin:0">${esc(formatReference(h))}</h3>
          <span class="swatch" style="width:16px;height:16px;background:${swatch}"></span></div>
        <span class="muted small">${esc(bookName(h.slug))} ${h.chapter}</span>
      </a>`;
    }).join('')}</div>` : `<div class="panel"><p class="muted" style="margin:0">No highlights yet. Tap a verse while reading and pick a colour.</p></div>`;
  } else if (tab === 'bookmarks') {
    body = '<label class="field">Folder<select id="bookmark-folder"><option value="">All bookmarks</option><option value="__pinned__" '+(folder==='__pinned__'?'selected':'')+'>Pinned</option>'+folders.map(f=>'<option value="'+esc(f)+'" '+(folder===f?'selected':'')+'>'+esc(f)+'</option>').join('')+'</select></label><div class="list">'+filteredBookmarks.slice(0,300).map(b=>'<article class="item"><a class="ref-line" href="#/'+(b.edition==='bsb'?'edition':'read')+'/'+esc(b.slug)+'/'+b.chapter+'?v='+b.verse+'">'+esc(formatReference(b))+'</a><p class="small muted">'+esc(b.folder||'Unfiled')+'</p><div class="row"><button class="btn ghost" data-pin="'+esc(b.id)+'">'+(b.pinned?'Unpin':'Pin')+'</button><button class="btn ghost" data-folder="'+esc(b.id)+'">Set folder</button></div></article>').join('')+'</div>';
  } else {
    body = state.notes.length ? `<div class="list">${state.notes.map(n => `
      <article class="item">
        <div class="item-top"><h3 style="margin:0">${esc(n.title || 'Untitled')}</h3><span class="meta">${new Date(n.createdAt).toLocaleDateString()}</span></div>
        ${n.ref?.label ? `<a class="ref-line" href="#/read/${n.ref.slug}/${n.ref.chapter}">${esc(n.ref.label)}</a>` : ''}
        <p style="margin:0">${esc(n.body.length > 180 ? n.body.slice(0, 180) + '…' : n.body)}</p>
        <div class="row tight"><a class="btn ghost" href="#/journal/edit/${n.id}">Edit</a></div>
      </article>`).join('')}</div>` : `<div class="panel"><p class="muted" style="margin:0">No notes yet. Write one from any verse.</p></div>`;
  }

  view.className = 'grid';
  view.innerHTML = `
    <section>
      <p class="eyebrow">Saved on this device</p>
      <h1>My Library</h1>
      <div class="seg" role="tablist" aria-label="Library" style="margin:12px 0 16px">
        ${tabs.map(([id, label]) => `<button data-lib="${id}" role="tab" aria-selected="${tab === id}">${label}</button>`).join('')}
      </div>
      ${body}
    </section>
    <aside class="aside">
      <div class="panel">
        <p class="eyebrow">Everything here</p>
        <div class="stack" style="gap:8px">
          <div class="row" style="justify-content:space-between"><span class="muted small">Highlights</span><strong>${hl.length}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Bookmarks</span><strong>${state.bookmarks.length}</strong></div>
          <div class="row" style="justify-content:space-between"><span class="muted small">Notes</span><strong>${state.notes.length}</strong></div>
        </div>
      </div>
      <div class="panel panel-quiet">
        <p class="eyebrow">Export</p>
        <p class="small muted">Take everything with you as one file.</p>
        <button class="btn wide" id="export-lib" style="margin-top:8px">Export library</button>
      </div>
    </aside>`;

  view.querySelector('.seg').addEventListener('click', ev => {
    const b = ev.target.closest('[data-lib]');
    if (b) location.hash = `#/saved?tab=${b.dataset.lib}`;
  });
  const folderSelect=document.getElementById('bookmark-folder');if(folderSelect)folderSelect.onchange=()=>{location.hash='#/saved?tab=bookmarks&folder='+encodeURIComponent(folderSelect.value);};
  view.querySelectorAll('[data-pin],[data-folder]').forEach(b=>b.onclick=()=>{const entry=state.bookmarks.find(x=>x.id===(b.dataset.pin??b.dataset.folder));if(!entry)return;if(b.dataset.pin)entry.pinned=!entry.pinned;else{const v=prompt('Bookmark folder (blank removes folder)',entry.folder??'');if(v===null)return;entry.folder=v.trim().slice(0,80);}persist();renderSaved(r);});
  document.getElementById('export-lib').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([deviceBackup(state)], {type: 'application/json'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ADAPT2US-library-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('Library exported');
  });
}

/* ---------------------------------------------------------------- calendar */

const CAL_KEY = 'adapt2us-calendar-v1';
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function readCal() {
  try { const v = JSON.parse(localStorage.getItem(CAL_KEY) ?? '{}'); return {events: Array.isArray(v.events) ? v.events : [],quietStart:v.quietStart??'22:00',quietEnd:v.quietEnd??'07:00'}; }
  catch { return {events: []}; }
}
function writeCal(v) { localStorage.setItem(CAL_KEY, JSON.stringify(v)); }

function renderCalendar(r) {
  const cal = readCal();
  const today = new Date();
  const monthParam = /^\d{4}-\d{2}$/.test(r.query.m ?? '') ? r.query.m : `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const [yy, mm] = monthParam.split('-').map(Number);
  const first = new Date(yy, mm - 1, 1);
  const monthName = first.toLocaleDateString(undefined, {month: 'long', year: 'numeric'});
  const startPad = first.getDay();
  const daysInMonth = new Date(yy, mm, 0).getDate();
  const selected = validDate(r.query.d) ? r.query.d : iso(today);
  const prev = new Date(yy, mm - 2, 1);
  const next = new Date(yy, mm, 1);
  const prevM = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
  const nextM = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
  const dayEvents = occurrences(cal.events,selected,selected);
  const upcoming = occurrences(cal.events,iso(today),shiftDate(iso(today),365)).slice(0,4);

  const cells = [];
  for (let i = 0; i < startPad; i++) cells.push(`<span class="cal-cell is-other"></span>`);
  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${yy}-${String(mm).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const count = cal.events.filter(e => occursOn(e,key)).length;
    cells.push(`<button class="cal-cell${key === iso(today) ? ' is-today' : ''}${key === selected ? ' is-sel' : ''}" data-day="${key}">
      <span>${d}</span>${count ? `<i class="cal-dot"></i>` : ''}
    </button>`);
  }

  view.className = 'grid';
  view.innerHTML = `
    <section>
      <p class="eyebrow">Rhythm and reminders</p>
      <h1>Calendar</h1>
      <button class="btn" id="export-calendar">Export calendar (.ics)</button>
      <div class="panel" style="margin-top:10px"><p class="eyebrow">Device reminders</p><label>Quiet from <input type="time" id="quiet-start" value="${esc(cal.quietStart??"22:00")}"></label><label>Until <input type="time" id="quiet-end" value="${esc(cal.quietEnd??"07:00")}"></label><button class="btn" id="schedule-native">Schedule device reminders</button><button class="btn ghost" id="clear-native">Cancel device reminders</button><p id="native-reminder-status" role="status"></p><p class="small muted">Native app only. Schedules the next 30 prayer days and upcoming enabled events, up to 60 alerts, using this device’s local timezone. Quiet-hour events are skipped. Private event details never appear on the lock screen. Reschedule after changing events or time zone.</p></div>
      <div class="panel" style="margin-top:14px">
        <div class="row" style="justify-content:space-between;align-items:center">
          <a class="icon-btn" href="#/calendar?m=${prevM}&d=${selected}" aria-label="Previous month">‹</a>
          <strong style="font-size:16px">${esc(monthName)}</strong>
          <a class="icon-btn" href="#/calendar?m=${nextM}&d=${selected}" aria-label="Next month">›</a>
        </div>
        <div class="cal-head">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(d => `<span>${d}</span>`).join('')}</div>
        <div class="cal-grid">${cells.join('')}</div>
      </div>

      <div class="panel" style="margin-top:14px">
        <p class="eyebrow">${new Date(selected + 'T12:00:00').toLocaleDateString(undefined, {weekday: 'long', month: 'short', day: 'numeric'})}</p>
        <div class="list">
          ${dayEvents.length ? dayEvents.map(e => `
            <div class="item">
              <div class="item-top"><h3 style="margin:0">${esc(e.title)}</h3><span class="meta">${esc(e.time ?? '')}</span></div>
              <div class="row tight">
                <span class="chip${e.remind ? ' live' : ''}">${e.remind ? 'Reminder on' : 'No reminder'}</span>
                <button class="btn ghost" data-remind="${e.id}">${e.remind ? 'Mute' : 'Remind me'}</button>
                <button class="btn ghost" data-edit-event="${esc(e.id)}">Reschedule series</button><button class="btn ghost danger" data-drop="${esc(e.id)}">Remove series</button>
              </div>
            </div>`).join('') : '<p class="muted small" style="margin:0">Nothing on this day yet.</p>'}
        </div>
        <form id="event-form" class="stack" style="margin-top:14px">
          <label class="field">What is it?
            <input type="text" name="title" placeholder="Bible study, evening prayer…" maxlength="120" required>
          </label>
          <label class="field">Time
            <input type="time" name="time" value="19:00">
          </label>
          <label class="field">Repeat<select name="repeat"><option value="none">Never</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly (same date)</option></select></label><label class="field">Repeat until (optional)<input type="date" name="until"></label><label class="field">Duration in minutes<input type="number" name="duration" min="0" max="1440" value="0"></label><button class="btn primary" type="submit">Add event</button>
        </form>
      </div>
    </section>
    <aside class="aside">
      <div class="panel">
        <p class="eyebrow">Coming up</p>
        <div class="list">
          ${upcoming.length ? upcoming.map(e => `
            <a class="item" href="#/calendar?d=${e.date}&m=${e.date.slice(0, 7)}" style="text-decoration:none;color:inherit">
              <div class="item-top"><h3 style="margin:0">${esc(e.title)}</h3><span class="meta">${esc(e.time ?? '')}</span></div>
              <span class="muted small">${new Date(e.date + 'T12:00:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}</span>
            </a>`).join('') : '<p class="muted small" style="margin:0">No events saved yet.</p>'}
        </div>
      </div>
      <div class="panel panel-quiet">
        <p class="eyebrow">Honest note</p>
        <p class="small muted" style="margin:0">Events and reminder flags are stored on this device. On the web, use calendar export. The native app can schedule private device-local reminders with permission. No server push notifications are used.</p>
      </div>
    </aside>`;

  for(const id of ['quiet-start','quiet-end'])document.getElementById(id).addEventListener('change',()=>{const next=readCal();next.quietStart=document.getElementById('quiet-start').value||'22:00';next.quietEnd=document.getElementById('quiet-end').value||'07:00';writeCal(next);clearNativeReminders().catch(()=>{});});
  document.getElementById('schedule-native').addEventListener('click', async()=>{
    const output=document.getElementById('native-reminder-status');
    try{const count=await scheduleNativeReminders(readCal().events,readPrayerSettings(),document.getElementById('quiet-start').value,document.getElementById('quiet-end').value);output.textContent=count+' device reminders scheduled.';}catch(e){output.textContent=e.message;}
  });
  document.getElementById('clear-native').addEventListener('click',async()=>{
    const output=document.getElementById('native-reminder-status');
    try{output.textContent=await clearNativeReminders()?'Device reminders canceled.':'Native app required.';}catch(e){output.textContent=e.message;}
  });
  document.getElementById('export-calendar').addEventListener('click', () => {
    const url=URL.createObjectURL(new Blob([calendarICS(readCal().events)],{type:'text/calendar;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='ADAPT2US-Bible-calendar.ics';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
  });
  view.querySelector('.cal-grid').addEventListener('click', ev => {
    const b = ev.target.closest('[data-day]');
    if (b) location.hash = `#/calendar?d=${b.dataset.day}&m=${b.dataset.day.slice(0, 7)}`;
  });
  view.querySelector('section').addEventListener('click', ev => {
    const edit=ev.target.closest('[data-edit-event]');if(edit){const next=readCal(),e=next.events.find(x=>x.id===edit.dataset.editEvent);if(!e)return;const date=prompt('New series start (YYYY-MM-DD)',e.date);if(date===null)return;if(!validDate(date))return toast('Invalid date.');const time=prompt('Time (HH:MM or blank)',e.time);if(time===null)return;if(time&&!/^(?:[01]\\d|2[0-3]):[0-5]\\d$/.test(time))return toast('Invalid time.');e.date=date;e.time=time;Object.assign(e,normalizeSchedule(e));writeCal(next);clearNativeReminders().catch(()=>{});location.hash='#/calendar?d='+date+'&m='+date.slice(0,7);renderCalendar(parseHash());return;}
    const rm = ev.target.closest('[data-remind]');
    if (rm) {
      const next = readCal();
      const e = next.events.find(x => x.id === rm.dataset.remind);
      if (e) e.remind = !e.remind;
      writeCal(next); clearNativeReminders().catch(()=>{}); renderCalendar(r); return;
    }
    const dr = ev.target.closest('[data-drop]');
    if (dr) {
      const next = readCal();
      next.events = next.events.filter(x => x.id !== dr.dataset.drop);
      writeCal(next); clearNativeReminders().catch(()=>{}); toast('Event removed'); renderCalendar(r);
    }
  });
  document.getElementById('event-form').addEventListener('submit', ev => {
    ev.preventDefault();
    const data = new FormData(ev.target);
    const title = String(data.get('title') ?? '').trim();
    if (!title) return toast('Give the event a name.');
    const next = readCal();
    const event={id:cryptoId(),date:selected,time:String(data.get('time')??''),title,remind:true,repeat:String(data.get('repeat')),until:String(data.get('until')??''),duration:Number(data.get('duration'))};
    if(event.until&&(!validDate(event.until)||event.until<event.date))return toast('Repeat end must be on or after the start.');
    next.events.push({...event,...normalizeSchedule(event)});
    writeCal(next);
    toast('Event added');
    renderCalendar(r);
  });
}

/* ---------------------------------------------------------------- prayer extras */

const PRAYER_SETTINGS_KEY = 'adapt2us-prayer-settings-v1';
let prayerTimer = null;
let prayerElapsed = 0;

function readPrayerSettings() {
  try { return {time: '19:00', remind: true, ...JSON.parse(localStorage.getItem(PRAYER_SETTINGS_KEY) ?? '{}')}; }
  catch { return {time: '19:00', remind: true}; }
}

function renderPrayerExtras() {
  const cfg = readPrayerSettings();
  const mm = String(Math.floor(prayerElapsed / 60)).padStart(2, '0');
  const ss = String(prayerElapsed % 60).padStart(2, '0');
  return `
    <div class="panel">
      <p class="eyebrow">My prayer time</p>
      <div class="row" style="justify-content:space-between">
        <strong style="font-size:22px;font-variant-numeric:tabular-nums">${esc(cfg.time)}</strong>
        <label class="switch"><input type="checkbox" id="prayer-remind" ${cfg.remind ? 'checked' : ''}><span></span></label>
      </div>
      <input type="time" id="prayer-time" value="${esc(cfg.time)}" aria-label="Prayer time" style="margin-top:10px">
      <p class="muted small" style="margin:8px 0 0">Saved on this device. Schedule native device reminders in Calendar, or export the calendar on the web.</p>
    </div>
    <div class="panel panel-quiet">
      <p class="eyebrow">Prayer timer</p>
      <p class="timer-display" id="timer-display">${mm}:${ss}</p>
      <div class="row" style="margin-top:10px">
        <button class="btn primary" id="timer-toggle">${prayerTimer ? 'Pause' : 'Start'}</button>
        <button class="btn ghost" id="timer-reset">Reset</button>
      </div>
    </div>`;
}

function bindPrayerExtras() {
  const timeInput = document.getElementById('prayer-time');
  const remind = document.getElementById('prayer-remind');
  const saveCfg = () => {
    const next = {...readPrayerSettings(), time: timeInput.value || '19:00', remind: remind.checked};
    localStorage.setItem(PRAYER_SETTINGS_KEY, JSON.stringify(next)); clearNativeReminders().catch(()=>{});
    const strong = timeInput.previousElementSibling?.querySelector('strong');
    if (strong) strong.textContent = next.time;
    toast('Prayer time saved');
  };
  timeInput?.addEventListener('change', saveCfg);
  remind?.addEventListener('change', saveCfg);

  document.getElementById('timer-toggle')?.addEventListener('click', ev => {
    if (prayerTimer) {
      clearInterval(prayerTimer); prayerTimer = null; ev.target.textContent = 'Start';
      return;
    }
    ev.target.textContent = 'Pause';
    prayerTimer = setInterval(() => {
      prayerElapsed += 1;
      const el = document.getElementById('timer-display');
      if (!el) { clearInterval(prayerTimer); prayerTimer = null; return; }
      el.textContent = `${String(Math.floor(prayerElapsed / 60)).padStart(2, '0')}:${String(prayerElapsed % 60).padStart(2, '0')}`;
    }, 1000);
  });
  document.getElementById('timer-reset')?.addEventListener('click', () => {
    if (prayerTimer) { clearInterval(prayerTimer); prayerTimer = null; }
    prayerElapsed = 0;
    const el = document.getElementById('timer-display');
    if (el) el.textContent = '00:00';
    const btn = document.getElementById('timer-toggle');
    if (btn) btn.textContent = 'Start';
  });
}

/* ---------------------------------------------------------------- family profile */

const PROFILE_KEY = 'adapt2us-profile-v1';

function renderProfile() {
  let p = {name: '', household: '', goal: ''};
  try { p = {...p, ...JSON.parse(localStorage.getItem(PROFILE_KEY) ?? '{}')}; } catch {}
  view.innerHTML = `
    <a class="ref-line" href="#/more">← More</a>
    <p class="eyebrow" style="margin-top:12px">Family profile</p>
    <h1>Family profile</h1>
    <p class="lede">Kept on this device only. It shapes the greeting and nothing else yet.</p>
    <form id="profile-form" class="card">
      <label class="field">Your name
        <input type="text" name="name" value="${esc(p.name)}" placeholder="What should the app call you?" maxlength="60">
      </label>
      <label class="field">Household
        <input type="text" name="household" value="${esc(p.household)}" placeholder="e.g. The Farm household" maxlength="80">
      </label>
      <label class="field">Reading goal
        <input type="text" name="goal" value="${esc(p.goal)}" placeholder="e.g. One chapter a day" maxlength="120">
      </label>
      <button class="btn primary" type="submit">Save profile</button>
    </form>
    <div class="panel panel-quiet" style="margin-top:14px">
      <p class="eyebrow">Privacy</p>
      <p class="small muted" style="margin:0">Nothing here is uploaded. It stays in this browser until you erase local data in Settings.</p>
    </div>`;
  document.getElementById('profile-form').addEventListener('submit', ev => {
    ev.preventDefault();
    const data = new FormData(ev.target);
    localStorage.setItem(PROFILE_KEY, JSON.stringify({
      name: String(data.get('name') ?? '').trim(),
      household: String(data.get('household') ?? '').trim(),
      goal: String(data.get('goal') ?? '').trim(),
    }));
    toast('Profile saved');
    route();
  });
}

/* ---------------------------------------------------------------- bookmarks */

async function renderBookmarks() {
  corpusIndex ??= await loadIndex();
  const grouped = state.bookmarks;
  view.innerHTML = `
    <h1>Bookmarks</h1>
    <p class="muted small">${grouped.length} saved ${grouped.length === 1 ? 'verse' : 'verses'}.</p>
    <div class="list" style="margin-top:16px">
      ${grouped.length ? await Promise.all(grouped.slice(0, 200).map(async b => {
        let text = '';
        try { text = (await loadChapter(b.slug, b.chapter)).verses[b.verse - 1] ?? ''; } catch {}
        return `<article class="item">
          <div class="item-top">
            <a class="ref-line" href="#/read/${b.slug}/${b.chapter}">${esc(formatReference(b))}</a>
            <button class="btn ghost danger" data-unbookmark="${esc(b.id)}">Remove</button>
          </div>
          <p>${esc(text.slice(0, 200))}${text.length > 200 ? '…' : ''}</p>
        </article>`;
      })).then(h => h.join('')) : `<div class="card"><p class="muted" style="margin:0">No bookmarks yet. Tap a verse while reading to save one.</p></div>`}
    </div>`;
  view.addEventListener('click', ev => {
    const b = ev.target.closest('[data-unbookmark]');
    if (!b) return;
    state.bookmarks = state.bookmarks.filter(x => x.id !== b.dataset.unbookmark);
    persist(); toast('Bookmark removed'); renderBookmarks();
  }, {once: true});
}

/* ---------------------------------------------------------------- more + settings */

function renderSync(){
  view.innerHTML='<a class="ref-line" href="#/more">← More</a><h1>Private encrypted sync</h1><p class="muted">Optional adult-account transfer. Nothing is sent until you choose to upload. Keep an independent local backup; losing your encryption passphrase makes the remote copy unreadable. Use only a server you administer.</p><button class="btn primary" data-open-account>Sign in or manage account</button><button class="btn" id="sync-use-account">Use signed-in account</button><form class="card" id="sync-login"><label class="field">Server HTTPS origin<input name="server" type="url" required autocomplete="off"></label><label class="field">Account email<input name="email" type="email" required autocomplete="username"></label><label class="field">Account password<input name="password" type="password" required autocomplete="current-password"></label><button class="btn primary" type="submit">Connect</button></form><div class="card" id="sync-actions" hidden><label class="field">Backup encryption passphrase<input type="password" id="sync-pass" autocomplete="off" minlength="12"></label><button class="btn" data-sync="inspect">Check remote revision</button> <button class="btn" data-sync="upload">Upload encrypted backup</button> <button class="btn" data-sync="restore">Download and restore</button> <button class="btn" data-sync="merge">Reconcile changes</button><p class="small muted">Reconciliation requires a common backup from this connected session (established by a successful upload or restore). Conflicting edits are never silently overwritten.</p> <button class="btn danger" data-sync="delete">Delete remote backup</button> <button class="btn" data-sync="disconnect">Disconnect</button></div><p id="sync-status" role="status"></p>';
  const form=view.querySelector('#sync-login'),actions=view.querySelector('#sync-actions'),status=view.querySelector('#sync-status');
  let origin=null,token=null,revision=null,locked=false,ancestor=null,sharedId=null,sharedSession=null;const useAccount=view.querySelector('#sync-use-account');useAccount.onclick=()=>{if(locked)return;const info=account.info;if(!info){status.textContent='Sign in first.';return;}sharedId=info.id;sharedSession=info.session;origin=info.origin;token=null;revision=null;ancestor=null;form.hidden=true;actions.hidden=false;status.textContent='Connected using your verified account. Nothing uploaded.';};const request=(o,path,body,t,method='POST')=>sharedId?(account.info?.id===sharedId&&account.info?.session===sharedSession&&account.info?.origin===origin?account.shared(path,method,body):Promise.reject(Error('Account changed. Reconnect.'))):syncRequest(o,path,body,t,method);
  form.addEventListener('submit',async ev=>{
    ev.preventDefault();if(locked)return;locked=true;
    try{sharedId=null;const data=new FormData(form);origin=syncEndpoint(String(data.get('server')));const auth=await syncRequest(origin,'/api/collections/users/auth-with-password',{identity:data.get('email'),password:data.get('password')});
      if(!auth.token)throw Error('Authentication failed');token=auth.token;form.reset();form.hidden=true;actions.hidden=false;status.textContent='Connected. Check the remote revision first.';
    }catch(e){status.textContent=e.message;}finally{locked=false;}
  });
  actions.addEventListener('click',async ev=>{
    const button=ev.target.closest('[data-sync]');if(!button||locked||(!token&&!sharedId))return;
    const action=button.dataset.sync;
    if(action==='disconnect'){token=null;sharedId=null;origin=null;revision=null;ancestor=null;actions.querySelector('#sync-pass').value='';actions.hidden=true;form.hidden=false;status.textContent='Disconnected';return;}
    locked=true;const pass=actions.querySelector('#sync-pass').value;
    try{
      if(action==='inspect'){const remote=await request(origin,'/api/adapt2us/snapshot',undefined,token,'GET');revision=remote.revision;status.textContent='Remote revision '+revision+'. Inspecting does not merge your data.';}
      if(action==='upload'){if(revision===null)throw Error('Check the remote revision first.');if(!confirm('Replace the remote encrypted backup with this device? This is not an automatic merge.'))return;
        const serialized=deviceBackup(state);const envelope=await encryptSnapshot(serialized,pass);const result=await request(origin,'/api/adapt2us/snapshot',{revision,envelope},token);revision=result.revision;ancestor=JSON.parse(serialized);status.textContent='Encrypted backup uploaded at revision '+revision+'.';}
      if(action==='restore'){const remote=await request(origin,'/api/adapt2us/snapshot',undefined,token,'GET');if(!remote.envelope)throw Error('No remote backup exists.');
        const raw=JSON.parse(await decryptSnapshot(remote.envelope,pass));if(!confirm('Replace local Bible data with the decrypted remote backup? Export your local backup first.'))return;
        state=restoreDeviceBackup(raw);clearNativeReminders().catch(()=>{});applyPrefs();revision=remote.revision;ancestor=JSON.parse(deviceBackup(state));status.textContent='Remote backup restored.';}
      if(action==='merge'){if(!ancestor)throw Error('No agreed common backup in this session. Export your local backup and establish a common version first.');const remote=await request(origin,'/api/adapt2us/snapshot',undefined,token,'GET');if(!remote.envelope)throw Error('Remote backup absent or deleted; no automatic resurrection.');const local=JSON.parse(deviceBackup(state)),other=JSON.parse(await decryptSnapshot(remote.envelope,pass));normalize(other);const {merged,conflicts}=mergeSnapshots(ancestor,local,other);if(conflicts.length){status.textContent='Merge stopped: '+conflicts.length+' conflicting fields or records. Local and remote copies unchanged. Export both before manual reconciliation.';return;}normalize(merged);if(!confirm('Apply non-conflicting merged changes and upload the encrypted merged backup? Export your local backup first.'))return;if(deviceBackup(state).replace(/"exportedAt":\s*"[^"]*"/,'')!==JSON.stringify(local,null,2).replace(/"exportedAt":\s*"[^"]*"/,''))throw Error('Local data changed; retry reconciliation.');const envelope=await encryptSnapshot(JSON.stringify(merged),pass);const result=await request(origin,'/api/adapt2us/snapshot',{revision:remote.revision,envelope},token);revision=result.revision;ancestor=merged;state=restoreDeviceBackup(merged);clearNativeReminders().catch(()=>{});applyPrefs();status.textContent='Merged and saved at revision '+revision+'.';}
      if(action==='delete'){if(revision===null)throw Error('Check remote revision first.');if(!confirm('Permanently delete the remote backup?'))return;await request(origin,'/api/adapt2us/snapshot',{revision},token,'DELETE');revision=null;ancestor=null;status.textContent='Remote backup deleted. Check revision before uploading again.';}
    }catch(e){status.textContent=e.message;}finally{locked=false;}
  });
}

function renderMore() {
  view.innerHTML = `
    <h1>More</h1><button class="btn primary" data-open-account>My account / Sign in</button>
    <div class="list" style="margin-top:14px">
      <a class="item" href="#/saved" style="text-decoration:none;color:inherit"><div class="item-top"><h3>My Library</h3><span class="meta">Highlights · Bookmarks · Notes</span></div></a>
      <a class="item" href="#/calendar" style="text-decoration:none;color:inherit"><div class="item-top"><h3>Calendar</h3><span class="meta">Study and prayer times</span></div></a>
      <a class="item" href="#/customize" style="text-decoration:none;color:inherit"><div class="item-top"><h3>Customize</h3><span class="meta">Type, spacing, colour</span></div></a>
      <a class="item" href="#/profile" style="text-decoration:none;color:inherit"><div class="item-top"><h3>Family profile</h3><span class="meta">Name, household, goal</span></div></a>
      <a class="item" href="#/sync"><div class="item-top"><h3>Private encrypted sync</h3><span class="meta">Optional self-hosted server</span></div></a>
      <a class="item" href="#/settings" style="text-decoration:none;color:inherit"><div class="item-top"><h3>Adapt &amp; Settings</h3><span class="meta">Reading, privacy, backup</span></div></a>
      <a class="item" href="#/about" style="text-decoration:none;color:inherit"><div class="item-top"><h3>About ADAPT2US Ministries</h3><span class="meta">Sources and status</span></div></a>
    </div>
    <div class="card" style="margin-top:20px">
      <p class="eyebrow">On this device</p>
      <p class="small muted" style="margin:0">${state.notes.length} journal entries · ${state.prayers.length} prayer requests · ${Object.keys(state.highlights).length} highlights · ${state.bookmarks.length} bookmarks. Data stays on this device until you export it.</p>
    </div>`;
}

const ADAPT_KEY = 'adapt2us-adapt-v1';
const ADAPT_DEFAULTS = {readToMe: false, oneSection: false, explainSimply: false, exploreDeeply: false, largerText: false};
function readAdapt() {
  try { return {...ADAPT_DEFAULTS, ...JSON.parse(localStorage.getItem(ADAPT_KEY) ?? '{}')}; } catch { return {...ADAPT_DEFAULTS}; }
}
function writeAdapt(next) {
  localStorage.setItem(ADAPT_KEY, JSON.stringify(next));
  applyPrefs();
}

function renderSettings() {
  const {theme, font, size, lineHeight} = state.prefs;
  const adapt = readAdapt();
  const toggle = (key, label, note) => `
    <label class="item" style="grid-template-columns:1fr auto;align-items:center;cursor:pointer">
      <span><strong style="display:block">${label}</strong><span class="muted small">${note}</span></span>
      <input type="checkbox" data-adapt="${key}" ${adapt[key] ? 'checked' : ''} style="width:52px;height:30px;accent-color:var(--accent)">
    </label>`;
  view.innerHTML = `
    <p class="eyebrow">Adapt &amp; settings</p>
    <h1>Adapt to me</h1>
    <p class="lede">Reading options that follow you across the app.</p>
    <div class="card">
      <p class="eyebrow">Adapt to me</p>
      <div class="list">
        ${toggle('readToMe', 'Read to me', 'Offer read-aloud on every passage')}
        ${toggle('oneSection', 'One section at a time', 'Shorter passages, clause by clause')}
        ${toggle('explainSimply', 'Explain simply', 'Open Understand in plain language first')}
        ${toggle('exploreDeeply', 'Explore deeply', 'Show words and surrounding verses')}
        ${toggle('largerText', 'Larger text', 'Bigger type everywhere')}
      </div>
    </div>
    <div class="card" style="margin-top:14px">
      <p class="eyebrow">Appearance</p>
      <div class="seg" role="tablist" aria-label="Theme">
        ${THEMES.map(t => `<button data-theme-opt="${t}" role="tab" aria-selected="${theme === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}
      </div>
      <div class="seg" role="tablist" aria-label="Typeface">
        <button data-font-opt="serif" role="tab" aria-selected="${font === 'serif'}">Serif</button>
        <button data-font-opt="sans" role="tab" aria-selected="${font === 'sans'}">Sans</button>
      </div>
      <label class="field" style="margin-top:8px">Text size · ${size}px
        <input type="range" id="size" min="16" max="40" step="1" value="${size}">
      </label>
      <label class="field" style="margin-top:8px">Line spacing · ${lineHeight.toFixed(2)}
        <input type="range" id="line" min="1.3" max="2.4" step="0.05" value="${lineHeight}">
      </label>
    </div>
    <div class="card" style="margin-top:16px">
      <p class="eyebrow">Backup and restore</p>
      <p class="small muted">Export journals, prayers, highlights, bookmarks, calendar, family profile and adaptive settings. Older backups do not replace settings they did not contain.</p>
      <div class="stack" style="margin-top:10px">
        <button class="btn wide" id="export">Export backup (.json)</button>
        <label class="btn wide ghost" style="cursor:pointer">Import backup<input id="import" type="file" accept="application/json,.json" hidden></label>
        <button class="btn wide danger" id="reset">Erase all local data</button>
      </div>
    </div>
    <div class="card" style="margin-top:14px"><p class="eyebrow">Original-language offline pack</p><p class="small muted">Optional download of the full STEPBible source (about 49 MB before browser overhead). Native packages include the files already. Browser storage can be evicted by the operating system.</p><div class="row"><button class="btn" id="interlinear-download">Download study pack</button><button class="btn ghost" id="interlinear-delete">Remove downloaded pack</button></div><p id="interlinear-status" role="status">Checking browser support…</p></div>
    <p class="muted small" style="margin-top:16px">Scripture: World English Bible (public domain).</p>`;

  view.querySelectorAll('[data-theme-opt]').forEach(b => b.addEventListener('click', () => {
    state.prefs.theme = b.dataset.themeOpt; applyPrefs(); persist(); renderSettings();
  }));
  view.querySelectorAll('[data-font-opt]').forEach(b => b.addEventListener('click', () => {
    state.prefs.font = b.dataset.fontOpt; applyPrefs(); persist(); renderSettings();
  }));
  view.querySelectorAll('[data-adapt]').forEach(el => el.addEventListener('change', () => {
    const next = {...readAdapt(), [el.dataset.adapt]: el.checked};
    writeAdapt(next);
    toast(el.checked ? 'On' : 'Off');
  }));
  const sizeInput = document.getElementById('size');
  sizeInput.addEventListener('input', () => {
    state.prefs.size = Number(sizeInput.value);
    applyPrefs();
    sizeInput.closest('label').firstChild.textContent = `Text size · ${state.prefs.size}px `;
  });
  sizeInput.addEventListener('change', persist);
  const lineInput = document.getElementById('line');
  lineInput.addEventListener('input', () => {
    state.prefs.lineHeight = Number(lineInput.value);
    applyPrefs();
    lineInput.closest('label').firstChild.textContent = `Line spacing · ${state.prefs.lineHeight.toFixed(2)} `;
  });
  lineInput.addEventListener('change', persist);

  const packStatus=document.getElementById('interlinear-status'),packDownload=document.getElementById('interlinear-download'),packDelete=document.getElementById('interlinear-delete');
  function packRequest(type){const worker=navigator.serviceWorker?.controller;if(!worker){packStatus.textContent='Offline pack needs an active service worker; reopen the HTTPS or localhost site.';return;}const channel=new MessageChannel();channel.port1.onmessage=ev=>{const x=ev.data;if(x.type==='progress'){packStatus.textContent=x.done+' of '+x.total+' chapters downloaded';return;}packDownload.disabled=false;packDelete.disabled=false;packStatus.textContent=x.type==='complete'?'All '+x.done+' source chapters cached.':x.type==='status'?(x.complete?'Full source pack cached.':'Full source pack not yet cached.'):x.type==='deleted'?'Optional pack removed.':x.message||'Offline pack unavailable.';channel.port1.close();};if(type!=='INTERLINEAR_PACK_STATUS'){packDownload.disabled=true;packDelete.disabled=true;}worker.postMessage({type},[channel.port2]);}
  if(globalThis.Capacitor?.isNativePlatform?.()||globalThis.__TAURI_INTERNALS__){packStatus.textContent='Original-language files are bundled with the native package.';packDownload.disabled=true;packDelete.disabled=true;}else{packDownload.onclick=()=>packRequest('INTERLINEAR_PACK_DOWNLOAD');packDelete.onclick=()=>packRequest('INTERLINEAR_PACK_DELETE');packRequest('INTERLINEAR_PACK_STATUS');}
  document.getElementById('export').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([deviceBackup(state)], {type: 'application/json'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ADAPT2US-Bible-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('Backup downloaded');
  });

  document.getElementById('import').addEventListener('change', async ev => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (file.size > 5_000_000) return toast('That file is too large to be a backup.');
    try {
      const incoming = JSON.parse(await file.text());
      normalize(incoming);
      if (!confirm('Replace the data on this device with this backup?')) return;
      state = restoreDeviceBackup(incoming); clearNativeReminders().catch(()=>{});
      applyPrefs();
      toast('Backup restored');
      renderSettings();
    } catch (err) {
      toast(`Import rejected: ${err.message}`, 5000);
    }
  });

  document.getElementById('reset').addEventListener('click', () => {
    if (!confirm('Erase all local Bible data, including calendar, profile and settings?')) return;
    if (!confirm('This cannot be undone. Export a backup first if you need one. Continue?')) return;
    eraseDeviceData(); clearNativeReminders().catch(()=>{});
    state = initial();
    persist();
    applyPrefs();
    toast('Local data erased');
    renderSettings();
  });
}

function renderAbout() {
  view.innerHTML = `
    <a class="ref-line" href="#/more">← More</a>
    <h1 style="margin-top:10px">About</h1>
    <div class="card">
      <p><strong>ADAPT2US Bible</strong> — read, understand, reflect, pray. Scripture unchanged; the reading presentation, pace and explanation depth adapt to the reader.</p>
      <p class="small muted">Scripture: World English Bible and Berean Standard Bible, both public domain; 66 books each. Study sources retain their own licenses and source numbering.</p>
      <p class="small muted">Install this web app from Safari using Share → Add to Home Screen. Offline reading requires a successful initial download.</p>
      <p class="small muted" style="margin:0">The web interface is synchronized with the full-study release. Full licensed study datasets are included in this distribution. Source numbering may differ between editions. Local AI and Whisper require a local computer, and encrypted synchronization and church rooms require a configured HTTPS backend. No native App Store binary is claimed. <a href="RELEASE.json">Release coverage</a>.</p>
    </div>`;
}

/* ---------------------------------------------------------------- misc */

document.addEventListener('click', ev => {
  const routeLink = ev.target.closest('[data-route]');
  if (routeLink) location.hash = routeLink.dataset.route;
});

// first paint, once every module-level binding above exists
route();
if (loaded.warning) toast(loaded.warning, 6000);
