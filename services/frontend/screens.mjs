import {mountMentorChoices} from './mentor-choices.mjs';
import {mountCanvas,stageContext} from './product-canvas.mjs';
import {mountWorkflow,CATEGORIES} from './pdlc-workflow.mjs';
import {isLongReply} from './mentor-island.mjs';
import {TEAM_ROUTES, mountTeamWorkspace} from './team-workspace.mjs';
import { sample } from './sample-project.mjs';
import {brandMarkup, mountArcanumMotion} from './arcanum-motion.mjs';
import { askMentor } from './mentor-api.mjs';
import {connection, storageRequest, authHeaders, restoreAccount, signIn, signOut, listProjects, preferredProject, openProject, persistProject, chatHistory, saveChat} from './project-api.mjs';

const $ = (s) => document.querySelector(s);
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons = {
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 idea:'M9 18h6 M10 21h4 M8 14a7 7 0 1 1 8 0l-1 2H9z',
 research:'M9 3h6 M10 3v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3 M8 14h8',
 arrow:'M5 12h14 M13 6l6 6-6 6',
 plus:'M12 5v14 M5 12h14',
 check:'m5 12 4 4L19 6',
 close:'m6 6 12 12 M6 18 18 6',
 book:'M12 5v16 M12 5Q6 1 2 4v15q5-3 10 2 5-5 10-2V4q-4-3-10 1',
 chevron:'m9 6 6 6-6 6',
};
const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
const routes = [['workspace.html','Обзор','grid'],['describe-idea.html','Путь проекта','research'],['personal.html','Личный кабинет','book'],['meeting.html','Стол переговоров','grid'],['settings.html','Настройки','grid']];
// INTEGRATION: workspace-navigation — one project journey, bookmarkable stage links.
const projectStages=[['describe-idea.html','Идея и ИКР'],['research-plan.html','План исследования'],['product-path.html?stage=goals','SMARTER-цели'],['canvas.html','Canvas'],...Object.entries(CATEGORIES).filter(([k])=>k!=='goals').map(([k,v])=>['product-path.html?stage='+k,v[0]])];
const pathPages=['describe-idea.html','research-plan.html','canvas.html','product-path.html'];
let page = location.pathname.split('/').pop() || 'index.html';
let pageSearch=location.search;
const activeCategory=()=>{const value=new URLSearchParams(pageSearch).get('stage');return Object.hasOwn(CATEGORIES,value)?value:'goals';};
const activeStage=()=>page==='product-path.html'?'product-path.html?stage='+activeCategory():page;
const pageTitle = () => pathPages.includes(page)?projectStages.find(([url])=>url===activeStage())?.[1]||'Путь проекта':page==='mentor-chat.html'?'Диалог с наставником':page==='create-project.html'?'Новый проект':routes.find(r=>r[0]===page)?.[1]||'Обзор';
const title=pageTitle();
const key = 'point.project.v1';
let project = structuredClone(sample);
let storageError = '';
let dirty = false;
try {
 const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
 if(saved) {
  if(typeof saved.name!=='string'||typeof saved.idea!=='string'||!Array.isArray(saved.answers)||saved.answers.length!==3||!saved.answers.every(x=>typeof x==='string')||!Array.isArray(saved.hypotheses)||!saved.hypotheses.every(h=>h&&['text','confirm','reject'].every(k=>typeof h[k]==='string'))||!Array.isArray(saved.questions)||!saved.questions.every(x=>typeof x==='string')||typeof saved.audience!=='string') throw Error('format');
  project=saved;
 } else if(sessionStorage.getItem('projectIdea')) {
  // Keep the draft created by the original designer screens in this tab.
  project={name:sessionStorage.getItem('projectName')||'Без названия',idea:sessionStorage.getItem('projectIdea'),demo:false,answers:['','',''],hypotheses:[],questions:[],audience:''};
 }
} catch { storageError='Не удалось прочитать данные этой вкладки. Показан учебный пример. Перед новой записью сохраните нужные данные отдельно.'; }
let saving=false;
async function save(next, options={}) {
 if(saving)return false;
 saving=true;
 const controls=[...document.querySelectorAll('main input, main textarea, main button')];
 const disabled=controls.map(el=>el.disabled);controls.forEach(el=>el.disabled=true);
 status('Сохраняем в базе…');
 try {
  await persistProject(next,options);
  project=next;dirty=false;
  let note='Сохранено в базе';
  try {sessionStorage.setItem(key,JSON.stringify(next));} catch {note+='; кэш браузера недоступен';}
  status(note);
  try {await refreshProjectList();} catch {status(note+'; список проектов временно недоступен');}
  return true;
 } catch(error) {status(error.message,true);return false;}
 finally {saving=false;controls.forEach((el,i)=>el.disabled=disabled[i]);}
}
let statusTimer;
function status(text,error=false) { const el=$('#save-status'); if(!el)return;clearTimeout(statusTimer);el.textContent=text;el.classList.toggle('error',error);if(text&&!error&&!/несохран|сохраняем|отправл|дождитесь/i.test(text))statusTimer=setTimeout(()=>{if(el.textContent===text)el.textContent='';},4000); }
function fitFields() { document.querySelectorAll('textarea:not([hidden])').forEach(el=>{el.style.height='auto';el.style.height=el.scrollHeight+'px';}); }
const count = () => project.answers.filter(x=>x.trim()).length;

