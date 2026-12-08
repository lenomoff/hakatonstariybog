// INTEGRATION: meeting-voice — WebRTC with same-origin HTTPS audio fallback.
import {createVoiceRelay} from './voice-relay.mjs';
export function mountMeetingVoice(host,{api,valid}){
 host.innerHTML=`<section class="voice-room" aria-labelledby="voice-title"><div class="section-title"><h2 id="voice-title">Голосовой разговор</h2><span id="voice-count" class="quiet"></span></div><p id="voice-status" role="status">Войдите, чтобы обсуждать доску голосом.</p><div class="voice-actions"><button id="voice-join" type="button" class="button primary">Войти в разговор</button><button id="voice-mic" type="button" class="button secondary" aria-pressed="false" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg><span>Включить микрофон</span></button><button id="voice-leave" type="button" class="button secondary" hidden>Выйти</button><button id="voice-listen" type="button" class="button secondary" hidden>Включить звук</button></div><ul id="voice-members" class="voice-members" aria-label="Участники разговора"></ul><p class="voice-hint">Только участники проекта. При входе микрофон выключен.</p><div id="voice-audio" hidden></div></section>`;
 const $=s=>host.querySelector(s),joinButton=$('#voice-join'),mic=$('#voice-mic'),exit=$('#voice-leave'),listen=$('#voice-listen');
 let generation=0,disposed=false,joining=false,session=null,stream=null,context=null,timer,frame,roster=[],cursor=0,muted=true;
 const links=new Map(),meters=new Map(),rows=new Map();
 let relay=null,relaying=false,relayStarting=false,audioCursor=0,audioBusy=false,failures=0;
 const heard=new Map();
 const alive=n=>!disposed&&valid()&&session&&n===generation;
 const status=text=>{$('#voice-status').textContent=text;};
 const audioState=()=>{if(session&&context&&['suspended','interrupted'].includes(context.state)){for(const peer of roster)relay?.stopPeer(peer.peer_id);listen.hidden=false;status('Телефон приостановил звук. Нажмите «Включить звук».');}};
 const stateUI=()=>{joinButton.hidden=!!session;joinButton.disabled=joining;joinButton.textContent=joining?'Подключаемся…':'Войти в разговор';exit.hidden=!session&&!joining;mic.hidden=!session;mic.setAttribute('aria-pressed',String(!muted));mic.querySelector('span').textContent=muted?'Включить микрофон':'Выключить микрофон';};
 function meter(id,media){
  if(!context||meters.has(id))return;
  const source=context.createMediaStreamSource(media),analyser=context.createAnalyser();analyser.fftSize=256;source.connect(analyser);
  meters.set(id,{source,analyser,data:new Uint8Array(256)});
 }
 function closePeer(id){const link=links.get(id);if(link){link.pc.onicecandidate=null;link.pc.ontrack=null;link.pc.close();link.audio.srcObject=null;link.audio.remove();links.delete(id);}const m=meters.get(id);if(m){m.source.disconnect();m.analyser.disconnect();meters.delete(id);}}
 function draw(){
  const ids=new Set(roster.map(p=>p.peer_id));
  for(const [id,row] of rows)if(!ids.has(id)){row.remove();rows.delete(id);}
  for(const peer of roster){
   let row=rows.get(peer.peer_id);
   if(!row){row=document.createElement('li');row.dataset.peerId=peer.peer_id;const name=document.createElement('strong'),label=document.createElement('span');row.append(name,label);rows.set(peer.peer_id,row);$('#voice-members').append(row);}
   row.querySelector('strong').textContent=peer.name+(peer.peer_id===session?.peer_id?' · Вы':'');
   const connected=links.get(peer.peer_id)?.pc.connectionState;
   row.querySelector('span').textContent=peer.muted?'Микрофон выключен':peer.peer_id===session?.peer_id?'Микрофон включён':relaying?'Звук через сервер':connected==='connected'?'На связи':'Соединяемся…';
   row.classList.toggle('is-muted',peer.muted);
  }
  $('#voice-count').textContent=roster.length?`${roster.length} / 7`:'';
 }
 function speaking(n){
  if(!alive(n))return;
  for(const [id,m] of meters){m.analyser.getByteTimeDomainData(m.data);const rms=Math.sqrt(m.data.reduce((sum,v)=>sum+((v-128)/128)**2,0)/m.data.length);rows.get(id)?.classList.toggle('is-speaking',!roster.find(p=>p.peer_id===id)?.muted&&rms>.02);}
  if(relaying)for(const peer of roster)if(peer.peer_id!==session.peer_id)rows.get(peer.peer_id)?.classList.toggle('is-speaking',!peer.muted&&Date.now()-(heard.get(peer.peer_id)||0)<450);
  frame=setTimeout(()=>speaking(n),150);
 }
 function leave(message='Вы вышли из разговора.'){
  ++generation;joining=false;const old=session;session=null;clearTimeout(timer);clearTimeout(frame);
  stream?.getTracks().forEach(t=>t.stop());stream=null;
  relay?.stop();relay=null;relaying=false;relayStarting=false;audioBusy=false;audioCursor=0;failures=0;heard.clear();
  for(const id of [...links.keys()])closePeer(id);
  for(const m of meters.values()){m.source.disconnect();m.analyser.disconnect();}meters.clear();
  if(context)context.onstatechange=null;context?.close().catch(()=>{});context=null;roster=[];cursor=0;muted=true;listen.hidden=true;draw();stateUI();status(message);
  if(old)api('/voice/'+old.peer_id,{method:'DELETE'}).catch(()=>{});
 }
 async function send(to,data,n){if(alive(n))await api('/voice/'+session.peer_id+'/signals',{method:'POST',body:{to,...data}});}
 async function startRelay(n,request=true){
  if(!alive(n)||relaying||relayStarting)return;relayStarting=true;status('Переключаем звук через сервер…');
  try{
   if(request)await api('/voice/'+session.peer_id+'/relay',{method:'POST',body:{}});if(!alive(n))return;
   for(const id of [...links.keys()])closePeer(id);
   relaying=true;
   relay=createVoiceRelay(context,stream,pcm=>{
    if(!alive(n)||muted||audioBusy)return;audioBusy=true;
    api('/voice/'+session.peer_id+'/audio',{method:'POST',body:{pcm}}).catch(()=>{if(alive(n)&&!muted)status('Задержка передачи звука. Проверяем соединение…');}).finally(()=>{if(n===generation)audioBusy=false;});
   },id=>heard.set(id,Date.now()));
   await relay.ready;if(alive(n)){draw();status('Звук через сервер. '+(muted?'Микрофон выключен.':'Микрофон включён.'));}
  }catch{if(alive(n))leave('Не удалось включить резервный звук. Обновите страницу и войдите снова.');}
  finally{if(n===generation)relayStarting=false;}
 }
 function problem(n){if(alive(n))startRelay(n);}
 function peerConnection(id,n){
  if(links.has(id))return links.get(id);
  const pc=new RTCPeerConnection({iceServers:session.ice_servers}),audio=document.createElement('audio');audio.autoplay=true;audio.playsInline=true;$('#voice-audio').append(audio);
  const link={pc,audio,pending:[],started:Date.now(),disconnected:null};links.set(id,link);stream.getTracks().forEach(t=>pc.addTrack(t,stream));
  pc.onicecandidate=e=>{if(e.candidate)send(id,{type:'candidate',candidate:e.candidate.toJSON()},n).catch(()=>problem(n));};
  pc.onconnectionstatechange=()=>{if(alive(n)){draw();link.disconnected=pc.connectionState==='disconnected'?Date.now():null;if(pc.connectionState==='failed')problem(n);}};
  pc.ontrack=e=>{if(!alive(n))return;const media=e.streams[0]||new MediaStream([e.track]);audio.srcObject=media;meter(id,media);audio.play().catch(()=>{if(alive(n))listen.hidden=false;});};
  return link;
 }
 async function offer(id,n){
  const link=peerConnection(id,n);await link.pc.setLocalDescription(await link.pc.createOffer());
  if(alive(n))await send(id,{type:'offer',sdp:link.pc.localDescription.sdp},n);
 }
 async function signal(message,n){
  if(!roster.some(p=>p.peer_id===message.from))return;
  const link=peerConnection(message.from,n),pc=link.pc;
  if(message.type==='candidate'){
   if(pc.remoteDescription)await pc.addIceCandidate(message.candidate);else link.pending.push(message.candidate);
   return;
  }
  if(message.type==='offer'&&message.from>session.peer_id)return;
  await pc.setRemoteDescription({type:message.type,sdp:message.sdp});
  for(const candidate of link.pending.splice(0))await pc.addIceCandidate(candidate);
  if(message.type==='offer'){await pc.setLocalDescription(await pc.createAnswer());await send(message.from,{type:'answer',sdp:pc.localDescription.sdp},n);}
 }
 async function poll(n){
  if(!alive(n))return;
  try{
   const data=await api('/voice/'+session.peer_id+'?after='+cursor+'&after_audio='+audioCursor);if(!alive(n))return;failures=0;
   if(relaying)for(const peer of roster)if(!data.peers.some(p=>p.peer_id===peer.peer_id&&!p.muted)){relay?.stopPeer(peer.peer_id);heard.delete(peer.peer_id);}
   roster=data.peers;const ids=new Set(roster.map(p=>p.peer_id));
   for(const id of links.keys())if(!ids.has(id))closePeer(id);
   if(data.relay)await startRelay(n,false);if(!alive(n))return;
   if(!relaying&&!relayStarting)for(const peer of roster)if(peer.peer_id!==session.peer_id&&!links.has(peer.peer_id)){
    peerConnection(peer.peer_id,n);if(session.peer_id<peer.peer_id)offer(peer.peer_id,n).catch(()=>problem(n));
   }
   if(!relaying)for(const message of data.signals){if(!alive(n))return;try{await signal(message,n);}catch{problem(n);}if(!alive(n))return;cursor=message.id;if(relayStarting||relaying)break;}
   if(relaying){for(const packet of data.audio||[])if(packet.id>audioCursor){if(context.state==='running'&&roster.some(p=>p.peer_id===packet.from&&!p.muted))relay?.play(packet.from,packet.pcm);audioCursor=packet.id;}}audioState();
   for(const link of links.values())if((link.pc.connectionState!=='connected'&&Date.now()-link.started>12000)||(link.disconnected&&Date.now()-link.disconnected>3000))problem(n);
   if(alive(n)){draw();timer=setTimeout(()=>poll(n),relaying?250:session.poll_ms);}
  }catch(error){if(alive(n)){if([401,403,410].includes(error.status))leave(error.message);else if(++failures>=3)leave('Сервер разговора недоступен. Войдите снова.');else{status('Проверяем связь с сервером…');timer=setTimeout(()=>poll(n),900);}}}
 }
 joinButton.onclick=async()=>{
  if(joining||session||disposed)return;
  if(!window.isSecureContext){status('Для звонка откройте сайт по HTTPS.');return;}
  if(!navigator.mediaDevices?.getUserMedia||!window.AudioContext){status('В этом браузере недоступны микрофон и звук. Откройте сайт в Safari или Chrome.');return;}
  const n=++generation;joining=true;stateUI();status('Разрешите доступ к микрофону.');
  let acquired,joined;
  try{
   context=new AudioContext();context.onstatechange=audioState;await context.resume();
   acquired=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
   acquired.getTracks().forEach(t=>t.enabled=false);
   if(disposed||!valid()||n!==generation){acquired.getTracks().forEach(t=>t.stop());return;}
   stream=acquired;joined=await api('/voice/join',{method:'POST',body:{}});
   if(disposed||!valid()||n!==generation){acquired.getTracks().forEach(t=>t.stop());api('/voice/'+joined.peer_id,{method:'DELETE'}).catch(()=>{});return;}
   session=joined;roster=joined.peers;joining=false;stateUI();draw();meter(session.peer_id,stream);status('Вы в разговоре. Микрофон выключен.');
   stream.getTracks().forEach(t=>t.addEventListener('ended',()=>{if(alive(n))leave('Микрофон отключён. Проверьте устройство и войдите снова.');}));
   speaking(n);if(joined.relay||!window.RTCPeerConnection)await startRelay(n,!joined.relay);if(alive(n))poll(n);
  }catch(e){if(n===generation&&!disposed)leave(e.name==='NotAllowedError'?'Доступ к микрофону запрещён. Разрешите его в браузере и войдите снова.':e.name==='NotFoundError'?'Микрофон не найден. Подключите устройство и повторите.':e.name==='NotReadableError'?'Микрофон занят другим приложением. Освободите его и повторите.':e.message||'Не удалось начать разговор. Повторите вход.');}
 };
 mic.onclick=async()=>{
  if(!session||mic.disabled)return;const n=generation,next=!muted;mic.disabled=true;
  if(next){muted=true;stream.getTracks().forEach(t=>t.enabled=false);}
  try{await api('/voice/'+session.peer_id,{method:'PATCH',body:{muted:next}});if(!alive(n))return;muted=next;stream.getTracks().forEach(t=>t.enabled=!muted);roster.find(p=>p.peer_id===session.peer_id).muted=muted;stateUI();draw();status(muted?'Микрофон выключен. Вы слышите команду.':'Микрофон включён. Команда вас слышит.');}
  catch{if(alive(n))leave('Не удалось переключить микрофон. Войдите снова.');}finally{mic.disabled=false;}
 };
 listen.onclick=async()=>{const n=generation;try{await context?.resume();await Promise.all([...links.values()].map(l=>l.audio.play()));if(!alive(n))return;if(context.state!=='running'){audioState();return;}listen.hidden=true;status('Звук включён. '+(muted?'Микрофон выключен.':'Микрофон включён.'));}catch{if(alive(n))status('Браузер блокирует звук. Проверьте разрешения сайта и нажмите «Включить звук» снова.');}};
 exit.onclick=()=>leave();
 const onPageHide=()=>leave();window.addEventListener('pagehide',onPageHide);
 const onVisible=()=>{if(!document.hidden)audioState();};document.addEventListener('visibilitychange',onVisible);
 return ()=>{disposed=true;window.removeEventListener('pagehide',onPageHide);document.removeEventListener('visibilitychange',onVisible);leave();};
}
