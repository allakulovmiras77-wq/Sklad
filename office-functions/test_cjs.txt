'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),C=require('./core.cjs'),crypto=require('node:crypto');
const DEL=Symbol('delete');const docs=new Map();let n=0;const pushes=[],removedFiles=[],copiedFiles=[];let failCleanup=false;
const clone=v=>structuredClone(v);
function get(path){return docs.get(path)}
function write(path,data,merge=false){const x=merge?{...get(path)}:{};for(const [k,v] of Object.entries(data)){if(v===DEL)delete x[k];else x[k]=clone(v)}docs.set(path,x)}
class Ref {constructor(path){this.path=path;this.id=path.split('/').at(-1)}async get(){return snap(this)}async set(v){write(this.path,v)}async delete(){docs.delete(this.path)}collection(n){return new Col(this.path+'/'+n)}}
function snap(r){return {id:r.id,ref:r,exists:docs.has(r.path),data:()=>get(r.path)&&clone(get(r.path))}}
class Col {constructor(path){this.path=path;this.filters=[];this.order=null;this.lim=10000}doc(id='a'+(++n)){return new Ref(this.path+'/'+id)}where(k,o,v){this.filters.push([k,o,v]);return this}orderBy(k,dir='asc'){this.order=[k,dir];return this}limit(l){this.lim=l;return this}async get(){let a=[...docs.keys()].filter(x=>x.startsWith(this.path+'/')&&x.split('/').length===this.path.split('/').length+1).map(x=>snap(new Ref(x))).filter(s=>this.filters.every(([k,o,v])=>o==='<='?s.data()[k]<=v:o==='=='?s.data()[k]===v:true));if(this.order)a.sort((a,b)=>(a.data()[this.order[0]]-b.data()[this.order[0]])*(this.order[1]==='desc'?-1:1));return {docs:a.slice(0,this.lim)}}}
const db={doc:p=>new Ref(p),collection:p=>new Col(p),getAll:(...r)=>Promise.all(r.map(x=>x.get())),batch:()=>{const ops=[];return {set:(r,v)=>ops.push(()=>r.set(v)),commit:()=>Promise.all(ops.map(f=>f()))}},runTransaction:async fn=>{const ops=[],tx={get:r=>r.get(),set:(r,v)=>ops.push(()=>r.set(v)),update:(r,v)=>ops.push(()=>write(r.path,v,true)),delete:r=>ops.push(()=>r.delete())};const result=await fn(tx);await Promise.all(ops.map(f=>f()));return result}};
const authUsers={owner:{uid:'owner',email:C.OWNER},anna:{uid:'anna',email:'anna@test.com'},bob:{uid:'bob',email:'bob@test.com'},carol:{uid:'carol',email:'carol@test.com'},blocked:{uid:'blocked',email:'blocked@test.com'},sew:{uid:'sew',email:'sew@test.com'}};
const auth={getUser:async u=>{if(!authUsers[u])throw Error('missing');return authUsers[u]},getUsers:async ids=>({users:ids.map(x=>authUsers[x.uid]).filter(Boolean)}),getUserByEmail:async e=>Object.values(authUsers).find(x=>x.email===e)};
for(const u of Object.keys(authUsers))write('users/'+u,{name:u,blocked:u==='blocked'});write('hr_sew_profiles/sew',{main:false});
let now=Date.parse('2026-12-18T08:00:00+05:00');
const MockDate=class extends Date{static now(){return now}};
class HttpsError extends Error{constructor(code,msg){super(msg);this.code=code}}
const mod={exports:{}};
function req(name){
 if(name==='firebase-admin/app')return {initializeApp(){}};
 if(name==='firebase-admin/firestore')return {getFirestore:()=>db,FieldValue:{delete:()=>DEL}};
 if(name==='firebase-admin/auth')return {getAuth:()=>auth};
 if(name==='firebase-admin/storage')return {getStorage:()=>({bucket:()=>({file:path=>({getMetadata:async()=>[{size:'1000',contentType:path.endsWith('photo')?'image/jpeg':'application/pdf'}],path,copy:async dest=>{copiedFiles.push([path,dest.path])},delete:async()=>{if(failCleanup)throw Error('Temporary storage error');removedFiles.push(path)}})})})};
 if(name==='firebase-functions/v2/https')return {onCall:(o,f)=>f,HttpsError};
 if(name==='firebase-functions/v2/scheduler')return {onSchedule:(o,f)=>f};
 if(name==='firebase-functions/v2/firestore')return {onDocumentCreated:(o,f)=>f};
 if(name==='firebase-functions/params')return {defineSecret:()=>({value:()=>'key'})};
 if(name==='web-push')return {setVapidDetails(){},sendNotification:async(sub,m)=>{pushes.push(JSON.parse(m))}};
 if(name==='./core.cjs')return C;
 return require(name)
}
vm.runInNewContext(fs.readFileSync(__dirname+'/index.js','utf8'),{require:req,exports:mod.exports,module:mod,console,Date:MockDate,URL,Promise,Map,Set,JSON});
const run=(uid,action,data={})=>mod.exports.officeAction({auth:{uid,token:{email:authUsers[uid].email}},data:{action,...data}});
(async()=>{
 const dir=await run('anna','directory');assert.equal(dir.people.length,4);assert(!dir.people.some(p=>p.uid==='blocked'||p.uid==='sew'));
 await assert.rejects(run('sew','directory'),e=>e.code==='permission-denied');
 const due=now+60000;
 const task=(await run('anna','createTask',{title:'Проверка',description:'Табель',dueAt:due,repeat:'daily',assignees:['anna','bob']})).ids;
 assert.equal(task.length,2);await assert.rejects(run('bob','task',{taskId:task[0],operation:'complete'}));await run('anna','task',{taskId:task[0],operation:'complete'});
 write('office_push/bob/devices/device',{sub:{endpoint:'https://fcm.googleapis.com/fcm/send/xxx',keys:{p256dh:'x',auth:'y'}}});
 now=due-1000;await mod.exports.officeTaskReminder();assert.equal(pushes.length,0);
 now=due+100;await mod.exports.officeTaskReminder();assert.equal(pushes.length,1);assert.equal(pushes[0].kind,'office-task');
 await mod.exports.officeTaskReminder();assert.equal(pushes.length,1);
 now+=30*60000;await mod.exports.officeTaskReminder();assert.equal(pushes.length,2);
 await run('bob','task',{taskId:task[1],operation:'complete'});now+=30*60000;await mod.exports.officeTaskReminder();assert.equal(pushes.length,2);
 const tomorrow=C.nextStart(due+C.DAY);now=tomorrow+1000;await mod.exports.officeTaskReminder();const all=await db.collection('office_tasks').get();assert.equal(all.docs.length,4);await mod.exports.officeTaskReminder();assert.equal((await db.collection('office_tasks').get()).docs.length,4);
 const dm1=await run('anna','newChat',{kind:'direct',other:'bob'}),dm2=await run('bob','newChat',{kind:'direct',other:'anna'});assert.equal(dm1.chatId,dm2.chatId);
 const g=(await run('anna','newChat',{kind:'group',title:'Отгрузка',description:'',members:['bob','carol']})).chatId;const doc=()=>get('office_chats/'+g);
 await assert.rejects(run('bob','manageChat',{chatId:g,operation:'remove',target:'carol'}),e=>e.code==='permission-denied');
 await run('anna','manageChat',{chatId:g,operation:'role',target:'bob',rights:['remove','appoint']});
 await assert.rejects(run('bob','manageChat',{chatId:g,operation:'role',target:'carol',rights:['edit']}));
 await run('bob','manageChat',{chatId:g,operation:'remove',target:'carol'});assert(!doc().members.includes('carol'));
 await assert.rejects(run('carol','sendMessage',{chatId:g,messageId:'one',text:'test',attachments:[]}),e=>e.code==='permission-denied');
 await run('anna','sendMessage',{chatId:g,messageId:'two',text:'Фото',attachments:[{path:'office_media/'+g+'/anna/two/photo',name:'photo.jpg',thumb:''}]});
 await run('anna','sendMessage',{chatId:g,messageId:'two',text:'Фото',attachments:[{path:'office_media/'+g+'/anna/two/photo',name:'photo.jpg',thumb:''}]});
 assert.equal((await db.collection('office_chats/'+g+'/messages').get()).docs.length,1);
 await run('anna','manageChat',{chatId:g,operation:'pin',messageId:'two'});assert.equal(doc().pinnedId,'two');
 await assert.rejects(run('anna','sendMessage',{chatId:g,messageId:'bad',text:'',attachments:[{path:'office_media/'+g+'/bob/bad/photo',name:'p.jpg'}]}));
 await assert.rejects(run('anna','newChat',{kind:'group',title:'No',members:['blocked']}));
 assert.equal(C.maxSize('video'),30*1024*1024);assert.equal(C.maxSize('file'),25*1024*1024);
 // Message management and per-message read receipts, preserving previous data.
 const gm=mid=>'office_chats/'+g+'/messages/'+mid;
 const dm=dm1.chatId,dmsg=mid=>'office_chats/'+dm+'/messages/'+mid;
 await assert.rejects(run('bob','editMessage',{chatId:g,messageId:'two',text:'чужое'}),e=>e.code==='permission-denied');
 await assert.rejects(run('bob','deleteMessages',{chatId:g,messageIds:['two']}),e=>e.code==='permission-denied');
 await assert.rejects(run('bob','manageChat',{chatId:g,operation:'pin',messageId:'two'}),e=>e.code==='permission-denied');
 await run('anna','manageChat',{chatId:g,operation:'role',target:'bob',rights:['pin']});
 await run('bob','manageChat',{chatId:g,operation:'pin',messageId:'two'});
 // The author can edit captions, including an empty caption if attachments remain.
 await run('anna','editMessage',{chatId:g,messageId:'two',text:'Обновлённое фото'});
 assert.equal(get(gm('two')).text,'Обновлённое фото');assert.equal(doc().lastText,'Обновлённое фото');assert.equal(doc().pinnedText,'Обновлённое фото');assert.equal(get(gm('two')).editedAt,now);
 assert.equal((await run('anna','markRead',{chatId:g,messageIds:['two']})).count,0);
 write('office_prefs/bob',{anonymousGroupRead:true});
 assert.equal((await run('bob','markRead',{chatId:g,messageIds:['two']})).anonymous,true);assert.equal(get(gm('two')).readBy.bob,undefined);
 await assert.rejects(run('carol','markRead',{chatId:g,messageIds:['two']}),e=>e.code==='permission-denied');
 write('office_prefs/bob',{anonymousGroupRead:false});
 assert.equal((await run('bob','markRead',{chatId:g,messageIds:['two']})).count,1);
 const firstRead=get(gm('two')).readBy.bob;now+=1000;
 assert.equal((await run('bob','markRead',{chatId:g,messageIds:['two']})).count,0);assert.equal(get(gm('two')).readBy.bob,firstRead);
 // Forward the album to a separate private conversation: files are independently copied.
 await run('bob','forwardMessage',{sourceChatId:g,sourceMessageId:'two',chatId:dm,messageId:'forward1'});
 const forwarded=get(dmsg('forward1'));assert.equal(forwarded.forwardedFrom,'anna');assert.equal(forwarded.text,'Обновлённое фото');
 assert.equal(copiedFiles.length,1);assert.equal(copiedFiles[0][0],get(gm('two')).attachments[0].path);assert.equal(copiedFiles[0][1],forwarded.attachments[0].path);assert.notEqual(copiedFiles[0][0],copiedFiles[0][1]);
 await run('bob','forwardMessage',{sourceChatId:g,sourceMessageId:'two',chatId:dm,messageId:'forward1'});assert.equal(copiedFiles.length,1);
 await assert.rejects(run('carol','forwardMessage',{sourceChatId:g,sourceMessageId:'two',chatId:dm,messageId:'forbidden'}),e=>e.code==='permission-denied');
 write('office_prefs/anna',{anonymousGroupRead:true});
 assert.equal((await run('anna','markRead',{chatId:dm,messageIds:['forward1']})).count,1);
 // Mixed selections fail atomically, even for an admin.
 await run('bob','sendMessage',{chatId:g,messageId:'bob1',text:'Моё',attachments:[]});now+=1000;
 await assert.rejects(run('bob','deleteMessages',{chatId:g,messageIds:['bob1','two']}),e=>e.code==='permission-denied');
 assert(get(gm('two'))&&get(gm('bob1')));
 // Bulk deletion affects only the caller's messages; last/pin metadata are repaired.
 for(let i=0;i<24;i++){now+=1000;await run('bob','sendMessage',{chatId:g,messageId:'bulk'+i,text:'Сообщение '+i,attachments:[]})}
 let result=await run('bob','deleteMessages',{chatId:g,allOwn:true});
 assert.equal(result.count,20);assert.equal(result.more,true);result=await run('bob','deleteMessages',{chatId:g,allOwn:true});
 assert.equal(result.count,5);assert.equal(result.more,false);assert.equal(get(gm('bob1')),undefined);assert(get(gm('two')));assert.equal(doc().lastMessageId,'two');
 await run('anna','deleteMessages',{chatId:g,messageIds:['two']});assert.equal(get(gm('two')),undefined);assert.equal(doc().pinnedId,'');assert.equal(doc().lastMessageId,'');assert.equal(doc().lastText,'');
 assert(removedFiles.includes(copiedFiles[0][0]));assert(!removedFiles.includes(copiedFiles[0][1]));assert(get(dmsg('forward1')));
 await assert.rejects(run('anna','forwardMessage',{sourceChatId:g,sourceMessageId:'two',chatId:dm,messageId:'gone'}));
 // A storage outage must not resurrect deleted messages or lose the cleanup job.
 failCleanup=true;const cleanup=await run('bob','deleteMessages',{chatId:dm,messageIds:['forward1']});
 assert.equal(cleanup.count,1);assert.equal(cleanup.cleanupPending,1);assert(!get(dmsg('forward1')));
 const jobs=(await db.collection('office_media_cleanup').get()).docs;assert.equal(jobs.length,1);
 await assert.rejects(mod.exports.officeMediaCleanup({params:{jobId:jobs[0].id}}));
 failCleanup=false;await mod.exports.officeMediaCleanup({params:{jobId:jobs[0].id}});
 assert.equal((await db.collection('office_media_cleanup').get()).docs.length,0);assert(removedFiles.includes(copiedFiles[0][1]));

 console.log('PASS: read time, anonymous group reading, direct reads, author-only edit/delete, admin pin, independent forwarding, atomic selection permission, bulk deletion and preview repair.');
 console.log('PASS: office authorization, per-person tasks, first reminder/repeat/completion, recurring tasks, direct dedup, group permissions, attachment ownership, message idempotence, pin.');
})().catch(e=>{console.error(e);process.exit(1)});
