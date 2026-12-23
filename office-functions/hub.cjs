'use strict';
// LT Team: isolated access, chats, 24-hour stories, evidence and shared calendar.
const crypto=require('node:crypto'), C=require('./core.cjs');
const REACTIONS=['👍','❤️','🔥','😂','👏','😮','👎','🥰','😁','🎉','🤩','🙏','💯','🤔','😢','😎','😍','✅','💪','👀','🤝','⭐','😡','🤯','🚀','😊'];
const DAY=86400000, MIN=60000, MB=1048576, LEASE=3*MIN, MAX_GROUP=40;
const MARKETS=['Ozon','Wildberries','Uzum Market','Яндекс Маркет','Другое'];
const STATES=['new','sent','received','claim','resolved','closed'];
const EVIDENCE_ROLES=['other','assembly','packing','boxes','dispatch','pvz','received','picklist','waybill','act'];
const PLAN_TIMES=['assemblyAt','assemblyReadyAt','assemblyDoneAt','plannedDispatchAt','pvzTargetAt','pvzPlannedAt','pvzAt','carrierPlannedAt','carrierAt','slotStart','slotEnd','receivedAt'];
const CATEGORIES=['Поставка','Оплата','Производство','Склад','Встреча','Другое'];
const DEFAULT={allowSewDirect:false,allowMoscowDirect:false,showOfficePresence:false,showMoscowPresence:false,seeSewStories:false,storyAudience:'team',storySelected:[],allowStoryDownload:false,chatPush:true,anonymousGroupRead:false,background:'industrial',theme:'midnight',chatPattern:'doodles',avatar:'',language:'ru',nickname:'',bio:'',phone:'',phoneVisibility:'all',photoVisibility:'all',phonePeople:[],photoPeople:[],chatOptions:{},chatPreview:true,chatTextSize:'normal',enterToSend:true,autoPhotos:true,birthday:'',birthdayVisibility:'all',birthdayPush:true};
const hash=x=>crypto.createHash('sha256').update(x).digest('hex').slice(0,40);
const unique=a=>[...new Set(a)];
const pair=(a,b)=>hash([a,b].sort().join(':'));
const validAvatar=x=>typeof x==='string'&&(x===''||x.length<=100000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x));
const profileVisible=(prefs,kind,owner,viewer)=>owner===viewer||prefs[kind+'Visibility']==='all'||prefs[kind+'Visibility']==='except'&&!prefs[kind+'People'].includes(viewer)||prefs[kind+'Visibility']==='selected'&&prefs[kind+'People'].includes(viewer);
const validBirthday=v=>typeof v==='string'&&(v===''||/^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(v)&&new Date('2000-'+v+'T00:00:00Z').toISOString().slice(5,10)===v);
const tashkentDate=now=>{const d=new Date(now+5*3600000);return {date:d.toISOString().slice(0,10),hour:d.getUTCHours(),monthDay:d.toISOString().slice(5,10)}};
const safeMs=x=>Number.isSafeInteger(x)&&x>0&&x<=4102444800000;
function storyVisible(st,viewer,now=Date.now()){
 if(!st||st.expiresAt<=now||st.deleting)return false;
 if(st.ownerUid===viewer.uid)return true;
 if(!['office','sew','moscow'].includes(st.role)||!['office','sew','moscow'].includes(viewer.role))return false;
 if(st.audience==='selected')return Array.isArray(st.selected)&&st.selected.includes(viewer.uid);
 if(st.audience==='all')return true;
 if(st.role==='sew')return viewer.role==='sew'||viewer.role==='office'&&viewer.prefs.seeSewStories===true;
 return viewer.role===st.role;
}
module.exports=function makeHub({db,auth,storage,FieldValue,onCall,onSchedule,onDocumentCreated,HttpsError,VAPID,setupPush,sendPush,registerOfficePush,testPush,REGION}){
 const fail=(message,code='invalid-argument')=>{throw new HttpsError(code,message)};
 const id=x=>{if(!C.safeId(x))fail('Некорректный идентификатор');return x};
 const str=(x,max,required=false)=>{x=typeof x==='string'?x.trim():'';if(x.length>max||required&&!x)fail('Проверьте заполнение полей');return x};
 const num=(x,max=1e9)=>{if(!Number.isSafeInteger(x)||x<0||x>max)fail('Проверьте количество или сумму');return x};
 const time=x=>{if(!safeMs(x))fail('Укажите дату и время');return x};
 const col=n=>db.collection(n),ref=(n,i)=>col(n).doc(id(i)),chatRef=i=>ref('hub_chats',i),peopleRef=i=>ref('hub_people',i),storyRef=i=>ref('hub_stories',i),uploadRef=i=>ref('hub_uploads',i);
 const data=s=>s.exists?s.data():null, rows=q=>q.docs.map(x=>({id:x.id,...x.data()}));
 const bucket=()=>storage.bucket('lider-tekstil.firebasestorage.app');
 // Separate, narrow team role: never a grant of office or warehouse administration.
 function teamRole(email,u,sew,msk,cut,dir){
  if(String(email).toLowerCase()===C.OWNER)return 'office';
  if(u?.blocked||sew?.active===false||cut||msk?.active===false)return '';
  if(msk)return dir&&dir.only!==false?'':'moscow';
  if(C.isOffice(email,u,sew,msk,cut,dir))return 'office';
  return sew&&sew.active!==false&&!dir?.only?'sew':'';
 }
 async function identity(uid,email){
  if(!C.safeId(uid))return null;
  if(!email){try{const u=await auth.getUser(uid);if(u.disabled)return null;email=u.email||''}catch{return null}}
  const [u,sew,msk,cut,dir]=await db.getAll(...['users','hr_sew_profiles','msk_profiles','cut_profiles','dir_profiles'].map(n=>ref(n,uid)));
  const a=data(u),b=data(sew),m=data(msk);
  const owner=String(email).toLowerCase()===C.OWNER;
  const role=teamRole(email,a,b,m,data(cut),data(dir));
  if(!role)return null;
  const p=data(await peopleRef(uid).get())||{};
  return {uid,role,owner,name:String((role==='moscow'?m?.name:'')||a?.name||b?.name||p.name||(owner?'Владелец':String(email).split('@')[0])||'Сотрудник').slice(0,120),prefs:{...DEFAULT,...p.prefs}};
 }
 async function actor(req){const uid=req.auth?.uid;if(!uid)fail('Войдите в программу','unauthenticated');const a=await identity(uid,req.auth.token.email||'');if(!a)fail('Доступ только действующим сотрудникам','permission-denied');return a}
 const office=a=>{if(a.role!=='office')fail('Раздел доступен только сотрудникам офиса','permission-denied')};
 async function heartbeat(a,changePrefs=false){
  const now=Date.now();
  // Server-derived role and short session lease. No client can grant itself rights.
  await db.runTransaction(async tx=>{const r=peopleRef(a.uid),old=await tx.get(r);const prefs=changePrefs||!old.exists?a.prefs:{...DEFAULT,...old.data().prefs};a.prefs=prefs;tx.set(r,{uid:a.uid,role:a.role,name:a.name,prefs,activeUntil:now+LEASE},{merge:true});tx.set(ref('hub_presence',a.uid),{uid:a.uid,role:a.role,allowSewPresence:a.role==='office'&&a.prefs.showOfficePresence===true,allowMoscowPresence:a.role==='office'&&a.prefs.showMoscowPresence===true,lastSeen:now})});
  return {me:{uid:a.uid,name:a.name,role:a.role,owner:a.owner,prefs:a.prefs},now};
 }
 async function directory(a){
  const [u,s,m,c,d,h,o]=await Promise.all(['users','hr_sew_profiles','msk_profiles','cut_profiles','dir_profiles','hub_people','office_story_profiles'].map(x=>col(x).get()));
  const maps=[u,s,m,c,d,h,o].map(q=>new Map(q.docs.map(x=>[x.id,x.data()])));
  const ids=unique([...maps[0].keys(),...maps[1].keys(),...maps[2].keys()]);try{const owner=await auth.getUserByEmail(C.OWNER);if(!ids.includes(owner.uid))ids.push(owner.uid)}catch{}
  const result=[];
  for(let i=0;i<ids.length;i+=100){const accounts=await auth.getUsers(ids.slice(i,i+100).map(uid=>({uid})));for(const x of accounts.users){
   const p=maps.map(y=>y.get(x.uid)),email=x.email||'',owner=email.toLowerCase()===C.OWNER;
   if(x.disabled)continue;
   const role=teamRole(email,...p.slice(0,5));
   if(!role)continue;
   const profile=p[6]||{},name=String((role==='moscow'?p[2]?.name:'')||[profile.first,profile.last].filter(Boolean).join(' ')||p[0]?.name||p[1]?.name||p[5]?.name||x.displayName||'Сотрудник').slice(0,120);
   const prefs={...DEFAULT,...p[5]?.prefs},photo=prefs.avatarSet||prefs.avatar?prefs.avatar:profile.photo;
   result.push({uid:x.uid,role,name,nickname:prefs.nickname,bio:prefs.bio,birthday:(x.uid===a.uid||prefs.birthdayVisibility==='all')&&validBirthday(prefs.birthday)?prefs.birthday:'',phone:profileVisible(prefs,'phone',x.uid,a.uid)?prefs.phone:'',avatar:profileVisible(prefs,'photo',x.uid,a.uid)&&validAvatar(photo)?photo:''})
  }}
  return {people:result.sort((a,b)=>a.name.localeCompare(b.name,'ru'))}
 }
 async function savePrefs(a,d){
  const old=a.prefs,p={...old};
  if(typeof d.chatPush==='boolean')p.chatPush=d.chatPush;
  for(const k of ['chatPreview','enterToSend','autoPhotos','birthdayPush'])if(typeof d[k]==='boolean')p[k]=d[k];
  if(['small','normal','large','extra'].includes(d.chatTextSize))p.chatTextSize=d.chatTextSize;
  if(typeof d.anonymousGroupRead==='boolean')p.anonymousGroupRead=d.anonymousGroupRead;
  if(typeof d.allowStoryDownload==='boolean')p.allowStoryDownload=d.allowStoryDownload;
  if(typeof d.avatar==='string'){if(!validAvatar(d.avatar))fail('Фото профиля слишком большое');p.avatar=d.avatar;p.avatarSet=true}
  if(['industrial','ocean','forest','slate'].includes(d.background))p.background=d.background;
  if(['midnight','mint','ocean','violet','sand','light'].includes(d.theme))p.theme=d.theme;
  if(['doodles','work','stars','leaves','ocean','orbit','hearts','plain'].includes(d.chatPattern))p.chatPattern=d.chatPattern;
  if(a.role==='office'){
   for(const k of ['allowSewDirect','allowMoscowDirect','showOfficePresence','showMoscowPresence','seeSewStories'])if(typeof d[k]==='boolean')p[k]=d[k];
  }
  if(['team','all','selected'].includes(d.storyAudience))p.storyAudience=d.storyAudience;
  if(Array.isArray(d.storySelected)){if(d.storySelected.length>150)fail('Слишком много сотрудников');p.storySelected=unique(d.storySelected.map(id)).filter(x=>x!==a.uid)}
  if(['ru','uz','kaa'].includes(d.language))p.language=d.language;
  if(typeof d.birthday==='string'){if(!validBirthday(d.birthday))fail('Выберите правильную дату рождения');p.birthday=d.birthday}
  if(['all','none'].includes(d.birthdayVisibility))p.birthdayVisibility=d.birthdayVisibility;
  if(typeof d.bio==='string')p.bio=str(d.bio,300);
  if(typeof d.phone==='string'){p.phone=str(d.phone,24);if(p.phone&&!/^\+?[0-9 ()-]{6,24}$/.test(p.phone))fail('Проверьте номер телефона')}
  if(typeof d.nickname==='string'){p.nickname=str(d.nickname.replace(/^@/,''),24).normalize('NFKC').toLowerCase();if(p.nickname&&!/^[\p{L}\p{N}_.]{3,24}$/u.test(p.nickname))fail('Ник: 3–24 буквы, цифры, точка или _')}
  for(const k of ['phone','photo']){
   if(['all','none','except','selected'].includes(d[k+'Visibility']))p[k+'Visibility']=d[k+'Visibility'];
   if(Array.isArray(d[k+'People'])){if(d[k+'People'].length>150)fail('Слишком много сотрудников');p[k+'People']=unique(d[k+'People'].map(id)).filter(x=>x!==a.uid)}
  }
  // Merge only changed preferences, and reserve the normalized nickname atomically.
  const changes=Object.fromEntries(Object.entries(p).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(old[k])));
  await db.runTransaction(async tx=>{
   const r=peopleRef(a.uid),current={...DEFAULT,...data(await tx.get(r))?.prefs},next={...current,...changes};
   const prev=current.nickname, nick=next.nickname;
   const nr=nick?ref('hub_nicknames',hash(nick)):null, pr=prev&&prev!==nick?ref('hub_nicknames',hash(prev)):null;
   const n=nr?data(await tx.get(nr)):null, before=pr?data(await tx.get(pr)):null;
   if(n&&n.uid!==a.uid)fail('Этот ник уже занят','already-exists');
   if(pr&&before?.uid===a.uid)tx.delete(pr);
   if(nr&&!n)tx.set(nr,{uid:a.uid,nickname:nick});
   tx.set(r,{uid:a.uid,role:a.role,name:a.name,prefs:next,activeUntil:Date.now()+LEASE},{merge:true});
  });
  return heartbeat(a)
 }
 const member=(s,a)=>{const c=data(s);if(!c||!c.members.includes(a.uid))fail('Нет доступа к беседе','permission-denied');return c};
 async function chatSettings(a,d){
  const chatId=id(d.chatId), key=d.key;
  if(!['pinned','archived','muted'].includes(key)||typeof d.value!=='boolean')fail('Некорректная настройка');
  const r=peopleRef(a.uid),ch=chatRef(chatId);
  await db.runTransaction(async tx=>{
   member(await tx.get(ch),a);
   const doc=data(await tx.get(r))||{},prefs={...DEFAULT,...doc.prefs},opts={...prefs.chatOptions};
   const current={...opts[chatId],[key]:d.value};
   if(!current.pinned&&!current.archived&&!current.muted&&!current.clearedAt)delete opts[chatId];else opts[chatId]=current;
   if(Object.keys(opts).length>300)fail('Слишком много настроенных бесед');
   // Replace the map rather than merging: otherwise removed keys would remain.
   const next={...prefs,chatOptions:opts};
   if(doc.prefs)tx.update(r,{prefs:next});else tx.set(r,{uid:a.uid,role:a.role,name:a.name,prefs:next,activeUntil:Date.now()+LEASE},{merge:true});
  });
  return heartbeat(a)
 }
 const requireWritable=c=>{if(c.purging)fail('История беседы удаляется. Попробуйте позже','failed-precondition');return c};
 async function purgeChat(r){
  return db.runTransaction(async tx=>{
   const c=data(await tx.get(r));if(!c||c.kind!=='direct'||!c.purging)return {done:true};
   const q=await tx.get(r.collection('messages').limit(30));
   for(const m of q.docs){for(const f of m.data().attachments||[])if(typeof f.path==='string'&&f.path.startsWith('hub_chat_media/'+r.id+'/'))tx.set(col('hub_garbage').doc(),{path:f.path,createdAt:Date.now()});tx.delete(m.ref)}
   if(q.docs.length<30){tx.update(r,{purging:false,lastMessageId:'',lastText:'',lastSender:'',lastSenderName:'',pinnedId:'',pinnedText:'',lastReadBy:{}});return {done:true,deleted:q.docs.length}}
   return {done:false,deleted:q.docs.length};
  })
 }
 async function clearChat(a,d){
  const r=chatRef(d.chatId);
  if(d.mode==='me'){
   await db.runTransaction(async tx=>{const c=member(await tx.get(r),a),pr=peopleRef(a.uid),pd=data(await tx.get(pr))||{},prefs={...DEFAULT,...pd.prefs},opts={...prefs.chatOptions};
    opts[r.id]={...opts[r.id],clearedAt:Math.max(c.updatedAt||0,c.createdAt||0,opts[r.id]?.clearedAt||0),pinned:false,archived:false};
    if(Object.keys(opts).length>300)fail('Слишком много настроенных бесед');
    if(pd.prefs)tx.update(pr,{prefs:{...prefs,chatOptions:opts}});else tx.set(pr,{uid:a.uid,role:a.role,name:a.name,prefs:{...prefs,chatOptions:opts},activeUntil:Date.now()+LEASE},{merge:true});
   });
   return heartbeat(a);
  }
  if(d.mode!=='both'||d.confirm!==true)fail('Подтвердите удаление для обоих');
  // Only two members of an actual direct conversation can request full deletion.
  await db.runTransaction(async tx=>{const c=member(await tx.get(r),a);if(c.kind!=='direct'||c.members.length!==2)fail('Полное удаление доступно только в личной беседе','permission-denied');if(c.purging)return;
   const cutoff=Math.max(Date.now(),c.updatedAt||0,c.purgeBefore||0);
   tx.update(r,{purging:true,purgeBefore:cutoff,lastText:'',lastMessageId:'',lastSender:'',lastSenderName:'',pinnedId:'',pinnedText:'',lastReadBy:{},updatedAt:cutoff});
  });
  const result=await purgeChat(r);return {ok:true,pending:!result.done};
 }
 async function adminProfile(a,d){
  if(!a.owner)fail('Только владелец LT Склад','permission-denied');
  const target=await identity(id(d.uid));if(!target)fail('Сотрудник недоступен','not-found');
  const [person,legacy]=await db.getAll(peopleRef(target.uid),ref('office_story_profiles',target.uid));
  const prefs={...DEFAULT,...data(person)?.prefs},old=data(legacy)||{},photo=prefs.avatarSet||prefs.avatar?prefs.avatar:old.photo;
  // Administrative access is limited to employee directory fields, not chat or story content.
  await col('hub_admin_audit').doc().set({action:'employeeProfile',actorUid:a.uid,targetUid:target.uid,at:Date.now()});
  return {profile:{uid:target.uid,name:target.name,role:target.role,nickname:prefs.nickname,bio:prefs.bio,phone:prefs.phone,avatar:validAvatar(photo)?photo:''}}
 }
 async function adminAudit(a){
  if(!a.owner)fail('Только владелец LT Склад','permission-denied');
  const q=await col('hub_admin_audit').orderBy('at','desc').limit(50).get();
  return {entries:rows(q)};
 }
 const right=(c,a,r)=>c.ownerUid===a.uid||(c.admins?.[a.uid]||[]).includes(r);
 const directData=(a,b)=>({kind:'direct',members:[a.uid,b.uid].sort(),roles:[a.role,b.role],ownerUid:a.uid,admins:{},title:'',description:'',avatar:'',createdAt:Date.now(),updatedAt:Date.now(),lastText:'',lastSender:'',lastMessageId:'',pinnedId:''});
 async function savedChat(a){
  const r=chatRef('saved_'+hash(a.uid));
  await db.runTransaction(async tx=>{const old=await tx.get(r);if(old.exists){const c=member(old,a);if(c.kind!=='saved'||c.members.length!==1||c.ownerUid!==a.uid)fail('Нет доступа','permission-denied');return}
   tx.set(r,{...directData(a,a),kind:'saved',title:'Избранное',members:[a.uid],roles:[a.role]});
  });return {chatId:r.id};
 }
 function locationValue(v){if(v==null)return null;if(typeof v!=='object'||typeof v.lat!=='number'||typeof v.lng!=='number'||!Number.isFinite(v.lat)||!Number.isFinite(v.lng)||Math.abs(v.lat)>90||Math.abs(v.lng)>180)fail('Некорректные координаты');return {lat:Math.round(v.lat*1e6)/1e6,lng:Math.round(v.lng*1e6)/1e6};}
 function withPreview(u,v){const f=u.attachment;if(!v||!['image','video'].includes(f.kind))return f;
  if(typeof v.thumb==='string'&&v.thumb.length<=50000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v.thumb))f.thumb=v.thumb;
  if(f.kind==='video'&&typeof v.duration==='number'&&Number.isFinite(v.duration)&&v.duration>=0&&v.duration<=86400)f.duration=Math.round(v.duration);
  return f;}
 async function direct(a,d){
  const b=await identity(id(d.uid));if(!b||b.uid===a.uid)fail('Сотрудник недоступен');
  const key=pair(a.uid,b.uid),chat=chatRef(key),rq=ref('hub_requests',key);
  const result=await db.runTransaction(async tx=>{
   const old=await tx.get(chat),r=await tx.get(rq);
   if(old.exists){member(old,a);if(old.data().closed)fail('Общение закрыто сотрудником офиса','permission-denied');return {chatId:key}}
   if(['sew','moscow'].includes(a.role)&&b.role==='office'&&!(a.role==='moscow'?b.prefs.allowMoscowDirect:b.prefs.allowSewDirect)&&r.data()?.status!=='accepted'){
    if(r.data()?.status==='rejected'&&Date.now()-(r.data().updatedAt||0)<DAY)fail('Запрос отклонён. Повторить можно через сутки','failed-precondition');
    if(!r.exists||r.data().status!=='pending')tx.set(rq,{sewUid:a.uid,officeUid:b.uid,members:[a.uid,b.uid],status:'pending',createdAt:Date.now(),updatedAt:Date.now()});
    return {pending:true,created:!r.exists||r.data().status!=='pending'};
   }
   tx.set(chat,directData(a,b));if(a.role!==b.role&&[a.role,b.role].includes('office'))tx.set(rq,{sewUid:a.role==='office'?b.uid:a.uid,officeUid:a.role==='office'?a.uid:b.uid,members:[a.uid,b.uid],status:'accepted',createdAt:r.data()?.createdAt||Date.now(),updatedAt:Date.now()});
   return {chatId:key};
  });
  if(result.created&&b.prefs.chatPush!==false){try{setupPush();await sendPush(b.uid,{kind:'office-chat',eventId:'request:'+key+':'+Date.now(),tag:'hub-request-'+key,title:'Запрос на общение',body:a.name+' хочет написать вам',url:'team.html?tab=contacts'})}catch(e){console.warn('LT Team request push',e?.code||'unavailable')}}
  return result
 }
 async function requests(a){const q=await col('hub_requests').where('members','array-contains',a.uid).get();return {requests:rows(q).filter(r=>r.status!=='accepted')}}
 async function respond(a,d){
  office(a);const q=ref('hub_requests',id(d.id)),ch=chatRef(d.id),r=data(await q.get());
  if(!r||r.officeUid!==a.uid)fail('Нет доступа к запросу','permission-denied');
  const b=await identity(r.sewUid);if(!b||!['sew','moscow'].includes(b.role))fail('Сотрудник недоступен');
  if(!['accept','reject'].includes(d.operation))fail('Выберите решение');
  return db.runTransaction(async tx=>{const cur=await tx.get(q),existing=await tx.get(ch);if(cur.data()?.status!=='pending')fail('Запрос уже обработан','failed-precondition');
   tx.update(q,{status:d.operation==='accept'?'accepted':'rejected',updatedAt:Date.now()});
   if(d.operation==='accept'&&!existing.exists)tx.set(ch,directData(a,b));
   return {chatId:d.operation==='accept'?d.id:''};
  })
 }
 async function group(a,d){
  const members=unique(Array.isArray(d.members)?d.members.map(id):[]).filter(x=>x!==a.uid);if(!members.length||members.length>=MAX_GROUP)fail('Выберите от 1 до 39 участников');
  const peers=await Promise.all(members.map(x=>identity(x)));if(peers.some(x=>!x||x.role!==a.role))fail('Группы создаются внутри своего подразделения','permission-denied');
  const title=str(d.title,100,true),description=str(d.description,500),avatar=validAvatar(d.avatar)?d.avatar:'',r=col('hub_chats').doc();
  await r.set({kind:'group',title,description,avatar,members:[a.uid,...members],roles:[a.role],ownerUid:a.uid,admins:{},createdAt:Date.now(),updatedAt:Date.now(),lastText:'',lastSender:'',lastMessageId:'',pinnedId:''});return {chatId:r.id}
 }
 async function manage(a,d){
  const r=chatRef(d.chatId),op=d.operation;let peer=null;
  if(op==='invite')peer=await identity(id(d.target));
  return db.runTransaction(async tx=>{
   const s=await tx.get(r),c=requireWritable(member(s,a)),p={}; 
   if(op==='pin'||op==='unpin'){
    if(c.kind==='group'&&!right(c,a,'pin'))fail('Нет права закреплять','permission-denied');
    if(op==='pin'){const m=await tx.get(r.collection('messages').doc(id(d.messageId)));if(!m.exists)fail('Сообщение удалено');p.pinnedId=m.id;p.pinnedText=preview(m.data())}else {p.pinnedId='';p.pinnedText=''}
   }else{
    if(c.kind!=='group')fail('Только для групп');
    if(op==='edit'){if(!right(c,a,'edit'))fail('Нет прав','permission-denied');p.title=str(d.title,100,true);p.description=str(d.description,500);if(d.avatar!==undefined){if(!validAvatar(d.avatar))fail('Некорректный аватар');p.avatar=d.avatar;p.avatarSet=true}}
    else if(op==='invite'){if(!right(c,a,'invite')||!peer||peer.role!==a.role||!c.roles.includes(peer.role))fail('Недоступный участник','permission-denied');if(c.members.length>=MAX_GROUP&&!c.members.includes(peer.uid))fail('Группа заполнена');p.members=unique([...c.members,peer.uid])}
    else if(op==='remove'){const target=id(d.target);if(target===c.ownerUid||!(right(c,a,'remove')||target===a.uid))fail('Нет прав','permission-denied');p.members=c.members.filter(x=>x!==target);p.admins={...c.admins};delete p.admins[target]}
    else if(op==='admin'){if(!right(c,a,'appoint')||d.target===c.ownerUid||!c.members.includes(id(d.target)))fail('Нет прав','permission-denied');const rights=unique(Array.isArray(d.rights)?d.rights.filter(x=>C.RIGHTS.includes(x)):[]);if(a.uid!==c.ownerUid&&rights.some(x=>!right(c,a,x)))fail('Нельзя выдать отсутствующие права','permission-denied');p.admins={...c.admins,[d.target]:rights}}
    else fail('Неизвестное действие')
   }
   tx.update(r,p);return {ok:true}
  })
 }
 function mediaKind(mime){return /^image\/(jpeg|png|webp|gif|avif|heic|heif)$/i.test(mime)?'image':/^video\//.test(mime)?'video':/^audio\//.test(mime)?'audio':'file'}
 function allowedFile(mime){return /^(image\/(jpeg|png|webp|gif|avif|heic|heif)|video\/(mp4|webm|quicktime|3gpp)|audio\/(webm|ogg|mp4|mpeg|wav|x-wav|aac)|application\/(pdf|msword|vnd\.openxmlformats-officedocument\.[a-z.]+|vnd\.ms-excel|zip|x-zip-compressed|octet-stream)|text\/(plain|csv))$/i.test(mime)}
 async function prepareUpload(a,d){
  const scope=d.scope,mime=str(d.mime,150,true),size=num(d.size,30*MB),kind=mediaKind(mime),name=str(d.name,180,true);
  if(!size||!allowedFile(mime))fail('Формат файла не поддерживается');
  if(scope==='story'&&(!['image','video'].includes(kind)||size>15*MB))fail('История: фото или видео до 15 МБ');
  if(scope==='chat'&&size>(['image','video'].includes(kind)?30:25)*MB)fail('Файл слишком большой');
  if(scope==='claim'){office(a);if(size>25*MB)fail('Документ до 25 МБ')}
  if(!['story','chat','claim'].includes(scope))fail('Некорректный тип загрузки');
  let chatId='';if(scope==='chat'){chatId=id(d.chatId);requireWritable(member(await chatRef(chatId).get(),a))}
  const r=col('hub_uploads').doc(),path=scope==='chat'?'hub_chat_media/'+chatId+'/'+a.uid+'/'+r.id:scope==='story'?'hub_story_media/'+a.uid+'/'+r.id:'hub_claim_media/'+a.uid+'/'+r.id;
  const now=Date.now();await r.set({uid:a.uid,scope,chatId,path,size,mime,kind,name,createdAt:now,expiresAt:now+30*MIN,status:'pending'});
  return {id:r.id,path}
 }
 async function uploaded(a,uploadId,scope,chatId=''){
  const r=uploadRef(uploadId),s=await r.get(),v=data(s);
  if(!v||v.uid!==a.uid||v.scope!==scope||v.chatId!==chatId||v.status!=='pending'||v.expiresAt<=Date.now())fail('Загрузка недоступна или устарела','failed-precondition');
  const file=bucket().file(v.path),meta=(await file.getMetadata())[0];
  if(Number(meta.size)!==v.size||meta.contentType!==v.mime)fail('Файл не соответствует параметрам');
  // Remove automatic permanent download tokens; downloads use authenticated getBlob.
  if(meta.metadata?.firebaseStorageDownloadTokens||scope==='story')await file.setMetadata({cacheControl:'private, no-store, max-age=0',metadata:{...meta.metadata,firebaseStorageDownloadTokens:null}});
  return {ref:r,value:v,attachment:{path:v.path,name:v.name,size:v.size,kind:v.kind,mime:v.mime}}
 }
 async function checkUploads(tx,ups){for(const u of ups){const s=await tx.get(u.ref),v=data(s);if(!v||v.status!=='pending'||v.expiresAt<=Date.now()||v.uid!==u.value.uid||v.path!==u.value.path)fail('Загрузка уже использована','failed-precondition')}}
 const finishUploads=(tx,ups)=>{for(const u of ups)tx.delete(u.ref)};
 const preview=m=>m.text||(m.location?'Геопозиция':'')||m.attachments?.map(f=>({image:'Фото',video:'Видео',audio:'Голосовое сообщение',file:f.name}[f.kind]||'Файл')).join(', ').slice(0,150)||'Сообщение';
 async function send(a,d,storyId=''){
  const r=chatRef(d.chatId),m=r.collection('messages').doc(id(d.messageId)),text=str(d.text,3000),reply=d.replyToId?id(d.replyToId):'',keys=unique(Array.isArray(d.uploadIds)?d.uploadIds.map(id):[]);
  const location=locationValue(d.location);
  if(keys.length>5||!text&&!keys.length&&!location)fail('Введите сообщение или добавьте файл');
  requireWritable(member(await r.get(),a));
  if((await m.get()).exists)return {ok:true};
  const ups=await Promise.all(keys.map(x=>uploaded(a,x,'chat',r.id)));
  return db.runTransaction(async tx=>{const cs=await tx.get(r),old=await tx.get(m),c=requireWritable(member(cs,a));if(c.closed)fail('Общение закрыто');if(old.exists)return {ok:true};
   if(reply){const x=await tx.get(r.collection('messages').doc(reply));if(!x.exists)fail('Исходное сообщение удалено')}
   let storyReply=null;
   if(storyId){const st=data(await tx.get(storyRef(storyId)));if(!storyVisible(st,a)||c.kind!=='direct'||!c.members.includes(st.ownerUid)||st.ownerUid===a.uid)fail('История недоступна','permission-denied');storyReply={id:storyId,label:'Ответ на историю'}}
   await checkUploads(tx,ups);const now=Math.max(Date.now(),(c.updatedAt||0)+1,(c.purgeBefore||0)+1),message={senderUid:a.uid,senderName:a.name,text,attachments:ups.map((u,i)=>withPreview(u,Array.isArray(d.previews)?d.previews[i]:null)),replyToId:reply,createdAt:now,readBy:{}};
   if(storyReply)message.storyReply=storyReply;if(location)message.location=location;
   tx.set(m,message);tx.update(r,{lastMessageId:m.id,lastText:preview(message).slice(0,160),lastSender:a.uid,lastSenderName:a.name,updatedAt:now});finishUploads(tx,ups);return {ok:true};
  })
 }
 async function readMessages(a,d){
  const r=chatRef(d.chatId),ids=unique(Array.isArray(d.messageIds)?d.messageIds.map(id):[]).slice(0,30);
  if(!ids.length)return {ok:true};
  await db.runTransaction(async tx=>{const c=requireWritable(member(await tx.get(r),a));if(c.kind==='group'&&a.prefs.anonymousGroupRead===true)return;const ss=await Promise.all(ids.map(x=>tx.get(r.collection('messages').doc(x))));
   for(const s of ss)if(s.exists&&s.data().senderUid!==a.uid&&!s.data().readBy?.[a.uid])tx.update(s.ref,{['readBy.'+a.uid]:Date.now()});
   if(c.lastMessageId&&c.lastReadBy?.[a.uid]!==c.lastMessageId&&ss.some(s=>s.exists&&s.id===c.lastMessageId&&s.data().senderUid!==a.uid))tx.update(r,{lastReadBy:{...(c.lastReadBy||{}),[a.uid]:c.lastMessageId}})
  });return {ok:true}
 }
 async function reactMessage(a,d){
  if(d.source==='office'&&a.role!=='office')fail('Нет доступа','permission-denied');
  const r=d.source==='office'?ref('office_chats',d.chatId):chatRef(d.chatId),m=r.collection('messages').doc(id(d.messageId)),emoji=d.emoji;
  if(emoji!==''&&!REACTIONS.includes(emoji))fail('Недопустимая реакция');
  return db.runTransaction(async tx=>{member(await tx.get(r),a);const v=data(await tx.get(m));if(!v)fail('Сообщение удалено','not-found');const reactions={...(v.reactions||{})};if(!emoji||reactions[a.uid]===emoji&&d.ensure!==true)delete reactions[a.uid];else reactions[a.uid]=emoji;tx.update(m,{reactions});return {ok:true}})
 }
 async function editMessage(a,d){
  const r=chatRef(d.chatId),m=r.collection('messages').doc(id(d.messageId)),text=str(d.text,3000);
  requireWritable(member(await r.get(),a));
  const before=data(await m.get());if(!before||before.senderUid!==a.uid)fail('Можно редактировать только своё сообщение','permission-denied');
  const replacement=d.uploadId?await uploaded(a,id(d.uploadId),'chat',r.id):null;
  return db.runTransaction(async tx=>{const c=requireWritable(member(await tx.get(r),a)),sn=await tx.get(m),v=data(sn);if(!v||v.senderUid!==a.uid)fail('Можно редактировать только своё сообщение','permission-denied');
   const files=[...(v.attachments||[])];let removed=null;
   if(replacement){const i=d.attachmentIndex;if(!Number.isInteger(i)||i<0||i>=files.length||files[i].path!==d.expectedPath)fail('Вложение уже изменено');await checkUploads(tx,[replacement]);removed=files[i];files[i]=withPreview(replacement,d.preview);}
   if(!text&&!files.length&&!v.location)fail('Сообщение пустое');
   tx.update(m,{text,attachments:files,editedAt:Date.now()});const upd={};if(c.lastMessageId===m.id)upd.lastText=preview({...v,text,attachments:files}).slice(0,160);if(c.pinnedId===m.id)upd.pinnedText=preview({...v,text,attachments:files}).slice(0,160);if(Object.keys(upd).length)tx.update(r,upd);
   if(replacement){finishUploads(tx,[replacement]);if(typeof removed.path==='string'&&removed.path.startsWith('hub_chat_media/'+r.id+'/'))tx.set(col('hub_garbage').doc(),{path:removed.path,createdAt:Date.now()})}
   return {ok:true}});
 }
 async function deleteMessages(a,d){
  const r=chatRef(d.chatId);member(await r.get(),a);
  let ids=unique(Array.isArray(d.messageIds)?d.messageIds.map(id):[]).slice(0,25);
  if(d.allOwn===true)ids=(await r.collection('messages').where('senderUid','==',a.uid).limit(25).get()).docs.map(x=>x.id);
  if(!ids.length)return {count:0};
  return db.runTransaction(async tx=>{
   const c=requireWritable(member(await tx.get(r),a)),ss=await Promise.all(ids.map(x=>tx.get(r.collection('messages').doc(x))));
   if(ss.some(s=>s.exists&&s.data().senderUid!==a.uid))fail('Можно удалять только свои сообщения','permission-denied');
   const existing=ss.filter(s=>s.exists);
   // Keep preview consistent; read before writing.
   let next=null;if(ids.includes(c.lastMessageId)){const newest=await tx.get(r.collection('messages').orderBy('createdAt','desc').limit(26));next=newest.docs.find(s=>!ids.includes(s.id))}
   for(const s of existing){for(const f of s.data().attachments||[])tx.set(col('hub_garbage').doc(),{path:f.path,createdAt:Date.now()});tx.delete(s.ref)}
   const p={};if(ids.includes(c.lastMessageId))Object.assign(p,next?{lastMessageId:next.id,lastText:preview(next.data()).slice(0,160),lastSender:next.data().senderUid,lastSenderName:next.data().senderName,updatedAt:next.data().createdAt}:{lastMessageId:'',lastText:'',lastSender:'',lastSenderName:''});
   if(ids.includes(c.pinnedId))Object.assign(p,{pinnedId:'',pinnedText:''});if(Object.keys(p).length)tx.update(r,p);return {count:existing.length,more:d.allOwn===true&&existing.length===25}
  })
 }
 async function forward(a,d){
  if(d.source==='office'&&a.role!=='office')fail('Нет доступа','permission-denied');const source=d.source==='office'?ref('office_chats',d.sourceChatId):chatRef(d.sourceChatId),target=chatRef(d.chatId);requireWritable(member(await source.get(),a));requireWritable(member(await target.get(),a));
  const sourceChat=member(await source.get(),a);const m=data(await source.collection('messages').doc(id(d.messageId)).get());if(!m)fail('Сообщение удалено');
  const targetId=id(d.newId),dest=target.collection('messages').doc(targetId);
  if((await dest.get()).exists)return {ok:true};
  // Independent copies, never expose an attachment to a member of another chat via its old storage path.
  const files=[];try{
   for(const f of m.attachments||[]){const key=crypto.randomUUID().replace(/-/g,''),path='hub_chat_media/'+target.id+'/'+a.uid+'/'+key;await bucket().file(f.path).copy(bucket().file(path),{metadata:{metadata:{firebaseStorageDownloadTokens:null}}});files.push({...f,path})}
   await db.runTransaction(async tx=>{requireWritable(member(await tx.get(source),a));const c=requireWritable(member(await tx.get(target),a));if(c.closed)fail('Общение закрыто');if(!(await tx.get(source.collection('messages').doc(id(d.messageId)))).exists)fail('Сообщение удалено');if((await tx.get(dest)).exists)fail('Сообщение уже отправлено','already-exists');
    const value={senderUid:a.uid,senderName:a.name,forwardedFrom:m.forwardedFrom||m.senderName||'Сотрудник',forwardedGroup:sourceChat.kind==='group'?sourceChat.title:(m.forwardedGroup||''),text:typeof d.text==='string'?str(d.text,3000):(m.text||''),attachments:files,replyToId:'',createdAt:Math.max(Date.now(),(c.updatedAt||0)+1,(c.purgeBefore||0)+1),readBy:{}};
    if(m.location)value.location=locationValue(m.location);if(!value.text&&!files.length&&!value.location)fail('Сообщение пустое');tx.set(dest,value);tx.update(target,{lastMessageId:targetId,lastText:preview(value).slice(0,160),lastSender:a.uid,lastSenderName:a.name,updatedAt:value.createdAt});
   });return {ok:true}
  }catch(e){await Promise.allSettled(files.map(f=>bucket().file(f.path).delete({ignoreNotFound:true})));throw e}
 }
 async function publishStory(a,d){
  const caption=str(d.caption,1000),uid=id(d.uploadId),u=await uploaded(a,uid,'story'),r=storyRef(uid);
  if(a.role==='office'&&!a.owner){
   const p=data(await ref('users',a.uid).get());
   const account=await auth.getUser(a.uid);
   if(p?.storyPost!==true&&!(p?.storyPost==null&&String(account.email||'').toLowerCase()==='lidertekstil4@gmail.com'))fail('Владелец не разрешил публикацию историй','permission-denied')
  }
  const audience=['team','all','selected'].includes(d.audience)?d.audience:'team';
  const selected=audience==='selected'?unique(Array.isArray(d.selected)?d.selected.map(id):[]).slice(0,150):[];
  if(audience==='selected'&&!selected.length)fail('Выберите сотрудников');
  if(selected.length&&!(await Promise.all(selected.map(x=>identity(x)))).every(Boolean))fail('В списке есть недоступные сотрудники');
  return db.runTransaction(async tx=>{await checkUploads(tx,[u]);if((await tx.get(r)).exists)fail('История уже опубликована');
   const now=Date.now(),v={ownerUid:a.uid,ownerName:a.name,role:a.role,audience,selected,allowDownload:d.allowDownload===true,caption,media:u.attachment,createdAt:now,expiresAt:now+DAY,deleting:false};
   tx.set(r,v);finishUploads(tx,[u]);return {id:r.id,expiresAt:v.expiresAt};
  })
 }
 async function storyList(a){const now=Date.now(),q=await col('hub_stories').where('expiresAt','>',now).get();return {stories:rows(q).filter(s=>storyVisible(s,a,now)).sort((a,b)=>b.createdAt-a.createdAt),now}}
 async function accessStory(a,d){const r=storyRef(d.id),v=data(await r.get());if(!storyVisible(v,a))fail('История недоступна или истекла','not-found');return {r,v}}
 async function seen(a,d){const r=storyRef(d.id);return db.runTransaction(async tx=>{const v=data(await tx.get(r));if(!storyVisible(v,a))fail('История недоступна или истекла','not-found');if(a.uid!==v.ownerUid){const view=r.collection('views').doc(a.uid),old=await tx.get(view);if(!old.exists)tx.set(view,{uid:a.uid,name:a.name,seenAt:Date.now()})}return {ok:true}})}
 async function storyLikeState(a,d){
  const {r,v}=await accessStory(a,d);
  const own=data(await r.collection('likes').doc(a.uid).get());
  return {liked:own?.liked===true,count:Math.max(0,Number(v.likeCount)||0)};
 }
 async function storyLike(a,d){
  if(typeof d.liked!=='boolean')fail('Некорректное действие');
  const r=storyRef(d.id),lr=r.collection('likes').doc(a.uid);
  const result=await db.runTransaction(async tx=>{
   const [ss,ls]=await Promise.all([tx.get(r),tx.get(lr)]),st=data(ss),old=data(ls)||{};
   if(!storyVisible(st,a)||st.ownerUid===a.uid)fail('История недоступна','permission-denied');
   const before=old.liked===true,liked=d.liked,count=Math.max(0,Number(st.likeCount)||0)+(liked===before?0:liked?1:-1);
   const notify=liked&&!before&&!old.notifiedAt;
   if(liked!==before){tx.set(lr,{liked,notifiedAt:notify?Date.now():old.notifiedAt||0},{merge:true});tx.update(r,{likeCount:Math.max(0,count)})}
   return {liked,count:Math.max(0,count),notify,owner:st.ownerUid};
  });
  if(result.notify)try{const owner=await identity(result.owner);if(owner&&owner.prefs.chatPush!==false){setupPush();await sendPush(owner.uid,{kind:'office-chat',eventId:'story-like:'+r.id+':'+a.uid,tag:'story-like-'+r.id+'-'+a.uid,title:'Нравится ваша история',body:a.name+' отметил(а) вашу историю',url:'team.html?owner='+encodeURIComponent(owner.uid)})}}catch(e){console.warn('LT story like push:',e?.code||'unavailable')}
  return {liked:result.liked,count:result.count};
 }
 async function storyViews(a,d){const {r,v}=await accessStory(a,d);if(v.ownerUid!==a.uid)fail('Только автор','permission-denied');return {views:rows(await r.collection('views').get())}}
 async function storyDownload(a,d){const {v}=await accessStory(a,d);if(v.ownerUid!==a.uid&&!v.allowDownload)fail('Автор не разрешил скачивание','permission-denied');return {media:v.media}}
 async function updateStory(a,d){const r=storyRef(d.id);return db.runTransaction(async tx=>{const v=data(await tx.get(r));if(!storyVisible(v,a)||v.ownerUid!==a.uid)fail('Только автор','permission-denied');tx.update(r,{allowDownload:d.allowDownload===true});return {ok:true}})}
 async function storyComments(a,d){
  const {r}=await accessStory(a,d);
  return {comments:rows(await r.collection('comments').orderBy('createdAt','desc').limit(100).get()).reverse()};
 }
 async function storyComment(a,d){
  const r=storyRef(d.id),m=r.collection('comments').doc(id(d.commentId)),text=str(d.text,500,true);
  return db.runTransaction(async tx=>{const s=data(await tx.get(r)),old=await tx.get(m);if(!storyVisible(s,a))fail('История недоступна','not-found');if(!old.exists)tx.set(m,{uid:a.uid,name:a.name,text,createdAt:Date.now()});return {ok:true}})
 }
 async function deleteStoryComment(a,d){
  const r=storyRef(d.id),m=r.collection('comments').doc(id(d.commentId));
  return db.runTransaction(async tx=>{const s=data(await tx.get(r)),v=data(await tx.get(m));if(!storyVisible(s,a)||!v||v.uid!==a.uid&&s.ownerUid!==a.uid)fail('Нет доступа','permission-denied');tx.delete(m);return {ok:true}})
 }
 async function storyReply(a,d){
  const {r,v}=await accessStory(a,d);if(v.ownerUid===a.uid)fail('Это ваша история');const text=str(d.text,1000,true),messageId=id(d.messageId);
  const result=await direct(a,{uid:v.ownerUid});if(result.pending)return {pending:true};
  await send(a,{chatId:result.chatId,messageId,text},r.id);return {ok:true,chatId:result.chatId}
 }
 async function removeStory(r){const s=await r.get();if(!s.exists)return;const v=s.data();await r.set({deleting:true,expiresAt:Math.min(v.expiresAt,Date.now())},{merge:true});if(v.media?.path)await bucket().file(v.media.path).delete({ignoreNotFound:true});await db.recursiveDelete(r)}
 async function deleteStory(a,d){const {r,v}=await accessStory(a,d);if(v.ownerUid!==a.uid)fail('Только автор','permission-denied');await removeStory(r);return {ok:true}}
 async function saveClaim(a,d){
  office(a);const market=str(d.market,50,true),reference=str(d.reference,120,true);if(!MARKETS.includes(market))fail('Выберите маркетплейс');
  const v={market,reference,title:str(d.title,140,true),sent:num(d.sent),accepted:num(d.accepted),wrong:num(d.wrong||0),amount:num(d.amount||0,1e12),currency:['UZS','RUB','USD'].includes(d.currency)?d.currency:'UZS',status:STATES.includes(d.status)?d.status:'new',sentAt:d.sentAt?time(d.sentAt):0,deadline:d.deadline?time(d.deadline):0,note:str(d.note,3000),assigneeUid:id(d.assigneeUid||a.uid)};
  if(v.deadline&&v.sentAt&&v.deadline<v.sentAt)fail('Срок раньше даты отправки');
  for(const k of PLAN_TIMES)if(Object.hasOwn(d,k))v[k]=d[k]?time(d[k]):0;
  for(const [k,min,max] of [['departureDays',0,7],['transitDays',1,14],['bufferDays',0,7]])if(Object.hasOwn(d,k)){if(!Number.isSafeInteger(d[k])||d[k]<min||d[k]>max)fail('Проверьте запас и длительность доставки');v[k]=d[k]}
  for(const k of ['slotConfirmed','logisticsConfirmed'])if(Object.hasOwn(d,k))v[k]=d[k]===true;
  for(const [k,max] of [['origin',80],['destination',80],['pvzAddress',240],['logisticsRef',120]])if(Object.hasOwn(d,k))v[k]=str(d[k],max);
  const who=await identity(v.assigneeUid);if(!who||who.role!=='office')fail('Выберите сотрудника офиса');
  v.assigneeName=who.name;v.updatedAt=Date.now();v.updatedBy=a.uid;
  const items=Array.isArray(d.evidence)?d.evidence:[];if(items.length>8)fail('Не более 8 новых файлов за сохранение');
  const ups=await Promise.all(items.map(x=>uploaded(a,id(x.uploadId),'claim')));
  if(unique(ups.map(x=>x.ref.id)).length!==ups.length)fail('Повтор файла');
  const r=d.id?ref('hub_claims',d.id):col('hub_claims').doc();
  return db.runTransaction(async tx=>{
   const old=data(await tx.get(r));if(d.id&&!old)fail('Поставка не найдена');
   if(old&&!a.owner&&old.creatorUid!==a.uid&&old.assigneeUid!==a.uid)fail('Редактирование только ответственным или автором','permission-denied');
   const plan={...old,...v};
   if(plan.slotEnd&&(!plan.slotStart||plan.slotEnd<plan.slotStart))fail('Окончание тайм-слота раньше начала');
   if(plan.assemblyDoneAt&&plan.assemblyAt&&plan.assemblyDoneAt<plan.assemblyAt)fail('Окончание сборки раньше начала');
   if(plan.assemblyReadyAt&&plan.assemblyAt&&plan.assemblyReadyAt<plan.assemblyAt)fail('Плановая готовность раньше начала сборки');
   if(plan.pvzTargetAt&&(plan.pvzTargetAt+5*3600000)%DAY!==0)fail('День сдачи должен быть календарной датой Ташкента');
   if(plan.carrierAt&&plan.pvzAt&&plan.carrierAt<plan.pvzAt)fail('Выезд машины раньше сдачи в ПВЗ');
   if(plan.carrierPlannedAt&&plan.pvzPlannedAt&&plan.carrierPlannedAt<plan.pvzPlannedAt&&!plan.carrierAt)fail('Плановый выезд машины раньше сдачи в ПВЗ');
   if(plan.slotConfirmed&&!plan.slotStart)fail('Укажите дату тайм-слота');
   if(plan.logisticsConfirmed&&!plan.pvzPlannedAt)fail('Укажите дату сдачи по заявке логистики');
   await checkUploads(tx,ups);
   const evidence=[...(old?.evidence||[]),...ups.map((u,i)=>({...u.attachment,category:EVIDENCE_ROLES.includes(items[i].category)?items[i].category:'other',source:items[i].source==='camera'?'camera':'file',capturedAt:safeMs(items[i].capturedAt)?items[i].capturedAt:0,savedAt:Date.now(),by:a.uid,byName:a.name}))];if(evidence.length>50)fail('Достигнут лимит 50 файлов');
   tx.set(r,{...old,...v,creatorUid:old?.creatorUid||a.uid,creatorName:old?.creatorName||a.name,createdAt:old?.createdAt||Date.now(),evidence});
   tx.set(r.collection('audit').doc(),{at:Date.now(),by:a.uid,byName:a.name,status:v.status,sent:v.sent,accepted:v.accepted,wrong:v.wrong,amount:v.amount,added:ups.length});
   finishUploads(tx,ups);return {id:r.id}
  })
 }
 async function appendClaimEvidence(a,d){
  office(a);const r=ref('hub_claims',d.id),items=Array.isArray(d.evidence)?d.evidence:[];
  if(!items.length||items.length>8)fail('Прикрепите от 1 до 8 файлов');
  const ups=await Promise.all(items.map(x=>uploaded(a,id(x.uploadId),'claim')));
  if(unique(ups.map(x=>x.ref.id)).length!==ups.length)fail('Повтор файла');
  return db.runTransaction(async tx=>{
   const old=data(await tx.get(r));if(!old)fail('Поставка не найдена');
   if(!a.owner&&old.creatorUid!==a.uid&&old.assigneeUid!==a.uid)fail('Редактирование только ответственным или автором','permission-denied');
   await checkUploads(tx,ups);const now=Date.now();
   const evidence=[...(old.evidence||[]),...ups.map((u,i)=>({...u.attachment,category:EVIDENCE_ROLES.includes(items[i].category)?items[i].category:'other',source:items[i].source==='camera'?'camera':'file',capturedAt:safeMs(items[i].capturedAt)?items[i].capturedAt:0,savedAt:now,by:a.uid,byName:a.name}))];
   if(evidence.length>50)fail('Достигнут лимит 50 файлов');
   tx.update(r,{evidence,updatedAt:now,updatedBy:a.uid});
   tx.set(r.collection('audit').doc(),{at:now,by:a.uid,byName:a.name,status:old.status,sent:old.sent,accepted:old.accepted,wrong:old.wrong,amount:old.amount,added:ups.length});
   finishUploads(tx,ups);return {id:r.id,count:evidence.length};
  })
 }
 async function claims(a,d){office(a);let q=col('hub_claims').orderBy('createdAt','desc').limit(100);if(d.before&&safeMs(d.before))q=col('hub_claims').where('createdAt','<',d.before).orderBy('createdAt','desc').limit(100);return {claims:rows(await q.get())}}
 async function claimInfo(a,d){office(a);const r=ref('hub_claims',d.id),s=await r.get();if(!s.exists)fail('Поставка не найдена');return {claim:{id:r.id,...s.data()},audit:rows(await r.collection('audit').orderBy('at','desc').limit(50).get())}}
 async function saveEvent(a,d){
  office(a);const r=d.id?ref('hub_events',d.id):col('hub_events').doc(),start=time(d.start),end=time(d.end||d.start);
  if(end<start||end-start>31*DAY)fail('Проверьте время окончания');
  const event={title:str(d.title,140,true),description:str(d.description,1000),category:CATEGORIES.includes(d.category)?d.category:'Другое',start,end,scope:d.scope==='personal'?'personal':'office',updatedAt:Date.now()};
  return db.runTransaction(async tx=>{const old=data(await tx.get(r));if(d.id&&!old)fail('Событие не найдено');if(old&&old.ownerUid!==a.uid&&!a.owner)fail('Редактирование только автором','permission-denied');if(old?.scope==='personal'&&old.ownerUid!==a.uid)fail('Личное событие','permission-denied');tx.set(r,{...event,ownerUid:old?.ownerUid||a.uid,ownerName:old?.ownerName||a.name,createdAt:old?.createdAt||Date.now()});return {id:r.id}})
 }
 async function deleteEvent(a,d){office(a);const r=ref('hub_events',d.id);return db.runTransaction(async tx=>{const x=data(await tx.get(r));if(!x||x.ownerUid!==a.uid&&(!a.owner||x.scope==='personal'))fail('Нет доступа','permission-denied');tx.delete(r);return {ok:true}})}
 async function calendar(a,d){
  office(a);const from=time(d.from),to=time(d.to);if(from>=to||to-from>62*DAY)fail('Выберите диапазон не более двух месяцев');
  // Include events spanning the month; max event duration is 31 days.
  const [ev,cl,own,created]=await Promise.all([col('hub_events').where('start','>=',from-31*DAY).where('start','<',to).get(),col('hub_claims').where('deadline','>=',from).where('deadline','<',to).get(),
   col('office_tasks').where('assigneeUid','==',a.uid).where('dueAt','>=',from).where('dueAt','<',to).get(),col('office_tasks').where('creatorUid','==',a.uid).where('dueAt','>=',from).where('dueAt','<',to).get()]);
  const milestones=await Promise.all(['assemblyAt','plannedDispatchAt','pvzTargetAt','pvzPlannedAt','carrierPlannedAt','carrierAt','slotStart','sentAt'].map(k=>col('hub_claims').where(k,'>=',from).where(k,'<',to).get()));
  const claimMap=new Map([cl,...milestones].flatMap(q=>rows(q)).map(x=>[x.id,x]));
  let ts=unique([...own.docs,...created.docs].map(x=>x.id)).map(i=>[...own.docs,...created.docs].find(x=>x.id===i));
  if(a.owner)ts=(await col('office_tasks').where('dueAt','>=',from).where('dueAt','<',to).get()).docs;
  return {events:rows(ev).filter(e=>e.end>=from&&(e.scope==='office'||e.ownerUid===a.uid)),claims:[...claimMap.values()].map(x=>({id:x.id,title:x.title,market:x.market,deadline:x.deadline,status:x.status,assemblyAt:x.assemblyAt||0,plannedDispatchAt:x.plannedDispatchAt||0,pvzTargetAt:x.pvzTargetAt||0,pvzPlannedAt:x.pvzPlannedAt||0,carrierPlannedAt:x.carrierPlannedAt||0,carrierAt:x.carrierAt||0,slotStart:x.slotStart||0,sentAt:x.sentAt||0})),tasks:ts.map(s=>({id:s.id,title:s.data().title,dueAt:s.data().dueAt,status:s.data().status,assigneeUid:s.data().assigneeUid}))}
 }
 // V14: 1:1 call signaling. All writes go through verified employee identity.
 const callRef=x=>ref('hub_calls',x), slot=x=>ref('hub_call_inbox',x);
 const callLive=c=>c&&['ringing','accepted'].includes(c.status)&&c.expiresAt>Date.now();
 function callMember(c,a){if(!c||!c.members?.includes(a.uid))fail('Нет доступа к звонку','permission-denied');return c}
 function officeChatRef(x){return ref('office_chats',x)}
 function conversationRef(kind,x){return kind==='office'?officeChatRef(x):chatRef(x)}
 function callConversation(c,a,peer,source='hub'){if(source==='office'&&a.role!=='office')fail('Нет доступа','permission-denied');member(c,a);const v=data(c);if(v.kind!=='direct'||v.members.length!==2||!v.members.includes(peer)||v.closed||v.purging)fail('Звонок доступен только в личном чате','permission-denied');return v}
 function sdpValue(v,type){if(!v||v.type!==type||typeof v.sdp!=='string'||v.sdp.length>100000||!v.sdp.startsWith('v=0'))fail('Некорректное подключение');return {type,sdp:v.sdp}}
 function iceValue(v){if(!v||typeof v.candidate!=='string'||v.candidate.length>2048||!v.candidate.startsWith('candidate:'))fail('Некорректный ICE');const ix=v.sdpMLineIndex;if(ix!==null&&ix!==undefined&&(!Number.isInteger(ix)||ix<0||ix>20))fail('Некорректный ICE');return {candidate:v.candidate,sdpMid:typeof v.sdpMid==='string'?str(v.sdpMid,100):null,sdpMLineIndex:ix??null,usernameFragment:typeof v.usernameFragment==='string'?str(v.usernameFragment,256):null}}
 function iceConfig(a){const servers=[{urls:['stun:stun.l.google.com:19302']}],urls=String(process.env.LT_TURN_URLS||'').split(',').map(x=>x.trim()).filter(x=>/^turns?:[^\s]+$/.test(x)).slice(0,4),secret=process.env.LT_TURN_SECRET;
  // Coturn REST authentication: temporary credentials, secret never leaves backend.
  if(urls.length&&secret){const username=Math.floor(Date.now()/1000+14400)+':'+a.uid,credential=crypto.createHmac('sha1',secret).update(username).digest('base64');servers.push({urls,username,credential})}
  return {iceServers:servers,relayConfigured:servers.length>1}
 }
 const conferences=require('./conference.cjs')({db,identity,fail,id,data,ref,col,slot,pair,hash,iceConfig,sdpValue,iceValue,setupPush,sendPush});
 async function callCreate(a,d){
  const kind=d.source==='office'?'office':'hub',chatId=id(d.chatId),peer=id(d.peerUid),r=callRef(d.callId),mode=d.mode==='video'?'video':'audio',offer=sdpValue(d.offer,'offer');
  if(peer===a.uid||kind==='office'&&a.role!=='office')fail('Нет доступа','permission-denied');
  const b=await identity(peer);if(!b||kind==='office'&&b.role!=='office')fail('Сотрудник недоступен','permission-denied');
  const now=Date.now(),ch=conversationRef(kind,chatId);
  const result=await db.runTransaction(async tx=>{
   callConversation(await tx.get(ch),a,peer,kind);
   const [prior,left,right]=await Promise.all([tx.get(r),tx.get(slot(a.uid)),tx.get(slot(peer))]),prev=data(prior);
   if(prev){callMember(prev,a);if(prev.caller!==a.uid||prev.chatId!==chatId||prev.callee!==peer||prev.source!==kind)fail('Некорректный звонок');return {callId:r.id,created:false}}
   if([data(left),data(right)].some(x=>x&&x.callId&&x.expiresAt>now))fail('Сотрудник занят другим звонком','failed-precondition');
   // Keep rapid repeated calls in check, without blocking a new recipient for long.
   if(data(left)?.startedAt>now-4000)fail('Подождите несколько секунд','resource-exhausted');
   const expiresAt=now+45000,c={members:[a.uid,peer],caller:a.uid,callee:peer,callerName:a.name,calleeName:b.name,source:kind,chatId,mode,status:'ringing',offer,createdAt:now,updatedAt:now,expiresAt,seen:{[a.uid]:now,[peer]:now},iceCount:{},connected:{}};
   tx.set(r,c);for(const u of c.members)tx.set(slot(u),{callId:r.id,expiresAt,startedAt:now});return {callId:r.id,created:true}
  });
  if(result.created&&b.prefs.chatPush!==false){try{setupPush();await sendPush(peer,{kind:'office-chat',eventId:'call:'+r.id,expiresAt:now+45000,tag:'hub-call-'+r.id,title:({ru:mode==='video'?'Входящий видеозвонок':'Входящий звонок',uz:mode==='video'?'Kiruvchi videoqo‘ng‘iroq':'Kiruvchi qo‘ng‘iroq',kaa:mode==='video'?'Кириўши видео қоңыраў':'Кириўши қоңыраў'})[b.prefs.language]||'Входящий звонок',body:a.name,url:'team.html?call='+encodeURIComponent(r.id)})}catch(e){console.warn('LT call push:',e?.code||'unavailable')}}
  return result
 }
 async function callAccept(a,d){
  const r=callRef(d.callId),answer=sdpValue(d.answer,'answer'),now=Date.now();
  return db.runTransaction(async tx=>{
   const c=callMember(data(await tx.get(r)),a);if(c.callee!==a.uid)fail('Принять может только получатель','permission-denied');if(c.status==='accepted'){if(c.answer?.sdp!==answer.sdp)fail('Звонок уже принят на другом устройстве','failed-precondition');return {ok:true}}if(!callLive(c)||c.status!=='ringing')fail('Звонок завершён','failed-precondition');
   callConversation(await tx.get(conversationRef(c.source,c.chatId)),a,c.caller,c.source);
   const slots=await Promise.all(c.members.map(u=>tx.get(slot(u))));if(slots.some(x=>data(x)?.callId!==r.id))fail('Звонок завершён','failed-precondition');
   const expiresAt=now+150000;tx.update(r,{status:'accepted',answer,acceptedAt:now,updatedAt:now,expiresAt,seen:{[c.caller]:now,[c.callee]:now}});for(const u of c.members)tx.set(slot(u),{callId:r.id,expiresAt,startedAt:c.createdAt});return {ok:true}
  })
 }
 async function callIce(a,d){
  const r=callRef(d.callId),items=Array.isArray(d.items)?d.items:[];if(items.length>12)fail('Слишком много ICE');const list=items.map(x=>({key:id(x.key),value:iceValue(x.value)}));if(new Set(list.map(x=>x.key)).size!==list.length)fail('Некорректные ICE');if(!list.length)return {ok:true};
  return db.runTransaction(async tx=>{
   const c=callMember(data(await tx.get(r)),a);if(!callLive(c))fail('Звонок завершён','failed-precondition');callConversation(await tx.get(conversationRef(c.source,c.chatId)),a,c.members.find(u=>u!==a.uid),c.source);
   const refs=list.map(x=>r.collection('ice').doc(hash(a.uid+':'+x.key))),existing=await Promise.all(refs.map(x=>tx.get(x))),count=c.iceCount?.[a.uid]||0,n=existing.filter(x=>!x.exists).length;if(count+n>120)fail('Лимит ICE');
   list.forEach((x,i)=>{if(!existing[i].exists)tx.set(refs[i],{...x.value,from:a.uid})});if(n)tx.update(r,{iceCount:{...(c.iceCount||{}),[a.uid]:count+n}});return {ok:true}
  })
 }
 async function finishCall(r,requested,a=null){
  return db.runTransaction(async tx=>{
   const c=data(await tx.get(r));if(a)callMember(c,a);if(!c||!['ringing','accepted'].includes(c.status))return {ok:true};
   const now=Date.now();if(requested==='expire'&&c.expiresAt>now)return {ok:true};
   if(requested==='declined'&&(!a||c.callee!==a.uid||c.status!=='ringing'))fail('Звонок уже принят','failed-precondition');
   const ss=await Promise.all(c.members.map(u=>tx.get(slot(u))));
   const status=c.status==='ringing'?(requested==='declined'?'declined':requested==='expire'?'missed':a?.uid===c.caller?'cancelled':'declined'):'ended';
   const duration=c.connectedAt?Math.max(0,Math.round((now-c.connectedAt)/1000)):0;
   tx.update(r,{status,offer:null,answer:null,endedAt:now,endedBy:a?.uid||'',duration,expiresAt:now+300000,updatedAt:now});
   for(let i=0;i<c.members.length;i++){const u=c.members[i],s=data(ss[i]);if(s?.callId===r.id)tx.set(slot(u),{callId:'',expiresAt:0,startedAt:c.createdAt});tx.set(slot(u).collection('history').doc(r.id),{members:c.members,caller:c.caller,callee:c.callee,callerName:c.callerName,calleeName:c.calleeName,mode:c.mode,status,chatId:c.chatId,source:c.source,createdAt:c.createdAt,endedAt:now,duration})}
   return {ok:true}
  })
 }
 // Secure read fallback for call signaling when realtime Firestore access fails.
 // The authenticated actor is derived server-side; never read another user's inbox.
 async function callInboxRead(a){
  const v=data(await slot(a.uid).get());
  return {inbox:v&&v.kind!=='conference'&&v.callId&&v.expiresAt>Date.now()?{callId:v.callId,expiresAt:v.expiresAt}:null};
 }
 async function callStateRead(a,d){
  const r=callRef(d.callId),c=callMember(data(await r.get()),a);
  if(!callLive(c))return {call:c,ice:[]};
  const peer=c.members.find(u=>u!==a.uid);
  callConversation(await conversationRef(c.source,c.chatId).get(),a,peer,c.source);
  const q=await r.collection('ice').where('from','==',peer).limit(120).get();
  return {call:c,ice:rows(q)};
 }
 async function callTouch(a,d){
  const r=callRef(d.callId),now=Date.now();
  return db.runTransaction(async tx=>{
   const c=callMember(data(await tx.get(r)),a);if(c.status!=='accepted'||!callLive(c))fail('Звонок завершён','failed-precondition');
   const peer=c.members.find(u=>u!==a.uid);callConversation(await tx.get(conversationRef(c.source,c.chatId)),a,peer,c.source);if(now-(c.seen?.[peer]||0)>150000)fail('Соединение потеряно','failed-precondition');
   const ss=await Promise.all(c.members.map(u=>tx.get(slot(u))));if(ss.some(s=>data(s)?.callId!==r.id))fail('Звонок завершён','failed-precondition');
   const seen={...c.seen,[a.uid]:now},connected={...(c.connected||{})};if(d.connected===true)connected[a.uid]=true;const connectedAt=c.connectedAt||(c.members.every(u=>connected[u])?now:0),expiresAt=Math.min(...c.members.map(u=>seen[u]+150000),c.createdAt+14400000);
   tx.update(r,{seen,connected,connectedAt,expiresAt});for(const u of c.members)tx.set(slot(u),{callId:r.id,startedAt:c.createdAt,expiresAt});return {ok:true}
  })
 }
 async function cleanCalls(now){
  const q=await col('hub_calls').where('expiresAt','<=',now).limit(40).get();
  for(const s of q.docs){const c=s.data();if(['ringing','accepted'].includes(c.status))await finishCall(s.ref,'expire');else{await db.recursiveDelete(s.ref)}}
 }
 const hubAction=onCall({region:REGION,secrets:[VAPID],timeoutSeconds:120,maxInstances:10,enforceAppCheck:false},async req=>{
  const a=await actor(req),d=req.data||{};
  if(typeof d.action==='string'&&d.action.startsWith('conference'))return conferences.dispatch(a,d);
  switch(d.action){
   case 'bootstrap':case 'beat':return heartbeat(a);
   case 'callInboxRead':return callInboxRead(a);case 'callStateRead':return callStateRead(a,d);case 'callConfig':return iceConfig(a);case 'callCreate':return callCreate(a,d);case 'callAccept':return callAccept(a,d);case 'callIce':return callIce(a,d);case 'callTouch':return callTouch(a,d);case 'callEnd':return finishCall(callRef(d.callId),d.reason==='declined'?'declined':d.reason==='timeout'?'expire':'end',a);
   case 'directory':return directory(a);
   case 'prefs':return savePrefs(a,d);case 'chatSettings':return chatSettings(a,d);case 'clearChat':return clearChat(a,d);case 'adminProfile':return adminProfile(a,d);case 'adminAudit':return adminAudit(a);
   case 'savedChat':return savedChat(a);case 'direct':return direct(a,d);case 'requests':return requests(a);case 'respond':return respond(a,d);
   case 'group':return group(a,d);case 'manage':return manage(a,d);
   case 'prepareUpload':return prepareUpload(a,d);case 'send':return send(a,d);
   case 'read':return readMessages(a,d);case 'react':return reactMessage(a,d);case 'editMessage':return editMessage(a,d);case 'deleteMessages':return deleteMessages(a,d);case 'forward':return forward(a,d);
   case 'storyComments':return storyComments(a,d);case 'storyComment':return storyComment(a,d);case 'deleteStoryComment':return deleteStoryComment(a,d);case 'storyReply':return storyReply(a,d);
   case 'storyLikeState':return storyLikeState(a,d);case 'storyLike':return storyLike(a,d);case 'stories':return storyList(a);case 'publishStory':return publishStory(a,d);case 'seen':return seen(a,d);case 'storyViews':return storyViews(a,d);case 'storyDownload':return storyDownload(a,d);case 'updateStory':return updateStory(a,d);case 'deleteStory':return deleteStory(a,d);
   case 'claims':return claims(a,d);case 'claimInfo':return claimInfo(a,d);case 'saveClaim':return saveClaim(a,d);case 'appendClaimEvidence':return appendClaimEvidence(a,d);
   case 'calendar':return calendar(a,d);case 'saveEvent':return saveEvent(a,d);case 'deleteEvent':return deleteEvent(a,d);
   case 'registerOfficePush':return registerOfficePush(a.uid,d);case 'testPush':return testPush(a.uid,{...d,team:true});
   default:fail('Неизвестное действие');
  }
 });
 async function removeUpload(s){
  const r=s.ref;const v=await db.runTransaction(async tx=>{const x=data(await tx.get(r));if(!x||x.expiresAt>Date.now())return null;tx.update(r,{status:'deleting'});return x});
  if(!v)return;await bucket().file(v.path).delete({ignoreNotFound:true});await r.delete()
 }
 async function notifyBirthdays(now=Date.now()){
  const {date,hour,monthDay}=tashkentDate(now);if(hour!==9)return {sent:0};
  const marker=ref('hub_birthday_daily',date);
  if((await marker.get()).exists)return {sent:0};
  const people=rows(await col('hub_people').get()),today=people.filter(x=>x.prefs?.birthday===monthDay&&x.prefs?.birthdayVisibility!=='none');
  if(!today.length){await marker.set({at:now,count:0});return {sent:0}}
  const actors=(await Promise.all(people.map(x=>identity(x.id)))).filter(Boolean);
  const birthdayPeople=actors.filter(a=>a.prefs.birthday===monthDay&&a.prefs.birthdayVisibility==='all');
  const recipients=actors.filter(a=>a.prefs.birthdayPush!==false&&a.prefs.chatPush!==false&&birthdayPeople.some(b=>b.uid!==a.uid));
  if(recipients.length)setupPush();
  const locked=await db.runTransaction(async tx=>{if((await tx.get(marker)).exists)return false;tx.set(marker,{at:now,count:recipients.length});return true});if(!locked)return {sent:0};
  await Promise.allSettled(recipients.map(a=>{
   const names=birthdayPeople.filter(b=>b.uid!==a.uid).map(b=>b.name).join(', ').slice(0,150);
   return sendPush(a.uid,{kind:'office-chat',eventId:'birthday:'+date,tag:'lt-birthday-'+date,title:'Дни рождения сегодня',body:names,url:'team.html?tab=contacts'});
  }));return {sent:recipients.length};
 }
 const hubCleanup=onSchedule({region:REGION,schedule:'* * * * *',timeZone:'Asia/Tashkent',secrets:[VAPID],timeoutSeconds:120,maxInstances:1},async()=>{
  const now=Date.now();
  const [stories,ups,garbage,purges]=await Promise.all([col('hub_stories').where('expiresAt','<=',now).limit(60).get(),col('hub_uploads').where('expiresAt','<=',now).limit(80).get(),col('hub_garbage').limit(80).get(),col('hub_chats').where('purging','==',true).limit(10).get()]);
  const settled=await Promise.allSettled([cleanCalls(now),conferences.clean(now),notifyBirthdays(now),...purges.docs.map(s=>purgeChat(s.ref)),...stories.docs.map(s=>removeStory(s.ref)),...ups.docs.map(removeUpload),...garbage.docs.map(async s=>{const path=s.data().path;if(typeof path!=='string'||!path.startsWith('hub_chat_media/'))return;await bucket().file(path).delete({ignoreNotFound:true});await s.ref.delete()})]);
  for(const r of settled)if(r.status==='rejected')console.error('LT Team cleanup retry:',r.reason?.code||r.reason?.message||'error');
 });
 const hubNotify=onDocumentCreated({region:REGION,document:'hub_chats/{chatId}/messages/{messageId}',secrets:[VAPID],timeoutSeconds:120,maxInstances:5},async e=>{
  const m=e.data?.data();if(!m)return;const c=data(await chatRef(e.params.chatId).get());if(!c||c.purging||m.createdAt<=(c.purgeBefore||0))return;
  setupPush();await Promise.allSettled(c.members.filter(x=>x!==m.senderUid).map(async uid=>{const a=await identity(uid);if(!a||a.prefs.chatPush===false||a.prefs.chatOptions?.[e.params.chatId]?.muted===true)return;await sendPush(uid,{kind:'office-chat',eventId:'chat:'+e.params.chatId+':'+e.params.messageId,tag:'office-chat-'+e.params.chatId+'-'+e.params.messageId,title:(c.kind==='group'?c.title+' · ':'')+m.senderName,body:a.prefs.chatPreview===false?'Новое сообщение':preview(m).slice(0,150),url:'team.html?chat='+encodeURIComponent(e.params.chatId)})}))
 });
 return {hubAction,hubCleanup,hubNotify,storyVisible,notifyBirthdays};
};
module.exports.storyVisible=storyVisible;
