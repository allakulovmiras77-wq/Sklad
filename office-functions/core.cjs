'use strict';
const DAY=86400000, MINUTE=60000, OFFSET=5*60*MINUTE;
const RIGHTS=['invite','remove','edit','appoint','pin'];
const OWNER='lidertekstil10@gmail.com';
const SEW_BOTH=['lidertekstil6@gmail.com','lidertekstil7@gmail.com'];
const clampList=(v,max=50)=>Array.isArray(v)?[...new Set(v)].slice(0,max):[];
const nextStart=due=>Math.floor((due+OFFSET)/DAY)*DAY-OFFSET;
const interval=repeat=>repeat==='daily'?DAY:repeat==='weekly'?7*DAY:0;
const isOffice=(email,u,sew,msk,cut,dir)=>String(email).toLowerCase()===OWNER||!!u&&!u.blocked&&(!sew||SEW_BOTH.includes(String(email).toLowerCase())||sew.main===true)&&!msk&&!cut&&(!dir||dir.only===false);
const can=(chat,uid,right)=>chat.kind==='group'&&(chat.ownerUid===uid||(chat.admins?.[uid]||[]).includes(right));
const mimeKind=mime=>/^image\/(jpeg|png|webp|gif|avif|bmp|heic|heif)$/i.test(mime)?'image':/^video\//i.test(mime)?'video':/^audio\//i.test(mime)?'audio':'file';
const maxSize=kind=>(kind==='image'||kind==='video'?30:25)*1024*1024;
const dueValid=(due,now)=>Number.isSafeInteger(due)&&due>=now-60000&&due<=now+366*DAY;
const safeId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);
const timeMs=v=>typeof v==='number'&&Number.isFinite(v)?v:0;
function taskNext(task,now){return task.status==='open'&&timeMs(task.nextReminderAt)>0&&task.nextReminderAt<=now?now+30*MINUTE:null}
module.exports={DAY,MINUTE,OFFSET,RIGHTS,OWNER,SEW_BOTH,clampList,nextStart,interval,isOffice,can,mimeKind,maxSize,dueValid,safeId,taskNext};