// INTEGRATION: project-design-screens
// Persistent shell; explicit saves use the authenticated project-storage adapter.
document.body.innerHTML=`
 <a class="skip-link" href="#content">Перейти к содержимому</a>
 <div class="app-shell">
  <aside class="sidebar" aria-label="Навигация проекта">
   <a class="brand" href="index.html" aria-label="ARCANUM — обзор проекта">${brandMarkup}</a>
   <div class="project-switch"><span class="project-monogram">${esc(project.name.slice(0,1))}</span><div><strong>${esc(project.name)}</strong><small>${project.demo?'Учебный пример':connection.projectId?'Сохранён в базе':'Черновик'}</small></div></div>
   <button type="button" class="mobile-project-toggle button secondary compact" aria-expanded="false" aria-controls="project-account project-actions">Проект ${icon('chevron')}</button>
   <div class="account-controls" id="project-account"><button type="button" class="button secondary compact" id="account-button">Войти / регистрация</button><button type="button" class="text-link" id="logout-button" hidden>Выйти</button><label for="project-picker" class="sr-only">Сохранённые проекты</label><select id="project-picker" aria-label="Сохранённые проекты" hidden></select></div>
   <nav class="navigation" aria-label="Разделы проекта">${routes.map(([url,label,i],n)=>`<a href="${url}" aria-label="${label}" ${page===url||page==='index.html'&&url==='workspace.html'?'aria-current="page"':''}>${icon(i)}<span class="nav-label-full">${label}</span><span class="nav-label-mobile" aria-hidden="true">${['Обзор','Путь','Задачи','Доска','Настройки'][n]}</span></a>`).join('')}</nav>

   <div class="sidebar-bottom" id="project-actions"><a href="create-project.html">${icon('plus')}Новый проект</a><p>AI-native PDLC тренер</p></div>
  </aside>
  <div class="workspace">
   <header class="topbar"><nav aria-label="Хлебные крошки"><a href="workspace.html">${esc(project.name)}</a>${icon('chevron')}<span>${title}</span></nav><span class="local-label">Сохранение в базе · по кнопке</span></header>
   <div class="work-area">
    <main id="content" tabindex="-1"></main>
    <aside class="mentor" aria-label="Наставник проекта"><details><summary><span class="mentor-symbol">${icon('book')}</span><span><strong>Тренер проекта</strong><small>Открыть диалог</small></span>${icon('chevron')}</summary><div class="mentor-body"><div class="island-toolbar"><a class="text-link" href="mentor-chat.html">Полный чат</a><button type="button" class="text-link" id="mentor-close">Свернуть</button></div><span class="connection-label">Наставник · проверяем подключение</span><h2>Сначала понять,<br>потом создавать.</h2><p>Тренер задаёт вопросы и даёт обратную связь. Решения остаются за вашей командой.</p><div class="mentor-prompt"><span>Подумайте вместе</span><p>${page==='research-plan.html'?'Какой ответ респондента заставит вас отказаться от гипотезы?':'Вспомните последний случай, когда человек столкнулся с этой проблемой. Как он справился без вашего продукта?'}</p></div><p class="mentor-note">Это подсказка к методу, а не ответ модели.</p><div class="mentor-principle">${icon('check')}<p>Пишете вы.<br>Тренер помогает разобраться.</p></div><div class="mentor-dialog" id="mentor-dialog"><label for="mentor-scope">Диалог</label><select id="mentor-scope"><option value="project">Общая цель · виден команде</option><option value="personal">Личный · моя роль и задачи</option></select><label for="island-task" hidden id="island-task-label">Задача</label><select id="island-task" hidden><option value="">Моя роль и задачи</option></select><label for="mentor-stage">Контекст вопроса</label><select id="mentor-stage"><option value="idea">Идея и продукт</option><option value="research">Исследование</option><option value="planning">Планирование</option><option value="development">Работа над задачей</option><option value="retro">Ретроспектива</option></select><label class="sr-only" for="mentor-input">Ваш вопрос наставнику</label><textarea id="mentor-input" rows="2" maxlength="6000" placeholder="Спросите наставника… Ответ не меняет ваши материалы."></textarea><div class="mentor-dialog-actions"><button type="button" class="button secondary compact" id="mentor-send">Спросить наставника</button></div><div id="mentor-status" class="save-status" role="status" aria-live="polite"></div><div id="mentor-reply" class="mentor-reply" hidden></div><div id="mentor-history" class="mentor-history" aria-label="Сохранённый диалог"></div><p class="mentor-note">Общий диалог проекта. Для личного вопроса по задаче используйте «Обсудить с ИИ» в задачах.</p></div></div></details></aside>
   </div>
   <div id="save-status" class="save-status" role="status" aria-live="polite"></div>
  </div>
 </div>`;

// INTEGRATION: mentor-island — persistent chat DOM survives page navigation.
const island=$('.mentor');document.body.append(island);
const refreshMentorChoices=mountMentorChoices(island);
const islandStyle=document.createElement('link');islandStyle.rel='stylesheet';islandStyle.href='mentor-island.css?v=20261209';document.head.append(islandStyle);
$('#mentor-close').onclick=()=>{if(page==='mentor-chat.html')navigate('workspace.html');else island.querySelector('details').open=false;};
island.addEventListener('keydown',e=>{if(e.key==='Escape'&&page!=='mentor-chat.html'){island.querySelector('details').open=false;island.querySelector('summary').focus();}});

// INTEGRATION: mobile-navigation — reuse the same routes outside the blurred sidebar,
// whose backdrop-filter would otherwise contain a fixed bottom navigation.
const mobileNavigation=matchMedia('(max-width:900px)');
const navigation=$('.navigation'),sidebar=$('.sidebar'),projectToggle=$('.mobile-project-toggle');
const navigationHome=document.createComment('desktop navigation');navigation.before(navigationHome);
function closeProjectMenu(){sidebar.removeAttribute('data-mobile-menu');projectToggle.setAttribute('aria-expanded','false');}
function placeNavigation(){
 if(mobileNavigation.matches)document.body.append(navigation);else navigationHome.after(navigation);
 navigation.classList.toggle('mobile-bottom-navigation',mobileNavigation.matches);closeProjectMenu();
 requestAnimationFrame(()=>document.dispatchEvent(new Event('point:routechange')));
}
projectToggle.onclick=()=>{const open=projectToggle.getAttribute('aria-expanded')!=='true';projectToggle.setAttribute('aria-expanded',String(open));sidebar.toggleAttribute('data-mobile-menu',open);};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sidebar.hasAttribute('data-mobile-menu')){closeProjectMenu();projectToggle.focus();}});
mobileNavigation.addEventListener('change',placeNavigation);placeNavigation();

