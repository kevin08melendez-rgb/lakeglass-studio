export function probeStats(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>600)throw Error('Use 1–600 samples')
 const fps=[],ms=[]
 let last=-1
 for(const row of rows){
  const s=parseProbe(JSON.stringify(row))
  if(s.time<=last||s.health===null||s.paused||!s.fps)throw Error('Use distinct live gameplay samples in time order')
  last=s.time;fps.push(s.fps);ms.push(s.frameNs/1e6)
 }
 ms.sort((a,b)=>a-b)
 return {samples:rows.length,mean:fps.reduce((a,b)=>a+b,0)/fps.length,min:Math.min(...fps),p95:ms[Math.ceil(ms.length*.95)-1],target:fps.filter(x=>x>=144).length}
}
function capture(panel,download){
 panel.insertAdjacentHTML('beforeend',`<h3>Gameplay comparison</h3><p>Follow the file to collect up to 600 unique active gameplay snapshots. Pin a baseline, clear the current run and repeat the same scene. Open a saved run with the snapshot picker. Runs stay in this view until downloaded.</p><div class="row"><button id="pinRun">Pin baseline</button><button id="clearRun">Clear current</button><button id="saveRun">Download run</button></div><pre id="runStats"></pre><canvas width="900" height="130" aria-label="Sampled FPS with a 144 FPS reference line" style="width:100%"></canvas>`)
 const $=s=>panel.querySelector('#'+s)
 let rows=[],base
 const c=panel.querySelector('canvas').getContext('2d')
 function render(){
  c.clearRect(0,0,900,130)
  $('pinRun').disabled=$('saveRun').disabled=!rows.length
  const lines=base?['Baseline · '+base.mean.toFixed(1)+' FPS · '+base.samples+' samples']:[]
  if(rows.length){
   const s=probeStats(rows)
   lines.push(s.samples+' samples · mean '+s.mean.toFixed(1)+' FPS · minimum '+s.min+' FPS', 'Sampled frame p95 '+s.p95.toFixed(2)+' ms · '+s.target+'/'+s.samples+' at 144 FPS or above')
   if(base)lines.push('Mean FPS change '+(s.mean-base.mean).toFixed(1))
   const scale=125/Math.max(150,...rows.map(x=>x.fps)),w=900/rows.length
   rows.forEach((x,i)=>{c.fillStyle=x.fps>=144?'#83e6d2':'#85aff8';c.fillRect(i*w,130-scale*x.fps,Math.max(1,w-.5),scale*x.fps)})
   c.fillStyle='#ffad67';c.fillRect(0,130-144*scale,900,2)
  }else lines.push('Waiting for active gameplay')
  $('runStats').textContent=lines.join('\n')
 }
 $('pinRun').onclick=()=>{base=probeStats(rows);render()}
 $('clearRun').onclick=()=>{rows=[];render()}
 $('saveRun').onclick=()=>download('gameplay.json',JSON.stringify({schema:'lg.run.1',rows}))
 render()
 return (s,watch)=>{
  if(s.schema==='lg.run.1'){
   if(watch)throw Error('Follow a live snapshot file')
   probeStats(s.rows);rows=s.rows;render();return
  }
  if(s.health===null||s.paused||!s.fps||s.time<=(rows.at(-1)?.time??-1))return
  rows.push(s);if(rows.length>600)rows.shift();render()
 }
}
export function parseProbe(text){
 const s=JSON.parse(text)
 if(s?.schema!=='lg.probe.1'||![s.time,s.fps,s.frameNs].every(n=>Number.isSafeInteger(n)&&n>=0)||
  s.time>8640000000000000||typeof s.paused!=='boolean'||
  !((s.health===null&&s.maxHealth===null)||[s.health,s.maxHealth].every(Number.isFinite)))throw Error('Invalid Lakeglass Probe snapshot')
 return s
}
export function attachProbe(root,download){
 const panel=document.createElement('article')
 root.querySelector('.bench').append(panel)
 panel.innerHTML=`<h2>Minecraft client · Probe 0.1</h2>
 <p>Read telemetry.json from an opt-in test session. The file stays on this device. Follow polls once a second while visible.</p>
 <div class="row"><label>Open snapshot or run<input type="file" accept=".json"></label>
 <button>Follow local file</button><button disabled>Disconnect</button></div>
 <output>No file selected</output><pre></pre>`
 const [follow,stop]=panel.querySelectorAll('button'),file=panel.querySelector('input')
 const status=panel.querySelector('output'),info=panel.querySelector('pre')
 if(typeof window.showOpenFilePicker!=='function')follow.hidden=true
 const record=capture(panel,download)
 let timer,epoch=0
 function disconnect(){
  clearTimeout(timer);epoch++;status.textContent='Disconnected';info.textContent=''
  stop.disabled=true;follow.disabled=false
 }
 async function read(value,ticket,watch){
  try{
   if(value.size>(watch?4096:200000))throw Error('Snapshot exceeds 4 KiB')
   const raw=await value.text(),data=JSON.parse(raw)
   if(ticket!==epoch)return
   if(data?.schema==="lg.run.1"){record(data,watch);status.textContent="Loaded run";return}
   const sample=parseProbe(raw);record(sample,watch)
   if(ticket!==epoch)return
   const age=Date.now()-sample.time
   status.textContent=(watch?(age>5000||age< -5000?'Stale or clock mismatch':'Following'):'Snapshot')+' · '+new Date(sample.time).toLocaleString()
   info.textContent=sample.fps+' FPS · last frame '+(sample.frameNs/1e6).toFixed(2)+' ms · '+(sample.paused?'paused':'running')+'\n'+
    (sample.health===null?'No player':('Health '+sample.health+' / '+sample.maxHealth))
  }catch(e){if(ticket===epoch){info.textContent='';status.textContent=e.message}}
 }
 file.onchange=()=>{
  const value=file.files[0];file.value=''
  if(value){disconnect();read(value,epoch,false)}
 }
 stop.onclick=disconnect
 follow.onclick=async()=>{
  disconnect();const ticket=epoch
  try{
   const [handle]=await window.showOpenFilePicker({types:[{description:'Probe snapshot',accept:{'application/json':['.json']}}]})
   if(ticket!==epoch)return
   stop.disabled=false;follow.disabled=true
   async function poll(){
    if(ticket!==epoch)return
    if(!document.hidden){
     try{await read(await handle.getFile(),ticket,true)}
     catch(e){if(ticket===epoch){disconnect();status.textContent='File unavailable. Reopen the session file.'}}
    }
    if(ticket===epoch)timer=setTimeout(poll,1000)
   }
   poll()
  }catch(e){if(ticket===epoch&&e.name!=='AbortError')status.textContent=e.message}
 }
 return disconnect
}
