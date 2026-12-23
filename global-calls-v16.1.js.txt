import {initConference,disconnectConference} from './team-conference.js?v=16.1';
// Shared incoming-call listener. Uses the current panel's authenticated Firebase app.
import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {doc,collection,onSnapshot,getDoc} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js';
import {initCalls,disconnectCalls,refreshCallInbox,callBusy} from './team-calls.js?v=16';
import {setLanguage} from './team-i18n.js?v=14.5';
let started=false;
export function startGlobalCalls(auth,db){
 if(started)return;started=true;
 const cw=document.createElement('link');cw.rel='stylesheet';cw.href='./global-calls.css?v=15';document.head.append(cw);const confStyle=document.createElement('link');confStyle.rel='stylesheet';confStyle.href='./team-conference.css?v=16';document.head.append(confStyle);
 const fn=httpsCallable(getFunctions(auth.app,'us-central1'),'hubAction',{timeout:30000});
 const action=async(action,payload={})=>(await fn({action,...payload})).data;
 let epoch=0,me=null,ready=false,busy=false,timer=null;
 const notify=text=>{const n=document.createElement('div');n.className='lt-call-notice';n.setAttribute('role','status');n.textContent=text;document.body.append(n);setTimeout(()=>n.remove(),4500)};
 async function beat(){
  if(!me||busy)return;busy=true;const e=epoch;
  try{const r=await action('beat');if(e!==epoch)return;
   if(!ready){setLanguage(r.me.prefs?.language||'ru');
    initConference({uid:me.uid,db,action,notify,canStart:()=>true});
    initCalls({uid:me.uid,action,notify,name:id=>id,canStart:()=>true,
     watchInbox:(u,cb,fail)=>onSnapshot(doc(db,'hub_call_inbox',u),s=>cb(s.exists()?s.data():null),fail),
     watchCall:(id,cb,fail)=>onSnapshot(doc(db,'hub_calls',id),s=>cb(s.exists()?s.data():null),fail),
     watchIce:(id,cb,fail)=>onSnapshot(collection(db,'hub_calls',id,'ice'),s=>cb(s.docs.map(x=>({id:x.id,...x.data()}))),fail),
     getCall:async id=>{const s=await getDoc(doc(db,'hub_calls',id));return s.exists()?s.data():null}});
    ready=true;
   }else refreshCallInbox();
  }catch(err){if(epoch===e&&/permission-denied|unauthenticated/.test(String(err?.code))){disconnectConference();disconnectCalls();ready=false}}
  finally{busy=false;if(e!==epoch&&me)beat()}
 }
 onAuthStateChanged(auth,u=>{epoch++;clearInterval(timer);disconnectConference();disconnectCalls();me=u;ready=false;if(u){beat();timer=setInterval(beat,60000)}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)beat()});
 navigator.serviceWorker?.addEventListener('message',e=>{const p=e.data?.payload;if(e.data?.type==='OFFICE_PUSH'&&p?.recipientUid===me?.uid&&String(p.eventId).startsWith('call:'))beat()});
}
