import {validateVillage} from './entities.js'
import {zip} from './pack.js'

const clean=text=>text.replace(/[\x00-\x1f\x7f\u2028\u2029]/g,' ')
function prefix(ns){
 let h=2166136261
 for(const ch of ns)h=Math.imul(h^ch.charCodeAt(0),16777619)
 return 'lv'+(h>>>0).toString(36)
}
// The overworld clock starts at 06:00. Intervals include the opening hour only.
export function hours(start,end){
 const a=((start+18)%24)*1000,b=((end+18)%24)*1000
 return a<b?[a+'..'+(b-1)]:[a+'..23999',...(b?['0..'+(b-1)]:[])]
}
export function liveFiles(project){
 const ns=project.namespace
 if(project.version!=='26.3'||typeof ns!=='string'||!/^[a-z][a-z0-9_-]{1,47}$/.test(ns)||/^(minecraft|aux|con|prn|nul|com[1-9]|lpt[1-9])$/.test(ns))throw Error('Choose 26.3 and a custom namespace with 2–48 lowercase characters.')
 if(!project.npcLab)throw Error('Save a roster in Entity studio first.')
 const roster=validateVillage(project.npcLab).agents
 const a=project.liveActor===undefined?roster[0]:roster.find(x=>x.id===project.liveActor)
 if(!a)throw Error('Choose an actor from the current roster.')
 const root=ns+':lg_live/',q=prefix(ns),trust=q+'t',pick=q+'p',clock=q+'c',tag='lg.'+ns+'.live',near=tag+'.near'
 const actor='@e[type=minecraft:villager,tag='+tag,local=actor+',distance=..'+a.range+',limit=1]',all=actor+']'
 const label=a.name.replace(/[^a-zA-Z0-9 ._-]/g,' ').trim()||'Studio NPC'
 const say=(text,color='white',v)=>'tellraw @s '+JSON.stringify({text:clean(text),color,...(v?{click_event:{action:'run_command',command:'/trigger '+pick+' set '+v}}:{})})
 const fn=n=>'function '+root+n
 const files=[['pack.mcmeta',JSON.stringify({pack:{description:'Lakeglass live NPC',min_format:[121,1],max_format:[121,1]}})],
 ['data/minecraft/tags/function/load.json',JSON.stringify({values:[root+'load']})],
 ['data/minecraft/tags/function/tick.json',JSON.stringify({values:[root+'tick']})]]
 function write(k,...lines){files.push(['data/'+ns+'/function/lg_live/'+k+'.mcfunction',lines.join('\n')+'\n'])}
 write('load','scoreboard objectives add '+clock+' dummy','scoreboard objectives add '+trust+' dummy','scoreboard objectives add '+pick+' trigger','scoreboard players set #day '+clock+' 24000','scoreboard players set #timer '+clock+' 0')
 write('spawn','execute if dimension minecraft:overworld unless entity '+all+' positioned ~1 ~ ~ if block ~ ~ ~ air if block ~ ~1 ~ air summon minecraft:villager run '+fn('init'))
 write('init','tag @s[type=minecraft:villager] add '+tag,
 'execute if entity @s[type=minecraft:villager,tag='+tag+'] run data merge entity @s {NoAI:1b,NoGravity:1b,Silent:1b,PersistenceRequired:1b,CustomNameVisible:1b,CustomName:{text:"'+label+'"}}')
 write('tick','scoreboard players add #timer '+clock+' 1','execute if score #timer '+clock+' matches 10.. run '+fn('sense'))
 write('sense','scoreboard players set #timer '+clock+' 0',
 'execute as @a[tag='+near+'] at @s unless entity '+local+' run tag @s remove '+near,
 'execute in minecraft:overworld as '+all+' at @s if dimension minecraft:overworld if entity @a[distance=..'+a.range+'] run '+fn('look'))
 write('look','rotate @s facing entity @p[distance=..'+a.range+'] eyes',
 'execute as @a[distance=..'+a.range+',tag=!'+near+'] at @s run '+fn('talk'),
 'execute as @a[distance=..'+a.range+',tag='+near+'] at @s unless score @s '+pick+' matches 0 run '+fn('reply'))
 write('talk','execute unless entity @s[type=minecraft:player] run return 0','execute unless dimension minecraft:overworld run return 0',
 'execute at @s unless entity '+local+' run return 0','tag @s add '+near,
 'execute unless score @s '+trust+' matches -100..100 run scoreboard players set @s '+trust+' '+a.trust,
 'scoreboard players set @s '+pick+' 0','scoreboard players enable @s '+pick,
 'execute store result score #now '+clock+' run time query time','scoreboard players operation #now '+clock+' %= #day '+clock,
 say(a.name+' · '+a.faction,'gold'),
 ...hours(a.bed,a.wake).map(range=>'execute if score #now '+clock+' matches '+range+' run return run '+say('Resting. Come back after '+a.wake+':00.','gray')),
 ...hours(a.start,a.end).map(range=>'execute if score #now '+clock+' matches '+range+' run '+say('On duty until '+a.end+':00.','yellow')),
 'execute if score @s '+trust+' matches ..'+a.aggression+' run '+say('Keep your distance.','red'),
 'execute if score @s '+trust+' matches '+a.friend+'.. run '+say('Welcome back, friend!','green'),
 'execute if score @s '+trust+' matches '+(a.aggression+1)+'.. run '+say(a.greeting),
 say('[Offer help]','aqua',1),say('[Refuse help]','red',2))
 write('reply','execute unless entity @s[type=minecraft:player,tag='+near+'] run return 0',
 'execute at @s unless entity '+local+' run return 0',
 'execute store result score #now '+clock+' run time query time','scoreboard players operation #now '+clock+' %= #day '+clock,
 ...hours(a.bed,a.wake).map(range=>'execute if score #now '+clock+' matches '+range+' run return run '+fn('talk')),
 'execute if score @s '+pick+' matches 1 run scoreboard players add @s '+trust+' 10',
 'execute if score @s '+pick+' matches 2 run scoreboard players remove @s '+trust+' 10',
 'execute if score @s '+trust+' matches 101.. run scoreboard players set @s '+trust+' 100',
 'execute if score @s '+trust+' matches ..-101 run scoreboard players set @s '+trust+' -100',
 'tellraw @s [{"text":"Trust "},{"score":{"name":"@s","objective":"'+trust+'"}}]',fn('talk'))
 write('reset','scoreboard players reset @s[type=minecraft:player] '+trust,'tag @s[type=minecraft:player] remove '+near)
 write('cleanup','execute if dimension minecraft:overworld run kill '+actor+',distance=..24,limit=1,sort=nearest]')
 return files
}
export function mount({root,project,save,esc,download}){
 root.innerHTML='<section class="bench glass"><h2>Live NPC</h2><p>Place a stationary villager in a disposable Overworld. It faces the nearest player and offers chat choices on approach. Each player builds trust through responses.</p><article></article></section>'
 const host=root.querySelector('article')
 if(!project.npcLab){host.textContent='Save a roster in Entity studio first.';return}
 const roster=validateVillage(project.npcLab).agents
 host.innerHTML='<label>Actor<select id="liveActor">'+roster.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.name)+'</option>').join('')+'</select></label><pre></pre><button class="primary" id="liveZip">Export live NPC</button><p>Enable commands and chat. After installing the ZIP, reload once and spawn on a clear flat surface. Cleanup removes the nearest tagged actor within 24 blocks. Player trust persists until reset. Keep just one loaded copy.</p>'
 const select=host.querySelector('select'),button=host.querySelector('button'),info=host.querySelector('pre')
 if(project.liveActor!==undefined)select.value=project.liveActor
 function refresh(){
  try{
   const files=liveFiles(project),a=roster[select.selectedIndex]
   info.textContent=[a.faction+' · '+a.range+' block radius',a.greeting,'Trust '+a.trust+' · Wary at '+a.aggression+' · Friend at '+a.friend,'Shift '+a.start+':00–'+a.end+':00 · Rest '+a.bed+':00–'+a.wake+':00',...['spawn','talk','reset','cleanup'].map(n=>'/function '+project.namespace+':lg_live/'+n)].join('\n')
   button.disabled=false;button.onclick=()=>download(project.namespace+'-live.zip',zip(files))
  }catch(e){button.disabled=true;info.textContent=e.message}
 }
 select.onchange=()=>{project.liveActor=select.value;save();refresh()}
 refresh()
}
