// Scripture access: index of 66 books plus on-demand chapter loading from the offline corpus.
// When globalThis.__A2U_BUNDLE__ is set, everything comes from one prebuilt JSON bundle instead
// of per-book files (used by single-file and preview builds).
let indexPromise = null;
let bundlePromise = null;
const bookCache = new Map();

const bundleUrl = () => globalThis.__A2U_BUNDLE__ || null;
const loadBundle = () => {
  bundlePromise ??= fetch(bundleUrl()).then(r => {
    if (!r.ok) throw new Error(`Scripture bundle unavailable (${r.status})`);
    return r.json();
  });
  return bundlePromise;
};

export function loadIndex() {
  if (bundleUrl()) {
    indexPromise ??= loadBundle().then(b => b.index);
    return indexPromise;
  }
  indexPromise ??= fetch('data/corpus/index.json').then(r => {
    if (!r.ok) throw new Error(`Corpus index unavailable (${r.status})`);
    return r.json();
  });
  return indexPromise;
}

export async function loadBook(slug) {
  if (bookCache.has(slug)) return bookCache.get(slug);
  if (bundleUrl()) {
    const promise = loadBundle().then(b => {
      const book = b.books[slug];
      if (!book) throw new Error(`Book ${slug} missing from bundle`);
      return book;
    });
    bookCache.set(slug, promise);
    return promise;
  }
  const promise = fetch(`data/corpus/web/${slug}.json`).then(r => {
    if (!r.ok) throw new Error(`Book ${slug} unavailable (${r.status})`);
    return r.json();
  });
  bookCache.set(slug, promise);
  promise.catch(() => { if (bookCache.get(slug) === promise) bookCache.delete(slug); });
  return promise;
}

export async function loadChapter(slug, chapter) {
  const book = await loadBook(slug);
  const verses = book.chapters[chapter - 1];
  if (!verses) throw new Error(`No ${book.name} chapter ${chapter}`);
  return {book, chapter, verses};
}

/** Loads every book once, for whole-Scripture search. Reports progress 0..1. */
export async function loadAll(onProgress = () => {}) {
  const index = await loadIndex();
  const out = [];
  let done = 0;
  for (const b of index.books) {
    out.push(await loadBook(b.slug));
    onProgress(++done / index.books.length);
  }
  return out;
}

/** Search mode is explicit: exact phrase, all whole words, or wildcard. */
export function makeSearchMatcher(query,mode='all'){
  const q=String(query??'').normalize('NFC').trim();
  if(q.length<2||q.length>160)return ()=>false;
  const escape=s=>s.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&');
  const boundary='[\\p{L}\\p{N}]';
  const term=s=>new RegExp('(?<!'+boundary+')'+escape(s)+'(?!'+boundary+')','iu');
  if(mode==='phrase'){
    const pattern=q.split(/\s+/).map(escape).join('\\s+');
    const re=new RegExp('(?<!'+boundary+')'+pattern+'(?!'+boundary+')','iu');
    return t=>re.test(t.normalize('NFC'));
  }
  if(mode==='wildcard'){
    const terms=q.split(/\s+/).slice(0,12);
    if(terms.some(t=>!/[a-z0-9]/i.test(t)))return ()=>false;
    const regexes=terms.map(t=>new RegExp('(?<!'+boundary+')'+t.split('*').map(p=>p.split('?').map(escape).join('[\\p{L}\\p{N}]')).join('[\\p{L}\\p{N}]*')+'(?!'+boundary+')','iu'));
    return t=>regexes.every(r=>r.test(t.normalize('NFC')));
  }
  const terms=q.split(/\s+/).slice(0,12).map(term);
  return t=>terms.every(r=>r.test(t.normalize('NFC')));
}
export function searchCorpus(books,query,limit=60,options={}){
  const matches=makeSearchMatcher(query,options.mode??'all');
  const result=[];
  for(const book of books){
    if(options.testament&&book.testament!==options.testament)continue;
    for(let c=0;c<book.chapters.length;c++){
      for(let v=0;v<book.chapters[c].length;v++){
        const text=book.chapters[c][v];
        if(typeof text!=='string'||!matches(text))continue;
        result.push({slug:book.slug,book:book.name,chapter:c+1,verse:v+1,text});
        if(result.length>=limit)return result;
      }
    }
  }
  return result;
}

export async function loadEditionBook(slug,edition='web'){
  if(!/^[a-z0-9]+$/.test(slug)||!['web','bsb'].includes(edition)) throw Error('Unknown edition or book');
  if(edition==='web') return loadBook(slug);
  const key=edition+':'+slug;
  if(bookCache.has(key))return bookCache.get(key);
  const promise=fetch('data/corpus/'+edition+'/'+slug+'.json').then(r=>{if(!r.ok)throw Error('Edition unavailable');return r.json();});
  bookCache.set(key,promise);promise.catch(()=>{if(bookCache.get(key)===promise)bookCache.delete(key);});return promise;
}
export async function loadEdition(edition,onProgress=()=>{}){
  if(edition==='web')return loadAll(onProgress);
  const index=await loadIndex(),out=[];let n=0;
  for(const b of index.books){out.push(await loadEditionBook(b.slug,edition));onProgress(++n/index.books.length);}
  return out;
}
export function identifierOccurrences(books,id,limit=200){
  if(!/^[GH][1-9][0-9]{0,4}$/.test(id))return [];
  const out=[];
  for(const {slug,entries} of books)for(const [key,words] of Object.entries(entries)){
    if(!/^\d+\.\d+$/.test(key)||!Array.isArray(words))continue;
    const count=words.filter(w=>Array.isArray(w)&&w[0]===id).length;
    if(count){const [chapter,verse]=key.split('.').map(Number);out.push({slug,chapter,verse,count});if(out.length>=limit)return out;}
  }
  return out;
}
