/* Visual enhancement only. Manual editing and storage live in screens.mjs. */
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');

// INTEGRATION: liquid-glass-variant
function attachGlass() {
 const nav=document.querySelector('.navigation');
 if(!nav)return;
 const selection=document.createElement('span');
 selection.className='glass-selection';
 selection.setAttribute('aria-hidden','true');
 nav.prepend(selection);
 nav.classList.add('glass-tracked');
 let flight;
 let previous='';
 const positionSelection=()=>{
  const active=nav.querySelector('[aria-current]');
  if(!active){selection.hidden=true;return;}
  selection.hidden=false;
  const navBox=nav.getBoundingClientRect();const current=selection.getBoundingClientRect();
  const next=[active.offsetLeft,active.offsetTop,active.offsetWidth,active.offsetHeight].join(',');
  const shouldAnimate=previous && previous!==next && !reduceMotion.matches && !document.documentElement.hasAttribute("data-static-flow");
  flight?.cancel();selection.classList.remove('is-flowing');
  for(const [name,value] of Object.entries({x:active.offsetLeft,y:active.offsetTop,w:active.offsetWidth,h:active.offsetHeight}))selection.style.setProperty('--nav-'+name,value+'px');
  if(shouldAnimate){
   const x=current.left-navBox.left,y=current.top-navBox.top;
   const tx=active.offsetLeft,ty=active.offsetTop,w=active.offsetWidth,h=active.offsetHeight;
   const vertical=Math.abs(ty-y)>Math.abs(tx-x);
   flight=selection.animate([
    {transform:`translate3d(${x}px,${y}px,0) scale(${current.width/w},${current.height/h})`},
    {transform:`translate3d(${(x+tx)/2}px,${(y+ty)/2}px,0) scale(${vertical?.97:1.12},${vertical?1.18:.94})`,offset:.4},
    {transform:`translate3d(${tx}px,${ty}px,0) scale(1,1)`},
   ],{duration:540,easing:'cubic-bezier(.16,1,.3,1)'});
   selection.classList.add('is-flowing');
   flight.finished.catch(()=>{}).then(()=>{if(previous===next)selection.classList.remove('is-flowing');});
  }
  previous=next;
 };
 positionSelection();
 requestAnimationFrame(()=>requestAnimationFrame(()=>nav.classList.add('glass-ready')));
 const resize=new ResizeObserver(positionSelection);
 resize.observe(nav);
 document.fonts.ready.then(positionSelection);
 document.addEventListener('point:routechange',positionSelection);
 reduceMotion.addEventListener('change',()=>{if(reduceMotion.matches){flight?.cancel();selection.classList.remove('is-flowing');}});

 // One light response, bounded to glass panels; no tilt or motion under text.
 if(!matchMedia('(hover: hover) and (pointer: fine)').matches)return;
 const litPanels=new WeakSet();
 function attachLights(){for(const panel of document.querySelectorAll('.idea-sheet,.mentor')){
  if(litPanels.has(panel))continue;
  litPanels.add(panel);
  let frame=0,point=null;
  panel.addEventListener('pointermove',event=>{
   if(reduceMotion.matches)return;
   point={x:event.clientX,y:event.clientY};
   if(frame)return;
   frame=requestAnimationFrame(()=>{
    frame=0;
    const box=panel.getBoundingClientRect();
    panel.style.setProperty('--light-x',((point.x-box.left)/box.width*100)+'%');
    panel.style.setProperty('--light-y',((point.y-box.top)/box.height*100)+'%');
   });
  },{passive:true});
  const reset=()=>{cancelAnimationFrame(frame);frame=0;panel.style.removeProperty('--light-x');panel.style.removeProperty('--light-y');};
  panel.addEventListener('pointerleave',reset,{passive:true});
  reduceMotion.addEventListener('change',reset);
 }}
 attachLights();document.addEventListener('point:routechange',attachLights);
}

// Module execution follows screens.mjs in each HTML entry point.
attachGlass();
