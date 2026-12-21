// Moscow warehouse: notification and presence lifecycle; no office data access.
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js';
import {collection,query,where,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {setAlertUser,updateAlertPrefs,startPermissionOffer,observeIncomingMessage} from './office-alerts.js?v=7';

export function startMoscowChatPresence(auth,db,user){
 if(!user?.uid)return ()=>{};
 const uid=user.uid,call=httpsCallable(getFunctions(auth.app,'us-central1'),'hubAction',{timeout:20000});
 let active=true,busy=false,off=null,initialized=false,prefs={},baseline=null;
 const current=()=>active&&auth.currentUser?.uid===uid;
 function detach(){off?.();off=null;baseline=null}
 function listen(){
  if(off||!current())return;
  off=onSnapshot(query(collection(db,'hub_chats'),where('members','array-contains',uid)),snap=>{
   if(!current()||snap.metadata.fromCache)return;
   const rows=snap.docs.map(d=>({id:d.id,...d.data()})),prev=baseline;
   baseline=new Map(rows.map(c=>[c.id,{id:c.lastMessageId,at:c.updatedAt||0}]));
   if(!prev||prefs.chatPush===false)return;
   for(const c of rows){
    const old=prev.get(c.id);
    if(!c.lastMessageId||!c.lastSender||c.lastSender===uid||c.lastMessageId===old?.id||(c.updatedAt||0)<=(old?.at||0)||Date.now()-(c.updatedAt||0)>300000||prefs.chatOptions?.[c.id]?.muted)continue;
    observeIncomingMessage({...c,hub:true},{id:c.lastMessageId,senderUid:c.lastSender,text:prefs.chatPreview===false?'Новое сообщение':c.lastText},c.lastSenderName);
   }
  },()=>{if(current())detach()});
 }
 async function beat(){
  if(!current()||busy||document.hidden)return;
  busy=true;
  try{
   const {data}=await call({action:'beat'});
   if(!current())return;
   prefs=data.me.prefs||{};
   if(!initialized){setAlertUser(user,db,call);initialized=true;updateAlertPrefs(prefs);startPermissionOffer()}
   else updateAlertPrefs(prefs);
   listen();
  }catch(e){
   if(current()&&String(e?.code).includes('permission-denied')){detach();setAlertUser(null,db,call);initialized=false}
  }finally{busy=false}
 }
 const timer=setInterval(beat,60000);
 const visible=()=>{if(!document.hidden)beat()};
 document.addEventListener('visibilitychange',visible);
 beat();
 return ()=>{active=false;clearInterval(timer);detach();document.removeEventListener('visibilitychange',visible);if(initialized)setAlertUser(null,db,call)};
}
