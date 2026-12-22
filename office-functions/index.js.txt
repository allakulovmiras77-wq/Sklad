'use strict';
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const {getAuth}=require('firebase-admin/auth');
const {getStorage}=require('firebase-admin/storage');
const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {onSchedule}=require('firebase-functions/v2/scheduler');
const {onDocumentCreated}=require('firebase-functions/v2/firestore');
const {defineSecret}=require('firebase-functions/params');
const {createHash,randomUUID}=require('node:crypto');
const webpush=require('web-push');
const C=require('./core.cjs');
initializeApp();
const db=getFirestore(), auth=getAuth(), storage=getStorage(), REGION='us-central1';
const VAPID=defineSecret('OFFICE_VAPID_PRIVATE_KEY');
const PUB='BC3BGD4LE3xmqFPArNHMC0mXa3WcQv5FsROz5sv_45AjYCcX8hDgN47T-uzDVSQWv1WFNBV-aail1j0VSQ7OuWM';
const fail=(m,c='invalid-argument')=>{throw new HttpsError(c,m)};
const str=(x,n,required=false)=>{if(typeof x!=='string')x='';x=x.trim();if(x.length>n||required&&!x)fail('Проверьте заполнение полей');return x};
const id=x=>{if(!C.safeId(x))fail('Некорректный идентификатор');return x};
const refs=(uid)=>['users','hr_sew_profiles','msk_profiles','cut_profiles','dir_profiles'].map(c=>db.doc(c+'/'+uid));
const row=s=>s.exists?s.data():null;
async function accessUid(uid,email=null){
 if(!C.safeId(uid))return false;
 if(!email){try{const a=await auth.getUser(uid);if(a.disabled)return false;email=a.email||''}catch{return false}}
 if(String(email).toLowerCase()===C.OWNER)return true;
 const snaps=await db.getAll(...refs(uid));
 return C.isOffice(email,...snaps.map(row));
}
async function actor(req){const uid=req.auth?.uid,email=req.auth?.token?.email||'';if(!uid||!await accessUid(uid,email))fail('Доступ только сотрудникам офиса','permission-denied');return uid}
const chatRef=c=>db.doc('office_chats/'+id(c)), taskRef=t=>db.doc('office_tasks/'+id(t));
const member=(snap,uid)=>{if(!snap.exists||!snap.data().members.includes(uid))fail('Нет доступа к беседе','permission-denied');return snap.data()};
const can=(chat,uid,right)=>{if(!C.can(chat,uid,right))fail('Недостаточно прав','permission-denied')};
const validateMembers=async (v,uid,max=50)=>{if(!Array.isArray(v)||v.length>max)fail('Слишком много участников');let ids=[...new Set(v.map(id))].filter(x=>x!==uid);if(ids.length&&!(await Promise.all(ids.map(x=>accessUid(x)))).every(Boolean))fail('Один из сотрудников недоступен','permission-denied');return ids};
const docData=(snap)=>({id:snap.id,...snap.data()});
async function displayNameFor(uid){
 const [profile,user]=await db.getAll(db.doc('office_story_profiles/'+uid),db.doc('users/'+uid));
 const p=profile.data()||{},u=user.data()||{};let label=[p.first,p.last].filter(x=>typeof x==='string'&&x.trim()).join(' ').trim()||u.name;
 if(typeof label!=='string'||!label.trim()){try{const a=await auth.getUser(uid);label=a.displayName||String(a.email||'').split('@')[0]}catch{}}
 return String(label||'Сотрудник').replace(/[\r\n\t]+/g,' ').trim().slice(0,120)||'Сотрудник'
}

