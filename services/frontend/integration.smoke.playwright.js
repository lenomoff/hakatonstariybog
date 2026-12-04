async page => {
 const base=new URL('/',page.url()).href;
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const suffix=Date.now().toString(36);
 const username='qa_'+suffix,password='QA-'+suffix+'-check';
 const name='QA интеграции '+suffix;
 if(!await page.locator('#account-dialog').isVisible())await page.locator('#account-button').click();
 await page.locator('#auth-mode').selectOption('register');
 await page.locator('#auth-name').fill('QA — техническая проверка');
 await page.locator('#auth-username').fill(username);await page.locator('#auth-password').fill(password);
 await page.locator('#account-form button[type=submit]').click();
 await page.locator('#account-dialog').waitFor({state:'hidden',timeout:20000});
 await page.locator('.sidebar-bottom a').click();
 await page.locator('#project-name').fill(name);await page.locator('#project-idea').fill('QA: помощь студентам с расписанием. Синтетические данные, не интервью.');
 await page.locator('#create-form button[type=submit]').click();
 await page.waitForURL('**/describe-idea.html');
 await page.evaluate(()=>window.qaShell=document.querySelector('.topbar'));
 const answers=['QA: помощь студентам с расписанием','QA: студент не находит аудиторию','QA: студент знает место и время занятия'];
 for(let i=0;i<3;i++) {
  await page.locator('#answer').fill(answers[i]);await page.locator('#answer-submit').click();await page.locator('#answer-submit').click();
  if(i<2)await page.waitForFunction(i=>document.querySelector(`[data-step="${i}"]`)?.getAttribute('aria-current')==='step',i+1);
 }
 await page.waitForURL('**/research-plan.html');
 assert(await page.evaluate(()=>window.qaShell===document.querySelector('.topbar')),'Shell survives navigation');
 await page.locator('#add-hyp').click();await page.locator('[data-hyp=text]').fill('QA: расписание трудно найти');
 await page.locator('[data-hyp=confirm]').fill('QA: пример прошлого затруднения');await page.locator('[data-hyp=reject]').fill('QA: доступный источник уже помогает');
 await page.locator('#audience').fill('QA: первокурсники');await page.locator('#add-question').click();
 await page.locator('.question-row textarea').fill('QA: как вы искали расписание вчера?');
 await page.locator('#research-form button[type=submit]').click();
 await page.waitForFunction(()=>document.querySelector('#save-status')?.textContent==='Сохранено в базе');
 const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('point.project.v1')));
 assert(JSON.stringify(saved.answers)===JSON.stringify(answers),'All answers persisted');

 // A failing storage request must leave both the old record and current draft intact.
 await page.route('**/api/storage/projects/*/workspace',route=>route.request().method()==='PUT' ? route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({detail:'QA: база недоступна'})}) : route.continue());
 await page.locator('#audience').fill('QA: черновик при ошибке');await page.locator('#research-form button[type=submit]').click();
 await page.waitForFunction(()=>document.querySelector('#save-status')?.classList.contains('error'));
 assert(await page.locator('#audience').inputValue()==='QA: черновик при ошибке','Failed save retains draft');
 assert(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('point.project.v1')).audience)==='QA: первокурсники','Failed save preserves previous record');
 await page.unroute('**/api/storage/projects/*/workspace');
 await page.locator('#research-form button[type=submit]').click();
 await page.waitForFunction(()=>document.querySelector('#save-status')?.textContent==='Сохранено в базе');

 await page.route('**/api/mentor',route=>route.fulfill({status:502,contentType:'application/json',body:'{"error":{"message":"QA: провайдер недоступен"}}'}));
 const question='Как проверить эту гипотезу, не подсказывая человеку ответ? Не составляй готовый план.';
 await page.locator('#mentor-input').fill(question);await page.locator('#mentor-send').click();
 await page.waitForFunction(()=>document.querySelector('#mentor-status')?.classList.contains('error'));
 assert(await page.locator('#mentor-input').inputValue()===question,'Provider error retains question');
 await page.unroute('**/api/mentor');
 const before=await page.evaluate(()=>sessionStorage.getItem('point.project.v1'));
 const replyResponse=page.waitForResponse(r=>r.url()===base+'api/mentor'&&r.request().method()==='POST',{timeout:75000});
 await page.locator('#mentor-send').click();
 const response=await replyResponse;const reply=await response.json();
 assert(response.ok(),'Real mentor request succeeded: '+response.status());
 assert(reply.mode==='live'&&reply.provider==='deepseek','Live DeepSeek provenance');
 await page.waitForFunction(()=>document.querySelector('#mentor-send')?.disabled===false,{},{timeout:20000});
 assert(await page.evaluate(()=>sessionStorage.getItem('point.project.v1'))===before,'Mentor does not rewrite project');
 assert(await page.locator('#mentor-input').inputValue()===question,'Live reply retains user question');

 // Remove the old tab cache: restore must come from the database, including chat.
 await page.evaluate(()=>sessionStorage.removeItem('point.project.v1'));await page.reload();
 await page.waitForFunction(()=>document.querySelector('#audience')?.value==='QA: черновик при ошибке');
 assert(await page.locator('[data-hyp=text]').inputValue()==='QA: расписание трудно найти','Research restored from DB');
 await page.waitForFunction(()=>document.querySelector('#mentor-history')?.textContent.includes('Как проверить эту гипотезу'));

 for(const width of [1440,1024,390,320]){
  await page.setViewportSize({width,height:1000});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow at '+width);
 }
 await page.setViewportSize({width:1440,height:1000});
 await page.locator('.theme-toggle').click();
 const theme=await page.locator('html').getAttribute('data-theme');await page.reload();
 assert(await page.locator('html').getAttribute('data-theme')===theme,'Theme persists after reload');
 await page.locator('#logout-button').click();await page.locator('#account-button').click();
 await page.locator('#auth-mode').selectOption('login');await page.locator('#auth-username').fill(username);await page.locator('#auth-password').fill(password);
 await page.locator('#account-form button[type=submit]').click();await page.locator('#account-dialog').waitFor({state:'hidden',timeout:20000});
 await page.waitForFunction(()=>document.querySelector('#audience')?.value==='QA: черновик при ошибке');
 await page.locator('.navigation a[href="workspace.html"]').click();
 await page.waitForURL('**/workspace.html');await page.goBack();await page.waitForURL('**/research-plan.html');
 assert(errors.length===0,'No browser errors: '+errors.join('; '));
 await page.screenshot({path:'output/playwright/integrated-demo.png',fullPage:true});
 await page.evaluate(result=>sessionStorage.setItem('point.integration.result',JSON.stringify(result)),{ok:true,mode:reply.mode,provider:reply.provider,checks:['registration','login','project creation','idea answers','research','storage failure','provider failure','live mentor','no project mutation','DB restore without cache','chat restore','theme','responsive','back'],qaProject:name});
 console.log('INTEGRATION PASS: real DeepSeek + SQLite + authenticated frontend; synthetic QA data only.');
}
