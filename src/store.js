import {normalizeAnnotations} from './annotations.js';
import {normalizeSchedule} from './calendar.js';
// Local-first state: preferences, reading position, highlights, bookmarks, journal, prayer.
export const STORAGE_KEY = 'adapt2us-bible-v2';
export const SCHEMA_VERSION = 2;

export const THEMES = ['night', 'day', 'sepia', 'sanctuary', 'garden', 'lavender', 'midnight'];
export const FONTS = ['serif', 'sans'];
export const HIGHLIGHT_COLORS = [
  {id: 'cyan', label: 'Cyan', value: '#00f5ff'},
  {id: 'blue', label: 'Blue', value: '#00a3ff'},
  {id: 'gold', label: 'Gold', value: '#ffd166'},
  {id: 'green', label: 'Green', value: '#7ee787'},
  {id: 'rose', label: 'Rose', value: '#ff9db1'},
];

export function initial() {
  return {
    version: SCHEMA_VERSION,
    prefs: {size: 21, lineHeight: 1.75, font: 'serif', theme: 'sanctuary', redLetter: false, margin:0, verseSpacing:0},
    lastRead: null,               // {slug, chapter, verse}
    annotations: [],
    highlights: {},               // verseKey -> color id
    bookmarks: [],                // [{id, slug, chapter, verse, createdAt}]
    deletedNotes: [],
    notes: [],                    // [{id, title, body, ref, createdAt, updatedAt}]
    prayers: [],                  // [{id, text, answered, createdAt, answeredAt}]
    searchHistory: [],
  };
}

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string';
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
const clamp = (v, min, max, fallback) =>
  (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const id = v => (str(v) && /^[A-Za-z0-9_-]{1,100}$/.test(v) ? v : null);
const slugOK=v=>str(v)&&/^[a-z0-9]+$/.test(v);
const addressNumber=v=>Number.isInteger(v)&&v>=1&&v<=200;

/** Migrate + validate any stored or imported object into a usable state. Throws on junk. */
export function normalize(raw) {
  if (!isObj(raw)) throw new Error('Not an ADAPT2US Bible backup');
  if (!Number.isInteger(raw.version) || raw.version < 1 || raw.version > SCHEMA_VERSION) {
    throw new Error(`Unsupported backup version: ${raw.version ?? 'missing'}`);
  }
  const base = initial();
  const prefs = isObj(raw.prefs) ? raw.prefs : {};
  // v1 stored a bare `size` number
  const size = prefs.size ?? raw.size;
  const state = {
    ...base,
    prefs: {
      size: Math.round(clamp(size, 16, 40, base.prefs.size)),
      lineHeight: clamp(prefs.lineHeight, 1.3, 2.4, base.prefs.lineHeight),
      font: oneOf(prefs.font, FONTS, base.prefs.font),
      theme: oneOf(prefs.theme, THEMES, base.prefs.theme),
      redLetter: typeof prefs.redLetter === 'boolean' ? prefs.redLetter : false,
      margin:Math.round(clamp(prefs.margin,0,48,0)),verseSpacing:Math.round(clamp(prefs.verseSpacing,0,24,0)),
    },
  };

  if (isObj(raw.lastRead) && slugOK(raw.lastRead.slug)) {
    state.lastRead = {
      slug: raw.lastRead.slug,
      chapter: Math.max(1, Math.round(clamp(raw.lastRead.chapter, 1, 200, 1))),
      verse: raw.lastRead.verse == null ? null : Math.max(1, Math.round(clamp(raw.lastRead.verse, 1, 200, 1))),
    };
  }

  state.annotations=normalizeAnnotations(raw.annotations);
  if (isObj(raw.highlights)) {
    for (const [k, v] of Object.entries(raw.highlights)) {
      const color = HIGHLIGHT_COLORS.some(c => c.id === v || c.value === v) ? v : null;
      if (color && /^[a-z0-9]+\.\d+\.\d+$/.test(k)) state.highlights[k] = color;
    }
  }

  if (Array.isArray(raw.bookmarks)) {
    state.bookmarks = raw.bookmarks
      .filter(b => isObj(b) && slugOK(b.slug) && addressNumber(b.chapter) && addressNumber(b.verse))
      .map(b => ({id: id(b.id) ?? cryptoId(), slug: b.slug, chapter: b.chapter, verse: b.verse,
        edition:b.edition==='bsb'?'bsb':'web',createdAt: str(b.createdAt) ? b.createdAt : new Date().toISOString(),folder:str(b.folder)?b.folder.slice(0,80):'',pinned:b.pinned===true}))
      .slice(0, 2000);
  }

  if (Array.isArray(raw.notes)) {
    state.notes = raw.notes
      .filter(n => isObj(n) && str(n.body))
      .map(n => ({
        id: id(n.id) ?? cryptoId(),
        title: str(n.title) ? n.title.slice(0, 200) : '',
        body: n.body.slice(0, 20000),
        notebook: str(n.notebook) ? n.notebook.slice(0,80) : '',
        tags: cleanTags(n.tags),
        ref: isObj(n.ref) && slugOK(n.ref.slug) && addressNumber(Number(n.ref.chapter)) && (n.ref.verse==null||addressNumber(Number(n.ref.verse))) ? {edition:n.ref.edition==='bsb'?'bsb':'web',slug:n.ref.slug, chapter:Number(n.ref.chapter),
          verse:n.ref.verse==null?null:Number(n.ref.verse),label:str(n.ref.label)?n.ref.label.slice(0,200):''} : null,
        createdAt: str(n.createdAt) ? n.createdAt : new Date().toISOString(),
        updatedAt: str(n.updatedAt) ? n.updatedAt : new Date().toISOString(),
      }))
      .slice(0, 5000);
  }

  if (Array.isArray(raw.deletedNotes)) {
    const valid=normalize({version:SCHEMA_VERSION,notes:raw.deletedNotes.slice(0,500)}).notes;
    state.deletedNotes=valid.map(n=>({...n,deletedAt:typeof raw.deletedNotes.find(x=>x?.id===n.id)?.deletedAt==='string'?raw.deletedNotes.find(x=>x?.id===n.id).deletedAt:new Date().toISOString()}));
  }

  if (Array.isArray(raw.prayers)) {
    state.prayers = raw.prayers
      .filter(p => isObj(p) && str(p.text))
      .map(p => ({
        id: id(p.id) ?? cryptoId(),
        text: p.text.slice(0, 2000),
        answered: p.answered === true,
        category: PRAYER_CATEGORIES.includes(p.category) ? p.category : 'Personal',
        followups: Array.isArray(p.followups)?p.followups.filter(f=>isObj(f)&&str(f.text)&&str(f.at)).slice(0,100).map(f=>({text:f.text.slice(0,2000),at:f.at})):[],
        createdAt: str(p.createdAt) ? p.createdAt : new Date().toISOString(),
        answeredAt: str(p.answeredAt) ? p.answeredAt : null,
      }))
      .slice(0, 2000);
  }

  if (Array.isArray(raw.searchHistory)) {
    state.searchHistory = raw.searchHistory.filter(str).slice(0, 10);
  }
  return state;
}

export function cryptoId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function load(storage) {
  const store = storage ?? globalThis.localStorage;
  try {
    const raw = store?.getItem(STORAGE_KEY);
    if (!raw) return {state: initial(), warning: null};
    return {state: normalize(JSON.parse(raw)), warning: null};
  } catch (err) {
    return {state: initial(), warning: `Saved data could not be read (${err.message}). Import a backup to restore.`};
  }
}

export function save(state, storage) {
  const store = storage ?? globalThis.localStorage;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
    return {ok: true};
  } catch (err) {
    return {ok: false, error: `Storage failed: ${err.message}`};
  }
}

