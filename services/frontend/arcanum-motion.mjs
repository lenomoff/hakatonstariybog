/* Local cosmetic layer: no project data, requests or routing contracts. */
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const contrast = matchMedia('(prefers-contrast: more)');
const mobileTheme = matchMedia('(max-width:900px), (pointer:coarse)');
let entranceAnimations = [];
let activeTransition;
let sweepAnimation;
const ease = 'cubic-bezier(.65,0,.25,1)';

export const brandMarkup = `<span class="arcanum-mark" aria-hidden="true"><span class="philosopher philosopher-left"></span><span class="philosopher philosopher-right"></span><svg class="arcanum-star" viewBox="0 0 24 30"><path d="M12 0C11 10 10 13 0 15C10 17 11 20 12 30C13 20 14 17 24 15C14 13 13 10 12 0Z" fill="currentColor"/></svg></span><span class="arcanum-wordmark">ARCANUM</span>`;

// INTEGRATION: arcanum-motion
export function mountArcanumMotion() {
  if(document.querySelector('.liquid-scene'))return;
  for(const key of ['blob','flow']){
    try{document.documentElement.toggleAttribute('data-static-'+key,localStorage.getItem('point.motion.'+key)==='off')}catch{}
  }
  const scene=document.createElement('div');scene.className='liquid-scene';scene.setAttribute('aria-hidden','true');
  scene.innerHTML=`<div class="liquid-ribbon"><svg viewBox="0 0 650 850" fill="none"><defs><linearGradient id="liquid-material" x1="60" y1="80" x2="590" y2="780" gradientUnits="userSpaceOnUse"><stop stop-color="var(--fluid-light)"/><stop offset=".38" stop-color="var(--fluid-body)"/><stop offset=".7" stop-color="var(--fluid-shade)"/><stop offset="1" stop-color="var(--fluid-light)"/></linearGradient></defs><path d="M328 28C463-4 603 76 596 202C590 312 476 344 492 445C505 533 635 594 587 704C544 803 372 853 263 801C165 755 187 666 111 613C22 551 9 446 76 366C132 300 84 230 130 140C166 68 247 47 328 28Z" fill="url(#liquid-material)"/><path d="M326 47C452 17 577 92 575 197C572 306 452 346 474 448C493 539 607 599 568 695C529 786 378 830 270 784" stroke="var(--fluid-rim)" stroke-width="2"/><path d="M297 71C385 39 493 64 534 118" stroke="var(--fluid-rim)" stroke-width="8" stroke-linecap="round" opacity=".28"/></svg></div>`;
  document.body.prepend(scene);
  const sweep=document.createElement('div');sweep.className='theme-liquid-band';sweep.setAttribute('aria-hidden','true');
  sweep.innerHTML='<i></i>';document.body.append(sweep);
  window.ArcanumMotion={transitionTheme};
  function pauseAmbient() {document.documentElement.toggleAttribute('data-motion-paused',document.hidden);}
  document.addEventListener('visibilitychange',pauseAmbient);pauseAmbient();
  reduced.addEventListener('change',()=>{
    if(reduced.matches){activeTransition?.skipTransition();sweepAnimation?.cancel();entranceAnimations.forEach(a=>a.cancel());sweep.classList.remove('is-sweeping');delete document.documentElement.dataset.themeTransition;}
  });
  playEntrance();
}

