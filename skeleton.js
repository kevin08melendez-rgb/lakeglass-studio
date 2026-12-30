import * as viewport from './viewport.js'

const curves=['Linear','Smooth','Hold','Ease in','Ease out','Jump']
const axes=['x','y','z'],channels=['p','r','s']
const faces=[[4,5,7,6],[0,2,3,1],[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3]]
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
const text=(s,n)=>typeof s==='string'&&s.trim().length&&s.length<=n
const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max
const vector=(v,lo,hi)=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&n>=lo&&n<=hi)
const rest=()=>({p:[0,0,0],r:[0,0,0],s:[1,1,1],ease:'Smooth'})
const newClip=name=>({name,fps:24,end:48,loop:true,tracks:[]})
export const library=()=>({schema:'lg.skeleton.1',clips:[newClip('Motion')],poses:[]})
function value(k){
 if(!vector(k?.p,-2048,2048)||!vector(k.r,-3600,3600)||!vector(k.s,.01,10)||!curves.includes(k.ease))
  throw Error('Check position ±2048, rotation ±3600°, scale 0.01–10 and easing.')
 return {p:k.p.slice(),r:k.r.slice(),s:k.s.slice(),ease:k.ease}
}
export function validate(data){
 if(data?.schema!=='lg.skeleton.1'||!Array.isArray(data.clips)||!int(data.clips.length,1,24)||!Array.isArray(data.poses)||data.poses.length>24)
  throw Error('Expected a Lakeglass motion library with 1–24 clips and up to 24 poses.')
 let total=0
 function group(items,pose){
  const names=new Set()
  return items.map(c=>{
   if(!text(c?.name,60)||names.has(c.name)||!Array.isArray(c.tracks)||c.tracks.length>64)throw Error('Use unique names and up to 64 bones per clip.')
   names.add(c.name)
   if(!pose&&(!int(c.fps,1,120)||!int(c.end,1,36000)||typeof c.loop!=='boolean'))throw Error('Use 1–120 fps and an end frame from 1 to 36000.')
   const ids=new Set()
   const tracks=c.tracks.map(t=>{
    if(!text(t?.part,160)||ids.has(t.part)||!Array.isArray(t.keys)||!t.keys.length||pose&&t.keys.length!==1)throw Error('Invalid or duplicate bone track.')
    ids.add(t.part)
    total+=t.keys.length
    if(total>4096)throw Error('A library can contain up to 4096 keys.')
    let last=-1
    const keys=t.keys.map(k=>{
     if(!int(k?.frame,0,pose?0:c.end)||k.frame<=last)throw Error('Keep keys ordered, unique and inside the clip.')
     last=k.frame
     return {frame:k.frame,...value(k)}
    })
    return {part:t.part,keys}
   })
   if(pose)return {name:c.name,tracks}
   const clip={name:c.name,fps:c.fps,end:c.end,loop:c.loop,tracks}
   if(c.markers!==undefined){
    if(!Array.isArray(c.markers)||c.markers.length>128)throw Error('Use up to 128 markers per clip.')
    const frames=new Set()
    clip.markers=c.markers.map(m=>{
     if(!text(m?.name,60)||!int(m.frame,0,c.end)||frames.has(m.frame))throw Error('Use one named marker per frame inside the clip.')
     frames.add(m.frame)
     return {frame:m.frame,name:m.name}
    }).sort((a,b)=>a.frame-b.frame)
   }
   return clip
  })
 }
 return {schema:data.schema,clips:group(data.clips,false),poses:group(data.poses,true)}
}
export function sample(keys,frame){
 if(!keys?.length)return rest()
 let lo=0,hi=keys.length
 while(lo<hi){const m=(lo+hi)>>1;if(keys[m].frame<=frame)lo=m+1;else hi=m}
 if(!lo||lo===keys.length)return value(keys[lo?lo-1:0])
 const a=keys[lo-1],b=keys[lo]
 let t=(frame-a.frame)/(b.frame-a.frame)
 if(a.ease==='Hold')t=0
 if(a.ease==='Jump'&&t>0)t=1
 if(a.ease==='Smooth')t=t*t*(3-2*t)
 if(a.ease==='Ease in')t=t*t
 if(a.ease==='Ease out')t=1-(1-t)**2
 const out={ease:a.ease}
 for(const k of channels)out[k]=a[k].map((v,i)=>v+(b[k][i]-v)*t)
 return out
}
export function put(clip,part,frame,pose){
 let t=clip.tracks.find(t=>t.part===part)
 if(!t){t={part,keys:[]};clip.tracks.push(t)}
 t.keys=t.keys.filter(k=>k.frame!==frame)
 t.keys.push({frame,...value(pose)})
 t.keys.sort((a,b)=>a.frame-b.frame)
}
export function missing(data,parts){
 const ids=new Set(parts.map(q=>q.key))
 return [...new Set([...data.clips,...data.poses].flatMap(c=>c.tracks.map(t=>t.part)).filter(k=>!ids.has(k)))]
}

