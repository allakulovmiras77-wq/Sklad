import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getFirestore,collection,doc,onSnapshot,query,where,orderBy,limit,setDoc,writeBatch,serverTimestamp,deleteDoc,getDoc,getDocs,startAfter} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js';
import {getStorage,ref,uploadBytesResumable,uploadBytes,getBlob} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js';
import {startOfficePresence} from './office-presence.js?v=7';
import {observeIncomingMessage,enableOfficePush,pushStatus,soundState,setSoundState,testSound,registeredDevice,audioStatus,waitForPushReceipt} from './office-alerts.js?v=7';
import {wallpaperMarkup,wallpaperEditor,validWallpaper} from './office-wallpaper.js?v=3';
const config={apiKey:"AIzaSyCf8-kD-Grk20GnJKIINPyAKSpnoJ6H3pI",authDomain:"lider-tekstil.firebaseapp.com",projectId:"lider-tekstil",storageBucket:"lider-tekstil.firebasestorage.app",messagingSenderId:"44919046709",appId:"1:44919046709:web:6dd5c7d217b4bb983ce77c"};
const app=initializeApp(config),auth=getAuth(app),db=getFirestore(app),storage=getStorage(app),functions=getFunctions(app,'us-central1'),call=httpsCallable(functions,'officeAction',{timeout:120000});
import('./global-calls.js?v=15').then(m=>m.startGlobalCalls(auth,db)).catch(e=>console.warn('LT calls:',e?.message||'unavailable'));
const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rights=['invite','remove','edit','appoint','pin'],rightNames={invite:'Приглашать участников',remove:'Удалять участников',edit:'Изменять имя, фото и описание',appoint:'Назначать администраторов',pin:'Закреплять сообщения'};
const bgList={ocean:'Океан',slate:'Графит',forest:'Лес',sand:'Песок',violet:'Сумерки',plain:'Спокойный'};
const icons={
 'check-square':'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="m7 12 3 3 7-7"/>', 'message':'<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H8l-5 2 1.4-5.3A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8 10h8M8 14h5"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="m9.3 3-.7 2.2-2 .9-2.1-.8-2 3.5 1.7 1.5v2.3l-1.7 1.5 2 3.5 2.1-.8 2 .9.7 2.3h4l.7-2.3 2-.9 2.1.8 2-3.5-1.7-1.5v-2.3l1.7-1.5-2-3.5-2.1.8-2-.9-.7-2.2z"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',check:'<path d="m5 12 4 4L19 6"/>',alert:'<path d="m12 3 10 17H2L12 3Z"/><path d="M12 9v4m0 3h.01"/>',users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 0 1 0 6m1 3c3 0 4 3 4 5"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',clip:'<path d="m9 16 8-8a2 2 0 1 0-3-3L5 14a4 4 0 0 0 6 6L21 10"/>',send:'<path d="m3 3 18 9-18 9 4-9-4-9Zm4 9h14"/>',smile:'<circle cx="12" cy="12" r="9"/><path d="M8 14c2 3 6 3 8 0M8 9h.01M16 9h.01"/>',mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-4 0h8"/>',file:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6M8 13h8M8 17h6"/>',image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="2"/><path d="m3 17 5-5 4 4 4-5 5 5"/>',video:'<rect x="3" y="5" width="14" height="14" rx="3"/><path d="m17 9 4-2v10l-4-2"/>',pin:'<path d="m9 4 11 11-5 1-2 5-10-10 5-2 1-5Zm-2 13-4 4"/>',x:'<path d="m6 6 12 12M18 6 6 18"/>',repeat:'<path d="M4 9V6a2 2 0 0 1 2-2h13l-3-3m3 3-3 3M20 15v3a2 2 0 0 1-2 2H5l3 3m-3-3 3-3"/>',bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8m-9 11a3 3 0 0 0 6 0"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',arrow:'<path d="m15 5-7 7 7 7"/>',dots:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'};
Object.assign(icons,{reply:'<path d="M10 7 4 12l6 5v-3c6 0 8 1 10 4 0-6-3-9-10-9z"/>',copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 5V4H4v12h1"/>',forward:'<path d="m14 4 7 7-7 7v-5c-5 0-8 1-11 6 0-7 3-11 11-11z"/>',edit:'<path d="m4 16-1 5 5-1L20 8l-4-4ZM13 7l4 4"/>',trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>'});
function icon(n){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[n]||icons.file)+'</svg>'}
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
const qp=new URLSearchParams(location.search),state={uid:'',people:new Map(),prefs:{hidePresence:false,background:'ocean',chatPush:true,anonymousGroupRead:false},presence:new Map(),tab:qp.get('tab')==='chat'?'chat':'tasks',taskFilter:'mine',taskMine:[],taskCreated:[],taskCount:100,taskReady:false,chats:[],chatReady:false,chatId:'',messages:[],msgLimit:50,msgReady:false,attachments:[],pending:null,sending:false,offs:[],tasksOff:[],chatOff:null,msgOff:null,search:'',record:null,epoch:0,error:'',moreMessages:false,loadingOlder:false,ready:false,groupUrls:new Map(),groupLoading:new Set(),groupFailures:new Map()};
const tt=new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Tashkent',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const hm=new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Tashkent',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const dayFmt=new Intl.DateTimeFormat('ru-RU',{timeZone:'Asia/Tashkent',year:'numeric',month:'long',day:'numeric'});
const dateKeyFmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'});
const dateKey=t=>dateKeyFmt.format(new Date(t));
const fmt=t=>Number.isFinite(t)&&t>0?tt.format(new Date(t)):'—';
const getPerson=uid=>state.people.get(uid)||{uid,name:'Сотрудник',photo:'',emoji:''};
const name=uid=>getPerson(uid).name;
const validPhoto=p=>typeof p==='string'&&p.length<100001&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p);
function initials(n){return String(n||'?').trim().split(/\s+/).slice(0,2).map(x=>Array.from(x)[0]||'').join('').toUpperCase()||'?'}
function avatar(uid,cls='avatar'){const p=getPerson(uid);return '<span class="'+cls+'" aria-hidden="true">'+(validPhoto(p.photo)?'<img alt="" src="'+esc(p.photo)+'">':esc(p.emoji||initials(p.name)))+'</span>'}
function groupAvatar(c,cls='avatar'){const u=c.avatar&&state.groupUrls.get(c.avatar);if(c.avatar&&!u)loadGroupAvatar(c.avatar);return '<span class="'+cls+'" aria-hidden="true">'+(u?'<img alt="" src="'+esc(u)+'">':icon('users'))+'</span>'}
async function loadGroupAvatar(path){if(state.groupLoading.has(path)||!state.uid||Date.now()-(state.groupFailures.get(path)||0)<120000)return;state.groupLoading.add(path);const epoch=state.epoch;try{const b=await getBlob(ref(storage,path),2*1024*1024);if(state.epoch!==epoch)return;state.groupUrls.set(path,URL.createObjectURL(b));if(state.tab==='chat'){renderChats();renderChatHead()}}catch{state.groupFailures.set(path,Date.now())}finally{state.groupLoading.delete(path)}}
const other=c=>c.members.find(x=>x!==state.uid)||state.uid,chatName=c=>c.kind==='group'?c.title:name(other(c)),chatAvatar=c=>c.kind==='group'?groupAvatar(c):avatar(other(c));
const selectedChat=()=>state.chats.find(x=>x.id===state.chatId);
const permitted=(c,r)=>c?.kind==='group'&&(c.ownerUid===state.uid||(c.admins?.[state.uid]||[]).includes(r));
function online(uid){const t=state.presence.get(uid);if(!t)return '';const m=Math.max(0,Math.floor((Date.now()-t)/60000));return m<3?'В сети':m<60?'Был(а) '+m+' мин назад':m<1440?'Был(а) '+Math.floor(m/60)+' ч назад':'Был(а) '+fmt(t)}
let toastTimer,recordStarting=false;function toast(t){const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.hidden=true,4300)}
function errorText(e){const s=String(e?.message||'Не удалось выполнить действие');return /permission-denied|unauthenticated/i.test(String(e?.code))?'Нет доступа. Проверьте авторизацию и новые правила Firebase.':/unavailable|network|internal|not-found/i.test(String(e?.code))?'Нет связи с сервером или серверные функции ещё не опубликованы. '+s:s}
async function action(action,data={}){return (await call({action,...data})).data}
const empty=(title,sub,ico='message',button='')=>'<div class="empty"><span class="symbol">'+icon(ico)+'</span><strong>'+esc(title)+'</strong><small>'+esc(sub)+'</small>'+button+'</div>';
const rowDocs=s=>s.docs.map(d=>({id:d.id,...d.data()}));
function dialog(title,html){const d=$('#modal');if(d.open)d.close();$('#modalContent').innerHTML='<div class="modal-body"><div class="modal-title"><h2>'+esc(title)+'</h2><button type="button" class="icon-btn" data-act="close-modal" aria-label="Закрыть">'+icon('x')+'</button></div>'+html+'</div>';d.showModal();return d}
function closeModal(){if($('#modal').open)$('#modal').close()}
function modalForm(title,body,submit,handler){dialog(title,'<form id="modalForm" class="column">'+body+'<div id="modalError" class="error" role="alert"></div><div class="modal-actions"><button type="button" class="secondary" data-act="close-modal">Отмена</button><button class="primary" type="submit">'+esc(submit)+'</button></div></form>');const form=$('#modalForm');form.addEventListener('submit',async e=>{e.preventDefault();const b=form.querySelector('[type="submit"]'),err=$('#modalError');b.disabled=true;err.textContent='';try{await handler(form);if(form.isConnected)closeModal()}catch(ex){if(form.isConnected)err.textContent=errorText(ex)}finally{if(b.isConnected)b.disabled=false}})}
function confirmAction(title,info,fn){modalForm(title,'<p class="muted">'+esc(info)+'</p>','Подтвердить',fn)}
function personChoices({exclude=[],selected=[],single=false}={}){return [...state.people.values()].filter(p=>!exclude.includes(p.uid)).map(p=>'<label class="person-choice">'+avatar(p.uid)+'<span class="name">'+esc(p.name)+(p.uid===state.uid?' · Вы':'')+'</span><input type="'+(single?'radio':'checkbox')+'" name="people" value="'+esc(p.uid)+'" '+(selected.includes(p.uid)?'checked':'')+'></label>').join('')||'<p class="muted">Нет доступных сотрудников</p>'}
const chosen=f=>[...f.querySelectorAll('input[name=people]:checked')].map(x=>x.value);
function refreshMe(){const a=$('#myAvatar');if(a)a.outerHTML=avatar(state.uid,'me-avatar').replace('class="me-avatar"','id="myAvatar" class="me-avatar"')}
function unsubscribe(list){for(const f of list.splice(0)){try{f()}catch{}}}
function clearSession(){state.epoch++;resetChatTools(true);unsubscribe(state.offs);unsubscribe(state.tasksOff);state.chatOff?.();state.msgOff?.();state.chatOff=state.msgOff=null;state.ready=false;state.sending=false;state.error='';state.taskError='';state.people.clear();state.presence.clear();state.chats=[];state.taskMine=[];state.taskCreated=[];state.chatId='';state.messages=[];state.taskReady=false;state.chatReady=false;state.msgReady=false;state.prefs={hidePresence:false,background:'ocean',chatPush:true,anonymousGroupRead:false};for(const u of state.groupUrls.values())URL.revokeObjectURL(u);state.groupUrls.clear();state.groupLoading.clear();state.groupFailures.clear();clearAttachments();stopRecording(true);closeModal()}
// Chat controls, read receipts, personal backgrounds, search and multi-selection.
const chatTools={selected:new Set(),selecting:false,backgrounds:new Map(),menu:null,hold:null,suppressUntil:0,suppressMid:'',longPressed:false,reader:null,readTimer:null,reading:new Set(),prefsReady:false,search:null,jump:'',busy:false};
function canPin(c){return c?.kind==='direct'||permitted(c,'pin')}
const ownMessage=m=>m?.senderUid===state.uid;
function findMessage(mid){return state.messages.find(m=>m.id===mid)}
// A reply stores only a same-chat message ID, not duplicated private attachment data.
let replyDraftId='',replySources=new Map(),replyWatches=new Map();
const validReplyId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);
function replySource(id){const m=findMessage(id);return m?{status:'ready',message:m}:replySources.get(id)||{status:'loading'}}
function replyPreview(m){
 const files=Array.isArray(m.attachments)?m.attachments:[],f=files[0],text=String(m.text||'').replace(/\s+/g,' ').trim().slice(0,160);
 const label=files.length>1?'Вложения · '+files.length:f?.kind==='image'?'Фото':f?.kind==='video'?'Видео':f?.kind==='audio'?'Голосовое сообщение':f?'Файл: '+String(f.name||'Вложение').slice(0,100):'';
 return {author:name(m.senderUid)==='Сотрудник'?(m.senderName||'Сотрудник'):name(m.senderUid),snippet:label&&text?label+' · '+text:text||label||'Сообщение',kind:f?.kind==='audio'?'mic':f?.kind||'message'}
}
function quoteData(id){
 const source=replySource(id);
 if(source.status==='ready')return replyPreview(source.message);
 return {author:'Ответ на сообщение',snippet:source.status==='missing'?'Сообщение удалено':source.status==='error'?'Сообщение недоступно':'Загрузка сообщения…',kind:'message'}
}
function quoteMarkup(id){
 if(!validReplyId(id))return '';
 const q=quoteData(id);
 return '<button type="button" class="reply-quote" data-act="jump-reply" data-id="'+esc(id)+'" aria-label="Открыть исходное сообщение"><span class="reply-kind">'+icon(q.kind)+'</span><span class="reply-detail"><b>'+esc(q.author)+'</b><small>'+esc(q.snippet)+'</small></span></button>'
}
function resetReplies(){for(const stop of replyWatches.values())stop();replyWatches.clear();replySources.clear();replyDraftId=''}
function syncReplySources(){
 const c=selectedChat();if(!c)return;
 const loaded=new Set(state.messages.map(m=>m.id));
 const wanted=new Set([...state.messages.map(m=>m.replyToId),replyDraftId].filter(id=>validReplyId(id)&&!loaded.has(id)));
 for(const [id,stop] of replyWatches){if(!wanted.has(id)){stop();replyWatches.delete(id);replySources.delete(id)}}
 const epoch=state.epoch,chatId=c.id;
 for(const id of wanted){
  if(replyWatches.has(id))continue;
  const token={};replySources.set(id,{status:'loading',token});
  const done=value=>{if(epoch!==state.epoch||state.chatId!==chatId||replySources.get(id)?.token!==token)return;replySources.set(id,{...value,token});renderMessages();renderReplyDraft()};
  const stop=onSnapshot(doc(db,'office_chats',chatId,'messages',id),s=>done(s.exists()?{status:'ready',message:{...s.data(),id:s.id}}:{status:'missing'}),()=>done({status:'error'}));
  replyWatches.set(id,stop)
 }
}
function renderReplyDraft(){
 const el=$('#replyDraft');if(!el)return;el.hidden=!replyDraftId;
 const html=replyDraftId?'<div class="reply-draft-inner"><span class="reply-draft-icon">'+icon('reply')+'</span>'+quoteMarkup(replyDraftId)+'<button type="button" class="cancel-reply" data-act="cancel-reply" aria-label="Отменить ответ" '+(state.sending?'disabled':'')+'>'+icon('x')+'</button></div>':'';
 if(el._content!==html){el.innerHTML=html;el._content=html}
}
function chooseReply(id){if(state.sending||!findMessage(id)||!selectedChat())return;replyDraftId=id;syncReplySources();renderReplyDraft();$('#messageInput')?.focus({preventScroll:true})}
function cancelReply(force=false){if(state.sending&&!force)return;replyDraftId='';syncReplySources();renderReplyDraft()}
async function jumpReply(id){
 if(!validReplyId(id)||!selectedChat())return;
 if(highlightMessage(id))return;
 const c=selectedChat(),epoch=state.epoch;
 let source=replySource(id);
 if(source.status==='loading'||source.status==='error'){try{const snap=await getDoc(doc(db,'office_chats',c.id,'messages',id));source=snap.exists()?{status:'ready',message:{...snap.data(),id:snap.id}}:{status:'missing'}}catch{source={status:'error'}}}
 if(epoch!==state.epoch||state.chatId!==c.id)return;
 if(source.status!=='ready'){toast(source.status==='missing'?'Исходное сообщение удалено':'Исходное сообщение недоступно');return}
 if(highlightMessage(id))return;
 const m=source.message;
 // Do not expose originals outside the active chat; media still uses authenticated Storage.
 const files=(m.attachments||[]).map((f,i)=>'<button class="file-tile" type="button" data-act="media" data-id="'+esc(id)+'" data-i="'+i+'">'+icon(f.kind==='image'?'image':f.kind==='video'?'video':f.kind==='audio'?'mic':'file')+'<span class="grow"><b>'+esc(f.name)+'</b><small>'+esc(bytes(f.size))+'</small></span>'+icon('download')+'</button>').join('');
 if(replyWatches.has(id))replySources.set(id,{...source,token:replySources.get(id)?.token});
 dialog('Исходное сообщение','<div class="column"><div class="row">'+avatar(m.senderUid)+'<div class="grow"><b>'+esc(replyPreview(m).author)+'</b><small>'+esc(fmt(m.createdAt))+'</small></div></div>'+(m.text?'<div class="original-reply-text">'+esc(m.text)+'</div>':'')+files+'</div>')
}
const receiptCount=m=>Object.keys(m.readBy||{}).filter(u=>u!==m.senderUid).length;
function readStatus(m){
 const count=receiptCount(m);
 return '<button class="receipt '+(count?'read':'sent')+'" data-act="read-details" data-id="'+esc(m.id)+'" title="'+(count?'Прочитано · '+count:'Отправлено')+'" aria-label="'+(count?'Прочитано '+count:'Отправлено')+'"><svg viewBox="0 0 26 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+(count?'<path d="m2 8 4 4 9-9M12 12l10-10"/>':'<path d="m5 8 4 4 9-9"/>')+'</svg></button>'
}
let backgroundGeneration=0,backgroundRevision=0,backgroundOff=null,backgroundValue=null,typingOff=null,typingRows=[],typingTimer=null,typingIdle=null,typingSentAt=0,typingActive=false,typingWrite=Promise.resolve();
function applyBackground(){
 const pane=$('#chatPane');if(!pane)return;
 const bg=backgroundValue?.background||state.prefs.background||'ocean',photo=backgroundValue?.photo;
 pane.dataset.bg=bg==='custom'&&validWallpaper(photo)?'custom':bgList[bg]?bg:'ocean';
 const value=pane.dataset.bg==='custom'?'url("'+photo+'")':'';
 if(pane._wallpaper!==value){pane._wallpaper=value;pane.style.setProperty('--personal-wallpaper',value||'none')}
}
function stopBackground(){++backgroundGeneration;backgroundOff?.();backgroundOff=null;backgroundValue=null}
function watchChatBackground(){stopBackground();const c=selectedChat();if(!c)return;const epoch=state.epoch,id=c.id,generation=backgroundGeneration,revision=backgroundRevision;
 const stillHere=()=>epoch===state.epoch&&id===state.chatId&&generation===backgroundGeneration;
 backgroundOff=onSnapshot(doc(db,'office_chat_prefs',state.uid,'chats',id),snap=>{if(!stillHere())return;backgroundValue=snap.exists()?snap.data():null;applyBackground()},async err=>{
  if(!stillHere())return;
  // A stale or restrictive rules deployment must not prevent an authorized
  // member from retrieving their own private background. Never read others'.
  try{const result=await action('getChatBackground',{chatId:id});if(stillHere()&&revision===backgroundRevision){backgroundValue=result.background||null;applyBackground()}}
  catch(ex){console.warn('Office background read:',ex?.code||err?.code||'unavailable')}
 })
}
function typingStatus(){const now=Date.now(),names=typingRows.filter(x=>x.id!==state.uid&&x.active===true&&now-(x.updatedAt?.toMillis?.()||0)<11000&&now-(x.updatedAt?.toMillis?.()||0)>-5000).map(x=>name(x.id));return names.length?names.length===1?names[0]+' печатает…':names.slice(0,2).join(', ')+(names.length>2?' и ещё '+(names.length-2):'')+' печатают…':''}
function writeTyping(active){
 const id=state.chatId,uid=state.uid;if(!id||!uid)return;
 const target=doc(db,'office_chats',id,'typing',uid);
 // Sequence writes so an older active update cannot overtake the stop update.
 typingWrite=typingWrite.catch(()=>{}).then(()=>setDoc(target,{active,updatedAt:serverTimestamp()})).catch(()=>{});
}
function stopTyping(){clearTimeout(typingIdle);typingIdle=null;if(typingActive){typingActive=false;typingSentAt=0;writeTyping(false)}}
function inputTyping(value){
 if(!value.trim()){stopTyping();return}const now=Date.now();
 if(!typingActive||now-typingSentAt>=5000){typingActive=true;typingSentAt=now;writeTyping(true)}
 clearTimeout(typingIdle);typingIdle=setTimeout(stopTyping,3500)
}
function stopTypingWatch(){stopTyping();typingOff?.();typingOff=null;typingRows=[];clearInterval(typingTimer);typingTimer=null}
function watchTyping(){stopTypingWatch();const c=selectedChat();if(!c)return;const e=state.epoch,id=c.id;typingOff=onSnapshot(collection(db,'office_chats',id,'typing'),snap=>{if(e!==state.epoch||id!==state.chatId)return;typingRows=rowDocs(snap);renderChatHead()},()=>{});typingTimer=setInterval(()=>{if(typingRows.length)renderChatHead()},1500)}
function resetChatTools(full=false){resetReplies();stopTypingWatch();stopBackground();closeContext();clearHold();chatTools.selecting=false;chatTools.selected.clear();chatTools.suppressUntil=0;chatTools.suppressMid='';chatTools.longPressed=false;chatTools.search=null;chatTools.jump='';chatTools.busy=false;stopReadObserver();chatTools.reading.clear();if(full){chatTools.prefsReady=false;chatTools.backgrounds.clear()}$('#office')?.classList.remove('chat-focused')}
function closeContext(){chatTools.menu?.remove();chatTools.menu=null}
function ctxItem(act,label,ico,mid='',danger=false){return '<button type="button" role="menuitem" class="'+(danger?'context-danger':'')+'" data-act="'+act+'" '+(mid?'data-id="'+esc(mid)+'"':'')+'>'+icon(ico)+'<span>'+esc(label)+'</span></button>'}
function contextMenu(items,x,y,anchor){
 closeContext();const menu=document.createElement('div');menu.className='chat-context';menu.setAttribute('role','menu');menu.innerHTML=items;document.body.append(menu);chatTools.menu=menu;
 const rect=anchor?.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight,vh=window.visualViewport?.height||window.innerHeight,vw=window.visualViewport?.width||window.innerWidth;
 let left=x??(rect?.right??vw/2)-w,top=y??(rect?.bottom??64)+5;
 if(top+h>vh-8&&rect)top=rect.top-h-5;
 menu.style.left=Math.max(8,Math.min(left,vw-w-8))+'px';menu.style.top=Math.max(8,Math.min(top,vh-h-8))+'px';
}
function messageContext(mid,x,y,anchor){
 const c=selectedChat(),m=findMessage(mid);if(!m||!c)return;
 let h='<div class="context-heading">'+esc(ownMessage(m)?'Ваше сообщение':name(m.senderUid))+'</div>';
 h+=ctxItem('reply-message','Ответить','reply',mid);
 if(m.text)h+=ctxItem('copy-message','Копировать текст','copy',mid);
 h+=ctxItem('forward-message','Переслать','forward',mid);
 if(ownMessage(m))h+=ctxItem('edit-message','Редактировать','edit',mid)+ctxItem('read-details','Кто прочитал','eye',mid);
 if(canPin(c))h+=ctxItem(c.pinnedId===mid?'unpin':'pin',c.pinnedId===mid?'Открепить':'Закрепить','pin',mid);
 if(ownMessage(m))h+=ctxItem('select-message','Выбрать сообщения','check-square',mid)+ctxItem('delete-message','Удалить','trash',mid,true);
 contextMenu(h,x,y,anchor)
}
function chatContext(anchor){
 const c=selectedChat();if(!c)return;
 contextMenu(ctxItem('chat-info',c.kind==='group'?'О группе':'О сотруднике','users')+ctxItem('search-messages','Найти сообщение','search')+ctxItem('chat-background','Фон этого чата','image')+(c.kind==='group'?ctxItem('anonymous-read','Анонимное чтение','eye'):'' )+ctxItem('select-mode','Выбрать сообщения','check-square')+ctxItem('delete-own','Удалить все мои сообщения','trash','',true),null,null,anchor);
}
function clearHold(){if(chatTools.hold)clearTimeout(chatTools.hold.timer);chatTools.hold=null}
function rowMessage(target){const row=target?.closest?.('.msg-row[data-mid]');return row?findMessage(row.dataset.mid):null}
function setSelection(on){
 chatTools.selecting=on;if(!on)chatTools.selected.clear();
 refreshSelection();closeContext()
}
function toggleSelection(mid){
 if(!ownMessage(findMessage(mid)))return toast('Можно выбирать для удаления только свои сообщения');
 if(chatTools.selected.has(mid))chatTools.selected.delete(mid);else{if(chatTools.selected.size>=20)return toast('За один раз можно удалить до 20 сообщений');chatTools.selected.add(mid)}
 refreshSelection()
}
function startSelection(mid){setSelection(true);if(mid&&ownMessage(findMessage(mid))&&!chatTools.selected.has(mid))toggleSelection(mid)}
function refreshSelection(){
 const pane=$('#chatPane'),bar=$('#selectionBar');if(!pane||!bar)return;
 for(const mid of [...chatTools.selected])if(!findMessage(mid))chatTools.selected.delete(mid);
 pane.classList.toggle('selecting',chatTools.selecting);
 bar.hidden=!chatTools.selecting;
 if(chatTools.selecting)bar.innerHTML='<button class="icon-btn" data-act="cancel-selection" aria-label="Отменить выбор">'+icon('x')+'</button><b class="grow">Выбрано: '+chatTools.selected.size+'</b><button class="small danger" data-act="delete-selected" '+(!chatTools.selected.size||chatTools.busy?'disabled':'')+'>'+icon('trash')+' Удалить</button>';
 document.querySelectorAll('.msg-row[data-mid]').forEach(row=>{const checked=chatTools.selected.has(row.dataset.mid);row.classList.toggle('chosen',checked);const b=row.querySelector('.select-dot');if(b){b.setAttribute('aria-checked',String(checked));b.innerHTML=checked?icon('check'):''}})
}
function showReadDetails(mid){
 const m=findMessage(mid),c=selectedChat();if(!m||!ownMessage(m)||!c)return;
 const readers=Object.entries(m.readBy||{}).filter(([uid,t])=>uid!==m.senderUid&&Number.isFinite(t)).sort((a,b)=>a[1]-b[1]);
 dialog('Кто прочитал','<div class="receipt-summary">'+icon('eye')+'<div><b>'+readers.length+' '+(readers.length===1?'просмотр':'просмотров')+'</b><small>Отправлено '+esc(fmt(m.createdAt))+'</small></div></div>'+(readers.length?'<div class="people-list read-list">'+readers.map(([uid,t])=>'<div class="person-choice">'+avatar(uid)+'<span class="grow">'+esc(name(uid))+'</span><time>'+esc(fmt(t))+'</time></div>').join('')+'</div>':'<p class="muted">Подтверждений прочтения пока нет.</p>')+(c.kind==='group'?'<p class="muted">Анонимные просмотры группы не отображаются.</p>':''))
}
async function copyMessage(mid){
 const m=findMessage(mid);if(!m?.text)return;
 try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(m.text);else{const el=document.createElement('textarea');el.value=m.text;el.style.position='fixed';el.style.opacity='0';document.body.append(el);el.select();const ok=document.execCommand('copy');el.remove();if(!ok)throw Error('Копирование не поддерживается')}toast('Текст скопирован')}catch(e){dialog('Копировать текст','<textarea readonly rows="5">'+esc(m.text)+'</textarea>')}
}
function editChatMessage(mid){
 const m=findMessage(mid),c=selectedChat();if(!ownMessage(m)||!c)return;
 modalForm('Редактировать сообщение','<label>Текст или подпись<textarea name="text" maxlength="4000" rows="5" '+(!(m.attachments||[]).length?'required':'')+'>'+esc(m.text||'')+'</textarea></label>','Сохранить',async f=>{await action('editMessage',{chatId:c.id,messageId:mid,text:f.elements.text.value});toast('Сообщение изменено')})
}
function forwardChatMessage(mid){
 const m=findMessage(mid),c=selectedChat();if(!m||!c)return;
 const preview=m.text||m.attachments?.map(a=>a.name).join(', ')||'Вложение';
 const destinations=state.chats.filter(x=>x.kind==='group').map(x=>'<label class="person-choice">'+chatAvatar(x)+'<span class="grow">'+esc(chatName(x))+'</span><input type="checkbox" name="groups" value="'+esc(x.id)+'"></label>').join('');
 modalForm('Переслать сообщение','<div class="forward-preview"><b>'+esc(name(m.senderUid))+'</b><p>'+esc(preview.slice(0,250))+'</p></div><label>Сотрудники</label><div class="people-list">'+personChoices({exclude:[state.uid]})+'</div>'+(destinations?'<label>Группы</label><div class="people-list">'+destinations+'</div>':''),'Переслать',async f=>{
  const people=chosen(f),groups=[...f.querySelectorAll('[name=groups]:checked')].map(x=>x.value);if(!people.length&&!groups.length)throw Error('Выберите получателя');
  const dest=new Set(groups);for(const uid of people)dest.add((await action('newChat',{kind:'direct',other:uid})).chatId);
  if(dest.size>20)throw Error('Выберите до 20 бесед');
  const results=f._forwarded||(f._forwarded=new Map());let count=0;
  for(const chatId of dest){if(results.get(chatId)?.done){count++;continue}const item=results.get(chatId)||{id:crypto.randomUUID()};results.set(chatId,item);await action('forwardMessage',{sourceChatId:c.id,sourceMessageId:mid,chatId,messageId:item.id});item.done=true;count++}
  toast('Переслано в '+count+' бесед')
 })
}
function deleteChatMessages(mids,all=false){
 const c=selectedChat();if(!c||chatTools.busy)return;
 const ids=[...new Set(mids)].filter(mid=>ownMessage(findMessage(mid)));
 if(!all&&!ids.length)return;
 confirmAction(all?'Удалить все мои сообщения?':ids.length===1?'Удалить сообщение?':'Удалить выбранные сообщения ('+ids.length+')?',all?'Все отправленные вами сообщения в этой беседе будут удалены у всех участников. Чужие сообщения останутся.':'Сообщения будут удалены у всех участников. Действие нельзя отменить.',async()=>{
  const epoch=state.epoch;chatTools.busy=true;refreshSelection();
  const rows=()=>[...document.querySelectorAll('.msg-row.own')].filter(r=>all||ids.includes(r.dataset.mid));
  rows().forEach(r=>r.classList.add('deleting'));
  let count=0,pending=0;try{
   await new Promise(r=>setTimeout(r,180));
   let more=true;while(more){if(epoch!==state.epoch)throw Error('Сессия изменилась');const result=await action('deleteMessages',{chatId:c.id,...(all?{allOwn:true}:{messageIds:ids})});count+=result.count;pending+=result.cleanupPending||0;more=all&&result.more}
   if(epoch===state.epoch&&state.chatId===c.id){setSelection(false);toast('Удалено: '+count+(pending?' · Не все файлы удалось очистить':''));
   }
  }catch(e){rows().forEach(r=>r.classList.remove('deleting'));if(count)throw Error('Удалено '+count+'. Остальные не удалены: '+errorText(e));throw e}
  finally{chatTools.busy=false;refreshSelection()}
 })
}
function chatBackground(){
 const c=selectedChat();if(!c)return;const cur=backgroundValue?.background||'',initial=backgroundValue?.photo||'';
 modalForm('Фон этого чата','<p class="muted">Ваш личный фон, сохраняется в аккаунте. Остальные участники его не увидят.</p><label class="checkbox-line"><input name="background" type="radio" value="" '+(!cur?'checked':'')+'>Использовать общий фон</label><div class="backgrounds">'+Object.entries(bgList).map(([k,v])=>'<label class="bg-choice" data-bg="'+k+'"><span></span>'+esc(v)+'<input name="background" type="radio" value="'+k+'" '+(cur===k?'checked':'')+'></label>').join('')+'</div><label class="checkbox-line"><input id="wallCustom" name="background" type="radio" value="custom" '+(cur==='custom'?'checked':'')+'>Собственное фото</label>'+wallpaperMarkup(),'Сохранить',async f=>{
  const bg=new FormData(f).get('background'),epoch=state.epoch,generation=backgroundGeneration;
  const data={chatId:c.id,background:bg};if(bg==='custom')data.photo=f._wall.exportPhoto();
  ++backgroundRevision;
  const result=await action('setChatBackground',data);
  if(state.epoch===epoch&&state.chatId===c.id&&generation===backgroundGeneration){backgroundValue=result.background||null;++backgroundRevision}
  applyBackground();toast('Фон изменён')
 });
 const f=$('#modalForm'),pane=$('#chatPane'),bounds=pane.getBoundingClientRect();f._wall=wallpaperEditor(f,initial,()=>{f.querySelector('#wallCustom').checked=true},bounds.width/Math.max(200,bounds.height))
}
function anonymousReadSettings(){
 modalForm('Анонимное чтение групп','<label class="checkbox-line"><input name="anonymousGroupRead" type="checkbox" '+(state.prefs.anonymousGroupRead?'checked':'')+'>Не отправлять отметки о прочтении в группах</label><p class="muted">Ваши новые просмотры в группах не будут отмечаться. Уже отправленные отметки останутся. В личных чатах прочтение работает как обычно.</p>','Сохранить',async f=>{const v=new FormData(f).has('anonymousGroupRead');await setDoc(doc(db,'office_prefs',state.uid),{hidePresence:!!state.prefs.hidePresence,background:state.prefs.background||'ocean',chatPush:state.prefs.chatPush!==false,anonymousGroupRead:v,updatedAt:serverTimestamp()});state.prefs.anonymousGroupRead=v;observeReads();toast(v?'Анонимное чтение включено':'Анонимное чтение выключено')})
}
function searchMessages(){
 const c=selectedChat();if(!c)return;
 dialog('Поиск сообщений','<form id="searchMsgForm" class="row"><input id="searchMsgText" maxlength="150" required placeholder="Текст или имя файла" aria-label="Поиск по сообщениям"><button class="primary" type="submit">'+icon('search')+' Найти</button></form><div id="searchMsgResults" class="search-results"><p class="muted">Поиск по тексту, подписям и названиям вложений.</p></div><button class="secondary" id="searchMsgMore" data-act="search-older" hidden>Искать в более ранних сообщениях</button>');
 $('#searchMsgForm').addEventListener('submit',e=>{e.preventDefault();const q=$('#searchMsgText').value.trim().toLocaleLowerCase('ru');if(!q)return;chatTools.search={id:c.id,q,cursor:null,scanned:0,results:[],done:false,busy:false};searchOlder()})
}
async function searchOlder(){
 const search=chatTools.search,area=$('#searchMsgResults'),button=$('#searchMsgMore');if(!search||!area||search.busy||search.done)return;
 search.busy=true;if(button)button.disabled=true;
 try{
  // Incremental bounded scan: no external search service or full history subscription.
  const qs=[orderBy('createdAt','desc'),limit(40)];if(search.cursor)qs.push(startAfter(search.cursor));
  const snap=await getDocs(query(collection(db,'office_chats',search.id,'messages'),...qs));
  if(chatTools.search!==search||search.id!==state.chatId||!area.isConnected)return;
  for(const ds of snap.docs){search.scanned++;const v=ds.data(),hay=[v.text,...(v.attachments||[]).map(a=>a.name)].join(' ').toLocaleLowerCase('ru');if(hay.includes(search.q))search.results.push({id:ds.id,...v})}
  search.cursor=snap.docs.at(-1);search.done=snap.docs.length<40;
  area.innerHTML='<small class="muted">Найдено: '+search.results.length+' · Проверено: '+search.scanned+'</small>'+search.results.map(m=>'<button class="search-result" data-act="search-jump" data-id="'+esc(m.id)+'"><span><b>'+esc(name(m.senderUid))+'</b><small>'+esc(fmt(m.createdAt))+'</small><p>'+esc((m.text||(m.attachments||[]).map(a=>a.name).join(', ')||'Вложение').slice(0,250))+'</p></span>'+icon('arrow')+'</button>').join('')+(!search.results.length?'<p class="muted">'+(search.done?'Ничего не найдено.':'Пока нет совпадений. Продолжите поиск в более ранних сообщениях.')+'</p>':'');
  if(!search.done&&button)button.hidden=false;else if(button)button.hidden=true
 }catch(e){if(area.isConnected)area.innerHTML='<p class="error">'+esc(errorText(e))+'</p>';if(button)button.hidden=false}
 finally{search.busy=false;if(button)button.disabled=false}
}
function goToSearch(mid){
 const search=chatTools.search;if(!search||!search.results.some(m=>m.id===mid))return;
 if(findMessage(mid)){closeModal();highlightMessage(mid);return}
 chatTools.jump=mid;state.msgLimit=Math.max(state.msgLimit,search.scanned+50);state.loadingOlder=true;closeModal();watchMessages()
}
function highlightMessage(mid){const row=document.getElementById('msg-'+mid);if(!row)return false;row.scrollIntoView({block:'center',behavior:'smooth'});row.classList.add('jump-highlight');setTimeout(()=>row.classList.remove('jump-highlight'),1600);return true}
function stopReadObserver(){chatTools.reader?.disconnect();chatTools.reader=null;clearTimeout(chatTools.readTimer);chatTools.readTimer=null}
function observeReads(){
 stopReadObserver();const c=selectedChat(),area=$('#messageScroll');if(!c||!area||document.hidden||!chatTools.prefsReady||$('#modal')?.open||c.kind==='group'&&state.prefs.anonymousGroupRead)return;
 // Only report a message if its visible portion was actually displayed in the active conversation.
 const id=c.id,epoch=state.epoch;chatTools.readTimer=setTimeout(async()=>{
  if(epoch!==state.epoch||state.chatId!==id||document.hidden||$('#modal')?.open||state.tab!=='chat'||(c.kind==='group'&&state.prefs.anonymousGroupRead))return;
  if(!document.hasFocus?.()&&document.hasFocus)return;
  const bounds=area.getBoundingClientRect(),visible=[];
  for(const row of area.querySelectorAll('.msg-row[data-mid]')){const m=findMessage(row.dataset.mid);if(!m||ownMessage(m)||m.readBy?.[state.uid]||chatTools.reading.has(m.id))continue;const r=row.getBoundingClientRect(),h=Math.min(r.bottom,bounds.bottom)-Math.max(r.top,bounds.top);if(h>=Math.min(r.height*.45,60)&&h>0)visible.push(m.id)}
  if(!visible.length)return;
  const ids=visible.slice(0,20);ids.forEach(mid=>chatTools.reading.add(mid));
  try{await action('markRead',{chatId:id,messageIds:ids})}catch{}finally{if(epoch===state.epoch&&state.chatId===id)ids.forEach(mid=>chatTools.reading.delete(mid))}
 },650)
}
// Short tap on the message body opens its action menu; a two-second touch
// selects an own message. Right-click invokes the same menu on desktops.
document.addEventListener('pointerdown',e=>{
 closeContextOnOutside(e);
 if(e.pointerType==='mouse'||e.button!==0||state.tab!=='chat'||chatTools.selecting)return;
 const row=e.target.closest?.('.msg-row[data-mid]'),m=rowMessage(e.target);if(!row||!m)return;
 clearHold();const x=e.clientX,y=e.clientY;
 chatTools.hold={x,y,mid:m.id,timer:setTimeout(()=>{if(!chatTools.hold||chatTools.hold.mid!==m.id)return;chatTools.suppressMid=m.id;chatTools.longPressed=true;chatTools.suppressUntil=Date.now()+900;clearHold();if(ownMessage(m))startSelection(m.id);else messageContext(m.id,x,y,row);try{navigator.vibrate?.(20)}catch{}},2000)}
},{passive:true});
function closeContextOnOutside(e){if(chatTools.menu&&!chatTools.menu.contains(e.target)&&!e.target.closest?.('[data-act=chat-menu],[data-act=message-menu]'))closeContext()}
document.addEventListener('pointermove',e=>{if(chatTools.hold&&Math.hypot(e.clientX-chatTools.hold.x,e.clientY-chatTools.hold.y)>12)clearHold()},{passive:true});
function finishHold(){clearHold();if(chatTools.longPressed){chatTools.longPressed=false;chatTools.suppressUntil=Date.now()+700}}
document.addEventListener('pointerup',finishHold,{passive:true});document.addEventListener('pointercancel',finishHold,{passive:true});
document.addEventListener('contextmenu',e=>{const m=rowMessage(e.target);if(!m)return;e.preventDefault();if(chatTools.hold||Date.now()<chatTools.suppressUntil)return;messageContext(m.id,e.clientX,e.clientY,e.target.closest('.msg-row'))});
document.addEventListener('click',e=>{
 const m=rowMessage(e.target);if(!m)return;
 if(m.id===chatTools.suppressMid&&Date.now()<chatTools.suppressUntil){chatTools.suppressUntil=0;chatTools.suppressMid='';e.preventDefault();e.stopImmediatePropagation();return}
 if(chatTools.selecting){e.preventDefault();e.stopImmediatePropagation();toggleSelection(m.id);return}
 if(!e.target.closest('[data-act],button,a')&&window.matchMedia('(pointer:coarse)').matches){e.preventDefault();e.stopImmediatePropagation();messageContext(m.id,e.clientX,e.clientY,e.target.closest('.msg-row'))}
},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(chatTools.menu)closeContext();else if(chatTools.selecting&&!$('#modal')?.open)setSelection(false)}});
document.addEventListener('scroll',e=>{if(e.target?.id==='messageScroll'){closeContext();clearHold();observeReads()}},true);
window.addEventListener('resize',()=>{closeContext();observeReads()});
window.addEventListener('focus',observeReads);

