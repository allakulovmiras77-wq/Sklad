// LT Office v6: foreground alarm + system Web Push. No external audio assets.
const VAPID='BC3BGD4LE3xmqFPArNHMC0mXa3WcQv5FsROz5sv_45AjYCcX8hDgN47T-uzDVSQWv1WFNBV-aail1j0VSQ7OuWM';
const keyBytes=s=>Uint8Array.from(atob((s+'='.repeat((4-s.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
export const chatAlertId=(chat,mid)=>'chat:'+chat+':'+mid;
export const taskAlertId=(id,due,now)=>'task:'+id+':'+due+':'+Math.max(0,Math.floor((now-due)/1800000));
let uid='',db=null,ctx=null,chatEnabled=true,ready=false,chatBaseline=null,tasks=[],pendingAlarm=null,registration=null,syncPromise=null,syncReady=false,deviceId='',session=0;
let lastAlarm=0,lastChime=0,timer=null,bannerTimer=null,seen=new Map();
let pushFailure='',workerPromise=null,officeCall=null,lastSyncAt=0,lastRetryAt=0,taskNodes=[],activeTaskId='',testReceipts=new Map();
const workerError='Браузер не запустил службу уведомлений. Закройте все вкладки LT Склад, откройте программу снова и нажмите «Подключить». Если повторится, проверьте в Chrome или Edge.';
const validId=v=>typeof v==='string'&&v.length>0&&v.length<350;
function soundEnabled(){try{return localStorage.getItem('lt-office-sound-v3:' + uid)!=='off'}catch{return true}}
export function soundState(){return soundEnabled()}
export function setSoundState(on){try{localStorage.setItem('lt-office-sound-v3:'+uid,on?'on':'off')}catch{}if(on)unlockAudio();else{stopTaskAlarm();pendingAlarm=null}renderAudioOffer()}
function removeAudioOffer(){document.getElementById('ltOfficeAudioOffer')?.remove()}
function renderAudioOffer(){
 if(!uid||!ready||!soundEnabled()||ctx?.state==='running'||!(window.AudioContext||window.webkitAudioContext)){removeAudioOffer();return}
 if(!document.body||document.getElementById('ltOfficeAudioOffer'))return;
 const b=document.createElement('button');b.type='button';b.id='ltOfficeAudioOffer';b.textContent='🔔 Включить звук заданий и чата';b.setAttribute('aria-label','Включить звуковые оповещения');
 Object.assign(b.style,{position:'fixed',zIndex:'2147483644',bottom:'max(85px, calc(env(safe-area-inset-bottom) + 80px))',left:'12px',maxWidth:'calc(100vw - 24px)',padding:'12px 16px',border:'1px solid #78b4d7',borderRadius:'13px',background:'#173b52',color:'#f2f7ff',font:'600 13px system-ui',boxShadow:'0 4px 18px #0005',cursor:'pointer'});
 b.onclick=async()=>{const ok=await testSound('office-chat');if(ok)removeAudioOffer();else b.textContent='Разрешите звук сайта в браузере'};document.body.append(b)
}
function unlockAudio(){
 try{
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return false;
  if(!ctx||ctx.state==='closed'){ctx=new AC();ctx.onstatechange=renderAudioOffer}
  const pending=()=>{renderAudioOffer();if(pendingAlarm&&Date.now()-pendingAlarm.at<120000){const p=pendingAlarm;pendingAlarm=null;playSignal(p.kind,false,p.taskId)}};
  if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume().then(pending).catch(renderAudioOffer);else if(ctx.state==='running')pending();
  return true
 }catch{return false}
}
for(const ev of ['click','keydown','pointerdown','touchend'])document.addEventListener(ev,()=>{if(uid&&soundEnabled())unlockAudio()},{capture:true,passive:true});
function stopTaskAlarm(){for(const o of taskNodes.splice(0))try{o.stop()}catch{}activeTaskId=''}
function taskIdOf(d){return d.kind==='office-task'&&typeof d.eventId==='string'?d.eventId.split(':')[1]||'':''}
function playSignal(kind,force=false,taskId=''){
 if(!soundEnabled()&&!force)return false;
 if(!ctx||ctx.state!=='running'){if(!force&&(!pendingAlarm||kind==='office-task'))pendingAlarm={kind,at:Date.now(),taskId};renderAudioOffer();return false}
 const now=Date.now(),task=kind==='office-task';
 if(!force&&(task?now-lastAlarm<12000:now-lastChime<220))return true;
 if(task){stopTaskAlarm();lastAlarm=now;activeTaskId=taskId}else lastChime=now;
 // Original alarm: five repeating three-note phrases, about 12 seconds.
 const notes=task?Array.from({length:5},(_,i)=>[[i*2.4,784,.34],[i*2.4+.45,988,.34],[i*2.4+.90,1175,.60]]).flat():[[0,880,.12],[.13,1175,.2]];
 try{const start=ctx.currentTime+.025;for(const [offset,hz,duration] of notes){const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.value=hz;const t=start+offset;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(task?.22:.12,t+.025);g.gain.exponentialRampToValueAtTime(.0001,t+duration);o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+duration+.01);if(task)taskNodes.push(o);o.onended=()=>{o.disconnect();g.disconnect();if(task){taskNodes=taskNodes.filter(n=>n!==o);if(!taskNodes.length)activeTaskId=''}}}return true}catch{return false}
}
export function audioStatus(){return !soundEnabled()?'Звук выключен в настройках':ctx?.state==='running'?'Звук включён':'Нажмите «Сигнал задания», чтобы разрешить звук в браузере'}
export async function testSound(kind){unlockAudio();try{if(ctx?.state!=='running')await withDeadline(ctx?.resume(),1800,'Звук заблокирован')}catch{}return playSignal(kind,true)}
function safeDestination(raw){try{const x=new URL(raw,location.href);return x.origin===location.origin&&['/office.html','/team.html','/work.html'].some(p=>x.pathname.endsWith(p))?x.href:''}catch{return ''}}
function banner(d){if(document.hidden)return;let el=document.getElementById('ltOfficeAlertBanner');if(!el){el=document.createElement('div');el.id='ltOfficeAlertBanner';el.setAttribute('role','status');Object.assign(el.style,{position:'fixed',zIndex:'2147483646',top:'max(10px, env(safe-area-inset-top))',left:'50%',transform:'translateX(-50%)',width:'min(460px, calc(100vw - 24px))',boxSizing:'border-box',border:'1px solid #5192b8',borderRadius:'16px',background:'#132b43',color:'#f0f7ff',padding:'13px 14px',boxShadow:'0 8px 28px #0007',font:'14px system-ui',display:'flex',alignItems:'center',gap:'12px'});document.body.append(el)}
 const content=document.createElement('button');content.type='button';Object.assign(content.style,{background:'transparent',border:'0',padding:'0',color:'inherit',textAlign:'left',flex:'1',minWidth:'0',cursor:'pointer',font:'inherit'});
 const title=document.createElement('strong'),body=document.createElement('div');title.textContent=d.title||'LT Склад';body.textContent=d.body||'';Object.assign(body.style,{marginTop:'4px',overflowWrap:'anywhere',color:'#c1d9ec',fontSize:'13px'});content.append(title,body);content.onclick=()=>{const dest=safeDestination(d.url);el.remove();if(dest)location.href=dest};
 const x=document.createElement('button');x.type='button';x.textContent='×';x.setAttribute('aria-label','Закрыть');Object.assign(x.style,{background:'#29445c',border:'0',color:'white',borderRadius:'10px',width:'35px',height:'35px',fontSize:'23px',cursor:'pointer',flex:'none'});x.onclick=()=>{el.remove();if(d.kind==='office-task')stopTaskAlarm()};el.replaceChildren(content,x);clearTimeout(bannerTimer);bannerTimer=setTimeout(()=>el.remove(),d.kind==='office-task'?17000:6500);
}
function claim(eventId){const now=Date.now();let stored={};const k='lt-office-alert-seen-v3:'+uid;try{stored=JSON.parse(localStorage.getItem(k)||'{}')||{}}catch{}if(seen.has(eventId))return false;if(Object.hasOwn(stored,eventId)){seen.set(eventId,now);return false}seen.set(eventId,now);if(seen.size>400)seen.delete(seen.keys().next().value);stored[eventId]=now;const list=Object.entries(stored).filter(([,v])=>Number.isFinite(v)&&now-v<172800000).sort((a,b)=>b[1]-a[1]).slice(0,400);try{localStorage.setItem(k,JSON.stringify(Object.fromEntries(list)))}catch{}return true}
// Both a live database event and the server push can display the same
// notification. The worker deduplicates by recipient + eventId.
function notificationTag(d){return d.kind==='office-task'?'office-task-'+taskIdOf(d):d.kind==='office-chat'?'office-chat-'+d.eventId.slice(5).replace(':','-'):'lt-office-test'}
function workerRequest(worker,data,timeout=2200){
 if(!worker||typeof MessageChannel==='undefined')return Promise.reject(Error('Нет ответа от службы'));
 return new Promise((resolve,reject)=>{
  const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();reject(Error('Нет ответа от службы'))},timeout);
  channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data)};
  try{worker.postMessage(data,[channel.port2])}catch(e){clearTimeout(timer);channel.port1.close();reject(e)}
 })
}
async function systemFromLive(d){
 if(!('Notification'in window)||Notification.permission!=='granted')return;
 const generation=session,recipient=uid,data={...d,recipientUid:recipient,tag:notificationTag(d)};
 try{
  const reg=registration||await navigator.serviceWorker?.getRegistration();
  if(generation!==session||uid!==recipient)return;
  if(reg?.active){
   try{
    const ack=await workerRequest(reg.active,{type:'OFFICE_LOCAL_ALERT',payload:data});
    if(ack?.handled)return;
   }catch{}
   if(generation!==session||uid!==recipient)return;
   // Older worker during the rollout: keep the same OS tag as server push.
   await reg.showNotification(d.title||'LT Склад',{body:d.body||'',tag:data.tag,renotify:false,silent:false,requireInteraction:d.kind==='office-task',icon:'icon-192.png',data:{url:d.url,kind:d.kind,eventId:d.eventId}});return
  }
 }catch{}
 if(generation!==session||uid!==recipient)return;
 try{const n=new Notification(d.title||'LT Склад',{body:d.body||'',tag:data.tag,silent:false,icon:'icon-192.png'});n.onclick=()=>{n.close();const dest=safeDestination(d.url);window.focus?.();if(dest)location.href=dest}}catch{}
}
export function receiveOfficeAlert(d,fromPush=false){
 if(!uid||!ready||!d||d.recipientUid&&d.recipientUid!==uid||!validId(d.eventId)||seen.has(d.eventId)||!['office-chat','office-task'].includes(d.kind)||d.kind==='office-chat'&&!chatEnabled)return;
 const current=uid,run=()=>{if(uid!==current||!ready||!claim(d.eventId))return;banner(d);playSignal(d.kind,false,taskIdOf(d));if(!fromPush)systemFromLive(d).catch(()=>{})};
 const scheduled=()=>{if(navigator.locks?.request)navigator.locks.request('lt-office-alert:'+current,run).catch(()=>run());else run()};
 if(document.hidden)setTimeout(scheduled,ctx?.state==='running'?350:900);else scheduled()
}
export async function waitForPushReceipt(eventId,timeout=20000){
 const generation=session,start=Date.now();
 while(session===generation&&Date.now()-start<timeout){if(testReceipts.has(eventId))return true;await new Promise(r=>setTimeout(r,250))}
 return false
}
function chatPayload(c,mid,sender,preview,who){return {kind:'office-chat',recipientUid:uid,eventId:chatAlertId(c.id,mid),title:c.kind==='group'?c.title+' · '+who:who,body:preview||'Новое сообщение',url:(c.hub?'team.html?chat=':'office.html?tab=chat&chat=')+encodeURIComponent(c.id)}}
export function observeChatSummaries(rows,personName){const previous=chatBaseline;chatBaseline=new Map(rows.map(c=>[c.id,{mid:c.lastMessageId,at:c.updatedAt||0}]));if(!previous||!ready)return;
 for(const c of rows){const old=previous.get(c.id);if(!c.lastMessageId||!c.lastSender||c.lastSender===uid||c.lastMessageId===old?.mid||c.updatedAt<(old?.at||0)||Date.now()-c.updatedAt>300000)continue;
 // A deleted newest message points to an older time; do not ring for historical rows.
 if(old&&c.updatedAt<=old.at)continue;
 const who=c.lastSenderName||personName?.(c.lastSender)||'Сотрудник';receiveOfficeAlert(chatPayload(c,c.lastMessageId,c.lastSender,c.lastText,who))}
}
export function observeIncomingMessage(c,m,who){if(m.senderUid===uid)return;receiveOfficeAlert(chatPayload(c,m.id,m.senderUid,m.text?.slice(0,160)||m.attachments?.[0]?.name,who||m.senderName||'Сотрудник'))}
function tickTasks(){if(!ready||!uid)return;const now=Date.now();for(const t of tasks)if(t.assigneeUid===uid&&t.status==='open'&&Number.isFinite(t.dueAt)&&t.dueAt<=now)receiveOfficeAlert({kind:'office-task',recipientUid:uid,eventId:taskAlertId(t.id,t.dueAt,now),title:'LT Склад · срок задания',body:'Вы ещё не выполнили задание: '+t.title,url:'office.html?tab=tasks&task='+encodeURIComponent(t.id)})}
export function observeOfficeTasks(rows){tasks=rows;if(activeTaskId&&!rows.some(t=>t.id===activeTaskId&&t.status==='open'))stopTaskAlarm();if(pendingAlarm?.taskId&&!rows.some(t=>t.id===pendingAlarm.taskId&&t.status==='open'))pendingAlarm=null;tickTasks()}
export function updateAlertPrefs(prefs){chatEnabled=prefs?.chatPush!==false;ready=!!uid;tickTasks();renderAudioOffer()}
function notifyIdentity(reg){try{for(const worker of new Set([navigator.serviceWorker.controller,reg?.active,reg?.waiting].filter(Boolean)))worker.postMessage({type:'OFFICE_IDENTITY',uid})}catch{}}
export function setAlertUser(user,firestore,call=null){
 const next=user?.uid||'';if(next===uid&&db===firestore)return;
 session++;uid=next;db=firestore;officeCall=call;ready=false;chatBaseline=null;tasks=[];pendingAlarm=null;syncReady=false;syncPromise=null;deviceId='';pushFailure='';lastSyncAt=lastRetryAt=0;lastAlarm=lastChime=0;seen.clear();testReceipts.clear();stopTaskAlarm();removeAudioOffer();document.getElementById('ltOfficeAlertBanner')?.remove();resetPermissionOffer();clearInterval(timer);timer=null;
 const generation=session;if('serviceWorker'in navigator)navigator.serviceWorker.getRegistration().then(r=>{if(generation===session)notifyIdentity(r)}).catch(()=>{});
 if(uid)timer=setInterval(()=>{tickTasks();if(Date.now()-lastRetryAt>=60000)refreshPermissionOffer()},6000)
}
navigator.serviceWorker?.addEventListener('message',e=>{
 if(e.data?.type!=='OFFICE_PUSH')return;
 const d=e.data.payload;if(!d||d.recipientUid&&d.recipientUid!==uid)return;
 if(d.kind==='office-test'&&uid&&validId(d.eventId)){testReceipts.set(d.eventId,Date.now());if(testReceipts.size>20)testReceipts.delete(testReceipts.keys().next().value);playSignal('office-chat');return}
 receiveOfficeAlert(d,true)
});
navigator.serviceWorker?.addEventListener('controllerchange',()=>notifyIdentity(registration));
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tickTasks();renderAudioOffer()}});
export function pushStatus(){if(!('Notification'in window)||!('serviceWorker'in navigator)||!('PushManager'in window))return 'Этот браузер не поддерживает системные уведомления';if(Notification.permission==='denied')return 'Заблокированы в браузере — разрешите на устройстве';if(syncReady)return 'Это устройство зарегистрировано';if(Notification.permission==='granted')return pushFailure||'Разрешение получено, проверьте регистрацию';return 'Уведомления ещё не разрешены'}
function withDeadline(p,ms,label){
 let timer;return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),ms)})]).finally(()=>clearTimeout(timer))
}
// Use the existing registration for this exact application scope. Do not
// unregister it: QR reminders and office messages share the same subscription.
// Register with the same defaults as index.html to avoid competing jobs.
async function activeOfficeWorker(){
 if(workerPromise)return workerPromise;
 const sw=navigator.serviceWorker,url=new URL('sw.js',location.href),scope=new URL('./',url).href;
 const matches=r=>r?.scope===scope;
 const existing=async()=>{try{const r=await withDeadline(sw.getRegistration(scope),4000,'Время ожидания регистрации');return matches(r)?r:null}catch{return null}};
 const active=async r=>{
  if(matches(r)&&r.active)return r;
  const readyReg=await withDeadline(sw.ready,9000,'Время ожидания запуска службы уведомлений');
  if(matches(readyReg)&&readyReg.active)return readyReg;
  throw Error('Не найдена активная служба LT Склад')
 };
 workerPromise=(async()=>{
  let last;
  for(let attempt=0;attempt<2;attempt++){
   try{
    const current=await existing();
    if(current?.active){
     // On the office page, keep the worker up to date without interrupting
     // the active subscription. The main page already requests registration.
     if(attempt===0&&location.pathname?.endsWith('/office.html')&&!current.installing&&!current.waiting)try{Promise.resolve(current.update?.()).catch(()=>{})}catch{}
     return current
    }
    const candidate=current||await withDeadline(sw.register(url.href),9000,'Время ожидания регистрации службы уведомлений');
    return await active(candidate)
   }catch(e){
    last=e;
    const recovered=await existing();if(recovered?.active)return recovered;
    if(attempt===0&&!/SecurityError|NotAllowedError/i.test(e?.name||''))await new Promise(r=>setTimeout(r,650));else break
   }
  }
  console.warn('LT Office: service worker registration:',last?.name||'',last?.message||'');
  throw Error(workerError)
 })();
 try{return await workerPromise}finally{workerPromise=null}
}
export async function enableOfficePush(requestPermission=false){
 if(!uid||!db||!('Notification'in window)||!('serviceWorker'in navigator)||!('PushManager'in window))throw Error('Уведомления недоступны в этом браузере');
 if(requestPermission)unlockAudio();
 if(Notification.permission!=='granted'){
  if(!requestPermission)return false;
  if(Notification.permission==='denied')throw Error('Откройте настройки сайта в браузере и разрешите уведомления');
  if(await Notification.requestPermission()!=='granted')throw Error('Разрешите уведомления в настройках браузера')
 }
 if(syncPromise)return syncPromise;const generation=session,u=uid,call=officeCall;
 pushFailure='';
 syncPromise=(async()=>{const reg=await activeOfficeWorker();if(session!==generation)return false;registration=reg;notifyIdentity(reg);let sub=await withDeadline(reg.pushManager.getSubscription(),10000,'Браузер не ответил при проверке push-подписки. Попробуйте подключиться снова.');const expected=keyBytes(VAPID);
  if(sub?.options?.applicationServerKey){const actual=new Uint8Array(sub.options.applicationServerKey);if(actual.length!==expected.length||actual.some((v,i)=>v!==expected[i]))throw Error('Подписка создана с другим ключом. Отключите и снова разрешите уведомления сайта.')}
  if(!sub){try{sub=await withDeadline(reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:expected}),12000,'Время ожидания push-подписки')}catch(e){console.warn('LT Office: push subscription:',e?.name,e?.message);throw Error('Браузер не создал push-подписку. Проверьте интернет и разрешения сайта. Если повторится, попробуйте Chrome или Edge.')}}
  if(session!==generation)return false;
  if(!call)throw Error('Не подключён сервер офиса');
  const res=await withDeadline(call({action:'registerOfficePush',sub:JSON.parse(JSON.stringify(sub))}),20000,'Сервер не подтвердил регистрацию устройства');
  const key=res?.data?.deviceId;if(typeof key!=='string'||! /^[a-f0-9]{64}$/.test(key))throw Error('Сервер не вернул идентификатор устройства');
  if(session!==generation)return false;
  notifyIdentity(reg);
  try{await workerRequest(reg.active,{type:'OFFICE_IDENTITY',uid:u})}catch{}
  if(session!==generation)return false;deviceId=key;syncReady=true;lastSyncAt=Date.now();pushFailure='';removePermissionOffer();return true
 })();try{return await syncPromise}catch(e){if(session===generation){syncReady=false;pushFailure=String(e?.message||'Не удалось подключить уведомления')}throw e}finally{if(session===generation)syncPromise=null}
}
export function registeredDevice(){return syncReady?deviceId:''}
export async function showLocalTest(){if(Notification.permission!=='granted')throw Error('Сначала включите системные уведомления');const reg=await activeOfficeWorker();await reg.showNotification('LT Склад · проверка',{body:'Системное уведомление на этом устройстве',icon:'icon-192.png',tag:'lt-office-local-test',silent:false,renotify:true,vibrate:[200,100,200],data:{url:'office.html?tab=tasks',kind:'office-task'}})}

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
 if(mode==='connect'&&!message)message=pushFailure;
 if(box&&box.dataset.mode===mode&&box.dataset.feedback===message)return;
 if(!box){box=document.createElement('aside');box.id='ltOfficePermissionOffer';box.setAttribute('role','region');box.setAttribute('aria-label','Уведомления LT Склад');document.body.append(box)}
 box.dataset.mode=mode;box.dataset.feedback=message;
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
 if(permission!==offerLastPermission){offerLastPermission=permission;offerDismissed='';offerAttempted=false;if(permission!=='granted'){syncReady=false;deviceId='';pushFailure=''}}
 if(permission!=='granted'){renderPermissionOffer();return}
 if(syncReady&&Date.now()-lastSyncAt<1800000){removePermissionOffer();return}
 if(offerBusy)return;
 if(offerAttempted&&Date.now()-lastRetryAt<60000){renderPermissionOffer();return}
 lastRetryAt=Date.now();offerAttempted=true;offerBusy=true;const generation=session;removePermissionOffer();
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
