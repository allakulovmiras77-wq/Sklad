const CACHE_VERSION='sklad-v5';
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
self.addEventListener('message',e=>{
 if(e.data?.type!=='OFFICE_IDENTITY'||typeof e.data.uid!=='string'||e.data.uid.length>128)return;
 currentOfficeUid=e.data.uid;
 e.waitUntil(identityStore('readwrite',s=>s.put(currentOfficeUid,'uid')).catch(()=>{}))
});
async function knownOfficeUid(){if(currentOfficeUid!==null)return currentOfficeUid;try{return await identityStore('readonly',s=>s.get('uid'))||''}catch{return ''}}
self.addEventListener('push', e => {
 let d = {};
 try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
 e.waitUntil((async()=>{
  const office=String(d.kind||'').startsWith('office-'),task=d.kind==='office-task';
  if(office&&d.recipientUid){
   const owner=await knownOfficeUid();
   if(owner!==d.recipientUid){
    // A stale or unregistered browser must not disclose another employee's private messages.
    return;
   }
  }
  const data={url:d.url||'./',kind:d.kind||'',eventId:d.eventId||''};
  const opts={body:d.body||'',icon:'icon-192.png',badge:'icon-192.png',tag:d.tag||'lt-qr',renotify:true,silent:false,requireInteraction:task,vibrate:task?[350,180,350,180,350]:[180,90,180],data};
  if(office){
   const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   for(const c of list)c.postMessage({type:'OFFICE_PUSH',payload:d});
  }
  await self.registration.showNotification(d.title||'LT Склад',opts);
 })());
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
