import {zip} from './pack.js'

const categories=['master','music','records','weather','blocks','hostile','neutral','players','ambient','voice','ui']
const namespace=s=>typeof s==='string'&&/^[a-z0-9_-][a-z0-9_.-]{0,62}$/.test(s)
const path=s=>typeof s==='string'&&s.length<=112&&/^[a-z0-9_-][a-z0-9_.-]*(\/[a-z0-9_-][a-z0-9_.-]*)*$/.test(s)&&!s.endsWith('.ogg')
const variant=name=>({name,weight:1,volume:1,pitch:1,attenuation_distance:16,stream:false,preload:false})
const newEvent=(key,name)=>({key,category:'ui',subtitle:'',replace:false,sounds:[variant(name)]})
const limits={weight:[1,10000],volume:[.01,1],pitch:[.5,2],attenuation_distance:[1,256]}
const fileLimit=12*1024*1024,bankLimit=48*1024*1024
export const starter=ns=>({schema:'lg.sounds.1',namespace:namespace(ns)?ns:'harbor',events:[newEvent('ui.click','ui/click')]})

// Rebuild metadata from the allowlist. Never persist a File, local path, URL or audio payload.
export function validateBank(bank){
 if(bank?.schema!=='lg.sounds.1'||!namespace(bank.namespace)||!Array.isArray(bank.events)||!bank.events.length||bank.events.length>48)throw Error('Use a valid namespace and 1–48 events.')
 const keys=new Set()
 const events=bank.events.map(e=>{
  if(!path(e?.key)||keys.has(e.key))throw Error('Use unique lowercase event IDs without a namespace.')
  keys.add(e.key)
  if(!categories.includes(e.category)||typeof e.replace!=='boolean'||typeof e.subtitle!=='string'||!/^[a-z0-9_.-]{0,140}$/.test(e.subtitle))throw Error('Check category, replace setting and subtitle key.')
  if(!Array.isArray(e.sounds)||!e.sounds.length||e.sounds.length>16)throw Error('Each event needs 1–16 variants.')
  const seen=new Set()
  const sounds=e.sounds.map(v=>{
   if(!path(v?.name)||seen.has(v.name))throw Error('Use a unique path like ui/click, without .ogg.')
   seen.add(v.name)
   if(typeof v.stream!=='boolean'||typeof v.preload!=='boolean'||(v.stream&&v.preload))throw Error('Choose either streaming or preloading.')
   for(const [key,[lo,hi]] of Object.entries(limits)){
    const n=v[key]
    if(!Number.isFinite(n)||n<lo||n>hi||(['weight','attenuation_distance'].includes(key)&&!Number.isInteger(n)))throw Error(key+' must be '+lo+'–'+hi+'.')
   }
   const {name,weight,volume,pitch,attenuation_distance,stream,preload}=v
   return {name,weight,volume,pitch,attenuation_distance,stream,preload}
  })
  return {key:e.key,category:e.category,subtitle:e.subtitle,replace:e.replace,sounds}
 })
 return {schema:'lg.sounds.1',namespace:bank.namespace,events}
}
export function soundJson(input){
 const b=validateBank(input)
 return Object.fromEntries(b.events.map(e=>[e.key,{
  replace:e.replace,...(e.subtitle?{subtitle:e.subtitle}:{}),
  sounds:e.sounds.map(v=>({...v,name:b.namespace+':'+v.name}))
 }]))
}
export function pick(sounds,value){
 if(!Number.isFinite(value)||value<0||value>=1)throw Error('Expected a sample between zero and one, excluding one.')
 let p=value*sounds.reduce((sum,v)=>sum+v.weight,0)
 return sounds.findIndex(v=>(p-=v.weight)<0)
}
export function vorbis(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<58||bytes.length>fileLimit)throw Error('Choose an Ogg Vorbis file up to 12 MiB.')
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 const serial=d.getUint32(14,true)
 let offset=0,pages=0,ended=false
 while(offset<bytes.length){
  if(ended||offset+27>bytes.length||d.getUint32(offset)!==0x4f676753||bytes[offset+4]!==0||
   d.getUint32(offset+14,true)!==serial||d.getUint32(offset+18,true)!==pages++)throw Error('Expected a single intact Ogg stream.')
  const count=bytes[offset+26]
  let size=27+count
  for(let i=0;i<count;i++)size+=bytes[offset+27+i]
  if(!Number.isFinite(size)||offset+size>bytes.length)throw Error('Incomplete Ogg page.')
  ended=!!(bytes[offset+5]&4)
  offset+=size
 }
 if(!ended||pages<2||bytes[5]!==2||bytes[26]!==1||bytes[27]!==30||bytes[28]!==1||
    String.fromCharCode(...bytes.subarray(29,35))!=='vorbis'||d.getUint32(35,true)!==0)throw Error('Use Ogg Vorbis audio, not Opus or a renamed WAV.')
 const channels=bytes[39],rate=d.getUint32(40,true)
 if(![1,2].includes(channels)||rate<8000||rate>192000)throw Error('Use mono or stereo audio at 8–192 kHz.')
 return {channels,rate}
}
const names=b=>new Set(b.events.flatMap(e=>e.sounds.map(v=>v.name)))
export function soundPack(input,clips,version){
 const b=validateBank(input),base='assets/'+b.namespace+'/'
 if(version!=='26.3')throw Error('Target 26.3 only.')
 const files=[['pack.mcmeta',JSON.stringify({pack:{description:'Lakeglass sound events',min_format:[97,1],max_format:[97,1]}})],
  [base+'sounds.json',JSON.stringify(soundJson(b),null,2)]]
 let size=0
 for(const key of names(b)){
  const bytes=clips.get(key)
  if(!bytes)throw Error('Attach a file for '+key+'.')
  vorbis(bytes)
  if((size+=bytes.length)>bankLimit)throw Error('Keep unique files within 48 MiB.')
  files.push([base+'sounds/'+key+'.ogg',bytes])
 }
 return files
}

