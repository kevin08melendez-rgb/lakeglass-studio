const axes = ['X','Y','Z']
const faces = [[4,5,7,6],[0,2,3,1],[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3]]
const presets = {Orbit:[-35,25],Front:[0,0],Back:[180,0],Top:[0,90],Bottom:[0,-90],Left:[90,0],Right:[-90,0]}
const clamp = (v,lo,hi)=>Math.max(lo,Math.min(hi,v))
const rad = a=>a*Math.PI/180

export function issues(parts) {
  if (!Array.isArray(parts)||!parts.length||parts.length>64) return ['Expected 1–64 cuboids']
  const errors=[], keys=new Map(parts.map(q=>[q?.key,q]))
  for (const [index,q] of parts.entries()) {
    const warn = s=>errors.push('Part '+(index+1)+' · '+s)
    if (!q?.key || keys.get(q.key)!==q) warn('Missing or duplicate identifier')
    if (![q?.from,q?.to,q?.pivot,q?.rotation].every(v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=10000))) {
      warn('Invalid vector or value outside ±10000')
      continue
    }
    if (q.from.some((n,i)=>n>=q.to[i])) warn('Size must be positive')
    const seen=new Set([q.key])
    let parent=q.parent
    while(parent) {
      if (seen.has(parent)) {warn('Hierarchy cycle'); break}
      if (!keys.has(parent)) {warn('Unknown parent'); break}
      seen.add(parent)
      parent=keys.get(parent).parent
    }
  }
  return errors
}
export function shift(q,axis,amount) {
  for (const field of ['from','to','pivot']) q[field][axis]+=amount
}
export function camera([yaw,pitch],center,distance,fov,zoom,pan,w,h) {
  const a=rad(yaw), b=rad(pitch), s=Math.sin(a),c=Math.cos(a),t=Math.sin(b),u=Math.cos(b)
  const k=zoom*Math.min(w,h)*.42/distance
  return v=>{
    const [x,y,z]=v.map((n,i)=>n-center[i])
    const depth=z*c-x*s, d=y*t+depth*u
    const scale=k/(1-d/distance*Math.tan(rad(fov/2))*.66)
    return [w/2+pan[0]+scale*(x*c+z*s),h/2+pan[1]-scale*(y*u-depth*t),-d/distance*.45]
  }
}
export function hit(points,x,y) {
  const [a,b,c]=points
  const det=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
  if (Math.abs(det)<1e-6) return Infinity
  const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/det
  const v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/det
  return u<0||v<0||u+v>1 ? Infinity : u*a[2]+v*b[2]+(1-u-v)*c[2]
}
export function renderer(canvas) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true})
  if (!gl) {
    const ctx=canvas.getContext('2d')
    return {name:'Canvas',dispose(){},draw(items,w,h){
      ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0)
      ctx.clearRect(0,0,w,h)
      for(const {points,color} of items.sort((a,b)=>b.z-a.z)) {
        ctx.beginPath()
        points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y))
        ctx.fillStyle=ctx.strokeStyle='rgb('+color.map(v=>Math.round(v*255)).join(',')+')'
        if(points.length===2)ctx.stroke()
        else {ctx.closePath();ctx.fill();ctx.stroke()}
      }
    }}
  }
  const program=gl.createProgram()
  function shader(type,src){
    const sh=gl.createShader(type)
    gl.shaderSource(sh,'#version 300 es\n'+src)
    gl.compileShader(sh)
    if (!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh))
    gl.attachShader(program,sh)
    gl.deleteShader(sh)
  }
  shader(gl.VERTEX_SHADER,'layout(location=0) in vec3 p; layout(location=1) in vec3 rgb; out vec3 col; void main(){gl_Position=vec4(p,1.0);col=rgb;}')
  shader(gl.FRAGMENT_SHADER,'precision mediump float; in vec3 col; out vec4 outColor; void main(){outColor=vec4(col,1.0);}')
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const buffer=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  for(let i=0;i<2;i++){
    gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12)
    gl.enableVertexAttribArray(i)
  }
  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LEQUAL)
  return {name:'WebGL 2',dispose(){gl.deleteBuffer(buffer);gl.deleteProgram(program)},draw(items,w,h){
    gl.viewport(0,0,canvas.width,canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    const triangles=[],lines=[]
    for(const {points,color} of items) {
      const out=points.length===2?lines:triangles
      for(const [x,y,z] of points)out.push(x*2/w-1,1-y*2/h,z-(out===lines ? .0005 : 0),...color)
    }
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(triangles.concat(lines)),gl.DYNAMIC_DRAW)
    gl.drawArrays(gl.TRIANGLES,0,triangles.length/6)
    gl.drawArrays(gl.LINES,triangles.length/6,lines.length/6)
  }}
}

