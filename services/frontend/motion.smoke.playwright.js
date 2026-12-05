async page => {
 const base=new URL('/',page.url()).href;
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 await page.goto(base+'describe-idea.html');
 const saved=await page.evaluate(()=>localStorage.getItem('point.theme'));
 try {
  for(const width of [1440,390,320]){
   await page.setViewportSize({width,height:900});
   for(const step of [2,0,1]){
    await page.locator(`[data-step="${step}"]`).click();
    await page.waitForFunction(step=>document.querySelector(`[data-step="${step}"]`)?.getAttribute('aria-current')==='step',step);
    await page.waitForFunction(()=>!document.getAnimations().some(a=>a.playState==='running'&&a.effect?.getTiming().iterations!==Infinity));
    const gap=await page.evaluate(()=>{const a=document.querySelector('[data-step][aria-current]').getBoundingClientRect(),b=document.querySelector('.question-selection').getBoundingClientRect();return Math.abs(a.x-b.x)+Math.abs(a.width-b.width);});
    assert(gap<2,'Lens aligns with selected tab');
   }
   await page.locator('.theme-toggle').click();
   await page.waitForFunction(()=>!document.documentElement.dataset.themeTransition);
   assert(await page.locator('.theme-thumb').count()===1,'Switch keeps a single thumb');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow');
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('[data-step="0"]').click();
  assert(await page.locator('.theme-thumb').evaluate(el=>getComputedStyle(el).transitionDuration)==='0s','Reduced motion disables thumb travel');
  await page.locator('.navigation a').first().click();
  await page.waitForURL('**/workspace.html');
  assert(await page.locator('.glass-selection').count()===1,'Page navigation retains glass selection');
  return 'PASS: tab selection/lens geometry, repeated changes, theme switch, 3 widths, reduced motion, page navigation';
 } finally {
  await page.evaluate(saved=>saved===null?localStorage.removeItem('point.theme'):localStorage.setItem('point.theme',saved),saved);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.reload();
 }
}
