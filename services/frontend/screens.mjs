import { sample } from './sample-project.mjs';
import { askMentor } from './mentor-api.mjs';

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
const routes = [['workspace.html','Обзор','grid'],['describe-idea.html','Идея и ИКР','idea'],['research-plan.html','План исследования','research']];
let page = location.pathname.split('/').pop() || 'index.html';
const pageTitle = () => page==='create-project.html' ? 'Новый проект' : routes.find(r=>r[0]===page)?.[1] || 'Обзор';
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
function save(next) {
 try { sessionStorage.setItem(key,JSON.stringify(next)); project=next; dirty=false; status('Сохранено в этой вкладке'); return true; }
 catch { status('Не удалось сохранить: хранилище браузера недоступно или заполнено. Скопируйте текст и попробуйте снова.',true); return false; }
}
function status(text,error=false) { const el=$('#save-status'); el.textContent=text; el.classList.toggle('error',error); }
function fitFields() { document.querySelectorAll('textarea:not([hidden])').forEach(el=>{el.style.height='auto';el.style.height=el.scrollHeight+'px';}); }
const count = () => project.answers.filter(x=>x.trim()).length;

// INTEGRATION: project-design-screens
// Static shell and tab-scoped manual edits; no backend or model calls.
document.body.innerHTML=`
 <a class="skip-link" href="#content">Перейти к содержимому</a>
 <div class="app-shell">
  <aside class="sidebar" aria-label="Навигация проекта">
   <a class="brand" href="index.html"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>point<span class="brand-period">.</span></a>
   <div class="project-switch"><span class="project-monogram">${esc(project.name.slice(0,1))}</span><div><strong>${esc(project.name)}</strong><small>${project.demo?'Учебный пример':'Локальный проект'}</small></div></div>
   <nav class="navigation">${routes.map(([url,label,i])=>`<a href="${url}" ${page===url||page==='index.html'&&url==='workspace.html'?'aria-current="page"':''}>${icon(i)}<span>${label}</span></a>`).join('')}</nav>
   <div class="future-nav"><p>Следующие этапы</p><span>Интервью и выводы</span><span>Цели и Canvas</span><span>Бэклог и спринты</span><small>Появятся в следующих версиях</small></div>
   <div class="sidebar-bottom"><a href="create-project.html">${icon('plus')}Новый проект</a><p>AI-native PDLC тренер</p></div>
  </aside>
  <div class="workspace">
   <header class="topbar"><nav aria-label="Хлебные крошки"><a href="workspace.html">${esc(project.name)}</a>${icon('chevron')}<span>${title}</span></nav><span class="local-label">Данные в этой вкладке</span></header>
   <div class="work-area">
    <main id="content" tabindex="-1"></main>
    <aside class="mentor"><details open><summary><span class="mentor-symbol">${icon('book')}</span><span><strong>Тренер проекта</strong><small>Вопросы, которые помогают</small></span>${icon('chevron')}</summary><div class="mentor-body"><span class="connection-label">ИИ пока не подключён</span><h2>Сначала понять,<br>потом создавать.</h2><p>Здесь тренер будет задавать вопросы и давать обратную связь. Решения остаются за вашей командой.</p><div class="mentor-prompt"><span>Подумайте вместе</span><p>${page==='research-plan.html'?'Какой ответ респондента заставит вас отказаться от гипотезы?':'Вспомните последний случай, когда человек столкнулся с этой проблемой. Как он справился без вашего продукта?'}</p></div><p class="mentor-note">Это подсказка к методу, а не ответ модели.</p><div class="mentor-principle">${icon('check')}<p>Пишете вы.<br>Тренер помогает разобраться.</p></div><div class="mentor-dialog" id="mentor-dialog"><label class="sr-only" for="mentor-input">Ваш вопрос наставнику</label><textarea id="mentor-input" rows="2" maxlength="6000" placeholder="Спросите наставника… Ответ не меняет ваши материалы."></textarea><div class="mentor-dialog-actions"><button type="button" class="button secondary compact" id="mentor-send">Спросить наставника</button></div><div id="mentor-status" class="save-status" role="status" aria-live="polite"></div><div id="mentor-reply" class="mentor-reply" hidden></div><p class="mentor-note">Наставник через ваш сервер (LLM-провайдер). Задаёт вопросы, объясняет методы, даёт обратную связь. Не создаёт готовые артефакты и не меняет поля проекта. При ошибке API ваш текст и данные проекта не теряются. Режим (mock/живой) указывается в ответе; живая интеграция с DeepSeek проверяется отдельно.</p></div></div></details></aside>
   </div>
   <div id="save-status" class="save-status" role="status" aria-live="polite"></div>
  </div>
 </div>`;

