/* LT Склад — общая логика «Обед» для index.html и sewing.html.
   Меню хранится в Firestore: lunch_menu/{YYYY-MM-DD}, лайки: lunch_menu/{день}/votes/{uid}. */
(function(){
'use strict';
var TZ='Asia/Tashkent',
    CUT=13*60+30,          // до 13:30 показываем меню на сегодня, после 13:30 — на завтра
    SKIP_DOW=[0],          // воскресенье — выходной: повару о нём не напоминаем
    NEED_DAYS=2;           // сколько ближайших рабочих дней должно быть заполнено
var fmt=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function parts(ms){var o={};fmt.formatToParts(new Date(ms==null?Date.now():ms)).forEach(function(p){o[p.type]=p.value});return o}
function pad(n){return String(n).padStart(2,'0')}
function today(ms){var p=parts(ms);return p.year+'-'+p.month+'-'+p.day}
function addDays(ymd,n){var a=ymd.split('-').map(Number),t=new Date(Date.UTC(a[0],a[1]-1,a[2]+n));return t.getUTCFullYear()+'-'+pad(t.getUTCMonth()+1)+'-'+pad(t.getUTCDate())}
function dow(ymd){var a=ymd.split('-').map(Number);return new Date(Date.UTC(a[0],a[1]-1,a[2])).getUTCDay()}
/* какой день показывать сейчас */
function target(ms){var p=parts(ms),td=p.year+'-'+p.month+'-'+p.day,mins=(+p.hour)*60+(+p.minute);
  return mins<CUT?{day:td,isToday:true}:{day:addDays(td,1),isToday:false}}
var WD={ru:['вс','пн','вт','ср','чт','пт','сб'],uz:['yak','dush','sesh','chor','pay','jum','shan']},
    MO={ru:['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'],
        uz:['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr']};
function label(ymd,lang){var l=lang==='uz'?'uz':'ru',a=ymd.split('-').map(Number);
  return l==='uz'?WD.uz[dow(ymd)]+', '+a[2]+'-'+MO.uz[a[1]-1]:WD.ru[dow(ymd)]+', '+a[2]+' '+MO.ru[a[1]-1]}
/* текст из поля ввода: без лишних пробелов и переводов строк, до 80 знаков */
function clean(s){return String(s==null?'':s).replace(/[\u0000-\u001f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,80)}
/* ближайшие рабочие дни, на которые повар ещё не внёс меню (menu: {день:{dish}}) */
function missing(menu,ms){var d=target(ms).day,out=[],need=0,guard=0;
  while(need<NEED_DAYS&&guard++<14){if(SKIP_DOW.indexOf(dow(d))<0){need++;var m=menu&&menu[d];if(!m||!m.dish)out.push(d)}d=addDays(d,1)}
  return out}
window.LUNCH={TZ:TZ,CUT_TXT:'13:30',parts:parts,today:today,addDays:addDays,dow:dow,target:target,label:label,clean:clean,missing:missing,SKIP_DOW:SKIP_DOW};
})();
