import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {doc,onSnapshot,setDoc,serverTimestamp,collection,query,where,orderBy,limit} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {setAlertUser,updateAlertPrefs,startPermissionOffer,observeChatSummaries,observeOfficeTasks} from './office-alerts.js?v=4';
// Shared by the warehouse dashboard and office panel. No location data is recorded.
export function startOfficePresence(auth,db){
 let stopPref=null,timer=null,uid='',hidden=true,allowed=false,last=0,epoch=0,alertOff=[],setup=false;
 const officePage=location.pathname.split('/').pop()==='office.html';
 function clear(){if(stopPref)stopPref();stopPref=null;clearInterval(timer);timer=null;for(const f of alertOff.splice(0))f();uid='';hidden=true;allowed=false;last=0;setup=false}
 function beat(){if(!uid||!allowed||hidden||document.hidden||Date.now()-last<110000)return;last=Date.now();const u=uid;setDoc(doc(db,'office_presence',u),{lastSeen:serverTimestamp()}).catch(()=>{})}
 const stop=onAuthStateChanged(auth,user=>{clear();setAlertUser(user,db);const e=++epoch;if(!user)return;uid=user.uid;
  stopPref=onSnapshot(doc(db,'office_prefs',uid),s=>{if(e!==epoch)return;allowed=true;const pref=s.exists()?s.data():{},prev=hidden;hidden=pref.hidePresence===true;updateAlertPrefs(pref);if(prev&&!hidden)last=0;beat();if(!timer)timer=setInterval(beat,30000);
   if(!setup){setup=true;startPermissionOffer();
    // The office page already has these listeners; do not duplicate them.
    if(!officePage){const map=x=>x.docs.map(d=>({id:d.id,...d.data()}));
     alertOff.push(onSnapshot(query(collection(db,'office_chats'),where('members','array-contains',uid)),x=>{if(e===epoch)observeChatSummaries(map(x))},()=>{}));
     alertOff.push(onSnapshot(query(collection(db,'office_tasks'),where('assigneeUid','==',uid),orderBy('dueAt','desc'),limit(100)),x=>{if(e===epoch)observeOfficeTasks(map(x))},()=>{}))
    }
   }
  },()=>{allowed=false;clearInterval(timer);timer=null;for(const f of alertOff.splice(0))f();setAlertUser(null,db)});
 });
 const vis=()=>{if(!document.hidden)beat()};document.addEventListener('visibilitychange',vis);
 return ()=>{++epoch;stop();clear();setAlertUser(null,db);document.removeEventListener('visibilitychange',vis)}
}
