const admin = require('firebase-admin');
admin.initializeApp({credential:admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))});
const db=admin.firestore();
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const mo=today.slice(0,7);
const prev=new Date(Date.UTC(+mo.slice(0,4),+mo.slice(5)-2,1)).toISOString().slice(0,7);
const ms=t=>t?.toMillis?t.toMillis():typeof t==='number'?t:0;
(async()=>{
 const profs=(await db.collection('hr_sew_profiles').get()).docs.map(d=>({...d.data(),id:d.id})).filter(p=>p.active!==false&&!p.replacedBy&&p.noRating!==true);
 const byId=new Map(profs.map(p=>[p.id,p])),byStaff=new Map(profs.filter(p=>p.staffId).map(p=>[p.staffId,p]));
 const nb=new Set();
 for(const doc of (await db.collection('hr_sew_days').get()).docs){const d=doc.data();for(const [day,mark] of Object.entries(d.marks||{}))if(mark==='НБ')nb.add(`${d.uid}|${d.month}-${String(day).padStart(2,'0')}`)}
 const stats=new Map();
 for(const doc of (await db.collection('hr_qr_events').get()).docs){const e=doc.data();if(e.n!==1||typeof e.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(e.day)||e.day>today)continue;const p=byId.get(e.uid)||byStaff.get(e.staffId);if(!p||nb.has(`${p.id}|${e.day}`))continue;const days=stats.get(p.id)||new Map();stats.set(p.id,days);const time=ms(e.ts),old=days.get(e.day);if(!days.has(e.day)||time&&(!old||time<old))days.set(e.day,time)}
 const batch=db.batch();
 for(const period of [mo,prev,'all']){const items=[];for(const p of profs){const days=[...(stats.get(p.id)||new Map())].filter(([day])=>period==='all'||day.startsWith(period+'-'));if(!days.length)continue;const times=days.map(([,v])=>v).filter(Boolean).map(v=>{const d=new Date(v+5*3600e3);return d.getUTCHours()*60+d.getUTCMinutes()});items.push({uid:p.id,name:String(p.name||'').trim(),days:days.length,avg:times.length?Math.round(times.reduce((a,b)=>a+b,0)/times.length):0})}items.sort((a,b)=>b.days-a.days||(a.avg||9999)-(b.avg||9999)||a.name.localeCompare(b.name,'ru')||a.uid.localeCompare(b.uid));batch.set(db.collection('hr_sew_rating').doc(period),{mo:period,upd:Date.now(),total:items.length,items});console.log(period,items.length)}
 await batch.commit();
})().catch(e=>{console.error(e);process.exit(1)});