// Wire mentor dialog inside .mentor-body. Sends project DATA; never mutates project; on error keeps user text + project.
function projectForMentor() { return project.demo ? {demo:true, note:'На экране учебный пример, а не исследование команды.'} : structuredClone(project); }
function setMentorStatus(text,error=false){ const el=$('#mentor-status'); if(!el)return; el.textContent=text; el.classList.toggle('error',error); }
function addList(parent,title,items){
 if(!Array.isArray(items)||!items.length)return;
 const wrap=document.createElement('div');const h=document.createElement('strong');h.textContent=title;wrap.appendChild(h);
 const ul=document.createElement('ul');for(const item of items){const li=document.createElement('li');li.textContent=String(item);ul.appendChild(li);}wrap.appendChild(ul);parent.appendChild(wrap);
}
function renderMentorReply(data){
 const el=$('#mentor-reply');if(!el)return;el.hidden=false;el.textContent='';
 data={...data,...(data.fullReply||{})};
 const mode=document.createElement('span');mode.className='mentor-mode';mode.textContent=`Режим: ${data.mode||'?'} · ${data.provider||'?'}`;el.appendChild(mode);
 const msg=document.createElement('p');msg.textContent=data.message||'';el.appendChild(msg);
 addList(el,'Вопросы',data.questions);addList(el,'Замечания',data.feedback);addList(el,'Ограничения',data.limits);
 if(data.suggestedNextStep){const n=document.createElement('p');n.className='mentor-note';n.textContent='Предлагаемый следующий шаг (для вас, не выполняется): '+data.suggestedNextStep;el.appendChild(n);}
}
function wireMentorDialog(){
 const send=$('#mentor-send');const input=$('#mentor-input');if(!send||!input)return;
 send.addEventListener('click',async()=>{
  const value=input.value.trim();
  if(!value){setMentorStatus('Напишите вопрос наставнику.',true);input.focus();return;}
  if(!connection.user){setMentorStatus('Войдите в аккаунт для диалога с наставником.',true);$('#account-dialog').showModal();return;}
  const requestScope=$('#mentor-scope').value;
  const requestProjectId=connection.projectId;
  if(requestScope==='personal'&&!requestProjectId){setMentorStatus('Выберите сохранённый проект.',true);return;}
  const requestUserId=connection.user.id;
  const stage=$('#mentor-stage').value;
  const payload={stage,message:value,question:$('.mentor-prompt p')?.textContent||'',projectContext:projectForMentor()};
  const prev=send.textContent;send.disabled=true;send.textContent='Думает…';setMentorStatus('Отправляется…');
  try{
   if(requestScope==='project'&&requestProjectId&&!project.demo){
    const context=await storageRequest(`/projects/${requestProjectId}/canvas`);
    if(requestUserId!==connection.user?.id||requestProjectId!==connection.projectId)return;
    payload.projectContext=stageContext(project,canvasView?.read?.()||context,null);
    const workflow=await storageRequest(`/projects/${requestProjectId}/workflow`);
    // Only the active stage, bounded to three records. No personal chat/task data.
    const keys=stage==='research'?['interviews']:stage==='retro'?['daily','demo','retro']:stage==='planning'?['goals','stories','sprints']:['goals'];
    payload.projectContext.workflow=Object.fromEntries(keys.map(k=>[k,(workflow[k]||[]).slice(-3).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,String(v).slice(0,350)])))]));
   }
   let data;
   if(requestScope==='personal'){
    if($('#island-task').value)await storageRequest(`/projects/${requestProjectId}/tasks/${Number($('#island-task').value)}/activity`,{method:'POST',body:{event:'started'}});
    const response=await fetch('/api/team-assistant',{method:'POST',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({projectId:requestProjectId,intent:'personal',message:value,...($('#island-task').value?{taskId:Number($('#island-task').value)}:{})}),signal:AbortSignal.timeout(75000)});
    data=await response.json();if(!response.ok)throw Error(data.error?.message||'Личный наставник недоступен. Повторите запрос.');
   }else data=await askMentor(payload);
   if(requestUserId!==connection.user?.id || requestProjectId!==connection.projectId||requestScope!==$('#mentor-scope').value)return;
   renderMentorReply(data);setMentorStatus('');

   if(requestScope==='personal')await refreshChat();
   $('.connection-label').textContent=data.mode==='mock'?'Учебный мок · не ответ DeepSeek':'DeepSeek · получен живой ответ';
   if(requestProjectId&&requestScope==='project'){
    try {await saveChat(requestProjectId,'user',value);await saveChat(requestProjectId,'mentor:'+data.mode,JSON.stringify(data));if(requestProjectId===connection.projectId)await refreshChat();}
    catch {setMentorStatus('Ответ получен, но история не сохранилась. Текст остаётся на экране.',true);}
   }
   if(isLongReply(data)&&page!=='mentor-chat.html'){if(!dirty)navigate('mentor-chat.html');else{island.querySelector('details').open=true;setMentorStatus('Длинный ответ получен. Сохраните изменения страницы и откройте полный чат.');}}
  }
  catch(e){if(requestUserId===connection.user?.id && requestProjectId===connection.projectId)setMentorStatus(e?.message||'Ошибка наставника.',true);} // keep user's text + project untouched
  finally{send.disabled=false;send.textContent=prev;} // do NOT clear input
 });
}

