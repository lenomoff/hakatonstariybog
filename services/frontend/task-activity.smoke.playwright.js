async page => {
 const base=new URL('/',page.url()).href,stamp=Date.now(),password='PreviewTask!2026';
 const leader='preview_lead_'+stamp,designer='preview_design_'+stamp,errors=[];
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 for(const c of page.context().browser().contexts())if(c!==page.context())await c.close();
 const memberContext=await page.context().browser().newContext({viewport:{width:1440,height:1000}}),member=await memberContext.newPage();
 member.on('pageerror',e=>errors.push(e.message));member.on('dialog',d=>d.accept());
 async function signup(p,name,username){await p.goto(base);await p.evaluate(()=>{localStorage.removeItem('point.auth.v1');localStorage.removeItem('point.project.id.v1');sessionStorage.clear();});await p.reload();await p.locator('#account-button').click();await p.locator('#auth-mode').selectOption('register');await p.locator('#auth-name').fill(name);await p.locator('#auth-username').fill(username);await p.locator('#auth-password').fill(password);await p.locator('#account-form button[type=submit]').click();await p.locator('#account-dialog').waitFor({state:'hidden'});}
 await signup(page,'Тимур · демо',leader);await signup(member,'Михаил · демо',designer);
 await page.getByRole('link',{name:'Новый проект',exact:true}).click();await page.locator('#project-name').fill('ARCANUM · задачи команды · демо');await page.locator('#project-idea').fill('Учебный проект для проверки задач и сообщений. Данные синтетические.');await page.locator('#create-form button[type=submit]').click();await page.locator('#answer').waitFor();
 await page.getByRole('link',{name:'Настройки',exact:true}).click();await page.locator('#member-username').fill(designer);await page.locator('#member-form summary').click();await page.locator('#member-form').getByLabel('Участник',{exact:true}).uncheck();await page.locator('#member-form').getByLabel('Дизайн',{exact:true}).check();await page.locator('#member-form button').click();await page.locator('#members-list').getByText('Михаил · демо',{exact:true}).waitFor();
 const memberId=Number((await page.locator('#members-list form').filter({hasText:'Михаил · демо'}).getAttribute('id')).slice(5));
 await page.getByRole('link',{name:'Личный кабинет',exact:true}).click();await page.locator('.task-composer>summary').click();
 async function create(title,steps,assignee=memberId){await page.locator('#task-title').fill(title);await page.locator('#task-steps').fill(steps);await page.locator('#task-description').fill('Проверьте результат самостоятельно и обсудите его с командой.');const due=new Date();due.setHours(18,0,0,0);await page.locator('#task-due').fill(due.getFullYear()+'-'+String(due.getMonth()+1).padStart(2,'0')+'-'+String(due.getDate()).padStart(2,'0')+'T18:00');await page.locator('#task-assignee').selectOption(String(assignee));await page.locator('#task-form button[type=submit]').click();await page.locator('#task-title').filter({hasText:''}).waitFor();await page.waitForFunction(()=>document.querySelector('#task-title').value==='');}
 await create('Подготовить прототип личного кабинета','Изучить референс\nНабросать экран\nОбсудить с командой');
 await create('Проверить понятность вопросов интервью','Прочитать вопросы\nНайти непонятные формулировки');
 await create('Подготовить демонстрацию команды','Проверить сценарий\nСобрать обратную связь',Number((await page.locator('#task-assignee option').filter({hasText:'Тимур · демо'}).getAttribute('value'))));
 await page.locator('.task-composer>summary').click();await page.locator('#filter-team').click();
 let leaderTask=page.locator('[data-task-row]').filter({hasText:'Подготовить прототип'});
 await leaderTask.getByText('Не просмотрено',{exact:true}).waitFor();
 await member.reload();await member.getByRole('link',{name:'Личный кабинет',exact:true}).click();
 let memberTask=member.locator('[data-task-row]').filter({hasText:'Подготовить прототип'});await memberTask.waitFor();
 assert((await leaderTask.innerText()).includes('Не просмотрено'),'Loading list does not mark read');
 await memberTask.locator('summary').click();await leaderTask.locator('.task-receipt.seen').waitFor({timeout:10000});
 assert((await leaderTask.locator('.task-state-label').innerText())==='К выполнению','Viewing does not start work');
 await memberTask.locator('[data-step-index="0"]').check();await leaderTask.locator('.task-state-label').filter({hasText:'В работе'}).waitFor({timeout:10000});
 assert((await leaderTask.locator('.task-step-count').innerText())==='1/3 шагов','Step synced to leader');
 await member.reload();await memberTask.locator('summary').click();assert(await memberTask.locator('[data-step-index="0"]').isChecked(),'Checklist persists');
 const second=member.locator('[data-task-row]').filter({hasText:'Проверить понятность'});await second.locator('summary').click();await second.locator('.task-discuss').click();
 await member.route('**/api/team-assistant',r=>r.fulfill({status:502,json:{error:{message:'Явная тестовая ошибка провайдера'}}}));
 await member.locator('#coach-input').fill('Как проверить формулировки вопросов?');await member.locator('#coach-form button').click();
 await second.locator('.task-state-label').filter({hasText:'В работе'}).waitFor();await member.getByText('Явная тестовая ошибка провайдера',{exact:true}).waitFor();
 assert((await member.locator('#coach-input').inputValue()).includes('формулировки'),'Provider error keeps question');await member.unroute('**/api/team-assistant');
 await member.locator('#coach-input').fill('');
 await member.getByRole('link',{name:'Стол переговоров',exact:true}).click();await member.locator('#message-input').fill('Прототип начал: изучил референс. Сегодня покажу первый экран.');await member.locator('#message-form button').click();
 await page.getByRole('link',{name:'Стол переговоров',exact:true}).click();await page.locator('#room-messages').getByText('Прототип начал: изучил референс. Сегодня покажу первый экран.',{exact:true}).waitFor();await page.locator('#message-input').fill('Отлично, обсудим экран на демо. Если будут вопросы — напиши здесь.');await page.locator('#message-form button').click();await page.locator('.room-message.mine').waitFor();
 assert(await page.locator('.room-message:not(.mine)').count()>0,'Incoming bubble');assert(await page.locator('.room-message.mine').count()>0,'Outgoing bubble');
 for(const theme of ['light','dark']){await page.evaluate(t=>{localStorage.setItem('point.theme',t);},theme);await page.reload();await page.evaluate(t=>{if(document.documentElement.dataset.theme!==t)document.querySelector('.theme-toggle')?.click();},theme);await page.waitForTimeout(1700);for(const width of [1440,390]){await page.setViewportSize({width,height:1000});await page.waitForTimeout(800);await page.screenshot({path:`output/task-activity/meeting-${width}-${theme}.png`,fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Chat no horizontal overflow');}}
 await page.getByRole('link',{name:'Личный кабинет',exact:true}).click();await page.locator('#filter-team').click();await page.locator('[data-task-row]').filter({hasText:'Подготовить прототип'}).locator('summary').click();
 for(const theme of ['light','dark']){await page.evaluate(t=>{if(document.documentElement.dataset.theme!==t)document.querySelector('.theme-toggle')?.click();},theme);await page.waitForTimeout(1200);for(const width of [1440,390]){await page.setViewportSize({width,height:1000});await page.waitForTimeout(800);await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:`output/task-activity/personal-${width}-${theme}.png`,fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Tasks no horizontal overflow');}}
 assert(!errors.length,errors.join('; '));await page.setViewportSize({width:1440,height:1000});await memberContext.close();
 return {ok:true,leader,password,base,checks:['explicit assignee receipt','view is not start','step starts work','AI question starts work','provider failure preserves input','leader polling','persisted checklist','message bubbles','1440/390 both themes']};
}
