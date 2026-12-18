// LT Office v3: foreground alarm + system Web Push. No external audio assets.
import {doc,setDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
const VAPID='BC3BGD4LE3xmqFPArNHMC0mXa3WcQv5FsROz5sv_45AjYCcX8hDgN47T-uzDVSQWv1WFNBV-aail1j0VSQ7OuWM';
const keyBytes=s=>Uint8Array.from(atob((s+'='.repeat((4-s.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
export const chatAlertId=(chat,mid)=>'chat:'+chat+':'+mid;
export const taskAlertId=(id,due,now)=>'task:'+id+':'+due+':'+Math.max(0,Math.floor((now-due)/1800000));
let uid='',db=null,ctx=null,chatEnabled=true,ready=false,chatBaseline=null,tasks=[],pendingAlarm=null,registration=null,syncPromise=null,syncReady=false,deviceId='',session=0;
let lastAlarm=0,lastChime=0,timer=null,bannerTimer=null,seen=new Map();
const validId=v=>typeof v==='string'&&v.length>0&&v.length<350;
function soundEnabled(){try{return localStorage.getItem('lt-office-sound-v3:' + uid)!=='off'}catch{return true}}
export function soundState(){return soundEnabled()}
export function setSoundState(on){try{localStorage.setItem('lt-office-sound-v3:'+uid,on?'on':'off')}catch{}if(on)unlockAudio()}
function unlockAudio(){
 try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return false;ctx??=new AC();const pending=()=>{if(pendingAlarm&&Date.now()-pendingAlarm.at<120000){const kind=pendingAlarm.kind;pendingAlarm=null;playSignal(kind)}};if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume().then(pending).catch(()=>{});else if(ctx.state==='running')pending();return true}catch{return false}
}
document.addEventListener('click',()=>{if(uid&&soundEnabled())unlockAudio()},{capture:true,passive:true});
document.addEventListener('keydown',()=>{if(uid&&soundEnabled())unlockAudio()},{capture:true,passive:true});
function playSignal(kind,force=false){
 if(!soundEnabled()&&!force)return false;
 if(!ctx||ctx.state!=='running'){if(kind==='office-task'&&!force)pendingAlarm={kind,at:Date.now()};return false}
 const now=Date.now(),task=kind==='office-task';
 if(!force&&(task?now-lastAlarm<3500:now-lastChime<220))return true;
 if(task)lastAlarm=now;else lastChime=now;
 // Two distinct pleasant synthesized LT notes: 3-second repeated alarm vs short chat chime.
 const notes=task?[[0,784,.24],[.32,988,.24],[.64,1175,.36],[1.35,784,.24],[1.67,988,.24],[1.99,1175,.48]]:[[0,880,.12],[.13,1175,.2]];
 try{const start=ctx.currentTime+.025;for(const [offset,hz,duration] of notes){const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.value=hz;const t=start+offset;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(task ? .17 : .10,t+.015);g.gain.exponentialRampToValueAtTime(.0001,t+duration);o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+duration+.01);o.onended=()=>{o.disconnect();g.disconnect()}}return true}catch{return false}
}
export async function testSound(kind){unlockAudio();try{await ctx?.resume()}catch{}return playSignal(kind,true)}
function safeDestination(raw){try{const x=new URL(raw,location.href);return x.origin===location.origin&&x.pathname.endsWith('/office.html')?x.href:''}catch{return ''}}
function banner(d){if(document.hidden)return;let el=document.getElementById('ltOfficeAlertBanner');if(!el){el=document.createElement('div');el.id='ltOfficeAlertBanner';el.setAttribute('role','status');Object.assign(el.style,{position:'fixed',zIndex:'2147483646',top:'max(10px, env(safe-area-inset-top))',left:'50%',transform:'translateX(-50%)',width:'min(460px, calc(100vw - 24px))',boxSizing:'border-box',border:'1px solid #5192b8',borderRadius:'16px',background:'#132b43',color:'#f0f7ff',padding:'13px 14px',boxShadow:'0 8px 28px #0007',font:'14px system-ui',display:'flex',alignItems:'center',gap:'12px'});document.body.append(el)}
 const content=document.createElement('button');content.type='button';Object.assign(content.style,{background:'transparent',border:'0',padding:'0',color:'inherit',textAlign:'left',flex:'1',minWidth:'0',cursor:'pointer',font:'inherit'});
 const title=document.createElement('strong'),body=document.createElement('div');title.textContent=d.title||'LT Склад';body.textContent=d.body||'';Object.assign(body.style,{marginTop:'4px',overflowWrap:'anywhere',color:'#c1d9ec',fontSize:'13px'});content.append(title,body);content.onclick=()=>{const dest=safeDestination(d.url);el.remove();if(dest)location.href=dest};
 const x=document.createElement('button');x.type='button';x.textContent='×';x.setAttribute('aria-label','Закрыть');Object.assign(x.style,{background:'#29445c',border:'0',color:'white',borderRadius:'10px',width:'35px',height:'35px',fontSize:'23px',cursor:'pointer',flex:'none'});x.onclick=()=>el.remove();el.replaceChildren(content,x);clearTimeout(bannerTimer);bannerTimer=setTimeout(()=>el.remove(),d.kind==='office-task'?11000:6500);
}
function claim(eventId){const now=Date.now();let stored={};const k='lt-office-alert-seen-v3:'+uid;try{stored=JSON.parse(localStorage.getItem(k)||'{}')||{}}catch{}if(seen.has(eventId))return false;if(Object.hasOwn(stored,eventId)){seen.set(eventId,now);return false}seen.set(eventId,now);if(seen.size>400)seen.delete(seen.keys().next().value);stored[eventId]=now;const list=Object.entries(stored).filter(([,v])=>Number.isFinite(v)&&now-v<172800000).sort((a,b)=>b[1]-a[1]).slice(0,400);try{localStorage.setItem(k,JSON.stringify(Object.fromEntries(list)))}catch{}return true}
export function receiveOfficeAlert(d){if(!uid||!ready||!d||d.recipientUid&&d.recipientUid!==uid||!validId(d.eventId)||seen.has(d.eventId)||!['office-chat','office-task'].includes(d.kind)||d.kind==='office-chat'&&!chatEnabled)return;
 const current=uid,run=()=>{if(uid!==current||!ready||!claim(d.eventId))return;banner(d);playSignal(d.kind)};
 // Web Locks deduplicate a push and a live snapshot, including among browser tabs.
 const scheduled=()=>{if(navigator.locks?.request)navigator.locks.request('lt-office-alert:'+current,run).catch(()=>run());else run()};
 if(document.hidden){if(ctx?.state==='running')setTimeout(scheduled,350)}else scheduled()
}
function chatPayload(c,mid,sender,preview,who){return {kind:'office-chat',recipientUid:uid,eventId:chatAlertId(c.id,mid),title:c.kind==='group'?c.title+' · '+who:who,body:preview||'Новое сообщение',url:'office.html?tab=chat&chat='+encodeURIComponent(c.id)}}
export function observeChatSummaries(rows,personName){const previous=chatBaseline;chatBaseline=new Map(rows.map(c=>[c.id,{mid:c.lastMessageId,at:c.updatedAt||0}]));if(!previous||!ready)return;
 for(const c of rows){const old=previous.get(c.id);if(!c.lastMessageId||!c.lastSender||c.lastSender===uid||c.lastMessageId===old?.mid||c.updatedAt<(old?.at||0)||Date.now()-c.updatedAt>300000)continue;
 // A deleted newest message points to an older time; do not ring for historical rows.
 if(old&&c.updatedAt<=old.at)continue;
 const who=c.lastSenderName||personName?.(c.lastSender)||'Сотрудник';receiveOfficeAlert(chatPayload(c,c.lastMessageId,c.lastSender,c.lastText,who))}
}
export function observeIncomingMessage(c,m,who){if(m.senderUid===uid)return;receiveOfficeAlert(chatPayload(c,m.id,m.senderUid,m.text?.slice(0,160)||m.attachments?.[0]?.name,who||m.senderName||'Сотрудник'))}
function tickTasks(){if(!ready||!uid)return;const now=Date.now();for(const t of tasks)if(t.assigneeUid===uid&&t.status==='open'&&Number.isFinite(t.dueAt)&&t.dueAt<=now)receiveOfficeAlert({kind:'office-task',recipientUid:uid,eventId:taskAlertId(t.id,t.dueAt,now),title:'LT Склад · срок задания',body:'Вы ещё не выполнили задание: '+t.title,url:'office.html?tab=tasks&task='+encodeURIComponent(t.id)})}
export function observeOfficeTasks(rows){tasks=rows;tickTasks()}
export function updateAlertPrefs(prefs){chatEnabled=prefs?.chatPush!==false;ready=!!uid;tickTasks()}
function notifyIdentity(reg){try{for(const worker of new Set([navigator.serviceWorker.controller,reg?.active,reg?.waiting].filter(Boolean)))worker.postMessage({type:'OFFICE_IDENTITY',uid})}catch{}}
export function setAlertUser(user,firestore){const next=user?.uid||'';if(next===uid&&db===firestore)return;session++;uid=next;db=firestore;ready=false;chatBaseline=null;tasks=[];pendingAlarm=null;syncReady=false;syncPromise=null;deviceId='';lastAlarm=lastChime=0;seen.clear();document.getElementById('ltOfficeAlertBanner')?.remove();resetPermissionOffer();clearInterval(timer);timer=null;
 if('serviceWorker' in navigator)navigator.serviceWorker.getRegistration().then(r=>notifyIdentity(r)).catch(()=>{});
 if(uid)timer=setInterval(tickTasks,6000)
}
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='OFFICE_PUSH')receiveOfficeAlert(e.data.payload)});
navigator.serviceWorker?.addEventListener('controllerchange',()=>notifyIdentity(registration));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)tickTasks()});
export function pushStatus(){if(!('Notification'in window)||!('serviceWorker'in navigator)||!('PushManager'in window))return 'Этот браузер не поддерживает системные уведомления';if(Notification.permission==='denied')return 'Заблокированы в браузере — разрешите на устройстве';if(syncReady)return 'Это устройство зарегистрировано';if(Notification.permission==='granted')return 'Разрешение получено, проверьте регистрацию';return 'Уведомления ещё не разрешены'}
export async function enableOfficePush(requestPermission=false){
 if(!uid||!db||!('Notification'in window)||!('serviceWorker'in navigator)||!('PushManager'in window))throw Error('Уведомления недоступны в этом браузере');
 if(requestPermission)unlockAudio();
 if(Notification.permission!=='granted'){
  if(!requestPermission)return false;
  if(Notification.permission==='denied')throw Error('Откройте настройки сайта в браузере и разрешите уведомления');
  if(await Notification.requestPermission()!=='granted')throw Error('Разрешите уведомления в настройках браузера')
 }
 if(syncPromise)return syncPromise;const generation=session,u=uid,store=db;
 syncPromise=(async()=>{registration=await navigator.serviceWorker.register('sw.js',{updateViaCache:'none'});const reg=await navigator.serviceWorker.ready;if(session!==generation)return false;notifyIdentity(reg);let sub=await reg.pushManager.getSubscription();const expected=keyBytes(VAPID);
  if(sub?.options?.applicationServerKey){const actual=new Uint8Array(sub.options.applicationServerKey);if(actual.length!==expected.length||actual.some((v,i)=>v!==expected[i]))throw Error('Подписка создана с другим ключом. Отключите и снова разрешите уведомления сайта.')}
  if(!sub){sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:expected})}
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(sub.endpoint)),key=[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
  if(session!==generation)return false;
  await setDoc(doc(store,'office_push',u,'devices',key),{sub:JSON.parse(JSON.stringify(sub)),at:serverTimestamp()});
  if(session!==generation)return false;deviceId=key;syncReady=true;removePermissionOffer();return true
 })();try{return await syncPromise}finally{if(session===generation)syncPromise=null}
}
export function registeredDevice(){return syncReady?deviceId:''}
export async function showLocalTest(){if(Notification.permission!=='granted')throw Error('Сначала включите системные уведомления');const reg=await navigator.serviceWorker.ready;await reg.showNotification('LT Склад · проверка',{body:'Системное уведомление на этом устройстве',icon:'icon-192.png',tag:'lt-office-local-test',silent:false,renotify:true,vibrate:[200,100,200],data:{url:'office.html?tab=tasks',kind:'office-task'}})}