// Wire mentor dialog inside .mentor-body. Sends project DATA; never mutates project; on error keeps user text + project.
function projectForMentor() { return structuredClone(project); }
function setMentorStatus(text,error=false){ const el=$('#mentor-status'); if(!el)return; el.textContent=text; el.classList.toggle('error',error); }
function addList(parent,title,items){
 if(!Array.isArray(items)||!items.length)return;
 const wrap=document.createElement('div');const h=document.createElement('strong');h.textContent=title;wrap.appendChild(h);
 const ul=document.createElement('ul');for(const item of items){const li=document.createElement('li');li.textContent=String(item);ul.appendChild(li);}wrap.appendChild(ul);parent.appendChild(wrap);
}
function renderMentorReply(data){
 const el=$('#mentor-reply');if(!el)return;el.hidden=false;el.textContent='';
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
  const stage=page==='research-plan.html'?'research':(page==='create-project.html'?'other':'idea');
  const payload={stage,message:value,question:$('.mentor-prompt p')?.textContent||'',projectContext:projectForMentor()};
  const prev=send.textContent;send.disabled=true;send.textContent='Думает…';setMentorStatus('Отправляется…');
  try{const data=await askMentor(payload);renderMentorReply(data);setMentorStatus('');}
  catch(e){setMentorStatus(e?.message||'Ошибка наставника.',true);} // keep user's text + project untouched
  finally{send.disabled=false;send.textContent=prev;} // do NOT clear input
 });
}

wireMentorDialog();

function heading(name,desc,action='') { return `<header class="page-heading"><div><h1>${name}</h1><p>${desc}</p></div>${action}</header>`; }
function overview() {
 $('#content').innerHTML=heading(esc(project.name),'От идеи к проверенной проблеме. Шаг за шагом.',`<span class="tag">${project.demo?'Учебный пример':'Ваш проект'}</span>`)+`
 <section class="idea-sheet" aria-labelledby="idea-heading"><div class="section-title"><h2 id="idea-heading">Идея, которую проверяем</h2><a class="text-link" href="describe-idea.html">Уточнить ${icon('arrow')}</a></div><p class="idea-statement">${esc(project.idea)}</p><div class="sheet-foot"><span class="small-dot"></span>Гипотеза. Ещё не подтверждена исследованием.</div></section>
 <section class="journey"><div class="section-title"><h2>Путь проекта</h2><span class="quiet">Начинаем с исследования</span></div><ol><li class="current"><span class="stage-number">1</span><strong>Идея</strong><small>${count()} из 3 ответов записано</small></li><li><span class="stage-number">2</span><strong>Исследование</strong><small>Проверить предположения</small></li><li><span class="stage-number">3</span><strong>Планирование</strong><small>Выбрать главное</small></li><li><span class="stage-number">4</span><strong>Разработка</strong><small>Проверить решение</small></li></ol></section>
 <section class="next-work"><h2>Продолжить работу</h2><a class="task-row" href="describe-idea.html"><span class="task-icon">${icon('idea')}</span><div><h3>Разобраться с идеей</h3><p>Для кого продукт, какую проблему решает и что меняет.</p></div><span class="row-action">Продолжить ${icon('arrow')}</span></a><a class="task-row" href="research-plan.html"><span class="task-icon">${icon('research')}</span><div><h3>Спланировать исследование</h3><p>Гипотезы, собеседники и вопросы для интервью.</p></div><span class="row-action">Открыть ${icon('arrow')}</span></a></section>
 <div class="research-note">${icon('book')}<p>${project.demo?'На экране — пример проекта из макета. Гипотезы и вопросы демонстрационные, интервью не проводились.':'Хорошая гипотеза допускает опровержение. Запишите заранее, какой результат изменит ваше решение.'}</p></div>`;
}

function create() {
 $('#content').innerHTML=heading('С чего начнём?','Дайте проекту имя и запишите идею своими словами.')+`
 <form id="create-form" class="editor-form"><label for="project-name">Название проекта</label><input id="project-name" name="name" required maxlength="100" placeholder="Например, Близко" autocomplete="off"><span class="field-help">Рабочее название. Его не обязательно придумывать идеально.</span><label for="project-idea">Что вы хотите создать?</label><textarea id="project-idea" name="idea" required maxlength="6000" rows="6" placeholder="Кому и в какой ситуации поможет ваша идея?"></textarea><span class="field-help">Пары предложений достаточно, чтобы начать.</span><div class="form-footer"><button class="button primary" type="submit">Создать проект ${icon('arrow')}</button><a class="text-link" href="workspace.html">Отмена</a></div><p class="storage-note">Проект хранится в этой вкладке браузера. Создание заменит текущий проект после подтверждения.</p></form>`;
 $('#create-form').addEventListener('submit',e=>{
  e.preventDefault(); const f=new FormData(e.target); const name=f.get('name').trim(),idea=f.get('idea').trim();
  if(!name||!idea){status('Введите название и идею проекта.',true);return;}
  if(!project.demo&&!confirm('Заменить текущий проект в этой вкладке? Сначала скопируйте данные, которые хотите оставить.'))return;
  if(save({name,idea,demo:false,answers:['','',''],hypotheses:[],questions:[],audience:''}))navigate('describe-idea.html');
 });
}

