import {plan} from './flipbook.js'
import {dictionary} from './targets.js'
const enc=new TextEncoder()
const table=Uint32Array.from({length:256},(_,i)=>{
 for(let bit=0;bit<8;bit++)i=(i>>>1)^((i&1)?0xedb88320:0)
 return i
})
function crc32(bytes){
 let k=0xffffffff
 for(const b of bytes)k=(k>>>8)^table[(k^b)&255]
 return (k^0xffffffff)>>>0
}
// Stored ZIP entries keep already compressed PNGs intact. Only generated ASCII paths.
export function zip(entries){
 const files=[],central=[],seen=new Set()
 let offset=0,length=0
 if(!entries.length||entries.length>1024)throw Error('Choose 1–1024 files')
 for(const [path,data] of entries){
  if((!/^[a-z0-9._/-]{1,220}$/.test(path)&&!['GeneratedEvent.java','LakeglassGraph.java'].includes(path))||path.split('/').some(k=>!k||k==='.'||k==='..')||seen.has(path))throw Error('Unsafe or duplicate output path • '+path)
  seen.add(path)
  const name=enc.encode(path),bytes=typeof data==='string'?enc.encode(data):data
  if(!(bytes instanceof Uint8Array)||offset+bytes.length>64000000)throw Error('Invalid content or pack exceeds 64 MB')
  const crc=crc32(bytes)
  for(const directory of [false,true]){
   const h=new DataView(new ArrayBuffer(directory?46:30)),i=directory?6:4
   const word=(p,n)=>h.setUint16(p,n,true),long=(p,n)=>h.setUint32(p,n,true)
   long(0,directory?0x02014b50:0x04034b50)
   if(directory){word(4,20);long(42,offset)}
   word(i,20);word(i+8,33);long(i+10,crc);long(i+14,bytes.length);long(i+18,bytes.length);word(i+22,name.length)
   if(directory){central.push(h,name);length+=46+name.length}
   else files.push(h,name,bytes)
  }
  offset+=30+name.length+bytes.length
 }
 const tail=new DataView(new ArrayBuffer(22))
 tail.setUint32(0,0x06054b50,true)
 for(const n of [8,10])tail.setUint16(n,entries.length,true)
 tail.setUint32(12,length,true);tail.setUint32(16,offset,true)
 return new Blob([...files,...central,tail],{type:'application/zip'})
}
export function paths(p,ns,kind){
 if(p.version!=='26.3')throw Error('Only the inspected 26.3 target is available.')
 if(!/^[a-z0-9_-][a-z0-9_.-]{0,62}$/.test(ns)||!['block','item','gui','entity'].includes(kind))throw Error('Check namespace and texture directory')
 const base='assets/'+ns+'/',prefix=base+'textures/'+kind+'/'
 const rows=[['pack.mcmeta',JSON.stringify({pack:{description:p.name,min_format:[97,1],max_format:[97,1]}})]]
 if(p.translation){
  if(!/^[a-z]{2,3}_[a-z]{2,4}$/.test(p.translation.locale))throw Error('Check locale')
  rows.push([base+'lang/'+p.translation.locale+'.json',JSON.stringify(dictionary(p.translation.text),null,2)])
 }
 const textures=p.assets.filter(a=>a.type==='texture')
 for(const a of textures){
  if(!/^[a-z0-9_-][a-z0-9_.-]*\.png$/.test(a.name))throw Error('Use lowercase PNG names without spaces • '+a.name)
  rows.push([prefix+a.name,a])
 }
 if(p.flipbook?.frames?.length){
  plan(p.flipbook,new Map(textures.map(a=>[a.id,a])))
  const path=prefix+p.flipbook.name+'.png'
  rows.push([path,'strip'],[path+'.mcmeta','meta'])
 }
 if(rows.length===1)throw Error('Add a texture or save a translation first')
 if(new Set(rows.map(x=>x[0])).size!==rows.length)throw Error('Duplicate texture or animation output name')
 return rows
}
async function build(rows,p){
 const images=new Map(),entries=[]
 for(const [path,a] of rows){
  if(typeof a==='string'){entries.push([path,a]);continue}
  if(!/^data:image\/png;base64,/.test(a.data)||a.data.length>2000000)throw Error('Invalid PNG • '+path)
  const bytes=Uint8Array.from(atob(a.data.split(',')[1]),c=>c.charCodeAt(0))
  const v=new DataView(bytes.buffer)
  if(v.getUint32(0)!==0x89504e47||v.getUint32(16)!==a.width||v.getUint32(20)!==a.height||Math.max(a.width,a.height)>1024)throw Error('PNG dimensions differ • '+path)
  const image=new Image();image.src=a.data;await image.decode()
  if(images.has(a.id))throw Error('Duplicate texture identifier')
  images.set(a.id,image);entries.push([path,bytes])
 }
 const strip=entries.find(e=>e[1]==='strip')
 if(strip){
  const {width,height,sources,metadata}=plan(p.flipbook,images)
  const canvas=Object.assign(document.createElement('canvas'),{width,height})
  const ctx=canvas.getContext('2d')
  sources.forEach((key,i)=>ctx.drawImage(images.get(key),0,i*width))
  strip[1]=new Uint8Array(await (await new Promise(resolve=>canvas.toBlob(resolve))).arrayBuffer())
  entries.find(e=>e[1]==='meta')[1]=JSON.stringify(metadata)
 }
 return zip(entries)
}
export function mount({root,project:p,download,save,esc}){
 root.innerHTML=`<section class="glass bench"><h2>Resource pack</h2>
 <p>Minecraft 26.3 · format 97.1 · experimental until tested in game</p>
 <article><div class="row"><label>Namespace<input maxlength="63" value="${esc(p.packOptions?.ns??p.fabricProfile?.id??p.namespace)}"></label>
 <label>Texture directory<select><option>block</option><option>item</option><option>gui</option><option>entity</option></select></label>
 <button class="primary">Build ZIP</button></div>
 <p>Includes project PNGs, saved translations and the texture timeline. Assets need matching references in game. Only include files you can redistribute.</p>
 <output></output><pre></pre></article></section>`
 const ns=root.querySelector('input'),kind=root.querySelector('select'),btn=root.querySelector('button'),msg=root.querySelector('output'),list=root.querySelector('pre')
 if(['item','gui','entity'].includes(p.packOptions?.kind))kind.value=p.packOptions.kind
 function update(){
  try{
   const rows=paths(p,ns.value,kind.value)
   list.textContent=rows.map(r=>r[0]).join('\n')
   msg.textContent=rows.length+' files • review before export'
   btn.disabled=false
  }catch(e){list.textContent='';msg.textContent=e.message;btn.disabled=true}
 }
 ns.oninput=kind.onchange=update;update()
 btn.onclick=async()=>{
  btn.disabled=ns.disabled=kind.disabled=true
  try{
   const rows=paths(p,ns.value,kind.value)
   msg.textContent='Checking images…'
   const blob=await build(rows,p)
   if(!root.isConnected)return
   download(ns.value+'-resources.zip',blob)
   p.packOptions={ns:ns.value,kind:kind.value};save()
   msg.textContent='Built '+blob.size.toLocaleString()+' bytes'
  }catch(e){msg.textContent=e.message}
  finally{btn.disabled=ns.disabled=kind.disabled=false}
 }
}

