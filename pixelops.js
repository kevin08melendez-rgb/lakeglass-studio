import {verifyPng} from './atlas.js'
function int(n,min,max){
 if(!Number.isInteger(n)||n<min||n>max)throw Error('Use whole numbers from '+min+' to '+max)
 return n
}
function rgb(s){
 if(!/^#[a-f0-9]{6}$/i.test(s))throw Error('Choose a color')
 return s.slice(1).match(/../g).map(x=>parseInt(x,16))
}
export function transform(src,op,args={}){
 const w=int(src.width,1,256),h=int(src.height,1,256)
 if(!(src.data instanceof Uint8ClampedArray)||src.data.length!==4*w*h)throw Error('Invalid RGBA data')
 let width=w,height=h,x=0,y=0,seed,amount,a,b
 switch(op){
 case 'Resize':case 'Crop':
  width=int(args.width,1,256);height=int(args.height,1,256)
  if(op==='Crop'){x=int(args.x,0,w-1);y=int(args.y,0,h-1);if(x+width>w||y+height>h)throw Error('Crop extends past the edge')}
  break
 case 'Rotate':width=h;height=w;break
 case 'Noise':seed=int(args.seed,0,2147483647);amount=int(args.amount,0,100);break
 case 'Opacity':amount=int(args.amount,0,100);break
 case 'Gradient':a=rgb(args.start);b=rgb(args.end);break
 case 'Flip':case 'Mirror':case 'Offset':break
 default:throw Error('Unknown operation')
 }
 const data=new Uint8ClampedArray(4*width*height)
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  let u=x+i,v=y+j
  if(op==='Resize'){u=Math.floor(i*w/width);v=Math.floor(j*h/height)}
  if(op==='Rotate'){u=j;v=h-1-i}
  if(op==='Mirror')u=w-1-i
  if(op==='Flip')v=h-1-j
  if(op==='Offset'){u=(i+(w>>1))%w;v=(j+(h>>1))%h}
  const dest=4*(j*width+i),from=4*(v*w+u)
  data.set(src.data.subarray(from,from+4),dest)
  if(op==='Opacity')data[dest+3]*=amount/100
  if(op==='Noise'){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0
   const delta=(seed/2147483648-1)*amount
   for(let k=0;k<3;k++)data[dest+k]+=delta
  }
  if(op==='Gradient'){
   const f=args.vertical?j/Math.max(1,h-1):i/Math.max(1,w-1)
   for(let k=0;k<3;k++)data[dest+k]=a[k]+(b[k]-a[k])*f
   if(!args.mask)data[dest+3]=255
  }
 }
 return {width,height,data}
}
export function mount({root,project,download,save,id,toast,esc}){
 const sources=project.assets.filter(a=>a.type==='texture')
 if(!sources.length){root.innerHTML='<section class="bench glass"><h2>Pixel operations</h2><p>Create or import a PNG in Texture studio first.</p></section>';return}
 const button=(key,text)=>'<button id="px'+key+'">'+text+'</button>'
 const num=(key,label,min,max,val)=>'<label>'+label+'<input type="number" style="width:92px" min="'+min+'" max="'+max+'" id="px'+key+'" value="'+val+'"></label>'
 root.innerHTML=`<section class="bench glass"><h2>Pixel operations</h2><p>Each edit affects the current preview. Save a new texture before switching tools. Offset brings tile seams to the center.</p>
 <article><div class="row"><label>Source<select id="pxSource">${sources.map((a,i)=>'<option value="'+i+'">'+esc(a.name)+'</option>').join('')}</select></label><output id="pxStatus">Loading…</output></div>
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:14px;margin:12px 0">
 ${['Image','Tiles'].map((key,i)=>'<div><h3>'+(i?'3 × 3 seamless preview':'Single tile')+'</h3><canvas id="px'+key+'" style="display:block;image-rendering:pixelated;width:100%;height:auto;max-height:350px;object-fit:contain;background:repeating-conic-gradient(#243343 0 25%,#162132 0 50%) 0 0/18px 18px"></canvas></div>').join('')}</div>
 <fieldset id="pxActions" disabled style="border:0;min-width:0;padding:0"><div class="row">${button('Undo','Undo')+button('Redo','Redo')+button('Rotate','Rotate 90°')+button('Mirror','Mirror X')+button('Flip','Mirror Y')+button('Offset','Half offset')}</div>
 <h3>Geometry</h3><div class="row">${num('width','Width',1,256,16)+num('height','Height',1,256,16)+button('Resize','Resize')+num('x','Left',0,255,0)+num('y','Top',0,255,0)+button('Crop','Crop to size')}</div>
 <h3>Surface</h3><div class="row">${num('amount','Amount',0,100,30)+num('seed','Seed',0,2147483647,42)+button('Noise','Add noise')+button('Opacity','Scale opacity %')}</div>
 <div class="row"><label>Start<input id="pxstart" type="color" value="#0a3d65"></label><label>End<input id="pxend" type="color" value="#68e1ce"></label><label><input id="pxvertical" type="checkbox"> Vertical</label><label><input id="pxmask" type="checkbox"> Preserve alpha</label>${button('Gradient','Fill gradient')}</div>
 <h3>Output</h3><div class="row"><input id="pxName" aria-label="New texture filename">${button('Save','Save new texture')+button('Download','Download PNG')}</div></fieldset></article></section>`
 const $=k=>root.querySelector('#px'+k),canvas=$('Image'),tiles=$('Tiles'),select=$('Source')
 let active=true,current,index=0,undo=[],redo=[],saved
 function paint(){
  const {width:w,height:h,data}=current
  canvas.width=w;canvas.height=h;tiles.width=3*w;tiles.height=3*h
  canvas.getContext('2d').putImageData(new ImageData(data,w,h),0,0)
  const c=tiles.getContext('2d')
  for(let i=0;i<9;i++)c.drawImage(canvas,i%3*w,Math.floor(i/3)*h)
  $('width').value=w;$('height').value=h;$('x').value=$('y').value=0
  $('Undo').disabled=!undo.length;$('Redo').disabled=!redo.length
  $('Status').textContent=w+' × '+h+(current===saved?' · Saved or original':' · Unsaved preview')
 }
 async function load(){
  if(current&&current!==saved&&!confirm('Discard the unsaved texture preview?')){select.value=index;return}
  const i=+select.value,a=sources[i]
  select.disabled=$('Actions').disabled=true
  try{
   verifyPng(a)
   const img=new Image();img.src=a.data;await img.decode()
   if(!active)return
   const scratch=document.createElement('canvas');scratch.width=a.width;scratch.height=a.height
   const c=scratch.getContext('2d');c.drawImage(img,0,0)
   current=saved=c.getImageData(0,0,a.width,a.height);undo=[];redo=[];index=i
   $('Name').value=a.name.replace(/\.png$/i,'').toLowerCase().replace(/[^a-z0-9_]/g,'_').slice(0,48)+'_edit.png'
   paint()
  }catch(e){select.value=index;toast(e.message);if(!current)$('Status').textContent=e.message}
  finally{select.disabled=false;$('Actions').disabled=!current}
 }
 for(const op of ['Undo','Redo','Rotate','Mirror','Flip','Offset','Noise','Opacity','Gradient','Crop','Resize']){
  $(op).onclick=()=>{
   try{
    if(op==='Undo'){redo.push(current);current=undo.pop()}
    else if(op==='Redo'){undo.push(current);current=redo.pop()}
    else{
     const args={}
     for(const k of ['width','height','x','y','seed','amount'])args[k]=$(k).valueAsNumber
     for(const k of ['start','end'])args[k]=$(k).value
     for(const k of ['vertical','mask'])args[k]=$(k).checked
     const next=transform(current,op,args)
     undo.push(current);if(undo.length>24)undo.shift()
     current=next;redo=[]
    }
    paint()
   }catch(e){toast(e.message)}
  }
 }
 function output(add){
  const name=$('Name').value.trim()
  if(!/^[a-z0-9_][a-z0-9_-]{0,62}\.png$/.test(name))return toast('Use a lowercase filename ending in .png')
  if(!add)return canvas.toBlob(b=>b?download(name,b):toast('PNG encoding failed'),'image/png')
  if(project.assets.some(a=>a.name.toLowerCase()===name))return toast('Choose a new filename')
  project.assets.push({id:id(),name,type:'texture',mime:'image/png',width:current.width,height:current.height,data:canvas.toDataURL('image/png')})
  saved=current;save();paint();toast('Added '+name+' to project textures')
 }
 $('Save').onclick=()=>output(true);$('Download').onclick=()=>output(false)
 select.onchange=load;load()
 return ()=>{active=false}
}
