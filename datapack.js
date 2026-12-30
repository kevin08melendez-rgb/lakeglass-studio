import {resource,ingredient,dataFiles} from './recipes.js'
import {lootPack} from './economy.js'
import {zip} from './pack.js'

function compile(r){
 const [ns,key]=resource(r.id).split(':')
 if(r.id.split(/[:/]/).some(x=>/^(aux|prn|con|nul|com[1-9]|lpt[1-9])(\.|$)|\.$/i.test(x)))throw Error('Unsafe Windows filename')
 const dir='data/'+ns+'/'
 if(['item','block'].includes(r.kind)){
  if(!Array.isArray(r.values)||!r.values.length||r.values.length>128||new Set(r.values).size!==r.values.length)throw Error('Use 1–128 distinct members')
  return [dir+'tags/'+r.kind+'/'+key+'.json',{replace:false,values:r.values.map(ingredient)}]
 }
 if(r.kind!=='advancement'||!['task','goal','challenge'].includes(r.frame))throw Error('Unknown rule or frame')
 if(!Number.isInteger(r.xp)||r.xp<0||r.xp>100000)throw Error('XP must be an integer from 0 to 100000')
 for(const k of ['title','description'])if(typeof r[k]!=='string'||!r[k].trim()||r[k].length>256)throw Error('Check '+k)
 const display={icon:{id:resource(r.icon)},title:r.title,description:r.description,frame:r.frame,show_toast:true,announce_to_chat:false}
 const rewards={experience:r.xp}
 if(r.recipe)rewards.recipes=[resource(r.recipe)]
 if(r.loot)rewards.loot=[resource(r.loot)]
 const body={display,rewards,criteria:{obtain:{trigger:'minecraft:inventory_changed',conditions:{items:[{items:ingredient(r.obtain)}]}}}}
 if(r.parent)body.parent=resource(r.parent)
 else display.background='minecraft:gui/advancements/backgrounds/stone'
 return [dir+'advancement/'+key+'.json',body]
}
export function extras(p,jar=false){
 const rules=p.packRules??[]
 if(!Array.isArray(rules)||rules.length>128)throw Error('Limit of 128 rules')
 const map=new Map()
 const files=rules.map(r=>{
  const [path,body]=compile(r)
  if(jar&&!r.id.startsWith(p.namespace+':'))throw Error('Fabric rules must use the project namespace')
  const key=r.kind+' '+r.id
  if(map.has(key))throw Error('Duplicate '+key)
  map.set(key,r)
  return [path,JSON.stringify(body,null,2)]
 })
 const stack=new Set(),done=new Set(),local=id=>id?.startsWith(p.namespace+':')
 function follow(kind,id){
  const key=kind+' '+id
  if(done.has(key))return
  if(stack.has(key))throw Error('Circular reference at '+id)
  const r=map.get(key)
  if(!r){
   if(local(id))throw Error('Missing '+key)
   return
  }
  stack.add(key)
  if(kind==='advancement'){
   if(r.parent)follow(kind,r.parent)
   if(r.obtain.startsWith('#'))follow('item',r.obtain.slice(1))
   if(local(r.recipe)&&!p.recipes?.some(x=>x.id===r.recipe))throw Error('Missing recipe '+r.recipe)
   if(local(r.loot)&&r.loot!==p.economyLab?.id)throw Error('Local loot rewards require a matching saved economy pool')
  }else for(const v of r.values)if(v.startsWith('#'))follow(kind,v.slice(1))
  stack.delete(key);done.add(key)
 }
 for(const r of rules)follow(r.kind,r.id)
 for(const row of p.recipes??[])for(const id of row.grid)if(id.startsWith('#'))follow('item',id.slice(1))
 if(jar&&p.economyLab&&local(p.economyLab.id)){
  const pool=lootPack(p.economyLab,p.version)[1]
  if(pool[0].split('/').some(x=>/^(aux|prn|con|nul|com[1-9]|lpt[1-9])(\.|$)|\.$/i.test(x)))throw Error('Unsafe loot filename')
  files.push(pool)
 }
 return files
}
export function combined(p){
 if(p.version!=='26.3')throw Error('Choose Minecraft 26.3')
 const files=extras(p)
 if(p.recipes?.length)files.push(...dataFiles(p.recipes,p.version).slice(1))
 if(p.economyLab)files.push(...lootPack(p.economyLab,p.version).slice(1))
 if(!files.length)throw Error('Save a rule, recipe or loot pool first')
 return [['pack.mcmeta',JSON.stringify({pack:{description:'Lakeglass project data',min_format:[121,1],max_format:[121,1]}})],...files]
}
export function mount({root,project:p,save,download,esc,toast}){
 let rows=structuredClone(p.packRules??[]),at=-1,dirty=false
 if(!Array.isArray(rows)||rows.length>128)throw Error('Invalid rules')
 rows.forEach(compile)
 const history=[]
 const fields={title:'Title',description:'Description',icon:'Icon item',obtain:'Obtain item or #tag',xp:'XP reward',parent:'Parent advancement',recipe:'Unlock recipe',loot:'Reward loot table'}
 root.innerHTML=`<section class="glass bench"><h2>Data pack studio</h2><p>Create tags and award XP, recipes or loot when a player obtains an item. Save dependencies first. Verify external IDs in your test instance.</p>
 <article><div class="row"><select id="dpList" aria-label="Saved rules"></select><button id="dpNew">New rule</button><button id="dpDelete">Delete</button><button id="dpUndo">Undo</button></div>
 <div class="row"><label>Rule<select id="dpKind"><option value="item">Item tag</option><option value="block">Block tag</option><option value="advancement">Advancement</option></select></label><label>Resource ID<input id="dpId"></label></div>
 <label id="dpTag">Members · one ID per line, # for nested tags<textarea id="dpMembers" rows="5" style="width:100%"></textarea></label>
 <div id="dpAdv"><div class="row">${Object.entries(fields).map(([k,v])=>'<label>'+v+'<input id="dp'+k+'" type="'+(k==='xp'?'number':'text')+'"></label>').join('')}<label>Frame<select id="dpFrame"><option>task</option><option>goal</option><option>challenge</option></select></label></div></div>
 <div class="row"><button class="primary" id="dpSave">Save rule</button><output id="dpStatus"></output></div><pre id="dpPreview"></pre></article>
 <article><h3>Project data · 26.3</h3><p>Includes saved rules, recipes and the saved Economy & loot pool. Install only one copy of each resource.</p><button id="dpZip">Export combined ZIP</button><pre id="dpFiles"></pre></article></section>`
 const $=id=>root.querySelector('#dp'+id)
 function draft(){
  const kind=$('Kind').value,id=$('Id').value.trim()
  if(kind!=='advancement')return {kind,id,values:$('Members').value.trim().split(/[\s,]+/).filter(Boolean)}
  return {...Object.fromEntries(Object.keys(fields).map(k=>[k,$(k).value.trim()])),id,kind,xp:$('xp').valueAsNumber,frame:$('Frame').value}
 }
 function preview(){
  const r=draft()
  $('Tag').style.display=r.kind==='advancement'?'none':'block'
  $('Adv').style.display=r.kind==='advancement'?'block':'none'
  $('Save').disabled=true;$('Preview').textContent=''
  try{
   const next=rows.slice(),i=at<0?rows.length:at;next[i]=r
   $('Preview').textContent=extras({...p,packRules:next})[i].join('\n')
   $('Status').textContent=dirty||at<0?'Unsaved rule':'Saved'
   $('Save').disabled=false
  }catch(e){$('Status').textContent=e.message}
  $('Zip').disabled=true
  try{
   $('Files').textContent=combined(p).map(x=>x[0]).join('\n')
   $('Zip').disabled=dirty
  }catch(e){$('Files').textContent=e.message}
 }
 function open(i){
  at=i;dirty=false
  const r=rows[i]??{id:p.namespace+':collection_'+(rows.length+1),kind:'item'}
  $('List').innerHTML='<option value="-1">New rule</option>'+rows.map((v,j)=>'<option value="'+j+'">'+v.kind+' · '+esc(v.id)+'</option>').join('')
  $('List').value=i;$('Delete').disabled=i<0;$('Undo').disabled=!history.length
  $('Kind').value=r.kind;$('Id').value=r.id;$('Members').value=(r.values??['minecraft:stone']).join('\n')
  $('Frame').value=r.frame??'task'
  const defaults={xp:5,title:'First find',description:'Collect a stone',icon:'minecraft:stone',obtain:'minecraft:stone'}
  for(const k of Object.keys(fields))$(k).value=r[k]??defaults[k]??''
  preview()
 }
 function commit(next,index){
  history.push(rows);if(history.length>20)history.shift()
  rows=next;p.packRules=structuredClone(rows);save();open(index)
 }
 root.oninput=e=>{if(e.target!==$('List')){dirty=true;preview()}}
 function choose(i){if(!dirty||confirm('Discard pending edits?'))open(i);else $('List').value=at}
 $('List').onchange=()=>choose(+$('List').value)
 $('New').onclick=()=>choose(-1)
 $('Save').onclick=()=>{const next=rows.slice(),i=at<0?rows.length:at;next[i]=draft();commit(next,i)}
 $('Undo').onclick=()=>{rows=history.pop();p.packRules=structuredClone(rows);save();open(-1)}
 $('Delete').onclick=()=>{
  const next=rows.filter((_,i)=>i!==at)
  try{extras({...p,packRules:next});commit(next,-1)}catch(e){toast(e.message)}
 }
 $('Zip').onclick=()=>{try{download('project-data.zip',zip(combined(p)))}catch(e){toast(e.message)}}
 open(rows.length?0:-1)
}
