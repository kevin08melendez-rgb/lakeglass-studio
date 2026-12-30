import {issues} from './viewport.js'

const faces=['south','north','west','east','up','down']
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const round=n=>Math.round(n*1e6)/1e6
const validUV=v=>Array.isArray(v)&&v.length===4&&v.every(n=>Number.isFinite(n)&&n>=0&&n<=16)&&v[2]>v[0]&&v[3]>v[1]
const full=()=>[0,0,16,16]
const sizeOK=n=>Number.isInteger(n)&&n>0&&n<=256

// One row at a time, tallest sources first. Preserve original order for equal sizes.
export function pack(textures,pad=1){
 if(!Array.isArray(textures)||!textures.length||textures.length>128)throw Error('Choose a project with 1–128 texture assets.')
 if(![0,1,2,4].includes(pad))throw Error('Invalid edge padding.')
 const ids=new Set()
 for(const t of textures){
  if(!sizeOK(t?.width)||!sizeOK(t?.height)||typeof t.id!=='string'||!t.id||ids.has(t.id)||typeof t.name!=='string')throw Error('Use unique texture IDs and PNG sizes up to 256 × 256.')
  ids.add(t.id)
 }
 const sorted=[...textures].sort((a,b)=>b.height-a.height||b.width-a.width)
 for(let side=16;side<=2048;side*=2){
  let x=0,y=0,row=0
  const regions=[]
  for(const {id,name,width,height} of sorted){
   const w=width+2*pad,h=height+2*pad
   if(x+w>side){y+=row;row=0;x=0}
   if(y+h>side||w>side)break
   regions.push({id,name,width,height,x:x+pad,y:y+pad})
   x+=w;row=Math.max(row,h)
  }
  if(regions.length===textures.length)return {side,pad,regions}
 }
 throw Error('Atlas exceeds 2048 × 2048. Reduce padding or use fewer textures.')
}
export function mapUV(uv,r,side){
 if(!validUV(uv))throw Error('Expected a positive UV rectangle inside 0–16.')
 if(!Number.isInteger(side)||side<16||side>2048||side&(side-1)||
    !sizeOK(r?.width)||!sizeOK(r?.height)||![r.x,r.y].every(n=>Number.isInteger(n)&&n>=0)||
    r.x+r.width>side||r.y+r.height>side)throw Error('Invalid atlas region.')
 const result=uv.map((n,i)=>round(((i%2?r.y:r.x)*16+n*(i%2?r.height:r.width))/side))
 if(!validUV(result))throw Error('UV region is too small for this atlas. Enlarge the selection.')
 return result
}
export function faceNet(part){
 const [x,y,z]=part.to.map((n,i)=>n-part.from[i])
 if(![x,y,z].every(n=>Number.isFinite(n)&&n>0))throw Error('Expected a positive cuboid size.')
 const k=16/Math.max(2*(x+z),y+z)
 const rect=(a,b,w,h)=>[a,b,a+w,b+h].map(n=>round(n*k))
 const result={west:rect(0,z,z,y),south:rect(z,z,x,y),east:rect(z+x,z,z,y),north:rect(2*z+x,z,x,y),up:rect(z,0,x,z),down:rect(z+x,0,x,z)}
 if(!Object.values(result).every(validUV))throw Error('Part dimensions too uneven for a six-face net.')
 return result
}
export function mapping(layout,parts){
 const regions=new Map(layout.regions.map(r=>[r.id,r]))
 return {schema:'lg.atlas.1',image:'texture_atlas.png',...layout,parts:parts.map((q,i)=>({
  key:q.key,name:q.name,faces:Object.fromEntries(faces.map(f=>{
   const face=q.faces[f],source=face.texture||q.texture,r=regions.get(source)
   if(!r||!validUV(face.uv))throw Error('Assign a valid texture and UV to part '+(i+1)+' · '+f+'.')
   return [f,{source,uv:mapUV(face.uv,r,layout.side)}]
  }))
 }))}
}
export function dragUV(uv,mode,dx,dy,stepX,stepY){
 if(!validUV(uv))throw Error('Reset this UV first.')
 if(!['move','00','01','10','11'].includes(mode)||![dx,dy,stepX,stepY].every(Number.isFinite)||stepX<=0||stepY<=0)throw Error('Invalid UV drag.')
 const v=uv.slice()
 for(let i=0;i<2;i++){
  const step=i?stepY:stepX,d=i?dy:dx,move=Math.round(d/step)*step
  if(mode==='move'){
   const m=clamp(move,-uv[i],16-uv[i+2])
   v[i]+=m;v[i+2]+=m
  }else if(mode[i]==='0')v[i]=clamp(uv[i]+move,0,uv[i+2]-Math.min(step,uv[i+2]-uv[i]))
  else v[i+2]=clamp(uv[i+2]+move,uv[i]+Math.min(step,uv[i+2]-uv[i]),16)
 }
 const result=v.map(round)
 return validUV(result)?result:uv.slice()
}
export function verifyPng(t){
 const prefix='data:image/png;base64,'
 if(typeof t?.data!=='string'||!t.data.startsWith(prefix)||t.data.length>2000000||!sizeOK(t.width)||!sizeOK(t.height))throw Error('Invalid PNG source.')
 const head=Uint8Array.from(atob(t.data.slice(prefix.length,prefix.length+32)),c=>c.charCodeAt(0))
 const v=new DataView(head.buffer)
 if(head.length!==24||v.getUint32(0)!==0x89504e47||v.getUint32(4)!==0x0d0a1a0a||v.getUint32(8)!==13||
    v.getUint32(12)!==0x49484452||v.getUint32(16)!==t.width||v.getUint32(20)!==t.height)
  throw Error('PNG header or dimensions invalid • '+t.name)
}
function paintTile(c,image,r,pad){
 const {x,y,width:w,height:h}=r
 c.drawImage(image,x,y)
 if(!pad)return
 for(const i of [-1,0,1])for(const j of [-1,0,1]){
  if(!i&&!j)continue
  c.drawImage(image,i===1?w-1:0,j===1?h-1:0,i?1:w,j?1:h,x+(i===1?w:i===-1?-pad:0),y+(j===1?h:j===-1?-pad:0),i?pad:w,j?pad:h)
 }
}
export function mount({root,project,builderData,upgradePart,save,toast,esc,download}){
 const textures=project.assets.filter(a=>a.type==='texture')
 if(!textures.length){root.textContent='Create a texture in Texture studio before editing UVs.';return}
 if(project.builder!=null&&(!Array.isArray(project.builder.parts)||!project.builder.parts.length||project.builder.parts.length>64||
  project.builder.parts.some(q=>![q?.from,q?.to].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))))){
  root.textContent='Invalid model data. Restore a project backup.';return
 }
 const model=structuredClone(project.builder??builderData(project))
 model.parts.forEach(upgradePart)
 const errors=issues(model.parts)
 if(errors.length){root.textContent=errors.join(' · ');return}
 const pad=[0,1,2,4].includes(project.atlasPadding)?project.atlasPadding:1
 let layout
 try{layout=pack(textures,pad)}catch(e){root.textContent=e.message;return}
 const option=(v,s)=>'<option value="'+esc(v)+'">'+esc(s)+'</option>'
 root.innerHTML=`<section class="lgat">
  <div class="atbar"><h2>UV & texture atlas</h2><button data-at="undo">Undo</button><button data-at="redo">Redo</button>
   <label>Edge padding<select data-at="pad">${[0,1,2,4].map(n=>option(n,n+' px')).join('')}</select></label>
   <button data-at="png" disabled>PNG atlas</button><button data-at="json" class="primary" disabled>Mapping JSON</button>
  </div>
  <div class="atgrid">
   <article class="glass"><h3>Face region</h3>
    <div class="atbar">
     <label>Part<select data-at="part">${model.parts.map((p,i)=>option(i,(i+1)+' · '+p.name)).join('')}</select></label>
     <label>Side<select data-at="face">${faces.map(f=>option(f,f)).join('')}</select></label>
     <label>Texture<select data-at="texture">${option('','Part default')+textures.map(t=>option(t.id,t.name)).join('')}</select></label>
    </div>
    <div class="atatiles"><canvas data-at="uv" width="768" height="768" aria-label="Face UV rectangle"></canvas></div>
    <small>Drag the center to move or a corner to resize. Changes use texture pixel increments.</small>
    <div class="atfields">${['U min','V min','U max','V max'].map((n,i)=>'<label>'+n+'<input type="number" min="0" max="16" step="any" data-at="v'+i+'"></label>').join('')}</div>
    <div class="atbar"><button data-at="reset">Full face</button><button data-at="apply">Copy to all sides</button><button data-at="net">Unfold six faces</button></div>
   </article>
   <article class="glass"><h3>Atlas preview</h3><output data-at="summary"></output>
    <div class="atatiles"><canvas data-at="atlas" aria-label="Packed texture layout"></canvas><canvas data-at="highlight" aria-hidden="true"></canvas></div>
    <small>Tap a tile to assign it to the current face. Orange marks its UV region. PNG includes all project textures.</small>
    <div data-at="status" role="status"></div>
    <div class="atbar"><label><input type="checkbox" data-at="snap" checked> Pixel snap</label><label><input type="checkbox" data-at="overlay" checked> Show other faces</label></div>
   </article>
  </div></section>`
 const el=k=>root.querySelector('[data-at="'+k+'"]')
 const mesh=el('uv'),ctx=mesh.getContext('2d'),atlas=el('atlas'),overlay=el('highlight')
 const images=new Map(),undo=[],redo=[]
 let ready=false,closed=false,drag,problem=''
 const part=()=>model.parts[+el('part').value]
 const face=()=>part().faces[el('face').value]
 const source=()=>face().texture||part().texture
 const region=()=>layout.regions.find(r=>r.id===source())
 el('pad').value=pad
 function paint(){
  const r=region(),uv=face().uv
  ctx.clearRect(0,0,768,768)
  const mark=overlay.getContext('2d')
  mark.clearRect(0,0,overlay.width,overlay.height)
  if(!ready||!r)return
  ctx.imageSmoothingEnabled=false
  ctx.drawImage(images.get(r.id),0,0,768,768)
  if(r.width<=64&&r.height<=64){
   ctx.lineWidth=1;ctx.strokeStyle='#ffffff55';ctx.beginPath()
   for(let i=0;i<r.width;i++){ctx.moveTo(i*768/r.width,0);ctx.lineTo(i*768/r.width,768)}
   for(let i=0;i<r.height;i++){ctx.moveTo(0,i*768/r.height);ctx.lineTo(768,i*768/r.height)}
   ctx.stroke()
  }
  if(el('overlay').checked){
   ctx.lineWidth=3;ctx.strokeStyle='#82ffe3';ctx.setLineDash([8,6])
   for(const f of Object.values(part().faces)){
    if(f===face()||(f.texture||part().texture)!==r.id||!validUV(f.uv))continue
    const [x,y,u,v]=f.uv.map(n=>n*48);ctx.strokeRect(x,y,u-x,v-y)
   }
   ctx.setLineDash([])
  }
  if(!validUV(uv))return
  const [x,y,u,v]=uv.map(n=>n*48)
  ctx.fillStyle='#08243788';ctx.beginPath();ctx.rect(0,0,768,768);ctx.rect(x,y,u-x,v-y);ctx.fill('evenodd')
  ctx.strokeStyle='#ffce66';ctx.lineWidth=6;ctx.strokeRect(x,y,u-x,v-y)
  for(const a of [x,u])for(const b of [y,v]){ctx.fillStyle='#ffce66';ctx.fillRect(a-12,b-12,24,24)}
  const q=mapUV(uv,r,layout.side).map(n=>n*48)
  mark.strokeStyle='#ffb439';mark.lineWidth=5;mark.strokeRect(q[0],q[1],q[2]-q[0],q[3]-q[1])
 }
 function renderSheet(){
  atlas.width=atlas.height=layout.side;overlay.width=overlay.height=768
  const c=atlas.getContext('2d');c.imageSmoothingEnabled=false
  if(ready)for(const r of layout.regions)paintTile(c,images.get(r.id),r,layout.pad)
  el('summary').textContent=layout.side+' × '+layout.side+' px · '+layout.regions.length+' textures'
  paint()
 }
 function refresh(){
  el('texture').value=face().texture
  el('undo').disabled=!undo.length;el('redo').disabled=!redo.length
  for(let i=0;i<4;i++)el('v'+i).value=face().uv[i]
  el('png').disabled=!ready;el('json').disabled=true
  let message=problem||'Decoding textures…'
  if(ready){
   try{mapping(layout,model.parts);message='All faces mapped. Export both files after edits.';el('json').disabled=false}
   catch(e){message=e.message}
  }
  el('status').textContent=message
  paint()
 }
 const snapshot=()=>({index:+el('part').value,side:el('face').value,faces:structuredClone(part().faces),padding:layout.pad})
 function publish(){
  // Keep in-progress pointer gestures isolated from autosaves and project exports.
  project.builder=structuredClone(model);project.atlasPadding=layout.pad;save();refresh()
 }
 function commit(old){
  undo.push(old);if(undo.length>40)undo.shift()
  redo.length=0;publish()
 }
 function restore(a,b){
  if(!a.length||drag)return
  const old=a.pop()
  el('part').value=old.index;el('face').value=old.side
  b.push(snapshot());part().faces=old.faces
  if(old.padding!==layout.pad){
   layout=pack(textures,old.padding);el('pad').value=old.padding;renderSheet()
  }
  publish()
 }
 el('undo').onclick=()=>restore(undo,redo)
 el('redo').onclick=()=>restore(redo,undo)
 el('part').onchange=el('face').onchange=el('overlay').onchange=refresh
 el('reset').onclick=()=>{const old=snapshot();face().uv=full();commit(old)}
 el('texture').onchange=()=>{const old=snapshot();face().texture=el('texture').value;commit(old)}
 el('pad').onchange=()=>{
  try{const old=snapshot();layout=pack(textures,+el('pad').value);renderSheet();commit(old)}
  catch(e){el('pad').value=layout.pad;toast(e.message)}
 }
 for(let i=0;i<4;i++)el('v'+i).onchange=e=>{
  const old=snapshot(),uv=face().uv.slice()
  uv[i]=e.target.valueAsNumber
  if(!validUV(uv)){toast('Use an increasing rectangle between 0 and 16.');refresh();return}
  face().uv=uv;commit(old)
 }
 for(const op of ['apply','net'])el(op).onclick=()=>{
  if(!region()||!validUV(face().uv))return toast('Assign a valid source face first.')
  if(!confirm('Replace all six UVs and texture assignments on this part?'))return
  try{
   const old=snapshot(),r=source(),net=op==='net'?faceNet(part()):null,v=face().uv.slice()
   for(const f of faces){part().faces[f].texture=r;part().faces[f].uv=net?net[f]:v.slice()}
   commit(old)
  }catch(e){toast(e.message)}
 }
 function xy(e,canvas,length){
  const rect=canvas.getBoundingClientRect()
  return [(e.clientX-rect.left)*length/rect.width,(e.clientY-rect.top)*length/rect.height]
 }
 atlas.onclick=e=>{
  const [x,y]=xy(e,atlas,layout.side)
  const r=layout.regions.find(a=>x>=a.x&&x<a.x+a.width&&y>=a.y&&y<a.y+a.height)
  if(r){const old=snapshot();face().texture=r.id;commit(old)}
 }
 mesh.onpointerdown=e=>{
  if(drag||e.button!==0||!ready||!region()||!validUV(face().uv))return
  const [x,y]=xy(e,mesh,16),v=face().uv
  const edge=16*16/mesh.clientWidth
  let mode='move'
  for(const i of [0,1])for(const j of [0,1])if(Math.abs(x-v[i*2])<edge&&Math.abs(y-v[j*2+1])<edge)mode=''+i+j
  if(mode==='move'&&(x<v[0]||x>v[2]||y<v[1]||y>v[3]))return
  mesh.setPointerCapture(e.pointerId)
  drag={x,y,mode,v,old:snapshot(),id:e.pointerId}
  for(const node of root.querySelectorAll('button,select,input'))node.disabled=true
 }
 mesh.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const r=region()
  if(!r)return
  const [x,y]=xy(e,mesh,16),snap=el('snap').checked
  face().uv=dragUV(drag.v,drag.mode,x-drag.x,y-drag.y,snap?16/r.width:.01,snap?16/r.height:.01)
  for(let i=0;i<4;i++)el('v'+i).value=face().uv[i]
  paint()
 }
 mesh.onpointerup=mesh.onpointercancel=mesh.onlostpointercapture=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const {old,v}=drag;drag=null
  for(const node of root.querySelectorAll('button,select,input'))node.disabled=false
  if(e.type!=='pointerup')face().uv=v
  if(v.some((n,i)=>n!==face().uv[i]))commit(old)
  else refresh()
 }
 el('png').onclick=()=>atlas.toBlob(blob=>{if(!closed){if(blob)download('texture_atlas.png',blob);else toast('Atlas encoding failed.')}},'image/png')
 el('json').onclick=()=>{try{download('texture_atlas.json',JSON.stringify(mapping(layout,model.parts),null,2))}catch(e){toast(e.message)}}
 async function decode(){
  try{
   for(const t of textures){
    if(closed)return
    verifyPng(t)
    const image=new Image();image.src=t.data;await image.decode()
    if(image.naturalWidth!==t.width||image.naturalHeight!==t.height)throw Error('Wrong dimensions • '+t.name)
    images.set(t.id,image)
   }
   ready=true
  }catch(e){problem=e.message}
  if(!closed){renderSheet();refresh()}
 }
 renderSheet();refresh();decode()
 return ()=>{closed=true;images.clear()}
}