export function mirrorX(input){
 const v=value(input)
 v.p[0]=-v.p[0]||0
 v.r[1]=-v.r[1]||0
 v.r[2]=-v.r[2]||0
 return v
}
export function mirroredPose(pose,parts){
 const names=parts.map(q=>String(q.name).trim().toLowerCase())
 const side={left:'right',right:'left',l:'r',r:'l'}
 return {name:pose.name,tracks:pose.tracks.map(t=>{
  const i=parts.findIndex(q=>q.key===t.part)
  if(i<0)throw Error('Resolve missing pose tracks first.')
  const opposite=names[i].replace(/(^|[ ._-])(left|right|l|r)(?=$|[ ._-])/,(_,sep,name)=>sep+side[name])
  let j=names.indexOf(opposite)
  if(j<0||opposite===names[i])j=i
  else if(names.lastIndexOf(opposite)!==j||names.indexOf(names[i])!==names.lastIndexOf(names[i]))throw Error('Give paired bones unique names.')
  return {part:parts[j].key,keys:[{frame:0,...mirrorX(t.keys[0])}]}
 })}
}
export function transferKeys(clip,part,source,target,move){
 if(!int(target,0,clip.end)||source===target)throw Error('Choose a different target frame inside the clip.')
 const tracks=clip.tracks.filter(t=>(part===null||t.part===part)&&t.keys.some(k=>k.frame===source))
 if(!tracks.length)throw Error('Select an existing key first.')
 if(tracks.some(t=>t.keys.some(k=>k.frame===target)))throw Error('Target already has a key. Choose an empty frame.')
 for(const t of tracks){
  const original=t.keys.find(k=>k.frame===source)
  put(clip,t.part,target,original)
  if(move)t.keys=t.keys.filter(k=>k.frame!==source)
 }
}
export function retime(clip,end,reverse=false){
 if(!int(end,1,36000))throw Error('Use an end frame from 1 to 36000.')
 const map=f=>Math.round((reverse?clip.end-f:f)*end/clip.end)
 const flip={'Ease in':'Ease out','Ease out':'Ease in',Hold:'Jump',Jump:'Hold'}
 const remap=list=>{
  const out=list.map(k=>({...k,frame:map(k.frame)})).sort((a,b)=>a.frame-b.frame)
  if(out.some((k,i)=>i&&k.frame===out[i-1].frame))throw Error('Frames would collide. Choose a longer clip.')
  return out
 }
 const tracks=clip.tracks.map(t=>{
  const keys=remap(t.keys)
  if(reverse)keys.forEach((k,i)=>{
   // An outgoing curve belongs to the interval. Keep the unused tail setting at the tail.
   const ease=t.keys[i===keys.length-1?i:keys.length-2-i].ease
   k.ease=i===keys.length-1?ease:flip[ease]??ease
  })
  return {part:t.part,keys}
 })
 if(clip.markers)clip.markers=remap(clip.markers)
 clip.tracks=tracks
 clip.end=end
 return map
}