const mentorDrafts=new Map();let mentorDraftKey='';
async function changeMentorScope(taskId){
 const personal=$('#mentor-scope').value==='personal',id=connection.projectId,user=connection.user?.id;
 if(mentorDraftKey)mentorDrafts.set(mentorDraftKey,$('#mentor-input').value);mentorDraftKey=`${user}:${id}:${personal}`;
 $('#mentor-reply').hidden=true;$('#mentor-history').textContent='';$('#mentor-input').value=mentorDrafts.get(mentorDraftKey)||'';
 try{sessionStorage.setItem(`arcanum.mentor.scope.${user}.${id}`,$('#mentor-scope').value);}catch{}
 $('#island-task').hidden=!personal;$('#island-task-label').hidden=!personal;$('#mentor-stage').hidden=personal;document.querySelector('label[for="mentor-stage"]').hidden=personal;
 const note=$('.mentor-dialog>.mentor-note');if(note)note.textContent=personal?'Личный диалог виден только вам. Роль и задачи проверяются сервером.':'Общий диалог проекта виден участникам команды.';
 try{if(personal&&id){const state=await storageRequest(`/projects/${id}/collaboration/state`);if(connection.projectId!==id||connection.user?.id!==user)return;$('#island-task').innerHTML='<option value="">Моя роль и задачи</option>'+state.tasks.filter(t=>t.assignee_id===state.me).map(t=>`<option value="${t.id}">${esc(t.title)}</option>`).join('');if(taskId)$('#island-task').value=String(taskId);}refreshMentorChoices();await refreshChat();setMentorStatus('');}catch(e){refreshMentorChoices();setMentorStatus(e.message,true);}
}
$('#mentor-scope').onchange=()=>changeMentorScope();
document.addEventListener('arcanum:discuss-task',async e=>{$('#mentor-scope').value='personal';await changeMentorScope(e.detail.taskId);island.querySelector('details').open=true;$('#mentor-input').focus();});
wireMentorDialog();
mountArcanumMotion();

function heading(name,desc,action='') { return `<header class="page-heading"><div><h1>${name}</h1><p>${desc}</p></div>${action}</header>`; }
function overview() {
 $('#content').innerHTML=heading(esc(project.name),'От идеи к проверенной проблеме. Шаг за шагом.',`<span class="tag">${project.demo?'Учебный пример':'Ваш проект'}</span>`)+`
 <section class="idea-sheet" aria-labelledby="idea-heading"><div class="section-title"><h2 id="idea-heading">Идея, которую проверяем</h2><a class="text-link" href="describe-idea.html">Уточнить ${icon('arrow')}</a></div><p class="idea-statement">${esc(project.idea)}</p><div class="sheet-foot"><span class="small-dot"></span>Гипотеза. Ещё не подтверждена исследованием.</div></section>
 <section class="journey" aria-labelledby="journey-heading"><div class="section-title"><h2 id="journey-heading">Путь проекта</h2><span class="quiet" id="journey-caption">По сохранённым материалам проекта</span></div><ol id="project-journey" aria-live="polite"><li data-journey-stage="idea" class="current"><span class="stage-number">1</span><strong>Идея</strong><small>Загружаем данные…</small></li><li data-journey-stage="research"><span class="stage-number">2</span><strong>Исследование</strong><small>Загружаем данные…</small></li><li data-journey-stage="planning"><span class="stage-number">3</span><strong>Планирование</strong><small>Загружаем данные…</small></li><li data-journey-stage="development"><span class="stage-number">4</span><strong>Разработка</strong><small>Загружаем данные…</small></li></ol></section>
 <section class="next-work"><h2>Продолжить работу</h2><a class="task-row" href="describe-idea.html"><span class="task-icon">${icon('idea')}</span><div><h3>Разобраться с идеей</h3><p>Для кого продукт, какую проблему решает и что меняет.</p></div><span class="row-action">Продолжить ${icon('arrow')}</span></a><a class="task-row" href="research-plan.html"><span class="task-icon">${icon('research')}</span><div><h3>Спланировать исследование</h3><p>Гипотезы, собеседники и вопросы для интервью.</p></div><span class="row-action">Открыть ${icon('arrow')}</span></a></section>
 <div class="research-note">${icon('book')}<p>${project.demo?'На экране — пример проекта из макета. Гипотезы и вопросы демонстрационные, интервью не проводились.':'Хорошая гипотеза допускает опровержение. Запишите заранее, какой результат изменит ваше решение.'}</p></div>`;
}


// INTEGRATION: workspace-navigation — derive visible stage progress from saved project data.
async function refreshJourney() {
 const list=$('#project-journey');if(!list)return;
 const caption=$('#journey-caption'),rows=[...list.querySelectorAll('[data-journey-stage]')];
 if(project.demo){caption.textContent='Учебный пример · не учитываем в прогрессе';rows.forEach((row,i)=>{row.className=i===0?'current':'';row.querySelector('small').textContent=i===0?'Создайте проект, чтобы видеть прогресс':'Появится после сохранения материалов';});return;}
 const id=connection.projectId,user=connection.user?.id;
 if(!id||!user){caption.textContent='Войдите и выберите сохранённый проект';rows.forEach((row,i)=>{row.className=i===0?'current':'';row.querySelector('small').textContent=i===0?'Войдите, чтобы начать':'Сохранённые данные ещё не загружены';});return;}
 const valid=()=>list.isConnected&&page==='workspace.html'&&connection.projectId===id&&connection.user?.id===user;
 caption.textContent='Считаем сохранённые материалы команды…';
 try{
  const [workflow,canvas,state]=await Promise.all([storageRequest(`/projects/${id}/workflow`),storageRequest(`/projects/${id}/canvas`),storageRequest(`/projects/${id}/collaboration/state`)]);
  if(!valid())return;
  const records=key=>Array.isArray(workflow[key])?workflow[key]:[];
  const interviews=records('interviews').filter(x=>String(x.evidence||'').trim()&&String(x.outcome||'').trim()).length;
  const ideaCount=(project.answers||[]).filter(x=>String(x||'').trim()).length;
  const hypotheses=(project.hypotheses||[]).filter(x=>String(x?.text||'').trim()).length;
  const questions=(project.questions||[]).filter(x=>String(x||'').trim()).length;
  const canvasCount=['problem','target_audience','idea','solution'].filter(k=>String(canvas[k]||'').trim()).length;
  const goals=records('goals').length,stories=records('stories').length,sprints=records('sprints').length;
  const tasks=(state.tasks||[]).filter(t=>t.scope!=='personal'),done=tasks.filter(t=>t.status==='done').length;
  const active=tasks.filter(t=>t.status==='in_progress'||t.status==='review').length;
  const stages=[
   {complete:ideaCount===3,partial:ideaCount>0,summary:`Ответы: ${ideaCount} из 3`},
   {complete:interviews>0,partial:hypotheses+questions+interviews>0,summary:`Гипотезы: ${hypotheses} · вопросы: ${questions} · выводы интервью: ${interviews}`},
   {complete:canvasCount===4&&goals>0&&stories>0&&sprints>0,partial:canvasCount+goals+stories+sprints>0,summary:`Canvas: ${canvasCount}/4 · цели: ${goals} · истории: ${stories} · спринты: ${sprints}`},
   {complete:tasks.length>0&&done===tasks.length,partial:tasks.length>0,summary:tasks.length?`Задачи: ${done} из ${tasks.length} завершено${active?` · ${active} в работе`:''}`:'Командные задачи пока не созданы'},
  ];
  const current=stages.findIndex(x=>!x.complete);caption.textContent='Статусы обновляются по сохранённым материалам и задачам';
  rows.forEach((row,i)=>{row.classList.toggle('completed',stages[i].complete);row.classList.toggle('started',!stages[i].complete&&stages[i].partial);row.classList.toggle('current',i===current);if(i===current)row.setAttribute('aria-current','step');else row.removeAttribute('aria-current');row.querySelector('.stage-number').textContent=stages[i].complete?'✓':String(i+1);row.querySelector('small').textContent=stages[i].summary;});
 }catch{if(!valid())return;caption.textContent='Не удалось обновить прогресс';rows.forEach((row,i)=>{row.className=i===0?'current':'';row.querySelector('small').textContent='Повторите загрузку страницы, чтобы получить актуальные данные';});}
}

