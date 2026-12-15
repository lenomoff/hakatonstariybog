/* Runs in <head>, before CSS, to avoid a light flash on dark page loads. */
(() => {
 const key='point.theme';
 const system=matchMedia('(prefers-color-scheme: dark)');
 let preference=null;
 try { const saved=localStorage.getItem(key);if(saved==='light'||saved==='dark')preference=saved; } catch {}
 let button,notice;
 const icons={
  light:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  dark:'<path d="M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10Z"/>'
 };
 function apply() {
  const theme=preference||(system.matches?'dark':'light');
  document.documentElement.dataset.theme=theme;
  document.documentElement.style.colorScheme=theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#0c1825':'#dce1df');
  if(button){
   button.setAttribute('aria-pressed',String(theme==='dark'));
   button.title=theme==='dark'?'Включить светлую тему':'Включить тёмную тему';
   if(!button.querySelector('.theme-track'))button.innerHTML='<span class="theme-track" aria-hidden="true"><span class="theme-thumb"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></svg></span></span><span class="theme-label"></span>';
   button.querySelector('svg').innerHTML=icons[theme];
   button.querySelector('.theme-label').textContent=theme==='dark'?'Тёмная':'Светлая';
  }
 }
 apply();
 system.addEventListener('change',()=>{if(!preference)apply();});
 window.addEventListener('storage',event=>{
  if(event.key!==key&&event.key!==null)return;
  preference=event.newValue==='light'||event.newValue==='dark'?event.newValue:null;
  apply();
 });
 // INTEGRATION: workspace-theme
 document.addEventListener('DOMContentLoaded',()=>{
  const header=document.querySelector('.topbar');if(!header)return;
  button=document.createElement('button');button.type='button';button.className='theme-toggle';
  button.setAttribute('aria-label','Тёмная тема');
  notice=document.createElement('span');notice.className='sr-only';notice.setAttribute('role','status');
  const controls=document.createElement('div');controls.className='theme-controls';
  const label=header.querySelector('.local-label');if(label)controls.append(label);
  controls.append(button);header.append(controls,notice);
  button.onclick=()=>{
   preference=(preference||document.documentElement.dataset.theme)==='dark'?'light':'dark';
   if(window.ArcanumMotion)window.ArcanumMotion.transitionTheme(apply,preference);else apply();
   try { localStorage.setItem(key,preference);notice.textContent=preference==='dark'?'Включена тёмная тема':'Включена светлая тема'; }
   catch { notice.textContent='Тема изменена, но браузер не разрешил запомнить выбор. После перезагрузки будет применена системная тема.'; }
  };
  // During a View Transition Chromium may retarget pointer hits to <html>.
  document.addEventListener('click',event=>{
   if(event.target!==document.documentElement || !document.documentElement.dataset.themeTransition)return;
   const r=button.getBoundingClientRect();
   if(event.clientX>=r.left && event.clientX<=r.right && event.clientY>=r.top && event.clientY<=r.bottom){event.preventDefault();button.click();}
  });
  apply();
 });
})();
