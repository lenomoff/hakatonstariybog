async page=>{
 const base=new URL('/',page.url()).href,password='PreviewTask!2026';const assert=(ok,m)=>{if(!ok)throw Error(m);};
 async function login(p,username){await p.goto(base+'personal.html');await p.locator('#account-button').click();await p.locator('#auth-mode').selectOption('login');await p.locator('#auth-username').fill(username);await p.locator('#auth-password').fill(password);await p.locator('#account-form button[type=submit]').click();await p.locator('#account-dialog').waitFor({state:'hidden'});await p.locator('[data-task-row]').first().waitFor();}
 await login(page,'preview_lead_1796545304009');await page.locator('#filter-team').click();
 const ctx=await page.context().browser().newContext({viewport:{width:1440,height:1000}}),member=await ctx.newPage();await login(member,'preview_design_1796545304009');
 const task=p=>p.locator('[data-task-row]').filter({hasText:'Подготовить прототип'});
 await task(member).locator('summary').click();await task(member).getByRole('button',{name:'Отправить на проверку',exact:true}).click();
 await task(page).locator('.task-state-label').filter({hasText:'На проверке'}).waitFor();
 assert(!await task(member).locator('[data-task-state] option[value=done]').count(),'Member cannot choose done');assert(await task(member).locator('[data-task-complete]').isDisabled(),'Pending check stays uncompleted');
 await task(page).locator('summary').click();await task(page).getByRole('button',{name:'Вернуть в работу',exact:true}).click();await task(member).locator('.task-state-label').filter({hasText:'В работе'}).waitFor();
 await task(member).getByRole('button',{name:'Отправить на проверку',exact:true}).click();await task(page).getByRole('button',{name:'Подтвердить выполнение',exact:true}).waitFor();
 await page.setViewportSize({width:1440,height:1000});await page.waitForTimeout(1000);await page.screenshot({path:'output/task-activity/approval-1440.png',fullPage:true});
 await page.setViewportSize({width:390,height:1000});await page.waitForTimeout(900);await page.screenshot({path:'output/task-activity/approval-390.png',fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
 await task(page).getByRole('button',{name:'Подтвердить выполнение',exact:true}).click();await task(page).waitFor({state:'detached'});
 await page.locator('[data-period=all]').click();await task(page).locator('.task-check[aria-pressed=true]').waitFor();
 await member.locator('[data-period=all]').click();await task(member).locator('.task-state-label').filter({hasText:'Готово'}).waitFor();
 const disabled=await task(member).locator('[data-task-state] option[value=done]').isDisabled();assert(disabled,'Completed display does not grant member approval');
 // Leave the synthetic example pending so the leader can inspect the new controls.
 if(await task(page).locator('details').getAttribute('open')===null)await task(page).locator('summary').click();await task(page).locator('[data-task-state]').selectOption('in_progress');await task(member).locator('.task-state-label').filter({hasText:'В работе'}).waitFor();await task(member).getByRole('button',{name:'Отправить на проверку',exact:true}).click();
 await task(page).getByRole('button',{name:'Подтвердить выполнение',exact:true}).waitFor();await page.setViewportSize({width:1440,height:1000});await ctx.close();
 return {ok:true,checks:['member submits review','cannot select or bypass done','leader returns work','leader approves','done only after approval','pending stays in inbox','1440/390']};
}
