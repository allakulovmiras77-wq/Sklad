// LT Media — browser-based attachment workspace. No automatic access to device library.
const MB=1048576;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=(d,q)=>d.querySelector(q);
const button=(a,s,cls='')=>'<button type="button" class="'+cls+'" data-m="'+a+'">'+s+'</button>';
const wait=(el,event)=>new Promise((res,rej)=>{const t=setTimeout(()=>reject(),8000);function done(){clearTimeout(t);el.removeEventListener(event,done);el.removeEventListener('error',reject);res()}function reject(){clearTimeout(t);el.removeEventListener(event,done);el.removeEventListener('error',reject);rej(Error('Не удалось открыть медиа'))}el.addEventListener(event,done,{once:true});el.addEventListener('error',reject,{once:true})});
const blob=(c,q=.88)=>new Promise(r=>c.toBlob(r,'image/jpeg',q));
const urlOf=f=>URL.createObjectURL(f);
const imgFrom=async f=>{const u=urlOf(f),im=new Image();try{im.src=u;await im.decode();return im}finally{URL.revokeObjectURL(u)}};
const videoFrom=async f=>{const u=urlOf(f),v=document.createElement('video');try{v.muted=true;v.playsInline=true;v.preload='auto';const ready=wait(v,'loadeddata');v.src=u;await ready;return {v,close:()=>{v.pause();v.removeAttribute('src');v.load();URL.revokeObjectURL(u)}}}catch(e){URL.revokeObjectURL(u);throw e}};
// A later frame is often more informative than a black opening frame.
async function previewFrame(video){
 const target=Math.min(.4,video.duration*.15);
 if(!Number.isFinite(target)||target<=.025||!video.seekable?.length||video.seekable.end(0)<target)return;
 await new Promise(resolve=>{
  let timer;
  const done=()=>{clearTimeout(timer);video.removeEventListener('seeked',done);video.removeEventListener('error',done);resolve()};
  video.addEventListener('seeked',done,{once:true});video.addEventListener('error',done,{once:true});
  timer=setTimeout(done,1200);
  try{video.currentTime=target}catch{done()}
 });
}
export async function makePreview(file){
 if(!/^(image|video)\//.test(file.type))return {};
 let media,release=()=>{},duration;
 try{if(file.type.startsWith('video/')){const x=await videoFrom(file);media=x.v;release=x.close;duration=Number.isFinite(media.duration)?media.duration:undefined;await previewFrame(media)}else media=await imgFrom(file);
 const w=media.videoWidth||media.naturalWidth,h=media.videoHeight||media.naturalHeight;if(!w||!h)return {};
 const c=document.createElement('canvas');let thumb='';
 for(const max of [480,360,280,200]){const k=Math.min(1,max/Math.max(w,h));c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));const ctx=c.getContext('2d');ctx.fillStyle='#152a30';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(media,0,0,c.width,c.height);
  for(const q of [.78,.65,.52,.4]){const encoded=c.toDataURL('image/jpeg',q);if(encoded.length<=24000){thumb=encoded;break}}
  if(thumb)break
 }
 return {thumb,...(duration===undefined?{}:{duration})}
 }catch{return {}}finally{release()}
}
let active=new Set();
export function closeMediaWorkspaces(){for(const f of [...active])f()}
function workspace(cls,resolve){
 const d=document.createElement('dialog');d.className='lt-media '+cls;document.body.append(d);let finished=false;const cleanup=[];
 function finish(v=null){if(finished)return;finished=true;active.delete(finish);for(const fn of cleanup.reverse())try{fn()}catch{};d.close();d.remove();resolve(v)}
 active.add(finish);d.addEventListener('cancel',e=>{e.preventDefault();finish()});d.addEventListener('close',()=>finish());d.showModal();
 return {d,finish,cleanup,alive:()=>!finished}
}
function header(s,back='close'){return '<header class="ltm-head">'+button(back,'‹ Назад')+'<strong>'+s+'</strong><span></span></header>'}
function message(d,s){const e=$(d,'.ltm-error');if(e)e.textContent=s}
export function openAttachments(max=5){
 return new Promise(resolve=>{
 const {d,finish,cleanup,alive}=workspace('ltm-sheet',resolve);let items=[],selection=[],tab='photo',full=false,caption='',dragY=0,previewStream=null,previewEpoch=0,previewBusy=false;
 const urls=new Map();
 function stopPreview(){previewEpoch++;previewBusy=false;previewStream?.getTracks().forEach(t=>t.stop());previewStream=null}
 const hidden=()=>{if(document.hidden)stopPreview();else if(alive())cameraPreview()};document.addEventListener('visibilitychange',hidden);cleanup.push(()=>document.removeEventListener('visibilitychange',hidden),stopPreview,()=>{for(const u of urls.values())URL.revokeObjectURL(u)});
 async function cameraPreview(){const v=$(d,'.ltm-camera-tile video');if(!v||!alive())return;if(previewStream){v.srcObject=previewStream;return}if(previewBusy)return;previewBusy=true;const k=++previewEpoch;try{const permission=await navigator.permissions?.query({name:'camera'});if(permission?.state!=='granted'||k!==previewEpoch||!alive())return;const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:320},height:{ideal:240}},audio:false});if(k!==previewEpoch||!alive()||!$(d,'.ltm-camera-tile video')){stream.getTracks().forEach(t=>t.stop());return}previewStream=stream;$(d,'.ltm-camera-tile video').srcObject=stream}catch{}finally{if(k===previewEpoch)previewBusy=false}}
 const getUrl=f=>{if(!urls.has(f))urls.set(f,urlOf(f));return urls.get(f)};
 function add(files){if(!alive())return;for(const f of files){if(items.length>=50){message(d,'До 50 файлов в галерее');break}const cap=/^(image|video)\//.test(f.type)?30:25;if(!f.size||f.size>cap*MB){message(d,'Пропущен слишком большой файл');continue}const i=items.push(f)-1;if(selection.length<max)selection.push(i)}render()}
 function render(){if(!alive())return;d.classList.toggle('expanded',full);const old=$(d,'textarea');if(old)caption=old.value;const tabs=[['photo','▧','Фото'],['video','▷','Видео'],['file','▤','Файл'],['music','♫','Музыка'],['geo','⌖','Геопозиция']];
 const filtered=items.map((f,i)=>({f,i})).filter(({f})=>tab==='photo'?f.type.startsWith('image/'):tab==='video'?f.type.startsWith('video/'):tab==='music'?f.type.startsWith('audio/'):!f.type.startsWith('image/')&&!f.type.startsWith('video/'));
 d.innerHTML='<div class="ltm-handle" data-m="expand"></div>'+header('Вложения · '+selection.length+'/'+max)+'<div class="ltm-source">'+button('browse','＋ Выбрать с устройства','ltm-primary')+button('expand',full?'Свернуть':'На весь экран')+'</div><div class="ltm-grid">'+(tab==='photo'||tab==='video'?'<button data-m="camera" class="ltm-camera-tile"><video autoplay muted playsinline aria-hidden="true"></video><span>◉</span><small>Камера</small></button>':'')+filtered.map(({f,i})=>'<div class="ltm-tile"><button data-m="preview:'+i+'" class="ltm-tile-open">'+(f.type.startsWith('image/')?'<img loading="lazy" alt="Фото" src="'+getUrl(f)+'">':f.type.startsWith('video/')?'<video muted playsinline preload="metadata" src="'+getUrl(f)+'"></video><span class="ltm-play">▶</span>':'<span class="ltm-filetile">'+(f.type.startsWith('audio/')?'♫':'▤')+'<small>'+esc(f.name)+'</small></span>')+'</button><button class="ltm-check '+(selection.includes(i)?'selected':'')+'" data-m="choose:'+i+'" aria-label="Выбрать">'+(selection.includes(i)?selection.indexOf(i)+1:'')+'</button></div>').join('')+'</div>'+(!filtered.length?'<p class="ltm-hint">Выберите файлы из системной галереи. Они появятся здесь.</p>':'')+'<div class="ltm-error" role="status"></div><textarea maxlength="3000" rows="1" placeholder="Подпись к сообщению">'+esc(caption)+'</textarea><div class="ltm-send">'+button('send','Отправить · '+selection.length,'ltm-primary')+'</div><nav class="ltm-tabs">'+tabs.map(([k,ic,l])=>button('tab:'+k,'<b>'+ic+'</b><span>'+l+'</span>',tab===k?'active':'')).join('')+'</nav><input hidden multiple type="file" accept="'+({photo:'image/*,video/*',video:'video/*',music:'audio/*',file:'*/*'}[tab]||'*/*')+'">';
 $(d,'input[type=file]').onchange=e=>add([...e.target.files]);$(d,'input[type=file]').oncancel=()=>cameraPreview();const handle=$(d,'.ltm-handle');handle.onpointerdown=e=>{dragY=e.clientY;handle.setPointerCapture(e.pointerId)};handle.onpointerup=e=>{if(Math.abs(e.clientY-dragY)>20){full=e.clientY<dragY;render()}};if(tab==='photo'||tab==='video')cameraPreview();else stopPreview()
 }
 d.addEventListener('click',async e=>{const btn=e.target.closest('[data-m]');if(!btn)return;const [a,n]=btn.dataset.m.split(':');const i=Number(n);try{
 if(a==='close')return finish();if(a==='expand'){full=!full;return render()}if(a==='browse'){stopPreview();return $(d,'input[type=file]').click()}
 if(a==='tab'){if(n==='geo'){stopPreview();const loc=await pickLocation();if(loc&&alive())finish({location:loc,caption:$(d,'textarea')?.value||''});else if(alive())cameraPreview();return}tab=n;return render()}
 if(a==='choose'){if(selection.includes(i))selection=selection.filter(x=>x!==i);else if(selection.length<max)selection.push(i);else return message(d,'До '+max+' вложений');return render()}
 if(a==='camera'){stopPreview();const f=await openCamera(tab==='video');if(f){if(f.type.startsWith('video/'))tab='video';add([f])}else cameraPreview();return}
 if(a==='preview'){stopPreview();const f=items[i];if(f.type.startsWith('image/')){const edited=await editPhoto(f);if(edited&&alive()){items[i]=edited;if(!selection.includes(i)&&selection.length<max)selection.push(i);render()}}else if(f.type.startsWith('video/'))await previewVideo(f);else if(f.type.startsWith('audio/'))await previewAudio(f);if(alive())cameraPreview();return}
 if(a==='send'){if(!selection.length)return message(d,'Выберите хотя бы один файл');finish({files:selection.map(j=>items[j]),caption:$(d,'textarea').value})}
 }catch(err){message(d,err.message||'Ошибка') }});
 render();
 })
}
function previewVideo(file){return previewLocal(file,'video')}
function previewAudio(file){return previewLocal(file,'audio')}
function previewLocal(file,type){return new Promise(resolve=>{const {d,finish,cleanup}=workspace('ltm-full',resolve),u=urlOf(file);cleanup.push(()=>URL.revokeObjectURL(u));d.innerHTML=header(type==='video'?'Видео':'Аудио')+'<div class="ltm-stage"><'+type+' src="'+u+'" controls playsinline></'+type+'></div>';d.onclick=e=>{if(e.target.closest('[data-m=close]'))finish()}})}
export function openCamera(videoMode=false){
 return new Promise(resolve=>{
 const {d,finish,cleanup,alive}=workspace('ltm-full ltm-camera',resolve);let stream=null,mic=null,rec=null,chunks=[],facing='environment',epoch=0,timer=0,started=0,mode=videoMode,torch=false,url='',captured=null,startingRecord=false;
 function stop(){epoch++;startingRecord=false;clearInterval(timer);if(rec&&rec.state!=='inactive'){rec.onstop=null;rec.stop()}rec=null;[stream,mic].forEach(s=>s?.getTracks().forEach(t=>t.stop()));stream=mic=null;torch=false}
 cleanup.push(stop,()=>{if(url)URL.revokeObjectURL(url)});
 async function start(){stop();captured=null;d.innerHTML=header('Камера')+'<div class="ltm-stage"><video autoplay muted playsinline></video><p class="ltm-error">Подключение камеры…</p></div><div class="ltm-camera-bar">'+button('flip','↺ Камера')+button('mode',mode?'Видео':'Фото')+button('shoot',mode?'● Запись':'● Снять','ltm-primary')+button('flash','⚡')+'</div><label class="ltm-zoom" hidden>Приближение <input type="range" /></label>'+button('native','Открыть системную камеру')+'<input hidden type="file" accept="'+(mode?'video/*':'image/*')+'" capture="environment">';$(d,'input[type=file]').onchange=e=>{const f=e.target.files[0];if(f&&f.size<=30*MB)review(f);else if(f)message(d,'Файл больше 30 МБ')};
 const k=++epoch;try{const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing},width:{ideal:1920},height:{ideal:1080}},audio:false});if(!alive()||k!==epoch){s.getTracks().forEach(t=>t.stop());return}stream=s;const v=$(d,'video');v.srcObject=s;await v.play();message(d,'');const cap=s.getVideoTracks()[0].getCapabilities?.()||{},z=$(d,'.ltm-zoom');if(cap.zoom){z.hidden=false;const range=$(z,'input');Object.assign(range,{min:cap.zoom.min,max:cap.zoom.max,step:cap.zoom.step,value:s.getVideoTracks()[0].getSettings().zoom||cap.zoom.min});range.oninput=()=>s.getVideoTracks()[0].applyConstraints({advanced:[{zoom:+range.value}]}).catch(()=>message(d,'Масштаб недоступен'))}$(d,'[data-m=flash]').disabled=!cap.torch}catch{if(k===epoch&&alive())message(d,'Камера недоступна. Используйте системную камеру.')}}
 function review(f){stop();captured=f;if(url)URL.revokeObjectURL(url);url=urlOf(f);d.innerHTML=header('Предпросмотр')+'<div class="ltm-stage">'+(f.type.startsWith('video/')?'<video src="'+url+'" controls playsinline></video>':'<img alt="Фото" src="'+url+'">')+'</div><div class="ltm-camera-bar">'+button('retry','Переснять')+(f.type.startsWith('image/')?button('edit','Редактировать'):'')+button('use','Использовать','ltm-primary')+'</div><div class="ltm-error"></div>'}
 d.onclick=async e=>{const a=e.target.closest('[data-m]')?.dataset.m;if(!a)return;try{if(a==='close')return finish();if(a==='retry')return start();if(a==='native')return $(d,'input[type=file]').click();if(a==='use')return finish(captured);if(a==='edit'){const f=await editPhoto(captured);if(f&&alive())review(f);return}
 if(a==='flip'&&!rec){facing=facing==='environment'?'user':'environment';return start()}if(a==='mode'&&!rec){mode=!mode;return start()}
 if(a==='flash'&&stream){torch=!torch;await stream.getVideoTracks()[0].applyConstraints({advanced:[{torch}]});return}
 if(a==='shoot'){if(rec&&rec.state==='recording'){rec.stop();return}const v=$(d,'video');if(!stream||!v.videoWidth)return message(d,'Камера ещё не готова');
 if(!mode){const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);const b=await blob(c,.92);if(b&&alive())review(new File([b],'camera.jpg',{type:'image/jpeg'}));return}
 if(!window.MediaRecorder)return message(d,'Запись видео недоступна');if(startingRecord)return;startingRecord=true;const k=epoch;try{const m=await navigator.mediaDevices.getUserMedia({audio:true});if(!alive()||k!==epoch){m.getTracks().forEach(t=>t.stop());return}mic=m}catch{message(d,'Микрофон недоступен: видео будет без звука')}
 if(!alive()||k!==epoch||!stream)return;startingRecord=false;const combined=new MediaStream([...stream.getTracks(),...(mic?.getTracks()||[])]);const mime=['video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(x=>MediaRecorder.isTypeSupported(x));rec=new MediaRecorder(combined,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:1800000});chunks=[];let size=0;rec.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);size+=e.data.size;if(size>28*MB&&rec?.state==='recording')rec.stop()}};rec.onstop=()=>{const type=(rec.mimeType||'video/webm').split(';')[0],b=new Blob(chunks,{type});if(!alive())return;if(b.size>30*MB){stop();start();message(d,'Видео больше 30 МБ');return}review(new File([b],'camera.'+(type==='video/mp4'?'mp4':'webm'),{type}))};rec.onerror=()=>{stop();start()};rec.start(500);started=Date.now();$(d,'[data-m=shoot]').textContent='■ Стоп';timer=setInterval(()=>{message(d,'Запись '+Math.floor((Date.now()-started)/1000)+' сек.');if(Date.now()-started>110000&&rec?.state==='recording')rec.stop()},400)
 }}catch(err){message(d,err.message||'Ошибка камеры')}};start()
 })
}
export async function editPhoto(file){
 const image=await imgFrom(file);
 return new Promise(resolve=>{
 const {d,finish,alive}=workspace('ltm-full ltm-edit',resolve);
 const original=()=>({angle:0,scale:1,x:0,y:0,flip:1,aspect:'original',brightness:100,contrast:100,saturation:100,sharp:0,filter:'none',strokes:[],labels:[]});
 let state=original(),history=[structuredClone(state)],hi=0,tool='crop',quality='normal',color='#ffffff',width=6,canvas,ctx,points=new Map(),stroke=null,dragLabel=-1,busy=false;
 const commit=()=>{history.splice(hi+1);history.push(structuredClone(state));if(history.length>25)history.shift();hi=history.length-1;paint()};
 function size(){let ratio=image.naturalWidth/image.naturalHeight;if(state.aspect!=='original')ratio=Number(state.aspect);const max=900;canvas.width=Math.round(ratio>=1?max:max*ratio);canvas.height=Math.round(ratio>=1?max/ratio:max)}
 function filter(){return 'brightness('+state.brightness+'%) contrast('+state.contrast+'%) saturate('+state.saturation+'%) '+({none:'',warm:'sepia(.25)',mono:'grayscale(1)',cool:'hue-rotate(15deg)',vivid:'saturate(1.35)'}[state.filter]||'')}
 function render(target=canvas,sharpen=false){
 const c=target.getContext('2d'),w=target.width,h=target.height,rad=state.angle*Math.PI/180,ca=Math.abs(Math.cos(rad)),sa=Math.abs(Math.sin(rad)),iw=image.naturalWidth,ih=image.naturalHeight;
 const k=Math.max((w*ca+h*sa)/iw,(w*sa+h*ca)/ih)*state.scale;c.fillStyle='#101c20';c.fillRect(0,0,w,h);c.save();c.translate(w/2+state.x*w,h/2+state.y*h);c.rotate(rad);c.scale(state.flip,1);c.filter=filter();c.drawImage(image,-iw*k/2,-ih*k/2,iw*k,ih*k);c.restore();
 if(sharpen&&state.sharp>0){const im=c.getImageData(0,0,w,h),src=new Uint8ClampedArray(im.data),a=state.sharp/100;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=(y*w+x)*4;for(let z=0;z<3;z++){const j=i+z;im.data[j]=src[j]*(1+4*a)-a*(src[j-4]+src[j+4]+src[j-w*4]+src[j+w*4])}}c.putImageData(im,0,0)}
 for(const line of state.strokes){if(!line.points.length)continue;c.beginPath();c.strokeStyle=line.color;c.lineWidth=line.width*w/900;c.lineCap='round';c.lineJoin='round';line.points.forEach((p,i)=>i?c.lineTo(p.x*w,p.y*h):c.moveTo(p.x*w,p.y*h));if(line.points.length===1)c.lineTo(line.points[0].x*w+.01,line.points[0].y*h);c.stroke()}
 for(const label of state.labels){c.save();c.font='bold '+Math.max(16,w*.055)+'px system-ui';c.fillStyle=label.color;c.textAlign='center';c.textBaseline='middle';c.shadowColor='#000';c.shadowBlur=5;c.fillText(label.text,label.x*w,label.y*h,w*.94);c.restore()}
 }
 function paint(){if(!alive())return;render(canvas,state.sharp>0);$(d,'[data-m=undo]').disabled=hi===0;$(d,'[data-m=redo]').disabled=hi===history.length-1}
 function ranges(){const r=(k,n,min,max)=>'<label>'+n+' <input type="range" data-range="'+k+'" min="'+min+'" max="'+max+'" value="'+state[k]+'"><output>'+state[k]+'</output></label>';
 if(tool==='crop')return '<div class="ltm-tools"><label>Кадр <select id="aspect">'+[['original','Оригинал'],['1','1:1'],['0.75','3:4'],['1.333333','4:3'],['1.777778','16:9'],['0.5625','9:16']].map(([v,l])=>'<option value="'+v+'" '+(state.aspect===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+button('flip','↔ Отразить')+button('rotate','↻ 90°')+'</div>'+r('angle','Поворот',-180,180)+r('scale','Масштаб',1,5).replace('type="range"','type="range" step=".01"');
 if(tool==='draw')return '<div class="ltm-tools"><label>Цвет <input type="color" id="color" value="'+color+'"></label><label>Толщина <input type="range" id="penWidth" min="1" max="35" value="'+width+'"></label></div>';
 if(tool==='text')return '<div class="ltm-tools"><input id="label" maxlength="80" placeholder="Текст или эмодзи"><input type="color" id="color" value="'+color+'">'+button('addlabel','Добавить')+'</div><div class="ltm-emoji">'+['❤️','⭐','✅','🔥','👍','🎉','😊','📍','📦','💬'].map((x,i)=>button('emoji:'+i,x)).join('')+'</div><small>Перетащите текст пальцем или мышью.</small>';
 if(tool==='adjust')return r('brightness','Яркость',50,160)+r('contrast','Контраст',50,160)+r('saturation','Насыщенность',0,200)+r('sharp','Резкость',0,60);
 return '<div class="ltm-emoji">'+[['none','Оригинал'],['warm','Тёплый'],['cool','Холодный'],['mono','Ч/Б'],['vivid','Яркий']].map(([x,l])=>button('filter:'+x,l,state.filter===x?'active':'')).join('')+'</div>'
 }
 function controls(){const el=$(d,'.ltm-controls');el.innerHTML=ranges();el.querySelectorAll('[data-range]').forEach(x=>{x.oninput=()=>{state[x.dataset.range]=+x.value;x.nextElementSibling.value=x.value;paint()};x.onchange=commit});if($(d,'#aspect'))$(d,'#aspect').onchange=e=>{state.aspect=e.target.value;size();commit()};if($(d,'#color'))$(d,'#color').oninput=e=>color=e.target.value;if($(d,'#penWidth'))$(d,'#penWidth').oninput=e=>width=+e.target.value;d.querySelectorAll('[data-m^="tool:"]').forEach(b=>b.classList.toggle('active',b.dataset.m==='tool:'+tool))}
 d.innerHTML=header('Редактор фото')+'<div class="ltm-stage ltm-canvas-stage"><canvas aria-label="Редактируемая фотография"></canvas></div><nav class="ltm-editor-tabs">'+[['crop','▣ Кадр'],['draw','✎ Кисть'],['text','T Текст'],['adjust','☷ Свет'],['filter','◈ Эффекты']].map(([k,l])=>button('tool:'+k,l)).join('')+'</nav><div class="ltm-controls"></div><div class="ltm-editor-foot">'+button('undo','↶')+button('redo','↷')+button('reset','Сброс')+'<label>HD <input type="checkbox" id="hd"></label>'+button('done','Готово','ltm-primary')+'</div><div class="ltm-error" role="status"></div>';
 canvas=$(d,'canvas');size();controls();paint();
 const pos=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}};
 canvas.onpointerdown=e=>{if(e.button!==0)return;canvas.setPointerCapture(e.pointerId);const q=pos(e);points.set(e.pointerId,q);if(points.size!==1){stroke=null;dragLabel=-1;return}if(tool==='draw'){stroke={color,width,points:[q]};state.strokes.push(stroke)}else if(tool==='text'){dragLabel=state.labels.map((l,i)=>Math.abs(l.x-q.x)<.23&&Math.abs(l.y-q.y)<.08?i:-1).reduce((a,b)=>Math.max(a,b),-1)}paint()};
 canvas.onpointermove=e=>{if(!points.has(e.pointerId))return;const q=pos(e),prev=points.get(e.pointerId);if(points.size>1){const other=[...points].find(([id])=>id!==e.pointerId)[1],old=Math.hypot((prev.x-other.x)*canvas.width,(prev.y-other.y)*canvas.height),now=Math.hypot((q.x-other.x)*canvas.width,(q.y-other.y)*canvas.height);if(old>1)state.scale=Math.max(1,Math.min(5,state.scale*now/old));const a=Math.atan2((prev.y-other.y)*canvas.height,(prev.x-other.x)*canvas.width),b=Math.atan2((q.y-other.y)*canvas.height,(q.x-other.x)*canvas.width);state.angle=(state.angle+(b-a)*180/Math.PI+540)%360-180}else if(stroke)stroke.points.push(q);else if(dragLabel>=0){Object.assign(state.labels[dragLabel],{x:Math.max(.05,Math.min(.95,q.x)),y:Math.max(.05,Math.min(.95,q.y))})}else if(tool==='crop'){state.x=Math.max(-.8,Math.min(.8,state.x+q.x-prev.x));state.y=Math.max(-.8,Math.min(.8,state.y+q.y-prev.y))}points.set(e.pointerId,q);paint()};
 canvas.onpointerup=canvas.onpointercancel=e=>{points.delete(e.pointerId);if(!points.size){stroke=null;dragLabel=-1;commit();controls()}};canvas.onwheel=e=>{e.preventDefault();state.scale=Math.max(1,Math.min(5,state.scale*(e.deltaY<0?1.12:.89)));commit();controls()};
 const addlabel=x=>{if(!x||state.labels.length>=20)return;state.labels.push({text:x.slice(0,80),color,x:.5,y:.5});commit()};
 d.onclick=async e=>{const b=e.target.closest('[data-m]');if(!b||busy)return;const [a,n]=b.dataset.m.split(':');if(a==='close')return finish();if(a==='tool'){tool=n;controls();return}if(a==='undo'||a==='redo'){hi+=a==='undo'?-1:1;state=structuredClone(history[hi]);size();controls();paint();return}if(a==='reset'){state=original();size();commit();controls();return}if(a==='flip')state.flip*=-1;else if(a==='rotate')state.angle=(state.angle+270)%360-180;else if(a==='filter')state.filter=n;else if(a==='addlabel'){addlabel($(d,'#label').value);$(d,'#label').value='';return}else if(a==='emoji'){addlabel(['❤️','⭐','✅','🔥','👍','🎉','😊','📍','📦','💬'][+n]);return}else if(a==='done'){busy=true;b.disabled=true;try{quality=$(d,'#hd').checked?'hd':'normal';const max=quality==='hd'?Math.min(4096,Math.max(image.naturalWidth,image.naturalHeight)):Math.min(1600,Math.max(image.naturalWidth,image.naturalHeight));const out=document.createElement('canvas'),k=max/Math.max(canvas.width,canvas.height);out.width=Math.max(1,Math.round(canvas.width*k));out.height=Math.max(1,Math.round(canvas.height*k));render(out,true);let f=await blob(out,quality==='hd'?.95:.85);if(!f||f.size>30*MB)throw Error('Файл слишком большой');finish(new File([f],'photo.jpg',{type:'image/jpeg'}))}catch(err){message(d,err.message);busy=false;b.disabled=false}return}else return;commit();controls()}
 })
}
export function pickLocation(){
 return new Promise(resolve=>{
 const {d,finish,alive}=workspace('ltm-sheet',resolve);d.innerHTML=header('Геопозиция')+'<div class="ltm-location">'+button('locate','⌖ Моё местоположение','ltm-primary')+'<p>Можно указать координаты вручную.</p><label>Широта <input type="number" step="any" min="-90" max="90" id="lat" placeholder="42.46"></label><label>Долгота <input type="number" step="any" min="-180" max="180" id="lng" placeholder="59.61"></label>'+button('map','Посмотреть карту')+'<div class="ltm-map"></div><div class="ltm-error"></div>'+button('done','Отправить геопозицию','ltm-primary')+'</div>';
 function read(){const l=$(d,'#lat'),g=$(d,'#lng'),lat=Number(l.value),lng=Number(g.value);if(!l.value||!g.value||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)throw Error('Введите действительные координаты');return {lat,lng}}
 d.onclick=e=>{const a=e.target.closest('[data-m]')?.dataset.m;try{if(a==='close')finish();else if(a==='locate'){if(!navigator.geolocation)throw Error('Геолокация недоступна');message(d,'Определяем местоположение…');navigator.geolocation.getCurrentPosition(p=>{if(!alive())return;$(d,'#lat').value=p.coords.latitude.toFixed(6);$(d,'#lng').value=p.coords.longitude.toFixed(6);message(d,'Точность ≈ '+Math.round(p.coords.accuracy)+' м')},()=>{if(alive())message(d,'Не удалось определить местоположение')},{enableHighAccuracy:true,timeout:15000,maximumAge:0})}else if(a==='done')finish(read());else if(a==='map'){const {lat,lng}=read(),bbox=[lng-.012,lat-.008,lng+.012,lat+.008].map(x=>x.toFixed(6)).join(',');$(d,'.ltm-map').innerHTML='<iframe title="Карта OpenStreetMap" loading="lazy" referrerpolicy="no-referrer" src="https://www.openstreetmap.org/export/embed.html?bbox='+encodeURIComponent(bbox)+'&amp;layer=mapnik&amp;marker='+lat+'%2C'+lng+'"></iframe>'}}catch(err){message(d,err.message)}};
 })
}
// Full-screen viewer loads only the currently requested file, never the entire album.
export function openMediaViewer({attachments,index=0,load,onDownload}){
 return new Promise(resolve=>{
 const {d,finish,cleanup,alive}=workspace('ltm-full ltm-viewer',resolve);let generation=0,url='',startX=0;
 cleanup.push(()=>{generation++;if(url)URL.revokeObjectURL(url)});
 async function show(){
 const f=attachments[index],g=++generation;if(url){URL.revokeObjectURL(url);url=''}d.innerHTML=header((f.kind==='image'?'Фото':f.kind==='video'?'Видео':f.kind==='audio'?'Аудио':esc(f.name))+' · '+(index+1)+'/'+attachments.length)+'<div class="ltm-stage"><div class="ltm-hint">Загрузка…</div></div><div class="ltm-camera-bar">'+button('prev','‹')+button('download','Скачать')+button('forward','Переслать')+button('next','›')+'</div><div class="ltm-error"></div>';$(d,'[data-m=prev]').disabled=index===0;$(d,'[data-m=next]').disabled=index===attachments.length-1;
 if(f.kind==='file'){$(d,'.ltm-stage').textContent=f.name+' · '+Math.ceil(f.size/1024)+' КБ';return}
 try{const b=await load(f);if(!alive()||g!==generation)return;url=urlOf(b);$(d,'.ltm-stage').innerHTML=f.kind==='image'?'<img src="'+url+'" alt="Фото">':f.kind==='video'?'<video controls playsinline src="'+url+'"></video>':'<audio controls src="'+url+'"></audio>'}catch(e){if(g===generation&&alive())$(d,'.ltm-stage').textContent='Не удалось загрузить. '+(e.message||'')}
 }
 d.onclick=async e=>{const k=e.target.closest('[data-m]')?.dataset.m;if(k==='close')finish();else if(k==='prev'&&index>0){index--;show()}else if(k==='next'&&index<attachments.length-1){index++;show()}else if(k==='forward')finish({forward:true});else if(k==='download')try{await onDownload(attachments[index])}catch(e){message(d,e.message)}};
 d.addEventListener('pointerdown',e=>{startX=e.target.closest('.ltm-stage img')?e.clientX:0});d.addEventListener('pointerup',e=>{if(!startX||Math.abs(e.clientX-startX)<55)return;if(e.clientX<startX&&index<attachments.length-1){index++;show()}else if(e.clientX>startX&&index>0){index--;show()}startX=0});d.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'&&index>0){index--;show()}else if(e.key==='ArrowRight'&&index<attachments.length-1){index++;show()}});show()
 })
}