export function mount({root,project,save,toast,esc,download,id,builderData,upgradePart,applyModelPart}) {
  const fail=message=>{root.textContent='Model preserved. '+message}
  if (project.builder!=null) {
    const parts=project.builder.parts
    if (!Array.isArray(parts)||!parts.length||parts.length>64||parts.some(q=>![q?.from,q?.to].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)))) {
      return fail('Invalid cuboid data. Restore a backup before editing.')
    }
  }
  const model=project.builder ? structuredClone(project.builder) : builderData(project)
  model.parts.forEach(upgradePart)
  if(issues(model.parts).length)return fail(issues(model.parts).join(' · '))
  let selected=0, angle=[...presets.Orbit],pan=[0,0],zoom=1,center,radius,drag,targets=[],frame=0
  const undo=[],redo=[],hidden=new Set(),locked=new Set()
  root.innerHTML=`<section class="lgvp">
    <div class="vpbar"><h2>Model workshop</h2>
    <select aria-label="Camera" data-v="view">${Object.keys(presets).map(v=>'<option>'+v+'</option>').join('')}</select>
    <select aria-label="Projection" data-v="proj"><option>Orthographic</option><option>Perspective</option></select>
    <label>FOV <input type="range" min="20" max="90" value="55" data-v="fov"></label>
    <label><input type="checkbox" data-v="wire"> Wire</label>
    <label><input type="checkbox" checked data-v="grid"> Grid</label>
    <button data-v="fit">Fit</button><button data-v="shot">PNG</button>
    </div>
    <div class="vpsplit"><div class="vpview">
    <canvas aria-label="Model viewport"></canvas>
    <output data-v="stats"></output><small>Drag to orbit · Two fingers to pan and zoom · Shift-drag to pan · Scroll to zoom · Tap to select</small>
    </div>
    <div class="glass vptools">
    <div class="vpbar"><button data-v="undo">Undo</button><button data-v="redo">Redo</button><button data-v="add">+ Cube</button></div>
    <label>Parts <select data-v="parts"></select></label>
    <div class="vpbar"><label><input type="checkbox" data-v="hide"> Hide</label><label><input type="checkbox" data-v="lock"> Lock</label>
    <button data-v="copy">Duplicate</button><button data-v="remove">Delete</button></div>
    <label>Move step <select data-v="step"><option>0.125</option><option>0.5</option><option selected>1</option><option>4</option></select></label>
    <label>Angle step <select data-v="angle"><option>1</option><option>5</option><option>15</option><option>22.5</option><option>45</option><option>90</option></select></label><fieldset></fieldset><small>Hide and lock apply here only. Use Model builder for textures, parenting and export.</small>
    </div></div></section>`
  const el=k=>root.querySelector('[data-v="'+k+'"]')
  const canvas=root.querySelector('canvas'),fields=root.querySelector('fieldset'),gpu=renderer(canvas)
  const current=()=>model.parts[selected]
  function geometry(){
    return model.parts.map(q=>Array.from({length:8},(_,j)=>applyModelPart(
      axes.map((_,i)=>q[j&(1<<i)?'to':'from'][i]),q,model.parts)))
  }
  let world=geometry()
  function fit(){
    const points=world.flat()
    center=axes.map((_,i)=>{
      const coords=points.map(v=>v[i])
      return (Math.min(...coords)+Math.max(...coords))/2
    })
    radius=Math.max(.01,...points.map(p=>Math.hypot(...p.map((n,i)=>n-center[i]))))
    zoom=1;pan=[0,0];schedule()
  }
  function schedule(){if (!frame)frame=requestAnimationFrame(draw)}
  function draw(){
    frame=0
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio)
    if(!w||!h)return
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
    }
    const projectPoint=camera(angle,center,radius,el('proj').selectedIndex?+el('fov').value:0,zoom,pan,w,h)
    const items=[]
    targets=[]
    function emit(points,color,index){
      const z=points.reduce((n,p)=>n+p[2],0)/points.length
      const item={points,color,index,z}
      if(points.length===3)targets.push(item)
      if(points.length===2||!el('wire').checked)items.push(item)
    }
    if(el('grid').checked){
      const step=Math.max(+el('step').value,2**Math.ceil(Math.log2(radius/32)))
      const [cx,,cz]=center.map(v=>Math.round(v/step)*step)
      const width=Math.floor(radius/step)
      for(let i=-width;i<=width;i++){
        const pos=i*step, extent=width*step
        const color=i?[.28,.41,.49]:[.4,.64,.72]
        emit([[cx+pos,0,cz-extent],[cx+pos,0,cz+extent]].map(projectPoint),color)
        emit([[cx-extent,0,cz+pos],[cx+extent,0,cz+pos]].map(projectPoint),color)
      }
    }
    world.forEach((box,index)=>{
      if(hidden.has(model.parts[index].key))return
      const points=box.map(projectPoint)
      const active=index===selected
      faces.forEach((face,i)=>{
        const [a,b,c,d]=face.map(n=>points[n])
        const rgb=(active?[.32,.88,.92]:[.65,.78,.9]).map(n=>n*[.89,.66,.75,.81,.55,1][i])
        emit([a,b,c],rgb,index);emit([a,c,d],rgb,index)
        const edge=active?[1,.87,.49]:[.28,.53,.65]
        if(active||el('wire').checked){emit([a,b],edge);emit([b,c],edge);emit([c,d],edge);emit([d,a],edge)}
      })
    })
    gpu.draw(items,w,h)
    el('stats').textContent=gpu.name+'  /  '+targets.length/12+' visible cubes  /  '+targets.length+' triangles'
  }
  function controls(){
    const q=current()
    el('parts').innerHTML=model.parts.map((p,i)=>'<option value="'+i+'">'+(i+1)+' · '+esc(p.name)+'</option>').join('')
    el('parts').value=selected
    el('undo').disabled=!undo.length
    el('redo').disabled=!redo.length
    el('hide').checked=hidden.has(q.key)
    el('lock').checked=fields.disabled=locked.has(q.key)
    el('remove').disabled=fields.disabled||model.parts.length===1||model.parts.some(p=>p.parent===q.key)
    fields.innerHTML=`<label>Name <input maxlength="100" value="${esc(q.name)}"></label>
    <div class="vpaxes">${axes.map((a,i)=>[-1,1].map(d=>'<button data-shift="'+i+'" value="'+d+'">'+(d<0?'−':'+')+a+'</button>').join('')).join('')}</div>
    ${['from','to','pivot','rotation'].map(k=>'<strong>'+k+'</strong><div class="vpcoords">'+axes.map((axis,i)=>'<label>'+axis+'<input type="number" data-prop="'+k+'" data-index="'+i+'" value="'+q[k][i]+'" step="'+(k==='rotation'?+el('angle').value:+el('step').value)+'"></label>').join('')+'</div>').join('')}
    <button data-center>Center pivot</button>`
    schedule()
  }
  const snapshot=()=>({parts:structuredClone(model.parts),selected})
  function publish(){
    project.builder=model
    world=geometry()
    if(world.flat().some(p=>Math.hypot(...p.map((v,i)=>v-center[i]))>radius*1.2))fit()
    save();controls()
  }
  function edit(fn){
    const before=snapshot()
    fn(current())
    const errors=issues(model.parts)
    if(errors.length){
      model.parts=before.parts;selected=before.selected;toast(errors[0]);controls()
      return
    }
    undo.push(before);if(undo.length>50)undo.shift()
    redo.length=0;publish()
  }
  function restore(from,to){
    if(!from.length)return
    to.push(snapshot())
    const s=from.pop()
    model.parts=s.parts;selected=s.selected;publish()
  }
  el('undo').onclick=()=>restore(undo,redo)
  el('redo').onclick=()=>restore(redo,undo)
  el('parts').onchange=e=>{selected=+e.target.value;controls()}
  for(const [k,set] of [['hide',hidden],['lock',locked]])el(k).onchange=e=>{
    if(e.target.checked)set.add(current().key)
    else set.delete(current().key)
    controls()
  }
  fields.onchange=({target:t})=>edit(q=>{
    if(t.dataset.prop){const step=+t.step;q[t.dataset.prop][+t.dataset.index]=Math.round(t.valueAsNumber/step)*step}
    else q.name=t.value.trim()||'Cube'
  })
  fields.onclick=({target:t})=>{
    if(t.hasAttribute('data-shift'))edit(q=>shift(q,+t.dataset.shift,t.value*el('step').value))
    if(t.hasAttribute('data-center'))edit(q=>q.pivot=q.from.map((v,i)=>(v+q.to[i])/2))
  }
  for(const action of ['copy','add'])el(action).onclick=()=>{
    if(model.parts.length>=64)return toast('64-part limit')
    edit(q=>{
      const part=action==='copy'?structuredClone(q):upgradePart({name:'Cube',from:[6,16,6],to:[10,20,10],texture:q.texture||''})
      if(action==='copy'){part.key=id();part.name+=' copy';shift(part,0,+el('step').value)}
      selected=model.parts.push(part)-1
    })
  }
  el('remove').onclick=()=>{
    if(confirm('Remove selected cuboid?'))edit(()=>{model.parts.splice(selected,1);selected=Math.max(0,selected-1)})
  }
  el('step').onchange=el('angle').onchange=controls
  el('view').onchange=e=>{angle=[...presets[e.target.value]];schedule()}
  for(const k of ['wire','grid','proj','fov'])el(k).oninput=()=>{
    if(k==='fov')el('proj').selectedIndex=1
    schedule()
  }
  el('fit').onclick=fit
  el('shot').onclick=()=>{
    cancelAnimationFrame(frame);draw()
    canvas.toBlob(blob=>blob?download('model.png',blob,'image/png'):toast('Cannot capture viewport'))
  }
  canvas.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.1,20);schedule()}
  const fingers=new Map()
  function pair(){
    const [a,b]=fingers.values()
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
  }
  let pinch
  canvas.onpointerdown=e=>{
    if(e.pointerType==='touch'&&fingers.size<2){
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
      if(fingers.size===2){
        canvas.setPointerCapture(e.pointerId)
        pinch={...pair(),zoom,pan};drag=null;return
      }
    }
    if(drag||pinch)return
    canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,pan,angle,moving:false,slide:e.shiftKey||e.button===1}
  }
  canvas.onpointermove=e=>{
    if(fingers.has(e.pointerId)){
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
      if(pinch){
        const now=pair()
        zoom=clamp(pinch.zoom*now.d/pinch.d,.1,20)
        pan=[pinch.pan[0]+now.x-pinch.x,pinch.pan[1]+now.y-pinch.y]
        schedule();return
      }
    }
    if(drag?.id!==e.pointerId)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(!drag.moving&&Math.hypot(dx,dy)<3)return
    drag.moving=true
    if(drag.slide)pan=[drag.pan[0]+dx,drag.pan[1]+dy]
    else{angle=[drag.angle[0]+dx*.4,clamp(drag.angle[1]+dy*.4,-90,90)];el('view').value='Orbit'}
    schedule()
  }
  function release(e){
    if(fingers.delete(e.pointerId)&&pinch){
      pinch=null
      for(const [id,{x,y}] of fingers)drag={id,x,y,pan,angle,moving:true,slide:false}
    }
  }
  canvas.onpointerup=e=>{
    release(e)
    if(drag?.id!==e.pointerId)return
    if(!drag.moving){
      let depth=Infinity
      for(const item of targets){
        const d=hit(item.points,e.offsetX,e.offsetY)
        if(d<depth){selected=item.index;depth=d}
      }
      controls()
    }
    drag=null
  }
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    release(e)
    if(drag?.id===e.pointerId)drag=null
  }
  const observer=new ResizeObserver(schedule)
  observer.observe(canvas)
  fit();controls()
  return ()=>{observer.disconnect();cancelAnimationFrame(frame);gpu.dispose()}
}


