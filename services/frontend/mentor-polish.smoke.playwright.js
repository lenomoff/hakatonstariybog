async page => {
 const base='http://127.0.0.1:4232',out='D:/pdlc-liquid-glass/output/teammate-review',check=(v,m)=>{if(!v)throw Error(m);};
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto(base+'/research-plan.html');await page.setViewportSize({width:924,height:678});
 await page.evaluate(()=>{localStorage.setItem('point.theme','dark');dispatchEvent(new StorageEvent('storage',{key:'point.theme',newValue:'dark'}));});
 await page.locator('#mentor-scope-choice').waitFor({state:'attached'});await page.locator('.mentor summary').click();
 check(await page.locator('.mentor-body').evaluate(e=>getComputedStyle(e).display)==='block','Tablet island has one column');
 check((await page.locator('#mentor-scope-choice').boundingBox()).width>380,'Select uses panel width');
 await page.locator('#mentor-scope-choice').click();await page.getByRole('option',{name:'Личный · моя роль и задачи',exact:true}).click();
 check(await page.locator('#mentor-scope').inputValue()==='personal','Glass menu updates existing select');await page.waitForFunction(()=>document.querySelector('#mentor-stage-choice').closest('.mentor-choice').hidden);
 await page.locator('#mentor-scope-choice').focus();await page.keyboard.press('Enter');await page.keyboard.press('Home');await page.keyboard.press('Enter');
 check(await page.locator('#mentor-scope').inputValue()==='project','Keyboard changes scope');await page.waitForFunction(()=>!document.querySelector('#mentor-stage-choice').closest('.mentor-choice').hidden);
 await page.locator('#mentor-stage-choice').click();await page.getByRole('option',{name:'Ретроспектива',exact:true}).click();check(await page.locator('#mentor-stage').inputValue()==='retro','Stage selection connected');
 await page.locator('#mentor-stage-choice').click();await page.keyboard.press('Escape');check(await page.locator('.mentor details').getAttribute('open')!==null,'Escape closes menu before island');
 if(await page.locator('#mentor-stage-choice').getAttribute('aria-expanded')!=='true')await page.locator('#mentor-stage-choice').click();await page.waitForFunction(()=>!document.querySelector('#mentor-stage-options').hidden);await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:out+'/polish-924-menu-dark.png'});
 if(await page.locator('.mentor details').getAttribute('open')!==null)await page.locator('.mentor summary').click();
 const bar=await page.locator('.topbar').boundingBox(),pill=await page.locator('.mentor').boundingBox();check(bar.height<=72,'Compact header');check(pill.y+pill.height<bar.y,'Island separate from header');
 check(await page.locator('.project-stages [aria-current]').evaluate(e=>getComputedStyle(e).backdropFilter.includes('blur')),'Stage has glass backdrop');
 await page.screenshot({fullPage:true,path:out+'/polish-924-header-dark.png'});
 await page.evaluate(()=>{localStorage.setItem('point.theme','light');dispatchEvent(new StorageEvent('storage',{key:'point.theme',newValue:'light'}));});await page.locator('.mentor summary').click();await page.locator('#mentor-scope-choice').click();await page.screenshot({path:out+'/polish-924-menu-light.png'});if(await page.locator('.mentor details').getAttribute('open')!==null)await page.locator('.mentor summary').click();
 await page.setViewportSize({width:390,height:844});
 const brand=await page.locator('.sidebar').boundingBox(),mobilePill=await page.locator('.mentor').boundingBox();check(mobilePill.y+mobilePill.height<brand.y,'Phone brand no longer covered');
 check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Phone has no horizontal overflow');await page.screenshot({fullPage:true,path:out+'/polish-mobile-light.png'});
 await page.locator('.mentor summary').click();await page.locator('#mentor-stage-choice').click();await page.screenshot({path:out+'/polish-mobile-menu-light.png'});if(await page.locator('.mentor details').getAttribute('open')!==null)await page.locator('.mentor summary').click();
 await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>{localStorage.setItem('point.theme','dark');dispatchEvent(new StorageEvent('storage',{key:'point.theme',newValue:'dark'}));});await page.screenshot({fullPage:true,path:out+'/polish-desktop-dark.png'});
 check(!errors.length,'JS errors: '+errors.join(';'));return {ok:true,viewports:[924,390,1440],checks:['full-width tablet menus','mouse and keyboard selection','private stage visibility','Escape priority','compact separate header','liquid glass stage','phone brand space'],errors};
}
