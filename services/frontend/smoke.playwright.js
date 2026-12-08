async page => {
 const base = 'http://127.0.0.1:4175/';
 const assert = (ok,message) => { if(!ok) throw Error(message); };
 const errors=[];
 let result='FAILED: test did not reach completion';
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);
 const backup=await page.evaluate(()=>Object.fromEntries(['point.project.v1','point.mentorChat.v1','projectIdea','projectName'].map(k=>[k,sessionStorage.getItem(k)])));
 try {
  await page.evaluate(()=>['point.project.v1','point.mentorChat.v1','projectIdea','projectName'].forEach(k=>sessionStorage.removeItem(k)));
  for(const width of [1440,1024,390,320]){
   await page.setViewportSize({width,height:900});
   for(const route of ['workspace.html','create-project.html','describe-idea.html','research-plan.html','mentor-chat.html']){
    await page.goto(base+route);
    await page.locator('h1').waitFor();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow: '+route+' at '+width);
    assert(await page.locator('h1').count()===1,'One main heading per page');
   }
  }
  await page.goto(base+'create-project.html');
  await page.locator('#project-name').fill('QA <project>');
  await page.locator('#project-idea').fill('Учебная идея для проверки сохранения');
  await page.locator('#create-form button[type=submit]').click();
  await page.waitForURL('**/describe-idea.html');
  for(const answer of ['Своя идея','Проблема для студентов','Результат для человека']){
   await page.locator('#answer').fill(answer);
   await page.locator('#answer-submit').click();
   assert(await page.locator('#answer-summary').textContent()===answer,'Confirmation preserves exact text');
   await page.locator('#answer-submit').click();
  }
  await page.waitForURL('**/research-plan.html');
  assert(await page.locator('.hypothesis').count()===0,'New projects do not inherit sample hypotheses');
  await page.locator('#add-hyp').click();
  await page.locator('[data-hyp=text]').fill('Проверяемая гипотеза');
  await page.locator('[data-hyp=confirm]').fill('Подтверждающее наблюдение');
  await page.locator('[data-hyp=reject]').fill('Опровергающее наблюдение');
  await page.locator('#audience').fill('Студенты, недавно готовившиеся к экзамену');
  await page.locator('#add-question').click();
  await page.locator('.question-row textarea').fill('Как вы готовились в последний раз?');
  await page.locator('#add-question').click();
  await page.locator('.question-row').last().locator('button').click();
  assert(await page.locator('.question-row').count()===1,'Empty question can be removed');
  await page.locator('#add-hyp').click();
  await page.locator('.hypothesis').last().locator('[data-remove]').click();
  assert(await page.locator('.hypothesis').count()===1,'Empty hypothesis can be removed');
  await page.locator('#research-form button[type=submit]').click();
  await page.reload();
  assert(await page.locator('[data-hyp=text]').inputValue()==='Проверяемая гипотеза','Hypothesis survives reload');
  assert(await page.locator('.question-row textarea').inputValue()==='Как вы готовились в последний раз?','Question survives reload');
  const before=await page.evaluate(()=>sessionStorage.getItem('point.project.v1'));
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Full','QuotaExceededError');};});
  await page.locator('#audience').fill('Несохранённая правка');
  await page.locator('#research-form button[type=submit]').click();
  assert((await page.locator('#save-status').textContent()).includes('Не удалось сохранить'),'Storage failure is visible');
  assert(await page.locator('#audience').inputValue()==='Несохранённая правка','Storage failure retains draft');
  assert(await page.evaluate(()=>sessionStorage.getItem('point.project.v1'))===before,'Storage failure preserves previous save');
  page.once('dialog',d=>d.dismiss());
  await page.locator('.navigation a').first().click();
  assert(page.url().includes('research-plan.html'),'Cancel navigation keeps unsaved work');
  page.once('dialog',d=>d.accept());
  await page.locator('.navigation a').first().click();
  await page.waitForURL('**/workspace.html');
  assert((await page.locator('h1').textContent())==='QA <project>','Names render as text');
  assert((await page.locator('.journey').textContent()).includes('3 из 3'),'Overview uses real answer count');
  const projectBeforeChat=await page.evaluate(()=>sessionStorage.getItem('point.project.v1'));
  await page.evaluate(()=>sessionStorage.removeItem('point.mentorChat.v1'));
  await page.goto(base+'mentor-chat.html');
  await page.locator('h1').waitFor();
  assert(await page.locator('#mentor-chat-input').getAttribute('maxlength')==='12000','Long-answer field has 12000-character limit');
  await page.locator('[name="mentor-mode-page"][value="personal-project"]').check();
  await page.locator('[name="mentor-mode-page"][value="common-goal"]').check();
  assert(await page.locator('[name="mentor-mode-page"][value="common-goal"]').isChecked(),'Common goal can be selected');
  assert(await page.locator('[name="mentor-mode-compact"][value="common-goal"]').isChecked(),'Modes stay synchronized');
  const testMessage='Развёрнутый ответ. '.repeat(100)+'\n<img src=x onerror="window.__xss=1">\nКонец';
  await page.locator('#mentor-chat-input').fill(testMessage);
  await page.locator('#mentor-chat-form').getByRole('button',{name:'Отправить'}).click();
  const chatTranscript=page.locator('.chat-transcript-large');
  assert(await chatTranscript.locator('.chat-message p').textContent()===testMessage,'Long message is preserved without truncation');
  assert(await chatTranscript.locator('img').count()===0,'HTML-like message rendered as text');
  assert(await page.evaluate(()=>window.__xss!==true),'Message cannot execute HTML');
  const authors=await page.locator('.chat-message-author').allTextContents();
  assert(authors.length>0&&authors.every(a=>a==='Вы'),'No fabricated mentor response');
  assert((await page.locator('#chat-status').textContent()).includes('Ответ модели не создан'),'No-AI status is honest');
  const chatSaved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('point.mentorChat.v1')));
  assert(chatSaved.mode==='common-goal','Common-goal mode saved');
  assert(chatSaved.messages.length===1&&chatSaved.messages[0].mode==='common-goal','Message mode saved');
  assert(chatSaved.messages[0].text===testMessage,'Saved message is complete');
  assert(await page.evaluate(()=>sessionStorage.getItem('point.project.v1'))===projectBeforeChat,'Chat does not change project data');
  assert(errors.length===0,'Browser errors: '+errors.join('; '));
  result='PASS: 5 screens × 4 widths; create, confirm, research editing/add/remove, reload, quota failure, unsaved navigation, text escaping; mentor chat modes, long text, escaping, local-only status.';
  return result;
 } catch(error) {
  result='FAILED: '+error.message;
  throw error;
 } finally {
  await page.evaluate(saved=>{
   for(const [k,v] of Object.entries(saved)){if(v===null)sessionStorage.removeItem(k);else sessionStorage.setItem(k,v);}
  },backup);
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(base+'workspace.html');
  await page.evaluate(result=>sessionStorage.setItem('point.smoke.result',result),result);
 }
}

