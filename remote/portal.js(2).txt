import {auth,onAuthStateChanged,mainPath} from '../hub-common.js?v=14.5';
import {LT_REMOTE_RELAY_URL} from './lt-remote-config.js?v=3';

const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const from=query.get('from');
$('back').href=from==='moscow'?'../moscow.html':from==='team'?'../team.html'+(query.get('teamFrom')==='moscow'?'?from=moscow':''):'../'+mainPath();

function configuredOrigin(value){
 if(typeof value!=='string'||!value.trim())return '';
 try{
  const u=new URL(value.trim());
  if(u.protocol!=='https:'||!u.hostname.endsWith('.run.app')||u.port||u.username||u.password||u.search||u.hash||u.pathname!=='/')return '';
  return u.origin;
 }catch{return ''}
}
const relayOrigin=configuredOrigin(LT_REMOTE_RELAY_URL);
let user=null,child=null,issued=false,busy=false,popupTimer=0;
const notice=t=>{$('notice').textContent=t};
function ready(){
 $('connect').disabled=!relayOrigin||!user||busy;
}
onAuthStateChanged(auth,u=>{
 if(user?.uid&&user.uid!==u?.uid){try{if(child&&!child.closed)child.close()}catch{}child=null;issued=false;busy=false;}
 user=u;
 $('identity').textContent=u?(u.email||'Сотрудник LT'):'Войдите в свою учётную запись LT и откройте этот раздел снова.';
 $('auth-state').textContent=u?'Выполнен вход':'Нет входа';
 $('auth-state').classList.toggle('ready',!!u);
 $('account-data').hidden=!u;$('uid').value=u?.uid||'';
 if(!relayOrigin)notice('Сервер LT Remote ещё не настроен. Владелец должен указать точный HTTPS URL своего Cloud Run в файле lt-remote-config.js.');
 else if(!user)notice('Авторизуйтесь в основной программе.');
 else if(!child||child.closed)notice('Сервер настроен: '+relayOrigin+'. Право оператора проверяется сервером.');
 ready();
},()=>{user=null;ready();notice('Не удалось проверить учётную запись. Перезагрузите страницу.');});

$('copy-uid').onclick=async()=>{if(!user)return;try{await navigator.clipboard.writeText(user.uid);$('copy-uid').textContent='Скопировано';setTimeout(()=>$('copy-uid').textContent='Копировать',1500)}catch{$('uid').focus();$('uid').select();notice('Выделен UID. Скопируйте его вручную.')}};
$('connect').onclick=()=>{
 if(!auth.currentUser||!relayOrigin)return;
 if(child&&!child.closed){child.focus();return}
 issued=false;busy=false;
 // Explicit user click. The URL is pinned in the owner's repository, never user-supplied.
 child=window.open(relayOrigin+'/','_blank');
 if(!child){notice('Браузер заблокировал новое окно. Разрешите открытие окна для LT СКЛАД.');return}
 notice('Открыто окно LT Remote. Не закрывайте эту страницу до авторизации.');
 clearTimeout(popupTimer);
 popupTimer=setTimeout(()=>{if(child&&!child.closed&&!issued)notice('Проверьте, что Cloud Run обновлён до V0.3 и открыто правильное окно. Попробуйте закрыть окно и открыть заново.')},16000);
};
window.addEventListener('message',async e=>{
 if(!relayOrigin||e.origin!==relayOrigin||!child||e.source!==child||issued||busy)return;
 const d=e.data;
 if(d?.type!=='LT_REMOTE_READY_V2'||typeof d.nonce!=='string'||!/^[a-f0-9-]{36}$/i.test(d.nonce))return;
 const signed=auth.currentUser,opened=child;
 if(!signed||signed.uid!==user?.uid)return;
 busy=true;ready();
 try{
  const token=await signed.getIdToken(true);
  if(auth.currentUser?.uid!==signed.uid||opened!==child||opened.closed)return;
  // Only the exact window we opened and the exact configured owner-controlled origin.
  opened.postMessage({type:'LT_REMOTE_AUTH_V2',nonce:d.nonce,token},relayOrigin);
  issued=true;clearTimeout(popupTimer);
  notice('Учётная запись передана защищённому окну. Завершайте сеанс на удалённом компьютере или в окне LT Remote.');
 }catch{notice('Не удалось подтвердить вход. Повторно войдите в LT СКЛАД.')}
 finally{busy=false;ready()}
});
ready();
