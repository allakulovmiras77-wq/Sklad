// LT Call: WebRTC 1:1 signaling via authenticated Firebase Functions.
// SDP / ICE are ephemeral; no recordings. Media tracks stop on end/sign-out.
import {t} from './team-i18n.js?v=14.5';
const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={phone:'<path d="M5 3h4l2 5-3 2c1.6 3.2 3.2 4.8 6.5 6.4l2-3 4.5 2V20c0 1-1 1.8-2 1.7C9.5 20.5 3.5 14.5 2.4 5 2.3 4 3 3 5 3Z"/>',video:'<rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3"/>',mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/>',off:'<path d="M4 15c5-5 11-5 16 0l1 4h-6l-1-3h-4l-1 3H3Z"/>',screen:'<rect x="2" y="3" width="20" height="14" rx="3"/><path d="M8 21h8m-4-4v4"/>',flip:'<path d="M5 12a7 7 0 0 1 12-5l2 2M19 5v4h-4M19 12a7 7 0 0 1-12 5l-2-2M5 19v-4h4"/>',headphones:'<path d="M4 14V11a8 8 0 0 1 16 0v3"/><rect x="3" y="12" width="5" height="8" rx="2"/><rect x="16" y="12" width="5" height="8" rx="2"/>'};
export const callIcon=n=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[n]||icons.phone)+'</svg>';
const duration=s=>{s=Math.max(0,Math.floor(s));return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':').replace(/^00:/,'')};
const finishText=c=>({declined:'Звонок отклонён',missed:'Пропущенный звонок',cancelled:'Звонок отменён',ended:'Звонок завершён'}[c.status]||'Звонок завершён');
let env=null, inboxOff=null, session=null, audioCtx=null, ringTimer=null, generation=0, outgoing=false;
const get=sel=>document.querySelector(sel), active=s=>session===s&&!s.ending;
export function ordinaryCallBusy(){return !!session||outgoing}
export function callBusy(){return ordinaryCallBusy()||!!document.querySelector('#ltConference[open]')}
function unlockAudio(){try{audioCtx ||= new (window.AudioContext||window.webkitAudioContext)();if(audioCtx.state==='suspended')audioCtx.resume().catch(()=>{})}catch{}}
document.addEventListener('pointerdown',unlockAudio,{passive:true});document.addEventListener('keydown',unlockAudio);
function beep(){try{if(!audioCtx||audioCtx.state!=='running')return;for(let i=0;i<2;i++){const o=audioCtx.createOscillator(),g=audioCtx.createGain(),now=audioCtx.currentTime+i*.22;o.frequency.value=530+i*100;o.type='sine';g.gain.setValueAtTime(.001,now);g.gain.exponentialRampToValueAtTime(.28,now+.025);g.gain.exponentialRampToValueAtTime(.001,now+.18);o.connect(g);g.connect(audioCtx.destination);o.start(now);o.stop(now+.2)}}catch{}}
function ringing(on){clearInterval(ringTimer);ringTimer=null;if(on){beep();ringTimer=setInterval(beep,2400);navigator.vibrate?.([150,120,150])}}
function button(label,act,ico,cls=''){return '<button type="button" class="call-control '+cls+'" data-call="'+act+'" title="'+safe(t(label))+'" aria-label="'+safe(t(label))+'">'+callIcon(ico)+'<small>'+safe(t(label))+'</small></button>'}
function view(s){if(!active(s))return;
 let d=get('#ltCall');if(!d){d=document.createElement('dialog');d.id='ltCall';d.className='lt-call';document.body.append(d);d.addEventListener('cancel',e=>{e.preventDefault();if(session)endCall('end')});d.addEventListener('click',e=>{const a=e.target.closest('[data-call]')?.dataset.call;if(a)handle(a)});d.showModal()}
 const phase=s.phase,video=s.mode==='video',incoming=phase==='incoming',ongoing=['connecting','connected','reconnecting'].includes(phase);
 if(d.dataset.phase!==phase||d.dataset.id!==s.id){d.dataset.phase=phase;d.dataset.id=s.id;d.innerHTML='<div class="call-top"><span class="call-brand">LT СВЯЗЬ</span><span id="callSecurity">'+safe(t(video?'Видеозвонок':'Аудиозвонок'))+'</span></div><div class="call-main '+(video&&ongoing?'video-mode':'')+'"><div id="callIdentity"><div class="call-avatar">'+safe(s.name.split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()||'LT')+'</div><strong class="call-name user-text">'+safe(s.name)+'</strong></div><video id="callRemote" autoplay playsinline '+(video?'':'class="call-audio"')+'></video><video id="callLocal" autoplay muted playsinline '+(video&&ongoing?'':'hidden')+'></video><p id="callPhase" role="status"></p><p id="callNote"></p><button id="callPlay" data-call="play" hidden>'+safe(t('Включить звук'))+'</button></div><div class="call-controls">'+(incoming?button('Отклонить','decline','off','danger')+button('Принять','accept',video?'video':'phone','accept'):ongoing?button('Микрофон','mute','mic')+(video?button('Камера','camera','video')+button('Сменить камеру','flip','flip')+button('Экран','screen','screen'):'')+button('Завершить','end','off','danger'):button('Отмена','end','off','danger'))+'</div>';
  const r=d.querySelector('#callRemote'),l=d.querySelector('#callLocal');if(s.remote?.getTracks().length)r.srcObject=s.remote;if(s.local)l.srcObject=s.local;if(s.remote?.getTracks().length)r.play().catch(()=>{const b=get('#callPlay');if(b)b.hidden=false})
 }
 update(s)
}
function update(s){if(!active(s))return;const d=get('#ltCall');if(!d)return;const phase={starting:'Подготовка звонка…',dialing:'Ожидание ответа…',incoming:'Входящий звонок',connecting:'Соединение…',connected:duration((Date.now()-(s.connectedAt||Date.now()))/1000),reconnecting:'Восстанавливаем связь…'}[s.phase]||'Соединение…';get('#callPhase').textContent=t(phase);get('#callNote').textContent=s.note?t(s.note):'';
 for(const [a,on] of [['mute',s.muted],['camera',s.cameraOff],['screen',!!s.screen]]){const b=d.querySelector('[data-call="'+a+'"]');if(b){b.classList.toggle('is-off',on);b.setAttribute('aria-pressed',String(!!on))}}
 const mic=d.querySelector('[data-call=mute]');if(mic)mic.disabled=!!s.noMic;
 const cam=d.querySelector('[data-call=camera]');if(cam)cam.disabled=!!s.noCam;
 const flip=d.querySelector('[data-call=flip]');if(flip)flip.disabled=!!s.noCam||!!s.screen||s.cameraOff||!!s.switching;const screen=d.querySelector('[data-call=screen]');if(screen){screen.hidden=!navigator.mediaDevices?.getDisplayMedia;screen.disabled=!!s.noCam}
 const rv=get('#callRemote');if(rv)rv.classList.toggle('has-video',s.remote?.getVideoTracks().some(x=>x.readyState==='live'&&!x.muted)===true)
}
function setPhase(s,p){if(!active(s))return;s.phase=p;view(s)}
function stopTracks(stream){stream?.getTracks().forEach(x=>{try{x.stop()}catch{}})}
function cleanup(s){if(!s)return;s.ending=true;ringing(false);clearTimeout(s.timeout);clearTimeout(s.flushTimer);clearTimeout(s.disconnectTimer);clearInterval(s.tick);clearInterval(s.heartbeat);for(const off of s.offs||[])try{off()}catch{};try{s.pc?.close()}catch{};stopTracks(s.local);stopTracks(s.screen);stopTracks(s.remote);if(session===s){session=null;const d=get('#ltCall');if(d){d.close();d.remove()}}}
async function endCall(reason='end',note=''){const s=session;if(!s)return;const id=s.id,created=s.created;cleanup(s);if(created)try{await env?.action('callEnd',{callId:id,reason})}catch{}if(note)env?.notify(t(note))}
function startClock(s){clearInterval(s.tick);s.tick=setInterval(()=>update(s),1000)}
function heart(s){if(!active(s)||!s.created||!s.accepted)return;if(s.heartBusy)return;s.heartBusy=true;env.action('callTouch',{callId:s.id,connected:s.pc?.connectionState==='connected'}).catch(e=>{if(active(s)&&/failed-precondition|permission-denied|unauthenticated/.test(String(e.code)))endCall('end','Соединение потеряно')}).finally(()=>s.heartBusy=false)}
function maintain(s){if(s.heartbeat)return;s.heartbeat=setInterval(()=>heart(s),25000);heart(s)}
function sendIce(s){if(!active(s)||!s.created||s.flushing||!s.ice.length)return;s.flushing=true;const batch=s.ice.slice(0,12);env.action('callIce',{callId:s.id,items:batch}).then(()=>{if(active(s))s.ice.splice(0,batch.length)}).catch(e=>{if(active(s)&&/permission-denied|failed-precondition/.test(String(e.code)))endCall('end','Соединение потеряно')}).finally(()=>{s.flushing=false;if(active(s)&&s.ice.length)s.flushTimer=setTimeout(()=>sendIce(s),500)})}
async function drain(s){if(!active(s)||!s.pc?.remoteDescription||s.draining)return;s.draining=true;try{while(s.remoteIce.length&&active(s)){const item=s.remoteIce.shift();try{await s.pc.addIceCandidate(item)}catch(e){console.warn('LT ICE candidate ignored',e.name)}}}finally{s.draining=false}}
// Independent device requests: a missing webcam must not abort microphone access.
export function mediaDeviceMessage(error,kind){
 const item=kind==='video'?'Камера':'Микрофон',name=String(error?.name||''),message=String(error?.message||'');
 if(/NotFoundError|DevicesNotFoundError|OverconstrainedError|ConstraintNotSatisfiedError/.test(name)||/requested device not found|no (?:audio|video) input/i.test(message))return item+' не найден(а). Подключите устройство или проверьте его в настройках системы.';
 if(/NotAllowedError|PermissionDeniedError|SecurityError/.test(name))return item+': доступ запрещён. Разрешите его в настройках сайта и системы.';
 if(/NotReadableError|TrackStartError|AbortError/.test(name))return item+' недоступен(на). Закройте другие приложения, использующие устройство, и попробуйте снова.';
 return item+' недоступен(на). Проверьте подключение и разрешения.';
}
const deviceConstraints=kind=>kind==='audio'?{echoCancellation:{ideal:true},noiseSuppression:{ideal:true}}:{facingMode:{ideal:'user'},width:{ideal:960},height:{ideal:540},frameRate:{ideal:24,max:30}};
async function acquireDevice(s,kind){
 const media=navigator.mediaDevices,request=constraint=>media.getUserMedia({audio:kind==='audio'?constraint:false,video:kind==='video'?constraint:false});
 let stream;
 try{
  try{stream=await request(deviceConstraints(kind))}
  catch(e){
   if(!active(s))return {cancelled:true};
   // Retry without device, facing-mode, resolution or processing constraints.
   if(!/NotFoundError|DevicesNotFoundError|OverconstrainedError|ConstraintNotSatisfiedError|NotReadableError|AbortError|TrackStartError/.test(String(e?.name))&&!/requested device not found/i.test(String(e?.message)))throw e;
   stream=await request(true);
  }
  if(!active(s)){stopTracks(stream);return {cancelled:true}}
  const track=stream.getTracks().find(x=>x.kind===kind&&x.readyState!=='ended');
  if(!track){stopTracks(stream);return {error:mediaDeviceMessage({name:'NotFoundError'},kind)}}
  for(const x of stream.getTracks())if(x!==track)x.stop();
  return {track};
 }catch(e){stopTracks(stream);return {error:mediaDeviceMessage(e,kind)}}
}
async function prepareLocal(s){
 const local=s.local=new MediaStream();
 const mic=await acquireDevice(s,'audio');
 if(!active(s)||mic.cancelled){mic.track?.stop();return null}
 if(mic.track)local.addTrack(mic.track);
 const cam=s.mode==='video'?await acquireDevice(s,'video'):null;
 if(!active(s)||cam?.cancelled){cam?.track?.stop();return null}
 if(cam?.track)local.addTrack(cam.track);
 s.noMic=!mic.track;s.noCam=s.mode==='video'&&!cam?.track;
 s.muted=s.noMic;s.cameraOff=s.noCam;
 const notes=[mic.error,cam?.error].filter(Boolean);
 if(s.noMic){
  s.note=notes.join(' ');
  // No silent degradation: the user explicitly accepts a call where others cannot hear them.
  if(!window.confirm(s.note+'\n\nПродолжить без микрофона? Вы сможете слушать собеседника, но он не услышит вас.'))throw Error('Звонок не начат: микрофон недоступен.');
  s.note='Без микрофона: собеседник вас не слышит.'+(s.noCam?' Камера также недоступна.':'');
 }else if(s.noCam){
  s.note=cam.error+' Звонок продолжится без вашей камеры.';
 }
 return local;
}
function attachLocalMedia(pc,s,local){
 for(const track of local.getTracks())pc.addTrack(track,local);
 // Keep receive media even if this participant has no matching capture device.
 if(s.noMic)pc.addTransceiver('audio',{direction:'recvonly'});
 if(s.noCam)pc.addTransceiver('video',{direction:'recvonly'});
}
async function preparePeer(s){
 if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error(t('Звонки не поддерживаются этим браузером'));
 const {iceServers,relayConfigured}=await env.action('callConfig');if(!active(s))return;
 const local=await prepareLocal(s);if(!active(s)||!local){stopTracks(local);return}
 s.facing=local.getVideoTracks()[0]?.getSettings().facingMode||'user';s.relayConfigured=relayConfigured;const pc=s.pc=new RTCPeerConnection({iceServers});s.remote=new MediaStream();
 attachLocalMedia(pc,s,local);update(s);
 pc.onicecandidate=e=>{if(!active(s)||!e.candidate?.candidate)return;s.ice.push({key:crypto.randomUUID(),value:e.candidate.toJSON()});clearTimeout(s.flushTimer);s.flushTimer=setTimeout(()=>sendIce(s),180)};
 pc.ontrack=e=>{if(!active(s))return;if(!s.remote.getTracks().some(x=>x.id===e.track.id))s.remote.addTrack(e.track);const el=get('#callRemote');if(el){el.srcObject=s.remote;el.play().catch(()=>{const b=get('#callPlay');if(b)b.hidden=false})}e.track.onmute=e.track.onunmute=()=>update(s);update(s)};
 pc.onconnectionstatechange=()=>{if(!active(s))return;const state=pc.connectionState;if(state==='connected'){clearTimeout(s.disconnectTimer);ringing(false);s.connectedAt ||= Date.now();setPhase(s,'connected');heart(s)}else if(state==='disconnected'){setPhase(s,'reconnecting');clearTimeout(s.disconnectTimer);s.disconnectTimer=setTimeout(()=>{if(active(s)&&pc.connectionState==='disconnected')endCall('end','Соединение потеряно')},14000)}else if(state==='failed')endCall('end',s.relayConfigured?'Не удалось соединить звонок':'Не удалось соединить звонок. Может потребоваться TURN-сервер.')};
 return pc
}
function makeSession(id,name,mode,phase){return {id,name,mode,phase,offs:[],ice:[],remoteIce:[],seenIce:new Set(),created:false,accepted:false,ending:false}}
// Fallback polls are active only if realtime signaling fails. They stop immediately
// on end/sign-out. No access rules are widened, and temporary network errors retry.
function pollSignal(read,receive,fail,interval,valid){
 let stopped=false,timer=null,failures=0;
 const stop=()=>{stopped=true;clearTimeout(timer)};
 async function run(){
  if(stopped||!valid())return;
  try{const value=await read();if(stopped||!valid())return;failures=0;await receive(value)}
  catch(e){if(stopped||!valid())return;failures++;const code=String(e?.code||'');
   if(/permission-denied|unauthenticated|invalid-argument|not-found|unimplemented/.test(code)||failures>=5){stop();fail(e);return}}
  if(!stopped&&valid())timer=setTimeout(run,failures?Math.min(10000,interval*2**Math.min(failures,3)):interval);
 }
 run();return stop;
}
function signalError(e){
 const code=String(e?.code||'');
 if(/invalid-argument|not-found|unimplemented/.test(code))return 'Обновите сервер звонков и перезагрузите приложение';
 if(/permission-denied|unauthenticated/.test(code))return 'Нет доступа к звонку. Войдите снова или обратитесь к администратору';
 return 'Соединение потеряно';
}
function listen(s){
 if(s.listening||!active(s))return;s.listening=true;
 const E=env,g=generation,valid=()=>active(s)&&env===E&&g===generation;
 const readCall=async c=>{
  if(!valid()||!c)return;
  if(!['ringing','accepted'].includes(c.status)){const note=finishText(c);cleanup(s);E.notify(t(note));return}
  s.doc=c;s.created=true;sendIce(s);
  if(c.status==='accepted'){
   if(s.phase==='incoming'&&!s.accepting){cleanup(s);E.notify(t('Звонок принят на другом устройстве'));return}
   s.accepted=true;clearTimeout(s.timeout);ringing(false);maintain(s);
   if(s.phase==='dialing'||s.phase==='starting')setPhase(s,'connecting');
   if(s.caller&&c.answer&&s.pc&&!s.pc.remoteDescription&&!s.applying){s.applying=true;try{await s.pc.setRemoteDescription(c.answer);await drain(s)}catch(e){if(valid())endCall('end','Не удалось соединить звонок')}finally{s.applying=false}}
  }
 };
 const readIce=items=>{if(!valid())return;for(const x of items||[]){if(x.from===E.uid||s.seenIce.has(x.id))continue;s.seenIce.add(x.id);s.remoteIce.push({candidate:x.candidate,sdpMid:x.sdpMid,sdpMLineIndex:x.sdpMLineIndex,...(x.usernameFragment?{usernameFragment:x.usernameFragment}:{})})}drain(s)};
 let fallback=false,rt=[],stopPoll=null;
 const stopRT=()=>{for(const off of rt.splice(0))try{off()}catch{}};
 const useFallback=e=>{
  if(fallback||!valid())return;fallback=true;stopRT();console.warn('LT call realtime fallback:',e?.code||'unavailable');
  stopPoll=pollSignal(()=>E.action('callStateRead',{callId:s.id}),async v=>{await readCall(v.call);readIce(v.ice)},e=>{if(valid())endCall('end',signalError(e))},1600,valid);
 };
 s.offs.push(()=>{stopRT();stopPoll?.()});
 try{rt.push(E.watchCall(s.id,readCall,useFallback));if(!fallback)rt.push(E.watchIce(s.id,readIce,useFallback));if(fallback)stopRT()}catch(e){useFallback(e)}
}
async function incoming(id){
 if(!env||callBusy())return;const E=env,g=generation;let c;
 try{c=await E.getCall(id)}catch(e){}
 if(!c){try{c=(await E.action('callStateRead',{callId:id})).call}catch(err){console.warn('LT incoming call:',err?.code||'unavailable');return}}
 if(g!==generation||callBusy()||!c||c.status!=='ringing'||c.callee!==E.uid||c.expiresAt<=Date.now())return;
 const s=session=makeSession(id,c.callerName||E.name(c.caller),c.mode,'incoming');s.doc=c;s.created=true;s.caller=false;view(s);ringing(true);listen(s);s.timeout=setTimeout(()=>{if(active(s)&&!s.accepted){cleanup(s);E.notify(t('Пропущенный звонок'))}},Math.max(1000,c.expiresAt-Date.now()+1200))
}
export function refreshCallInbox(){
 if(!env||inboxOff)return;
 const E=env,g=generation,valid=()=>env===E&&g===generation;
 const receive=v=>{if(valid()&&v?.callId&&v.kind!=='conference'&&!callBusy()&&v.expiresAt>Date.now())incoming(v.callId)};
 let rtOff=null,stopPoll=null,stopped=false,usingFallback=false;
 const stop=()=>{stopped=true;rtOff?.();stopPoll?.()};
 inboxOff=stop;
 const fallback=e=>{if(stopped||usingFallback||!valid())return;usingFallback=true;rtOff?.();console.warn('LT call inbox realtime fallback:',e?.code||'unavailable');
  stopPoll=pollSignal(()=>E.action('callInboxRead'),v=>receive(v.inbox),err=>{if(!valid()||stopped)return;console.warn('LT call inbox:',err?.code||'unavailable');stop();if(inboxOff===stop)inboxOff=null},8000,()=>!stopped&&valid())};
 try{rtOff=E.watchInbox(E.uid,receive,fallback);if(usingFallback)rtOff?.()}catch(e){fallback(e)}
}
export function initCalls(options){
 disconnectCalls();env=options;refreshCallInbox();
}
export function disconnectCalls(){generation++;inboxOff?.();inboxOff=null;if(session)cleanup(session);outgoing=false;env=null}
export async function startCall({chatId,peerUid,name,source='hub',mode='audio'}){
 if(!env||callBusy())return env?.notify(t('Уже есть активный звонок'));if(!env.canStart())return;unlockAudio();const E=env,g=generation;outgoing=true;const s=session=makeSession(crypto.randomUUID(),name,mode,'starting');s.caller=true;view(s);
 try{await E.action('beat');if(!active(s)||g!==generation)return;refreshCallInbox();const pc=await preparePeer(s);if(!active(s)||g!==generation||!pc)return;
  const offer=await pc.createOffer();await pc.setLocalDescription(offer);if(!active(s))return;
  const result=await E.action('callCreate',{callId:s.id,chatId,peerUid,source,mode,offer:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});if(!active(s)){E.action('callEnd',{callId:result.callId}).catch(()=>{});return}
  s.created=true;setPhase(s,'dialing');ringing(true);listen(s);sendIce(s);s.timeout=setTimeout(()=>{if(active(s)&&!s.accepted)endCall('timeout','Нет ответа')},47000);startClock(s)
 }catch(e){if(active(s)){cleanup(s);E.notify(t(e.message||'Не удалось начать звонок'))}}finally{outgoing=false}
}
async function accept(s){if(!active(s)||s.accepting)return;if(!env.canStart())return;s.accepting=true;unlockAudio();ringing(false);setPhase(s,'connecting');
 try{await env.action('beat');if(!active(s))return;refreshCallInbox();const pc=await preparePeer(s);if(!active(s)||!pc)return;await pc.setRemoteDescription(s.doc.offer);await drain(s);const answer=await pc.createAnswer();await pc.setLocalDescription(answer);if(!active(s))return;await env.action('callAccept',{callId:s.id,answer:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});if(!active(s))return;s.accepted=true;clearTimeout(s.timeout);sendIce(s);maintain(s);startClock(s)}
 catch(e){if(active(s)){const claimed=/already|другом устройстве|уже принят/i.test(String(e.message));if(claimed){cleanup(s);env.notify(t('Звонок принят на другом устройстве'))}else endCall('end',e.message||'Не удалось соединить звонок')}}
}
async function restoreVideo(s){if(!s.screen)return;const screen=s.screen;s.screen=null;stopTracks(screen);const track=s.local.getVideoTracks()[0];if(track){track.enabled=!s.cameraOff;await s.pc.getSenders().find(x=>x.track?.kind==='video')?.replaceTrack(track);get('#callLocal').srcObject=s.local}update(s)}
async function handle(a){const s=session;if(!active(s))return;try{
 if(a==='accept')return await accept(s);if(a==='end'||a==='decline')return await endCall(a==='decline'?'declined':'end');
 if(a==='play'){await get('#callRemote').play();get('#callPlay').hidden=true;return}
 if(a==='mute'&&!s.noMic){s.muted=!s.muted;s.local?.getAudioTracks().forEach(x=>x.enabled=!s.muted)}
 if(a==='camera'&&!s.noCam){s.cameraOff=!s.cameraOff;s.local?.getVideoTracks().forEach(x=>x.enabled=!s.cameraOff);if(s.screen)await restoreVideo(s)}
 if(a==='flip'&&!s.screen&&!s.cameraOff&&!s.switching){
  const old=s.local?.getVideoTracks()[0],sender=s.pc?.getSenders().find(x=>x.track?.kind==='video');if(!old||!sender)return;
  s.switching=true;update(s);const before=s.facing||old.getSettings().facingMode||'user',target=before==='environment'?'user':'environment',oldId=old.getSettings().deviceId;
  let stream=null,released=false;
  const acquire=async facing=>navigator.mediaDevices.getUserMedia({video:{facingMode:{exact:facing},width:{ideal:960},height:{ideal:540}},audio:false});
  try{
   try{stream=await acquire(target)}catch(first){
    if(!active(s))return;
    // Mobile cameras often cannot be opened together. Release the old camera, then retry.
    if(/NotReadableError|AbortError|TrackStartError/.test(first.name)){old.stop();released=true;stream=await acquire(target)}
    else{const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId&&d.deviceId!==oldId);if(!devices.length)throw first;try{stream=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:devices[0].deviceId}},audio:false})}catch(e){if(!/NotReadableError|AbortError|TrackStartError/.test(e.name))throw e;old.stop();released=true;stream=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:devices[0].deviceId}},audio:false})}}
   }
   if(!active(s)){stopTracks(stream);return}
   const track=stream.getVideoTracks()[0];if(!track)throw Error('Камера недоступна');if(oldId&&track.getSettings().deviceId===oldId)throw Error('Вторая камера недоступна');
   track.enabled=!s.cameraOff;await sender.replaceTrack(track);if(!active(s)){stopTracks(stream);return}
   s.local.removeTrack(old);old.stop();s.local.addTrack(track);s.facing=track.getSettings().facingMode||target;const el=get('#callLocal');if(el)el.srcObject=s.local;s.note='';
  }catch(error){stopTracks(stream);if(active(s)&&released){try{const restore=await navigator.mediaDevices.getUserMedia({video:oldId?{deviceId:{exact:oldId}}:{facingMode:{ideal:before}},audio:false});if(!active(s)){stopTracks(restore);return}const track=restore.getVideoTracks()[0];try{await sender.replaceTrack(track)}catch(e){stopTracks(restore);throw e}s.local.removeTrack(old);s.local.addTrack(track);const el=get('#callLocal');if(el)el.srcObject=s.local}catch{ s.cameraOff=true }}
   if(active(s))s.note='Не удалось переключить камеру. '+mediaDeviceMessage(error,'video');
  }finally{s.switching=false;if(active(s))update(s)}
 }
 if(a==='screen'&&!s.noCam){if(s.screen){await restoreVideo(s)}else{const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});if(!active(s)){stopTracks(stream);return}const track=stream.getVideoTracks()[0],sender=s.pc.getSenders().find(x=>x.track?.kind==='video');if(!sender){stopTracks(stream);return}try{await sender.replaceTrack(track)}catch(e){stopTracks(stream);throw e}s.screen=stream;get('#callLocal').srcObject=stream;track.onended=()=>{if(active(s)&&s.screen===stream)restoreVideo(s).catch(()=>{})}}}
 update(s)
 }catch(e){if(active(s)){s.note=['NotFoundError','OverconstrainedError','NotReadableError','NotAllowedError','AbortError'].includes(e?.name)?mediaDeviceMessage(e,'video'):(e.message||'Не удалось выполнить действие');update(s)}}}
window.addEventListener('pagehide',()=>{if(session){const s=session;if(s.created&&s.phase!=='incoming')env?.action('callEnd',{callId:s.id}).catch(()=>{});cleanup(s)}});