export function mount({root,project,save,download,esc,toast}){
 let bank,ei=0,vi=0,epoch=0,url=null,audio=null
 try{bank=validateBank(project.soundBank??starter(project.namespace))}catch(e){root.textContent=e.message;return}
 const clips=new Map(),undo=[],redo=[]
 const $=s=>root.querySelector(s)
 function stop(){
  if(audio){audio.pause();audio.removeAttribute('src');audio.load();audio=null}
  if(url)URL.revokeObjectURL(url)
  url=null
 }
 function message(t){$('#seInfo').textContent=t}
 function store(){project.soundBank=structuredClone(bank);save()}
 function change(mutator,nextEvent=ei,nextVariant=vi){
  const next=structuredClone(bank)
  mutator(next.events[nextEvent],next)
  const valid=validateBank(next)
  undo.push(bank);if(undo.length>30)undo.shift()
  bank=valid;redo.length=0;ei=nextEvent;vi=nextVariant
  store();show()
 }
 function history(from,to){
  if(!from.length)return
  to.push(bank);bank=from.pop();ei=vi=0;store();show()
 }
 function show(){
  epoch++;stop()
  const keys=names(bank)
  for(const k of clips.keys())if(!keys.has(k))clips.delete(k)
  const event=bank.events[ei],selected=event.sounds[vi],sum=event.sounds.reduce((n,v)=>n+v.weight,0)
  const options=(list,current)=>list.map((v,i)=>'<option value="'+i+'" '+(current===i?'selected':'')+'>'+esc(v)+'</option>').join('')
  const field=(label,k,value)=>'<label>'+label+'<input data-meta="'+k+'" value="'+esc(value)+'"></label>'
  const check=(title,k,value)=>'<label class="seCheck"><input type="checkbox" data-meta="'+k+'" '+(value?'checked':'')+'>'+title+'</label>'
  root.innerHTML=`<section class="seLab">
    <header><h2>Sound events</h2><button id="seUndo" ${!undo.length?'disabled':''}>Undo</button><button id="seRedo" ${!redo.length?'disabled':''}>Redo</button><button id="seSave">Save design</button><button id="seJson">Download sounds.json</button><button class="primary" id="sePack" ${clips.size!==keys.size||project.version!=='26.3'?'disabled':''}>Build ZIP</button></header>
    <div class="seCols"><article class="glass">
    <h3>Event library</h3>
    ${field('Namespace','namespace',bank.namespace)}
    <select id="seEvent" aria-label="Sound event">${options(bank.events.map(e=>e.key),ei)}</select>
    <div class="seRow"><button id="seNew" ${bank.events.length>=48?'disabled':''}>+ Event</button><button id="seDelete" ${bank.events.length===1?'disabled':''}>Remove event</button></div>
    ${field('Event ID','key',event.key)}
    <label>Playback category<select id="seCategory">${options(categories,categories.indexOf(event.category))}</select></label>
    ${field('Subtitle translation key','subtitle',event.subtitle)}
    ${check('Replace previous event definition','replace',event.replace)}
    <small>Set the playback category in your mod. Add the subtitle translation to your language file.</small>
    </article><article class="glass">
    <div class="seRow"><h3>Weighted variants</h3><button id="seAddVariant" ${event.sounds.length>=16?'disabled':''}>+ Variant</button><button id="seRemove" ${event.sounds.length===1?'disabled':''}>Remove variant</button></div>
    <div class="seVariants">${event.sounds.map((v,i)=>'<button data-variant="'+i+'" aria-pressed="'+(vi===i)+'"><b>'+esc(v.name)+'</b><span>'+(v.weight/sum*100).toFixed(1)+'% · '+(clips.has(v.name)?'Attached':'No file')+'</span></button>').join('')}</div>
    ${field('Sound path · omit sounds/ and .ogg','name',selected.name)}
    <div class="seParams">${Object.entries(limits).map(([k,[min,max]])=>'<label>'+({weight:'Weight',volume:'Volume',pitch:'Pitch',attenuation_distance:'Attenuation distance'})[k]+'<input type="number" data-meta="'+k+'" min="'+min+'" max="'+max+'" step="'+(min<1?'.01':'1')+'" value="'+selected[k]+'"></label>').join('')}</div>
    <div class="seRow">${check('Stream','stream',selected.stream)}${check('Preload','preload',selected.preload)}</div>
    <label>Choose original Ogg Vorbis audio for this path<input id="seFile" type="file" accept=".ogg,audio/ogg"></label>
    <div class="seRow"><button id="sePlay" ${!clips.has(selected.name)?'disabled':''}>Play variant</button><button id="seRandom" ${event.sounds.some(v=>!clips.has(v.name))?'disabled':''}>Play weighted pick</button><button id="seStop">Stop</button><button id="seDetach" ${!clips.has(selected.name)?'disabled':''}>Detach</button></div>
    <small>Use only files you own or can redistribute. Local audio leaves memory when you switch tools. Project saves and sync contain settings only. Reattach files after returning.</small>
    </article></div>
    <article class="glass"><output id="seInfo" role="status"></output>
    <details><summary>Generated sounds.json</summary><pre>${esc(JSON.stringify(soundJson(bank),null,2))}</pre></details></article>
   </section>`
  message((project.soundBank?'':'Example · ')+clips.size+' / '+keys.size+' paths attached. '+(project.version!=='26.3'?'ZIP requires 26.3.':'JSON can be downloaded before attaching audio.'))
 }
 function play(v){
  stop()
  url=URL.createObjectURL(new Blob([clips.get(v.name)],{type:'audio/ogg'}))
  audio=new Audio(url)
  const player=audio
  player.volume=v.volume;player.preservesPitch=false;player.playbackRate=v.pitch
  message('Playing '+v.name)
  player.onended=()=>{if(player===audio){stop();message('Playback finished.')}}
  player.play().catch(()=>{if(player===audio){stop();message('Browser could not play this file.')}})
 }
 async function attach(file,path){
  if(!file)return
  const ticket=++epoch
  if(file.size>fileLimit||[...clips].reduce((n,[k,b])=>n+(k===path?0:b.length),file.size)>bankLimit)throw Error('Use up to 12 MiB per file and 48 MiB total.')
  if(!file.name.toLowerCase().endsWith('.ogg'))throw Error('Choose a .ogg file.')
  if(clips.has(path)&&!confirm('Replace the file assigned to '+path+' in all events?'))return
  message('Checking Ogg Vorbis header and stream…')
  const bytes=new Uint8Array(await file.arrayBuffer())
  if(ticket!==epoch)return
  const {channels,rate}=vorbis(bytes)
  // Ask the browser for metadata without decoding the full clip into PCM.
  const probe=new Audio(),probeUrl=URL.createObjectURL(new Blob([bytes],{type:'audio/ogg'}))
  try{
   await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Audio metadata timed out.')),8000)
    probe.onloadedmetadata=()=>{clearTimeout(timer);resolve()}
    probe.onerror=()=>{clearTimeout(timer);reject(Error('This browser cannot read this Ogg Vorbis clip.'))}
    probe.preload='metadata';probe.src=probeUrl
   })
  }catch(e){if(ticket===epoch)throw e;return}
  finally{probe.onerror=null;probe.onloadedmetadata=null;probe.removeAttribute('src');probe.load();URL.revokeObjectURL(probeUrl)}
  if(ticket!==epoch)return
  clips.set(path,bytes);show()
  message(path+' · '+rate+' Hz · '+(channels===1?'mono':'stereo · use mono for positional playback')+' · '+clips.size+' / '+names(bank).size+' paths attached.')
 }
 root.onchange=async e=>{
  const t=e.target,k=t.dataset.meta
  try{
   if(t.id==='seFile'){const file=t.files[0];t.value='';await attach(file,bank.events[ei].sounds[vi].name);return}
   if(t.id==='seEvent'){ei=+t.value;vi=0;show();return}
   if(t.id==='seCategory'){change(ev=>ev.category=categories[+t.value]);return}
   if(!k)return
   const v=t.type==='checkbox'?t.checked:t.type==='number'?t.valueAsNumber:t.value.trim()
   change((ev,next)=>{
    const target=k==='namespace'?next:['key','subtitle','replace'].includes(k)?ev:ev.sounds[vi]
    target[k]=v
    if(k==='preload'&&v)target.stream=false
    if(k==='stream'&&v)target.preload=false
   })
  }catch(err){if(root.isConnected){show();message(err.message);toast(err.message)}}
 }
 root.onclick=e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return
  const event=bank.events[ei],v=event.sounds[vi]
  try{
   if(b.dataset.variant!==undefined){vi=+b.dataset.variant;show();return}
   switch(b.id){
    case 'seUndo':history(undo,redo);break
    case 'seRedo':history(redo,undo);break
    case 'seSave':store();message('Event settings saved. Audio is local to this view.');break
    case 'seJson':download('sounds.json',JSON.stringify(soundJson(bank),null,2));break
    case 'sePack':download(bank.namespace+'-sounds.zip',zip(soundPack(bank,clips,project.version)));break
    case 'seNew':{
     let n=1;while(bank.events.some(ev=>ev.key==='event.'+n)||names(bank).has('event_'+n))n++
     change((_,next)=>next.events.push(newEvent('event.'+n,'event_'+n)),bank.events.length,0);break
    }
    case 'seDelete':if(confirm('Remove this event? Unused local files will be detached.'))change((_,next)=>next.events.splice(ei,1),0,0);break
    case 'seAddVariant':{
     let n=1;while(names(bank).has('variant_'+n))n++
     change(ev=>ev.sounds.push(variant('variant_'+n)),ei,event.sounds.length);break
    }
    case 'seRemove':if(confirm('Remove this variant?'))change(ev=>ev.sounds.splice(vi,1),ei,0);break
    case 'sePlay':play(v);break
    case 'seRandom':play(event.sounds[pick(event.sounds,Math.random())]);break
    case 'seStop':stop();message('Stopped');break
    case 'seDetach':clips.delete(v.name);show();break
   }
  }catch(err){message(err.message);toast(err.message)}
 }
 show()
 return ()=>{epoch++;stop();clips.clear();root.onchange=root.onclick=null}
}

