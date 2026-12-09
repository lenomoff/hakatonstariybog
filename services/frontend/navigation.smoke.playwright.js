async page => {
 const base=new URL('/',page.url()).href;
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 await page.goto(base+'workspace.html');
 await page.locator('.theme-toggle').waitFor();
 const preference=await page.evaluate(()=>localStorage.getItem('point.theme'));
 await page.evaluate(()=>{window.spaHeader=document.querySelector('.topbar');window.spaToggle=document.querySelector('.theme-toggle');window.spaMarker=crypto.randomUUID();});
 const marker=await page.evaluate(()=>window.spaMarker);
 let result='FAILED: navigation test incomplete';
 try {
  for(const width of [1440,390,320]){
   await page.setViewportSize({width,height:900});
   for(const route of ['describe-idea.html','research-plan.html','workspace.html']){
    await page.locator(`${route==='research-plan.html'?'.project-stages':'.navigation'} a[href="${route}"]`).click();
    await page.waitForURL('**/'+route);
    assert(await page.evaluate(()=>window.spaHeader===document.querySelector('.topbar')&&window.spaToggle===document.querySelector('.theme-toggle')),'Shell and switch persist');
    assert(await page.evaluate(()=>window.spaMarker)===marker,'No document reload');
    const before=await page.locator('html').getAttribute('data-theme');
    await page.locator('.theme-toggle').click();
    await page.waitForFunction(()=>!document.documentElement.dataset.themeTransition);
    assert(await page.locator('html').getAttribute('data-theme')!==before,'Switch changes theme after navigation');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
   }
  }
  await page.goBack();await page.waitForURL('**/research-plan.html');
  await page.goForward();await page.waitForURL('**/workspace.html');
  await page.locator('.navigation a[href="describe-idea.html"]').click();
  await page.locator('#answer').fill('Несохранённый текст');
  page.once('dialog',d=>d.dismiss());
  await page.locator('.project-stages a[href="research-plan.html"]').click();
  assert(page.url().endsWith('describe-idea.html'),'Cancel keeps route');
  assert(await page.locator('#answer').inputValue()==='Несохранённый текст','Cancel keeps draft');
  page.once('dialog',d=>d.dismiss());await page.goBack();
  await page.waitForURL('**/describe-idea.html');
  assert(await page.locator('#answer').inputValue()==='Несохранённый текст','Cancelled Back restores URL and draft');
  page.once('dialog',d=>d.accept());await page.locator('.navigation a[href="workspace.html"]').click();
  await page.waitForURL('**/workspace.html');
  result='PASS: persistent shell/toggle, no reload, 3 widths, theme after navigation, Back/Forward, unsaved click/Back cancellation';return result;
 } catch(error) {result='FAILED: '+error.message;throw error;
 } finally {
  await page.evaluate(value=>value===null?localStorage.removeItem('point.theme'):localStorage.setItem('point.theme',value),preference);
  await page.reload();
  await page.evaluate(result=>sessionStorage.setItem('point.navigation.smoke',result),result);
 }
}
