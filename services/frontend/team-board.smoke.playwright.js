async page => {
 const base=new URL('/',page.url()).href;
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 await page.emulateMedia({reducedMotion:'no-preference'});await page.setViewportSize({width:1440,height:1000});await page.goto(base+'meeting.html');await page.locator('#team-board').waitFor();
 const long=('ОченьДлинноеСловоБезПробелов Обсуждаем гипотезу самостоятельно.\n').repeat(8).slice(0,400).trim();
 await page.locator('button[data-tool=note]').click();await page.locator('#board-note-text').fill(long);await page.locator('#board-note-form button[type=submit]').click();await page.locator('#board-note-dialog').waitFor({state:'hidden'});
 const rows=await page.locator('#board-elements .board-note').evaluateAll(nodes=>nodes.map(node=>{const rect=node.querySelector('rect').getBBox(),text=node.querySelector('text').getBBox();return {text:node.querySelector('text').textContent,inside:text.x>=rect.x&&text.x+text.width<=rect.x+rect.width+1&&text.y+text.height<=rect.y+rect.height+1};}));
 assert(rows.every(r=>r.inside),'All text inside note boundaries');assert(rows.some(r=>r.text.replace(/\s/g,'')===long.replace(/\s/g,'')),'All 400 characters visible, no silent truncation');
 await page.route('**/api/team-assistant',route=>route.fulfill({json:{mode:'test',provider:'explicit-ui-fixture',message:'Тест подтверждения',questions:[],feedback:[],limits:['Только тест.'],diagram:{nodes:[{id:'one',label:'Собственная идея команды'},{id:'two',label:'Самостоятельная проверка'}],edges:[{from:'one',to:'two'}]}}}));
 await page.locator('#board-ai').click();await page.locator('#coach-form button').click();await page.locator('#accept-diagram').waitFor();await page.locator('#accept-diagram').click();await page.locator('#accept-diagram').filter({hasText:'Схема добавлена'}).waitFor();assert(await page.locator('#accept-diagram').isDisabled(),'Published diagram cannot be added twice');await page.unroute('**/api/team-assistant');
 await page.reload();await page.locator('#team-board').waitFor();
 for(const theme of ['light','dark']){
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:1000});const current=await page.locator('html').getAttribute('data-theme');if(current!==theme)await page.locator('.theme-toggle').click();
   await page.locator('#board-fit').click();const before=await page.locator('#team-board').getAttribute('viewBox');await page.locator('#board-zoom-in').click();await page.locator('#board-zoom-in').click();const after=await page.locator('#team-board').getAttribute('viewBox');assert(Number(after.split(' ')[2])<Number(before.split(' ')[2]),'Touch accessible zoom in');await page.locator('#board-zoom-out').click();await page.locator('button[data-tool=pan]').click();const rect=await page.locator('#team-board').boundingBox();await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down();await page.mouse.move(rect.x+rect.width/2+30,rect.y+rect.height/2+20,{steps:5});await page.mouse.up();assert(await page.locator('#team-board').getAttribute('viewBox')!==after,'Panning works after zoom');await page.locator('#board-fit').click();
   await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.then(()=>true,()=>false))));
   assert(await page.locator('#board-elements .board-note').evaluateAll(nodes=>nodes.every(node=>{const r=node.querySelector('rect').getBBox(),t=node.querySelector('text').getBBox();return t.x+t.width<=r.width+1&&t.y+t.height<=r.height+1;})),'No clipped labels at '+width+' '+theme);
   await page.screenshot({path:`output/team-workspace/fix-meeting-${width}-${theme}.png`,fullPage:true});
   if(width===390){for(let i=0;i<5;i++)await page.locator('#board-zoom-in').click();await page.screenshot({path:`output/team-workspace/fix-meeting-390-${theme}-zoom.png`,fullPage:true});}
  }
 }
 return {ok:true,checks:['FW-01 zoom buttons/pan/fit','FW-02 measured wrapping and all 400 characters visible','confirmed diagram disabled after publication','reload','1440/390 light/dark']};
}
