const MAX=128
const goodTime=n=>Number.isInteger(n)&&n>=1&&n<=1200
export function validateSequence(s) {
  if(!s||typeof s.name!=='string'||!/^[a-z0-9_-]{1,64}$/.test(s.name))throw Error('Use 1–64 lowercase letters, digits, underscores or hyphens.')
  if(!Array.isArray(s.frames)||s.frames.length>MAX||s.frames.some(f=>!f||typeof f.asset!=='string'||!goodTime(f.ticks)))throw Error('Expected up to 128 texture references with 1–1200 ticks each.')
  return s
}
export function plan(s,sizes){
  validateSequence(s)
  if(!s.frames.length)throw Error('Add a frame first.')
  const sources=[...new Set(s.frames.map(f=>f.asset))]
  let width
  for(const source of sources){
    const image=sizes.get(source)
    if(!image)throw Error('Replace or remove missing textures.')
    if(!Number.isInteger(image.width)||image.width<1||image.width>1024||image.width!==image.height)throw Error('Use square PNGs up to 1024 px.')
    if(width&&image.width!==width)throw Error('All frames must have the same dimensions.')
    width=image.width
  }
  const height=width*sources.length
  if(height>8192)throw Error('Strip exceeds 8192 px high. Reduce size or unique frames.')
  const frames=s.frames.map(f=>({index:sources.indexOf(f.asset),time:f.ticks}))
  return {sources,width,height,metadata:{animation:{frames}}}
}
export function frameAt(frames,ticks) {
  let offset=ticks%frames.reduce((n,f)=>n+f.ticks,0)
  for(let i=0;i<frames.length;i++){
    if(offset<frames[i].ticks)return i
    offset-=frames[i].ticks
  }
  return 0
}
export function mount({root,project,save,toast,esc,download}){
  let sequence
  try {sequence=validateSequence(project.flipbook??{name:'animated_tile',frames:[]})}
  catch(e){root.textContent='Timeline preserved. '+e.message;return}
  const textures=project.assets.filter(a=>a.type==='texture'&&typeof a.data==='string'&&/^data:image\/png;base64,/i.test(a.data))
  const library=new Map(textures.map(a=>[a.id,a]))
  let index=0,timer=0,alive=true,dragFrom=null
  const undo=[],redo=[]
  root.innerHTML=`<section class="lgflip">
    <header><h2>Texture timeline</h2><button data-f="undo">Undo</button><button data-f="redo">Redo</button></header>
    <div class="fbworkspace">
      <div class="glass fbpanel">
        <div class="fbcanvas"><img alt="" hidden><img alt="" hidden></div>
        <div class="fbrow"><button data-f="play" class="primary">Play</button>
        <select aria-label="Preview speed" data-f="speed"><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
        <label><input type="checkbox" data-f="onion"> Onion skin</label>
        <output data-f="counter"></output></div>
      </div>
      <div class="glass fbpanel">
        <h3>Frame inspector</h3>
        <label>Project PNG<select data-f="asset">${textures.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.name)+'</option>').join('')}</select></label>
        <div class="fbrow"><button data-f="add" class="primary">+ Append</button><button data-f="replace">Replace selected</button></div>
        <label>Duration in ticks · 20 per second<input type="number" min="1" max="1200" value="4" data-f="ticks"></label>
        <div class="fbrow"><button data-f="left">← Earlier</button><button data-f="right">Later →</button><button data-f="duplicate">Duplicate</button><button data-f="remove">Remove</button></div>
        <label>Output name<input maxlength="64" data-f="name" value="${esc(sequence.name)}"></label>
        <div class="fbrow"><button data-f="png">PNG strip</button><button data-f="meta">PNG.mcmeta</button></div>
        <small data-f="status" role="status"></small>
      </div>
    </div>
    <div class="glass fbpanel"><h3>Timeline</h3><div data-f="track" class="fbtrack"></div>
    <small>Drag frames to reorder or use Earlier and Later. Export both files into the same texture folder. Onion skin and speed affect preview only.</small></div>
  </section>`
  const el=k=>root.querySelector('[data-f="'+k+'"]')
  const [ghost,display]=root.querySelectorAll('.fbcanvas img')
  if(library.has(project.active))el('asset').value=project.active
  const frames=()=>sequence.frames
  const total=()=>frames().reduce((n,f)=>n+f.ticks,0)
  function preview(){
    const src=i=>library.get(frames()[i]?.asset)?.data
    function show(img,url){
      img.hidden=!url
      if(url&&img.getAttribute('src')!==url)img.src=url
      if(!url)img.removeAttribute('src')
    }
    show(display,src(index))
    show(ghost,el('onion').checked&&!timer&&index>0?src(index-1):null)
    display.style.opacity=ghost.hidden?'1':'.65'
    el('counter').textContent=frames().length?(index+1)+' / '+frames().length+' · '+(total()/20).toFixed(2)+' s':'No frames'
    for(const b of el('track').children)b.setAttribute('aria-pressed',String(+b.value===index))
  }
  function stop(){
    clearTimeout(timer);timer=0;el('play').textContent='Play'
  }
  function select(i){
    stop()
    index=Math.max(0,Math.min(i,frames().length-1))
    const f=frames()[index]
    if(f){
      el('ticks').value=f.ticks
      if(library.has(f.asset))el('asset').value=f.asset
    }
    el('left').disabled=!index
    el('right').disabled=index>=frames().length-1
    preview()
  }
  function render(){
    const list=frames()
    el('name').value=sequence.name
    el('track').innerHTML=list.map((f,i)=>{
      const a=library.get(f.asset)
      return `<button draggable="true" value="${i}" title="${esc(a?.name||'Missing PNG')}">${a?'<img loading="lazy" alt="" draggable="false" src="'+esc(a.data)+'">':'Missing'}<span>${i+1} · ${f.ticks}t</span></button>`
    }).join('')||'Append project PNG textures to build a loop.'
    el('add').disabled=!textures.length||list.length>=MAX
    el('replace').disabled=!textures.length||!list.length
    el('duplicate').disabled=!list.length||list.length>=MAX
    el('remove').disabled=!list.length
    el('undo').disabled=!undo.length
    el('redo').disabled=!redo.length
    const missing=list.some(f=>!library.has(f.asset))
    for(const k of ['play','png','meta'])el(k).disabled=!list.length||missing
    el('status').textContent=!textures.length?'Add PNG textures in Texture studio first.':missing?'Missing PNG. Replace or remove its frame.':'Export checks decoded dimensions. Use equal square PNGs.'
    select(index)
  }
  const snapshot=()=>({sequence:structuredClone(sequence),index})
  function commit(){
    project.flipbook=sequence
    save();render()
  }
  function change(fn){
    const before=snapshot()
    try{fn(frames());validateSequence(sequence)}
    catch(e){sequence=before.sequence;index=before.index;project.flipbook=sequence;render();toast(e.message);return}
    undo.push(before);if(undo.length>50)undo.shift()
    redo.length=0;commit()
  }
  function restore(from,to){
    to.push(snapshot())
    const previous=from.pop()
    sequence=previous.sequence;index=previous.index;commit()
  }
  el('undo').onclick=()=>restore(undo,redo)
  el('redo').onclick=()=>restore(redo,undo)
  el('add').onclick=()=>change(list=>{index=list.push({asset:el('asset').value,ticks:el('ticks').valueAsNumber})-1})
  el('replace').onclick=()=>change(list=>list[index].asset=el('asset').value)
  el('duplicate').onclick=()=>change(list=>{list.splice(index+1,0,{...list[index]});index++})
  el('remove').onclick=()=>{if(confirm('Remove this frame? Source textures are preserved.'))change(list=>list.splice(index,1))}
  el('ticks').onchange=e=>{if(frames().length)change(list=>list[index].ticks=e.target.valueAsNumber)}
  el('name').onchange=e=>change(()=>sequence.name=e.target.value)
  function move(from,to){
    if(from===to||!frames()[from]||!frames()[to])return
    change(list=>{list.splice(to,0,list.splice(from,1)[0]);index=to})
  }
  el('left').onclick=()=>move(index,index-1)
  el('right').onclick=()=>move(index,index+1)
  const track=el('track')
  track.onclick=e=>{const b=e.target.closest('button');if(b)select(+b.value)}
  track.ondragstart=e=>{dragFrom=+e.target.closest('button').value;e.dataTransfer.setData('text/plain',String(dragFrom))}
  track.ondragover=e=>{if(dragFrom!==null)e.preventDefault()}
  track.ondrop=e=>{e.preventDefault();const b=e.target.closest('button');if(b&&dragFrom!==null)move(dragFrom,+b.value);dragFrom=null}
  track.ondragend=()=>dragFrom=null
  el('onion').onchange=preview
  el('speed').onchange=()=>select(index)
  el('play').onclick=()=>{
    if(timer)return select(index)
    const start=performance.now(),speed=+el('speed').value
    const offset=frames().slice(0,index).reduce((n,f)=>n+f.ticks,0)
    el('play').textContent='Pause'
    function tick(){
      const pos=(offset+(performance.now()-start)*speed/50)%total()
      index=frameAt(frames(),pos)
      const end=frames().slice(0,index+1).reduce((n,f)=>n+f.ticks,0)
      timer=setTimeout(tick,Math.max(10,(end-pos)*50/speed))
      preview()
    }
    tick()
  }
  async function output(png){
    const original=snapshot().sequence
    const images=new Map()
    try{
      for(const f of original.frames){
        if(!alive)return
        if(images.has(f.asset))continue
        const image=new Image()
        image.src=library.get(f.asset).data
        await image.decode()
        images.set(f.asset,image)
        plan({...original,frames:original.frames.filter(v=>images.has(v.asset))},images)
      }
      const {width,height,sources,metadata}=plan(original,images)
      const name=original.name+'.png'
      let blob
      if(png){
        const canvas=document.createElement('canvas')
        canvas.width=width;canvas.height=height
        const ctx=canvas.getContext('2d')
        sources.forEach((asset,i)=>ctx.drawImage(images.get(asset),0,i*width))
        blob=await new Promise(resolve=>canvas.toBlob(resolve))
        if(!blob)throw Error('PNG encoding failed.')
      }
      if(!alive)return
      if(JSON.stringify(sequence)!==JSON.stringify(original))throw Error('Timeline changed. Export again.')
      download(png?name:name+'.mcmeta',png?blob:JSON.stringify(metadata,null,2))
      el('status').textContent=width+' × '+height+' · '+sources.length+' unique frames. Export both files after edits.'
    }catch(e){if(alive)el('status').textContent=e.message}
  }
  el('png').onclick=()=>output(true)
  el('meta').onclick=()=>output(false)
  render()
  return ()=>{alive=false;stop()}
}

