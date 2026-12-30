// Base strike parameters from slowshot.boxing.Boxing.Strike 0.7.41.
// Geometry, guard mitigation and target motion are sandbox assumptions.
const fields={
  windup:['Startup',0,60,1], active:['Active',1,20,1], recovery:['Recovery',0,90,1],
  cost:['Energy cost',0,100,1], damage:['Damage',0,100,0.1], reach:['Reach',0.1,5,0.01],
  width:['Hit width',0.05,3,0.01], height:['Hit height',0.05,2.5,0.01], base:['Hit bottom',0,2.5,0.01]
}
const dummy={
  distance:['Distance',0.1,5,0.01],velocity:['Blocks / tick',-0.2,0.2,0.01],
  width:['Hurt width',0.05,2,0.01],height:['Hurt height',0.05,2.5,0.01],base:['Hurt bottom',0,2.5,0.01],
  stamina:['Stamina',0,100,1],health:['Health',1,200,1],guard:['Block %',0,100,1]
}
const strike=(windup,recovery,cost,reach,damage)=>({windup,recovery,cost,reach,damage,active:1,width:.6,height:.36,base:1.24})
export const presets=()=>({schema:'lg.boxing.1',moves:{Jab:strike(3,6,10,2.70,3),Hook:strike(5,8,18,2.18,5)},
  target:{distance:2.4,velocity:0,width:.6,height:1.8,base:0,stamina:100,health:20,guard:0},sequence:['Jab','Hook']})

export function check(d){
  const valid=(obj,spec)=>Object.entries(spec).every(([k,[,lo,hi,step]])=>
    Number.isFinite(obj?.[k])&&obj[k]>=lo&&obj[k]<=hi&&(step!==1||Number.isInteger(obj[k])))
  if(d?.schema!=='lg.boxing.1'||!['Jab','Hook'].every(k=>valid(d.moves?.[k],fields))||
     !valid(d.target,dummy)||!Array.isArray(d.sequence)||d.sequence.length<1||d.sequence.length>12||
     !d.sequence.every(m=>m==='Jab'||m==='Hook'))throw Error('Invalid boxing design')
  return d
}

// Discrete ticks, half-open rectangles and at most one damage event per attack.
export function simulate(d){
  check(d)
  const out=[], t=d.target
  let {stamina,health}=t
  for(const [index,name] of d.sequence.entries()){
    const m=d.moves[name], ready=stamina>=m.cost&&health>0
    if(ready)stamina-=m.cost
    let landed=false
    for(let tick=0;tick<m.windup+m.active+m.recovery;tick++){
      const phase=!ready?(health<=0?'KO':'Exhausted'):tick<m.windup?'Startup':tick<m.windup+m.active?'Active':'Recovery'
      const center=Math.min(5,Math.max(.1,t.distance+out.length*t.velocity))
      const hurt=[center-t.width/2,t.base,t.width,t.height]
      const hit=[m.reach-m.width,m.base,m.width,m.height]
      const overlap=phase==='Active'&&hit[0]<hurt[0]+t.width&&m.reach>hurt[0]&&
        m.base<t.base+t.height&&m.base+m.height>t.base
      const contact=overlap&&!landed
      if(contact){
        health=Math.max(0,health-m.damage*(1-t.guard/100))
        landed=true
      }
      out.push({index,name,tick,phase,stamina,health,hit,hurt,contact,overlap})
    }
  }
  return out
}
const controls=(src,spec,group)=>Object.entries(spec).map(([k,[label,min,max,step]])=>
  `<label>${label}<input type="number" value="${src[k]}" min="${min}" max="${max}" step="${step}" data-group="${group}" data-key="${k}"></label>`).join('')

