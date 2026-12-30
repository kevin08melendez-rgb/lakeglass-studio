const curves=['Linear','Smooth','Ease in','Ease out','Hold']
const defaults={frame:0,x:50,y:50,zoom:1,fade:0,subtitle:'',curve:'Smooth',asset:''}
const bounds={frame:[0,36000],x:[0,100],y:[0,100],zoom:[1,12],fade:[0,100]}
export function validateCamera(s){
  if(s?.schema!=='lg.camera.1'||![12,24,25,30,60].includes(s.fps)||
    !Array.isArray(s.keys)||!s.keys.length||s.keys.length>256||s.keys[0]?.frame!==0)
    throw Error('Expected a camera track with a key at frame 0')
  let previous=-1
  for(const k of s.keys){
    if(!k||!Number.isInteger(k.frame)||k.frame<=previous||!curves.includes(k.curve)||
      typeof k.subtitle!=='string'||k.subtitle.length>240||typeof k.asset!=='string'||k.asset.length>256||
      !Object.entries(bounds).every(([field,[lo,hi]])=>Number.isFinite(k[field])&&k[field]>=lo&&k[field]<=hi))
        throw Error('Invalid or unordered camera key')
    previous=k.frame
  }
  return s
}
export function sample(keys,frame){
  const right=keys.findIndex(k=>k.frame>frame)
  if(right<=0)return {...(right===0?keys[0]:keys.at(-1))}
  const a=keys[right-1],b=keys[right],u=(frame-a.frame)/(b.frame-a.frame)
  const t=({'Linear':u,'Smooth':u*u*(3-2*u),'Ease in':u*u,'Ease out':u*(2-u),'Hold':0})[a.curve]
  const k={...a,frame}
  for(const field of ['x','y','zoom','fade'])k[field]=a[field]+(b[field]-a[field])*t
  return k
}
export function cameraTemplate(asset=''){
  return {schema:'lg.camera.1',fps:24,keys:[
    {...defaults,asset,fade:100},
    {...defaults,asset,frame:18},
    {...defaults,asset,frame:120,x:70,y:40,zoom:1.65}
  ]}
}

