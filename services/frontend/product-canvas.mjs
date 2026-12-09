import {connection, storageRequest} from './project-api.mjs';

// INTEGRATION: product-canvas — shared, manually edited product Canvas.
export const BLOCKS = [
 ['problem','Проблема','В какой ситуации возникает проблема? Что не устраивает пользователя сейчас?'],
 ['target_audience','Целевая аудитория','Кто сталкивается с проблемой чаще всего? Какие наблюдения подтверждают это?'],
 ['idea','Идея и ценность','Какой результат станет возможным для пользователя? Чем он отличается от текущих альтернатив?'],
 ['solution','Решение','Как команда планирует проверить минимальное решение? Какие предположения ещё не проверены?'],
];
const fields=BLOCKS.map(b=>b[0]);
const empty=()=>Object.fromEntries(fields.map(k=>[k,'']));
const values=data=>Object.fromEntries(fields.map(k=>[k,typeof data?.[k]==='string'?data[k]:'']));
export function changedBlocks(before,after){return Object.fromEntries(fields.filter(k=>before[k]!==after[k]).map(k=>[k,after[k]]));}

export function mountCanvas(container,{setDirty,setSaving,status,login}){
 let disposed=false,loaded=false,busy=false,baseline=empty();
 const id=connection.projectId,user=connection.user?.id;
 const valid=()=>!disposed&&id===connection.projectId&&user===connection.user?.id;
 const $=s=>container.querySelector(s);
 const read=()=>values(Object.fromEntries(fields.map(k=>[k,$('#canvas-'+k)?.value])));
 const cleanup=()=>{disposed=true;};
 container.innerHTML=`<header class="page-heading"><div><h1>Цели и Canvas</h1><p>Соберите продуктовую гипотезу команды в четырёх блоках. Заполняйте самостоятельно и проверяйте по исследованиям.</p></div></header><section class="canvas-intro idea-sheet"><div class="section-title"><h2>Материалы проекта</h2></div><p>Сверяйтесь с <a class="text-link" href="research-plan.html">планом исследования</a> и <a class="text-link" href="meeting.html">общей доской</a>. Заполненный блок не означает подтверждённую гипотезу.</p></section>`;
 if(!id||!user){container.insertAdjacentHTML('beforeend',`<section class="canvas-intro idea-sheet"><p>${user?'Выберите сохранённый проект или создайте новый.':'Войдите, чтобы открыть общий Canvas проекта.'}</p><button class="button primary" id="canvas-login" type="button">${user?'Новый проект':'Войти / регистрация'}</button></section>`);$('#canvas-login').onclick=login;return {cleanup,read:()=>null};}
 container.insertAdjacentHTML('beforeend',`<form id="canvas-form"><div class="section-title canvas-progress"><h2>Продуктовый Canvas</h2><span id="canvas-count" class="quiet" role="status">0 из 4 блоков</span></div><p id="canvas-load" role="status">Загружаем Canvas…</p><button id="canvas-retry" type="button" class="button secondary compact" hidden>Повторить загрузку</button><fieldset id="canvas-fields" disabled><div class="canvas-grid">${BLOCKS.map(([k,label,help],i)=>`<section class="canvas-block idea-sheet"><label for="canvas-${k}"><span class="quiet">0${i+1}</span> ${label}</label><p id="canvas-help-${k}" class="field-help">${help}</p><textarea id="canvas-${k}" aria-describedby="canvas-help-${k}" rows="4" maxlength="6000" placeholder="Запишите мысли команды…"></textarea></section>`).join('')}</div><div class="form-footer"><button type="submit" class="button primary" id="canvas-save" disabled>Сохранить Canvas</button><button type="button" class="button secondary" id="canvas-refresh">Обновить из базы</button></div></fieldset><p class="storage-note">Сохраняются только изменённые блоки. Если два участника редактируют один блок, последнее сохранение заменит предыдущее. Наставник видит черновик только при отправке вопроса и не меняет его.</p></form>`);
 function update(){const draft=read(),diff=Object.keys(changedBlocks(baseline,draft)).length>0;$('#canvas-count').textContent=`${fields.filter(k=>draft[k].trim()).length} из 4 блоков`;$('#canvas-save').disabled=!diff||busy||!loaded;setDirty(diff);}
 async function load(){if(busy)return;busy=true;loaded=false;$('#canvas-fields').disabled=true;$('#canvas-retry').hidden=true;$('#canvas-load').textContent='Загружаем Canvas…';try{const data=await storageRequest(`/projects/${id}/canvas`);if(!valid())return;baseline=values(data);for(const k of fields)$('#canvas-'+k).value=baseline[k];loaded=true;$('#canvas-load').textContent='Общий Canvas проекта · сохранено в базе';}catch(e){if(valid()){$('#canvas-load').textContent=e.message;$('#canvas-retry').hidden=false;}}finally{busy=false;if(valid()){$('#canvas-fields').disabled=!loaded;update();}}}
 $('#canvas-retry').onclick=load;
 $('#canvas-refresh').onclick=()=>{if(Object.keys(changedBlocks(baseline,read())).length&&!confirm('Загрузить данные и отбросить несохранённые изменения Canvas?'))return;load();};
 $('#canvas-form').oninput=()=>{if(loaded){update();status('Есть несохранённые изменения');}};
 $('#canvas-form').onsubmit=async e=>{e.preventDefault();if(!loaded||busy||!valid())return;const changes=changedBlocks(baseline,read());if(!Object.keys(changes).length)return;busy=true;setSaving(true);$('#canvas-fields').disabled=true;status('Сохраняем Canvas…');try{await storageRequest(`/projects/${id}/canvas`,{method:'POST',body:changes});if(!valid())return;baseline={...baseline,...changes};status('Canvas сохранён в базе');}catch(e){if(valid())status(e.message,true);}finally{busy=false;setSaving(false);if(valid()){$('#canvas-fields').disabled=false;update();}}};
 load();return {cleanup,read:()=>valid()&&loaded?read():null};
}

