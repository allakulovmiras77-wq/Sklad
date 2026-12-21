// LT Call: WebRTC 1:1 signaling via authenticated Firebase Functions.
// SDP / ICE are ephemeral; no recordings. Media tracks stop on end/sign-out.
import {t} from './team-i18n.js?v=14';
const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={phone:'<path d="M5 3h4l2 5-3 2c1.6 3.2 3.2 4.8 6.5 6.4l2-3 4.5 2V20c0 1-1 1.8-2 1.7C9.5 20.5 3.5 14.5 2.4 5 2.3 4 3 3 5 3Z"/>',video:'<rect x="3" y="5" width="13" height="14" rx="3"/><path d="m16 10 5-3v10l-5-3"/>',mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/>',off:'<path d="M4 15c5-5 11-5 16 0l1 4h-6l-1-3h-4l-1 3H3Z"/>',screen:'<rect x="2" y="3" width="20" height="14" rx="3"/><path d="M8 21h8m-4-4v4"/>',flip:'<path d="M5 12a7 7 0 0 1 12-5l2 2M19 5v4h-4M19 12a7 7 0 0 1-12 5l-2-2M5 19v-4h4"/>',headphones:'<path d="M4 14V11a8 8 0 0 1 16 0v3"/><rect x="3" y="12" width="5" height="8" rx="2"/><rect x="16" y="12" width="5" height="8" rx="2"/>'};
export const callIcon=n=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[n]||icons.phone)+'</svg>';
const duration=s=>{s=Math.max(0,Math.floor(s));return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':').replace(/^00:/,'')};
const finishText=c=>({declined:'Звонок отклонён',missed:'Пропущенный звонок',cancelled:'Звонок отменён',ended:'Звонок завершён'}[c.status]||'Звонок завершён');
let env=null, inboxOff=null, session=null, audioCtx=null, ringTimer=null, generation=0, outgoing=false;
const get=sel=>document.querySelector(sel), active=s=>session===s&&!s.ending;
export function callBusy(){return !!session||outgoing}
function unlockAudio(){try{audioCtx ||= new (window.AudioContext||window.webkitAudioContext)();if(audioCtx.state==='suspended')audioCtx.resume().catch(()=>{})}catch{}}
document.addEventListener('pointerdown',unlockAudio,{once:true});
function beep(){try{if(!audioCtx||audioCtx.state!=='running')return;for(let i=0;i<2;i++){const o=audioCtx.createOscillator(),g=audioCtx.createGain(),now=audioCtx.currentTime+i*.22;o.frequency.value=530+i*100;o.type='sine';g.gain.setValueAtTime(.001,now);g.gain.exponentialRampToValueAtTime(.13,now+.025);g.gain.exponentialRampToValueAtTime(.001,now+.18);o.connect(g);g.connect(audioCtx.destination);o.start(now);o.stop(now+.2)}}catch{}}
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
 const flip=d.querySelector('[data-call=flip]');if(flip)flip.disabled=!!s.screen||s.cameraOff;const screen=d.querySelector('[data-call=screen]');if(screen)screen.hidden=!navigator.mediaDevices?.getDisplayMedia;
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
async function preparePeer(s){
 if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error(t('Звонки не поддерживаются этим браузером'));
 const {iceServers,relayConfigured}=await env.action('callConfig');if(!active(s))return;
 const local=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:s.mode==='video'?{facingMode:'user',width:{ideal:960},height:{ideal:540},frameRate:{ideal:24,max:30}}:false});if(!active(s)){stopTracks(local);return}
 s.local=local;s.relayConfigured=relayConfigured;const pc=s.pc=new RTCPeerConnection({iceServers});s.remote=new MediaStream();
 for(const track of local.getTracks())pc.addTrack(track,local);
 pc.onicecandidate=e=>{if(!active(s)||!e.candidate?.candidate)return;s.ice.push({key:crypto.randomUUID(),value:e.candidate.toJSON()});clearTimeout(s.flushTimer);s.flushTimer=setTimeout(()=>sendIce(s),180)};
 pc.ontrack=e=>{if(!active(s))return;if(!s.remote.getTracks().some(x=>x.id===e.track.id))s.remote.addTrack(e.track);const el=get('#callRemote');if(el){el.srcObject=s.remote;el.play().catch(()=>{const b=get('#callPlay');if(b)b.hidden=false})}e.track.onmute=e.track.onunmute=()=>update(s);update(s)};
 pc.onconnectionstatechange=()=>{if(!active(s))return;const state=pc.connectionState;if(state==='connected'){clearTimeout(s.disconnectTimer);ringing(false);s.connectedAt ||= Date.now();setPhase(s,'connected');heart(s)}else if(state==='disconnected'){setPhase(s,'reconnecting');clearTimeout(s.disconnectTimer);s.disconnectTimer=setTimeout(()=>{if(active(s)&&pc.connectionState==='disconnected')endCall('end','Соединение потеряно')},14000)}else if(state==='failed')endCall('end',s.relayConfigured?'Не удалось соединить звонок':'Не удалось соединить звонок. Может потребоваться TURN-сервер.')};
 return pc
}
function makeSession(id,name,mode,phase){return {id,name,mode,phase,offs:[],ice:[],remoteIce:[],seenIce:new Set(),created:false,accepted:false,ending:false}}
function listen(s){
 if(s.listening||!active(s))return;s.listening=true;
 s.offs.push(env.watchCall(s.id,async c=>{
  if(!active(s)||!c)return;
  if(!['ringing','accepted'].includes(c.status)){const note=finishText(c);cleanup(s);env.notify(t(note));return}
  s.doc=c;s.created=true;sendIce(s);
  if(c.status==='accepted'){
   if(s.phase==='incoming'&&!s.accepting){cleanup(s);env.notify(t('Звонок принят на другом устройстве'));return}
   s.accepted=true;clearTimeout(s.timeout);ringing(false);maintain(s);
   if(s.phase==='dialing'||s.phase==='starting')setPhase(s,'connecting');
   if(s.caller&&c.answer&&s.pc&&!s.pc.remoteDescription&&!s.applying){s.applying=true;try{await s.pc.setRemoteDescription(c.answer);await drain(s)}catch(e){if(active(s))endCall('end','Не удалось соединить звонок')}finally{s.applying=false}}
  }
 },()=>{if(active(s))endCall('end','Нет доступа к звонку')}));
 s.offs.push(env.watchIce(s.id,items=>{if(!active(s))return;for(const x of items){if(x.from===env.uid||s.seenIce.has(x.id))continue;s.seenIce.add(x.id);s.remoteIce.push({candidate:x.candidate,sdpMid:x.sdpMid,sdpMLineIndex:x.sdpMLineIndex,...(x.usernameFragment?{usernameFragment:x.usernameFragment}:{})})}drain(s)},()=>{}))
}
async function incoming(id){
 if(!env||session||outgoing)return;const g=generation;let c;try{c=await env.getCall(id)}catch{return}if(g!==generation||session||outgoing||!c||c.status!=='ringing'||c.callee!==env.uid||c.expiresAt<=Date.now())return;
 const s=session=makeSession(id,c.callerName||env.name(c.caller),c.mode,'incoming');s.doc=c;s.created=true;s.caller=false;view(s);ringing(true);listen(s);s.timeout=setTimeout(()=>{if(active(s)&&!s.accepted){cleanup(s);env.notify(t('Пропущенный звонок'))}},Math.max(1000,c.expiresAt-Date.now()+1200))
}
export function initCalls(options){
 disconnectCalls();env=options;const g=++generation;inboxOff=env.watchInbox(env.uid,v=>{if(g!==generation||!v?.callId)return;if(!session&&!outgoing&&v.expiresAt>Date.now())incoming(v.callId)},()=>{});
}
export function disconnectCalls(){generation++;inboxOff?.();inboxOff=null;if(session)cleanup(session);outgoing=false;env=null}
export async function startCall({chatId,peerUid,name,source='hub',mode='audio'}){
 if(!env||session||outgoing)return env?.notify(t('Уже есть активный звонок'));if(!env.canStart())return;unlockAudio();const E=env,g=generation;outgoing=true;const s=session=makeSession(crypto.randomUUID(),name,mode,'starting');s.caller=true;view(s);
 try{const pc=await preparePeer(s);if(!active(s)||g!==generation||!pc)return;
  const offer=await pc.createOffer();await pc.setLocalDescription(offer);if(!active(s))return;
  const result=await E.action('callCreate',{callId:s.id,chatId,peerUid,source,mode,offer:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});if(!active(s)){E.action('callEnd',{callId:result.callId}).catch(()=>{});return}
  s.created=true;setPhase(s,'dialing');ringing(true);listen(s);sendIce(s);s.timeout=setTimeout(()=>{if(active(s)&&!s.accepted)endCall('timeout','Нет ответа')},47000);startClock(s)
 }catch(e){if(active(s)){cleanup(s);E.notify(t(e.message||'Не удалось начать звонок'))}}finally{outgoing=false}
}
async function accept(s){if(!active(s)||s.accepting)return;if(!env.canStart())return;s.accepting=true;unlockAudio();ringing(false);setPhase(s,'connecting');
 try{const pc=await preparePeer(s);if(!active(s)||!pc)return;await pc.setRemoteDescription(s.doc.offer);await drain(s);const answer=await pc.createAnswer();await pc.setLocalDescription(answer);if(!active(s))return;await env.action('callAccept',{callId:s.id,answer:{type:pc.localDescription.type,sdp:pc.localDescription.sdp}});if(!active(s))return;s.accepted=true;clearTimeout(s.timeout);sendIce(s);maintain(s);startClock(s)}
 catch(e){if(active(s)){const claimed=/already|другом устройстве|уже принят/i.test(String(e.message));if(claimed){cleanup(s);env.notify(t('Звонок принят на другом устройстве'))}else endCall('end',e.message||'Не удалось соединить звонок')}}
}
async function restoreVideo(s){if(!s.screen)return;const screen=s.screen;s.screen=null;stopTracks(screen);const track=s.local.getVideoTracks()[0];if(track){track.enabled=!s.cameraOff;await s.pc.getSenders().find(x=>x.track?.kind==='video')?.replaceTrack(track);get('#callLocal').srcObject=s.local}update(s)}
async function handle(a){const s=session;if(!active(s))return;try{
 if(a==='accept')return await accept(s);if(a==='end'||a==='decline')return await endCall(a==='decline'?'declined':'end');
 if(a==='play'){await get('#callRemote').play();get('#callPlay').hidden=true;return}
 if(a==='mute'){s.muted=!s.muted;s.local?.getAudioTracks().forEach(x=>x.enabled=!s.muted)}
 if(a==='camera'){s.cameraOff=!s.cameraOff;s.local?.getVideoTracks().forEach(x=>x.enabled=!s.cameraOff);if(s.screen)await restoreVideo(s)}
 if(a==='flip'&&!s.screen&&!s.cameraOff){const old=s.local?.getVideoTracks()[0],sender=s.pc.getSenders().find(x=>x.track?.kind==='video');if(!old||!sender)return;s.facing=s.facing==='environment'?'user':'environment';const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{exact:s.facing}},audio:false});if(!active(s)){stopTracks(stream);return}const track=stream.getVideoTracks()[0];try{await sender.replaceTrack(track)}catch(e){stopTracks(stream);throw e}s.local.removeTrack(old);old.stop();s.local.addTrack(track);get('#callLocal').srcObject=s.local}
 if(a==='screen'){if(s.screen){await restoreVideo(s)}else{const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});if(!active(s)){stopTracks(stream);return}const track=stream.getVideoTracks()[0],sender=s.pc.getSenders().find(x=>x.track?.kind==='video');if(!sender){stopTracks(stream);return}try{await sender.replaceTrack(track)}catch(e){stopTracks(stream);throw e}s.screen=stream;get('#callLocal').srcObject=stream;track.onended=()=>{if(active(s)&&s.screen===stream)restoreVideo(s).catch(()=>{})}}}
 update(s)
 }catch(e){if(active(s)){s.note=e.message||'Не удалось выполнить действие';update(s)}}}
window.addEventListener('pagehide',()=>{if(session){const s=session;if(s.created)env?.action('callEnd',{callId:s.id}).catch(()=>{});cleanup(s)}});
