// LT Связь V16.1 — private WebRTC mesh conferences (up to 8, no recordings).
import {doc,collection,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {callIcon,ordinaryCallBusy,mediaDeviceMessage} from './team-calls.js?v=16';
import {t} from './team-i18n.js?v=14.5';
const $=(s,r=document)=>r.querySelector(s),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stop=s=>s?.getTracks().forEach(x=>x.stop()),uid=()=>crypto.randomUUID();
let E=null,off=null,S=null,ring=null,ctx=null,serial=0;
const valid=s=>S===s&&!s.closed&&s.env===E;
const notify=x=>E?.notify(String(x?.message||x));
const q=s=>$('#ltConference '+s);
export const conferenceBusy=()=>!!S;
const btn=(a,n,i,cl='')=>'<button type="button" class="ltc-btn '+cl+'" data-conf="'+a+'">'+(i?callIcon(i):'')+'<span>'+esc(t(n))+'</span></button>';
function audio(){try{ctx ||= new (window.AudioContext||window.webkitAudioContext)();ctx.resume().catch(()=>{})}catch{}}
document.addEventListener('pointerdown',audio,{passive:true});
function ringing(on){clearInterval(ring);ring=null;if(!on)return;const tone=()=>{if(ctx?.state!=='running')return;for(let i=0;i<3;i++){const o=ctx.createOscillator(),g=ctx.createGain(),at=ctx.currentTime+i*.23;o.type='sine';o.frequency.value=650+i*90;g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(.24,at+.025);g.gain.exponentialRampToValueAtTime(.0001,at+.2);o.connect(g);g.connect(ctx.destination);o.start(at);o.stop(at+.22)}};tone();ring=setInterval(tone,2300);navigator.vibrate?.([220,100,220])}
function dialog(s,cls,html){let d=$('#ltConference');if(!d){d=document.createElement('dialog');d.id='ltConference';document.body.append(d);d.addEventListener('cancel',e=>{e.preventDefault();if(S)leave(S)});d.addEventListener('click',e=>{const a=e.target.closest('[data-conf]')?.dataset.conf;if(a&&S)Promise.resolve(control(S,a)).catch(notify)});d.showModal()}d.className='lt-conference '+cls;d.innerHTML=html;return d}
function head(title,note){return '<header class="ltc-head"><div><small>LT СВЯЗЬ</small><h2>'+esc(t(title))+'</h2></div><span class="ltc-tag">'+esc(t(note||''))+'</span></header>'}
function makeSession(mode,id=uid()){return {env:E,id,device:uid(),mode,peers:new Map(),tiles:new Map(),offs:[],local:new MediaStream(),room:null,joined:false,closed:false,muted:false,cameraOff:false,facing:'user',queue:Promise.resolve(),seen:new Set(),pending:new Map(),created:false}}
function cleanup(s){if(!s||s.closed)return;s.closed=true;ringing(false);clearInterval(s.heartbeat);clearInterval(s.clock);clearInterval(s.speaker);clearTimeout(s.expire);for(const off of s.offs)try{off()}catch{};for(const p of s.peers.values())closePeer(p);s.peers.clear();for(const x of s.tiles.values())disconnectAnalyser(x);stop(s.local);stop(s.screen);if(S===s){S=null;const d=$('#ltConference');if(d){d.close();d.remove()}}}
async function leave(s,remote=true){if(!valid(s))return;const {env,joined,created,mode}=s;cleanup(s);if(remote&&(joined||created||mode==='incoming'))try{await env.action(joined||created?'conferenceLeave':'conferenceDecline',{roomId:s.id,device:s.device})}catch(e){env.notify('Конференция закрыта на устройстве. Сервер завершит её по тайм-ауту.')}}
function fail(s,e){if(!valid(s))return;notify(e);leave(s)}
const mediaState=s=>({micOn:!s.muted&&s.local.getAudioTracks().some(t=>t.readyState==='live'&&t.enabled),camOn:!s.cameraOff&&s.local.getVideoTracks().some(t=>t.readyState==='live'&&t.enabled),screenOn:!!s.screen});
function announce(s){if(valid(s)&&s.joined)s.env.action('conferenceTouch',{roomId:s.id,device:s.device,...mediaState(s)}).catch(()=>{})}
function activePeople(s){return Object.entries(s.room?.participants||{}).filter(([,p])=>['joined','invited'].includes(p.state)&&p.until>Date.now())}
function disconnectAnalyser(x){try{x.source?.disconnect();x.analyser?.disconnect()}catch{}}
function meter(x,stream){disconnectAnalyser(x);x.analyser=null;try{if(ctx&&stream.getAudioTracks().length){x.source=ctx.createMediaStreamSource(stream);x.analyser=ctx.createAnalyser();x.analyser.fftSize=256;x.source.connect(x.analyser);x.samples=new Uint8Array(x.analyser.fftSize)}}catch{}}
function tile(s,id,name,local=false){
 let x=s.tiles.get(id);if(x)return x;
 const el=document.createElement('article');el.className='ltc-tile';el.innerHTML='<video autoplay playsinline '+(local?'muted':'')+'></video><div class="ltc-placeholder"><b>'+esc(name.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase()||'LT')+'</b></div><div class="ltc-name"><strong></strong><small></small></div>';
 x={el,v:$('video',el),name:$('strong',el),status:$('small',el),local};x.name.textContent=name+(local?' · Вы':'');s.tiles.set(id,x);q('.ltc-grid')?.append(el);return x;
}
function render(s){
 if(!valid(s))return;
 if(!q('.ltc-grid')){
  dialog(s,'ltc-room',head('Видеоконференция','')+'<div class="ltc-meta"><span id="ltcCount">'+esc(t('Подключение…'))+'</span><span id="ltcTime">00:00</span></div><div class="ltc-grid"></div><p class="ltc-notice" role="status"></p><div class="ltc-controls">'+btn('mic','Микрофон','mic')+btn('cam','Камера','video')+btn('flip','Сменить камеру','flip')+btn('screen','Экран','screen')+btn('play','Включить звук','headphones')+btn('full','На весь экран','screen')+btn('leave',s.mode==='select'||s.room?.host===s.env.uid?'Завершить для всех':'Выйти','off','ltc-danger')+'</div>');
  const self=tile(s,s.env.uid,s.room?.participants?.[s.env.uid]?.name||'Вы',true);self.v.srcObject=s.local;self.v.play().catch(()=>{});meter(self,s.local);
 }
 const people=activePeople(s),ids=new Set([s.env.uid,...people.map(([id])=>id)]);
 for(const [id,x] of s.tiles)if(!ids.has(id)){disconnectAnalyser(x);x.el.remove();s.tiles.delete(id)}
 for(const [id,p] of people){const x=tile(s,id,p.name,id===s.env.uid);const peer=s.peers.get(id);x.person=p;x.status.textContent=t(id===s.env.uid?(s.muted||!s.local.getAudioTracks().length?'Микрофон выключен':'В конференции'):p.state==='invited'?'Приглашён':peer?.pc.connectionState==='connected'?(p.micOn?'На связи':'Микрофон выключен'):peer?.pc.connectionState==='failed'?'Восстанавливаем связь':'Подключение…');}
 for(const [id,x] of s.tiles){const v=x.v,camOff=x.person?.camOn===false&&x.person?.screenOn===false;const has=x.local?(!!s.screen||!s.cameraOff&&s.local.getVideoTracks().some(t=>t.readyState==='live'&&t.enabled)):!camOff&&!!v.srcObject?.getVideoTracks().some(t=>t.readyState==='live'&&!t.muted)&&v.videoWidth>0;x.el.classList.toggle('has-video',has);
  if(!x.local&&x.person?.state==='joined'&&s.peers.get(id)?.pc.connectionState==='connected'&&!has){x.status.textContent=t(camOff?'Камера выключена':'Ожидаем видеопоток…')}
 }
 q('#ltcCount').textContent=people.filter(([,p])=>p.state==='joined').length+' из '+people.length+' на связи · максимум 8';q('.ltc-tag').textContent=t(s.relay?'TURN доступен':'Прямая связь');
 q('.ltc-notice').textContent=s.note||(!s.relay?'Без TURN некоторые сети могут не соединиться.':'');
 const control=(a,off,disabled=false)=>{const b=q('[data-conf='+a+']');if(b){b.classList.toggle('ltc-off',off);b.setAttribute('aria-pressed',String(!!off));b.disabled=disabled}};
 control('mic',s.muted,!s.local.getAudioTracks().length);control('cam',s.cameraOff,!!s.screen);control('flip',false,s.cameraOff||!!s.screen||!!s.mediaBusy);control('screen',!!s.screen,!navigator.mediaDevices?.getDisplayMedia||!!s.mediaBusy);s.needsPlay=[...s.tiles.values()].some(x=>!x.local&&x.needsPlay);q('[data-conf=play]').hidden=!s.needsPlay;
}
async function capture(s,kind,constraint){const media=navigator.mediaDevices;if(!media?.getUserMedia)throw Error('Браузер не поддерживает устройства записи');const req=c=>media.getUserMedia({audio:kind==='audio'?c:false,video:kind==='video'?c:false});let stream;try{stream=await req(constraint)}catch(e){if(!valid(s))return null;if(!/NotFoundError|OverconstrainedError|NotReadableError|AbortError/.test(e.name)||constraint?.facingMode?.exact)throw e;stream=await req(true)}if(!valid(s)){stop(stream);return null}const track=stream.getTracks().find(t=>t.kind===kind);for(const t of stream.getTracks())if(t!==track)t.stop();return track||null}
const cameraConstraints=facing=>({facingMode:{ideal:facing},width:{ideal:480,max:640},height:{ideal:360,max:480},frameRate:{ideal:15,max:20}});
async function prepare(s,wantVideo){
 if(!window.RTCPeerConnection)throw Error('Этот браузер не поддерживает видеоконференции');
 const conf=await s.env.action('conferenceConfig');if(!valid(s))return false;s.iceServers=conf.iceServers;s.relay=conf.relayConfigured;
 let mic=null,cam=null;try{mic=await capture(s,'audio',{echoCancellation:{ideal:true},noiseSuppression:{ideal:true}})}catch(e){s.note=mediaDeviceMessage(e,'audio')}
 if(!valid(s)){mic?.stop();return false}if(mic)s.local.addTrack(mic);else if(!confirm((s.note||'Микрофон не найден.')+'\nПродолжить в режиме прослушивания? Вас не услышат.'))throw Error('Подключение отменено');s.muted=!mic;
 if(wantVideo){try{cam=await capture(s,'video',cameraConstraints(s.facing))}catch(e){s.note=[s.note,mediaDeviceMessage(e,'video')].filter(Boolean).join(' ')}}
 if(!valid(s)){cam?.stop();return false}if(cam){s.local.addTrack(cam);s.facing=cam.getSettings().facingMode||'user'}s.cameraOff=!cam;return true;
}
function incoming(id,slot){if(!E||S||ordinaryCallBusy()||slot.expiresAt<=Date.now())return;const s=S=makeSession('incoming',id);s.expire=setTimeout(()=>{if(valid(s)&&!s.joined){cleanup(s);notify('Приглашение истекло')}},Math.max(1000,slot.expiresAt-Date.now()+200));watchRoom(s);}
function watchRoom(s){
 const off=onSnapshot(doc(s.env.db,'hub_conferences',s.id),snap=>{
  if(!valid(s)||snap.metadata?.fromCache)return;const v=snap.data(),me=v?.participants?.[s.env.uid];
  if(!v||v.status!=='open'||!me||['left','declined'].includes(me.state)||me.until<=Date.now()){cleanup(s);notify('Конференция завершена');return}
  s.room=v;
  if(s.mode==='incoming'&&!s.joined&&!s.accepting){
   if(me.state!=='invited'){cleanup(s);return}
   if(!q('.ltc-invite')){dialog(s,'ltc-lobby',head('Входящая видеоконференция','')+'<div class="ltc-invite"><div class="ltc-emblem">'+callIcon('video')+'</div><h2>'+esc(v.hostName)+'</h2><p>'+esc(t('Приглашает в рабочую конференцию'))+'</p><label class="ltc-check"><input type="checkbox" id="ltcCamera" checked> '+esc(t('Включить камеру'))+'</label><div class="ltc-actions">'+btn('decline','Отклонить','off','ltc-danger')+btn('accept','Принять','video','ltc-primary')+'</div></div>');ringing(true)}
   return;
  }
  if(s.joined){if(me.state==='joined'&&me.device!==s.device){cleanup(s);notify('Конференция открыта на другом устройстве');return}sync(s)}
 },e=>{if(!valid(s))return;if(e.code==='permission-denied'){cleanup(s);notify('Конференция завершена или доступ истёк')}else{s.note='Нет связи с сервером. Проверьте интернет.';if(s.joined)render(s);else fail(s,e)}});
 s.offs.push(off)
}
function begin(s){
 if(!valid(s))return;s.joined=true;ringing(false);clearTimeout(s.expire);render(s);
 s.offs.push(onSnapshot(collection(s.env.db,'hub_conferences',s.id,'mail',s.env.uid,'signals'),snap=>{if(!valid(s))return;const events=snap.docChanges().filter(x=>x.type==='added').map(x=>({id:x.doc.id,...x.doc.data()})).sort((a,b)=>a.at-b.at);for(const x of events){if(s.seen.has(x.id)||x.toDevice!==s.device)continue;s.seen.add(x.id);const list=s.pending.get(x.from)||[];list.push(x);s.pending.set(x.from,list)}sync(s)},e=>{if(!valid(s))return;if(e.code==='permission-denied')fail(s,'Доступ к конференции истёк');else{s.note='Соединение с сервером потеряно';render(s)}}));
 let heartBusy=false;s.heartbeat=setInterval(async()=>{if(!valid(s)||heartBusy)return;heartBusy=true;try{const x=await s.env.action('conferenceTouch',{roomId:s.id,device:s.device,...mediaState(s)});if(x.ended&&valid(s))cleanup(s)}catch(e){if(valid(s)){if(/permission-denied|failed-precondition|unauthenticated/.test(e.code||''))fail(s,e);else{s.note='Нет связи с сервером';render(s)}}}finally{heartBusy=false}},25000);
 s.clock=setInterval(()=>{if(!valid(s))return;if(s.room?.participants?.[s.env.uid]?.until<=Date.now()){cleanup(s);notify('Соединение с сервером потеряно');return}const secs=Math.floor((Date.now()-(s.room?.createdAt||Date.now()))/1000);q('#ltcTime').textContent=[Math.floor(secs/60),secs%60].map(n=>String(n).padStart(2,'0')).join(':');render(s)},1000);
 s.speaker=setInterval(()=>{let best=null,peak=12;for(const x of s.tiles.values()){if(!x.analyser)continue;x.analyser.getByteTimeDomainData(x.samples);const rms=Math.sqrt(x.samples.reduce((v,n)=>v+(n-128)**2,0)/x.samples.length);if(rms>peak){peak=rms;best=x}}for(const x of s.tiles.values())x.el.classList.toggle('speaking',x===best)},350);
 if(s.room)sync(s);
}
function closePeer(p){clearTimeout(p.retry);clearTimeout(p.flush);clearTimeout(p.reconnect);p.closed=true;try{p.pc.close()}catch{};stop(p.remote)}
function out(p,type,value,round=p.round){if(p.closed||!round)return;p.out.push({key:uid(),round,type,value});if(!p.flush)p.flush=setTimeout(()=>flush(p),120)}
async function flush(p){clearTimeout(p.flush);p.flush=null;if(p.closed||p.sending||!valid(p.s)||!p.out.length)return;p.sending=true;const batch=p.out.slice(0,12);try{await p.s.env.action('conferenceSignal',{roomId:p.s.id,device:p.s.device,to:p.id,items:batch});p.out.splice(0,batch.length);p.failures=0}catch(e){p.failures=(p.failures||0)+1;if(/permission-denied|failed-precondition|resource-exhausted|invalid-argument/.test(e.code||'')||p.failures>5){p.out.splice(0,batch.length);p.s.note='Не удалось передать сигнал одному из участников.'}}finally{p.sending=false;if(!p.closed&&p.out.length&&!p.flush)p.flush=setTimeout(()=>flush(p),p.failures?1200:100)}}
function sequence(p,f){p.chain=p.chain.then(()=>{if(!p.closed&&valid(p.s))return f()}).catch(e=>{if(!p.closed&&valid(p.s)){p.s.note='Не удалось соединить одного из участников. Повторяем подключение.';scheduleRetry(p)}});return p.chain}
function scheduleRetry(p){if(p.closed||p.retry)return;p.retry=setTimeout(()=>{p.retry=null;if(p.closed||p.pc.connectionState==='connected')return;sequence(p,async()=>{if(p.initiator)await offer(p,true);else out(p,'restart',{},p.round||uid())})},15000)}
async function offer(p,restart=false){if(p.closed)return;if(p.pc.signalingState==='have-local-offer')await p.pc.setLocalDescription({type:'rollback'});p.round=uid();p.remoteRound=null;p.ice.clear();const desc=await p.pc.createOffer(restart?{iceRestart:true}:{});await p.pc.setLocalDescription(desc);out(p,'offer',{type:'offer',sdp:p.pc.localDescription.sdp});scheduleRetry(p)}
async function addIce(p,round){const items=p.ice.get(round)||[];p.ice.delete(round);for(const x of items){try{await p.pc.addIceCandidate(x)}catch{}}}
async function receive(p,x){
 if(x.fromDevice!==p.device)return;
 if(x.type==='restart'){if(p.initiator&&p.pc.connectionState!=='connected')scheduleRetry(p);return}
 if(x.type==='ice'){if(p.remoteRound===x.round&&p.pc.remoteDescription){try{await p.pc.addIceCandidate(x.value)}catch{}}else{if(!p.ice.has(x.round)&&p.ice.size>=4)p.ice.delete(p.ice.keys().next().value);const a=p.ice.get(x.round)||[];if(a.length<160){a.push(x.value);p.ice.set(x.round,a)}}return}
 if(x.type==='offer'&&!p.initiator){p.round=x.round;await p.pc.setRemoteDescription(x.value);if(p.closed)return;
  // The answerer must use the transceivers negotiated by the remote offer.
  // Pre-created addTransceiver() slots can remain unassociated, producing
  // a working ICE connection but no outbound camera or microphone.
  await bindMedia(p);p.remoteRound=x.round;await addIce(p,x.round);const ans=await p.pc.createAnswer();await p.pc.setLocalDescription(ans);out(p,'answer',{type:'answer',sdp:p.pc.localDescription.sdp});scheduleRetry(p)}
 if(x.type==='answer'&&p.initiator&&x.round===p.round&&p.pc.signalingState==='have-local-offer'){await p.pc.setRemoteDescription(x.value);p.remoteRound=x.round;await addIce(p,x.round)}
}
// On the offerer, these are the two explicitly created sendrecv slots.
 // On the answerer, these are the slots with MIDs assigned by setRemoteDescription.
async function bindMedia(p){
 const s=p.s;
 for(const kind of ['audio','video']){
  const tr=p.pc.getTransceivers().find(x=>x.receiver.track.kind===kind&&!x.stopped&&(p.initiator||x.mid!==null));
  if(!tr)throw Error('Не согласован канал '+kind);
  tr.direction='sendrecv';p[kind]=tr.sender;
  const track=kind==='audio'?s.local.getAudioTracks()[0]:(s.screen?.getVideoTracks()[0]||s.local.getVideoTracks()[0]);
  await tr.sender.replaceTrack(track?.readyState==='live'?track:null);
 }
}
async function playRemote(s,x,unmute=false){
 if(unmute)x.v.muted=false;
 try{await x.v.play();x.needsPlay=x.v.muted&&!!x.v.srcObject?.getAudioTracks().length}catch{
  // Autoplay restrictions should not hide the incoming picture.
  x.v.muted=true;try{await x.v.play()}catch{}x.needsPlay=true;
 }
 if(valid(s))render(s);
}
function peer(s,id,person){
 const pc=new RTCPeerConnection({iceServers:s.iceServers}),p={s,id,device:person.device,pc,remote:new MediaStream(),out:[],ice:new Map(),chain:Promise.resolve(),initiator:s.env.uid<id};s.peers.set(id,p);
 if(p.initiator){pc.addTransceiver('audio',{direction:'sendrecv'});pc.addTransceiver('video',{direction:'sendrecv'});}
 pc.onicecandidate=e=>{if(e.candidate)out(p,'ice',e.candidate.toJSON())};
 pc.ontrack=e=>{if(p.closed||!valid(s))return;if(!p.remote.getTracks().some(t=>t.id===e.track.id))p.remote.addTrack(e.track);const x=tile(s,id,person.name);if(x.v.srcObject!==p.remote)x.v.srcObject=p.remote;playRemote(s,x);if(e.track.kind==='audio')meter(x,p.remote);e.track.onunmute=()=>{playRemote(s,x);render(s)};e.track.onmute=()=>render(s);e.track.onended=()=>render(s)};
 pc.onconnectionstatechange=()=>{if(p.closed||!valid(s))return;if(pc.connectionState==='connected'){clearTimeout(p.retry);p.retry=null}else if(['failed','disconnected'].includes(pc.connectionState))scheduleRetry(p);render(s)};
 if(p.initiator)sequence(p,async()=>{await bindMedia(p);await offer(p)});
 return p;
}
function sync(s){if(!valid(s)||!s.joined||!s.room)return;const people=activePeople(s),joined=new Map(people.filter(([id,p])=>id!==s.env.uid&&p.state==='joined'));
 for(const [id,p] of s.peers){if(joined.get(id)?.device!==p.device){closePeer(p);s.peers.delete(id);const x=s.tiles.get(id);if(x){disconnectAnalyser(x);x.v.srcObject=null}}}
 render(s);
 for(const [id,person] of joined){let p=s.peers.get(id);if(!p){try{p=peer(s,id,person)}catch(e){s.note='Не удалось создать соединение';continue}}const list=s.pending.get(id)||[];s.pending.delete(id);for(const x of list)sequence(p,()=>receive(p,x))}
 for(const id of s.pending.keys())if(!s.room.participants[id]||s.room.participants[id].state==='left')s.pending.delete(id)
}
async function changeTrack(s,track){
 // Serialize replacements with SDP processing; a not-yet-negotiated answerer
 // will pick up the current camera/screen in bindMedia when the offer arrives.
 await Promise.all([...s.peers.values()].map(p=>sequence(p,async()=>{if(p.video){const current=s.screen?.getVideoTracks()[0]||s.local.getVideoTracks()[0];await p.video.replaceTrack(track&&current?.readyState==='live'?current:null)}})));
}
async function camera(s,flip=false){
 if(s.mediaBusy||s.screen)return;s.mediaBusy=true;render(s);
 const old=s.local.getVideoTracks()[0],oldFacing=s.facing,target=flip?(oldFacing==='user'?'environment':'user'):oldFacing;
 try{if(!flip&&old&&old.readyState==='live'){s.cameraOff=!s.cameraOff;old.enabled=!s.cameraOff;return}
  if(flip&&old){s.local.removeTrack(old);old.stop()}
  let track;try{track=await capture(s,'video',flip?{...cameraConstraints(target),facingMode:{exact:target}}:cameraConstraints(target))}catch(e){if(!flip)throw e;track=await capture(s,'video',cameraConstraints(oldFacing));s.note='Не удалось переключить камеру. Восстановлена предыдущая.'}
  if(!valid(s)){track?.stop();return}if(!track)throw Error('Камера не найдена');for(const x of s.local.getVideoTracks()){s.local.removeTrack(x);x.stop()}s.local.addTrack(track);s.cameraOff=false;s.facing=track.getSettings().facingMode||target;await changeTrack(s,track);const x=s.tiles.get(s.env.uid);if(x)x.v.srcObject=s.local;
 }catch(e){s.cameraOff=true;await changeTrack(s,null);s.note=mediaDeviceMessage(e,'video')}finally{s.mediaBusy=false;if(valid(s))render(s)}
}
async function screen(s){if(s.mediaBusy)return;s.mediaBusy=true;try{if(s.screen){const prev=s.screen;s.screen=null;stop(prev);await changeTrack(s,s.local.getVideoTracks()[0]);s.tiles.get(s.env.uid).v.srcObject=s.local;return}
 const stream=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:12,max:15}},audio:false});if(!valid(s)){stop(stream);return}s.screen=stream;const track=stream.getVideoTracks()[0];await changeTrack(s,track);s.tiles.get(s.env.uid).v.srcObject=stream;track.onended=()=>{if(valid(s)&&s.screen===stream)screen(s).then(()=>announce(s)).catch(notify)}
 }catch(e){if(e.name!=='NotAllowedError')notify(e)}finally{s.mediaBusy=false;if(valid(s))render(s)}}
