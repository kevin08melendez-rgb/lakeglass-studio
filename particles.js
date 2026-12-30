const parameters={
  rate:['Particles / second',0,300,1,42],
  burst:['Burst count',1,500,1,36],
  life:['Lifetime · s',.1,8,.1,1.8],
  direction:['Direction · °',-180,180,1,-90],
  spread:['Spread · °',0,360,1,65],
  speed:['Speed · px/s',0,450,1,140],
  variation:['Speed jitter · %',0,100,1,30],
  wind:['Wind · px/s²',-400,400,1,18],
  gravity:['Gravity · px/s²',-400,600,1,140],
  spin:['Spin · °/s',-720,720,1,135],
  size:['Initial size · px',1,48,1,8],
  endSize:['Final size · px',0,48,1,1],
  startAlpha:['Initial opacity',0,1,.01,1],
  endAlpha:['Final opacity',0,1,.01,0],
  bounce:['Ground restitution',0,1,.01,.55],
  x:['Source X · %',0,100,1,50],
  y:['Source Y · %',0,100,1,60]
}
const styles=['square','bubble','sparkle','disc']
export const cap=600
export function emitter(input={}){
  const result={
    style:styles.includes(input?.style)?input.style:'square',
    collision:input?.collision===true,
    additive:input?.additive===true
  }
  for(const [k,[,min,max,step,value]] of Object.entries(parameters)){
    const n=input?.[k]
    result[k]=Number.isFinite(n)?Number((Math.round(Math.min(max,Math.max(min,n))/step)*step).toFixed(2)):value
  }
  for(const [k,fallback] of [['color','#83f8ff'],['endColor','#347ada']]){
    result[k]=typeof input?.[k]==='string'&&/^#[\da-f]{6}$/i.test(input[k])?input[k]:fallback
  }
  return result
}
export function spawn(list,n,p,w,h,random=Math.random){
  const count=Math.min(cap-list.length,Math.floor(n))
  for(let i=0;i<count;i++){
    const a=(p.direction+(random()-.5)*p.spread)*Math.PI/180
    const v=p.speed*(1+(random()*2-1)*p.variation/100)
    list.push({x:w*p.x/100,y:h*p.y/100,vx:v*Math.cos(a),vy:v*Math.sin(a),age:0})
  }
}
const mix=(a,b,t)=>a+(b-a)*t
export function advance(list,p,dt,floor){
  let keep=0
  for(const q of list){
    q.age+=dt
    if(q.age>=p.life)continue
    q.x+=(q.vx+p.wind*dt/2)*dt
    q.y+=(q.vy+p.gravity*dt/2)*dt
    q.vx+=p.wind*dt
    q.vy+=p.gravity*dt
    const boundary=floor-mix(p.size,p.endSize,q.age/p.life)/2
    if(p.collision&&q.y>=boundary&&q.vy>0){
      q.y=boundary
      q.vy*=-p.bounce
    }
    list[keep++]=q
  }
  list.length=keep
}
const presets={
  'Lake mist':{style:'disc',direction:-90,spread:100,gravity:-8,speed:32,life:4,size:8,endSize:38,startAlpha:.25,wind:26},
  'Sparks':{style:'sparkle',color:'#fff3be',endColor:'#ff731c',gravity:250,rate:0,burst:110,spread:260,speed:188,variation:68,additive:true},
  'Rain':{color:'#a4edff',direction:90,spread:10,rate:100,x:50,y:0,gravity:400,speed:170,variation:70,collision:true,size:4,wind:-45,bounce:.33},
  'Bubbles':{style:'bubble',speed:48,spread:70,y:90,life:4,gravity:-25,spin:0,size:4,endSize:20,rate:15}
}
export function mount({root,project,save,download}){
  let p=emitter(project.emitter??project.effects),running=!matchMedia('(prefers-reduced-motion: reduce)').matches
  let last=0,frame=0,carry=0,w=0,h=0,dpr=1,dirty=false,closed=false
  const list=[],undo=[],redo=[]
  let previous={...p},palette=[]
  root.innerHTML=`<section class="lgemit">
    <div class="emrow"><h2>Particle lab</h2><button data-em="undo">Undo</button><button data-em="redo">Redo</button><button class="primary" data-em="export">Export emitter JSON</button></div>
    <div class="emsplit">
      <div class="glass emstage"><div class="emrow"><button data-em="play">Play</button><button data-em="burstNow">Burst</button><button data-em="clear">Clear</button><output data-em="stats"></output></div>
      <div class="emview"><canvas aria-label="Particle simulation. Drag to move emitter."></canvas></div>
      <small>Drag the source in the preview. Set the rate to zero for bursts only. Direction starts at right and increases clockwise. JSON is a Studio design, not a Minecraft registration.</small></div>
      <div class="glass emsettings">
        <div class="emrow"><select aria-label="Emitter preset" data-em="preset"><option>Effects studio copy</option>${Object.keys(presets).map(k=>'<option>'+k+'</option>').join('')}</select><button data-em="apply">Apply</button></div>
        <label>Shape<select data-em="style">${styles.map(k=>'<option>'+k+'</option>').join('')}</select></label>
        <div class="emrow"><label>Start<input type="color" data-em="color"></label><label>End<input type="color" data-em="endColor"></label></div>
        <div class="emrow"><label><input type="checkbox" data-em="additive"> Glow</label><label><input type="checkbox" data-em="collision"> Floor</label></div>
        ${Object.entries(parameters).map(([k,[title,min,max,step]])=>`<label class="emrange">${title}<output data-em="val-${k}"></output><input type="range" min="${min}" max="${max}" step="${step}" data-em="${k}"></label>`).join('')}
      </div>
    </div>
  </section>`
  const el=k=>root.querySelector('[data-em="'+k+'"]')
  const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d')
  function colors(){
    const channels=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))
    const start=channels(p.color),end=channels(p.endColor)
    palette=Array.from({length:101},(_,i)=>'rgb('+start.map((v,j)=>Math.round(mix(v,end[j],i/100))).join(',')+')')
  }
  function schedule(){
    if(!closed&&!frame&&!document.hidden)frame=requestAnimationFrame(draw)
  }
  function sync(){
    for(const k of Object.keys(p)){
      if(typeof p[k]==='boolean')el(k).checked=p[k]
      else el(k).value=p[k]
      if(parameters[k])el('val-'+k).value=p[k]
    }
    el('undo').disabled=!undo.length
    el('redo').disabled=!redo.length
    colors();schedule()
  }
  function store(){
    previous={...p}
    project.emitter={...p}
    dirty=false
    save();sync()
  }
  function commit(){
    if(!dirty)return
    undo.push(previous)
    if(undo.length>50)undo.shift()
    redo.length=0
    store()
  }
  function restore(from,to){
    to.push(previous);p={...from.pop()};list.length=0;store()
  }
  el('undo').onclick=()=>restore(undo,redo)
  el('redo').onclick=()=>restore(redo,undo)
  for(const k of Object.keys(p)){
    const input=el(k)
    input.oninput=()=>{
      p[k]=parameters[k]?+input.value:input.type==='checkbox'?input.checked:input.value
      if(parameters[k])el('val-'+k).value=p[k]
      if(input.type==='color')colors()
      dirty=true;schedule()
    }
    input.onchange=commit
  }
  function play(on){
    running=on
    last=0
    el('play').textContent=running?'Pause':'Play'
    schedule()
  }
  el('play').onclick=()=>play(!running)
  el('clear').onclick=()=>{list.length=0;carry=0;play(false)}
  el('burstNow').onclick=()=>{spawn(list,p.burst,p,w,h);play(true)}
  el('apply').onclick=()=>{
    p=emitter(presets[el('preset').value]??project.effects)
    list.length=0;carry=0;dirty=true;commit()
    if(!p.rate)spawn(list,p.burst,p,w,h)
  }
  el('export').onclick=()=>download('emitter.json',JSON.stringify({format:'lakeglass-emitter',schema:1,cap,emitter:p},null,2))
  function position(e){
    if(!canvas.hasPointerCapture(e.pointerId))return
    const r=canvas.getBoundingClientRect()
    for(const [k,v] of [['x',(e.clientX-r.left)/r.width],['y',(e.clientY-r.top)/r.height]]){
      p[k]=Math.max(0,Math.min(100,Math.round(v*100)))
      el(k).value=el('val-'+k).value=p[k]
    }
    dirty=true;schedule()
  }
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);position(e)}
  canvas.onpointermove=position
  canvas.onlostpointercapture=commit
  function draw(t){
    frame=0
    if(!w||!h)return
    const dt=Math.min(.05,Math.max(0,(t-(last||t))/1000))
    last=t
    if(running){
      advance(list,p,dt,h)
      carry+=dt*p.rate
      spawn(list,carry,p,w,h)
      carry%=1
    }
    ctx.setTransform(dpr,0,0,dpr,0,0)
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'
    ctx.clearRect(0,0,w,h)
    ctx.strokeStyle='#ffffff80'
    ctx.beginPath();ctx.arc(w*p.x/100,h*p.y/100,8,0,Math.PI*2);ctx.stroke()
    if(p.collision)ctx.strokeRect(0,h-1,w,1)
    if(p.additive)ctx.globalCompositeOperation='lighter'
    for(const q of list){
      const u=Math.min(1,q.age/p.life),r=mix(p.size,p.endSize,u)/2
      const angle=q.age*p.spin*Math.PI/180,c=Math.cos(angle)*dpr,s=Math.sin(angle)*dpr
      ctx.setTransform(c,s,-s,c,q.x*dpr,q.y*dpr)
      ctx.globalAlpha=mix(p.startAlpha,p.endAlpha,u)
      ctx.strokeStyle=ctx.fillStyle=palette[Math.round(u*100)]
      if(p.style==='square')ctx.fillRect(-r,-r,2*r,2*r)
      else if(p.style==='sparkle'){
        ctx.fillRect(-r,-r*.15,2*r,r*.3);ctx.fillRect(-r*.15,-r,r*.3,2*r)
      }else{
        ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2)
        if(p.style==='disc')ctx.fill();else ctx.stroke()
      }
    }
    const expected=Math.ceil(p.rate*p.life)
    const label=list.length+' / '+cap+' live · '+expected+' steady'+(expected>cap?' · capped':'')
    if(el('stats').value!==label)el('stats').value=label
    if(running&&(list.length||p.rate))schedule()
    else last=0
  }
  function resize(){
    w=canvas.clientWidth;h=canvas.clientHeight;dpr=Math.min(2,devicePixelRatio)
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
    schedule()
  }
  function visibility(){last=0;schedule()}
  document.addEventListener('visibilitychange',visibility)
  const observer=new ResizeObserver(resize)
  observer.observe(canvas)
  resize();sync();play(running)
  return ()=>{closed=true;observer.disconnect();cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',visibility)}
}
