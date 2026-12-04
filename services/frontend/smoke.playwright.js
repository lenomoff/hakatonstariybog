async page => {
 const base = 'http://127.0.0.1:4176/';
 const assert = (ok,message) => { if(!ok) throw Error(message); };
 const errors=[];
 let result='FAILED: test did not reach completion';
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);
 const backup=await page.evaluate(()=>Object.fromEntries(['point.project.v1','projectIdea','projectName'].map(k=>[k,sessionStorage.getItem(k)])));
 try {
  await page.evaluate(()=>['point.project.v1','projectIdea','projectName'].forEach(k=>sessionStorage.removeItem(k)));
  assert(await page.locator('.glass-selection').count()===1,'Glass navigation enhancement is attached');
  for(const width of [1440,1024,390,320]){
   await page.setViewportSize({width,height:900});
   for(const route of ['workspace.html','create-project.html','describe-idea.html','research-plan.html']){
    await page.goto(base+route);
    await page.locator('h1').waitFor();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow: '+route+' at '+width);
    assert(await page.locator('h1').count()===1,'One main heading per page');
   }
  }
  await page.goto(base+'workspace.html');
  await page.setViewportSize({width:1440,height:1000});
  await page.locator('.idea-sheet').hover();
  await page.evaluate(()=>new Promise(requestAnimationFrame));
  assert(await page.locator('.idea-sheet').evaluate(el=>!!el.style.getPropertyValue('--light-x')),'Glass responds to pointer');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('.idea-sheet').hover({position:{x:40,y:40}});
  assert(await page.locator('.idea-sheet').evaluate(el=>!el.style.getPropertyValue('--light-x')),'Reduced motion disables pointer light');
  await page.emulateMedia({reducedMotion:'no-preference',contrast:'more'});
  assert(await page.locator('.sidebar').evaluate(el=>getComputedStyle(el).backdropFilter==='none'),'High contrast removes transparency');
  await page.emulateMedia({contrast:'no-preference'});
  await page.goto(base+'create-project.html');
  await page.locator('#project-name').fill('QA <project>');
  await page.locator('#project-idea').fill('Учебная идея для проверки сохранения');
  await page.locator('button[type=submit]').click();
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
  await page.locator('button[type=submit]').click();
  await page.reload();
  assert(await page.locator('[data-hyp=text]').inputValue()==='Проверяемая гипотеза','Hypothesis survives reload');
  assert(await page.locator('.question-row textarea').inputValue()==='Как вы готовились в последний раз?','Question survives reload');
  const before=await page.evaluate(()=>sessionStorage.getItem('point.project.v1'));
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Full','QuotaExceededError');};});
  await page.locator('#audience').fill('Несохранённая правка');
  await page.locator('button[type=submit]').click();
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
  assert(errors.length===0,'Browser errors: '+errors.join('; '));
  result='PASS: 4 screens × 4 widths; glass pointer, reduced motion, high contrast; create, confirm, research editing/add/remove, reload, quota failure, unsaved navigation, text escaping.';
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

