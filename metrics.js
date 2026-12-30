import {attachProbe} from './probe.js'
export function summarize(frames){
 if(!frames.length||frames.some(x=>!Number.isFinite(x)||x<=0))throw Error('No usable frame sample')
 const sorted=[...frames].sort((a,b)=>a-b)
 const avg=frames.reduce((x,y)=>x+y)/frames.length
 return {meanMs:avg,fps:1000/avg,p95Ms:sorted[Math.ceil(.95*sorted.length)-1],slow:frames.filter(t=>t>1000/60+1).length}
}
export function mount({root,project,download,toast}){
 root.innerHTML=`<section class="glass bench"><h2>Performance bench</h2><p>Measures browser animation callbacks in this view and the cost of copying your design. Minecraft, GPU load and tick rate require separate instrumentation.</p>
 <article><div class="row"><button class="primary">Sample 120 frames</button><button disabled>Cancel</button><button disabled>Download measurements</button><progress max="120" value="0"></progress></div>
 <canvas width="960" height="185" aria-label="Animation frame intervals in milliseconds"></canvas><output>Start a sample with this tab visible.</output><pre></pre></article></section>`
 const detach=attachProbe(root,download)
 const [run,stop,out]=root.querySelectorAll('button'),bar=root.querySelector('progress'),msg=root.querySelector('output'),log=root.querySelector('pre')
 const c=root.querySelector('canvas').getContext('2d')
 let handle,report,previous
 const key='lg-bench-'+project.id
 try{previous=JSON.parse(localStorage.getItem(key))}catch{}
 function end(){
  cancelAnimationFrame(handle);stop.disabled=true;run.disabled=false
 }
 stop.onclick=()=>{end();msg.textContent='Sample canceled.'}
 out.onclick=()=>download('studio-profile.json',JSON.stringify(report,null,2))
 run.onclick=()=>{
  run.disabled=out.disabled=true;stop.disabled=false;bar.value=0;log.textContent=''
  msg.textContent='Recording frame intervals…'
  c.clearRect(0,0,960,185)
  const frames=[]
  let last
  function frame(t){
   if(last!==undefined&&t>last){
    const ms=t-last,h=Math.min(ms*4,185)
    c.fillStyle=ms>18?'#ffad67':'#83e6d2';c.fillRect(frames.length*8,185-h,6,h)
    frames.push(ms);bar.value=frames.length
   }
   last=t
   if(frames.length<120){handle=requestAnimationFrame(frame);return}
   end()
   const summary=summarize(frames)
   const start=performance.now()
   structuredClone(project)
   const copyMs=performance.now()-start
   report={timestamp:new Date().toISOString(),frames,summary,copyMs,assets:project.assets.length}
   out.disabled=false
   msg.textContent=summary.fps.toFixed(1)+' callbacks/s · mean '+summary.meanMs.toFixed(2)+' ms · p95 '+summary.p95Ms.toFixed(2)+' ms · clone '+copyMs.toFixed(2)+' ms'
   log.textContent='Orange bars exceed 18 ms. '+(summary.slow>6?'Repeat with other tabs idle and compare browser power settings. ':'')+(copyMs>16?'Large project copies can stall editing. Archive unused assets after backing up.':'')
   if(Number.isFinite(previous?.fps))log.textContent+='\nChange from last run '+(summary.fps-previous.fps).toFixed(1)+' callbacks/s.'
   previous=summary
   try{localStorage.setItem(key,JSON.stringify(summary))}catch{toast('Comparison unavailable after reload')}
  }
  handle=requestAnimationFrame(frame)
 }
 function pause(){if(document.hidden&&!stop.disabled)stop.click()}
 document.addEventListener('visibilitychange',pause)
 return ()=>{detach();end();document.removeEventListener('visibilitychange',pause)}
}