export function mount({root,project,save,toast,download}){
  let d
  try{d=structuredClone(check(project.boxingLab??presets()))}
  catch(e){root.textContent=e.message+'. Restore a project backup.';return}
  const host=document.createElement('div')
  host.className='lgcombat'
  root.replaceChildren(host)
  const $=s=>host.querySelector(s)
  const undo=[],redo=[]
  let frames,frame=0,raf=0,move='Jab',speed=.25
  function stop(){
    cancelAnimationFrame(raf);raf=0
    if($('#lgstart'))$('#lgstart').textContent='▶ Play'
  }
  function paint(){
    const f=frames[frame]
    const rect=([x,y,w,h],fill)=>`<rect x="${80+x*100}" y="${280-100*(y+h)}" width="${w*100}" height="${h*100}" fill="${fill}" stroke="${fill}" fill-opacity=".3" stroke-width="2"/>`
    $('#lgring').innerHTML=`
      <defs><pattern id="lgblocks" width="100" height="100" x="80" y="80" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" stroke="#adf8ff33" fill="none"/></pattern></defs>
      <rect width="700" height="320" fill="url(#lgblocks)"/>
      <path d="M0 280H700M80 20V280" stroke="#91c4da" stroke-width="2"/>
      <path d="M80 148H${80+100*f.hit[0]}" stroke="#fec888" stroke-dasharray="4 6"/>
      ${rect(f.hurt,'#56dce7')}
      ${f.phase==='Active'?rect(f.hit,f.overlap?'#ff728f':'#ffd288'):''}
      ${[0,1,2,3,4,5].map(n=>`<text x="${76+n*100}" y="303" fill="#cbf8ff">${n}</text>`).join('')}
      <text x="20" y="30" fill="#fff">#${f.index+1}   ${f.name}   /   ${f.phase}  ${f.contact?'· CONTACT':''}</text>`
    $('#lgtime').value=frame
    $('#lgstats').textContent=`Tick ${frame+1} / ${frames.length}   ·   Stamina ${f.stamina}   ·   Target HP ${+f.health.toFixed(2)}`
  }
  function draw(){
    stop()
    frames=simulate(d)
    frame=Math.min(frame,frames.length-1)
    const last=frames.at(-1)
    host.innerHTML=`
    <div class="lgrow"><h2>Boxing sandbox</h2>
      <button id="lgundo" ${undo.length?'':'disabled'}>Undo</button>
      <button id="lgredo" ${redo.length?'':'disabled'}>Redo</button>
      <button id="lgreset">Reset presets</button><button id="lgout" class="primary">Export JSON</button></div>
    <p>Base strikes from Boxing 0.7.41 · 2D training simulation · Distances in blocks</p>
    <div class="lgcols">
      <section class="glass panel"><h2>Strike</h2><select id="lgmove" aria-label="Strike"><option>Jab</option><option>Hook</option></select>
      <div class="lgfields">${controls(d.moves[move],fields,'move')}</div></section>
      <section class="glass panel">
      <div class="lgrow"><b>Combo</b><button id="lgappend" ${d.sequence.length===12?'disabled':''}>+ ${move}</button>
      <button id="lgpop" ${d.sequence.length===1?'disabled':''}>Remove last</button></div>
      <p>${d.sequence.join(' → ')}</p>
      <svg viewBox="0 0 700 320" id="lgring" aria-label="Hit and hurt rectangles"></svg>
      <p id="lgstats"></p>
      <div class="lgtrack">${frames.map(f=>`<i title="${f.name} · ${f.phase}" class="lg${f.phase} ${f.contact?'lgcontact':''}"></i>`).join('')}</div>
      <input type="range" id="lgtime" aria-label="Timeline" min="0" max="${frames.length-1}" step="1">
      <div class="lgrow"><button id="lgstart" class="primary"></button>
      <button id="lgprev">−1</button><button id="lgnext">+1</button>
      <select id="lgspeed" aria-label="Speed"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1">1×</option></select></div>
      <p>Blue startup · Gold active · Pink contact · Violet recovery · Gray skipped</p>
      <b>Result · ${frames.filter(f=>f.contact).length} contacts · ${+(d.target.health-last.health).toFixed(2)} damage · ${last.stamina} stamina left</b>
      <p class="muted">Cyan is the target. Gold shows the active hitbox. Scrub to inspect each tick. The target moves from its initial distance at the specified velocity.</p>
      </section>
      <section class="glass panel"><h2>Training setup</h2><div class="lgfields">${controls(d.target,dummy,'target')}</div></section>
    </div>`
    $('#lgmove').value=move
    $('#lgmove').onchange=e=>{move=e.target.value;draw()}
    $('#lgspeed').value=speed
    $('#lgspeed').onchange=e=>{stop();speed=+e.target.value}
    $('#lgtime').oninput=e=>{stop();frame=+e.target.value;paint()}
    $('#lgprev').onclick=()=>{stop();frame=Math.max(0,frame-1);paint()}
    $('#lgnext').onclick=()=>{stop();frame=Math.min(frames.length-1,frame+1);paint()}
    $('#lgstart').onclick=()=>{
      if(raf)return stop()
      if(frame===frames.length-1)frame=0
      const start=performance.now(),initial=frame
      $('#lgstart').textContent='Pause'
      function step(now){
        const next=Math.min(frames.length-1,initial+Math.floor(Math.max(0,now-start)*speed/50))
        if(next!==frame){frame=next;paint()}
        if(frame===frames.length-1)stop()
        else raf=requestAnimationFrame(step)
      }
      paint();raf=requestAnimationFrame(step)
    }
    $('#lgappend').onclick=()=>edit(n=>n.sequence.push(move))
    $('#lgpop').onclick=()=>edit(n=>n.sequence.pop())
    $('#lgreset').onclick=()=>{if(confirm('Reset both strikes, combo and target?'))edit(n=>Object.assign(n,presets()))}
    $('#lgundo').onclick=()=>restore(undo,redo)
    $('#lgredo').onclick=()=>restore(redo,undo)
    $('#lgout').onclick=()=>download('boxing.lg.json',JSON.stringify(check(d),null,2))
    host.querySelectorAll('[data-group]').forEach(el=>el.onchange=()=>{
      if(!el.value||!el.checkValidity()){toast('Check number, range and step');draw();return}
      edit(n=>{(el.dataset.group==='move'?n.moves[move]:n.target)[el.dataset.key]=+el.value})
    })
    stop();paint()
  }
  function commit(n){d=check(n);project.boxingLab=structuredClone(d);save();draw()}
  function edit(fn){
    const n=structuredClone(d)
    fn(n);check(n)
    undo.push(d);if(undo.length>50)undo.shift()
    redo.length=0;commit(n)
  }
  function restore(a,b){if(a.length){b.push(d);commit(a.pop())}}
  draw()
  return stop
}