const prompts=[['Ваша идея','Что вы хотите создать?','Опишите продукт в одном-двух предложениях.'],['Проблема и люди','Для кого это и что сейчас не получается?','Вспомните конкретную ситуацию. Предположения пока можно не доказывать.'],['Идеальный результат','Что изменится для человека, если проблема исчезнет?','Опишите результат для пользователя, а не набор функций.']];
let step=0;
let questionResize;
function idea() {
 $('#content').innerHTML=heading('Разобраться с идеей','Три вопроса, чтобы отделить решение от проблемы.')+`
 <div class="idea-context"><span>Текущая формулировка</span><p>${esc(project.idea)}</p></div>
 <nav class="question-tabs" aria-label="Вопросы ИКР">${prompts.map((p,i)=>`<button data-step="${i}" type="button" ${i===step?'aria-current="step"':''}><span>${i+1}</span>${p[0]}</button>`).join('')}</nav>
 <form id="answer-form" class="answer-editor"><div class="section-title"><span class="quiet">Вопрос ${step+1} из 3</span><span class="quiet">Самостоятельная проработка</span></div><h2>${prompts[step][1]}</h2><p class="question-help">${prompts[step][2]}</p><label class="sr-only" for="answer">Ваш ответ</label><textarea id="answer" rows="6" required maxlength="6000" placeholder="Запишите мысли команды…">${esc(project.answers[step]|| (step===0?project.idea:''))}</textarea><div id="confirmation" hidden><h3>Проверьте формулировку</h3><p id="answer-summary"></p><p class="field-help">Это ваш текст. Тренер его не переписывал.</p></div><div class="form-footer"><button class="button primary" id="answer-submit">Проверить формулировку ${icon('arrow')}</button><button class="button secondary" type="button" id="answer-edit" hidden>Исправить</button><a href="research-plan.html" class="text-link">К исследованию</a></div></form>
 <p class="storage-note">Ответы сохраняются после подтверждения. Эти вопросы заданы заранее; диалог с ИИ ещё не подключён.</p>`;
 document.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{if(dirty&&!confirm('Перейти без сохранения ответа?'))return;dirty=false;const next=+b.dataset.step;const update=()=>{step=next;idea();$('#answer').focus({preventScroll:true});};if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.startViewTransition(update);else update();});
 let checking=false;
 $('#answer-edit').onclick=()=>{checking=false;$('#confirmation').hidden=true;$('#answer').hidden=false;$('#answer-edit').hidden=true;$('#answer-submit').innerHTML=`Проверить формулировку ${icon('arrow')}`;fitFields();$('#answer').focus();};
 $('#answer-form').onsubmit=e=>{
  e.preventDefault();const value=$('#answer').value.trim();if(!value){status('Запишите ответ перед подтверждением.',true);$('#answer').focus();return;}
  if(!checking){checking=true;$('#answer-summary').textContent=value;$('#confirmation').hidden=false;$('#answer').hidden=true;$('#answer-edit').hidden=false;$('#answer-submit').innerHTML=`Подтвердить и сохранить ${icon('check')}`;$('#answer-submit').focus();return;}
  const next=structuredClone(project);next.answers[step]=value;if(step===0)next.idea=value;
  if(save(next)){if(step<2){step++;idea();$('#answer').focus();}else navigate('research-plan.html');}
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
 <div class="form-footer"><button class="button primary" type="submit">Сохранить план ${icon('check')}</button><a class="text-link" href="workspace.html">К обзору</a></div><p class="storage-note">Сохраняется в этой вкладке. Наставник не составляет план за команду.</p></form>`;
 $('#add-hyp').onclick=()=>{const c=$('#hypotheses');c.querySelector('.empty')?.remove();const i=c.querySelectorAll('fieldset').length;const id=crypto.randomUUID();c.insertAdjacentHTML('beforeend',hyp({text:'',confirm:'',reject:''},id));const last=c.lastElementChild;last.querySelector('legend').textContent=`Гипотеза ${i+1}`;last.querySelector('textarea').focus();dirty=true;status('Есть несохранённые изменения');};
 $('#add-question').onclick=()=>{const c=$('#questions');c.querySelector('.empty')?.remove();const i=c.querySelectorAll('.question-row').length;const id=crypto.randomUUID();c.insertAdjacentHTML('beforeend',question('',id));const last=c.lastElementChild;last.querySelector('label').textContent=i+1;last.querySelector('button').setAttribute('aria-label',`Удалить вопрос ${i+1}`);last.querySelector('textarea').focus();dirty=true;status('Есть несохранённые изменения');};
 $('#research-form').onclick=e=>{const b=e.target.closest('[data-remove]');if(!b)return;const row=b.closest('.'+b.dataset.remove);if([...row.querySelectorAll('textarea')].some(t=>t.value.trim())&&!confirm('Удалить этот пункт из плана?'))return;const container=row.parentElement;row.remove();container.querySelectorAll('legend').forEach((l,i)=>l.textContent=`Гипотеза ${i+1}`);container.querySelectorAll('.question-row').forEach((r,i)=>{r.querySelector('label').textContent=i+1;r.querySelector('button').setAttribute('aria-label',`Удалить вопрос ${i+1}`);});dirty=true;status('Есть несохранённые изменения');$('#'+(container.id==='hypotheses'?'add-hyp':'add-question')).focus();};
 $('#research-form').onsubmit=e=>{e.preventDefault();const next=structuredClone(project);next.hypotheses=[...document.querySelectorAll('.hypothesis')].map(f=>Object.fromEntries([...f.querySelectorAll('[data-hyp]')].map(t=>[t.dataset.hyp,t.value.trim()])));next.questions=[...document.querySelectorAll('.question-row textarea')].map(t=>t.value.trim());if(next.hypotheses.some(h=>!h.text)||next.questions.some(q=>!q)){status('Заполните пустые гипотезы и вопросы или удалите их.',true);return;}next.audience=$('#audience').value.trim();save(next);};
}

function renderPage() {
 questionResize?.disconnect();
 if(page==='create-project.html')create();else if(page==='describe-idea.html')idea();else if(page==='research-plan.html')research();else overview();
 fitFields();
 document.title=pageTitle()+' — point.';
 $('.topbar nav>a').textContent=project.name;
 $('.topbar nav>span').textContent=pageTitle();
 $('.project-monogram').textContent=project.name.slice(0,1);
 $('.project-switch strong').textContent=project.name;
 $('.project-switch small').textContent=project.demo?'Учебный пример':'Локальный проект';
 document.querySelectorAll('.navigation a').forEach(a=>{if(a.getAttribute('href')===(page==='index.html'?'workspace.html':page))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 $('.mentor-prompt p').textContent=page==='research-plan.html'?'Какой ответ респондента заставит вас отказаться от гипотезы?':'Вспомните последний случай, когда человек столкнулся с этой проблемой. Как он справился без вашего продукта?';
 document.dispatchEvent(new Event('point:routechange'));
}
// INTEGRATION: workspace-navigation — persistent shell, History API, no document reload.
let historyIndex=history.state?.pointIndex??0;
history.replaceState({...history.state,pointIndex:historyIndex},'',location.href);
let restoringHistory=false;
function navigate(file,{push=true}={}) {
 if(dirty&&!confirm('Есть несохранённый текст. Перейти без сохранения?'))return false;
 dirty=false;page=file;status('');
 if(push)history.pushState({pointIndex:++historyIndex},'',file);
 renderPage();$('#content').focus({preventScroll:true});window.scrollTo(0,0);
 return true;
}
renderPage();
if(storageError)status(storageError,true);
document.addEventListener('input',e=>{if(e.target.closest('main')){dirty=true;fitFields();status('Есть несохранённые изменения');}});
window.addEventListener('resize',fitFields);
document.addEventListener('click',e=>{
 const a=e.target.closest('a[href]');
 if(!a||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||a.target||a.hasAttribute('download'))return;
 const url=new URL(a.href);const file=url.pathname.split('/').pop()||'index.html';
 if(url.origin!==location.origin||url.hash||!['index.html','workspace.html','create-project.html','describe-idea.html','research-plan.html'].includes(file))return;
 e.preventDefault();if(file!==page)navigate(file);
});
window.addEventListener('popstate',e=>{
 if(restoringHistory){restoringHistory=false;return;}
 const target=e.state?.pointIndex??0;
 if(!navigate(location.pathname.split('/').pop()||'index.html',{push:false})){
  restoringHistory=true;history.go(historyIndex-target);return;
 }
 historyIndex=target;
});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
