// Switch sections in place. Never detach the microphone, journal or church discussion.
const main=document.querySelector('main.sermon');
const [service,fellowship]=main.querySelectorAll(':scope > section');
const header=document.querySelector('body > header');
document.body.classList.add('sermon-page');
if(window!==window.top) document.body.classList.add('sermon-embedded');
const nav=document.createElement('nav');
nav.className='service-nav';
nav.setAttribute('aria-label','Sermon and Fellowship');
const sections=[service,fellowship];
const switches=sections.map((section,i)=>{
  section.id=i?'fellowship':'sermon';
  const btn=document.createElement('button');
  btn.type='button';
  btn.setAttribute('aria-controls',section.id);
  btn.textContent=i?'Fellowship':'Sermon';
  btn.onclick=()=>select(i);
  nav.append(btn);
  return btn;
});
function select(index){
  sections.forEach((section,i)=>{
    section.hidden=i!==index;
    switches[i].setAttribute('aria-pressed',String(i===index));
  });
  window.scrollTo(0,0);
}
select(location.hash==='#fellowship'?1:0);
header.after(nav);
const full=document.createElement('button');
full.type='button';
full.className='service-full';
const surface=window===window.top?document:parent.document;
if(surface.fullscreenEnabled && surface.documentElement.requestFullscreen){
  const sync=()=>{full.textContent=surface.fullscreenElement?'Exit full screen':'Full screen'};
  full.onclick=async()=>{
    try{
      if(surface.fullscreenElement) await surface.exitFullscreen();
      else await surface.documentElement.requestFullscreen();
    }catch{document.getElementById('status').textContent='Your browser blocked full screen. The full page is still available.'}
  };
  surface.addEventListener('fullscreenchange',sync);
  window.addEventListener('pagehide',()=>surface.removeEventListener('fullscreenchange',sync),{once:true});
  sync();
  nav.append(full);
}
