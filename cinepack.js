import {sample,validateCamera,cameraTemplate} from './cinema.js'
import {zip} from './pack.js'

const settings={
  yaw:['Center yaw °',-180,180,0],
  pitch:['Center pitch °',-90,90,0],
  width:['Horizontal sweep °',0,360,90],
  height:['Vertical sweep °',0,180,60],
  speed:['Speed ×',0.25,4,1],
  hold:['Final hold · ticks',0,200,20]
}
function checked(input){
  const values={}
  for(const [name,[label,lo,hi,initial]] of Object.entries(settings)){
    const v=input&&Object.hasOwn(input,name)?input[name]:initial
    if(!Number.isFinite(v)||v<lo||v>hi||(name==='hold'&&!Number.isInteger(v)))
      throw Error(label+' must be between '+lo+' and '+hi+(name==='hold'?' in whole ticks':''))
    values[name]=v
  }
  return values
}
function angle(n){return +n.toFixed(3)}
function caption(text){
  return text.toWellFormed().replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g,' ')
}
const effects={
  title:[],
  particle:['end_rod','cloud','happy_villager','electric_spark','flame'],
  sound:['block.bell.use','entity.experience_orb.pickup','entity.arrow.hit','block.amethyst_block.hit'],
  shake:['gentle','medium','strong']
}
function cueTrack(cues,length){
  if(!Array.isArray(cues)||cues.length>64)throw Error('Use at most 64 cues')
  const seen=new Set()
  return cues.map((c,i)=>{
    const tick=c?.tick,type=c?.type,value=c?.value
    if(!Number.isInteger(tick)||tick<0||tick>=length)
      throw Error('Cue '+(i+1)+' needs a whole tick from 0 to '+(length-1))
    if(typeof type!=='string'||!Object.hasOwn(effects,type)||typeof value!=='string'||
      (type==='title'?(!caption(value).trim()||value.length>96):!effects[type].includes(value)))
      throw Error('Invalid cue '+(i+1))
    const key=type+tick
    if(seen.has(key))throw Error('Move the duplicate '+type+' cue at tick '+tick)
    seen.add(key)
    return {tick,type,value:type==='title'?caption(value):value}
  })
}
function commands({type,value}){
  switch(type){
    case 'title':return ['title @s times 4 20 6','title @s title '+JSON.stringify({text:value})]
    case 'particle':return ['execute at @s anchored eyes run particle minecraft:'+value+' ^ ^ ^3 0.35 0.2 0.35 0.02 12 normal @s']
    case 'sound':return ['execute at @s run playsound minecraft:'+value+' player @s ~ ~ ~ 0.5 1']
    default:return []
  }
}
function clockName(namespace){
  let n=0
  for(const c of namespace)n=(Math.imul(n,31)+c.charCodeAt(0))>>>0
  return 'lgcam'+n.toString(36)
}
export function cinePack(project){
  if(project.version!=='26.3')throw Error('Set the project target to Minecraft 26.3')
  const ns=project.namespace
  if(typeof ns!=='string'||!/^[a-z][a-z0-9_-]{0,62}$/.test(ns)||/^(minecraft|con|nul|prn|aux|com[1-9]|lpt[1-9])$/.test(ns))
    throw Error('Use a custom lowercase namespace starting with a letter')
  const {keys,fps}=validateCamera(project.cameraTrack)
  const config=checked(project.cineSettings)
  const {yaw,pitch,width,height,speed,hold}=config
  const end=keys.at(-1).frame
  const last=Math.ceil(end*20/(fps*speed))
  const length=last+hold+1
  if(length>2400)throw Error('Limit of 2,400 ticks including the last frame and hold. Shorten the shot or increase speed.')
  const cues=cueTrack(project.cineSettings?.cues??[],length)
  config.cues=cues
  const frames=[]
  let shakeStart=-20,strength=0
  for(let t=0;t<length;t++){
    const frame=t>=last?end:t*fps*speed/20
    const k=sample(keys,frame)
    const shake=cues.find(c=>c.type==='shake'&&c.tick===t)
    if(shake){
      shakeStart=t
      strength={gentle:.4,medium:1,strong:2}[shake.value]
    }
    const age=t-shakeStart,amplitude=strength*Math.max(0,1-age/16)
    frames.push({frame:angle(frame),yaw:angle(yaw+(k.x-50)*width/100+amplitude*Math.cos(age*2)),
      pitch:angle(Math.min(90,Math.max(-90,pitch+(k.y-50)*height/100+amplitude*Math.sin(age*1.5)))),text:caption(k.subtitle)})
  }
  const clock=clockName(ns),paused=clock+'_pause'
  const base=ns+':lg_camera/'
  const files=[['pack.mcmeta',JSON.stringify({pack:{description:'Lakeglass camera • '+ns,min_format:[121,1],max_format:[121,1]}})]]
  for(const name of ['load','tick'])files.push(['data/minecraft/tags/function/'+name+'.json',JSON.stringify({replace:false,values:[base+name]})])
  function fn(name,lines){
    files.push(['data/'+ns+'/function/lg_camera/'+name+'.mcfunction',lines.join('\n')+'\n'])
  }
  fn('load',['scoreboard objectives add '+clock+' dummy'])
  fn('tick',['execute as @a[scores={'+clock+'=0..},tag=!'+paused+'] run function '+base+'step'])
  fn('start',['tag @s[type=minecraft:player] remove '+paused,'scoreboard players set @s[type=minecraft:player] '+clock+' 0'])
  fn('pause',['tag @s[type=minecraft:player,scores={'+clock+'=0..}] add '+paused])
  fn('resume',['tag @s[type=minecraft:player] remove '+paused])
  const stop=['tag @s[type=minecraft:player] remove '+paused,'scoreboard players reset @s[type=minecraft:player] '+clock]
  if(cues.some(c=>c.type==='title'))stop.unshift('execute if score @s '+clock+' matches 0.. run title @s reset')
  const action=text=>'title @s actionbar '+JSON.stringify({text})
  if(frames.some(f=>f.text))stop.unshift('execute if score @s '+clock+' matches 0.. run '+action(''))
  fn('stop',stop)
  const guard='execute if score @s '+clock+' matches '
  const step=[]
  // Dispatch in blocks so each player runs at most 60 checks plus one block per tick.
  for(let from=0;from<length;from+=40){
    const to=Math.min(from+39,length-1),name='part_'+from,lines=[]
    step.push(guard+from+'..'+to+' run function '+base+name)
    for(let t=from;t<=to;t++){
      const f=frames[t],prefix=guard+t+' run '
      lines.push(prefix+'rotate @s '+f.yaw+' '+f.pitch)
      for(const cue of cues)if(cue.tick===t)for(const cmd of commands(cue))lines.push(prefix+cmd)
      if(f.text||frames[t-1]?.text)lines.push(prefix+action(f.text))
    }
    fn(name,lines)
  }
  step.push('scoreboard players add @s '+clock+' 1',guard+length+'.. run function '+base+'stop')
  fn('step',step)
  return {config,frames,files,clock,base}
}