export function mount({root,project,save,toast,esc,download}){
  const assets=project.assets.filter(a=>/^data:image\/(webp|png|jpeg);base64,/i.test(a.data))
  const images=new Map(assets.map(a=>[a.id,a]))
  const host=document.createElement('div')
  host.className='lgcinema'
  root.replaceChildren(host)
  const $=s=>host.querySelector(s)
  let doc
  try{doc=validateCamera(structuredClone(project.cameraTrack??cameraTemplate(assets[0]?.id)))}
  catch(e){host.textContent=e.message+'. Restore a project backup.';return}
  let frame=0,raf=0,speed=1,loop=false
  const undo=[],redo=[]
  const end=()=>doc.keys.at(-1).frame
  const options=(list,value)=>list.map(v=>`<option ${v===value?'selected':''}>${v}</option>`).join('')
  function stop(){
    cancelAnimationFrame(raf)
    raf=0
    if($('#cinePlay'))$('#cinePlay').textContent='▶ Play'
  }
  function paint(){
    const k=sample(doc.keys,frame)
    const scene=$('.cineimage')
    if(scene.dataset.source!==k.asset){
      scene.dataset.source=k.asset
      const a=images.get(k.asset)
      if(a)scene.src=a.data
      else scene.removeAttribute('src')
      scene.hidden=!a
      $('.cineempty').textContent=a?'':k.asset?'Missing backdrop · Choose a texture':'Set a texture on this key'
    }
    scene.style.transformOrigin=k.x+'% '+k.y+'%'
    scene.style.transform='scale('+k.zoom+')'
    $('.cineblack').style.opacity=k.fade/100
    $('.cinetext').textContent=k.subtitle
    $('#cineTrack').value=frame
    $('#cinePosition').value=frame
    $('#cineReadout').textContent=(frame/doc.fps).toFixed(2)+' s   /   '+(end()/doc.fps).toFixed(2)+' s   ·   '+k.zoom.toFixed(2)+'×'
    const keyed=doc.keys.some(v=>v.frame===frame)
    $('#cineDelete').disabled=!keyed||!frame
    $('#cineSet').textContent=keyed?'Update key':'Insert key'
    host.querySelectorAll('[data-cineframe]').forEach(b=>b.classList.toggle('active',+b.dataset.cineframe===frame))
  }
  function inspect(){
    $('#cineFields').disabled=false
    const k=sample(doc.keys,frame)
    const number=(key,label,step)=>`<label>${label}<input required type="number" name="${key}" min="${bounds[key][0]}" max="${bounds[key][1]}" step="${step}" value="${+k[key].toFixed(4)}"></label>`
    $('#cineFields').innerHTML=`
      <h2>Frame ${frame}</h2>
      <label>Backdrop<select name="asset"><option value="">No texture</option>
      ${assets.map(a=>`<option value="${esc(a.id)}" ${k.asset===a.id?'selected':''}>${esc(a.name)}</option>`).join('')}</select></label>
      <div class="cinepair">${number('x','Focus X %','any')}${number('y','Focus Y %','any')}
        ${number('zoom','Zoom','any')}${number('fade','Black %','any')}</div>
      <label>Ease to next<select name="curve">${options(curves,k.curve)}</select></label>
      <label>Subtitle<textarea name="subtitle" maxlength="240" rows="3">${esc(k.subtitle)}</textarea></label>
      <div class="cinerow"><button class="primary" id="cineSet" type="submit"></button><button type="button" class="danger" id="cineDelete">Delete</button></div>
      <small>Apply changes before seeking. Subtitles and textures hold until the next key.</small>`
    $('#cineDelete').onclick=()=>{
      if(frame&&confirm('Delete this camera key?'))edit(n=>n.keys=n.keys.filter(v=>v.frame!==frame))
    }
    paint()
  }
  function seek(f){
    stop()
    frame=Math.min(36000,Math.max(0,Math.round(f)))
    inspect()
  }
  function play(){
    if(raf){seek(frame);return}
    if(frame>=end())frame=0
    const first=frame,start=performance.now()
    $('#cinePlay').textContent='Pause'
    $('#cineFields').disabled=true
    function step(now){
      const f=first+Math.floor(Math.max(0,now-start)*doc.fps*speed/1000)
      if(f>end()&&!loop){seek(end());return}
      const next=f%(end()+1)
      if(next!==frame){frame=next;paint()}
      raf=requestAnimationFrame(step)
    }
    paint();raf=requestAnimationFrame(step)
  }
  function edit(fn){
    const n=structuredClone(doc)
    fn(n)
    try{validateCamera(n)}catch(e){toast(e.message);return}
    undo.push(doc)
    if(undo.length>50)undo.shift()
    redo.length=0
    commit(n)
  }
  function commit(n){
    doc=n;project.cameraTrack=structuredClone(n)
    save();draw()
  }
  function restore(a,b){
    if(a.length){b.push(doc);commit(a.pop())}
  }
  function draw(){
    stop()
    host.innerHTML=`
      <div class="cinerow"><h2>Camera timeline</h2><button id="cineUndo" ${undo.length?'':'disabled'}>Undo</button>
      <button id="cineRedo" ${redo.length?'':'disabled'}>Redo</button><button id="cineImport">Import</button><button id="cineExport">Export JSON</button></div>
      <p>2D storyboard · Project textures · Frame-based camera and subtitles</p>
      <div class="cinegrid"><section class="glass panel">
        <div class="cineview"><img class="cineimage" alt=""><span class="cineempty"></span><div class="cineblack"></div><div class="cinetext"></div></div>
        <div class="cinerow"><button id="cinePlay" class="primary" ${!end()?'disabled':''}></button>
        <button id="cineBack">−1</button><button id="cineNext">+1</button>
        <label>Frame <input id="cinePosition" type="number" min="0" max="36000"></label>
        <span id="cineReadout"></span></div>
        <div class="cineticks">${doc.keys.map(k=>`<i style="left:${100*k.frame/(end()||1)}%"></i>`).join('')}</div>
        <input type="range" id="cineTrack" min="0" max="${end()}" aria-label="Scrub frames">
        <div class="cinerow"><label>FPS <select id="cineFps">${options([12,24,25,30,60],doc.fps)}</select></label>
        <label>Speed <select id="cineSpeed">${options([.25,.5,1,2],speed)}</select> ×</label>
        <label><input type="checkbox" id="cineLoop" ${loop?'checked':''}> Loop</label></div>
        <h2>Keys</h2><div class="cinekeys">${doc.keys.map(k=>`<button data-cineframe="${k.frame}">◆ ${k.frame}</button>`).join('')}</div>
        <p class="muted">Enter a frame beyond the last key to extend the shot. Increase zoom to pan between focal points.</p>
      </section>
      <form class="glass panel" id="cineEditor"><fieldset id="cineFields"></fieldset></form></div>`
    $('#cineUndo').onclick=()=>restore(undo,redo)
    $('#cineRedo').onclick=()=>restore(redo,undo)
    $('#cinePosition').onchange=e=>seek(+e.target.value)
    $('#cineTrack').oninput=e=>seek(+e.target.value)
    $('#cineFps').onchange=e=>edit(n=>n.fps=+e.target.value)
    $('#cineSpeed').onchange=e=>{seek(frame);speed=+e.target.value}
    $('#cineLoop').onchange=e=>loop=e.target.checked
    $('#cinePlay').onclick=play
    $('#cineNext').onclick=()=>seek(frame+1)
    $('#cineBack').onclick=()=>seek(frame-1)
    host.querySelectorAll('[data-cineframe]').forEach(b=>b.onclick=()=>seek(+b.dataset.cineframe))
    $('#cineEditor').onsubmit=e=>{
      e.preventDefault()
      if(raf)return
      const data=Object.fromEntries(new FormData(e.target))
      for(const k of ['x','y','zoom','fade'])data[k]=+data[k]
      data.frame=frame
      edit(n=>{
        n.keys=n.keys.filter(k=>k.frame!==frame)
        n.keys.push(data)
        n.keys.sort((a,b)=>a.frame-b.frame)
      })
    }
    $('#cineExport').onclick=()=>{
      if(doc.keys.some(k=>k.asset&&!images.has(k.asset)))return toast('Reassign missing textures before export')
      download('camera.lg.json',JSON.stringify(validateCamera(doc),null,2))
    }
    $('#cineImport').onclick=()=>{
      const input=document.createElement('input')
      input.type='file';input.accept='.json'
      input.onchange=async()=>{
        try{
          const f=input.files[0]
          if(f.size>1048576)throw Error('Maximum file size is 1 MB')
          const n=validateCamera(JSON.parse(await f.text()))
          if(host.isConnected&&confirm('Replace camera track?')){frame=0;edit(t=>{t.fps=n.fps;t.keys=n.keys})}
        }catch(err){toast(err.message)}
      }
      input.click()
    }
    inspect()
  }
  draw()
  return stop
}

