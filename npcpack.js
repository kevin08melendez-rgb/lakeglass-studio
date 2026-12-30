import {validateVillage,spawn,advance} from './entities.js'
import {zip} from './pack.js'

// Bake only positions and headings. No simulator event can write a world command.
export function routeFrames(design,index=0){
 const d=validateVillage(design)
 if(!Number.isInteger(index)||!d.agents[index])throw Error('Choose an actor from the saved roster.')
 const a=d.agents[index]
 let s=spawn(a,d),yaw=0
 const frames=[]
 for(let i=0;i<=96;i++){
  const x=s.position%13,z=Math.floor(s.position/13)
  const before=frames.at(-1)
  if(before&&(before.x!==x||before.z!==z))yaw=Math.round(Math.atan2(before.x-x,z-before.z)*180/Math.PI)
  frames.push({x,z,yaw,mode:s.mode,minute:s.minute})
  if(i===96||!s.playerHp||!s.health)break
  s=advance(d,a,s)
 }
 return frames
}

export function npcFiles(project,index=0,pace=20){
 if(project.version!=='26.3')throw Error('Choose Minecraft 26.3 for NPC playback.')
 const ns=project.namespace
 if(typeof ns!=='string'||!/^[a-z][a-z0-9_-]{1,47}$/.test(ns)||/^(minecraft|aux|con|prn|nul|com[1-9]|lpt[1-9])$/.test(ns))throw Error('Choose a custom project namespace with 2–48 lowercase letters, digits, underscores or hyphens.')
 if(!project.npcLab)throw Error('Open Entity studio and choose Save roster before exporting.')
 if(!Number.isInteger(pace)||pace<5||pace>100)throw Error('Choose 5–100 ticks per step.')
 const frames=routeFrames(project.npcLab,index)
 const label=project.npcLab.agents[index].name.replace(/[^a-zA-Z0-9 ._-]/g,' ').trim()||'Studio NPC'
 const base=ns+':studio_npc/',prefix='lg.'+ns+'.route'
 const anchor='@e[type=minecraft:marker,tag='+prefix+'.origin'
 const actor='@e[type=minecraft:villager,tag='+prefix+'.actor'
 const local=actor+',distance=..18,limit=1,sort=nearest]'
 const origin=anchor+',distance=..20,limit=1,sort=nearest]'
 const active=anchor+',tag=!lg.done,limit=1]'
 const entries=[['pack.mcmeta',JSON.stringify({pack:{description:'Lakeglass NPC route',min_format:[121,1],max_format:[121,1]}})]]
 function fn(name,...lines){
  entries.push(['data/'+ns+'/function/studio_npc/'+name+'.mcfunction',lines.join('\n')+'\n'])
 }
 // One origin per project in the loaded overworld. The origin stays at board cell zero.
 fn('spawn','execute if dimension minecraft:overworld unless entity '+anchor+'] unless entity '+actor+'] align xyz positioned ~0.5 ~ ~0.5 summon minecraft:marker run function '+base+'setup')
 fn('setup','execute if entity @s[type=minecraft:marker] run tag @s add '+prefix+'.origin',
   'execute if entity @s[type=minecraft:marker,tag='+prefix+'.origin] run tag @s add lg.f0',
   'execute if entity @s[type=minecraft:marker,tag='+prefix+'.origin] positioned ~'+frames[0].x+' ~ ~'+frames[0].z+' summon minecraft:villager run function '+base+'init')
 fn('init','execute if entity @s[type=minecraft:villager] run tag @s add '+prefix+'.actor',
  'execute if entity @s[type=minecraft:villager,tag='+prefix+'.actor] run data merge entity @s {NoAI:1b,NoGravity:1b,PersistenceRequired:1b,Silent:1b,CustomNameVisible:1b,CustomName:{text:"'+label+'"}}')
 fn('step','execute if dimension minecraft:overworld as '+origin+' at @s if entity '+local+' run function '+base+'advance')
 fn('play','execute if dimension minecraft:overworld if entity '+origin+' run function '+base+'cycle')
 fn('cycle','execute in minecraft:overworld as '+active+' at @s if entity '+local+' run function '+base+'advance',
   'execute in minecraft:overworld as '+active+' at @s if entity '+local+' run schedule function '+base+'cycle '+pace+'t replace')
 fn('pause','schedule clear '+base+'cycle')
 fn('cleanup','execute if dimension minecraft:overworld as '+origin+' at @s run function '+base+'remove')
 fn('remove','execute if entity @s[type=minecraft:marker,tag='+prefix+'.origin] run schedule clear '+base+'cycle',
  'execute if entity @s[type=minecraft:marker,tag='+prefix+'.origin] run kill '+local,
  'kill @s[type=minecraft:marker,tag='+prefix+'.origin]')
 const lines=[]
 // Descending order prevents a new phase from executing in the same call.
 for(let i=frames.length-1;i>0;i--){
  const f=frames[i],prev='lg.f'+(i-1)
  lines.push('execute if entity @s[type=minecraft:marker,tag='+prefix+'.origin,tag='+prev+'] run function '+base+'frame/'+i)
  fn('frame/'+i,'execute if entity @s[type=minecraft:marker,tag='+prefix+'.origin,tag='+prev+'] run tp '+local+' ~'+f.x+' ~ ~'+f.z+' '+f.yaw+' 0',
    'tag @s[type=minecraft:marker,tag='+prefix+'.origin,tag='+prev+'] add '+(i===frames.length-1?'lg.done':'lg.f'+i),
    'tag @s[type=minecraft:marker,tag='+prefix+'.origin] remove '+prev)
 }
 fn('advance',...lines)
 return entries
}

