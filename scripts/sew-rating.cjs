const norm=c=>c==='П'?'Б':c==='В'?'':c||'';
const date=(mo,d)=>new Date(Date.UTC(+mo.slice(0,4),+mo.slice(5)-1,d)).toISOString().slice(0,10);
function calculate(staff,profiles,raw,sew,today){
 const months=new Map(Object.entries(raw).map(([m,a])=>[m,structuredClone(a.marks||{})]));
 // Same overlay as index.html sewMerge: sewing marks override accounting marks.
 for(const x of sew){if(!x.staffId||!x.marks||!/^\d{4}-\d{2}$/.test(x.month))continue;if(!months.has(x.month))months.set(x.month,{});const a=months.get(x.month);a[x.staffId]={...a[x.staffId],...x.marks};}
 const cur=today.slice(0,7),prev=date(cur,0).slice(0,7);
 const mark=(id,day)=>norm(months.get(day.slice(0,7))?.[id]?.[day.slice(8)]);
 const people=staff.filter(e=>e.active!==false&&(e.grp||'wh')==='wh').map(e=>{const p=profiles.find(p=>p.staffId===e.id&&p.active!==false&&!p.replacedBy);return {...e,uid:p?.id||'',excluded:p?.noRating===true}}).filter(e=>!e.excluded);
 const periods=[...new Set([...months.keys(),cur,prev])].filter(m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m)&&m<=cur);
 const scores=people.map(e=>{const totals={};for(const mo of periods){let n=0;const end=+date(date(mo,32).slice(0,7),0).slice(8);for(let d=1;d<=end;d++){const day=date(mo,d);if(day>today)break;let c=mark(e.id,day);if(!c&&e.type!=='day'&&e.grp!=='office'&&new Date(day+'T00:00:00Z').getUTCDay()===0){let sum=0;for(let b=1;b<=6;b++){const v=mark(e.id,date(mo,d-b));sum+=v==='Б'?1:v==='ПД'?.5:0;}if(sum>=4.5)c='Б';}n+=c==='Б'?1:c==='ПД'?.5:0;}totals[mo]=n;}return {uid:e.uid,staffId:e.id,name:String(e.name||'').trim(),totals};});
 return Object.fromEntries([cur,prev,'all'].map(m=>[m,scores.map(({totals,...e})=>({...e,days:m==='all'?Object.values(totals).reduce((a,b)=>a+b,0):totals[m]||0})).sort((a,b)=>b.days-a.days||a.name.localeCompare(b.name,'ru')||a.staffId.localeCompare(b.staffId))]));
}
// Movement compares actual leaderboard positions, using the same accounting source.
// Current and all-time: through yesterday. Last month: against the preceding completed month.
// A missing baseline is not a zero movement. New hires never receive a fictitious previous rank.
function calculateWithTrends(staff,profiles,raw,sew,today){
 const cur=today.slice(0,7),prev=date(cur,0).slice(0,7),yesterday=date(cur,+today.slice(8)-1),olderEnd=date(prev,0),older=olderEnd.slice(0,7);
 const result=calculate(staff,profiles,raw,sew,today);
 const eligibleAt=day=>staff.filter(e=>!/^\d{4}-\d{2}-\d{2}$/.test(e.hired||'')||e.hired<=day);
 const daily=calculate(eligibleAt(yesterday),profiles,raw,sew,yesterday);
 const olderResult=calculate(eligibleAt(olderEnd),profiles,raw,sew,olderEnd);
 return Object.fromEntries(Object.entries(result).map(([mo,items])=>{
  const monthly=mo===prev,baseline=monthly?olderResult[older]:mo==='all'?daily.all:yesterday.slice(0,7)===cur?daily[cur]:null;
  // If the prior period has no recorded attendance, its alphabetic order is not a meaningful rank.
  const previous=new Map(items.some(x=>x.days>0)&&Array.isArray(baseline)&&baseline.some(x=>x.days>0)?baseline.map((x,i)=>[x.staffId,i+1]):[]);
  const ranked=items.map((x,i)=>{
   const prior=previous.get(x.staffId)??null;
   return {...x,rank:i+1,previousRank:prior,trend:prior===null?null:prior-(i+1)};
  });
  return [mo,{items:ranked,comparisonType:monthly?'month':'day',comparisonDate:monthly?olderEnd:yesterday,trendVersion:1}];
 }));
}
module.exports={calculate,calculateWithTrends};
if(require.main===module)(async()=>{const admin=require('firebase-admin');admin.initializeApp({credential:admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))});const db=admin.firestore();const read=async c=>(await db.collection(c).get()).docs.map(d=>({...d.data(),id:d.id}));const [staff,profiles,att,sew]=await Promise.all(['hr_staff','hr_sew_profiles','hr_att','hr_sew_days'].map(read));const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());const result=calculateWithTrends(staff,profiles,Object.fromEntries(att.map(x=>[x.id,x])),sew,today);const batch=db.batch();for(const [mo,report] of Object.entries(result)){batch.set(db.collection('hr_sew_rating').doc(mo),{mo,...report,total:report.items.length,upd:Date.now(),source:'accounting-v2'});console.log(mo,report.items.length);}await batch.commit();})().catch(e=>{console.error(e);process.exit(1)});
