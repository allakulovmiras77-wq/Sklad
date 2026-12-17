import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {doc,onSnapshot,setDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
// No location data or hidden presence timestamps are stored. One heartbeat every two minutes.
export function startOfficePresence(auth,db){
 let stopPref=null,timer=null,uid='',hidden=true,allowed=false,last=0,epoch=0;
 function clear(){if(stopPref)stopPref();stopPref=null;clearInterval(timer);timer=null;uid='';hidden=true;allowed=false;last=0}
 function beat(){if(!uid||!allowed||hidden||document.hidden||Date.now()-last<110000)return;last=Date.now();const u=uid;setDoc(doc(db,'office_presence',u),{lastSeen:serverTimestamp()}).catch(()=>{})}
 const stop=onAuthStateChanged(auth,user=>{clear();const e=++epoch;if(!user)return;uid=user.uid;
  stopPref=onSnapshot(doc(db,'office_prefs',uid),s=>{if(e!==epoch)return;allowed=true;const prev=hidden;hidden=s.exists()&&s.data().hidePresence===true;if(prev&&!hidden)last=0;beat();if(!timer)timer=setInterval(beat,30000)},()=>{allowed=false;clearInterval(timer);timer=null});
 });
 const vis=()=>{if(!document.hidden)beat()};document.addEventListener('visibilitychange',vis);
 return ()=>{++epoch;stop();clear();document.removeEventListener('visibilitychange',vis)}
}
