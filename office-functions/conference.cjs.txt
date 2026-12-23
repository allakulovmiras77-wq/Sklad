'use strict';
// Private conference signaling, bounded to eight authenticated employees.
module.exports=function conference({db,identity,fail,id,data,ref,col,slot,pair,hash,iceConfig,sdpValue,iceValue,setupPush,sendPush}){
 const LEASE=120000, INVITE=60000, MAX=8, MAX_TIME=14400000;
 const roomRef=x=>ref('hub_conferences',x);
 const media=d=>({micOn:d.micOn===true,camOn:d.camOn===true,screenOn:d.screenOn===true});
 const live=(p,now)=>p&&['invited','joined'].includes(p.state)&&p.until>now;
 const roomLive=(r,now)=>r&&r.status==='open'&&r.expiresAt>now&&r.createdAt+MAX_TIME>now;
 const verify=(r,a,now)=>{if(!roomLive(r,now)||!r.members?.includes(a.uid)||!live(r.participants?.[a.uid],now))fail('Конференция завершена или приглашение истекло','failed-precondition');return r.participants[a.uid]};
 const device=(r,a,d,now)=>{const p=verify(r,a,now);if(p.state!=='joined'||p.device!==id(d.device))fail('Конференция открыта на другом устройстве','permission-denied');return p};
 async function canInvite(a,b){
  if(!b||a.uid===b.uid)return false;
  const k=pair(a.uid,b.uid), c=data(await ref('hub_chats',k).get());
  if(c?.closed||c?.purging)return false;
  if(a.role!=='office'&&b.role==='office'){
   const req=data(await ref('hub_requests',k).get());
   return !!(c?.members?.includes(a.uid)&&c.members.includes(b.uid))||req?.status==='accepted'||(a.role==='sew'?b.prefs.allowSewDirect:b.prefs.allowMoscowDirect)===true;
  }return true;
 }
 async function create(a,d){
  const r=roomRef(d.roomId),token=id(d.device);
  if(!Array.isArray(d.members)||d.members.length<1||d.members.length>=MAX)fail('Выберите от 1 до 7 сотрудников');
  const ids=[...new Set(d.members.map(id))];if(ids.length!==d.members.length||ids.includes(a.uid))fail('Некорректный список участников');
  const people=await Promise.all(ids.map(x=>identity(x)));
  for(const b of people)if(!await canInvite(a,b))fail('Нет разрешения на приглашение одного из сотрудников. Сначала получите согласие в личном чате.','permission-denied');
  const all=[a,...people],now=Date.now();
  const result=await db.runTransaction(async tx=>{
   const [prior,...slots]=await Promise.all([tx.get(r),...all.map(p=>tx.get(slot(p.uid)))]);
   const old=data(prior);if(old){if(old.host!==a.uid||old.participants?.[a.uid]?.device!==token)fail('Нет доступа','permission-denied');return {created:false,roomId:r.id}}
   if(slots.some(s=>{const x=data(s);return x?.callId&&x.expiresAt>now}))fail('Один из участников уже занят звонком','failed-precondition');
   if(data(slots[0])?.startedAt>now-4000)fail('Подождите несколько секунд','resource-exhausted');
   const members=all.map(p=>p.uid);let participants={};
   for(const p of all){const host=p.uid===a.uid,until=now+(host?LEASE:INVITE);participants={...participants,[p.uid]:{name:p.name,state:host?'joined':'invited',until,device:host?token:'',...media(host?d:{})}};tx.set(slot(p.uid),{kind:'conference',callId:r.id,expiresAt:until,startedAt:now})}
   tx.set(r,{host:a.uid,hostName:a.name,members,participants,status:'open',createdAt:now,expiresAt:now+LEASE});return {created:true,roomId:r.id};
  });
  if(result.created){try{setupPush();await Promise.allSettled(people.filter(p=>p.prefs.chatPush!==false).map(p=>sendPush(p.uid,{kind:'office-chat',eventId:'call:conference:'+r.id,expiresAt:now+INVITE,tag:'lt-conf-'+r.id,title:({ru:'Входящая видеоконференция',uz:'Videoanjumanga taklif',kaa:'Видеоконференцияға шақырыў'})[p.prefs.language]||'Входящая видеоконференция',body:a.name,url:'team.html?conference='+encodeURIComponent(r.id)})))}catch(e){console.warn('Conference push',e?.code||'unavailable')}}
  return result;
 }
 async function join(a,d){
  const r=roomRef(d.roomId),token=id(d.device);
  return db.runTransaction(async tx=>{
   const [snap,ss]=await Promise.all([tx.get(r),tx.get(slot(a.uid))]),v=data(snap),now=Date.now(),p=verify(v,a,now);
   if(p.state==='joined'&&p.device!==token)fail('Конференция уже принята на другом устройстве','failed-precondition');
   if(data(ss)?.callId!==r.id||data(ss)?.kind!=='conference')fail('Приглашение недоступно','failed-precondition');
   const until=Math.min(now+LEASE,v.createdAt+MAX_TIME);
   tx.update(r,{participants:{...v.participants,[a.uid]:{...p,state:'joined',device:token,until,...media(d)}},expiresAt:Math.max(v.expiresAt,until)});
   tx.set(slot(a.uid),{kind:'conference',callId:r.id,expiresAt:until,startedAt:v.createdAt});return {ok:true};
  })
 }
 async function change(a,d,op){
  const r=roomRef(d.roomId);
  return db.runTransaction(async tx=>{
   const v=data(await tx.get(r)),now=Date.now();
   if(!v||!v.members?.includes(a.uid))fail('Нет доступа','permission-denied');
   if(v.status!=='open')return {ended:true};
   const p=v.participants[a.uid];
   if(op==='decline'){if(p.state!=='invited')fail('Приглашение уже обработано','failed-precondition')}
   else device(v,a,d,now);
   const ss=await Promise.all(v.members.map(u=>tx.get(slot(u)))),participants={...v.participants};
   const end=op==='leave'&&a.uid===v.host||!live(participants[v.host],now)||v.createdAt+MAX_TIME<=now;
   for(let i=0;i<v.members.length;i++){const uid=v.members[i],cur=participants[uid],s=data(ss[i]);
    if(end||!live(cur,now)||uid===a.uid&&op!=='touch'){participants[uid]={...cur,state:cur.state==='invited'?'declined':'left',until:0,device:''};if(s?.kind==='conference'&&s.callId===r.id)tx.set(slot(uid),{callId:'',expiresAt:0,startedAt:v.createdAt})}
    else if(uid===a.uid){if(s?.callId!==r.id||s.kind!=='conference')fail('Соединение потеряно','failed-precondition');const until=Math.min(now+LEASE,v.createdAt+MAX_TIME);participants[uid]={...cur,until,...(typeof d.micOn==='boolean'?media(d):{})};tx.set(slot(uid),{kind:'conference',callId:r.id,expiresAt:until,startedAt:v.createdAt})}
   }
   const expiresAt=end?now:Math.max(...Object.values(participants).filter(x=>x.state==='joined').map(x=>x.until),now);
   tx.update(r,{participants,status:end?'ended':'open',expiresAt});return {ended:end};
  })
 }
 async function signal(a,d){
  const r=roomRef(d.roomId),to=id(d.to),items=d.items;
  if(to===a.uid||!Array.isArray(items)||items.length<1||items.length>12)fail('Некорректное подключение');
  const cleaned=items.map(x=>{const key=id(x.key),round=id(x.round);let value;
   if(['offer','answer'].includes(x.type))value=sdpValue(x.value,x.type);
   else if(x.type==='ice')value=iceValue(x.value);
   else if(x.type==='restart')value={};
   else fail('Некорректный сигнал');
   return {key,round,type:x.type,value}
  });
  if(new Set(cleaned.map(x=>x.key)).size!==cleaned.length)fail('Повтор сигнала');
  return db.runTransaction(async tx=>{
   const v=data(await tx.get(r)),now=Date.now(),p=device(v,a,d,now),target=v.participants[to];
   if(!v.members.includes(to)||!live(target,now)||target.state!=='joined')fail('Участник вышел','failed-precondition');
   const refs=cleaned.map(x=>r.collection('mail').doc(to).collection('signals').doc(hash(a.uid+':'+x.key)));
   const counter=r.collection('limits').doc(hash(a.uid+':'+to));
   const [previous,...ss]=await Promise.all([tx.get(counter),...refs.map(x=>tx.get(x))]),count=ss.filter(s=>!s.exists).length,used=data(previous)?.count||0;
   if(used+count>500)fail('Лимит сигналов конференции','resource-exhausted');
   cleaned.forEach((x,i)=>{if(!ss[i].exists)tx.set(refs[i],{from:a.uid,fromDevice:p.device,toDevice:target.device,round:x.round,type:x.type,value:x.value,at:now})});
   if(count)tx.set(counter,{count:used+count});return {ok:true};
  })
 }
 async function clean(now){
  const q=await col('hub_conferences').where('expiresAt','<=',now).limit(30).get();
  for(const s of q.docs){
   const remove=await db.runTransaction(async tx=>{
    const v=data(await tx.get(s.ref));if(!v||v.expiresAt>now)return false;
    const ss=await Promise.all(v.members.map(u=>tx.get(slot(u))));
    v.members.forEach((u,i)=>{const x=data(ss[i]);if(x?.kind==='conference'&&x.callId===s.id)tx.set(slot(u),{callId:'',expiresAt:0,startedAt:v.createdAt})});
    tx.update(s.ref,{status:'ended',expiresAt:0});return true;
   });if(remove)await db.recursiveDelete(s.ref);
  }
 }
 async function dispatch(a,d){
  switch(d.action){
   case 'conferenceCreate':return create(a,d);
   case 'conferenceJoin':return join(a,d);
   case 'conferenceTouch':return change(a,d,'touch');
   case 'conferenceLeave':return change(a,d,'leave');
   case 'conferenceDecline':return change(a,d,'decline');
   case 'conferenceSignal':return signal(a,d);
   case 'conferenceConfig':return iceConfig(a);
   default:fail('Неизвестное действие');
  }
 }
 return {dispatch,clean};
};
