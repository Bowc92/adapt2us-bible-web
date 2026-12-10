import {catalog,readerURL,embedURL,validateLocal} from './shorts-catalog.js';
const feed=document.querySelector('#feed'),status=document.querySelector('#status'),sources=document.querySelector('#sources');
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const link=(label,href,external=false)=>{const a=make('a',label,'action');a.href=href;if(external){a.target='_blank';a.rel='noopener noreferrer';}return a;};
let playing=null;
function stop(){if(!playing)return;const {screen,cover,media}=playing;if(media.tagName==='VIDEO'){media.pause();media.removeAttribute('src');media.load();}screen.replaceChildren(cover);playing=null;}
function card(item){
 const section=make('section',null,'short'),body=make('div',null,'card'),screen=make('div',null,'screen'),cover=make('div',null,'cover'),watch=make('button','▶ Watch video');
 watch.type='button';cover.append(make('span','✝','symbol'),make('p',item.category||'Original Bible cinematic','eyebrow'),make('h1',item.title),watch);screen.append(cover);
 watch.onclick=()=>{stop();let media;if(item.type==='youtube'){media=make('iframe');media.src=embedURL(item);media.title=item.title;media.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';media.allowFullscreen=true;media.referrerPolicy='strict-origin-when-cross-origin';}else{media=make('video');media.src='../media/shorts/'+item.file;media.controls=true;media.playsInline=true;media.preload='metadata';media.addEventListener('error',()=>{status.textContent='Video unavailable. Open the source or try again online.';stop();});}screen.replaceChildren(media);playing={screen,cover,media,section};};
 const actions=make('div',null,'actions');actions.append(link('Read Scripture',readerURL(item)),link('Reflect in Journal',readerURL(item,'journal')));
 const share=make('button','Share');share.type='button';share.onclick=async()=>{const url=item.type==='youtube'?'https://www.youtube.com/watch?v='+item.videoId:item.sourceUrl;try{if(navigator.share)await navigator.share({title:item.title,text:item.reference,url});else if(navigator.clipboard){await navigator.clipboard.writeText(url);status.textContent='Video link copied.';}else status.textContent=url;}catch(e){if(e.name!=='AbortError')status.textContent='Sharing unavailable. Use the source link.';}};actions.append(share);
 const credit=make('p',item.provider+' · '+item.credit+' · ','credit');credit.append(link(item.license,item.licenseUrl,true));credit.append(document.createTextNode(' '),link('Original source',item.type==='youtube'?'https://www.youtube.com/watch?v='+item.videoId:item.sourceUrl,true));
 body.append(screen,make('p',item.reference,'ref'),actions,credit,make('p','Swipe up or down for another story','hint'));section.append(body);return section;
}
document.querySelector('#browse').onclick=()=>sources.showModal();
async function init(){let local=[];try{const r=await fetch('../media/shorts/catalog.json');if(r.ok){const j=await r.json();if(Array.isArray(j))local=j.map(validateLocal);}}catch{status.textContent='Local video catalog unavailable; illustrated stories remain available online.';}
 const items=[...local,...catalog];for(const item of items)feed.append(card(item));
 const observer=new IntersectionObserver(entries=>{for(const e of entries)if(playing?.section===e.target&&!e.isIntersecting)stop();},{root:feed,threshold:0.15});for(const el of feed.children)observer.observe(el);
 feed.addEventListener('scroll',()=>{if(!playing)return;const a=playing.section.getBoundingClientRect(),b=feed.getBoundingClientRect();if(Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<b.height*.3)stop();},{passive:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});window.addEventListener('pagehide',stop);
 feed.addEventListener('keydown',e=>{if(e.target!==feed)return;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();feed.scrollBy({top:(e.key==='ArrowDown'?1:-1)*feed.clientHeight,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}});
}
init();