export const toggleHighlight = (state, key, colorId) => {
  if (state.highlights[key] === colorId) delete state.highlights[key];
  else state.highlights[key] = colorId;
  return state;
};

export const isBookmarked = (state, slug, chapter, verse) =>
  state.bookmarks.some(b => (b.edition??'web')==='web' && b.slug === slug && b.chapter === chapter && b.verse === verse);

export function toggleBookmark(state, slug, chapter, verse) {
  const i = state.bookmarks.findIndex(b => (b.edition??'web')==='web' && b.slug === slug && b.chapter === chapter && b.verse === verse);
  if (i >= 0) state.bookmarks.splice(i, 1);
  else state.bookmarks.unshift({id: cryptoId(), edition:'web', slug, chapter, verse, createdAt: new Date().toISOString()});
  return state;
}

export const notesForVerse = (state, slug, chapter, verse) =>
  state.notes.filter(n => n.ref && n.ref.slug === slug && n.ref.chapter === chapter && n.ref.verse === verse);

export const PRAYER_CATEGORIES = ['Personal','Family','Gratitude','Community','Ministry','Other'];
export function cleanTags(value) {
  const items=Array.isArray(value)?value:String(value??'').split(',');
  return [...new Set(items.filter(str).map(x=>x.trim().slice(0,40)).filter(Boolean))].slice(0,12);
}
export function addPrayer(state, text, category='Personal') {
  const clean = String(text ?? '').trim();
  if (!clean) return null;
  const prayer = {id: cryptoId(), text: clean.slice(0, 2000), category: PRAYER_CATEGORIES.includes(category)?category:'Personal', answered: false,
    createdAt: new Date().toISOString(), answeredAt: null};
  state.prayers.unshift(prayer);
  return prayer;
}

export function togglePrayer(state, prayerId) {
  const p = state.prayers.find(x => x.id === prayerId);
  if (!p) return null;
  p.answered = !p.answered;
  p.answeredAt = p.answered ? new Date().toISOString() : null;
  return p;
}

export function backupBlob(state) {
  return JSON.stringify({...state, exportedAt: new Date().toISOString()}, null, 2);
}

