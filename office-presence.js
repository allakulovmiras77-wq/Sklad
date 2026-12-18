import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {doc,onSnapshot,setDoc,serverTimestamp,collection,query,where} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js';
import {setAlertUser,updateAlertPrefs,startPermissionOffer,observeChatSummaries,observeOfficeTasks} from './office-alerts.js?v=6';
// Shared by the warehouse dashboard and office panel. No location data is recorded.
export function startOfficePresence(auth,db){
 const call=httpsCallable(getFunctions(auth.app,'us-central1'),'officeAction',{timeout:20000});
 let stopPref=null,timer=null,uid='',hidden=true,allowed=false,last=0,epoch=0,alertOff=[],setup=false,bootTimer=null,pollTimer=null,polling=false;
 let broken={prefs:false,chats:false,tasks:false};
 function clear(){stopPref?.();stopPref=null;clearInterval(timer);timer=null;clearInterval(pollTimer);pollTimer=null;clearTimeout(bootTimer);bootTimer=null;for(const f of alertOff.splice(0))f();uid='';hidden=true;allowed=false;last=0;setup=false;polling=false;broken={prefs:false,chats:false,tasks:false}}
 function beat(){if(!uid||!allowed||hidden||document.hidden||Date.now()-last<110000)return;last=Date.now();setDoc(doc(db,'office_presence',uid),{lastSeen:serverTimestamp()}).catch(()=>{})}
 function applyPrefs(pref){const prev=hidden;hidden=pref.hidePresence===true;updateAlertPrefs(pref);if(prev&&!hidden)last=0;beat()}
 function map(x){return x.docs.map(d=>({id:d.id,...d.data()}))}
 async function pollFallback(e){
  if(e!==epoch||!setup||polling||!Object.values(broken).some(Boolean))return;
  polling=true;
  try{const {data}=await call({action:'officeAlertSnapshot',...broken});if(e!==epoch)return;
   if(broken.prefs&&data.prefs)applyPrefs(data.prefs);
   if(broken.chats&&Array.isArray(data.chats))observeChatSummaries(data.chats);
   if(broken.tasks&&Array.isArray(data.tasks))observeOfficeTasks(data.tasks)
  }catch(err){if(e===epoch){console.warn('LT Office: fallback alerts',err?.code||'unavailable');if(err?.code==='functions/permission-denied'){++epoch;clear();setAlertUser(null,db,call)}}}
  finally{if(e===epoch)polling=false}
 }
 function failed(which,e,err){if(e!==epoch)return;broken[which]=true;console.warn('LT Office: alert listener',which,err?.code||'unavailable');if(setup){pollFallback(e);if(!pollTimer)pollTimer=setInterval(()=>pollFallback(e),30000)}}
 function start(e,pref){
  if(e!==epoch||!uid)return;
  allowed=true;applyPrefs(pref||{});if(setup)return;
  setup=true;startPermissionOffer();if(!timer)timer=setInterval(beat,30000);
  // Dedicated alerts are independent of which panel/tab is visible. Only open
  // assigned tasks are watched, so completed history cannot hide overdue work.
  alertOff.push(onSnapshot(query(collection(db,'office_chats'),where('members','array-contains',uid)),x=>{if(e===epoch){broken.chats=false;observeChatSummaries(map(x))}},err=>failed('chats',e,err)));
  alertOff.push(onSnapshot(query(collection(db,'office_tasks'),where('assigneeUid','==',uid),where('status','==','open')),x=>{if(e===epoch){broken.tasks=false;observeOfficeTasks(map(x))}},err=>failed('tasks',e,err)));
  if(Object.values(broken).some(Boolean)){pollFallback(e);if(!pollTimer)pollTimer=setInterval(()=>pollFallback(e),30000)}
 }
 async function bootstrap(e,attempt=0){
  try{const {data}=await call({action:'officeAlertBootstrap'});if(e===epoch){if(!setup||broken.prefs)start(e,data.prefs||{})}}
  catch(err){if(e!==epoch||setup)return;console.warn('LT Office: authorization',err?.code||'unavailable');if(attempt<3)bootTimer=setTimeout(()=>bootstrap(e,attempt+1),10000*(attempt+1))}
 }
 const stop=onAuthStateChanged(auth,user=>{
  ++epoch;clear();const e=epoch;setAlertUser(user,db,call);if(!user)return;uid=user.uid;
  // Either authorized Firestore read or authenticated server bootstrap can
  // start alerts. A denied preference listener must NEVER clear auth/session.
  stopPref=onSnapshot(doc(db,'office_prefs',uid),s=>{if(e!==epoch)return;broken.prefs=false;start(e,s.exists()?s.data():{})},err=>failed('prefs',e,err));
  bootstrap(e)
 });
 const vis=()=>{if(!document.hidden){beat();if(setup&&Object.values(broken).some(Boolean))pollFallback(epoch)}};document.addEventListener('visibilitychange',vis);
 return ()=>{++epoch;stop();clear();setAlertUser(null,db,call);document.removeEventListener('visibilitychange',vis)}
}
