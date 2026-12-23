const CACHE_VERSION='sklad-v16.1';
// Installation and activation must not fail because an old cache is inaccessible.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 try{for(const k of await caches.keys())if(k!==CACHE_VERSION&&(k==='sklad'||k.startsWith('sklad-v')))try{await caches.delete(k)}catch{}}catch{}
 try{await self.clients.claim()}catch{}
})()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const c = res.clone(); caches.open(CACHE_VERSION).then(ch => ch.put(r, c)).catch(() => {}); }
    return res;
  }).catch(() => caches.match(r)));
});

// Persist the current account across worker restarts; prevent old account push details
// appearing after a different employee signs in on the same browser profile.
let currentOfficeUid=null;
function identityStore(mode,fn){
 return new Promise((resolve,reject)=>{
  const q=indexedDB.open('lt-office-worker-v3',1);
  q.onupgradeneeded=()=>q.result.createObjectStore('state');
  q.onerror=()=>reject(q.error);
  q.onsuccess=()=>{const db=q.result;let tx;try{tx=db.transaction('state',mode);const req=fn(tx.objectStore('state'));tx.oncomplete=()=>{const result=req.result;db.close();resolve(result)};tx.onerror=()=>{db.close();reject(tx.error)};tx.onabort=()=>{db.close();reject(tx.error)}}catch(e){db.close();reject(e)}}
 })
}
async function knownOfficeUid(){if(currentOfficeUid!==null)return currentOfficeUid;try{const stored=await identityStore('readonly',s=>s.get('uid'));return typeof stored==='string'?stored:null}catch{return null}}
let queue=Promise.resolve(),workerSeen=new Set();
const serialized=fn=>{const job=queue.then(fn);queue=job.catch(()=>{});return job};
async function showOfficeNotification(d,local=false){
 const kind=String(d.kind||''),recipient=d.recipientUid,eventId=d.eventId;
 if(!['office-chat','office-task','office-test'].includes(kind)||typeof recipient!=='string'||typeof eventId!=='string'||eventId.length>350)return {handled:true,shown:false};
 const current=await knownOfficeUid();
 // A known different account or an explicit logout must never see this push.
 if(current!==null&&current!==recipient)return {handled:true,shown:false};
 // If browser storage was unavailable after a restart, only a generic alert
 // may be displayed. Never reveal names, message text or the chat address.
 const verified=current===recipient,task=kind==='office-task',isCall=String(eventId).startsWith('call:');if(isCall&&Number(d.expiresAt)>0&&d.expiresAt<=Date.now())return {handled:true,shown:false};const key=recipient+':'+eventId;
 if(!verified&&local)return {handled:true,shown:false};
 const known=workerSeen.has(key)||await identityStore('readonly',s=>s.get('alerts:'+recipient)).then(x=>Array.isArray(x)&&x.some(v=>v.id===eventId)).catch(()=>false);
 if(!known){
  const data=verified?{url:d.url||'office.html',kind,eventId}:{url:'office.html',kind:'office-generic'};
  const opts={body:verified?String(d.body||'').slice(0,300):'Откройте рабочую программу, чтобы проверить новые сообщения и задания.',icon:'icon-192.png',badge:'icon-192.png',tag:verified?(d.tag||'office-'+eventId):'lt-office-generic',renotify:true,silent:false,requireInteraction:task||isCall,vibrate:task||isCall?[350,180,350,180,350]:[180,90,180],data};
  try{await self.registration.showNotification(verified?String(d.title||'LT Склад').slice(0,190):'LT Склад · новое уведомление',opts)}catch(e){
   // Even if the OS refuses its popup, let an open authorized page play sound.
   if(!local&&verified){const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const c of list)c.postMessage({type:'OFFICE_PUSH',payload:d})}
   return {handled:true,shown:false}
  }
  workerSeen.add(key);if(workerSeen.size>500)workerSeen.delete(workerSeen.values().next().value);
  // Bounded persistent history survives worker restarts.
  try{await identityStore('readwrite',store=>{const req=store.get('alerts:'+recipient);req.onsuccess=()=>{const old=Array.isArray(req.result)?req.result:[];store.put([...old.filter(x=>x.id!==eventId&&Date.now()-x.at<172800000),{id:eventId,at:Date.now()}].slice(-350),'alerts:'+recipient)};return req})}catch{}
 }
 if(!local&&verified){const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const c of list)c.postMessage({type:'OFFICE_PUSH',payload:d})}
 return {handled:true,shown:!known||verified}
}
self.addEventListener('message',e=>{
 const d=e.data||{},reply=v=>{try{e.ports?.[0]?.postMessage(v)}catch{}};
 if(d.type==='OFFICE_IDENTITY'&&typeof d.uid==='string'&&d.uid.length<=128){
  const next=d.uid;currentOfficeUid=next;
  e.waitUntil(identityStore('readwrite',s=>s.put(next,'uid')).then(()=>reply({bound:true})).catch(()=>reply({bound:true,persistent:false})));return
 }
 if(d.type==='OFFICE_LOCAL_ALERT')e.waitUntil(serialized(()=>showOfficeNotification(d.payload||{},true)).then(reply).catch(()=>reply({handled:false})))
});
self.addEventListener('push',e=>{
 let d={};try{d=e.data?e.data.json():{}}catch{d={body:e.data?e.data.text():''}}
 if(String(d.kind||'').startsWith('office-')){e.waitUntil(serialized(()=>showOfficeNotification(d,false)));return}
 // QR attendance reminders keep their original behavior.
 e.waitUntil(self.registration.showNotification(d.title||'LT Склад',{body:d.body||'',icon:'icon-192.png',badge:'icon-192.png',tag:d.tag||'lt-qr',renotify:true,silent:false,vibrate:[180,90,180],data:{url:d.url||'./',kind:d.kind||'',eventId:d.eventId||''}}))
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const raw = e.notification.data?.url || './';
  const target = new URL(raw, self.registration.scope);
  const scope = new URL(self.registration.scope);
  if (target.origin !== scope.origin || !target.pathname.startsWith(scope.pathname)) return;
  const office = String(e.notification.data?.kind || '').startsWith('office-');
  e.waitUntil(clients.matchAll({type:'window', includeUncontrolled:true}).then(async list => {
    if (office) {
      if(String(e.notification.data?.eventId||'').startsWith('call:')){
        const active=list.find(c=>c.visibilityState==='visible'&&/\/(index(?:x1)?|team|sewing|moscow|office|work|director|cutter)\.html$/.test(new URL(c.url).pathname));
        if(active){try{return await active.focus()}catch{}}
      }
      const current = list.find(c => new URL(c.url).pathname === target.pathname && 'focus' in c);
      if (current) {
        try { const next=await current.navigate(target.href); return (next||current).focus(); } catch (_) {}
      }
      return clients.openWindow(target.href);
    }
    for (const c of list) { if ('focus' in c) return c.focus(); }
    return clients.openWindow(target.href);
  }));
});