// Complete-device backup. Only known application keys are read or restored.
export const EXTRA_KEYS = ['adapt2us-calendar-v1','adapt2us-prayer-settings-v1','adapt2us-profile-v1','adapt2us-adapt-v1'];
const safeDate = s => typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s+'T00:00:00Z')) && new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const safeTime = s => typeof s==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
export function normalizeExtras(raw) {
  if (!isObj(raw)) throw Error('Invalid backup extras');
  const result={};
  for (const key of EXTRA_KEYS) {
    if (!Object.hasOwn(raw,key)) continue;
    const v=raw[key];
    if (v===null) {result[key]=null;continue;}
    if (!isObj(v)) throw Error('Invalid backup field: '+key);
    if(key===EXTRA_KEYS[0]){
      if(!Array.isArray(v.events)||v.events.length>5000) throw Error('Invalid calendar');
      result[key]={quietStart:safeTime(v.quietStart)?v.quietStart:'22:00',quietEnd:safeTime(v.quietEnd)?v.quietEnd:'07:00',events:v.events.map(e=>{
        if(!isObj(e)||!id(e.id)||!/^[A-Za-z0-9_-]+$/.test(e.id)||!safeDate(e.date)||!str(e.title)||e.title.length>120||!(e.time===''||safeTime(e.time))) throw Error('Invalid calendar event');
        return {id:e.id,date:e.date,title:e.title,time:e.time,remind:e.remind===true,...normalizeSchedule(e)};
      })};
    } else if(key===EXTRA_KEYS[1]){
      if(!safeTime(v.time)) throw Error('Invalid prayer time');
      result[key]={time:v.time,remind:v.remind===true};
    } else if(key===EXTRA_KEYS[2]){
      result[key]=Object.fromEntries([['name',60],['household',80],['goal',120]].map(([k,n])=>[k,str(v[k])?v[k].slice(0,n):'']));
    } else {
      result[key]=Object.fromEntries(['readToMe','oneSection','explainSimply','exploreDeeply','largerText'].map(k=>[k,v[k]===true]));
    }
  }
  return result;
}
export function deviceBackup(state, storage=globalThis.localStorage){
  const extras={};
  for(const key of EXTRA_KEYS){const value=storage.getItem(key);extras[key]=value===null?null:JSON.parse(value);}
  return JSON.stringify({...state,extras:normalizeExtras(extras),exportedAt:new Date().toISOString()},null,2);
}
export function restoreDeviceBackup(raw, storage=globalThis.localStorage){
  const next=normalize(raw),extras=Object.hasOwn(raw,'extras')?normalizeExtras(raw.extras):{};
  const writes=[[STORAGE_KEY,JSON.stringify(next)],...Object.entries(extras).map(([k,v])=>[k,v===null?null:JSON.stringify(v)])];
  const previous=writes.map(([k])=>[k,storage.getItem(k)]);
  const put=(k,v)=>v===null?storage.removeItem(k):storage.setItem(k,v);
  try{for(const [k,v] of writes) put(k,v);}
  catch(e){let rollback=true;for(const [k,v] of previous){try{put(k,v);}catch{rollback=false;}}throw Error(rollback?'Restore failed; original data retained':'Restore failed; rollback incomplete. Recover from your exported backup.');}
  return next;
}
export function eraseDeviceData(storage=globalThis.localStorage){
  for(const key of [STORAGE_KEY,...EXTRA_KEYS]) storage.removeItem(key);
}
// RFC 5545 text escaping and UTF-8 line folding. Floating local event times.
const icsEscape=s=>String(s).replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');
function icsFold(line){
  const encoder=new TextEncoder();let out='',size=0;
  for(const c of line){const n=encoder.encode(c).length;if(size+n>75){out+='\r\n ';size=1;}out+=c;size+=n;}return out;
}
export function calendarICS(events, now=new Date()){
  const stamp=now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//ADAPT2US Ministries//Bible//EN','CALSCALE:GREGORIAN'];
  for(const e of events){
    if(!isObj(e)||!id(e.id)||!/^[A-Za-z0-9_-]+$/.test(e.id)||!safeDate(e.date)||!str(e.title)) continue;
    const date=e.date.replace(/-/g,'');
    lines.push('BEGIN:VEVENT','UID:'+e.id+'@adapt2us-bible','DTSTAMP:'+stamp,safeTime(e.time)?'DTSTART:'+date+'T'+e.time.replace(':','')+'00':'DTSTART;VALUE=DATE:'+date,'SUMMARY:'+icsEscape(e.title));
    const {repeat,until,duration}=normalizeSchedule(e);
    if(duration&&safeTime(e.time))lines.push('DURATION:PT'+duration+'M');
    if(repeat!=='none')lines.push('RRULE:FREQ='+repeat.toUpperCase()+(until?';UNTIL='+until.replace(/-/g,'')+(safeTime(e.time)?'T235959':''):''));
    lines.push('END:VEVENT');
  }
  return lines.concat('END:VCALENDAR').map(icsFold).join('\r\n')+'\r\n';
}