export function mount({root,project,download,esc,toast}){
 const d=project.npcLab
 root.innerHTML=`<section class="bench glass"><h2>NPC route player</h2><p>Replay a saved Entity studio actor in a disposable 26.3 world. The simulator calculates one day from 08:00 with the board player fixed. Movement uses a named villager. No combat, live sensing or block edits occur.</p><article id="npcPackPanel"></article></section>`
 const panel=root.querySelector('#npcPackPanel')
 try{npcFiles(project)}catch(e){panel.textContent=e.message;return}
 panel.innerHTML=`<div class="row"><label>Actor<select id="npcPackActor">${d.agents.map((a,i)=>'<option value="'+i+'">'+esc(a.name)+'</option>').join('')}</select></label>
 <label>Ticks per step<input id="npcPackPace" type="number" min="5" max="100" value="20"></label>
 <button id="npcPackDownload" class="primary">Download route ZIP</button></div>
 <canvas width="390" height="270" style="width:min(100%,390px);display:block;margin:14px auto" aria-label="Saved route and current frame"></canvas>
 <label>Frame<input type="range" min="0" value="0" id="npcPackFrame" style="width:100%"></label><output aria-live="polite"></output>
 <p>Use a clear, loaded 13 × 9 area extending east and south from your feet in the Overworld. Keep the area loaded. Run spawn once, then play or step. Cleanup removes the tagged villager and its origin. Use one route per namespace.</p><pre></pre>`
 const $=s=>panel.querySelector(s),select=$('select'),pace=$('#npcPackPace'),slider=$('#npcPackFrame'),ctx=$('canvas').getContext('2d')
 $('pre').textContent=['spawn','play','pause','step','cleanup'].map(k=>'/function '+project.namespace+':studio_npc/'+k).join('\n')
 let frames
 function draw(){
  const i=+slider.value,f=frames[i]
  const square=(x,z,color,pad=1)=>{ctx.fillStyle=color;ctx.fillRect(x*30+pad,z*30+pad,30-pad*2,30-pad*2)}
  ctx.clearRect(0,0,390,270)
  for(let n=0;n<117;n++)square(n%13,Math.floor(n/13),d.walls.includes(n)?'#546881':'#132638')
  for(const v of frames)square(v.x,v.z,'#305e75',10)
  for(const v of frames.slice(0,i+1))square(v.x,v.z,'#7edcd1',10)
  square(f.x,f.z,'#ffcf76',5)
  const time=[Math.floor(f.minute/60),f.minute%60].map(v=>String(v).padStart(2,'0')).join(':')
  $('output').textContent=time+' · '+f.mode+' · X +'+f.x+' / Z +'+f.z+' · Step '+i+' of '+(frames.length-1)
 }
 function refresh(){frames=routeFrames(d,+select.value);slider.max=frames.length-1;slider.value=0;draw()}
 select.onchange=refresh;slider.oninput=draw;refresh()
 $('#npcPackDownload').onclick=()=>{
  try{download(project.namespace+'-npc.zip',zip(npcFiles(project,+select.value,pace.valueAsNumber)))}
  catch(e){toast(e.message)}
 }
}