// Cache affine world transforms per bone. Child geometry inherits the parent's full transform.
const plus=(a,b)=>a.map((v,i)=>v+b[i])
const delta=(a,b)=>a.map((v,i)=>v-b[i])
const transform=(m,v)=>m[0].map((o,i)=>o+m[1][i]*v[0]+m[2][i]*v[1]+m[3][i]*v[2])
export function geometry(parts,clip,frame,applyModelPart){
 const definitions=new Map(parts.map(q=>[q.key,q]))
 const tracks=new Map(clip.tracks.map(t=>[t.part,t.keys]))
 const cache=new Map()
 function solve(q){
  if(cache.has(q.key))return cache.get(q.key)
  const pose=sample(tracks.get(q.key),frame)
  const input={key:q.key,parent:'',rotation:plus(q.rotation,pose.r),pivot:[0,0,0]}
  const linear=axes.map((_,i)=>applyModelPart(axes.map((_,j)=>i===j?pose.s[i]:0),input,[]))
  const offset=delta(plus(q.pivot,pose.p),transform([[0,0,0],...linear],q.pivot))
  let world=[offset,...linear]
  if(q.parent){
   const parent=solve(definitions.get(q.parent))
   const rot=[[0,0,0],...parent.slice(1)]
   world=[transform(parent,offset),...linear.map(v=>transform(rot,v))]
  }
  cache.set(q.key,world)
  return world
 }
 return parts.map(q=>{
  const m=solve(q)
  const corners=Array.from({length:8},(_,j)=>transform(m,axes.map((_,i)=>q[(1<<i)&j?'to':'from'][i])))
  if(corners.some(v=>!vector(v,-1e8,1e8)))throw Error('Inherited scale too large. Reduce a parent scale.')
  return {pivot:transform(m,q.pivot),corners}
 })
}
export function mount({root,project,builderData,upgradePart,applyModelPart,save,toast,esc,download}){
 if(project.builder!=null&&(!Array.isArray(project.builder.parts)||!int(project.builder.parts.length,1,64)||
  project.builder.parts.some(q=>![q?.from,q?.to].every(v=>vector(v,-10000,10000))))){
  root.textContent='Invalid builder geometry. Restore a project backup.';return
 }
 const model=structuredClone(project.builder??builderData(project)),parts=model.parts
 parts.forEach(upgradePart)
 const issues=viewport.issues(parts)
 if(issues.length){root.textContent=issues.join(' · ');return}
 let data
 try{data=validate(project.skeleton??library())}
 catch(e){root.textContent='Motion data preserved. '+e.message;return}
 let ci=0,selected=0,frame=0,rotation=[-37,22],center,radius,zoom=1,playing=false,handle,clock,drag,clipboard,closed=false
 const clip=()=>data.clips[ci],bone=()=>parts[selected]
 const keys=()=>clip().tracks.find(t=>t.part===bone().key)?.keys??[]
 const current=()=>sample(keys(),frame)
 const history=[],future=[]
 const input=(label,k,n,step)=>'<label>'+label+'<input type="number" step="'+step+'" data-sk="'+k+n+'"></label>'
 const btn=(k,s)=>'<button type="button" data-sk="'+k+'">'+s+'</button>'
 root.innerHTML=`<section class="lgsk">
  <div class="skrow"><h2>Skeleton studio</h2><select data-sk="clip" aria-label="Clip"></select>
  ${btn('new','New clip')+btn('clone','Duplicate')+btn('delete','Delete clip')+btn('undo','Undo')+btn('redo','Redo')+btn('import','Import')+btn('export','Export JSON')}
  <input type="file" data-sk="file" accept=".json" hidden></div>
  <div data-sk="warning"></div>
  <div class="sksplit">
   <div class="skstage"><canvas data-sk="mesh" aria-label="Orbiting rig preview"></canvas><canvas data-sk="lines" aria-hidden="true"></canvas>
    <span class="skbadge" data-sk="stats"></span><div class="skrow skfoot">${btn('fit','Fit pose')+btn('front','Front')}<label><input type="checkbox" data-sk="show" checked> Pivots</label></div>
   </div>
   <section class="glass skpanel">
    <label>Bone · builder part<select data-sk="part"></select></label><small data-sk="pivot"></small>
    <fieldset data-sk="fields">
    ${channels.map((k,i)=>'<strong>'+['Position · offset','Rotation · degrees','Scale · multiplier'][i]+'</strong><div class="sktriple">'+axes.map(n=>input(n.toUpperCase(),k,n,[.25,5,.05][i])).join('')+'</div>').join('')}
    <label>Outgoing curve<select data-sk="ease">${curves.map(x=>'<option>'+x+'</option>').join('')}</select></label>
    <div class="skrow">${btn('insert','◆ Set key')+btn('remove','Remove key')+btn('rest','Key rest')}</div>
    <div class="skrow">${btn('copy','Copy')+btn('paste','Paste')+btn('mirror','Mirror X')}</div>
    </fieldset>
    <small>Changing a transform or curve sets a key. Use Model builder to edit pivots and parents.</small>
   </section>
  </div>
  <section class="glass skpanel">
   <div class="skrow">${btn('play','Play')+btn('stepBack','−1')+btn('stepNext','+1')}
    <label>Frame<input data-sk="time" type="number" min="0" step="1"></label>
    <label>End<input data-sk="end" type="number" min="1" max="36000" step="1"></label>
    <label>FPS<input data-sk="fps" type="number" min="1" max="120" step="1"></label>
    <select data-sk="speed" aria-label="Playback speed"><option value=".25">¼×</option><option value=".5">½×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
    <label><input type="checkbox" data-sk="loop">Loop</label><output data-sk="count"></output>
   </div>
   <input type="range" data-sk="scrub" min="0" step="1" aria-label="Scrub clip">
   <div class="skrows" data-sk="sheet"></div>
   <div class="skrow">
    ${btn('prevKey','◀ Key')+btn('nextKey','Key ▶')}
    <label>Target frame<input type="number" data-sk="dest" min="0" value="12" step="1"></label>
    <label><input type="checkbox" data-sk="all">All bones</label>
    ${btn('duplicateKey','Duplicate keys')+btn('moveKey','Move keys')}
   </div>
   <div class="skrow">
    ${btn('reverse','Reverse clip')+btn('stretch','Scale timing')}
    <select data-sk="markers" aria-label="Jump to marker"></select>
    ${btn('mark','Add marker')+btn('unmark','Remove marker')}
   </div>
   <div class="skrow"><label>Clip name<input data-sk="name" maxlength="60"></label>${btn('pose','Capture pose')}
    <select data-sk="poses" aria-label="Pose library"></select>
    <label>Blend %<input data-sk="blend" type="number" min="1" max="100" value="100"></label>
    ${btn('apply','Key pose')+btn('keyMirror','Key mirrored pose')+btn('forget','Remove pose')}
   </div>
  </section></section>`
 const el=k=>root.querySelector('[data-sk="'+k+'"]')
 const canvas=el('mesh'),overlay=el('lines'),gpu=viewport.renderer(canvas),ctx=overlay.getContext('2d')
 function draw(fit=false){
  if(closed)return
  const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(devicePixelRatio,2)
  if(!w||!h)return
  for(const c of [canvas,overlay]){
   if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
  }
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h)
  let world
  try{world=geometry(parts,clip(),frame,applyModelPart)}
  catch(e){gpu.draw([],w,h);el('stats').textContent=e.message;return}
  if(fit||!center){
   const vertices=world.flatMap(b=>b.corners)
   center=axes.map((_,i)=>{const v=vertices.map(x=>x[i]);return (Math.max(...v)+Math.min(...v))/2})
   radius=Math.max(.001,...vertices.map(v=>Math.hypot(...delta(v,center))))
   zoom=1
  }
  const projectPoint=viewport.camera(rotation,center,radius,0,zoom,[0,0],w,h)
  const items=[],pivots=world.map(b=>projectPoint(b.pivot))
  world.forEach((box,index)=>{
   const verts=box.corners.map(projectPoint)
   faces.forEach((indices,i)=>{
    const [a,b,c,d]=indices.map(j=>verts[j])
    const color=(selected===index?[.29,.93,.83]:[.5,.69,.87]).map(v=>v*[.95,.69,.78,.84,.55,1][i])
    for(const points of [[a,b,c],[a,c,d]])items.push({points,color,z:points.reduce((sum,v)=>sum+v[2],0)/3})
   })
  })
  gpu.draw(items,w,h)
  if(el('show').checked){
   ctx.lineWidth=2;ctx.strokeStyle='#ffe2a2'
   for(const [i,q] of parts.entries()){
    const parent=parts.findIndex(n=>n.key===q.parent)
    if(parent<0)continue
    ctx.beginPath();ctx.moveTo(...pivots[i].slice(0,2));ctx.lineTo(...pivots[parent].slice(0,2));ctx.stroke()
   }
   pivots.forEach(([x,y],i)=>{
    ctx.beginPath();ctx.arc(x,y,i===selected?6:4,0,Math.PI*2);ctx.fillStyle=selected===i?'#ffcc5e':'#fff';ctx.fill();ctx.strokeStyle='#164055';ctx.stroke()
   })
  }
  el('stats').textContent=gpu.name+' · '+parts.length+' bones · '+(frame/clip().fps).toFixed(2)+' s'
 }
 function tickUI(){
  el('time').value=el('scrub').value=frame
  const marked=clip().markers?.some(m=>m.frame===frame)
  el('markers').value=marked?frame:''
  el('mark').textContent=marked?'Rename marker':'Add marker'
  el('unmark').disabled=!marked
  el('prevKey').disabled=!keys().some(k=>k.frame<frame)
  el('nextKey').disabled=!keys().some(k=>k.frame>frame)
  el('sheet').style.setProperty('--frame',100*frame/clip().end+'%')
  const v=current()
  for(const k of channels)axes.forEach((axis,i)=>el(k+axis).value=+v[k][i].toFixed(5))
  el('ease').value=v.ease;el('remove').disabled=!keys().some(k=>k.frame===frame)
  el('paste').disabled=!clipboard
  draw()
 }
 const option=(title,i)=>'<option value="'+i+'">'+esc(title)+'</option>'
 function controls(){
  frame=clamp(frame,0,clip().end)
  const prior=el('poses').selectedIndex
  el('poses').innerHTML=data.poses.map((p,i)=>option(p.name,i)).join('')
  el('poses').selectedIndex=clamp(prior,0,data.poses.length-1)
  el('forget').disabled=el('apply').disabled=el('keyMirror').disabled=!data.poses.length
  el('markers').innerHTML='<option value="">Jump to marker</option>'+(clip().markers??[]).map(m=>option(m.frame+' · '+m.name,m.frame)).join('')
  el('clip').innerHTML=data.clips.map((c,i)=>option(c.name,i)).join('');el('clip').value=ci
  el('new').disabled=el('clone').disabled=data.clips.length>=24;el('delete').disabled=data.clips.length===1
  el('part').innerHTML=parts.map((q,i)=>option((i+1)+' · '+q.name,i)).join('');el('part').value=selected
  const parent=parts.find(q=>q.key===bone().parent)
  el('pivot').textContent=(parent?'Parent '+parent.name:'Root')+' · Pivot '+bone().pivot.join(', ')
  el('undo').disabled=!history.length;el('redo').disabled=!future.length
  el('dest').max=el('time').max=el('scrub').max=el('end').value=clip().end
  el('fps').value=clip().fps;el('name').value=clip().name;el('loop').checked=clip().loop
  el('count').textContent=clip().tracks.reduce((n,t)=>n+t.keys.length,0)+' keys'
  const lost=missing(data,parts)
  el('warning').innerHTML=lost.length?'Missing '+lost.length+' builder part(s). Restore the model or '+btn('prune','Remove orphan tracks'):''
  if(lost.length)el('prune').onclick=()=>{if(confirm('Remove orphan tracks from all clips and poses?'))edit(d=>{for(const c of [...d.poses,...d.clips])c.tracks=c.tracks.filter(t=>!lost.includes(t.part))})}
  el('sheet').innerHTML=parts.map((q,i)=>{
   const t=clip().tracks.find(t=>t.part===q.key)
   return '<div class="sktrack '+(i===selected?'skactive':'')+'"><button data-i="'+i+'">'+esc(q.name)+'</button><div data-lane="'+i+'">'+
    (t?.keys??[]).map(k=>'<button title="Frame '+k.frame+'" data-key="'+k.frame+'" style="left:'+100*k.frame/clip().end+'%">◆</button>').join('')+'</div></div>'
  }).join('')
  tickUI()
 }

 const state=()=>({data,ci,selected,frame})
 function publish(){
  project.builder=model;project.skeleton=data;save();controls()
 }
 function pause(){
  playing=false;cancelAnimationFrame(handle);el('play').textContent='Play';el('fields').disabled=false
 }
 function edit(change){
  pause()
  const old=state(),d=structuredClone(data)
  try{
   change(d,d.clips[ci])
   data=validate(d)
  }catch(e){({data,ci,selected,frame}=old);toast(e.message);controls();return false}
  history.push(old);if(history.length>24)history.shift()
  future.length=0;publish();return true
 }
 function restore(from,to){
  pause();if(!from.length)return
  to.push(state());({data,ci,selected,frame}=from.pop());publish()
 }
 function key(v){edit((d,c)=>put(c,bone().key,frame,v))}
 el('fields').onchange=e=>{
  const field=e.target.dataset.sk,v=current()
  if(field==='ease')v.ease=e.target.value
  else if(/^[prs][xyz]$/.test(field))v[field[0]][axes.indexOf(field[1])]=e.target.valueAsNumber
  else return
  key(v)
 }
 el('insert').onclick=()=>key(current())
 el('rest').onclick=()=>key(rest())
 el('remove').onclick=()=>edit((d,c)=>{
  const t=c.tracks.find(t=>t.part===bone().key)
  t.keys=t.keys.filter(k=>k.frame!==frame)
  c.tracks=c.tracks.filter(t=>t.keys.length)
 })
 el('copy').onclick=()=>{clipboard=current();el('paste').disabled=false;toast('Bone pose copied')}
 el('paste').onclick=()=>{if(clipboard)key(clipboard)}
 el('mirror').onclick=()=>key(mirrorX(current()))
 el('undo').onclick=()=>restore(history,future)
 el('redo').onclick=()=>restore(future,history)
 el('part').onchange=e=>{pause();selected=+e.target.value;controls()}
 el('clip').onchange=e=>{pause();ci=+e.target.value;frame=0;controls();draw(true)}
 for(const k of ['name','fps','end','loop'])el(k).onchange=e=>edit((d,c)=>{
  c[k]=k==='name'?e.target.value.trim():k==='loop'?e.target.checked:e.target.valueAsNumber
 })
 for(const k of ['new','clone'])el(k).onclick=()=>{
  pause()
  const name=prompt('Clip name')
  if(name)edit((d,c)=>{
   d.clips.push(k==='clone'?{...structuredClone(c),name:name.trim()}:newClip(name.trim()))
   ci=d.clips.length-1;frame=0
  })
 }
 el('delete').onclick=()=>{if(confirm('Delete current clip?'))edit(d=>{d.clips.splice(ci,1);ci=0;frame=0})}
 el('pose').onclick=()=>{
  pause()
  const name=prompt('Pose name')
  if(name&&edit((d,c)=>{
   const pose={name:name.trim(),tracks:[]}
   for(const part of parts)put(pose,part.key,0,sample(c.tracks.find(t=>t.part===part.key)?.keys,frame))
   d.poses.push(pose)
  }))el('poses').selectedIndex=data.poses.length-1
 }
 for(const action of ['apply','keyMirror'])el(action).onclick=()=>edit((d,c)=>{
  const selectedPose=d.poses[el('poses').selectedIndex]
  const pose=action==='apply'?selectedPose:mirroredPose(selectedPose,parts)
  const mix=el('blend').valueAsNumber
  if(!int(mix,1,100))throw Error('Choose a blend from 1 to 100%.')
  for(const t of pose.tracks){
   const a=sample(c.tracks.find(track=>track.part===t.part)?.keys,frame)
   put(c,t.part,frame,mix===100?t.keys[0]:sample([{...a,frame:0,ease:'Linear'},{...t.keys[0],frame:100}],mix))
  }
 })
 el('forget').onclick=()=>{if(confirm('Delete the selected pose?'))edit(d=>d.poses.splice(el('poses').selectedIndex,1))}
 function seek(n){pause();frame=clamp(Math.round(n),0,clip().end);tickUI()}
 el('stepBack').onclick=()=>seek(frame-1)
 el('stepNext').onclick=()=>seek(frame+1)
 el('prevKey').onclick=()=>seek(keys().findLast(k=>k.frame<frame).frame)
 el('nextKey').onclick=()=>seek(keys().find(k=>k.frame>frame).frame)
 for(const op of ['moveKey','duplicateKey'])el(op).onclick=()=>edit((d,c)=>{
  const target=el('dest').valueAsNumber
  transferKeys(c,el('all').checked?null:bone().key,frame,target,op==='moveKey')
  frame=target
 })
 el('reverse').onclick=()=>edit((d,c)=>{frame=retime(c,c.end,true)(frame)})
 el('stretch').onclick=()=>{
  pause()
  const end=prompt('New end frame for the whole clip',clip().end)
  if(end!==null)edit((d,c)=>{frame=retime(c,Number(end))(frame)})
 }
 el('markers').onchange=e=>{if(e.target.value!=='')seek(+e.target.value)}
 el('mark').onclick=()=>{
  pause()
  const name=prompt('Marker name',clip().markers?.find(m=>m.frame===frame)?.name??'')
  if(name!==null)edit((d,c)=>{c.markers=[...(c.markers??[]).filter(m=>m.frame!==frame),{frame,name:name.trim()}]})
 }
 el('unmark').onclick=()=>edit((d,c)=>{c.markers=c.markers.filter(m=>m.frame!==frame)})
 el('time').onchange=e=>seek(+e.target.value)
 el('scrub').oninput=e=>seek(+e.target.value)
 el('sheet').onclick=e=>{
  const row=e.target.closest('[data-lane]'),button=e.target.closest('[data-i]')
  if(!row&&!button)return
  pause()
  if(row){
   selected=+row.dataset.lane
   const rect=row.getBoundingClientRect()
   frame=e.target.dataset.key!==undefined?+e.target.dataset.key:clamp(Math.round((e.clientX-rect.left)/rect.width*clip().end),0,clip().end)
  }else selected=+button.dataset.i
  controls()
 }
 function advance(now){
  if(!playing)return
  const step=1000/clip().fps/+el('speed').value,count=Math.floor((now-clock)/step)
  if(count>0){
   frame+=count;clock+=count*step
   if(frame>clip().end){
    if(clip().loop)frame%=clip().end+1
    else {frame=clip().end;pause()}
   }
   tickUI()
  }
  if(playing)handle=requestAnimationFrame(advance)
 }
 el('play').onclick=()=>{
  if(playing)return pause()
  if(frame===clip().end)seek(0)
  playing=true;el('play').textContent='Pause';el('fields').disabled=true
  clock=performance.now();handle=requestAnimationFrame(advance)
 }
 el('speed').onchange=()=>clock=performance.now()
 el('fit').onclick=()=>draw(true)
 el('front').onclick=()=>{rotation=[0,0];draw(true)}
 el('show').onchange=()=>draw()
 canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,rotation}
 }
 canvas.onpointermove=e=>{
  if(!drag)return
  rotation=[drag.rotation[0]+(e.clientX-drag.x)*.5,clamp(drag.rotation[1]+(e.clientY-drag.y)*.5,-90,90)];draw()
 }
 canvas.onlostpointercapture=()=>drag=null
 canvas.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.05,20);draw()}
 el('export').onclick=()=>{
  pause()
  if(missing(data,parts).length)return toast('Resolve missing bone tracks before export.')
  download('motions.lg.json',JSON.stringify(validate(data)))
 }
 el('import').onclick=()=>{pause();el('file').click()}
 el('file').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  try{
   if(file.size>4000000)throw Error('Choose a motion library under 4 MB.')
   const next=validate(JSON.parse(await file.text()))
   if(closed)return
   if(missing(next,parts).length)throw Error('This library references other builder parts. Import the original project first.')
   if(confirm('Replace all clips and poses?'))edit(d=>{Object.assign(d,next);ci=0;frame=0})
  }catch(error){if(!closed)toast(error.message)}
 }
 const obs=new ResizeObserver(()=>draw()),onVisibility=()=>{if(document.hidden)pause()}
 controls();obs.observe(canvas);document.addEventListener('visibilitychange',onVisibility)
 return ()=>{closed=true;pause();obs.disconnect();gpu.dispose();document.removeEventListener('visibilitychange',onVisibility)}
}
