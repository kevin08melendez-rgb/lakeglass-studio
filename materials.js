import {verifyPng} from './atlas.js'

const clamp=x=>Math.max(0,Math.min(1,x))
const fields={
 relief:['Height strength',0,12,.1],
 matte:['Roughness',0,1,.01],
 contrast:['Roughness variation',-1,1,.01],
 metal:['Metal fraction',0,1,.01],
 threshold:['Emission cutoff',0,1,.01],
 glow:['Emission intensity',0,2,.01]
}
const presets={
 stone:{relief:5,matte:.84,contrast:.3,metal:0,threshold:.85,glow:0},
 steel:{relief:1.5,matte:.24,contrast:.25,metal:1,threshold:.95,glow:0},
 enamel:{relief:.7,matte:.1,contrast:.1,metal:.05,threshold:.84,glow:0},
 beacon:{relief:2.1,matte:.33,contrast:.25,metal:.25,threshold:.38,glow:1.7}
}
const names=['normal','roughness','metallic','emissive']
export function material(input){
 if(typeof input?.asset!=='string'||!input.asset||input.asset.length>256)throw Error('Choose a texture.')
 const m={asset:input.asset,wrap:input.wrap!==false,flipY:input.flipY===true,invert:input.invert===true}
 for(const [key,[title,lo,hi]] of Object.entries(fields)){
  const v=input[key]??presets.stone[key]
  if(!Number.isFinite(v)||v<lo||v>hi)throw Error('Check '+title+' ('+lo+'–'+hi+').')
  m[key]=v
 }
 return m
}
function checkImage(image){
 if(!image||![image.width,image.height].every(n=>Number.isInteger(n)&&n>0&&n<=256)||
   !(image.data instanceof Uint8ClampedArray)||image.data.length!==4*image.width*image.height)
  throw Error('Use an RGBA texture up to 256 × 256 pixels.')
}
export function maps(image,settings){
 checkImage(image)
 const m=material(settings),{width:w,height:h,data}=image
 const out=Object.fromEntries(names.map(key=>[key,new Uint8ClampedArray(data.length)]))
 const height=new Float32Array(w*h)
 for(let i=0;i<height.length;i++){
  const j=i*4
  height[i]=(.2126*data[j]+.7152*data[j+1]+.0722*data[j+2])/255
 }
 function sample(x,y,base){
  if(m.wrap){x=(x+w)%w;y=(y+h)%h}
  else if(x<0||x>=w||y<0||y>=h)return base
  const k=y*w+x
  return data[k*4+3]?height[k]:base
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,j=i*4,lum=height[i],alpha=data[j+3]
  if(!alpha)continue
  const strength=(m.invert?-1:1)*m.relief*.5
  const nx=(sample(x-1,y,lum)-sample(x+1,y,lum))*strength
  const ny=(sample(x,y+1,lum)-sample(x,y-1,lum))*strength*(m.flipY?-1:1)
  const length=Math.sqrt(nx*nx+ny*ny+1)
  out.normal[j]=(1+nx/length)*127.5;out.normal[j+1]=(1+ny/length)*127.5;out.normal[j+2]=(1+1/length)*127.5
  const mask=m.threshold===1?(lum===1?1:0):clamp((lum-m.threshold)/(1-m.threshold))
  for(let c=0;c<3;c++){
   out.roughness[j+c]=255*clamp(m.matte+(.5-lum)*m.contrast)
   out.metallic[j+c]=255*m.metal
   out.emissive[j+c]=data[j+c]*m.glow*mask
  }
  for(const k of names)out[k][j+3]=alpha
 }
 return out
}
// Approximate a roughness-dependent Blinn–Phong highlight on a flat tile.
export function light(image,layers,x,y){
 checkImage(image)
 if(![x,y].every(n=>Number.isFinite(n)&&Math.abs(n)<=1))throw Error('Light outside preview.')
 if(!names.every(key=>layers?.[key]?.length===image.data.length))throw Error('Mismatched map dimensions.')
 const {normal,roughness,metallic,emissive}=layers
 const length=Math.hypot(x,y,.42),lx=x/length,ly=y/length,lz=.42/length
 const half=Math.hypot(lx,ly,lz+1)
 const dst=new Uint8ClampedArray(image.data.length)
 for(let i=0;i<dst.length;i+=4){
  if(!image.data[i+3])continue
  const a=normal[i]/127.5-1,b=normal[i+1]/127.5-1,c=normal[i+2]/127.5-1
  const d=a*lx+b*ly+c*lz
  const r=roughness[i]/255,m=metallic[i]/255
  const spec=Math.pow(clamp((d+c)/half),3+160*(1-r)**3)*(1-r*.8)
  for(let n=0;n<3;n++){
   const albedo=image.data[i+n]/255
   dst[i+n]=255*(albedo*(.18+clamp(d)*(.9-.61*m))+spec*(.16*(1-m)+albedo*m))+emissive[i+n]
  }
  dst[i+3]=image.data[i+3]
 }
 return dst
}
export function mount({root,project,save,toast,download,esc}){
 const textures=project.assets.filter(a=>a.type==='texture')
 if(!textures.length){root.textContent='Paint or import a PNG in Texture studio first.';return}
 const byId=id=>textures.find(a=>a.id===id)
 const fallback=()=>material({asset:(byId(project.active)||textures[0]).id})
 let state
 try{state=material(project.materialDesign??fallback())}catch(e){state=fallback();toast(e.message+' Using preview defaults.')}
 const undo=[],redo=[],decoded=new Map()
 let active=true,ticket=0,image,layers,scheduled=0,direction=[-.35,.45]
 root.innerHTML=`<section class="lgmat">
 <div class="mtbar"><h2>Material studio</h2>
 <button data-mat="undo" disabled>Undo</button><button data-mat="redo" disabled>Redo</button>
 <button data-mat="save" class="primary" disabled>Save material</button></div>
 <div class="mtgrid"><article class="glass"><div class="mtbar"><h3>Relit tile</h3><output data-mat="size"></output></div>
 <div class="mtstage"><canvas data-mat="stage" aria-label="Drag to move the light" tabindex="0"></canvas></div>
 <small>Drag over this tile or use arrow keys to move the light. Approximate browser lighting.</small>
 <div class="mtbar"><button data-mat="center">Center light</button><output data-mat="direction"></output></div>
 </article><article class="glass"><h3>Surface</h3>
 <label>Source PNG<select data-mat="source"><option value="" disabled>Missing texture</option>${textures.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.name)+'</option>').join('')}</select></label>
 <label>Preset<select data-mat="preset"><option value="">Custom</option><option value="stone">Stone</option><option value="steel">Steel</option><option value="enamel">Enamel</option><option value="beacon">Beacon</option></select></label>
 ${Object.entries(fields).map(([k,[label,min,max,step]])=>'<label class="mtvalue">'+label+'<output data-mat="'+k+'out"></output><input data-mat="'+k+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')}
 <div class="mtbar">${[['wrap','Tile edges'],['flipY','Flip green'],['invert','Invert height']].map(([k,label])=>'<label><input type="checkbox" data-mat="'+k+'">'+label+'</label>').join('')}</div>
 <output role="status" data-mat="status"></output></article></div>
 <div class="mtmaps">${names.map(k=>'<article class="glass"><canvas data-mat="'+k+'view" aria-label="'+k+'"></canvas><button disabled data-mat="'+k+'">'+k[0].toUpperCase()+k.slice(1)+' PNG</button></article>').join('')}</div>
 <small>Each map is a separate PNG. Lighting settings stay in preview. Shader-specific packing and registration are separate steps.</small></section>`
 const el=k=>root.querySelector('[data-mat="'+k+'"]')
 const canvas=el('stage')
 function draw(c,data){
  if(c.width!==image.width||c.height!==image.height){c.width=image.width;c.height=image.height}
  c.getContext('2d').putImageData(new ImageData(data,image.width,image.height),0,0)
 }
 function relight(){
  if(!image||!layers)return
  draw(canvas,light(image,layers,...direction))
  el('direction').textContent='X '+direction[0].toFixed(2)+' · Y '+direction[1].toFixed(2)
 }
 function controls(){
  el('source').value=byId(state.asset)?state.asset:''
  el('preset').value=Object.keys(presets).find(p=>Object.keys(fields).every(k=>state[k]===presets[p][k]))??''
  for(const k of Object.keys(fields)){
   el(k).value=state[k];el(k+'out').textContent=state[k].toFixed(2)
  }
  for(const k of ['wrap','flipY','invert'])el(k).checked=state[k]
  el('undo').disabled=!undo.length;el('redo').disabled=!redo.length
 }
 function render(settings){
  if(!image)return
  layers=maps(image,settings)
  for(const k of names)draw(el(k+'view'),layers[k])
  relight()
 }
 async function update(){
  const seq=++ticket,source=byId(state.asset)
  controls()
  cancelAnimationFrame(scheduled)
  image=layers=null
  for(const k of [...names,'save'])el(k).disabled=true
  for(const c of root.querySelectorAll('canvas'))c.width=1,c.height=1
  el('size').textContent=''
  el('status').textContent='Loading PNG…'
  try{
   if(!source)throw Error('Source missing. Choose a project texture.')
   if(!decoded.has(source.id)){
    verifyPng(source)
    const img=new Image();img.src=source.data;await img.decode()
    if(!active||seq!==ticket)return
    if(img.naturalWidth!==source.width||img.naturalHeight!==source.height)throw Error('PNG dimensions changed.')
    const c=document.createElement('canvas');c.width=source.width;c.height=source.height
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0)
    if(decoded.size>=4)decoded.delete(decoded.keys().next().value)
    decoded.set(source.id,ctx.getImageData(0,0,c.width,c.height))
   }
   image=decoded.get(source.id)
   el('size').textContent=image.width+' × '+image.height+' px'
   render(state)
   for(const k of [...names,'save'])el(k).disabled=false
   el('status').textContent='Edits save one material in this project. Source pixels stay unchanged.'
  }catch(e){if(active&&seq===ticket)el('status').textContent=e.message}
 }
 function persist(){project.materialDesign={...state};save()}
 function commit(patch){
  const next=material({...state,...patch})
  if(JSON.stringify(next)===JSON.stringify(state)){render(state);return}
  undo.push(state);if(undo.length>40)undo.shift()
  redo.length=0;state=next;persist();update()
 }
 function restore(a,b){if(a.length){b.push(state);state=a.pop();persist();update()}}
 el('undo').onclick=()=>restore(undo,redo);el('redo').onclick=()=>restore(redo,undo)
 el('save').onclick=()=>{persist();toast('Material added to project')}
 el('source').onchange=e=>commit({asset:e.target.value})
 el('preset').onchange=e=>{if(e.target.value)commit(presets[e.target.value]);else controls()}
 for(const k of Object.keys(fields)){
  el(k).oninput=e=>{
   const value=e.target.valueAsNumber
   el(k+'out').textContent=value.toFixed(2);el('preset').value=''
   cancelAnimationFrame(scheduled)
   scheduled=requestAnimationFrame(()=>render({...state,[k]:value}))
  }
  el(k).onchange=e=>commit({[k]:e.target.valueAsNumber})
 }
 for(const k of ['wrap','flipY','invert'])el(k).onchange=e=>commit({[k]:e.target.checked})
 for(const k of names)el(k).onclick=()=>{
  const stem=byId(state.asset).name.replace(/\.png$/i,'').replace(/[^a-z0-9_-]/gi,'_').slice(0,80).toLowerCase()||'tile'
  el(k+'view').toBlob(blob=>{if(active){if(blob)download(stem+'_'+k+'.png',blob);else toast('PNG encoding failed')}},'image/png')
 }
 function move(x,y){
  direction=[x,y].map(n=>Math.max(-1,Math.min(1,n)))
  relight()
 }
 function point(e){
  const r=canvas.getBoundingClientRect()
  move(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height)
 }
 canvas.onpointerdown=e=>{if(e.button===0){canvas.setPointerCapture(e.pointerId);point(e)}}
 canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))point(e)}
 canvas.onkeydown=e=>{
  const d={ArrowUp:[0,.1],ArrowDown:[0,-.1],ArrowRight:[.1,0],ArrowLeft:[-.1,0]}[e.key]
  if(d){e.preventDefault();move(direction[0]+d[0],direction[1]+d[1])}
 }
 el('center').onclick=()=>move(0,0)
 update()
 return ()=>{active=false;cancelAnimationFrame(scheduled);decoded.clear()}
}