function create() {
 $('#content').innerHTML=heading('С чего начнём?','Дайте проекту имя и запишите идею своими словами.')+`
 <form id="create-form" class="editor-form"><label for="project-name">Название проекта</label><input id="project-name" name="name" required maxlength="100" placeholder="Например, Близко" autocomplete="off"><span class="field-help">Рабочее название. Его не обязательно придумывать идеально.</span><label for="project-idea">Что вы хотите создать?</label><textarea id="project-idea" name="idea" required maxlength="6000" rows="6" placeholder="Кому и в какой ситуации поможет ваша идея?"></textarea><span class="field-help">Пары предложений достаточно, чтобы начать.</span><div class="form-footer"><button class="button primary" type="submit">Создать проект ${icon('arrow')}</button><a class="text-link" href="workspace.html">Отмена</a></div><p class="storage-note">После входа проект сохраняется в базе. Ранее созданные проекты остаются доступны в списке.</p></form>`;
 $('#create-form').addEventListener('submit',async e=>{
  e.preventDefault(); const f=new FormData(e.target); const name=f.get('name').trim(),idea=f.get('idea').trim();
  if(!name||!idea){status('Введите название и идею проекта.',true);return;}
  if(await save({name,idea,demo:false,answers:['','',''],hypotheses:[],questions:[],audience:''},{createNew:true}))navigate('describe-idea.html');
 });
}

const prompts=[['Ваша идея','Что вы хотите создать?','Опишите продукт в одном-двух предложениях.'],['Проблема и люди','Для кого это и что сейчас не получается?','Вспомните конкретную ситуацию. Предположения пока можно не доказывать.'],['Идеальный результат','Что изменится для человека, если проблема исчезнет?','Опишите результат для пользователя, а не набор функций.']];
let step=0;
let questionResize;
let teamCleanup;
function idea() {
 $('#content').innerHTML=heading('Разобраться с идеей','Три вопроса, чтобы отделить решение от проблемы.')+`
 <div class="idea-context"><span>Текущая формулировка</span><p>${esc(project.idea)}</p></div>
 <nav class="question-tabs" aria-label="Вопросы ИКР">${prompts.map((p,i)=>`<button data-step="${i}" type="button" ${i===step?'aria-current="step"':''}><span>${i+1}</span>${p[0]}</button>`).join('')}</nav>
 <form id="answer-form" class="answer-editor"><div class="section-title"><span class="quiet">Вопрос ${step+1} из 3</span><span class="quiet">Самостоятельная проработка</span></div><h2>${prompts[step][1]}</h2><p class="question-help">${prompts[step][2]}</p><label class="sr-only" for="answer">Ваш ответ</label><textarea id="answer" rows="6" required maxlength="6000" placeholder="Запишите мысли команды…">${esc(project.answers[step]|| (step===0?project.idea:''))}</textarea><div id="confirmation" hidden><h3>Проверьте формулировку</h3><p id="answer-summary"></p><p class="field-help">Это ваш текст. Тренер его не переписывал.</p></div><div class="form-footer"><button class="button primary" id="answer-submit">Проверить формулировку ${icon('arrow')}</button><button class="button secondary" type="button" id="answer-edit" hidden>Исправить</button><a href="research-plan.html" class="text-link">К исследованию</a></div></form>
 <p class="storage-note">Ответы сохраняются после подтверждения. Эти вопросы заданы заранее; задать свой вопрос ИИ можно в панели тренера.</p>`;
 document.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{if(dirty&&!confirm('Перейти без сохранения ответа?'))return;dirty=false;const next=+b.dataset.step;const update=()=>{step=next;idea();$('#answer').focus({preventScroll:true});};if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.startViewTransition(update);else update();});
 let checking=false;
 $('#answer-edit').onclick=()=>{checking=false;$('#confirmation').hidden=true;$('#answer').hidden=false;$('#answer-edit').hidden=true;$('#answer-submit').innerHTML=`Проверить формулировку ${icon('arrow')}`;fitFields();$('#answer').focus();};
 $('#answer-form').onsubmit=async e=>{
  e.preventDefault();const value=$('#answer').value.trim();if(!value){status('Запишите ответ перед подтверждением.',true);$('#answer').focus();return;}
  if(!checking){checking=true;$('#answer-summary').textContent=value;$('#confirmation').hidden=false;$('#answer').hidden=true;$('#answer-edit').hidden=false;$('#answer-submit').innerHTML=`Подтвердить и сохранить ${icon('check')}`;$('#answer-submit').focus();return;}
  const next=structuredClone(project);next.answers[step]=value;if(step===0)next.idea=value;
  if(await save(next)){if(step<2){step++;idea();$('#answer').focus();}else navigate('research-plan.html');}
 };
 fitFields();
 const tabs=$('.question-tabs');
 const active=tabs.querySelector('[aria-current]');
 const lens=document.createElement('span');lens.className='question-selection';lens.setAttribute('aria-hidden','true');tabs.prepend(lens);
 const positionLens=()=>{lens.style.left=active.offsetLeft+'px';lens.style.top=active.offsetTop+'px';lens.style.width=active.offsetWidth+'px';lens.style.height=active.offsetHeight+'px';};
 positionLens();
 // The old observer is disconnected when this editor is replaced.
 questionResize?.disconnect();questionResize=new ResizeObserver(positionLens);questionResize.observe(tabs);
}