startOfficePresence(auth,db);
import("./hub-presence.js?v=7").then(m=>m.startHubPresence(auth,db)).catch(()=>{});
onAuthStateChanged(auth,async user=>{
 clearSession();state.uid=user?.uid||'';if(!user){$('#mainArea').innerHTML=empty('Войдите в LT СКЛАД','Используйте свой рабочий логин.','check-square','<a class="back" href="index.html">‹</a>');return}
 const e=state.epoch;
 try{
  const result=await action('directory');if(e!==state.epoch)return;state.people=new Map(result.people.map(p=>[p.uid,p]));if(!state.people.has(state.uid))throw Error('Рабочий профиль не найден');
  state.ready=true;refreshMe();
  state.offs.push(onSnapshot(doc(db,'office_prefs',state.uid),s=>{if(e!==state.epoch)return;state.prefs={hidePresence:false,background:'ocean',chatPush:true,anonymousGroupRead:false,...(s.exists()?s.data():{})};chatTools.prefsReady=true;applyBackground();observeReads()},err=>toast(errorText(err))));
  // Only public, opted-in presence records are subscribed to while in the office workspace.
  state.offs.push(onSnapshot(collection(db,'office_presence'),s=>{if(e!==state.epoch)return;state.presence=new Map(s.docs.filter(d=>!d.metadata.hasPendingWrites).map(d=>[d.id,d.data().lastSeen?.toMillis?.()||0]));if(state.tab==='chat')renderChatHead()},()=>{}));
  watchTasks();watchChats();switchTab(state.tab,true);
 }catch(err){if(e!==state.epoch)return;$('#mainArea').innerHTML=empty('Рабочая панель пока недоступна',errorText(err),'alert','<a href="index.html">Вернуться в LT СКЛАД</a>')}
});
setInterval(()=>{if(state.ready&&state.tab==='tasks')renderTasks();else if(state.ready&&state.tab==='chat')renderChatHead()},60000);
function watchTasks(){unsubscribe(state.tasksOff);const e=state.epoch;state.taskError='';state.taskReady=false;let loaded=new Set();for(const [field,key] of [['assigneeUid','taskMine'],['creatorUid','taskCreated']]){
 state.tasksOff.push(onSnapshot(query(collection(db,'office_tasks'),where(field,'==',state.uid),orderBy('dueAt','desc'),limit(state.taskCount)),s=>{if(e!==state.epoch)return;state[key]=rowDocs(s);loaded.add(key);state.taskReady=loaded.size>=2;if(state.tab==='tasks')renderTasks();updateTaskBadge()},err=>{if(e!==state.epoch)return;state.taskError=errorText(err);state.taskReady=true;if(state.tab==='tasks')renderTasks()}));
}}
function watchChats(){state.chatOff?.();const e=state.epoch;state.chatOff=onSnapshot(query(collection(db,'office_chats'),where('members','array-contains',state.uid)),s=>{if(e!==state.epoch)return;state.chats=rowDocs(s).sort((a,b)=>b.updatedAt-a.updatedAt);state.chatReady=true;if(state.tab==='chat'){renderChats();if(state.chatId&&!selectedChat()){openChat('');toast('Доступ к беседе закрыт')}else renderChatHead();if(qp.get('chat')&&!state.chatId&&state.chats.some(x=>x.id===qp.get('chat'))){const id=qp.get('chat');qp.delete('chat');openChat(id)}}},err=>{if(e!==state.epoch)return;state.chatReady=true;state.error=errorText(err);if(state.tab==='chat')renderChats()})}
function updateTaskBadge(){const count=state.taskMine.filter(t=>t.status==='open').length,b=$('#taskBadge');if(b){b.hidden=!count;b.textContent=count}}
function switchTab(tab,force=false){if(!state.ready)return;if(state.sending&&!force){toast('Дождитесь отправки сообщения');return}if(tab!=='chat'&&tab!=='tasks')return;if(state.tab!==tab||force){if(state.tab==='chat'){resetChatTools();stopRecording(true);state.msgOff?.();state.msgOff=null;state.chatId='';clearAttachments()}state.tab=tab;$('#mainArea')?.classList.toggle('chat-area',tab==='chat');document.querySelectorAll('[data-act=tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));if(tab==='tasks')showTasks();else showChats();const u=new URL(location.href);u.searchParams.set('tab',tab);history.replaceState(null,'',u)}}
function showTasks(){$('#mainArea').innerHTML='<div class="tasks-page"><div class="page-title"><div><h1>Рабочие задачи</h1><p>Поручения, сроки и выполнение</p></div><button class="primary" data-act="new-task">'+icon('plus')+' Задание</button></div><div class="metrics" id="metrics"></div><div class="seg" id="taskSegments"><button data-act="task-filter" data-filter="mine">Мои</button><button data-act="task-filter" data-filter="created">Назначил(а)</button><button data-act="task-filter" data-filter="done">Завершённые</button></div><div id="taskList" class="task-list"></div><div class="row"><button id="moreTasks" data-act="more-tasks" hidden class="secondary">Загрузить ещё</button></div></div>';renderTasks()}
function renderTasks(){const list=$('#taskList');if(!list)return;const now=Date.now(),open=state.taskMine.filter(t=>t.status==='open'),late=open.filter(t=>t.dueAt<=now).length,done=state.taskMine.filter(t=>t.status==='done').length;$('#metrics').innerHTML=[['check-square','В работе',open.length],['alert','Просрочено',late],['check','Выполнено',done]].map(([i,n,v])=>'<div class="metric"><div class="metric-icon">'+icon(i)+'</div><div><b>'+v+'</b><span>'+n+'</span></div></div>').join('');document.querySelectorAll('[data-act=task-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter===state.taskFilter));
 let tasks=state.taskFilter==='created'?state.taskCreated:state.taskMine;if(state.taskFilter==='mine')tasks=tasks.filter(t=>t.status==='open');if(state.taskFilter==='done')tasks=tasks.filter(t=>t.status!=='open');tasks=[...tasks].sort((a,b)=>Number(b.status==='open')-Number(a.status==='open')||(a.status==='open'?a.dueAt-b.dueAt:b.dueAt-a.dueAt));
 const focused=qp.get('task');if(focused&&tasks.some(t=>t.id===focused))tasks.sort((a,b)=>Number(b.id===focused)-Number(a.id===focused));
 if(state.taskError&&!tasks.length){list.innerHTML='<div class="error">'+esc(state.taskError)+'</div>';return}
 list.innerHTML=!state.taskReady&&!tasks.length?'<div class="loading"><div class="spinner"></div>Загрузка…</div>':tasks.length?tasks.map(t=>taskCard(t,now)).join(''):empty('Пока нет задач','Создайте задание или дождитесь нового поручения.','check-square');$('#moreTasks').hidden=state.taskMine.length<state.taskCount&&state.taskCreated.length<state.taskCount}
function taskCard(t,now){const late=t.status==='open'&&t.dueAt<=now,style=t.status==='done'?'done':t.status==='cancelled'?'cancelled':late?'late':'',label=t.status==='done'?'Выполнено':t.status==='cancelled'?'Отменено':late?'Просрочено':'В работе',button=(a,txt,cls='small')=>'<button class="'+cls+'" data-act="task-op" data-op="'+a+'" data-id="'+esc(t.id)+'">'+txt+'</button>';let actions='';if(t.assigneeUid===state.uid&&t.status==='open')actions+=button('complete','Выполнено ✓','primary small');else if(t.assigneeUid===state.uid&&t.status==='done')actions+=button('reopen','Вернуть в работу');if(t.creatorUid===state.uid&&t.status==='open')actions+=button('edit','Изменить')+button('cancel','Отменить','small danger');if(t.creatorUid===state.uid&&t.seriesId)actions+=button('stopRepeat','Остановить повтор');
 return '<article class="task '+style+'" data-task="'+esc(t.id)+'"><div class="row"><h3 class="grow">'+esc(t.title)+'</h3><span class="pill '+style+'">'+label+'</span></div>'+(t.description?'<div class="description">'+esc(t.description)+'</div>':'')+'<div class="task-person">'+avatar(state.taskFilter==='created'?t.assigneeUid:t.creatorUid)+'<span>'+(state.taskFilter==='created'?'Исполнитель: ':'Назначил(а): ')+esc(name(state.taskFilter==='created'?t.assigneeUid:t.creatorUid))+'</span></div><div class="task-time">'+icon('clock')+' До '+esc(fmt(t.dueAt))+(t.repeat!=='none'?' · '+icon('repeat')+' '+(t.repeat==='daily'?'Каждый день':'Каждую неделю'):'')+'</div>'+(t.completedAt?'<small>Выполнено '+esc(fmt(t.completedAt))+'</small>':'')+(actions?'<div class="task-actions">'+actions+'</div>':'')+'</article>'}
function dayOffset(n){return dateKey(Date.now()+n*86400000)}
function officeTime(){const d=new Date(Date.now()+5*3600000);return String(d.getUTCHours()).padStart(2,'0')+':'+String(d.getUTCMinutes()).padStart(2,'0')}
function newTask(){const soon=Date.now()+3600000;modalForm('Новое задание','<label>Название<input name="title" maxlength="160" required placeholder="Например, проверить остатки"></label><label>Описание<textarea name="description" maxlength="2000" rows="3" placeholder="Что необходимо сделать"></textarea></label><label>Режим<select name="mode" id="taskMode"><option value="today">Сегодня</option><option value="week">На эту неделю</option><option value="once">Выбрать другой день</option><option value="daily">Каждый день</option><option value="weekly">Каждую неделю</option></select></label><div class="form-grid"><label>Дата срока<input type="date" name="date" min="'+dayOffset(0)+'" value="'+dateKey(soon)+'" required></label><label>Время (Ташкент)<input type="time" name="time" value="'+hm.format(new Date(soon))+'" required></label></div><label>Исполнители</label><div class="people-list">'+personChoices({selected:[state.uid]})+'</div><p class="muted">Если к сроку задача не выполнена, сотруднику придёт напоминание. Повтор — через 30 минут, пока задача открыта.</p>','Создать',async f=>{const a=chosen(f);if(!a.length)throw Error('Выберите хотя бы одного исполнителя');const v=new FormData(f),due=Date.parse(v.get('date')+'T'+v.get('time')+':00+05:00'),mode=v.get('mode');await action('createTask',{title:v.get('title'),description:v.get('description'),dueAt:due,repeat:['daily','weekly'].includes(mode)?mode:'none',assignees:a});state.taskFilter=a.includes(state.uid)?'mine':'created';renderTasks();toast('Задание создано')});const f=$('#modalForm');f.elements.mode.addEventListener('change',()=>{let mode=f.elements.mode.value;f.elements.date.max='';if(mode==='today'){f.elements.date.value=dayOffset(0);f.elements.date.max=dayOffset(0)}else if(mode==='week'){const day=new Date(Date.now()+5*3600000).getUTCDay(),end=dayOffset((7-day)%7);f.elements.date.value=end;f.elements.date.max=end}else if(mode==='once'&&f.elements.date.value===dayOffset(0))f.elements.date.value=dayOffset(1)});if(dateKey(soon)===dayOffset(0))f.elements.date.max=dayOffset(0);else f.elements.mode.value='once'}
function allTask(id){return [...state.taskMine,...state.taskCreated].find(t=>t.id===id)}
async function taskOp(id,op){const t=allTask(id);if(!t)return;if(op==='edit'){modalForm('Изменить задание','<label>Название<input name="title" maxlength="160" required value="'+esc(t.title)+'"></label><label>Описание<textarea name="description" maxlength="2000" rows="3">'+esc(t.description)+'</textarea></label><div class="form-grid"><label>Дата<input name="date" type="date" min="'+dayOffset(0)+'" required value="'+dateKey(t.dueAt)+'"></label><label>Время<input name="time" type="time" required value="'+hm.format(new Date(t.dueAt))+'"></label></div><p class="muted">Изменяется это поручение, а не будущие повторения.</p>','Сохранить',async f=>{const v=new FormData(f);await action('task',{taskId:id,operation:op,title:v.get('title'),description:v.get('description'),dueAt:Date.parse(v.get('date')+'T'+v.get('time')+':00+05:00')});toast('Сохранено')});return}
 if(op==='cancel'||op==='stopRepeat'){confirmAction(op==='cancel'?'Отменить задание?':'Остановить повтор?',op==='cancel'?'Напоминания по этому поручению прекратятся.':'Будущие повторения больше не будут создаваться. Уже созданные задачи останутся.',async()=>{await action('task',{taskId:id,operation:op});toast('Готово')});return}
 try{await action('task',{taskId:id,operation:op});toast(op==='complete'?'Задание выполнено':'Задание возвращено')}catch(e){toast(errorText(e))}
}
function showChats(){$('#mainArea').innerHTML='<section class="chat-layout" id="chatLayout"><aside class="chat-sidebar"><div class="chat-sidebar-head"><h2>Рабочие чаты</h2><span class="muted">'+state.people.size+' сотрудников</span></div><div class="chat-new"><button class="primary" data-act="new-direct">'+icon('plus')+' Чат</button><button data-act="new-group">'+icon('users')+' Группа</button></div><div class="chat-search">'+icon('search')+'<input id="chatSearch" placeholder="Поиск чатов" value="'+esc(state.search)+'"></div><div class="chat-list" id="chatList"></div></aside><section class="chat-pane" id="chatPane" data-bg="'+esc(state.prefs.background)+'"><div class="chat-no-selection">'+(document.body.classList.contains('legacy-unified')?'<a class="primary" href="team.html">Вернуться в LT Связь</a>':empty('Рабочее общение','Выберите беседу или создайте новую.','message'))+'</div></section></section>';renderChats();if(qp.get('chat')&&state.chats.some(x=>x.id===qp.get('chat'))){const id=qp.get('chat');qp.delete('chat');openChat(id)}}
function renderChats(){const list=$('#chatList');if(!list)return;const q=state.search.trim().toLowerCase(),chats=state.chats.filter(c=>chatName(c).toLowerCase().includes(q)||String(c.lastText||'').toLowerCase().includes(q));list.innerHTML=chats.map(c=>{
 const preview=c.lastText?(c.lastSender===state.uid?'Вы: ':c.kind==='group'?name(c.lastSender)+': ':'')+c.lastText:c.kind==='group'?c.members.length+' участников':'Новый чат';
 return '<button class="chat-row '+(c.id===state.chatId?'selected':'')+'" data-act="chat-open" data-id="'+esc(c.id)+'">'+chatAvatar(c)+'<span class="chat-info"><b>'+esc(chatName(c))+'</b><p>'+esc(preview)+'</p></span><time>'+esc(c.updatedAt?hm.format(new Date(c.updatedAt)):'')+'</time></button>'
 }).join('')||(!state.chatReady?'<div class="loading"><div class="spinner"></div></div>':state.error?'<p class="error">'+esc(state.error)+'</p>':'<div class="empty"><small>'+ (q?'Ничего не найдено':'Создайте первый чат')+'</small></div>')}
function openChat(id){if(state.sending){toast('Дождитесь отправки');return}if(state.chatId===id&&id)return;resetChatTools();stopRecording(true);clearAttachments();state.msgOff?.();state.msgOff=null;state.chatId=id||'';state.messages=[];state.msgLimit=window.matchMedia('(max-width:740px)').matches?25:50;state.msgReady=false;state.moreMessages=false;state.loadingOlder=false;const layout=$('#chatLayout'),pane=$('#chatPane');if(!layout||!pane)return;const c=selectedChat();if(!c){layout.classList.remove('chat-open');pane.innerHTML='<div class="chat-no-selection">'+(document.body.classList.contains('legacy-unified')?'<a class="primary" href="team.html">Вернуться в LT Связь</a>':empty('Рабочее общение','Выберите беседу.','message'))+'</div>';renderChats();return}
 layout.classList.add('chat-open');$('#office')?.classList.add('chat-focused');pane.innerHTML='<header id="chatHead" class="chat-head"></header><div id="pinBar"></div><div id="selectionBar" class="selection-bar" hidden></div><div id="messageScroll" class="message-scroll" aria-label="Сообщения"><div class="loading"><div class="spinner"></div></div></div><div class="composer"><div id="replyDraft" class="reply-draft" hidden></div><div id="attachmentsTray" class="attachments-tray" hidden></div><div id="emojiPanel" class="emoji-panel" hidden></div><div id="recordArea" hidden></div><div id="uploadProgress" class="upload-progress" hidden></div><div class="composer-row"><button class="icon-btn" data-act="attach" aria-label="Добавить вложение" title="Фото, видео или файл">'+icon('clip')+'</button><button class="icon-btn" data-act="emoji" title="Смайлики" aria-label="Смайлики">'+icon('smile')+'</button><textarea id="messageInput" maxlength="4000" rows="1" placeholder="Сообщение…" aria-label="Сообщение"></textarea><button class="icon-btn" data-act="record" aria-label="Записать голосовое" title="Голосовое сообщение">'+icon('mic')+'</button><button class="primary send" data-act="send" aria-label="Отправить">'+icon('send')+'</button></div><input id="attachmentInput" hidden type="file" multiple></div>';
 applyBackground();watchChatBackground();renderChats();renderChatHead();watchTyping();watchMessages();
 const input=$('#messageInput');input.addEventListener('input',e=>{e.target.style.height='auto';e.target.style.height=Math.min(112,e.target.scrollHeight)+'px';inputTyping(e.target.value)});input.addEventListener('blur',stopTyping);if(window.innerWidth>740)input.focus({preventScroll:true})
}
function renderChatHead(){const c=selectedChat(),head=$('#chatHead'),pin=$('#pinBar');if(!c||!head||!pin)return;const typing=typingStatus(),status=typing||(c.kind==='group'?c.members.length+' участников':online(other(c))),isOnline=status==='В сети',html='<button class="icon-btn mobile-back" data-act="chat-back" aria-label="К списку">'+icon('arrow')+'</button><button class="chat-person" data-act="chat-info">'+chatAvatar(c)+'<span class="grow"><b>'+esc(chatName(c))+'</b><small class="'+(typing?'typing-label':isOnline?'online':'')+'">'+esc(status||(c.kind==='direct'?'Рабочий чат':''))+'</small></span></button><button class="icon-btn" data-act="chat-menu" aria-label="Действия чата" title="Действия чата">'+icon('dots')+'</button>';if(head._content!==html){head._content=html;head.innerHTML=html}
 const h=c.pinnedId?'<div class="pin-bar">'+icon('pin')+'<div class="grow"><b>Закреплено</b><p>'+esc(c.pinnedText||'Сообщение')+'</p></div><button data-act="jump-pin">Открыть</button>'+((c.kind==='direct'||permitted(c,'pin'))?'<button data-act="unpin" aria-label="Открепить">'+icon('x')+'</button>':'')+'</div>':'';if(pin._content!==h){pin._content=h;pin.innerHTML=h}
}
function watchMessages(){state.msgOff?.();const c=selectedChat();if(!c)return;const epoch=state.epoch,id=c.id;
 let first=true;
 state.msgOff=onSnapshot(query(collection(db,'office_chats',id,'messages'),orderBy('createdAt','desc'),limit(state.msgLimit+1)),s=>{if(epoch!==state.epoch||state.chatId!==id)return;
  const rows=rowDocs(s),existing=new Set(state.messages.map(m=>m.id)),newest=state.messages.at(-1)?.createdAt||0;
  if(!first&&!state.loadingOlder)for(const m of rows)if(!existing.has(m.id)&&m.createdAt>=newest&&Date.now()-m.createdAt<300000&&m.senderUid!==state.uid)observeIncomingMessage(c,m,name(m.senderUid));
  first=false;state.moreMessages=rows.length>state.msgLimit;state.messages=rows.slice(0,state.msgLimit).reverse();state.msgReady=true;syncReplySources();renderMessages();renderReplyDraft()
 },err=>{if(epoch!==state.epoch||state.chatId!==id)return;state.msgReady=true;const area=$('#messageScroll');if(area)area.innerHTML='<div class="error">'+esc(errorText(err))+'</div>'})
}
function nodeHtml(html){const t=document.createElement('template');t.innerHTML=html;return t.content.firstElementChild}
function renderMessages(){const area=$('#messageScroll'),c=selectedChat();if(!area||!c)return;
 const pre=area.scrollHeight,top=area.scrollTop,atBottom=pre-top-area.clientHeight<100||!area.querySelector('.msg-row'),older=state.loadingOlder;
 if(!state.messages.length){area.innerHTML=state.msgReady?empty('Начните разговор','Можно отправить текст, фотографию или документ.','message'):'<div class="loading"><div class="spinner"></div></div>';state.loadingOlder=false;refreshSelection();return}
 const existing=new Map([...area.children].filter(n=>n.dataset.key||n.dataset.mid).map(n=>[n.dataset.key||'m:'+n.dataset.mid,n])),desired=[];
 function staticNode(key,html){let n=existing.get(key);if(!n){n=nodeHtml(html);n.dataset.key=key}desired.push(n)}
 if(state.moreMessages)staticNode('more','<button class="small secondary" data-act="more-messages" style="align-self:center">Загрузить предыдущие</button>');
 let day='';
 for(const m of state.messages){
  const d=dateKey(m.createdAt);if(d!==day){day=d;staticNode('date:'+day,'<div class="msg-date">'+esc(dayFmt.format(new Date(m.createdAt)))+'</div>')}
  const key='m:'+m.id,content=JSON.stringify([m.senderUid,m.text,m.editedAt,m.forwardedFrom,m.createdAt,m.replyToId,m.replyToId?quoteData(m.replyToId):null,(m.attachments||[]).map(a=>[a.path,a.name,a.kind,a.size])]);
  let row=existing.get(key);if(!row||row._bodyKey!==content){row=nodeHtml(messageHtml(m,c));row._bodyKey=content;row._receipt=receiptCount(m)}
  else if(m.senderUid===state.uid&&row._receipt!==receiptCount(m)){row.querySelector('.receipt')?.replaceWith(nodeHtml(readStatus(m)));row._receipt=receiptCount(m)}
  desired.push(row)
 }
 // Keep unchanged DOM nodes, including decoded image previews and scroll position.
 const keep=new Set(desired);for(const n of [...area.children])if(!keep.has(n))n.remove();
 let cursor=area.firstElementChild;for(const n of desired){if(n===cursor)cursor=cursor.nextElementSibling;else area.insertBefore(n,cursor)}
 state.loadingOlder=false;if(older)area.scrollTop=area.scrollHeight-pre+top;else if(atBottom)area.scrollTop=area.scrollHeight;else area.scrollTop=top;
 refreshSelection();if(chatTools.jump){const mid=chatTools.jump;chatTools.jump='';requestAnimationFrame(()=>{if(!highlightMessage(mid))toast('Сообщение больше недоступно')})}observeReads()
}
const bytes=n=>n>=1024*1024?(n/1024/1024).toFixed(1)+' МБ':Math.max(1,Math.round(n/1024))+' КБ';
function messageHtml(m,c){const own=m.senderUid===state.uid,files=Array.isArray(m.attachments)?m.attachments:[],photos=files.map((f,i)=>({f,i})).filter(x=>x.f.kind==='image'),rest=files.map((f,i)=>({f,i})).filter(x=>x.f.kind!=='image');
 const btn=(f,i,image)=>'<button '+(image?'':'class="file-tile" ')+'data-act="media" data-id="'+esc(m.id)+'" data-i="'+i+'" title="'+esc(f.name)+'">'+(image?(validPhoto(f.thumb)?'<img src="'+esc(f.thumb)+'" alt="'+esc(f.name)+'" loading="lazy">':icon('image'))+'<small>'+esc(bytes(f.size))+'</small>':'<span class="file-icon">'+icon(f.kind==='video'?'video':f.kind==='audio'?'mic':'file')+'</span><span class="grow"><b>'+esc(f.name)+'</b><small>'+esc(bytes(f.size))+'</small></span>'+icon('download'))+'</button>';
 const gallery=photos.length?'<div class="collage '+(['','one','two','three','four','five'][photos.length])+'">'+photos.map(x=>btn(x.f,x.i,true)).join('')+'</div>':'';
 return '<div class="msg-row '+(own?'own':'')+'" data-mid="'+esc(m.id)+'" id="msg-'+esc(m.id)+'">'+(own?'<button type="button" class="select-dot" role="checkbox" aria-checked="false" aria-label="Выбрать сообщение"></button>':'<span class="select-placeholder"></span>')+(!own&&c.kind==='group'?avatar(m.senderUid):'')+'<article class="message">'+(!own&&c.kind==='group'?'<span class="msg-name">'+esc(name(m.senderUid))+'</span>':'')+(m.forwardedFrom?'<div class="forward-label">'+icon('forward')+' <span>Переслано от '+esc(name(m.forwardedFrom))+'</span></div>':'')+quoteMarkup(m.replyToId)+gallery+rest.map(x=>btn(x.f,x.i,false)).join('')+(m.text?'<div class="msg-text">'+esc(m.text)+'</div>':'')+'<div class="msg-bottom">'+(m.editedAt?'<small class="edited-label">изменено</small>':'')+'<span class="message-stamp">'+(own?readStatus(m):'')+'<time>'+esc(hm.format(new Date(m.createdAt)))+'</time></span><button type="button" class="msg-reply" data-act="reply-message" data-id="'+esc(m.id)+'" title="Ответить" aria-label="Ответить">'+icon('reply')+'</button><button class="msg-menu" data-act="message-menu" data-id="'+esc(m.id)+'" title="Действия сообщения" aria-label="Действия сообщения">'+icon('dots')+'</button></div></article></div>'
}
function newDirect(){modalForm('Новый личный чат','<label>С кем начать общение</label><div class="people-list">'+personChoices({exclude:[state.uid],single:true})+'</div>','Открыть чат',async f=>{const uid=chosen(f)[0];if(!uid)throw Error('Выберите сотрудника');const r=await action('newChat',{kind:'direct',other:uid});await openNewChat(r.chatId);toast('Чат открыт')})}
async function openNewChat(id){if(!state.chats.some(c=>c.id===id)){for(let i=0;i<25&&!state.chats.some(c=>c.id===id);i++)await new Promise(r=>setTimeout(r,100))}if(state.chats.some(c=>c.id===id))openChat(id);else toast('Чат создан. Он появится в списке.')}
function newGroup(){modalForm('Новая группа','<label>Название<input name="groupTitle" required maxlength="100" placeholder="Например, Москва · поставки"></label><label>Описание<textarea name="description" maxlength="1200" rows="3"></textarea></label><label>Фото группы<input type="file" name="groupPhoto" accept="image/jpeg,image/png,image/webp,image/gif"></label><label>Пригласить сотрудников</label><div class="people-list">'+personChoices({exclude:[state.uid]})+'</div>','Создать группу',async f=>{const v=new FormData(f),title=v.get('groupTitle'),description=v.get('description'),photo=v.get('groupPhoto'),members=chosen(f);const r=await action('newChat',{kind:'group',title,description,members});if(photo?.size){try{const path=await uploadGroupPhoto(r.chatId,photo);await action('manageChat',{chatId:r.chatId,operation:'meta',title,description,avatar:path})}catch(e){toast('Группа создана, фото можно добавить в настройках. '+errorText(e))}}await openNewChat(r.chatId)})}
function showChatInfo(){const c=selectedChat();if(!c)return;if(c.kind==='direct'){dialog('Сотрудник','<div class="row">'+avatar(other(c),'avatar big')+'<div class="grow"><h2>'+esc(chatName(c))+'</h2><small>'+esc(online(other(c))||'Статус не отображается')+'</small></div></div>');return}
 const members=c.members.map(u=>{const owner=u===c.ownerUid,admin=!!c.admins?.[u],role=owner?'Создатель':admin?'Администратор':'Участник';const buttons=(u!==state.uid&&!owner&&(c.ownerUid===state.uid||!admin)&&permitted(c,'appoint')?'<button type="button" data-act="group-role" data-uid="'+esc(u)+'">Права</button>':'')+(u!==state.uid&&!owner&&(c.ownerUid===state.uid||!admin)&&permitted(c,'remove')?'<button type="button" class="danger" data-act="group-remove" data-uid="'+esc(u)+'">Удалить</button>':'');return '<div class="member-row">'+avatar(u)+'<span class="member-name"><b>'+esc(name(u))+'</b><br><small>'+role+(online(u)?' · '+esc(online(u)):'')+'</small></span><span class="member-actions">'+buttons+'</span></div>'}).join('');
 dialog('О группе','<div class="row">'+groupAvatar(c,'avatar big')+'<div class="grow"><h2>'+esc(c.title)+'</h2><small>'+c.members.length+' участников</small></div></div>'+(c.description?'<p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(c.description)+'</p>':'<p class="muted">Нет описания</p>')+'<div class="row wrap">'+(permitted(c,'edit')?'<button data-act="group-edit">Редактировать</button>':'')+(permitted(c,'invite')?'<button class="primary" data-act="group-invite">Пригласить</button>':'')+'</div><h3>Участники</h3><div class="people-list" style="max-height:340px">'+members+'</div>'+(c.ownerUid!==state.uid?'<button data-act="group-leave" class="danger">Покинуть группу</button>':'<small>Все права управления принадлежат создателю группы.</small>'))
}
function editGroup(){const c=selectedChat();if(!c||!permitted(c,'edit'))return;modalForm('Настройки группы','<label>Название<input name="groupTitle" maxlength="100" required value="'+esc(c.title)+'"></label><label>Описание<textarea name="description" maxlength="1200" rows="4">'+esc(c.description)+'</textarea></label><label>Новое фото<input name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label><label class="checkbox-line"><input type="checkbox" name="removeAvatar">Удалить фото группы</label>','Сохранить',async f=>{const v=new FormData(f),photo=v.get('photo');let a='';if(photo?.size)a=await uploadGroupPhoto(c.id,photo);await action('manageChat',{chatId:c.id,operation:'meta',title:v.get('groupTitle'),description:v.get('description'),avatar:a,removeAvatar:v.has('removeAvatar')});toast('Группа обновлена')})}
function inviteGroup(){const c=selectedChat();if(!c||!permitted(c,'invite'))return;modalForm('Пригласить участников','<div class="people-list">'+personChoices({exclude:c.members})+'</div>','Пригласить',async f=>{const members=chosen(f);if(!members.length)throw Error('Выберите сотрудников');await action('manageChat',{chatId:c.id,operation:'invite',members});toast('Участники добавлены')})}
function groupRights(uid){const c=selectedChat();if(!c||!permitted(c,'appoint'))return;const allowed=c.ownerUid===state.uid?rights:rights.filter(r=>permitted(c,r));modalForm('Права администратора','<div class="row">'+avatar(uid)+'<b>'+esc(name(uid))+'</b></div>'+allowed.map(r=>'<label class="checkbox-line"><input name="right" type="checkbox" value="'+r+'" '+((c.admins?.[uid]||[]).includes(r)?'checked':'')+'>'+rightNames[r]+'</label>').join('')+'<p class="muted">Снимите все отметки, чтобы оставить обычного участника.</p>','Сохранить',async f=>{await action('manageChat',{chatId:c.id,operation:'role',target:uid,rights:[...f.querySelectorAll('input[name=right]:checked')].map(x=>x.value)});toast('Права сохранены')})}
function modifyGroup(operation,uid){const c=selectedChat();if(!c)return;confirmAction(operation==='leave'?'Покинуть группу?':'Удалить участника?',operation==='leave'?'Вы больше не сможете читать сообщения группы.':name(uid)+' потеряет доступ к сообщениям и файлам группы.',async()=>{await action('manageChat',{chatId:c.id,operation,target:uid});if(operation==='leave')openChat('');toast('Готово')})}
async function pinMessage(mid){const c=selectedChat();if(!c)return;try{await action('manageChat',{chatId:c.id,operation:mid?'pin':'unpin',messageId:mid});toast(mid?'Сообщение закреплено':'Сообщение откреплено')}catch(e){toast(errorText(e))}}
function jumpPin(){const c=selectedChat();if(!c?.pinnedId)return;const el=document.getElementById('msg-'+c.pinnedId);if(el){el.scrollIntoView({block:'center',behavior:'smooth'});return}if(state.moreMessages){state.msgLimit+=50;state.loadingOlder=true;watchMessages();toast('Загружаем предыдущие сообщения')}else toast('Закреплённое сообщение недоступно')}
const typeKind=m=>/^image\/(jpeg|png|webp|gif|avif|bmp|heic|heif)$/i.test(m)?'image':/^video\//i.test(m)?'video':/^audio\//i.test(m)?'audio':'file';
const fileMax=k=>(k==='image'||k==='video'?30:25)*1024*1024;
function mime(file){return file.type||'application/octet-stream'}
function addFiles(files){if(state.sending)return;let arr=[...files];for(const f of arr){if(state.attachments.length>=5){toast('В одном сообщении можно отправить до 5 файлов');break}const k=typeKind(mime(f));if(!f.size||f.size>fileMax(k)){toast(f.name+': допустимый размер '+(k==='image'||k==='video'?'30':'25')+' МБ');continue}state.attachments.push({file:f,kind:k,url:k==='image'?URL.createObjectURL(f):'',key:crypto.randomUUID()})}state.pending=null;renderTray()}
function clearAttachments(){for(const a of state.attachments)if(a.url)URL.revokeObjectURL(a.url);state.attachments=[];state.pending=null;renderTray()}
function renderTray(){const tray=$('#attachmentsTray');if(!tray)return;tray.hidden=!state.attachments.length;tray.innerHTML=state.attachments.map((a,i)=>'<div class="queued">'+(a.url?'<img src="'+esc(a.url)+'" alt="">':'<div class="q-icon">'+icon(a.kind==='video'?'video':a.kind==='audio'?'mic':'file')+'</div>')+'<b title="'+esc(a.file.name)+'">'+esc(a.file.name)+'</b><small>'+esc(bytes(a.file.size))+'</small><button type="button" data-act="remove-file" data-i="'+i+'" aria-label="Убрать">×</button></div>').join('')}
function removeFile(i){if(state.sending)return;const a=state.attachments.splice(i,1)[0];if(a?.url)URL.revokeObjectURL(a.url);state.pending=null;renderTray()}
function imageDecode(file){return new Promise((resolve,reject)=>{const url=URL.createObjectURL(file),im=new Image();im.onload=()=>{URL.revokeObjectURL(url);resolve(im)};im.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Формат изображения не поддерживается браузером'))};im.src=url})}
async function thumbnail(file,max=360,cap=65000){try{const im=await imageDecode(file);const scale=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.naturalWidth*scale));c.height=Math.max(1,Math.round(im.naturalHeight*scale));const ctx=c.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);for(const q of [.82,.70,.55,.4,.3]){const s=c.toDataURL('image/jpeg',q);if(s.length<=cap)return s}return ''}catch{return ''}}
async function uploadGroupPhoto(id,file){if(file.size>30*1024*1024||typeKind(mime(file))!=='image')throw Error('Выберите изображение не более 30 МБ');const data=await thumbnail(file,640,1200000);if(!data)throw Error('Не удалось обработать фото');const blob=await (await fetch(data)).blob(),path='office_group_images/'+id+'/'+state.uid+'/'+crypto.randomUUID();await uploadBytes(ref(storage,path),blob,{contentType:'image/jpeg'});return path}
function uploadFile(path,file,progress){return new Promise((resolve,reject)=>{const task=uploadBytesResumable(ref(storage,path),file,{contentType:mime(file)});task.on('state_changed',s=>progress(s.bytesTransferred,s.totalBytes),reject,resolve)})}
function setSending(v){state.sending=v;document.querySelectorAll('.composer button,.composer textarea,.composer input').forEach(el=>el.disabled=v)}
async function sendMessage(){const c=selectedChat(),field=$('#messageInput');if(!c||!field||state.sending||state.record)return;const text=field.value.trim();if(!text&&!state.attachments.length)return;stopTyping();const e=state.epoch,replyToId=replyDraftId;let pending=state.pending;if(!pending)state.pending=pending={id:crypto.randomUUID(),files:[],chatId:c.id};if(pending.chatId!==c.id)return;setSending(true);const status=$('#uploadProgress');status.hidden=false;let total=state.attachments.reduce((n,a)=>n+a.file.size,0),finished=0;
 try{
  for(let i=0;i<state.attachments.length;i++){const a=state.attachments[i];if(pending.files[i]){finished+=a.file.size;continue}const path='office_media/'+c.id+'/'+state.uid+'/'+pending.id+'/'+a.key,thumb=a.kind==='image'?await thumbnail(a.file):'';
   await uploadFile(path,a.file,(n,t)=>{const pct=total?Math.floor((finished+n)*100/total):0;if(status.isConnected)status.innerHTML='Загрузка '+pct+'%<progress value="'+pct+'" max="100"></progress>'});finished+=a.file.size;pending.files[i]={path,name:a.file.name.slice(0,180)||'Вложение',thumb}
  }
  if(status.isConnected)status.textContent='Отправляем сообщение…';
  await action('sendMessage',{chatId:c.id,messageId:pending.id,text,attachments:pending.files,...(replyToId?{replyToId}:{})});
  if(state.epoch===e&&state.chatId===c.id){field.value='';field.style.height='auto';clearAttachments();cancelReply(true);const area=$('#messageScroll');if(area)area.scrollTop=area.scrollHeight}
 }catch(err){if(state.epoch===e)toast('Не удалось отправить. '+errorText(err)+' · можно повторить.')}
 finally{if(state.epoch===e){setSending(false);if(status.isConnected)status.hidden=true}}
}
async function openMedia(mid,i){const c=selectedChat(),m=findMessage(mid)||replySource(mid).message,f=m?.attachments?.[i];if(!c||!f)return;const current=dialog(f.name,'<div id="mediaArea" class="loading"><div class="spinner"></div><span>Загрузка '+esc(bytes(f.size))+'…</span></div>'),target=$('#mediaArea'),epoch=state.epoch;
 try{const blob=await getBlob(ref(storage,f.path),fileMax(f.kind));if(epoch!==state.epoch||!target.isConnected||!current.open)return;let url=URL.createObjectURL(blob);const cleanup=()=>URL.revokeObjectURL(url);current.addEventListener('close',cleanup,{once:true});const k=f.kind;target.className='column';target.innerHTML=(k==='image'?'<img class="media-preview" alt="" src="'+esc(url)+'">':k==='video'?'<video class="media-preview" src="'+esc(url)+'" controls playsinline preload="metadata"></video>':k==='audio'?'<audio class="media-audio" controls src="'+esc(url)+'"></audio>':'<div class="empty"><span class="symbol">'+icon('file')+'</span><strong>'+esc(f.name)+'</strong><small>'+esc(bytes(f.size))+'</small></div>')+'<a class="row" href="'+esc(url)+'" download="'+esc(f.name)+'">'+icon('download')+' Скачать файл</a>';if(!current.open)cleanup()
 }catch(e){if(target.isConnected){target.className='error';target.textContent='Не удалось загрузить файл: '+errorText(e)+' Проверьте настройки Storage и CORS.'}}}
const emojiList=['😀','😄','😊','😂','🥰','😍','😎','🤩','🙂','😉','❤️','💙','🔥','👍','👏','🙌','💯','✅','🙏','🎉','💪','🤝','🤔','😅','😢','😮','😴','🚚','📦','📌','📝','⭐','🌟','🎄','☕','🧵'];
function toggleEmoji(){const p=$('#emojiPanel');if(!p)return;p.hidden=!p.hidden;if(!p.hidden)p.innerHTML=emojiList.map(x=>'<button data-act="insert-emoji" data-emoji="'+esc(x)+'">'+x+'</button>').join('')}
function insertEmoji(x){const t=$('#messageInput');if(!t)return;const start=t.selectionStart??t.value.length,end=t.selectionEnd??start;t.setRangeText(x,start,end,'end');t.focus({preventScroll:true});t.dispatchEvent(new Event('input',{bubbles:true}))}
function recordUI(){const area=$('#recordArea');if(!area)return;const r=state.record;area.hidden=!r;if(r){const sec=Math.min(120,Math.floor((Date.now()-r.start)/1000));area.innerHTML='<div class="recording"><span class="record-dot"></span><span class="grow">Запись '+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')+' / 2:00</span><button class="small danger" data-act="record-stop">Стоп</button><button class="small" data-act="record-cancel">Отмена</button></div>'}}
async function startRecording(){if(state.record||state.sending||recordStarting)return;if(!window.MediaRecorder||!navigator.mediaDevices?.getUserMedia){toast('Запись голоса не поддерживается этим браузером');return}if(state.attachments.length>=5){toast('Уберите одно вложение');return}const id=state.chatId,e=state.epoch;let stream;recordStarting=true;try{stream=await navigator.mediaDevices.getUserMedia({audio:true});if(state.chatId!==id||state.epoch!==e||state.tab!=='chat'){stream.getTracks().forEach(t=>t.stop());return}const mimeTypes=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'],mt=mimeTypes.find(m=>MediaRecorder.isTypeSupported(m)),rec=new MediaRecorder(stream,mt?{mimeType:mt}:undefined),r={rec,stream,chunks:[],start:Date.now(),cancel:false,chatId:id,epoch:e,timer:null,timeout:null};state.record=r;rec.ondataavailable=ev=>{if(ev.data.size)r.chunks.push(ev.data);if(state.record===r&&rec.state==='recording'&&Date.now()-r.start>=120000)stopRecording(false)};rec.onstop=()=>{r.stream.getTracks().forEach(t=>t.stop());clearInterval(r.timer);clearTimeout(r.timeout);if(state.record===r)state.record=null;recordUI();if(!r.cancel&&state.epoch===r.epoch&&state.chatId===r.chatId){const type=rec.mimeType||'audio/webm',ext=type.includes('mp4')?'m4a':type.includes('ogg')?'ogg':'webm',f=new File(r.chunks,'Голосовое сообщение.'+ext,{type});addFiles([f])}};rec.onerror=()=>{stopRecording(true);toast('Ошибка записи')};rec.start(500);r.timer=setInterval(recordUI,250);r.timeout=setTimeout(()=>stopRecording(false),120000);recordUI()}catch(e){stream?.getTracks().forEach(t=>t.stop());toast('Разрешите доступ к микрофону. '+errorText(e))}finally{recordStarting=false}}
function stopRecording(cancel=false){const r=state.record;if(!r)return;r.cancel=cancel;clearInterval(r.timer);clearTimeout(r.timeout);try{if(r.rec.state!=='inactive')r.rec.stop();else r.stream.getTracks().forEach(t=>t.stop())}catch{r.stream.getTracks().forEach(t=>t.stop())}if(cancel){state.record=null;recordUI()}}
async function enablePush(){try{if(await enableOfficePush(true)){toast('Уведомления на этом устройстве включены');const b=$('#pushState');if(b)b.textContent=pushStatus();await testSound('office-chat')}}catch(e){toast('Уведомления пока не включены: '+errorText(e))}}
async function pushTest(button){
 if(button.disabled)return;button.disabled=true;const old=button.textContent;button.textContent='Проверка отправки…';
 try{
  if(!registeredDevice())await enableOfficePush(true);const id=registeredDevice();if(!id)throw Error('Устройство не зарегистрировано');
  const r=await action('testPush',{deviceId:id});button.textContent='Ожидание уведомления…';
  const got=await waitForPushReceipt(r.eventId);
  toast(got?'Уведомление получено этим устройством!':'Сервер принял push, но браузер не подтвердил получение. Проверьте Chrome/Edge и системные настройки.')
 }catch(e){toast(errorText(e))}finally{if(button.isConnected){button.disabled=false;button.textContent=old;const b=$('#pushState');if(b)b.textContent=pushStatus()}}
}
async function pushOverviewPanel(){
 const box=dialog('Уведомления сотрудников','<div id="pushOverviewLoading" class="loading"><div class="spinner"></div><span>Проверяем зарегистрированные устройства…</span></div>');
 const target=box.querySelector('#pushOverviewLoading'),epoch=state.epoch;
 const isCurrent=()=>box.open&&target?.isConnected&&box.contains(target)&&state.epoch===epoch;
 try{
  const r=await action('officePushOverview');if(!isCurrent())return;
  const label={accepted:'Принято push-сервисом',rejected:'Отклонено push-сервисом','no-device':'Нет доступного устройства'};
  const rows=r.people.map(p=>'<div class="person-choice"><div class="grow"><b>'+esc(p.name)+'</b><small>'+esc(p.devices?('Устройств: '+p.devices+' · '+(p.chatPush?'чат включён':'чат выключен')):'Устройства не подключены')+'</small><small>'+esc(p.registeredAt?'Последняя регистрация: '+fmt(p.registeredAt):'')+'</small><small>'+esc(p.lastAttemptAt?(label[p.lastStatus]||'Попытка отправки')+' · '+fmt(p.lastAttemptAt):'Отправка ещё не проверена')+'</small></div><span class="badge '+(p.devices?'':'danger')+'">'+(p.devices?'● '+p.devices:'Нет')+'</span></div>').join('');
  dialog('Уведомления сотрудников','<p class="muted">'+esc(r.vapidReady?'Серверный ключ push настроен.':'Ошибка ключа push на сервере.')+' Принятие сервисом не гарантирует показ в Windows. На каждом ПК выполните проверку уведомления.</p><div class="people-list">'+rows+'</div><button class="secondary" type="button" data-act="push-overview">Обновить</button>')
 }catch(e){if(isCurrent())dialog('Уведомления сотрудников','<p class="error">'+esc(errorText(e))+'</p><button class="secondary" type="button" data-act="push-overview">Повторить</button>')}
}
function settings(){modalForm('Настройки офиса','<div class="column"><a class="secondary" href="team.html">LT Команда · швейный цех и истории</a><a class="secondary" href="work.html?tab=calendar">Единый рабочий календарь</a><a class="secondary" href="work.html?tab=claims">Контроль поставок и претензий</a></div><label class="checkbox-line"><input type="checkbox" name="hidePresence" '+(state.prefs.hidePresence?'checked':'')+'>Скрывать «В сети» и время последнего посещения</label><label class="checkbox-line"><input type="checkbox" name="chatPush" '+(state.prefs.chatPush!==false?'checked':'')+'>Уведомления о новых сообщениях</label><label class="checkbox-line"><input type="checkbox" name="anonymousGroupRead" '+(state.prefs.anonymousGroupRead?'checked':'')+'>Анонимное чтение групп</label><label>Общий фон переписки</label><div class="backgrounds">'+Object.entries(bgList).map(([k,v])=>'<label class="bg-choice" data-bg="'+k+'"><span></span>'+v+'<input type="radio" name="background" value="'+k+'" '+(state.prefs.background===k?'checked':'')+'></label>').join('')+'</div><div class="notification-settings"><div class="row"><span class="metric-icon">'+icon('bell')+'</span><div class="grow"><b>Звуки и уведомления</b><p class="muted" id="pushState">'+esc(pushStatus())+'</p><small id="audioState">'+esc(audioStatus())+'</small></div></div><button type="button" class="primary" data-act="enable-push">'+icon('bell')+' Включить на устройстве</button><label class="checkbox-line"><input type="checkbox" name="localSound" '+(soundState()?'checked':'')+'>Звуковое напоминание в открытой программе</label><div class="sound-buttons"><button type="button" class="secondary" data-act="sound-task">Сигнал задания</button><button type="button" class="secondary" data-act="sound-chat">Звук чата</button></div><button type="button" class="secondary" data-act="test-push">Проверить уведомление с сервера</button><small>Сигнал задания длится примерно 11 секунд. При закрытой программе используется системный звук.</small>'+((auth.currentUser?.email||'').toLowerCase()==='lidertekstil10@gmail.com'?'<button type="button" class="secondary" data-act="push-overview">Уведомления сотрудников</button>':'')+'</div>','Сохранить',async f=>{const v=new FormData(f),hidden=v.has('hidePresence'),background=v.get('background')||'ocean',batch=writeBatch(db);batch.set(doc(db,'office_prefs',state.uid),{hidePresence:hidden,background,chatPush:v.has('chatPush'),anonymousGroupRead:v.has('anonymousGroupRead'),updatedAt:serverTimestamp()});if(hidden)batch.delete(doc(db,'office_presence',state.uid));await batch.commit();setSoundState(v.has('localSound'));toast('Настройки сохранены')})}
document.addEventListener('click',async e=>{const b=e.target.closest?.('[data-act]');if(!b)return;const a=b.dataset.act;if(chatTools.menu?.contains(b))closeContext();switch(a){
 case 'tab':switchTab(b.dataset.tab);break;
 case 'settings':if(state.ready)settings();break;
 case 'close-modal':closeModal();break;
 case 'enable-push':enablePush();break;
 case 'sound-task':if(!await testSound('office-task'))toast('Разрешите звук в браузере');else{const a=$('#audioState');if(a)a.textContent=audioStatus()}break;
 case 'sound-chat':if(!await testSound('office-chat'))toast('Разрешите звук в браузере');else{const a=$('#audioState');if(a)a.textContent=audioStatus()}break;
 case 'push-overview':pushOverviewPanel();break;
 case 'test-push':pushTest(b);break;
 case 'new-task':newTask();break;
 case 'task-filter':state.taskFilter=b.dataset.filter;renderTasks();break;
 case 'more-tasks':state.taskCount+=100;watchTasks();break;
 case 'task-op':{if(b.disabled)return;b.disabled=true;try{await taskOp(b.dataset.id,b.dataset.op)}finally{if(b.isConnected)b.disabled=false}break}
 case 'new-direct':newDirect();break;
 case 'new-group':newGroup();break;
 case 'chat-open':openChat(b.dataset.id);break;
 case 'chat-back':if(document.body.classList.contains('legacy-unified')){if(!state.sending&&!state.record){location.assign('team.html')}}else openChat('');break;
 case 'chat-info':showChatInfo();break;
 case 'chat-menu':chatContext(b);break;
 case 'message-menu':messageContext(b.dataset.id,null,null,b);break;
 case 'reply-message':chooseReply(b.dataset.id);break;
 case 'cancel-reply':cancelReply();break;
 case 'jump-reply':jumpReply(b.dataset.id);break;
 case 'copy-message':copyMessage(b.dataset.id);break;
 case 'forward-message':forwardChatMessage(b.dataset.id);break;
 case 'edit-message':editChatMessage(b.dataset.id);break;
 case 'read-details':showReadDetails(b.dataset.id);break;
 case 'select-mode':startSelection();break;
 case 'select-message':startSelection(b.dataset.id);break;
 case 'cancel-selection':setSelection(false);break;
 case 'delete-selected':deleteChatMessages([...chatTools.selected]);break;
 case 'delete-message':deleteChatMessages([b.dataset.id]);break;
 case 'delete-own':deleteChatMessages([],true);break;
 case 'chat-background':chatBackground();break;
 case 'anonymous-read':anonymousReadSettings();break;
 case 'search-messages':searchMessages();break;
 case 'search-older':searchOlder();break;
 case 'search-jump':goToSearch(b.dataset.id);break;
 case 'group-edit':editGroup();break;
 case 'group-invite':inviteGroup();break;
 case 'group-role':groupRights(b.dataset.uid);break;
 case 'group-remove':modifyGroup('remove',b.dataset.uid);break;
 case 'group-leave':modifyGroup('leave');break;
 case 'pin':pinMessage(b.dataset.id);break;
 case 'unpin':pinMessage(null);break;
 case 'jump-pin':jumpPin();break;
 case 'more-messages':state.msgLimit+=50;state.loadingOlder=true;watchMessages();break;
 case 'attach':$('#attachmentInput')?.click();break;
 case 'remove-file':removeFile(Number(b.dataset.i));break;
 case 'send':sendMessage();break;
 case 'media':openMedia(b.dataset.id,Number(b.dataset.i));break;
 case 'emoji':toggleEmoji();break;
 case 'insert-emoji':insertEmoji(b.dataset.emoji);break;
 case 'record':startRecording();break;
 case 'record-stop':stopRecording(false);break;
 case 'record-cancel':stopRecording(true);break;
 }});
document.addEventListener('input',e=>{if(e.target.id==='chatSearch'){state.search=e.target.value;renderChats()}});
document.addEventListener('change',e=>{if(e.target.id==='attachmentInput'){addFiles(e.target.files);e.target.value=''}});
document.addEventListener('paste',e=>{if(state.tab!=='chat'||!selectedChat()||$('#modal').open||state.sending)return;const files=[...(e.clipboardData?.items||[])].filter(x=>x.kind==='file'&&x.type.startsWith('image/')).map(x=>x.getAsFile()).filter(Boolean);if(files.length){e.preventDefault();addFiles(files)}});
document.addEventListener('keydown',e=>{if(e.target.id==='messageInput'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&window.matchMedia('(pointer:fine)').matches){e.preventDefault();sendMessage()}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopTyping();if(document.hidden&&state.record)stopRecording(false);if(!document.hidden){if(state.tab==='tasks')renderTasks();if(state.tab==='chat'){renderChatHead();observeReads()}}});
document.addEventListener('close',e=>{if(e.target?.id==='modal')observeReads()},true);

// Size the shell to the real visible viewport, including when a mobile keyboard opens.
let viewportFrame=0;
function fitViewport(){cancelAnimationFrame(viewportFrame);viewportFrame=requestAnimationFrame(()=>{
 const vv=window.visualViewport,root=document.documentElement,height=vv&&Math.abs(vv.scale-1)<.05?Math.min(window.innerHeight,vv.height):window.innerHeight;
 if(height>0)root.style.setProperty('--office-vh',Math.round(height)+'px');
 const area=$('#messageScroll');if(area&&document.activeElement?.id==='messageInput'&&area.scrollHeight-area.scrollTop-area.clientHeight<150)area.scrollTop=area.scrollHeight
})}
window.addEventListener('resize',fitViewport,{passive:true});window.visualViewport?.addEventListener('resize',fitViewport,{passive:true});fitViewport();
window.addEventListener('pagehide',stopTyping);
