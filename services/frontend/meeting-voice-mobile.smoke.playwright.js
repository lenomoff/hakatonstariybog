async page => {
 const base='http://127.0.0.1:4222',assert=(ok,message)=>{if(!ok)throw Error(message);},stamp=Date.now();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.context().addInitScript(()=>{window.__voicePCs=[];window.RTCPeerConnection=new Proxy(window.RTCPeerConnection,{construct(target,args){const pc=new target({...args[0],iceTransportPolicy:'relay',iceServers:[]});window.__voicePCs.push(pc);return pc;}});});
 await page.context().addInitScript(()=>{window.__relayPlayback=[];window.__audioContexts=[];const Native=window.AudioContext;window.AudioContext=new Proxy(Native,{construct(target,args){const c=new target(...args);window.__audioContexts.push(c);return c;}});const original=AudioContext.prototype.createBufferSource;AudioContext.prototype.createBufferSource=function(...args){const node=original.apply(this,args),start=node.start.bind(node);node.start=(...a)=>{const samples=node.buffer?.getChannelData(0);window.__relayPlayback.push({energy:samples?.reduce((v,x)=>v+x*x,0),state:this.state,samples:samples?.length});return start(...a);};return node;};});
 await page.goto(base);
 const setup=await page.evaluate(async stamp=>{
  const request=async(path,body,token)=>{const r=await fetch('/api/storage'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});if(!r.ok)throw Error(await r.text());return r.json();};
  const users=[];
  for(const [suffix,name] of [['lead','QA · Ведущий'],['member','QA · Участник']]){
   const username='voice_'+suffix+'_'+stamp;await request('/register',{name,username,password:'VoiceSynthetic!2026'});
   const response=await fetch('/api/storage/token',{method:'POST',body:new URLSearchParams({username,password:'VoiceSynthetic!2026'})});const {access_token}=await response.json();users.push({token:access_token,username});
  }
  const project=await request('/projects/',{title:'QA · голосовая комната',description:'Синтетическая проверка WebRTC'},users[0].token);
  await request('/projects/'+project.id+'/members',{username:users[1].username,role:'member'},users[0].token);
  return {users,project:project.id};
 },stamp);
 const browser=page.context().browser(),memberContext=await browser.newContext({permissions:['microphone'],viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3,userAgent:'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'}),member=await memberContext.newPage();
 await memberContext.addInitScript(()=>{window.__voicePCs=[];window.RTCPeerConnection=new Proxy(window.RTCPeerConnection,{construct(target,args){const pc=new target({...args[0],iceTransportPolicy:'relay',iceServers:[]});window.__voicePCs.push(pc);return pc;}});});
 await memberContext.addInitScript(()=>{window.__relayPlayback=[];window.__audioContexts=[];const Native=window.AudioContext;window.AudioContext=new Proxy(Native,{construct(target,args){const c=new target(...args);window.__audioContexts.push(c);return c;}});const original=AudioContext.prototype.createBufferSource;AudioContext.prototype.createBufferSource=function(...args){const node=original.apply(this,args),start=node.start.bind(node);node.start=(...a)=>{const samples=node.buffer?.getChannelData(0);window.__relayPlayback.push({energy:samples?.reduce((v,x)=>v+x*x,0),state:this.state,samples:samples?.length});return start(...a);};return node;};});
 member.on('pageerror',e=>errors.push(e.message));
 async function login(p,user){await p.goto(base);await p.evaluate(({user,id})=>{localStorage.setItem('point.auth.v1',user.token);localStorage.setItem('point.project.id.v1',String(id));},{user,id:setup.project});await p.goto(base+'/meeting.html');await p.locator('#voice-join').waitFor();}
 await login(page,setup.users[0]);await login(member,setup.users[1]);
 await page.locator('#voice-join').tap();await page.locator('#voice-mic').waitFor({state:'visible'});
 assert(await page.locator('#voice-mic').getAttribute('aria-pressed')==='false','Microphone starts muted');
 await member.locator('#voice-join').tap();await member.locator('#voice-mic').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelectorAll('#voice-members li').length===2);
 await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('Звук через сервер'),null,{timeout:30000});
 await member.waitForFunction(()=>document.querySelector('#voice-status')?.textContent.includes('Звук через сервер'),null,{timeout:15000});
 assert(await member.evaluate(()=>window.__relayPlayback.length===0),'Muted entry sends no fallback audio');
 await page.locator('#voice-mic').tap();
 await member.waitForFunction(()=>window.__relayPlayback.some(p=>p.energy>1&&p.state==='running'),null,{timeout:15000});
 await member.locator('#voice-members .is-speaking').first().waitFor({timeout:15000});
 const media=await member.evaluate(()=>({mode:'https-relay',playback:window.__relayPlayback.find(p=>p.energy>1),peers:window.__voicePCs.map(pc=>pc.connectionState)}));
 assert(media.peers.every(s=>s==='closed'),'Unusable direct connections are closed');
 await member.locator('#voice-mic').tap();
 await page.waitForFunction(()=>window.__relayPlayback.some(p=>p.energy>1&&p.state==='running'),null,{timeout:15000});
 await member.locator('#voice-mic').tap();
 await member.evaluate(async()=>{window.__testContext=window.__audioContexts.find(c=>c.state==='running');await window.__testContext.suspend();Object.defineProperty(window.__testContext,'state',{configurable:true,get:()=> 'interrupted'});window.__testContext.dispatchEvent(new Event('statechange'));});
 await member.locator('#voice-listen').waitFor({state:'visible'});
 await member.locator('#voice-status').filter({hasText:'Телефон приостановил звук'}).waitFor();
 await member.evaluate(()=>delete window.__testContext.state);
 await member.locator('#voice-listen').tap();
 await member.waitForFunction(()=>window.__testContext.state==='running');
 assert(await member.locator('#voice-listen').isHidden(),'User can restore interrupted audio');
 await page.locator('#message-input').fill('Синтетический черновик обсуждения');await page.waitForTimeout(2100);assert(await page.locator('#message-input').inputValue()==='Синтетический черновик обсуждения','Polling preserves text draft');
 for(const [width,theme] of [[390,'light'],[390,'dark'],[360,'light'],[360,'dark']]){
  await page.setViewportSize({width,height:1000});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);await page.locator('.voice-room').scrollIntoViewIfNeeded();await page.screenshot({path:`output/playwright/meeting-voice/mobile-fallback-${width}-${theme}.png`});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
 }
 await page.locator('#voice-mic').tap();await page.waitForFunction(()=>document.querySelector('#voice-mic').getAttribute('aria-pressed')==='false');
 await page.locator('#voice-leave').tap();await page.locator('#voice-join').waitFor({state:'visible'});
 assert(await page.evaluate(()=>window.__voicePCs.every(pc=>pc.connectionState==='closed'&&pc.getSenders().every(s=>!s.track||s.track.readyState==='ended'))),'Leave closes peers and microphone');
 await member.waitForFunction(()=>document.querySelectorAll('#voice-members li').length===1);
 await page.locator('#voice-join').tap();await page.locator('#voice-mic').waitFor({state:'visible'});
 page.on('dialog',d=>d.accept());await page.locator('a[href="personal.html"]').first().tap();await page.waitForURL('**/personal.html');
 assert(await page.evaluate(()=>window.__voicePCs.every(pc=>pc.connectionState==='closed'&&pc.getSenders().every(s=>!s.track||s.track.readyState==='ended'))),'SPA navigation releases microphone');
 await member.locator('#voice-leave').tap();await member.locator('#voice-join').waitFor({state:'visible'});
 await member.evaluate(()=>{navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('QA denial','NotAllowedError'));});
 await member.locator('#voice-join').tap();await member.locator('#voice-status').filter({hasText:'Доступ к микрофону запрещён'}).waitFor();assert(await member.locator('#voice-join').isEnabled(),'Permission denial allows retry');
 await page.goto(base+'/meeting.html');
 await page.route('**/voice/*?after=*',async route=>{if(route.request().method()==='GET')await route.fulfill({status:410,contentType:'application/json',body:JSON.stringify({detail:'Разговор завершён. Подключитесь снова.'})});else await route.continue();});
 await page.locator('#voice-join').tap();
 await page.locator('#voice-status').filter({hasText:'Разговор завершён. Подключитесь снова.'}).waitFor();
 assert(await page.locator('#voice-join').isVisible(),'Expired background session offers rejoin');
 assert(await page.evaluate(()=>window.__audioContexts.every(c=>c.state==='closed')),'Expired session releases audio context');
 await page.unroute('**/voice/*?after=*');
 await memberContext.close();assert(errors.length===0,errors.join('\n'));
 const result={ok:true,project:setup.project,media,mobile:await page.evaluate(()=>({touch:navigator.maxTouchPoints,width:innerWidth,ua:navigator.userAgent})),checks:['two real Chromium contexts','muted entry','unusable ICE candidates','automatic HTTPS fallback','native Web Audio energy','speaking indicator','mute/leave/rejoin','SPA releases microphone','permission denial','polling preserves draft','360/390 light/dark','touch controls','strict autoplay','interrupted audio recovery']};
 await page.evaluate(r=>window.voiceMobileSmokeResult=r,result);return result;
}
