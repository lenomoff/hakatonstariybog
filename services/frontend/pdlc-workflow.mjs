import {mountSprintPlanning} from './sprint-planning.mjs';
import {connection,storageRequest} from './project-api.mjs';
// INTEGRATION: pdlc-workflow — humans record evidence; metrics use actual tasks.
export const CATEGORIES={
 goals:['SMARTER-цели','Цель и срок','S: конкретный результат; M: метрика и исходное значение; A: ресурсы; R: связь с проблемой; T: срок.','Источник исходного значения и способ измерения','E/R: фактический результат, дата оценки и пересмотр цели'],
 interviews:['Интервью и выводы','Дата и обезличенный код респондента','Контекст, наблюдения, цитаты с согласия респондента. Не записывайте лишние персональные данные.','Ссылка на запись / заметки, проверяемая гипотеза','Что подтвердилось или опровергнуто? Какие потребности выявлены?'],
 stories:['User Story Map','Путь пользователя → действие → история','Как [пользователь], хочу [действие], чтобы [результат]. Укажите порядок шага на пути.','На какие наблюдения или интервью опирается история?','Критерии приёмки, приоритет и релиз / задача в бэклоге'],
 sprints:['План спринта','Спринт и даты начала / завершения','Цель, выбранные задачи (ID из бэклога), ответственные и критерии завершения','Какие результаты исследования обосновывают выбор?','Итог, принятые задачи, результат проверки и следующий шаг'],
 daily:['Daily','Дата встречи','Что сделано с прошлой встречи и что планируется дальше?','Блокеры и связанные задачи (ID)','Кто и к какому сроку снимает блокер?'],
 demo:['Demo','Дата и спринт','Что показали? Какие критерии приёмки проверили?','Ссылка на работающий результат и обратную связь','Что принято, что не принято и почему?'],
 retro:['Ретроспектива','Дата и спринт','Что помогало работе, что мешало?','Примеры из спринта, а не предположения','Одно улучшение, ответственный, срок и как проверим эффект'],
};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mountWorkflow(container,{setDirty,setSaving,status,login,initialCategory='goals',showNavigation=true}){
 let disposed=false,busy=false,loaded=false,category=Object.hasOwn(CATEGORIES,initialCategory)?initialCategory:'goals',data={},baseline='',sprintDirty=false;
 const id=connection.projectId,user=connection.user?.id,valid=()=>!disposed&&id===connection.projectId&&user===connection.user?.id;
 const $=s=>container.querySelector(s);
 container.innerHTML=`<header class="page-heading"><div><h1>Путь продукта</h1><p>От наблюдений к результатам спринта. Материалы и решения записывает команда.</p></div></header>${showNavigation?`<nav class="workflow-tabs" aria-label="Этапы продукта">${Object.entries(CATEGORIES).map(([k,v])=>`<button type="button" class="button secondary compact" data-category="${k}" aria-pressed="${k===category}">${v[0]}</button>`).join('')}</nav>`:''}<p id="workflow-load" role="status">Загружаем материалы…</p><div id="workflow-editor"></div><section class="idea-sheet workflow-results"><h2>Прогресс по задачам</h2><p id="workflow-metrics">Выберите сохранённый проект.</p><a class="text-link" href="personal.html">Открыть задачи и бэклог</a><p class="field-help">Завершённые задачи показывают ход работы, но не доказывают достижение продуктовой цели. Сопоставьте их с результатами SMARTER и Demo.</p></section>`;
 if(!id||!user){$('#workflow-load').textContent='Войдите и выберите сохранённый проект.';$('#workflow-editor').innerHTML='<button type="button" class="button primary">Открыть проект</button>';$('#workflow-editor button').onclick=login;return ()=>{disposed=true;};}
 function read(){return [...container.querySelectorAll('.workflow-record')].map(row=>Object.fromEntries(['title','detail','evidence','outcome'].map(k=>[k,row.querySelector(`[name="${k}"]`).value])));}
 function update(){syncAtlas();setDirty(sprintDirty||JSON.stringify(read())!==baseline);}
 function syncAtlas(){
  const host=$('.story-atlas');
  if(host) drawAtlas(host,read());
 }
 function render(){
  $('.page-heading h1').textContent='Путь продукта';
  const [name,...labels]=CATEGORIES[category];
  $('#workflow-editor').innerHTML=`${category==='sprints'?'<div id="sprint-planning"></div>':''}<form id="workflow-form"><div class="section-title"><h2>${name}</h2><button class="button secondary compact" type="button" id="workflow-add">${category==="stories"?"＋ Добавить историю":"Добавить запись"}</button></div><div id="workflow-records">${(data[category]||[]).map((r,i)=>record(r,i,labels)).join('')||'<p class="empty">Записей пока нет. Добавьте фактические материалы вашей команды.</p>'}</div><div class="form-footer"><button class="button primary" type="submit">Сохранить ${name.toLowerCase()}</button></div><p class="storage-note">Общие материалы проекта. Сохраняется только выбранный раздел. Одновременное изменение одного раздела: последнее сохранение заменяет предыдущее.</p></form>`;
  if(category==='stories'){
   $('#workflow-records').insertAdjacentHTML('beforebegin','<section class="story-atlas" aria-label="Карта историй"><header><b>✦ Путь пользователя</b><output></output></header><p>Назовите запись «Этап → Действие». Истории одного этапа соберутся в колонку. Нажмите на карточку для правки.</p><div class="atlas-rail" tabindex="0" role="region" aria-label="Этапы по порядку первого появления"></div></section>');
   $('.story-atlas').onclick=e=>{
    const button=e.target.closest('[data-story]');
    if(!button)return;
    const field=container.querySelectorAll('.workflow-record input')[Number(button.dataset.story)];
    field.focus({preventScroll:true});
    field.scrollIntoView({block:'center'});
   };
   $('.page-heading h1').textContent='Карта историй'; syncAtlas();
  }
  baseline=JSON.stringify(read());sprintDirty=false;setDirty(false);
  const sprintHost=$('#sprint-planning');if(sprintHost)mountSprintPlanning(sprintHost,{id,valid:()=>valid()&&sprintHost.isConnected,setDirty:v=>{sprintDirty=v;update();},setSaving,status});
  $('#workflow-form').oninput=update;
  $('#workflow-add').onclick=()=>{const records=read();if(records.length>=40){status('В разделе допускается до 40 записей.',true);return;}$('#workflow-records .empty')?.remove();$('#workflow-records').insertAdjacentHTML('beforeend',record({title:'',detail:'',evidence:'',outcome:''},records.length,labels));syncAtlas();setDirty(true);$('#workflow-records').lastElementChild.querySelector('input').focus();};
  $('#workflow-records').onclick=e=>{const b=e.target.closest('[data-remove-record]');if(!b)return;const row=b.closest('.workflow-record');if([...row.querySelectorAll('input,textarea')].some(x=>x.value.trim())&&!confirm('Удалить эту запись? Изменение сохранится по кнопке.'))return;row.remove();container.querySelectorAll('.workflow-record legend').forEach((el,i)=>el.textContent=`Запись ${i+1}`);update();};
  $('#workflow-form').onsubmit=async e=>{e.preventDefault();if(busy||!valid())return;const records=read();if(records.some(r=>!r.title.trim())){status('Укажите название каждой записи.',true);return;}busy=true;setSaving(true);const fieldset=[...$('#workflow-form').elements];fieldset.forEach(el=>el.disabled=true);status('Сохраняем материалы…');try{await storageRequest(`/projects/${id}/workflow`,{method:'PATCH',body:{[category]:records}});if(valid()){data[category]=records;baseline=JSON.stringify(records);setDirty(sprintDirty);status('Материалы сохранены в базе');}}catch(e){if(valid())status(e.message,true);}finally{busy=false;setSaving(false);if(valid())fieldset.forEach(el=>el.disabled=false);}};
 }
 function record(r,i,labels){const recordId=crypto.randomUUID();return `<fieldset class="workflow-record"><legend>Запись ${i+1}</legend>${['title','detail','evidence','outcome'].map((k,j)=>`<label for="wf-${recordId}-${k}">${labels[j]}</label>${j===0?`<input id="wf-${recordId}-${k}" name="${k}" required maxlength="200" value="${esc(r[k])}">`:`<textarea id="wf-${recordId}-${k}" name="${k}" rows="3" maxlength="6000">${esc(r[k])}</textarea>`}`).join('')}<button type="button" class="text-link" data-remove-record>Удалить запись</button></fieldset>`;}
 for(const button of container.querySelectorAll('[data-category]'))button.onclick=()=>{if(!loaded||busy||category===button.dataset.category)return;if((sprintDirty||JSON.stringify(read())!==baseline)&&!confirm('Перейти без сохранения изменений раздела?'))return;category=button.dataset.category;container.querySelectorAll('[data-category]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));render();};
 async function load(){try{data=await storageRequest(`/projects/${id}/workflow`);if(!valid())return;loaded=true;$('#workflow-load').textContent='Общие материалы команды · сохранение по кнопке';render();}catch(e){if(valid()){$('#workflow-load').textContent=e.message;$('#workflow-editor').innerHTML='<button class="button secondary" type="button">Повторить загрузку</button>';$('#workflow-editor button').onclick=load;}}}
 load();storageRequest(`/projects/${id}/collaboration/state`).then(state=>{if(valid()){const tasks=state.tasks.filter(t=>t.scope!=='personal');$('#workflow-metrics').textContent=tasks.length?`${tasks.filter(t=>t.status==='done').length} из ${tasks.length} общих задач завершено. Проверяйте приёмку и результат на Demo.`:'Общих задач пока нет. Сформируйте бэклог из User Story Map.';}}).catch(()=>{if(valid())$('#workflow-metrics').textContent='Не удалось загрузить прогресс. Обновите страницу или откройте задачи.';});
 return ()=>{disposed=true;};
}

// INTEGRATION: story-atlas — derived view, no new storage fields.
function drawAtlas(host, records) {
 const groups = new Map();
 records.forEach(({title,detail,evidence,outcome},i)=>{
  const [step,...rest] = title.split(/→|->/).map(x=>x.trim());
  const key = step || 'Без названия';
  if(!groups.has(key)) groups.set(key,[]);
  groups.get(key).push({i,name:rest.join(' → ')||detail.trim()||'Уточните действие',detail,evidence,outcome});
 });
 const rail = host.querySelector('.atlas-rail');
 const offset = rail.scrollLeft;
 rail.innerHTML = [...groups].map(([step,items],j)=>`
  <section><h3><span>${String(j+1).padStart(2,'0')}</span>${esc(step)}</h3>
   ${items.map(({name,i,detail,evidence,outcome})=>`
    <button type="button" data-story="${i}" aria-label="Редактировать запись ${i+1}: ${esc(name.slice(0,100))}">
     <strong>${esc(name)}</strong>
     ${detail && detail.trim()!==name ? '<span>'+esc(detail)+'</span>' : ''}
     <small>${evidence.trim()?'Есть основание':'Добавьте основание'} · ${outcome.trim()?'Итог указан':'Нет итога'}</small>
    </button>`).join('')}
  </section>`).join('');
 rail.hidden = !records.length;
 rail.scrollLeft = offset;
 host.querySelector('output').textContent = 'Этапов: '+groups.size+' · Историй: '+records.length;
}



