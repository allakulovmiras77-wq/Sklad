// Private JPEG wallpaper cropper (mouse drag/wheel, touch drag/pinch, rotate).
export const WALLPAPER_LIMIT=320000;
export const validWallpaper=v=>typeof v==='string'&&v.length<=WALLPAPER_LIMIT&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v);
export function wallpaperMarkup(){return '<div class="wallpaper-edit" id="wallEditor"><div class="wallpaper-stage"><canvas id="wallCanvas" aria-label="Область кадрирования фона"></canvas><span id="wallEmpty">Выберите фотографию</span></div><div class="row wrap"><button type="button" class="small" id="wallPick">Выбрать фото</button><button type="button" class="small" id="wallLeft" disabled aria-label="Повернуть влево">↶ 90°</button><button type="button" class="small" id="wallRight" disabled aria-label="Повернуть вправо">↷ 90°</button><button type="button" class="small" id="wallReset" disabled>Сбросить</button><input id="wallFile" hidden type="file" accept="image/*"></div><label>Масштаб<input id="wallZoom" type="range" min="1" max="4" step="0.01" value="1" disabled></label><small>Перемещайте фото пальцем или мышью, увеличивайте двумя пальцами или колёсиком.</small><p class="error" id="wallError"></p></div>'}
export function wallpaperEditor(root,initial,onChoose,ratio=.65){
 const el=s=>root.querySelector(s),canvas=el('#wallCanvas'),context=canvas.getContext('2d'),zoomInput=el('#wallZoom'),empty=el('#wallEmpty'),err=el('#wallError'),fileInput=el('#wallFile');
 canvas.width=600;canvas.height=Math.round(600/Math.max(.55,Math.min(1.6,ratio)));
 let img=null,zoom=1,x=0,y=0,turn=0,points=new Map(),generation=0,dirty=false,loading=false;
 function dimensions(){const rotated=turn%2!==0,bw=rotated?img.height:img.width,bh=rotated?img.width:img.height,scale=Math.max(canvas.width/bw,canvas.height/bh)*zoom;return {scale,w:bw*scale,h:bh*scale}}
 function draw(){context.fillStyle='#14283b';context.fillRect(0,0,canvas.width,canvas.height);if(!img)return;const {scale,w,h}=dimensions();x=Math.max((canvas.width-w)/2,Math.min((w-canvas.width)/2,x));y=Math.max((canvas.height-h)/2,Math.min((h-canvas.height)/2,y));context.save();context.translate(canvas.width/2+x,canvas.height/2+y);context.rotate(turn*Math.PI/2);context.scale(scale,scale);context.drawImage(img,-img.width/2,-img.height/2);context.restore();zoomInput.value=String(zoom)}
 function reset(){zoom=1;x=y=0;turn=0;draw()}
 function changed(){dirty=true;onChoose();draw()}
 function enabled(){empty.hidden=!!img;for(const id of ['#wallLeft','#wallRight','#wallReset','#wallZoom'])el(id).disabled=!img}
 async function load(source,isNew){const seq=++generation;loading=true;err.textContent='';let url='',bitmap=null;try{
  if(typeof source==='string'){if(!validWallpaper(source))throw Error('Неподдерживаемый фон');url=source}
  else{if(!source.type.startsWith('image/')||source.size>25*1024*1024)throw Error('Выберите изображение до 25 МБ');url=URL.createObjectURL(source)}
  let decoded=null;try{if(typeof createImageBitmap==='function'&&typeof source!=='string')decoded=bitmap=await createImageBitmap(source,{imageOrientation:'from-image'})}catch{}
  if(!decoded){decoded=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Не удалось открыть фотографию'));im.src=url})}
  if(seq!==generation||!root.isConnected)return;
  const w=decoded.naturalWidth||decoded.width,h=decoded.naturalHeight||decoded.height;const scale=Math.min(1,1800/Math.max(w,h)),small=document.createElement('canvas');small.width=Math.max(1,Math.round(w*scale));small.height=Math.max(1,Math.round(h*scale));small.getContext('2d').drawImage(decoded,0,0,small.width,small.height);img=small;reset();enabled();if(isNew){dirty=true;onChoose()}else dirty=false
 }catch(e){if(seq===generation&&root.isConnected)err.textContent=e.message||'Не удалось открыть фото'}finally{bitmap?.close();if(url.startsWith('blob:'))URL.revokeObjectURL(url);if(seq===generation)loading=false}}
 const pos=e=>{const b=canvas.getBoundingClientRect();return {x:(e.clientX-b.left)*canvas.width/b.width,y:(e.clientY-b.top)*canvas.height/b.height}};
 function geometry(){const a=[...points.values()];if(a.length<2)return a[0]?{...a[0],dist:0}:null;return {x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2,dist:Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)}}
 function zoomAt(z,c){const next=Math.max(1,Math.min(4,z)),factor=next/zoom;x=c.x-canvas.width/2-(c.x-canvas.width/2-x)*factor;y=c.y-canvas.height/2-(c.y-canvas.height/2-y)*factor;zoom=next}
 canvas.addEventListener('pointerdown',e=>{if(!img||e.button>0)return;canvas.setPointerCapture(e.pointerId);points.set(e.pointerId,pos(e))});
 canvas.addEventListener('pointermove',e=>{if(!points.has(e.pointerId)||!img)return;const old=geometry();points.set(e.pointerId,pos(e));const next=geometry();if(old.dist>0&&next.dist>0)zoomAt(zoom*next.dist/old.dist,old);x+=next.x-old.x;y+=next.y-old.y;changed()});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>points.delete(e.pointerId));
 canvas.addEventListener('wheel',e=>{if(!img)return;e.preventDefault();zoomAt(zoom*Math.exp(-e.deltaY*.002),pos(e));changed()},{passive:false});
 zoomInput.addEventListener('input',()=>{zoomAt(Number(zoomInput.value),{x:canvas.width/2,y:canvas.height/2});changed()});
 el('#wallPick').onclick=()=>fileInput.click();fileInput.onchange=()=>{if(fileInput.files[0])load(fileInput.files[0],true);fileInput.value=''};
 el('#wallLeft').onclick=()=>{turn=(turn+3)%4;x=y=0;changed()};el('#wallRight').onclick=()=>{turn=(turn+1)%4;x=y=0;changed()};el('#wallReset').onclick=()=>{reset();changed()};
 draw();enabled();if(validWallpaper(initial))load(initial,false);
 return {exportPhoto(){if(loading)throw Error('Дождитесь загрузки фотографии');if(!dirty&&validWallpaper(initial))return initial;if(!img)throw Error('Сначала выберите фотографию');draw();let out=canvas;for(let round=0;round<4;round++){for(const q of [.84,.70,.55,.4]){const url=out.toDataURL('image/jpeg',q);if(validWallpaper(url))return url}const smaller=document.createElement('canvas');smaller.width=Math.round(out.width*.75);smaller.height=Math.round(out.height*.75);smaller.getContext('2d').drawImage(out,0,0,smaller.width,smaller.height);out=smaller}throw Error('Не удалось сжать фотографию')}}
}