function hyp(h,i){return `<fieldset class="hypothesis"><legend>Гипотеза ${i+1}</legend><label for="hyp-${i}">Что проверяем</label><textarea id="hyp-${i}" data-hyp="text" rows="3" required maxlength="6000">${esc(h.text)}</textarea><div class="criteria"><div><label for="confirm-${i}">Что подтвердит</label><textarea id="confirm-${i}" data-hyp="confirm" rows="3" maxlength="6000" placeholder="Какое наблюдение будет аргументом за?">${esc(h.confirm)}</textarea></div><div><label for="reject-${i}">Что опровергнет</label><textarea id="reject-${i}" data-hyp="reject" rows="3" maxlength="6000" placeholder="Какое наблюдение изменит ваше решение?">${esc(h.reject)}</textarea></div></div><button type="button" class="text-link remove" data-remove="hypothesis">Удалить гипотезу ${icon('close')}</button></fieldset>`;}
function question(q,i){return `<div class="question-row"><label for="question-${i}">${i+1}</label><textarea id="question-${i}" rows="2" maxlength="3000" required placeholder="Вопрос о прошлом опыте человека">${esc(q)}</textarea><button type="button" class="icon-button" data-remove="question-row" aria-label="Удалить вопрос ${i+1}">${icon('close')}</button></div>`;}
function research() {
 $('#content').innerHTML=heading('План исследования','Проверяем предположения, а не убеждаем в своей идее.')+`
 ${project.demo?'<p class="sample-notice">Учебный пример. Все гипотезы и вопросы взяты из макета, результаты интервью отсутствуют.</p>':''}
 <form id="research-form"><section class="research-section"><div class="section-title"><div><h2>Гипотезы</h2><p>Что должно оказаться правдой, чтобы идея имела смысл?</p></div><button type="button" class="button secondary compact" id="add-hyp">${icon('plus')}Добавить</button></div><div id="hypotheses">${project.hypotheses.map(hyp).join('')||'<p class="empty">Пока нет гипотез. Добавьте первую своими словами.</p>'}</div></section>
 <section class="research-section"><h2>С кем поговорить</h2><label class="field-help" for="audience">Опишите людей и опыт, который у них должен быть.</label><textarea id="audience" rows="3" maxlength="6000" placeholder="Кто недавно сталкивался с этой проблемой?">${esc(project.audience)}</textarea></section>
 <section class="research-section"><div class="section-title"><div><h2>Вопросы для интервью</h2><p>Спрашивайте о реальных случаях, а не обещаниях.</p></div><button class="button secondary compact" type="button" id="add-question">${icon('plus')}Добавить</button></div><div id="questions">${project.questions.map(question).join('')||'<p class="empty">Запишите первый вопрос о прошлом опыте собеседника.</p>'}</div></section>
 <div class="form-footer"><button class="button primary" type="submit">Сохранить план ${icon('check')}</button><a class="text-link" href="workspace.html">К обзору</a></div><p class="storage-note">Сохраняется в базе после нажатия кнопки. Наставник не составляет план за команду.</p></form>`;
 $('#add-hyp').onclick=()=>{const c=$('#hypotheses');c.querySelector('.empty')?.remove();const i=c.querySelectorAll('fieldset').length;const id=crypto.randomUUID();c.insertAdjacentHTML('beforeend',hyp({text:'',confirm:'',reject:''},id));const last=c.lastElementChild;last.querySelector('legend').textContent=`Гипотеза ${i+1}`;last.querySelector('textarea').focus();dirty=true;status('Есть несохранённые изменения');};
 $('#add-question').onclick=()=>{const c=$('#questions');c.querySelector('.empty')?.remove();const i=c.querySelectorAll('.question-row').length;const id=crypto.randomUUID();c.insertAdjacentHTML('beforeend',question('',id));const last=c.lastElementChild;last.querySelector('label').textContent=i+1;last.querySelector('button').setAttribute('aria-label',`Удалить вопрос ${i+1}`);last.querySelector('textarea').focus();dirty=true;status('Есть несохранённые изменения');};
 $('#research-form').onclick=e=>{const b=e.target.closest('[data-remove]');if(!b)return;const row=b.closest('.'+b.dataset.remove);if([...row.querySelectorAll('textarea')].some(t=>t.value.trim())&&!confirm('Удалить этот пункт из плана?'))return;const container=row.parentElement;row.remove();container.querySelectorAll('legend').forEach((l,i)=>l.textContent=`Гипотеза ${i+1}`);container.querySelectorAll('.question-row').forEach((r,i)=>{r.querySelector('label').textContent=i+1;r.querySelector('button').setAttribute('aria-label',`Удалить вопрос ${i+1}`);});dirty=true;status('Есть несохранённые изменения');$('#'+(container.id==='hypotheses'?'add-hyp':'add-question')).focus();};
 $('#research-form').onsubmit=async e=>{e.preventDefault();const next=structuredClone(project);next.hypotheses=[...document.querySelectorAll('.hypothesis')].map(f=>Object.fromEntries([...f.querySelectorAll('[data-hyp]')].map(t=>[t.dataset.hyp,t.value.trim()])));next.questions=[...document.querySelectorAll('.question-row textarea')].map(t=>t.value.trim());if(next.hypotheses.some(h=>!h.text)||next.questions.some(q=>!q)){status('Заполните пустые гипотезы и вопросы или удалите их.',true);return;}next.audience=$('#audience').value.trim();await save(next);};
}

