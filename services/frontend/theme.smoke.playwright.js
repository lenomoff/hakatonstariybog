async page => {
 const base=new URL('/',page.url()).href;
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 await page.goto(base);
 const saved=await page.evaluate(()=>localStorage.getItem('point.theme'));
 const project=await page.evaluate(()=>sessionStorage.getItem('point.project.v1'));
 let result='FAILED: theme test incomplete';
 try {
  await page.evaluate(()=>localStorage.removeItem('point.theme'));
  await page.emulateMedia({colorScheme:'dark'});
  await page.reload();
  assert(await page.locator('html').getAttribute('data-theme')==='dark','System dark theme is used by default');
  await page.emulateMedia({colorScheme:'light'});
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
  assert(await page.locator('html').getAttribute('data-theme')==='light','System changes are followed without an override');
  await page.getByRole('button',{name:'Тёмная тема',exact:true}).click();
  await page.waitForFunction(()=>!document.documentElement.dataset.themeTransition);
  assert(await page.locator('html').getAttribute('data-theme')==='dark','Switch enables dark theme');
  assert(await page.getByRole('button',{name:'Тёмная тема',exact:true}).getAttribute('aria-pressed')==='true','Toggle exposes state');
  assert(await page.evaluate(()=>localStorage.getItem('point.theme'))==='dark','Preference is persisted');
  for(const width of [1440,1024,390,320]){
   await page.setViewportSize({width,height:900});
   for(const route of ['index.html','workspace.html','create-project.html','describe-idea.html','research-plan.html']){
    await page.goto(base+route);
    await page.locator('.theme-toggle').waitFor();
    assert(await page.locator('html').getAttribute('data-theme')==='dark','Theme persists on '+route);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow '+width+' '+route);
   }
  }
  await page.reload();
  assert(await page.locator('html').getAttribute('data-theme')==='dark','Preference survives reload');
  await page.emulateMedia({contrast:'more'});
  assert(await page.locator('.sidebar').evaluate(el=>getComputedStyle(el).backdropFilter==='none'),'Dark high contrast removes blur');
  await page.emulateMedia({contrast:'no-preference'});
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Unavailable','SecurityError');};});
  await page.locator('.theme-toggle').click();
  await page.waitForFunction(()=>!document.documentElement.dataset.themeTransition);
  assert(await page.locator('html').getAttribute('data-theme')==='light','Switch still works if storage fails');
  assert((await page.locator('.theme-controls + [role=status]').textContent()).includes('не разрешил запомнить'),'Storage limitation is announced');
  assert(await page.evaluate(()=>sessionStorage.getItem('point.project.v1'))===project,'Project data is untouched');
  await page.reload();
  result='PASS: system default/change, explicit switch, persistence across 5 pages × 4 widths, reload, high contrast, storage failure, unchanged project data';
 } catch(error) {result='FAILED: '+error.message;throw error;}
 finally {
  await page.reload();
  await page.evaluate(saved=>{if(saved===null)localStorage.removeItem('point.theme');else localStorage.setItem('point.theme',saved);},saved);
  await page.emulateMedia({colorScheme:'light',contrast:'no-preference'});
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(base+'workspace.html');
  await page.evaluate(result=>sessionStorage.setItem('point.theme.smoke',result),result);
 }
 return result;
}
