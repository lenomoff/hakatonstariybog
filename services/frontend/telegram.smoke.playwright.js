async page => {
 const base=new URL('/',page.url()).href,stamp=Date.now(),errors=[];
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 page.on('pageerror',e=>errors.push(e.message));
 async function api(route,body,token){const r=await page.request.post(base+'api/storage'+route,{headers:token?{Authorization:'Bearer '+token}:{},data:body});assert(r.ok(),route+' '+r.status());return r.json();}
 async function user(name){const username='tgqa_'+Math.random().toString(36).slice(2,8)+'_'+stamp,password='TelegramPreview!26';await api('/register',{name,username,password});const r=await page.request.post(base+'api/storage/token',{form:{username,password}});assert(r.ok(),'login');return {username,token:(await r.json()).access_token};}
 const lead=await user('Тимлид'),member=await user('Участник');
 const first=await api('/projects/',{title:'Другой QA-проект'},lead.token),project=await api('/projects/',{title:'Telegram · проверка интерфейса'},lead.token);
 await api(`/projects/${project.id}/members`,{username:member.username,role:'design'},lead.token);
 async function login(p,token){await p.goto(base);await p.evaluate(({token,id})=>{localStorage.setItem('point.auth.v1',token);localStorage.setItem('point.project.id.v1',String(id));}, {token,id:first.id});}
 await login(page,lead.token);await page.goto(base+`personal.html?project=${project.id}`);
 await page.locator('#team-nudge').waitFor();await page.locator('#team-nudge-hint').filter({hasText:'Сначала подключите'}).waitFor();
 assert(await page.locator('#team-nudge').isDisabled(),'No false success while bot unconfigured');
 assert(await page.locator('#project-picker').inputValue()===String(project.id),'notification link selects permitted project');
 await page.goto(base+'settings.html');await page.locator('#telegram-connect').waitFor();assert(await page.locator('#telegram-connect').isDisabled(),'connect requires bot');
 let connected=false,nudges=0;
 await page.route('**/api/storage/telegram/status',r=>r.fulfill({json:{configured:true,available:true,connected,bot_username:'explicit_ui_fixture_bot',reminders:'За 24 часа и за 1 час'}}));
 await page.route('**/api/storage/telegram/link',r=>{if(r.request().method()==='DELETE'){connected=false;return r.fulfill({json:{connected:false}});}return r.fulfill({json:{url:'https://t.me/explicit_ui_fixture_bot?start=synthetic-link-not-a-real-bot',expires_in:600}});});
 await page.route('**/api/storage/projects/*/telegram/nudge',r=>{nudges++;return nudges===1?r.fulfill({json:{queued:1,not_connected:1}}):r.fulfill({status:429,json:{detail:'Команду уже позвали. Повторить можно через 5 минут.'}});});
 await page.reload();await page.locator('#telegram-connect').click();await page.getByRole('link',{name:'Открыть бота и нажать «Запустить»',exact:true}).waitFor();
 assert((await page.locator('#telegram-link a').getAttribute('href')).startsWith('https://t.me/'),'safe explicit link');
 connected=true;await page.reload();await page.getByText('Telegram подключён',{exact:true}).waitFor();
 await page.locator('#telegram-disconnect').click();await page.locator('#telegram-connect').waitFor();
 await page.goto(base+'personal.html');await page.locator('#team-nudge').click();await page.locator('#team-nudge-result').filter({hasText:'В очереди на отправку: 1'}).waitFor();
 await page.locator('#team-nudge').click();await page.locator('#team-status').filter({hasText:'через 5 минут'}).waitFor();
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  for(const route of ['settings.html','personal.html']){
   await page.goto(base+route);await page.locator(route==='settings.html'?'#telegram-connect':'#team-nudge').waitFor();
   for(const dark of [false,true]){
    await page.evaluate(dark=>{localStorage.setItem('point.theme',dark?'dark':'light');document.documentElement.dataset.theme=dark?'dark':'light';},dark);
    await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+route+' '+width);
    await page.screenshot({path:`output/telegram-qa/${route.replace('.html','')}-${width}-${dark?'dark':'light'}.png`,fullPage:true});
   }
  }
 }
 const memberContext=await page.context().browser().newContext();const other=await memberContext.newPage();
 await login(other,member.token);await other.goto(base+`personal.html?project=${project.id}`);await other.locator('#personal-tasks').waitFor();assert(await other.locator('#team-nudge').count()===0,'Member cannot nudge');
 await memberContext.close();assert(errors.length===0,errors.join('\n'));
 return {ok:true,project:project.id,checks:['real login and project deep link','unconfigured honest state','explicit UI fixtures: connect/disconnect and nudge queue/cooldown','leader-only button','1440/390 overflow and themes','no page errors'],liveTelegramTested:false};
}