async function control(s,a){
 if(!valid(s))return;audio();
 if(a==='leave'||a==='decline'){return leave(s)}
 if(a==='accept'){
  if(s.accepting||ordinaryCallBusy()||!s.env.canStart())return;s.accepting=true;ringing(false);const want=q('#ltcCamera')?.checked!==false;
  dialog(s,'ltc-lobby',head('Подключение…','')+'<p class="ltc-notice">Разрешите доступ к микрофону и камере.</p>'+btn('leave','Отмена','off','ltc-danger'));
  try{if(!await prepare(s,want))return;await s.env.action('conferenceJoin',{roomId:s.id,device:s.device,...mediaState(s)});if(!valid(s)){s.env.action('conferenceLeave',{roomId:s.id,device:s.device}).catch(()=>{});return}begin(s)}catch(e){if(valid(s)){notify(e);cleanup(s);s.env.action('conferenceLeave',{roomId:s.id,device:s.device}).catch(()=>{})}}return;
 }
 if(a==='create'){const selected=[...document.querySelectorAll('#ltConference input[name=person]:checked')].map(x=>x.value);if(!selected.length||selected.length>7)return notify('Выберите от 1 до 7 сотрудников');if(s.accepting)return;s.accepting=true;const want=q('#ltcCamera')?.checked!==false;
  dialog(s,'ltc-lobby',head('Создание конференции…','')+'<p class="ltc-notice">Разрешите доступ к устройствам.</p>'+btn('leave','Отмена','off','ltc-danger'));
  try{if(!await prepare(s,want))return;await s.env.action('conferenceCreate',{roomId:s.id,device:s.device,members:selected,...mediaState(s)});s.created=true;if(!valid(s)){s.env.action('conferenceLeave',{roomId:s.id,device:s.device}).catch(()=>{});return}watchRoom(s);begin(s)}catch(e){if(valid(s)){notify(e);cleanup(s);s.env.action('conferenceLeave',{roomId:s.id,device:s.device}).catch(()=>{})}}return;
 }
 if(!s.joined)return;
 if(a==='mic'){s.muted=!s.muted;s.local.getAudioTracks().forEach(x=>x.enabled=!s.muted)}
 if(a==='cam')await camera(s);if(a==='flip')await camera(s,true);if(a==='screen')await screen(s);
 if(a==='play'){await Promise.all([...s.tiles.values()].filter(x=>!x.local).map(x=>playRemote(s,x,true)))}
 if(a==='full'){try{if(document.fullscreenElement)await document.exitFullscreen();else if($('#ltConference').requestFullscreen)await $('#ltConference').requestFullscreen();else notify('Полноэкранный режим недоступен в этом браузере')}catch{notify('Полноэкранный режим недоступен')}}
 render(s);if(['mic','cam','flip','screen'].includes(a))announce(s);
}
export function openConference(people=[]){
 if(!E||S||ordinaryCallBusy())return notify('Сначала завершите активный звонок');if(!E.canStart())return;audio();const s=S=makeSession('select');
 const options=people.filter(p=>p.uid!==E.uid).map(p=>'<label class="ltc-person" data-name="'+esc((p.name+' '+(p.nickname||'')).toLowerCase())+'"><span class="ltc-initial">'+esc(p.name.slice(0,2).toUpperCase())+'</span><span><strong>'+esc(p.name)+'</strong><small>'+esc(t(({office:'Офис',sew:'Швейный цех',moscow:'Склад Москва'})[p.role]||'Сотрудник'))+'</small></span><input type="checkbox" name="person" value="'+esc(p.uid)+'"></label>').join('');
 const d=dialog(s,'ltc-lobby',head('Новая видеоконференция','до 8 человек')+'<div class="ltc-select"><p>Выберите участников. Вы будете организатором встречи.</p><input type="search" id="ltcSearch" placeholder="Поиск сотрудника"><div class="ltc-list">'+(options||'<p>Нет доступных сотрудников.</p>')+'</div><label class="ltc-check"><input type="checkbox" id="ltcCamera" checked> Включить мою камеру</label><div class="ltc-actions">'+btn('leave','Отмена')+btn('create','Начать · 1/8','video','ltc-primary')+'</div></div>');
 d.oninput=e=>{if(e.target.id==='ltcSearch'){const v=e.target.value.toLowerCase();d.querySelectorAll('.ltc-person').forEach(x=>x.hidden=!x.dataset.name.includes(v))}};
 d.onchange=e=>{if(e.target.name!=='person')return;const selected=[...d.querySelectorAll('input[name=person]:checked')];if(selected.length>7){e.target.checked=false;notify('Максимум 8 участников вместе с вами')}q('[data-conf=create] span').textContent=t('Начать')+' · '+(d.querySelectorAll('input[name=person]:checked').length+1)+'/8'};
}
export function disconnectConference(){serial++;off?.();off=null;if(S)cleanup(S);E=null}
export function initConference(options){disconnectConference();E=options;const version=serial;const receive=v=>{if(version!==serial||v?.kind!=='conference'||!v.callId||v.expiresAt<=Date.now())return;if(!S&&!ordinaryCallBusy())incoming(v.callId,v)};const watch=()=>{if(version!==serial)return;off=onSnapshot(doc(E.db,'hub_call_inbox',E.uid),snap=>receive(snap.data()),e=>{if(version===serial){off=null;setTimeout(watch,5000)}})};watch();}
window.addEventListener('pagehide',()=>{if(S)cleanup(S)});
