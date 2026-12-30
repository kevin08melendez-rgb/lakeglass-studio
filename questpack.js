import {sampleStory,validate,audit} from './story.js'
import {zip} from './pack.js'

// Stable, short scoreboard names. Only generated identifiers enter command syntax.
function prefix(ns){
 let h=2166136261
 for(const ch of ns)h=Math.imul(h^ch.charCodeAt(0),16777619)
 return 'lq'+(h>>>0).toString(36)
}
const tell=(text,color='white',command)=>'tellraw @s '+JSON.stringify({text:text.replace(/[\x00-\x1f\x7f\u2028\u2029]/g,' '),color,...(command?{click_event:{action:'run_command',command}}:{})})
export function questFiles(p){
 if(p?.version!=='26.3')throw Error('Choose Minecraft 26.3.')
 const ns=p.namespace
 if(typeof ns!=='string'||!/^[a-z][a-z0-9_-]{1,58}$/.test(ns)||/^(minecraft|aux|prn|con|nul|com[1-9]|lpt[1-9])$/.test(ns))throw Error('Use a custom namespace of 2–59 lowercase letters, numbers, underscores or hyphens.')
 const s=validate(p.story===undefined?sampleStory():p.story)
 const tasks=s.tasks??[],reward=s.reward??{},base=ns+':lakeglass/',q=prefix(ns),scene=q+'s',pick=q+'p',active=q+'_active',finished=q+'_won',lost=q+'_lost'
 const counter=i=>q+'t'+i, flag=f=>q+'_f_'+f
 const files=[['pack.mcmeta',JSON.stringify({pack:{description:'Lakeglass quest • '+ns,min_format:[121,1],max_format:[121,1]}})],
  ['data/minecraft/tags/function/tick.json',JSON.stringify({values:[base+'tick']})]]
 const write=(path,lines)=>files.push(['data/'+ns+'/function/lakeglass/'+path+'.mcfunction',lines.join('\n')+'\n'])
 const call=n=>'function '+base+n
 const set=(key,n)=>'scoreboard players set @s '+key+' '+n
 const button=(text,code)=>tell(text,'aqua','/trigger '+pick+' set '+code)
 const complete=i=>'if score @s '+counter(i)+' matches '+tasks[i].target
 const running='unless entity @s[tag='+finished+'] unless entity @s[tag='+lost+']'
 const flags=new Set()
 for(const n of s.scenes)for(const e of n.choices)if(e.grant)flags.add(flag(e.grant))

 write('setup',['scoreboard objectives add '+pick+' trigger',...[scene,...tasks.map((_,i)=>counter(i))].map(k=>'scoreboard objectives add '+k+' dummy')])
 write('start',[
  'execute unless entity @s[type=minecraft:player] run return 0',
  'execute if entity @s[tag='+active+'] run return run '+call('show'),
  set(scene,1),'execute unless score @s '+scene+' matches 1 run return 0',
  ...tasks.map((_,i)=>set(counter(i),0)),set(pick,0),'tag @s add '+active,
  tell(s.title,'gold'),call('show')])
 write('reset',['execute unless entity @s[type=minecraft:player] run return 0',
  ...[active,finished,lost,...flags].map(k=>'tag @s remove '+k),
  ...[pick,scene,...tasks.map((_,i)=>counter(i))].map(k=>'scoreboard players reset @s '+k)])
 write('tick',[
  'execute as @a[tag='+active+',scores={'+pick+'=..-1}] run '+call('show'),
  'execute as @a[tag='+active+',scores={'+pick+'=1..}] run '+call('input'),
  'scoreboard players enable @a[tag='+active+'] '+pick])
 write('input',['execute if score @s '+pick+' matches 1 run return run '+call('journal'),
  ...s.scenes.filter(n=>n.choices.length).map(n=>'execute if score @s '+scene+' matches '+n.id+' run return run '+call('choose/'+n.id)),call('show')])
 write('show',[set(pick,0),'scoreboard players enable @s '+pick,
  ...s.scenes.map(n=>'execute if score @s '+scene+' matches '+n.id+' run return run '+call('scene/'+n.id))])
 write('journal',[tell(s.objective,'gold'),...tasks.map((t,i)=>'tellraw @s '+JSON.stringify({text:t.label.replace(/[\x00-\x1f\x7f\u2028\u2029]/g,' ')+(t.optional?' (optional) ':' '),extra:[{score:{name:'@s',objective:counter(i)}},{text:'/'+t.target}]})),
  'execute if entity @s[tag='+finished+'] run '+tell('Complete','green'),
  'execute if entity @s[tag='+lost+'] run '+tell('Failed','red'),call('show')])
 for(const [i,t] of tasks.entries()){
  const lines=['scoreboard players add @s '+counter(i)+' 1','execute '+complete(i)+' run '+tell('Objective complete • '+t.label,'green')]
  if(t.xp)lines.push('execute '+complete(i)+' run experience add @s '+t.xp+' points')
  write('task/'+i,lines)
 }
 const win=['tag @s add '+finished,tell('Complete • '+s.objective,'green')]
 if(reward.xp)win.push('experience add @s '+reward.xp+' points')
 if(reward.item)win.push('give @s '+reward.item+' '+reward.count)
 write('complete',win)
 const goals=['if entity @s[tag='+flag(s.goal)+']',...tasks.flatMap((t,i)=>t.optional?[]:[complete(i)])].join(' ')
 for(const n of s.scenes){
  const options=[tell(n.speaker,'gold'),tell(n.line)]
  const dispatch=[]
  for(const [i,e] of n.choices.entries()){
   const id=n.id*10+i+1,path='choice/'+id
   const need=e.needs?'if entity @s[tag='+flag(e.needs)+'] ':''
   options.push((need?'execute '+need+'run ':'')+button('['+(i+1)+'] '+e.label,id))
   dispatch.push('execute if score @s '+pick+' matches '+id+' '+need+'run return run '+call(path))
   const lines=[set(pick,0),set(scene,e.to)]
   if(e.grant){
    lines.push('tag @s add '+flag(e.grant))
    if(e.grant===s.failure){
     lines.push('execute '+running+' run '+tell('Quest failed','red'),'execute '+running+' run tag @s add '+lost)
    }else{
     const index=tasks.findIndex(t=>t.event===e.grant),task=tasks[index]
     if(task){
      const after=task.after?' '+complete(tasks.findIndex(t=>t.event===task.after)):''
      lines.push('execute '+running+after+' if score @s '+counter(index)+' matches ..'+(task.target-1)+' run '+call('task/'+index))
     }
     lines.push('execute '+running+' '+goals+' run '+call('complete'))
    }
   }
   write(path,[...lines,call('show')])
  }
  if(dispatch.length)write('choose/'+n.id,[...dispatch,call('show')])
  write('scene/'+n.id,[...options,button('[Journal]',1)])
 }
 return files
}
export function mount({root,project:p,download,esc}){
 root.innerHTML='<section class="glass bench"><h2>Quest data pack</h2><p>Export a playable chat adventure for a disposable Java 26.3 world. Edit the story in Dialogue &amp; quests. Save your changes there before export.</p><article id="questBuild"></article></section>'
 const host=root.querySelector('#questBuild')
 try{
  const files=questFiles(p),s=p.story??sampleStory(),base='/function '+p.namespace+':lakeglass/'
  host.innerHTML='<h3>'+esc(s.title)+'</h3><p>'+(!p.story?'Example story · ':'')+s.scenes.length+' scenes · '+(s.tasks??[]).length+' objectives · '+files.length+' files</p><p>'+esc(audit(s).join(' • '))+'</p><button class="primary" id="questZip">Export quest ZIP</button><p>Place the ZIP in the test world’s datapacks folder. Enable commands and chat. Reload, run setup once and start as a player. Click the responses in chat. Start resumes the current scene.</p><pre>'+esc('/reload\n'+base+'setup\n'+base+'start')+'</pre><p>Rewards change player XP and inventory. Reset clears progress for the executing player and allows rewards again. Use a fresh namespace for changed designs.</p><pre>'+esc(base+'reset')+'</pre><label>Inspect generated files<select id="questFile">'+files.map(([name],i)=>'<option value="'+i+'">'+esc(name)+'</option>').join('')+'</select></label><pre id="questCode"></pre>'
  const list=host.querySelector('#questFile')
  list.onchange=()=>host.querySelector('#questCode').textContent=files[+list.value][1]
  list.value='2';list.onchange()
  host.querySelector('#questZip').onclick=()=>download(p.namespace+'-quest.zip',zip(files))
 }catch(e){host.textContent=e.message}
}