function playEntrance() {
  if(reduced.matches)return;
  const shell=document.querySelector('.app-shell');const brand=document.querySelector('.brand');
  if(!shell||!brand)return;
  document.documentElement.dataset.arcanumIntro='playing';
  const rect=brand.getBoundingClientRect();const x=rect.left+22,y=rect.top+25;
  const radius=Math.ceil(Math.hypot(innerWidth,innerHeight));
  // Reveal starts at the real logo position; nothing remains hidden if this script fails.
  entranceAnimations.push(shell.animate([
    {clipPath:`circle(60px at ${x}px ${y}px)`},
    {clipPath:`circle(${radius}px at ${x}px ${y}px)`},
  ],{duration:1280,easing:'cubic-bezier(.22,.7,.2,1)'}));
  entranceAnimations.push(brand.animate([{transform:'scale(1.34)'},{transform:'scale(1)'}],{duration:1080,easing:'cubic-bezier(.16,1,.3,1)'}));
  const star=brand.querySelector('.arcanum-star');
  entranceAnimations.push(star.animate([
    {transform:'translateY(-42px) rotate(-35deg)',opacity:0},
    {transform:'translateY(2px) rotate(4deg)',opacity:1,offset:.75},
    {transform:'translateY(0) rotate(0)',opacity:1},
  ],{duration:780,delay:140,easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards'}));
  for(const [selector,sign] of [['.philosopher-left',1],['.philosopher-right',-1]]){
    entranceAnimations.push(brand.querySelector(selector).animate([
      {transform:`rotate(${-sign*4}deg) translateX(${-sign*1.5}px)`},
      {transform:`rotate(${sign*3}deg) translateX(${sign}px)`,offset:.4},
      {transform:`rotate(${-sign*1.5}deg)`,offset:.72},
      {transform:'rotate(0) translateX(0)'},
    ],{duration:1180,easing:'ease-in-out'}));
  }
  entranceAnimations.push(brand.querySelector('.arcanum-wordmark').animate([
    {clipPath:'inset(0 100% 0 0)',opacity:0,transform:'translateX(-5px)'},
    {clipPath:'inset(0 0% 0 0)',opacity:1,transform:'translateX(0)'},
  ],{duration:620,delay:760,easing:'cubic-bezier(.16,1,.3,1)',fill:'backwards'}));
  Promise.allSettled(entranceAnimations.map(a=>a.finished)).then(()=>{entranceAnimations=[];document.documentElement.dataset.arcanumIntro='complete';});
}

function transitionTheme(apply, next) {
  const root=document.documentElement;const band=document.querySelector('.theme-liquid-band');
  entranceAnimations.forEach(a=>a.cancel());
  activeTransition?.skipTransition();sweepAnimation?.cancel();
  if(root.hasAttribute("data-static-flow") || reduced.matches || contrast.matches){delete root.dataset.themeTransition;band?.classList.remove('is-sweeping','is-mobile-sweep');apply();return;}
  const ltr=next==='dark';
  root.dataset.themeTransition=ltr?'ltr':'rtl';
  band.classList.add('is-sweeping');
  band.classList.toggle('is-mobile-sweep',mobileTheme.matches);
  const half=band.getBoundingClientRect().width/2;
  const span=innerWidth;
  const from=ltr?-half:innerWidth-half,to=ltr?innerWidth-half:-half;
  band.style.transform=`translate3d(${from}px,0,0)`;
  const finish=transition=>{
    if(transition!==activeTransition)return;
    band.classList.remove('is-sweeping','is-mobile-sweep');delete root.dataset.themeTransition;activeTransition=null;
  };
  // INTEGRATION: mobile-navigation — mobile theme uses one narrow compositor layer,
  // not two full-page snapshots with animated clip paths over live blurred panels.
  if(mobileTheme.matches || !document.startViewTransition) {
    apply();
    const flight=band.animate([{transform:`translate3d(${from}px,0,0)`,opacity:0},{opacity:1,offset:.12},{transform:`translate3d(${to}px,0,0)`,opacity:0}],{duration:mobileTheme.matches?380:850,easing:ease});
    sweepAnimation=flight;const marker={skipTransition:()=>flight.cancel()};activeTransition=marker;
    flight.finished.catch(()=>{}).then(()=>finish(marker));return;
  }
  const transition=document.startViewTransition(apply);activeTransition=transition;
  transition.ready.then(()=>{
    const newFrame=ltr ? ['inset(0 100% 0 0)','inset(0 0% 0 0)'] : ['inset(0 0 0 100%)','inset(0 0 0 0%)'];
    root.animate([{clipPath:newFrame[0]},{clipPath:newFrame[1]}],{duration:850,easing:ease,pseudoElement:'::view-transition-new(root)'});
    // The glass edge shares the snapshot timeline and follows the exact reveal boundary.
    root.animate([{transform:`translateX(0px)`,opacity:0},{opacity:1,offset:.08},{transform:`translateX(${ltr?span:-span}px)`,opacity:0}],{duration:850,easing:ease,pseudoElement:'::view-transition-new(theme-ribbon)'});
  }).catch(()=>{});
  transition.finished.catch(()=>{}).then(()=>finish(transition));
}
