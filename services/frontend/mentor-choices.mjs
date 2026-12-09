// INTEGRATION: mentor-island — retain existing select/change contracts under glass menus.
export function mountMentorChoices(root){
 const menus=[];
 const arrow='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';
 for(const select of root.querySelectorAll('.mentor-dialog select')){
  const wrap=document.createElement('div');wrap.className='mentor-choice';
  const trigger=document.createElement('button');trigger.type='button';trigger.id=select.id+'-choice';trigger.className='mentor-choice-trigger';
  trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
  const label=root.querySelector(`label[for="${select.id}"]`);if(label){label.addEventListener('click',e=>{e.preventDefault();trigger.focus();});label.id=select.id+'-label';trigger.setAttribute('aria-labelledby',label.id+' '+trigger.id+'-value');}
  const list=document.createElement('div');list.id=select.id+'-options';list.className='mentor-choice-options';list.setAttribute('role','listbox');list.setAttribute('aria-label',label?.textContent||'Выбор');list.hidden=true;
  trigger.setAttribute('aria-controls',list.id);
  select.before(wrap);wrap.append(select,trigger,list);select.classList.add('mentor-native-choice');select.tabIndex=-1;select.setAttribute('aria-hidden','true');
  let cursor=select.selectedIndex;
  function close(){list.hidden=true;trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant');}
  function mark(){[...list.children].forEach((el,i)=>el.classList.toggle('is-cursor',i===cursor));if(!list.hidden&&list.children[cursor])trigger.setAttribute('aria-activedescendant',list.children[cursor].id);}
  function refresh(){
   wrap.hidden=select.hidden;trigger.disabled=select.disabled;
   const value=document.createElement('span');value.id=trigger.id+'-value';value.textContent=select.selectedOptions[0]?.textContent||'Выберите…';trigger.replaceChildren(value);trigger.insertAdjacentHTML('beforeend',arrow);
   list.replaceChildren();[...select.options].forEach((option,i)=>{const item=document.createElement('button');item.type='button';item.tabIndex=-1;item.id=select.id+'-option-'+i;item.setAttribute('role','option');item.setAttribute('aria-selected',String(option.selected));item.disabled=option.disabled;item.textContent=option.textContent;item.onclick=()=>choose(i);list.append(item);});
   cursor=select.selectedIndex;mark();if(wrap.hidden)close();
  }
  function choose(index){const option=select.options[index];if(!option||option.disabled)return;select.value=option.value;close();refresh();select.dispatchEvent(new Event('change',{bubbles:true}));trigger.focus();}
  function open(){
   menus.forEach(m=>m.close());refresh();list.hidden=false;list.style.maxHeight='';
   const field=trigger.getBoundingClientRect(),body=root.querySelector('.mentor-body').getBoundingClientRect();
   const below=Math.max(0,body.bottom-field.bottom-8),above=Math.max(0,field.top-body.top-8),up=below<Math.min(230,list.scrollHeight)&&above>below;
   wrap.classList.toggle('opens-up',up);list.style.maxHeight=Math.min(230,Math.max(90,up?above:below))+'px';
   trigger.setAttribute('aria-expanded','true');mark();
  }
  trigger.onclick=()=>list.hidden?open():close();
  trigger.onkeydown=e=>{
   if(e.key==='Escape'&&!list.hidden){e.preventDefault();e.stopPropagation();close();return;}
   if(e.key==='Tab'){close();return;}
   if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
    e.preventDefault();if(list.hidden)open();else cursor=e.key==='Home'?0:e.key==='End'?select.options.length-1:Math.max(0,Math.min(select.options.length-1,cursor+(e.key==='ArrowDown'?1:-1)));mark();list.children[cursor]?.scrollIntoView({block:'nearest'});
   }else if((e.key==='Enter'||e.key===' ')&&!list.hidden){e.preventDefault();choose(cursor);}
  };
  select.addEventListener('change',refresh);
  new MutationObserver(refresh).observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','disabled']});
  menus.push({wrap,close,refresh});refresh();
 }
 document.addEventListener('pointerdown',e=>menus.forEach(m=>{if(!m.wrap.contains(e.target))m.close();}));
 document.addEventListener('point:routechange',()=>menus.forEach(m=>{m.close();m.refresh();}));
 root.querySelector('details').addEventListener('toggle',()=>{if(!root.querySelector('details').open)menus.forEach(m=>m.close());});
 return ()=>menus.forEach(m=>m.refresh());
}