async function directory(uid){
 const [users,sew,msk,cut,dir,profiles]=await Promise.all(['users','hr_sew_profiles','msk_profiles','cut_profiles','dir_profiles','office_story_profiles'].map(c=>db.collection(c).get()));
 const maps=[sew,msk,cut,dir,profiles].map(s=>new Map(s.docs.map(d=>[d.id,d.data()])));
 const U=new Map(users.docs.map(d=>[d.id,d.data()]));
 try{const owner=await auth.getUserByEmail(C.OWNER);if(!U.has(owner.uid))U.set(owner.uid,{name:'Владелец'})}catch{}
 const keys=[...U.keys()];const output=[];
 for(let i=0;i<keys.length;i+=100){
  const a=await auth.getUsers(keys.slice(i,i+100).map(uid=>({uid})));
  for(const u of a.users){if(u.disabled||!C.isOffice(u.email||'',U.get(u.uid),...maps.slice(0,4).map(m=>m.get(u.uid))))continue;
   const p=maps[4].get(u.uid)||{},name=[p.first,p.last].filter(Boolean).join(' ').trim()||U.get(u.uid)?.name||u.displayName||String(u.email||'').split('@')[0]||'Сотрудник';
   output.push({uid:u.uid,name:String(name).slice(0,150),emoji:typeof p.emoji==='string'?p.emoji.slice(0,20):'',photo:typeof p.photo==='string'&&p.photo.length<=100000?p.photo:'',owner:String(u.email||'').toLowerCase()===C.OWNER});
  }
 }
 return output.sort((a,b)=>a.name.localeCompare(b.name,'ru'));
}
async function createTask(uid,d){
 const title=str(d.title,160,true),description=str(d.description,2000),due=d.dueAt,repeat=d.repeat||'none';
 if(!['none','daily','weekly'].includes(repeat)||!C.dueValid(due,Date.now()))fail('Укажите корректный срок');
 const others=await validateMembers(d.assignees,uid),assignees=[...new Set([...(d.assignees.includes(uid)?[uid]:[]),...others])];if(!assignees.length)fail('Выберите сотрудников');
 const batch=db.batch(),now=Date.now(),ids=[];
 for(const assigneeUid of assignees){
  const t=db.collection('office_tasks').doc(),series=repeat==='none'?null:db.collection('office_task_series').doc();
  const base={creatorUid:uid,assigneeUid,title,description,repeat,seriesId:series?.id||'',createdAt:now,dueAt:due,status:'open',nextReminderAt:due};
  batch.set(t,base);ids.push(t.id);
  if(series){const nextDue=due+C.interval(repeat);batch.set(series,{creatorUid:uid,assigneeUid,title,description,repeat,active:true,nextDue,nextCreateAt:C.nextStart(nextDue),createdAt:now})}
 }
 await batch.commit();return {ids};
}
async function taskAction(uid,d){
 const ref=taskRef(d.taskId),op=d.operation;
 return db.runTransaction(async tx=>{
  const snap=await tx.get(ref);if(!snap.exists)fail('Задача не найдена','not-found');let t=snap.data();
  const creator=t.creatorUid===uid,assignee=t.assigneeUid===uid;if(!creator&&!assignee)fail('Нет доступа','permission-denied');
  const now=Date.now();
  if(op==='complete'){if(!assignee||t.status!=='open')fail('Только исполнитель может отметить задачу');tx.update(ref,{status:'done',completedAt:now,completedBy:uid,nextReminderAt:FieldValue.delete()})}
  else if(op==='reopen'){if(!assignee||t.status!=='done')fail('Нельзя вернуть задачу');tx.update(ref,{status:'open',completedAt:FieldValue.delete(),completedBy:FieldValue.delete(),nextReminderAt:Math.max(t.dueAt,now)})}
  else if(op==='cancel'){if(!creator||t.status!=='open')fail('Только автор может отменить открытую задачу');tx.update(ref,{status:'cancelled',cancelledAt:now,nextReminderAt:FieldValue.delete()})}
  else if(op==='edit'){if(!creator||t.status!=='open')fail('Только автор может изменить открытую задачу');if(!C.dueValid(d.dueAt,now))fail('Укажите новый срок');tx.update(ref,{title:str(d.title,160,true),description:str(d.description,2000),dueAt:d.dueAt,nextReminderAt:d.dueAt,editedAt:now})}
  else if(op==='stopRepeat'){if(!creator||!t.seriesId)fail('Недоступно');const sr=db.doc('office_task_series/'+id(t.seriesId)),ss=await tx.get(sr);if(ss.exists&&ss.data().creatorUid===uid)tx.update(sr,{active:false,nextCreateAt:FieldValue.delete(),stoppedAt:now});}
  else fail('Неизвестное действие');
  return {ok:true};
 })
}
async function newChat(uid,d){
 const kind=d.kind;
 if(kind==='direct'){const other=id(d.other);if(other===uid||!await accessUid(other))fail('Сотрудник недоступен');const members=[uid,other].sort(),key='dm_'+createHash('sha256').update(members.join('\0')).digest('hex').slice(0,40);const ref=chatRef(key);await db.runTransaction(async tx=>{if(!(await tx.get(ref)).exists)tx.set(ref,{kind:'direct',members,ownerUid:'',title:'',description:'',avatar:'',admins:{},createdAt:Date.now(),updatedAt:Date.now(),lastText:'',lastSender:'',lastMessageId:'',pinnedId:'',pinnedText:''})});return {chatId:key}}
 if(kind!=='group')fail('Выберите тип беседы');
 const members=[uid,...await validateMembers(d.members,uid,49)],ref=db.collection('office_chats').doc();
 await ref.set({kind:'group',members,ownerUid:uid,title:str(d.title,100,true),description:str(d.description,1200),avatar:'',admins:{},createdAt:Date.now(),updatedAt:Date.now(),lastText:'',lastSender:'',lastMessageId:'',pinnedId:'',pinnedText:''});return {chatId:ref.id}
}
function bucket(){return storage.bucket('lider-tekstil.firebasestorage.app')}
async function mediaMeta(path){try{const [m]=await bucket().file(path).getMetadata();return m}catch(e){fail('Файл не найден или не загрузился','failed-precondition')}}
async function manageChat(uid,d){
 const ref=chatRef(d.chatId),op=d.operation;
 let invite=[],avatar;
 if(op==='invite')invite=await validateMembers(d.members,uid,49);
 if(op==='meta'&&d.avatar){const path=String(d.avatar);if(!path.startsWith('office_group_images/'+ref.id+'/'+uid+'/')||!C.safeId(path.split('/').at(-1))||path.split('/').length!==4)fail('Недопустимое фото');const m=await mediaMeta(path);if(C.mimeKind(m.contentType)!=='image'||Number(m.size)>2*1024*1024)fail('Фото группы до 2 МБ');avatar=path}
 return db.runTransaction(async tx=>{
  const snap=await tx.get(ref),c=member(snap,uid);const owner=c.ownerUid===uid;
  if(op==='invite'){can(c,uid,'invite');const members=[...new Set([...c.members,...invite])];if(members.length>50)fail('В группе не больше 50 участников');tx.update(ref,{members})}
  else if(op==='remove'){can(c,uid,'remove');const target=id(d.target);if(target===c.ownerUid||target===uid||!c.members.includes(target)||!owner&&c.admins?.[target])fail('Нельзя удалить участника');const admins={...c.admins};delete admins[target];tx.update(ref,{members:c.members.filter(x=>x!==target),admins})}
  else if(op==='leave'){if(c.kind!=='group'||owner)fail('Создатель не может покинуть группу');const admins={...c.admins};delete admins[uid];tx.update(ref,{members:c.members.filter(x=>x!==uid),admins})}
  else if(op==='role'){can(c,uid,'appoint');const target=id(d.target);if(target===c.ownerUid||target===uid||!c.members.includes(target)||!owner&&c.admins?.[target])fail('Нельзя изменить права участника');const rights=Array.isArray(d.rights)?[...new Set(d.rights)]:[];if(rights.some(r=>!C.RIGHTS.includes(r)||!owner&&!C.can(c,uid,r)))fail('Недопустимые права');const admins={...c.admins};if(rights.length)admins[target]=rights;else delete admins[target];tx.update(ref,{admins})}
  else if(op==='meta'){can(c,uid,'edit');const patch={title:str(d.title,100,true),description:str(d.description,1200)};if(avatar)patch.avatar=avatar;else if(d.removeAvatar===true)patch.avatar='';tx.update(ref,patch)}
  else if(op==='pin'){if(c.kind==='group')can(c,uid,'pin');const mid=id(d.messageId),m=await tx.get(ref.collection('messages').doc(mid));if(!m.exists)fail('Сообщение не найдено');const v=m.data();tx.update(ref,{pinnedId:mid,pinnedText:String(v.text||v.attachments?.[0]?.name||'Вложение').slice(0,160)})}
  else if(op==='unpin'){if(c.kind==='group')can(c,uid,'pin');tx.update(ref,{pinnedId:'',pinnedText:''})}
  else fail('Неизвестное действие');return {ok:true}
 })
}
async function sendMessage(uid,d){
 const ref=chatRef(d.chatId),mid=id(d.messageId),mr=ref.collection('messages').doc(mid),text=str(d.text,4000);
 member(await ref.get(),uid);
 const replyToId=d.replyToId==null||d.replyToId===''?'':id(d.replyToId);if(replyToId===mid)fail('Нельзя ответить на само отправляемое сообщение');
 const files=Array.isArray(d.attachments)?d.attachments:[];if(files.length>5||(!files.length&&!text))fail('Введите сообщение или добавьте до 5 файлов');
 const seen=new Set(),attachments=[];
 for(const a of files){
  const path=String(a.path||''),prefix='office_media/'+ref.id+'/'+uid+'/'+mid+'/';
  if(!path.startsWith(prefix)||!C.safeId(path.slice(prefix.length))||seen.has(path))fail('Некорректное вложение');seen.add(path);
  const m=await mediaMeta(path),mime=String(m.contentType||'application/octet-stream'),kind=C.mimeKind(mime),size=Number(m.size);
  if(!Number.isSafeInteger(size)||size<=0||size>C.maxSize(kind))fail('Файл превышает допустимый размер');
  const thumb=['image','video'].includes(kind)&&typeof a.thumb==='string'&&a.thumb.length<=65000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(a.thumb)?a.thumb:'';
  attachments.push({path,name:str(a.name,180,true),mime,kind,size,thumb,...(kind==='video'&&Number.isFinite(a.duration)&&a.duration>=0&&a.duration<=86400?{duration:Math.round(a.duration)}:{})})
 }
 const senderName=await displayNameFor(uid);
 return db.runTransaction(async tx=>{
  const [cs,ms]=await Promise.all([tx.get(ref),tx.get(mr)]);const c=member(cs,uid);if(ms.exists){if(ms.data().senderUid!==uid)fail('Конфликт сообщения');return {messageId:mid}}
  if(replyToId){const original=await tx.get(ref.collection('messages').doc(replyToId));if(!original.exists)fail('Исходное сообщение удалено. Отмените ответ и повторите.','failed-precondition')}
  const now=Date.now(),preview=text.slice(0,160)|| (attachments.length>1?'Вложения · '+attachments.length:attachments[0]?.name||'Вложение');
  tx.set(mr,{senderUid:uid,senderName,text,attachments,createdAt:now,readBy:{},...(replyToId?{replyToId}:{})});
  tx.update(ref,{updatedAt:now,lastText:preview,lastSender:uid,lastSenderName:senderName,lastMessageId:mid});
  return {messageId:mid}
 })
}
// Author-only mutations; group administrators never receive blanket deletion rights.
const previewOf=m=>String(m.text||((m.attachments||[]).length>1?'Вложения · '+m.attachments.length:m.attachments?.[0]?.name)||'Вложение').slice(0,160);
const msgRef=(r,mid)=>r.collection('messages').doc(id(mid));
const messageIds=(v,max=20)=>{if(!Array.isArray(v)||v.length<1||v.length>max)fail('Выберите от 1 до '+max+' сообщений');return [...new Set(v.map(id))]};
async function markRead(uid,d){
 const ref=chatRef(d.chatId),ids=messageIds(d.messageIds);
 return db.runTransaction(async tx=>{
  const c=member(await tx.get(ref),uid);
  if(c.kind==='group'){const pref=await tx.get(db.doc('office_prefs/'+uid));if(pref.exists&&pref.data().anonymousGroupRead===true)return {anonymous:true,count:0}}
  const ss=await Promise.all(ids.map(mid=>tx.get(msgRef(ref,mid))));
  const now=Date.now();let count=0;
  for(const m of ss){if(!m.exists)continue;const v=m.data();if(v.senderUid===uid||v.readBy?.[uid])continue;tx.update(m.ref,{readBy:{...(v.readBy||{}),[uid]:now}});count++}
  return {count,anonymous:false}
 });
}
async function editMessage(uid,d){
 const ref=chatRef(d.chatId),mr=msgRef(ref,d.messageId),text=str(d.text,4000);
 return db.runTransaction(async tx=>{
  const [cs,ms]=await Promise.all([tx.get(ref),tx.get(mr)]),c=member(cs,uid);
  if(!ms.exists)fail('Сообщение удалено','not-found');
  const m=ms.data();if(m.senderUid!==uid)fail('Можно редактировать только свои сообщения','permission-denied');
  if(!text&&!(m.attachments||[]).length)fail('Введите текст');
  if(text===m.text)return {ok:true};
  tx.update(mr,{text,editedAt:Date.now()});
  const patch={},p=previewOf({...m,text});
  if(c.lastMessageId===mr.id)patch.lastText=p;
  if(c.pinnedId===mr.id)patch.pinnedText=p;
  if(Object.keys(patch).length)tx.update(ref,patch);
  return {ok:true}
 });
}
// Physical files belong to each individual publication (forwarding creates a copy).
// The database deletion happens first; files are cleaned after the transaction commits.
async function cleanFiles(items){
 const results=await Promise.allSettled(items.filter(a=>typeof a.path==='string'&&a.path.startsWith('office_media/')).map(a=>bucket().file(a.path).delete({ignoreNotFound:true})));
 return results.filter(r=>r.status==='rejected').length;
}
async function deleteMessages(uid,d){
 const ref=chatRef(d.chatId),all=d.allOwn===true,ids=all?[]:messageIds(d.messageIds),job=db.collection('office_media_cleanup').doc();
 const result=await db.runTransaction(async tx=>{
  const c=member(await tx.get(ref),uid);
  const ss=all?(await tx.get(ref.collection('messages').where('senderUid','==',uid).limit(21))).docs:await Promise.all(ids.map(mid=>tx.get(msgRef(ref,mid))));
  const present=ss.filter(s=>s.exists);
  if(present.some(s=>s.data().senderUid!==uid))fail('Можно удалять только свои сообщения','permission-denied');
  const targets=present.slice(0,20),gone=new Set(targets.map(s=>s.id)),patch={};
  // At most 20 messages disappear in this transaction: 21 latest documents suffice.
  if(gone.has(c.lastMessageId)){
   const latest=(await tx.get(ref.collection('messages').orderBy('createdAt','desc').limit(21))).docs.find(s=>!gone.has(s.id));
   const v=latest?.data();
   Object.assign(patch,{lastMessageId:latest?.id||'',lastText:v?previewOf(v):'',lastSender:v?.senderUid||'',lastSenderName:v?.senderName||'',updatedAt:v?.createdAt||c.createdAt||Date.now()})
  }
  if(gone.has(c.pinnedId))Object.assign(patch,{pinnedId:'',pinnedText:''});
  const files=targets.flatMap(s=>(s.data().attachments||[]).filter(a=>typeof a.path==='string'&&a.path.startsWith('office_media/'+ref.id+'/'+uid+'/'+s.id+'/')));
  for(const s of targets)tx.delete(s.ref);
  if(Object.keys(patch).length)tx.update(ref,patch);
  if(files.length)tx.set(job,{paths:files.map(a=>a.path),createdAt:Date.now()});
  return {count:targets.length,more:all&&present.length>20,files}
 });
 const cleanupPending=await cleanFiles(result.files);
 if(result.files.length&&!cleanupPending)await job.delete().catch(()=>{});
 return {count:result.count,more:result.more,cleanupPending}
}
async function forwardMessage(uid,d){
 const source=chatRef(d.sourceChatId),target=chatRef(d.chatId),sm=msgRef(source,d.sourceMessageId),tm=msgRef(target,d.messageId);
 const [sc,tc,ss,existing]=await Promise.all([source.get(),target.get(),sm.get(),tm.get()]);
 member(sc,uid);member(tc,uid);const senderName=await displayNameFor(uid);
 if(existing.exists){if(existing.data().senderUid!==uid)fail('Конфликт сообщения','permission-denied');return {messageId:tm.id}}
 if(!ss.exists)fail('Исходное сообщение удалено','not-found');
 const original=ss.data(),copied=[];
 try{
  for(const a of original.attachments||[]){
   // Never accept source paths supplied by a client. Source files must belong to the stored message.
   const prefix='office_media/'+source.id+'/'+original.senderUid+'/'+sm.id+'/';
   if(!String(a.path).startsWith(prefix)||!C.safeId(a.path.slice(prefix.length)))fail('Недоступное вложение');
   const path='office_media/'+target.id+'/'+uid+'/'+tm.id+'/'+randomUUID(),dest=bucket().file(path);
   await bucket().file(a.path).copy(dest,{metadata:{contentType:a.mime,metadata:{}}});
   copied.push({...a,path});
  }
  const out=await db.runTransaction(async tx=>{
   const [a,b,m,old]=await Promise.all([tx.get(source),tx.get(target),tx.get(sm),tx.get(tm)]);
   member(a,uid);member(b,uid);
   if(old.exists){if(old.data().senderUid!==uid)fail('Конфликт сообщения','permission-denied');return {reused:true}}
   if(!m.exists)fail('Исходное сообщение удалено','not-found');
   const v=m.data(),now=Date.now();
   if(JSON.stringify((v.attachments||[]).map(x=>x.path))!==JSON.stringify((original.attachments||[]).map(x=>x.path)))fail('Сообщение изменилось. Повторите пересылку.');
   const msg={senderUid:uid,senderName,text:v.text||'',attachments:copied,createdAt:now,readBy:{},forwardedFrom:v.forwardedFrom||v.senderUid};
   tx.set(tm,msg);tx.update(target,{updatedAt:now,lastText:previewOf(msg),lastSender:uid,lastSenderName:senderName,lastMessageId:tm.id});
   return {reused:false}
  });
  if(out.reused)await cleanFiles(copied);
  return {messageId:tm.id}
 }catch(e){
  // A transport error can follow a successful commit. Never erase already-published media.
  try{const published=await tm.get(),paths=new Set(((published.exists?published.data().attachments:[])||[]).map(a=>a.path));await cleanFiles(copied.filter(a=>!paths.has(a.path)))}catch{}
  throw e
 }
}
// The durable job is created atomically with deletion. If immediate cleanup is
// interrupted, the Firestore trigger retries without recreating any message.
exports.officeMediaCleanup=onDocumentCreated({region:REGION,document:'office_media_cleanup/{jobId}',retry:true,timeoutSeconds:120,maxInstances:3},async event=>{
 const job=db.doc('office_media_cleanup/'+id(event.params.jobId)),s=await job.get();if(!s.exists)return;
 const paths=s.data().paths||[];
 if(await cleanFiles(paths.map(path=>({path}))))throw Error('Retry office attachment cleanup');
 await job.delete()
});
// Private chat wallpapers use the same trusted authorization as chat actions.
const wallpaperColors=new Set(['ocean','slate','forest','sand','violet','plain']);
function privateBackground(data){
 if(!data||typeof data.background!=='string')return null;
 if(wallpaperColors.has(data.background))return {background:data.background};
 if(data.background==='custom'&&typeof data.photo==='string'&&data.photo.length<=320000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data.photo))return {background:'custom',photo:data.photo};
 return null
}
async function chatWallpaper(uid,d,save){
 const chat=chatRef(d.chatId),target=db.doc('office_chat_prefs/'+uid+'/chats/'+chat.id);
 let value=null;
 if(save){
  if(typeof d.background!=='string')fail('Выберите фон');
  if(d.background!==''){
   value=privateBackground(d);
   if(!value)fail('Фото слишком большое или имеет неподдерживаемый формат');
   if(value.background==='custom'){
    const raw=Buffer.from(value.photo.slice('data:image/jpeg;base64,'.length),'base64');
    if(raw.length<4||raw[0]!==255||raw[1]!==216||raw[2]!==255||raw[raw.length-2]!==255||raw[raw.length-1]!==217)fail('Некорректная фотография JPEG')
   }
  }
 }
 return db.runTransaction(async tx=>{
  member(await tx.get(chat),uid);
  if(!save)return {background:privateBackground((await tx.get(target)).data())};
  if(value)tx.set(target,{...value,updatedAt:FieldValue.serverTimestamp()});
  else tx.delete(target);
  return {background:value}
 })
}
exports.officeAction=onCall({region:REGION,secrets:[VAPID],timeoutSeconds:120,maxInstances:10,enforceAppCheck:false},async req=>{
 const uid=await actor(req),d=req.data||{};
 switch(d.action){
 case 'testPush':return testPush(uid,d);
 case 'registerOfficePush':return registerOfficePush(uid,d);
 case 'officeAlertBootstrap':return {prefs:await alertPrefs(uid)};
 case 'officeAlertSnapshot':return alertSnapshot(uid,d);
 case 'officePushOverview':if(String(req.auth.token.email||'').toLowerCase()!==C.OWNER)fail('Только владелец','permission-denied');return pushOverview(uid);
 case 'getChatBackground':return chatWallpaper(uid,d,false);
 case 'setChatBackground':return chatWallpaper(uid,d,true);
 case 'directory':return {people:await directory(uid)};
 case 'createTask':return createTask(uid,d);
 case 'task':return taskAction(uid,d);
 case 'newChat':return newChat(uid,d);
 case 'manageChat':return manageChat(uid,d);
 case 'sendMessage':return sendMessage(uid,d);
 case 'markRead':return markRead(uid,d);
 case 'editMessage':return editMessage(uid,d);
 case 'deleteMessages':return deleteMessages(uid,d);
 case 'forwardMessage':return forwardMessage(uid,d);
 default:fail('Неизвестное действие');
 }
});
async function createOccurrences(now){
 const ss=await db.collection('office_task_series').where('nextCreateAt','<=',now).orderBy('nextCreateAt').limit(100).get();
 for(const s of ss.docs){try{await db.runTransaction(async tx=>{const fresh=await tx.get(s.ref);if(!fresh.exists)return;const x=fresh.data();if(!x.active||x.nextCreateAt>now)return;const due=x.nextDue,delta=C.interval(x.repeat);if(!delta){tx.update(s.ref,{active:false,nextCreateAt:FieldValue.delete()});return}
 const task=db.doc('office_tasks/'+s.id+'_'+due),old=await tx.get(task);if(!old.exists)tx.set(task,{creatorUid:x.creatorUid,assigneeUid:x.assigneeUid,title:x.title,description:x.description,repeat:x.repeat,seriesId:s.id,createdAt:now,dueAt:due,status:'open',nextReminderAt:due});
 const nextDue=due+delta;tx.update(s.ref,{nextDue,nextCreateAt:C.nextStart(nextDue)})
 })}catch(e){console.error('Recurring task',s.id,e.message)}}
}
async function alertPrefs(uid){
 const p=(await db.doc('office_prefs/'+uid).get()).data()||{};
 return {chatPush:p.chatPush!==false,hidePresence:p.hidePresence===true}
}
async function alertSnapshot(uid,d){
 const result={};
 if(d.chats===true){
  const q=await db.collection('office_chats').where('members','array-contains',uid).get();
  result.chats=q.docs.filter(s=>s.data().members?.includes(uid)).map(s=>{const c=s.data();return {id:s.id,kind:c.kind,title:c.title||'',lastSender:c.lastSender||'',lastSenderName:c.lastSenderName||'',lastText:c.lastText||'',lastMessageId:c.lastMessageId||'',updatedAt:c.updatedAt||0}})
 }
 if(d.tasks===true){
  const q=await db.collection('office_tasks').where('assigneeUid','==',uid).where('status','==','open').get();
  result.tasks=q.docs.filter(s=>s.data().assigneeUid===uid&&s.data().status==='open').map(s=>{const t=s.data();return {id:s.id,assigneeUid:uid,title:t.title,status:t.status,dueAt:t.dueAt}})
 }
 if(d.prefs===true)result.prefs=await alertPrefs(uid);
 return result
}
const pushKey=endpoint=>createHash('sha256').update(endpoint).digest('hex');
const bindingRef=key=>db.doc('office_push_bindings/'+key);
async function registerOfficePush(uid,d){
 const sub=d.sub,endpoint=sub?.endpoint,keys=sub?.keys;
 if(typeof endpoint!=='string'||endpoint.length>2048||!validPushEndpoint(endpoint))fail('Этот сервис push не поддерживается. Попробуйте Chrome, Edge или Firefox.','failed-precondition');
 const p=keys?.p256dh,a=keys?.auth;
 if(typeof p!=='string'||typeof a!=='string'||!/^[A-Za-z0-9_-]{87}={0,2}$/.test(p)||!/^[A-Za-z0-9_-]{22}={0,2}$/.test(a)||Buffer.from(p,'base64url').length!==65||Buffer.from(p,'base64url')[0]!==4||Buffer.from(a,'base64url').length!==16)fail('Некорректные ключи push-подписки');
 const key=pushKey(endpoint),ref=db.doc('office_push/'+uid+'/devices/'+key),binding=bindingRef(key);
 const value={endpoint,expirationTime:Number.isFinite(sub.expirationTime)?sub.expirationTime:null,keys:{p256dh:p,auth:a}};
 await db.runTransaction(async tx=>{await tx.get(binding);tx.set(ref,{sub:value,at:FieldValue.serverTimestamp()});tx.set(binding,{uid,at:FieldValue.serverTimestamp()})});
 return {deviceId:key}
}
async function pushOverview(uid){
 let vapidReady=true;try{setupPush()}catch{vapidReady=false}
 const people=await directory(uid);
 const rows=await Promise.all(people.map(async p=>{
  const [devices,legacy,pref,health]=await Promise.all([db.collection('office_push').doc(p.uid).collection('devices').get(),db.doc('push_subs/'+p.uid).get(),db.doc('office_prefs/'+p.uid).get(),db.doc('office_push_health/'+p.uid).get()]);
  const subs=new Map();let registeredAt=0;
  for(const s of [...devices.docs,...(legacy.exists?[legacy]:[])]){
   const d=s.data();if(!validSub(d.sub))continue;subs.set(d.sub.endpoint,d.sub);
   registeredAt=Math.max(registeredAt,d.at?.toMillis?.()||Number(d.at)||0)
  }
  const bindings=subs.size?await db.getAll(...[...subs.keys()].map(e=>bindingRef(pushKey(e)))):[];
  let count=0;for(const b of bindings)if(!b.exists||b.data().uid===p.uid)count++;
  const h=health.data()||{};
  return {uid:p.uid,name:p.name,devices:count,registeredAt,chatPush:pref.data()?.chatPush!==false,lastAttemptAt:h.at||0,lastAccepted:h.accepted||0,lastStatus:h.status||'',lastKind:h.kind||''}
 }));
 return {vapidReady,people:rows}
}
function validPushEndpoint(endpoint){
 try{const u=new URL(endpoint);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(u.hostname)||u.hostname.endsWith('.notify.windows.com')||u.hostname.endsWith('.push.apple.com'))}catch{return false}
}
function setupPush(){webpush.setVapidDetails('mailto:lidertekstil10@gmail.com',PUB,VAPID.value())}
function validSub(sub){return !!(sub?.endpoint&&validPushEndpoint(sub.endpoint)&&sub?.keys?.p256dh&&sub?.keys?.auth)}
async function deliverPush(sub,payload,ref){
 for(let attempt=0;attempt<3;attempt++){
  try{await webpush.sendNotification(sub,JSON.stringify(payload),{TTL:String(payload.eventId||'').startsWith('call:')?45:payload.kind==='office-task'?300:900,urgency:'high',timeout:10000});return true}
  catch(e){
   if(e.statusCode===404||e.statusCode===410){await ref.delete().catch(()=>{});return false}
   const transient=[429,500,502,503,504].includes(e.statusCode)||!e.statusCode;
   if(!transient||attempt===2){console.warn('Office push failure',e.statusCode||'network');return false}
   await new Promise(r=>setTimeout(r,600*(attempt+1)))
  }
 }
 return false
}
async function recordPushHealth(uid,payload,accepted,status){
 try{await db.doc('office_push_health/'+uid).set({at:Date.now(),kind:payload.kind,accepted,status})}catch(e){console.warn('Office push health',e?.code||'write-failed')}
}
async function sendPush(uid,payload){
 const [subs,legacy]=await Promise.all([db.collection('office_push').doc(uid).collection('devices').get(),db.doc('push_subs/'+uid).get()]);
 const byEndpoint=new Map();for(const s of [...(legacy.exists?[legacy]:[]),...subs.docs]){const sub=s.data().sub;if(validSub(sub))byEndpoint.set(sub.endpoint,{sub,ref:s.ref})}
 const candidates=[...byEndpoint.values()];
 const binds=candidates.length?await db.getAll(...candidates.map(({sub})=>bindingRef(pushKey(sub.endpoint)))):[];
 const assigned=candidates.filter((_,i)=>!binds[i].exists||binds[i].data().uid===uid);
 const reports=await Promise.allSettled(assigned.map(({sub,ref})=>deliverPush(sub,{...payload,recipientUid:uid},ref)));
 const accepted=reports.filter(r=>r.status==='fulfilled'&&r.value).length;
 await recordPushHealth(uid,payload,accepted,accepted?'accepted':assigned.length?'rejected':'no-device');
 if(!accepted)console.warn('Office push: no accepted subscription',payload.kind,assigned.length?'rejected':'no-device');
 return accepted
}
async function testPush(uid,d){
 const deviceId=id(d.deviceId);if(!/^[a-f0-9]{64}$/.test(deviceId))fail('Устройство не зарегистрировано');
 const ref=db.doc('office_push/'+uid+'/devices/'+deviceId),cooldown=db.doc('office_push_test/'+uid);
 const sub=await db.runTransaction(async tx=>{const [device,test]=await Promise.all([tx.get(ref),tx.get(cooldown)]);if(!device.exists||!validSub(device.data().sub))fail('Нужно включить уведомления на этом устройстве','failed-precondition');const binding=await tx.get(bindingRef(pushKey(device.data().sub.endpoint)));if(binding.exists&&binding.data().uid!==uid)fail('Подписка принадлежит другому аккаунту. Подключите устройство снова.','failed-precondition');const now=Date.now();if(now-(test.data()?.at||0)<15000)fail('Повторите проверку через 15 секунд','resource-exhausted');tx.set(cooldown,{at:now});return device.data().sub});
 setupPush();
 const eventId='test:'+randomUUID(),payload={kind:'office-test',recipientUid:uid,eventId,tag:'lt-office-test',title:'LT Склад · проверка сервера',body:'Push-сигнал отправлен на это устройство',url:d.team===true?'team.html':'office.html?tab=tasks'};
 const ok=await deliverPush(sub,payload,ref);await recordPushHealth(uid,payload,ok?1:0,ok?'accepted':'rejected');
 if(!ok)fail('Сервис push не принял уведомление. Проверьте подписку и ключ VAPID.','failed-precondition');
 return {accepted:true,eventId}
}
async function pushTask(uid,t,taskId){
 const slot=Math.max(0,Math.floor(((t.lastReminderAt||Date.now())-t.dueAt)/1800000));
 return sendPush(uid,{title:'LT Склад · срок задания',body:'Вы ещё не выполнили задание: '+t.title.slice(0,140),tag:'office-task-'+taskId,url:'office.html?tab=tasks&task='+encodeURIComponent(taskId),kind:'office-task',eventId:'task:'+taskId+':'+t.dueAt+':'+slot})
}
exports.officeChatNotify=onDocumentCreated({region:REGION,document:'office_chats/{chatId}/messages/{messageId}',secrets:[VAPID],timeoutSeconds:120,maxInstances:5},async event=>{
 const message=event.data?.data();if(!message)return;const chatId=event.params.chatId,mid=event.params.messageId,chat=await chatRef(chatId).get();if(!chat.exists)return;const c=chat.data();
 const sender=message.senderName||await displayNameFor(message.senderUid);
 const title=(c.kind==='group'?String(c.title||'Группа')+' · ':'')+sender;
 // A distinct tag per message ensures the previous notification isn't overwritten.
 const payload={title:title.slice(0,190),body:previewOf(message),tag:'office-chat-'+chatId+'-'+mid,url:'office.html?tab=chat&chat='+encodeURIComponent(chatId),kind:'office-chat',eventId:'chat:'+chatId+':'+mid};
 setupPush();
 await Promise.allSettled(c.members.filter(x=>x!==message.senderUid).map(async uid=>{
  if(!await accessUid(uid))return;const pref=await db.doc('office_prefs/'+uid).get();if(pref.exists&&pref.data().chatPush===false)return;
  return sendPush(uid,payload)
 }))
});
exports.officeTaskReminder=onSchedule({region:REGION,schedule:'* * * * *',timeZone:'Asia/Tashkent',secrets:[VAPID],timeoutSeconds:120,maxInstances:1},async()=>{
 const now=Date.now();await createOccurrences(now);
 setupPush();
 const q=await db.collection('office_tasks').where('nextReminderAt','<=',now).orderBy('nextReminderAt').limit(120).get();
 for(const snap of q.docs){
  try{
   const claim=await db.runTransaction(async tx=>{const s=await tx.get(snap.ref);if(!s.exists)return null;const t=s.data(),next=C.taskNext(t,now);if(!next)return null;tx.update(snap.ref,{nextReminderAt:next,lastReminderAt:now});return t});
   if(!claim||!await accessUid(claim.assigneeUid))continue;
   const current=await snap.ref.get();if(current.exists&&current.data().status==='open'&&current.data().lastReminderAt===now)await pushTask(claim.assigneeUid,current.data(),snap.id);
  }catch(e){console.error('Task reminder',snap.id,e.message)}
 }
});

// Shared team workspace: isolated collections; no change to office authorization.
const teamHub=require('./hub.cjs')({db,auth,storage,FieldValue,onCall,onSchedule,onDocumentCreated,HttpsError,VAPID,setupPush,sendPush,registerOfficePush,testPush,REGION});
exports.hubAction=teamHub.hubAction;
exports.hubCleanup=teamHub.hubCleanup;
exports.hubNotify=teamHub.hubNotify;