let canvasView=null,workflowCleanup=null;
function renderPage() {
 document.body.append(island);island.classList.remove('mentor-full');
 canvasView?.cleanup();canvasView=null;workflowCleanup?.();workflowCleanup=null;
 questionResize?.disconnect();
 teamCleanup?.();teamCleanup=null;
 document.body.dataset.teamPage=TEAM_ROUTES.includes(page)?page:'';
 if(TEAM_ROUTES.includes(page))teamCleanup=mountTeamWorkspace($('#content'),{page,setDirty:value=>{dirty=value;}});
 else if(page==='canvas.html')canvasView=mountCanvas($('#content'),{setDirty:v=>{dirty=v;},setSaving:v=>{saving=v;},status,login:()=>connection.user?navigate('create-project.html'):$('#account-dialog').showModal()});
 else if(page==='product-path.html')workflowCleanup=mountWorkflow($('#content'),{initialCategory:activeCategory(),showNavigation:false,setDirty:v=>{dirty=v;},setSaving:v=>{saving=v;},status,login:()=>connection.user?navigate('create-project.html'):$('#account-dialog').showModal()});
 else if(page==='mentor-chat.html'){$('#content').innerHTML=heading('Диалог с наставником','Обсуждайте материалы команды. Длинные ответы и история — целиком.','<a class="text-link" href="workspace.html">К проекту</a>');$('#content').append(island);island.classList.add('mentor-full');island.querySelector('details').open=true;}
 else if(page==='create-project.html')create();else if(page==='describe-idea.html')idea();else if(page==='research-plan.html')research();else overview();
 if(pathPages.includes(page))$('#content').insertAdjacentHTML('afterbegin',`<nav class="project-stages" aria-label="Этапы пути проекта">${projectStages.map(([url,label])=>`<a href="${url}" ${url===activeStage()?'aria-current="page"':''}>${label}</a>`).join('')}</nav>`);
 if(page==='settings.html')mountMotionSettings();
 if(page==='workspace.html')refreshJourney();
 const stageNav=$('.project-stages'),currentStage=stageNav?.querySelector('[aria-current]');if(currentStage)stageNav.scrollLeft=Math.max(0,currentStage.offsetLeft-stageNav.offsetLeft-(stageNav.clientWidth-currentStage.offsetWidth)/2);
 fitFields();
 document.title=pageTitle()+' — ARCANUM';
 $('.topbar nav>a').textContent=project.name;
 $('.topbar nav>span').textContent=pageTitle();
 $('.project-monogram').textContent=project.name.slice(0,1);
 $('.project-switch strong').textContent=project.name;
 $('.project-switch small').textContent=project.demo?'Учебный пример':connection.projectId?'Сохранён в базе':'Черновик';
 document.querySelectorAll('.navigation a').forEach(a=>{if(a.getAttribute('href')===(pathPages.includes(page)?'describe-idea.html':page==='index.html'?'workspace.html':page))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 $('.mentor-prompt p').textContent=page==='research-plan.html'?'Какой ответ респондента заставит вас отказаться от гипотезы?':'Вспомните последний случай, когда человек столкнулся с этой проблемой. Как он справился без вашего продукта?';
 if(page==='research-plan.html')$('#mentor-stage').value='research';
 document.dispatchEvent(new Event('point:routechange'));
}
// INTEGRATION: workspace-navigation — persistent shell, History API, no document reload.
let historyIndex=history.state?.pointIndex??0;
history.replaceState({...history.state,pointIndex:historyIndex},'',location.href);
let restoringHistory=false;
function navigate(file,{push=true}={}) {
 if(saving){status('Дождитесь сохранения.',true);return false;}
 if(dirty&&!confirm('Есть несохранённый текст. Перейти без сохранения?'))return false;
 const destination=new URL(file,location.href);
 dirty=false;page=destination.pathname.split('/').pop()||'index.html';pageSearch=destination.search;status('');closeProjectMenu();
 if(push)history.pushState({pointIndex:++historyIndex},'',file);
 renderPage();$('#content').focus({preventScroll:true});window.scrollTo(0,0);
 return true;
}
renderPage();
if(storageError)status(storageError,true);
document.addEventListener('input',e=>{if(e.target.closest('main')&&!e.target.closest('.team-surface,.mentor,#canvas-form,#workflow-form')){dirty=true;fitFields();status('Есть несохранённые изменения');}});
window.addEventListener('resize',fitFields);
document.addEventListener('click',e=>{
 const a=e.target.closest('a[href]');
 if(!a||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||a.target||a.hasAttribute('download'))return;
 const url=new URL(a.href);const file=url.pathname.split('/').pop()||'index.html';
 if(url.origin!==location.origin||url.hash||!['index.html','workspace.html','create-project.html','describe-idea.html','research-plan.html','canvas.html','product-path.html','mentor-chat.html',...TEAM_ROUTES].includes(file))return;
 e.preventDefault();if(file!==page||url.search!==pageSearch)navigate(file+url.search);
});
window.addEventListener('popstate',e=>{
 if(restoringHistory){restoringHistory=false;return;}
 const target=e.state?.pointIndex??0;
 if(!navigate((location.pathname.split('/').pop()||'index.html')+location.search,{push:false})){
  restoringHistory=true;history.go(historyIndex-target);return;
 }
 historyIndex=target;
});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});


// Account and project selection connect the existing screens; no automatic draft upload.
document.body.insertAdjacentHTML('beforeend',`<dialog id="account-dialog"><form id="account-form" class="editor-form"><h2>Рабочее пространство команды</h2><label for="auth-mode">Действие</label><select id="auth-mode"><option value="login">Войти</option><option value="register">Зарегистрироваться</option></select><label for="auth-name">Имя (при регистрации)</label><input id="auth-name" maxlength="100" autocomplete="name"><label for="auth-username">Логин</label><input id="auth-username" required minlength="3" maxlength="100" autocomplete="username"><small>Латинские буквы, цифры, точка, дефис или подчёркивание.</small><label for="auth-password">Пароль</label><input id="auth-password" type="password" required minlength="8" maxlength="72" autocomplete="current-password"><p id="auth-status" role="status"></p><div class="form-footer"><button class="button primary" type="submit">Продолжить</button><button class="button secondary" id="auth-close" type="button">Закрыть</button></div></form></dialog>`);