export function mount({root,project,save,download,toast}){
  root.innerHTML=`<section class="bench glass"><h2>Cutscene pack</h2>
    <p>Convert Cutscene editor focus keys to player yaw and pitch at 20 ticks per second. Subtitles appear in the action bar. This changes your view and leaves it at the last angle. Movement remains live. Use a safe spot in a disposable world with commands enabled.</p>
    <article><h3>Camera mapping</h3><p id="cpSource"></p><button id="cpTemplate">Create example camera track</button>
    <div class="row">${Object.entries(settings).map(([name,[label,lo,hi]])=>'<label>'+label+'<input type="number" id="cp_'+name+'" min="'+lo+'" max="'+hi+'" step="'+(name==='hold'?1:'any')+'"></label>').join('')}</div>
    <div class="row"><button id="cpSave">Save settings</button><button id="cpZip" class="primary">Download camera ZIP</button></div>
    <output id="cpStatus" role="status"></output></article>
    <article><h3>Tick preview</h3><input type="range" id="cpScrub" aria-label="Preview tick" min="0" max="0" value="0" style="width:100%"><pre id="cpSample"></pre>
    <p>Focus 50%, 50% uses the center angles. Pitch is limited to ±90°. Zoom, fades and backdrops stay in the storyboard. Fast playback can skip short cues.</p></article>
    <article><h3>Event tracks</h3><p>Scrub to a tick, then add a cue. Cue times stay fixed when speed changes. Shake moves the camera for up to 16 ticks. Save settings above to keep edits.</p>
    <div class="row"><button id="cpAddTitle">Add title</button><button id="cpAddParticle">Add particles</button><button id="cpAddSound">Add effect sound</button><button id="cpAddShake">Add shake</button></div>
    <div id="cpEvents"></div></article>
    <article><h3>Player controls</h3><p>Install the ZIP in the test world's datapacks folder. Run /reload, then start as a player. Playback ends automatically. Use stop before removing the pack.</p><pre id="cpCommands"></pre></article></section>`
  const $=id=>root.querySelector('#cp'+id)
  let built
  const initial=checked()
  const cues=[]
  function addCue(type,value,tick){
    if(cues.length>=64){toast('Maximum of 64 cues');return}
    const row=document.createElement('div')
    row.className='row'
    row.innerHTML='<label>Tick<input type="number" min="0" step="1" max="2399" style="width:6em"></label><label></label><button>Jump</button><button>Remove</button>'
    const field=row.querySelector('input'),label=row.querySelectorAll('label')[1]
    const [jump,remove]=row.querySelectorAll('button')
    field.value=tick
    const v=document.createElement(type==='title'?'input':'select')
    if(type==='title')v.maxLength=96
    else for(const name of effects[type])v.add(new Option(name,name))
    v.value=value
    label.textContent=type+' '
    label.append(v)
    const entry={field,type,v}
    cues.push(entry)
    $('Events').append(row)
    field.oninput=v.oninput=refresh
    jump.onclick=()=>{if(built){$('Scrub').value=field.value;preview()}}
    remove.onclick=()=>{row.remove();cues.splice(cues.indexOf(entry),1);refresh()}
  }
  for(const type of Object.keys(effects)){
    $('Add'+type[0].toUpperCase()+type.slice(1)).onclick=()=>{
      addCue(type,effects[type][0]??'Chapter one',$('Scrub').valueAsNumber)
      refresh()
    }
  }
  const saved=project.cineSettings?.cues??[]
  try{for(const c of cueTrack(saved,2400))addCue(c.type,c.value,c.tick)}
  catch(e){throw Error('Invalid saved camera cues. '+e.message)}
  for(const key of Object.keys(settings)){
    const field=$('_'+key)
    field.value=project.cineSettings?.[key]??initial[key]
    field.oninput=refresh
  }
  function preview(){
    if(!built)return
    const i=$('Scrub').valueAsNumber,f=built.frames[i]
    $('Sample').textContent='Tick '+i+' · source frame '+f.frame+' · yaw '+f.yaw+'° · pitch '+f.pitch+'°\n'+f.text
    for(const c of built.config.cues)if(c.tick===i)$('Sample').textContent+='\n'+c.type+' · '+c.value
  }
  function refresh(){
    $('Template').hidden=Boolean(project.cameraTrack)
    $('Source').textContent=project.cameraTrack?'Using the saved camera track. Edit keys in Cutscene editor.':'Save a key in Cutscene editor or create an example below.'
    $('Save').disabled=$('Zip').disabled=true
    $('Scrub').disabled=true
    $('Sample').textContent=$('Commands').textContent=$('Status').textContent=''
    built=null
    if(!project.cameraTrack)return
    try{
      const cineSettings=Object.fromEntries(Object.keys(settings).map(k=>[k,$('_'+k).valueAsNumber]))
      cineSettings.cues=cues.map(({field,type,v})=>({tick:field.valueAsNumber,type,value:v.value}))
      built=cinePack({...project,cineSettings})
      $('Save').disabled=$('Zip').disabled=$('Scrub').disabled=false
      $('Scrub').max=built.frames.length-1
      $('Status').textContent=built.frames.length+' ticks · '+(built.frames.length/20).toFixed(2)+' seconds · '+built.files.length+' files'
      $('Commands').textContent=['start','pause','resume','stop'].map(name=>'/function '+built.base+name).join('\n')
      preview()
    }catch(e){$('Status').textContent=e.message}
  }
  $('Template').onclick=()=>{
    if(project.cameraTrack)return
    const doc=cameraTemplate()
    doc.keys[0].subtitle='Look toward the shore'
    doc.keys[1].subtitle='Follow the tide'
    project.cameraTrack=doc
    save();refresh()
  }
  $('Save').onclick=()=>{project.cineSettings={...built.config};save();toast('Camera settings saved')}
  $('Zip').onclick=()=>download('camera-pack.zip',zip(built.files))
  $('Scrub').oninput=preview
  refresh()
}
