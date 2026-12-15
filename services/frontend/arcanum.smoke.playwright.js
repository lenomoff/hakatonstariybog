async page => {
 const base=new URL('/',page.url()).href;
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.emulateMedia({reducedMotion:'no-preference',colorScheme:'light'});
 await page.setViewportSize({width:1440,height:1000});await page.goto(base);
 await page.waitForFunction(()=>document.documentElement.dataset.arcanumIntro==='complete');
 await page.evaluate(()=>document.fonts.ready);
 assert(await page.locator('.brand').innerText()==='ARCANUM','Brand text');
 assert(await page.locator('.philosopher').count()===2,'Two independently animated philosophers');
 assert(await page.locator('.arcanum-star').count()===1,'One descending insight star');
 assert(await page.locator('.liquid-ribbon').count()===1,'One ambient glass surface');
 await page.evaluate(()=>window.arcanumShell=document.querySelector('.topbar'));
 const project=await page.evaluate(()=>sessionStorage.getItem('point.project.v1'));
 const waitTheme=()=>page.waitForFunction(()=>!document.documentElement.dataset.themeTransition);
 if(await page.locator('html').getAttribute('data-theme')!=='light'){await page.locator('.theme-toggle').click();await waitTheme();}
 await page.screenshot({path:'output/playwright/arcanum-light.png',fullPage:true});
 const before=await page.locator('.liquid-ribbon').evaluate(el=>getComputedStyle(el).transform);
 await page.locator('.theme-toggle').click();
 await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
 assert(await page.locator('html').getAttribute('data-theme-transition')==='ltr','Dark sweep moves left to right');
 await waitTheme();
 await page.screenshot({path:'output/playwright/arcanum-dark.png',fullPage:true});
 await page.locator('.theme-toggle').click();await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
 assert(await page.locator('html').getAttribute('data-theme-transition')==='rtl','Light sweep moves right to left');await waitTheme();
 for(let i=0;i<6;i++)await page.locator('.theme-toggle').click({force:true});
 await waitTheme();
 assert(await page.locator('html').getAttribute('data-theme')==='light','Rapid reversals settle to final request');
 assert(await page.locator('.theme-liquid-band.is-sweeping').count()===0,'No leftover transition layer');
 for(const route of ['research-plan.html','describe-idea.html','workspace.html']) {
  await page.locator(`.navigation a[href="${route}"]`).click();await page.waitForURL('**/'+route);
  await page.waitForFunction(()=>!document.querySelector('.glass-selection')?.getAnimations().some(a=>a.playState==='running'));
  const gap=await page.evaluate(()=>{const a=document.querySelector('.navigation a[aria-current]').getBoundingClientRect(),b=document.querySelector('.glass-selection').getBoundingClientRect();return Math.abs(a.x-b.x)+Math.abs(a.y-b.y)+Math.abs(a.width-b.width)+Math.abs(a.height-b.height);});
  assert(gap<3,'Glass lens settles to selected link');
 }
 assert(await page.evaluate(()=>window.arcanumShell===document.querySelector('.topbar')),'Shell persists');
 const after=await page.locator('.liquid-ribbon').evaluate(el=>getComputedStyle(el).transform);
 assert(before!==after,'Ambient glass is drifting');
 for(const width of [1440,1024,390,320]){
  await page.setViewportSize({width,height:1000});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow at '+width);
  const fits=await page.evaluate(()=>{const word=document.querySelector('.arcanum-wordmark').getBoundingClientRect(),bar=document.querySelector('.sidebar').getBoundingClientRect();return word.right<bar.right-6;});
  assert(fits,'Full wordmark fits at '+width);
  if(width===390)await page.screenshot({path:'output/playwright/arcanum-mobile.png',fullPage:true});
 }
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.locator('.theme-toggle').click();await waitTheme();
 assert(await page.locator('.liquid-ribbon').evaluate(el=>getComputedStyle(el).animationName)==='none','Reduced motion stops ambient drift');
 assert(await page.locator('.theme-liquid-band').evaluate(el=>getComputedStyle(el).display)==='none','Reduced motion omits sweep');
 await page.reload();
 assert(await page.locator('.arcanum-wordmark').isVisible(),'Reduced motion keeps complete logo visible');
 assert(await page.locator('.arcanum-wordmark').evaluate(el=>el.getAnimations().length)===0,'Reduced motion has no wordmark entrance');
 assert(await page.evaluate(()=>sessionStorage.getItem('point.project.v1'))===project,'Cosmetics never change project');
 await page.emulateMedia({contrast:'more'});
 assert(await page.locator('.liquid-scene').evaluate(el=>getComputedStyle(el).display)==='none','High contrast suppresses decoration');
 assert(errors.length===0,'No JS errors: '+errors.join('; '));
 await page.emulateMedia({contrast:'no-preference',reducedMotion:'no-preference'});await page.setViewportSize({width:1440,height:1000});
 await page.evaluate(()=>sessionStorage.setItem('arcanum.motion.result','PASS: brand, intro, bidirectional theme sweep, interruption, drifting glass, nav lens, 4 widths, reduced motion, high contrast, unchanged data'));
 return 'PASS: ARCANUM cosmetics';
}