async function refreshProjectList() {
 const picker=$('#project-picker');
 $('#account-button').textContent=connection.user ? connection.user.name : 'Войти / регистрация';
 $('#logout-button').hidden=!connection.user;
 if(!connection.user){picker.hidden=true;return [];}
 const projects=await listProjects();picker.textContent='';
 const empty=document.createElement('option');empty.value='';empty.textContent='Выберите проект';picker.append(empty);
 for(const p of projects){const option=document.createElement('option');option.value=p.id;option.textContent=p.title;picker.append(option);}
 picker.value=connection.projectId ? String(connection.projectId) : '';picker.hidden=!projects.length;
 return projects;
}
async function refreshChat() {
 const container=$('#mentor-history');container.textContent='';
 if(!connection.projectId)return;
 const id=connection.projectId,user=connection.user?.id,scope=$('#mentor-scope').value;
 const messages=scope==='personal'?(await storageRequest(`/projects/${id}/assistant-history?intent=personal`)).flatMap(h=>[{sender:'user',text:h.message},{sender:'mentor:'+h.response.mode,text:JSON.stringify(h.response)}]):await chatHistory(id);
 if(connection.projectId!==id||connection.user?.id!==user||$('#mentor-scope').value!==scope)return;
 for(const item of messages.slice(-12)) {
  const entry=document.createElement('p');const label=document.createElement('strong');
  label.textContent=item.sender==='user'?'Вы: ':item.sender==='mentor:mock'?'Учебный мок: ':'Наставник (неподтверждённая обратная связь): ';
  let text=item.text;
  if(item.sender.startsWith('mentor:')){try{const parsed=JSON.parse(item.text);const reply=parsed.fullReply||parsed;text=[reply.message,...(reply.questions||[]),...(reply.feedback||[]),...(reply.limits||[]),reply.suggestedNextStep].filter(Boolean).join('\n');}catch{}}
  entry.append(label,document.createTextNode(text));container.append(entry);
 }
}
async function selectProject(id) {
 if(dirty&&!confirm('Открыть другой проект без сохранения текущего текста?'))return;
 const next=await openProject(Number(id));project=next;dirty=false;step=0;
 try{sessionStorage.setItem(key,JSON.stringify(project));}catch{}
 renderPage();$('#mentor-reply').hidden=true;await refreshProjectList();try{$('#mentor-scope').value=sessionStorage.getItem(`arcanum.mentor.scope.${connection.user?.id}.${connection.projectId}`)||'project';}catch{}await changeMentorScope();status('Проект загружен из базы');
}
$('#account-button').onclick=()=>{if(!saving)$('#account-dialog').showModal();};
$('#auth-close').onclick=()=>$('#account-dialog').close();
$('#auth-mode').onchange=()=>{$('#auth-name').required=$('#auth-mode').value==='register';$('#auth-password').autocomplete=$('#auth-mode').value==='register'?'new-password':'current-password';};
$('#account-form').onsubmit=async e=>{
 e.preventDefault();const button=e.target.querySelector('[type=submit]');button.disabled=true;
 try {
  await signIn({name:$('#auth-name').value.trim(),username:$('#auth-username').value.trim(),password:$('#auth-password').value,register:$('#auth-mode').value==='register'});
  $('#auth-password').value='';const projects=await refreshProjectList();
  if(!dirty&&projects.length)await selectProject(preferredProject(projects).id);
  else if(!dirty){project=structuredClone(sample);step=0;renderPage();$('#mentor-history').textContent='';$('#mentor-reply').hidden=true;}
  $('#account-dialog').close();status(dirty?'Вы вошли. Черновик остаётся в форме; сохраните его явно.':'Вы вошли. Можно создавать и сохранять проекты.');
 }catch(error){$('#auth-status').textContent=error.message;}finally{button.disabled=false;}
};
$('#logout-button').onclick=()=>{
 if(saving || dirty&&!confirm('Выйти без сохранения текста?'))return;
 signOut();project=structuredClone(sample);dirty=false;step=0;
 try{sessionStorage.removeItem(key);}catch{}
 renderPage();refreshProjectList();$('#mentor-history').textContent='';$('#mentor-reply').hidden=true;$('#mentor-input').value='';
};
$('#project-picker').onchange=async e=>{if(!e.target.value)return;if(saving){e.target.value=connection.projectId||'';return;}e.target.disabled=true;try{await selectProject(e.target.value);}catch(error){status(error.message,true);}finally{e.target.value=connection.projectId||'';e.target.disabled=false;}};
try {
 $('#content').inert=true;
 await restoreAccount();
 const projects=await refreshProjectList();
 if(projects.length)await selectProject(preferredProject(projects).id);
}catch(error){status(error.message,true);}finally{$('#content').inert=false;}
try {const health=await fetch('/health',{signal:AbortSignal.timeout(3000)}).then(r=>r.json());$('.connection-label').textContent=health.mentor==='mock'?'Учебный мок · не DeepSeek':health.mentor==='live'?'DeepSeek · готов к запросу':'Наставник · нужен ключ API';}catch{$('.connection-label').textContent='Сервер наставника недоступен';}

// INTEGRATION: motion-options — preferences belong to this browser.
function mountMotionSettings(){
 const box=document.createElement('section');
 box.className='motion-options';
 box.innerHTML='<h2>Анимации</h2><label>Анимация кляксы<input type="checkbox" role="switch" data-option="blob"></label><label>Переливание меню и темы<input type="checkbox" role="switch" data-option="flow"></label><small>Настройки сохраняются в этом браузере. Системное ограничение движения имеет приоритет.</small>';
 for(const input of box.querySelectorAll('input')){
  const key=input.dataset.option;
  input.checked=!document.documentElement.hasAttribute('data-static-'+key);
  input.onchange=()=>{
   document.documentElement.toggleAttribute('data-static-'+key,!input.checked);
   try{localStorage.setItem('point.motion.'+key,input.checked?'on':'off')}
   catch{box.querySelector('small').textContent='Хранилище недоступно. Выбор действует до обновления страницы.'}
  };
 }
 const title=$('#content .page-heading');
 if(title)title.after(box);else $('#content').prepend(box);
}