// Only the shared board's actual text and structural counts go to the mentor; no chats/tasks or raw drawings.
export function summarizeBoard(rows){
 const active=rows.filter(r=>!r.deleted&&r.element);
 const notes=active.filter(r=>r.element.type==='note');
 return {location:'Стол переговоров → Доска команды',status:'loaded',noteCount:notes.length,strokeCount:active.filter(r=>r.element.type==='stroke').length,arrowCount:active.filter(r=>r.element.type==='arrow').length,notes:notes.slice(0,12).map(r=>({text:r.element.text.slice(0,400)})),links:active.filter(r=>r.element.type==='arrow'&&r.element.from_id&&r.element.to_id).slice(0,10).map(r=>({from:notes.find(n=>n.element_id===r.element.from_id)?.element.text.slice(0,100)||'неизвестная заметка',to:notes.find(n=>n.element_id===r.element.to_id)?.element.text.slice(0,100)||'неизвестная заметка'})),limits:'Не интерпретируй штрихи как текст. Переданы до 12 заметок и 10 связей; заметки не являются доказанными фактами.'};
}
// Limit each context part to fit the existing 64 KiB mentor contract, even for multibyte text.
export function stageContext(project,canvas,board){
 const clip=(v,n)=>Array.from(typeof v==='string'?v:'').slice(0,n).join('');
 return {name:clip(project.name,100),researchIsDraft:!!project.researchIsDraft,idea:clip(project.idea,700),answers:(project.answers||[]).slice(0,3).map(v=>clip(v,500)),audience:clip(project.audience,500),hypotheses:(project.hypotheses||[]).slice(0,5).map(h=>({text:clip(h.text,250),confirm:clip(h.confirm,250),reject:clip(h.reject,250)})),questions:(project.questions||[]).slice(0,8).map(v=>clip(v,200)),canvas:canvas?Object.fromEntries(fields.map(k=>[k,clip(canvas[k],700)])):null,board,contextLimit:'Длинные поля и списки сокращены; отсутствие данных не доказывает отсутствие исследования.'};
}