// Show an in-app invitation on every new visit until permission is granted.
// The browser's native permission dialog is invoked ONLY from an explicit click.
let offerActive=false,offerDismissed='',offerLastPermission='',offerBusy=false,offerAttempted=false;
const pushSupported=()=>('Notification'in window)&&('serviceWorker'in navigator)&&('PushManager'in window);
function permissionOfferState(permission,registered){return permission==='granted'?(registered?'done':'connect'):permission==='denied'?'blocked':'ask'}
function removePermissionOffer(){document.getElementById('ltOfficePermissionOffer')?.remove()}
function resetPermissionOffer(){offerActive=false;offerDismissed='';offerLastPermission='';offerBusy=false;offerAttempted=false;removePermissionOffer()}
function renderPermissionOffer(message=''){
 if(!offerActive||!uid||!pushSupported()||!document.body)return;
 const mode=permissionOfferState(Notification.permission,syncReady);
 if(mode==='done'||offerDismissed===mode){removePermissionOffer();return}
 let box=document.getElementById('ltOfficePermissionOffer');
 if(box&&box.dataset.mode===mode&&!message)return;
 if(!box){box=document.createElement('aside');box.id='ltOfficePermissionOffer';box.setAttribute('role','region');box.setAttribute('aria-label','Уведомления LT Склад');document.body.append(box)}
 box.dataset.mode=mode;
 Object.assign(box.style,{position:'fixed',zIndex:'2147483645',top:'max(10px, env(safe-area-inset-top))',right:'12px',width:'min(390px, calc(100vw - 24px))',boxSizing:'border-box',border:'1px solid #5b8eaf',borderRadius:'18px',padding:'16px',background:'#142c46',color:'#f1f7ff',boxShadow:'0 12px 32px #0006',font:'14px system-ui',lineHeight:'1.45',textAlign:'left'});
 const title=document.createElement('strong');title.textContent=mode==='blocked'?'Уведомления заблокированы':mode==='connect'?'Подключите уведомления':'Включите уведомления';Object.assign(title.style,{display:'block',fontSize:'17px',marginBottom:'5px'});
 const detail=document.createElement('div');detail.textContent=mode==='blocked'?'В настройках сайта браузера разрешите уведомления. Проверьте также настройки уведомлений телефона или компьютера.':mode==='connect'?'Разрешение уже получено. Подключите это устройство для сообщений и напоминаний.':'Получайте новые сообщения коллег и напоминания о заданиях, даже когда окно программы закрыто.';detail.style.color='#cedeed';
 const feedback=document.createElement('div');feedback.setAttribute('aria-live','polite');feedback.textContent=message;Object.assign(feedback.style,{fontSize:'12px',marginTop:message?'7px':'0',color:'#f7d99d',overflowWrap:'anywhere'});
 const buttons=document.createElement('div');Object.assign(buttons.style,{display:'flex',alignItems:'center',gap:'8px',flexWrap:'wrap',marginTop:'12px'});
 const makeButton=(text,primary)=>{const b=document.createElement('button');b.type='button';b.textContent=text;Object.assign(b.style,{border:'1px solid #5c8cab',borderRadius:'10px',padding:'10px 13px',background:primary?'#86c9f1':'#223f59',color:primary?'#10283e':'#e6f2ff',minHeight:'42px',font:'600 13px system-ui',cursor:'pointer'});return b};
 const primary=makeButton(mode==='blocked'?'Проверить снова':mode==='connect'?'Подключить':'Разрешить',true),later=makeButton('Позже',false);
 later.onclick=()=>{offerDismissed=mode;removePermissionOffer()};
 primary.onclick=async()=>{
  if(offerBusy)return;
  if(Notification.permission==='denied'){renderPermissionOffer('Разрешение пока выключено. Откройте настройки сайта и включите его.');return}
  const generation=session;offerBusy=true;primary.disabled=true;primary.textContent='Подключаем…';
  try{const ok=await enableOfficePush(true);if(generation===session&&ok)removePermissionOffer()}
  catch(e){if(generation===session){offerDismissed='';renderPermissionOffer(String(e?.message||'Не получилось подключить. Попробуйте ещё раз.'))}}
  finally{if(generation===session){offerBusy=false;if(primary.isConnected){primary.disabled=false;primary.textContent=mode==='connect'?'Подключить':'Разрешить'}refreshPermissionOffer()}}
 };
 buttons.append(primary,later);box.replaceChildren(title,detail,feedback,buttons)
}
async function refreshPermissionOffer(){
 if(!offerActive||!uid||!ready||!pushSupported()||document.hidden)return;
 const permission=Notification.permission;
 if(permission!==offerLastPermission){offerLastPermission=permission;offerDismissed='';offerAttempted=false;if(permission!=='granted'){syncReady=false;deviceId=''}}
 if(permission!=='granted'){renderPermissionOffer();return}
 if(syncReady){removePermissionOffer();return}
 if(offerBusy)return;
 if(offerAttempted){renderPermissionOffer();return}
 offerAttempted=true;offerBusy=true;const generation=session;removePermissionOffer();
 try{if(await enableOfficePush(false))return}catch{}
 finally{if(generation===session){offerBusy=false;if(!syncReady)renderPermissionOffer()}}
}
export function startPermissionOffer(){
 offerActive=true;refreshPermissionOffer();
 // Chrome/Firefox can report changes after site settings have been modified.
 const generation=session;
 if(navigator.permissions?.query)navigator.permissions.query({name:'notifications'}).then(p=>{if(generation===session)p.onchange=()=>{if(generation===session)refreshPermissionOffer()}}).catch(()=>{})
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshPermissionOffer()});
window.addEventListener?.('focus',refreshPermissionOffer);
