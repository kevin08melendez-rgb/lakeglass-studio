import {check,presets} from './combat.js'
import {market,checkMarket} from './economy.js'
import {gardenTemplate,start,validateRules} from './garden.js'
import {validateVillage,village} from './entities.js'
import {campfire,validate as validateTree} from './skills.js'
import {decode,grid,hills} from './world.js'
import {createEntry,validateRegistry} from './content.js'
import {validate as validateMenu,normalize} from './menus.js'

const schema='lg.template.1'
const clone=structuredClone
const names={
 boxingLab:'Combat lab',garden:'Garden lab',npcLab:'Entity studio',skillTree:'Progression studio',
 economyLab:'Economy & loot',terrainDesign:'Terrain lab',menuStudio:'Menu studio',contentCatalog:'Item & block studio'
}
const count=(k,d)=>{
 if(!d)return 'empty'
 const value={boxingLab:d.sequence?.length,garden:d.rules?.crops?.length,npcLab:d.agents?.length,
  skillTree:d.tree?.nodes?.length,economyLab:d.rows?.length,terrainDesign:d.heights?.length,menuStudio:d.pages?.length,contentCatalog:d.entries?.length}[k]
 return typeof value==='number'?value+' '+({boxingLab:'strikes',garden:'crops',npcLab:'actors',skillTree:'skills',economyLab:'listings',terrainDesign:'columns',menuStudio:'screens',contentCatalog:'entries'}[k]):'existing design'
}
const wrap=(name,description,designs)=>({schema,name,description,permissions:Object.keys(designs).map(k=>'write:'+k),designs})
function supplies(entries){
 return {version:1,entries:entries.map(([kind,name,key,properties])=>({...createEntry(kind,'ridge'),name,identifier:'ridge:'+key,...properties}))}
}
export function library(){
 const boxingLab=presets()
 boxingLab.sequence=['Jab','Jab','Hook']
 Object.assign(boxingLab.target,{distance:1.8,guard:15,stamina:65,health:32})
 const rules=gardenTemplate()
 Object.assign(rules,{cash:36,rain:55})
 rules.crops.forEach((c,i)=>{c.name=['Dew melon','Mint fern','Canopy plum'][i]})
 const shop=market()
 shop.id='ridge:chests/boardwalk'
 const trade=village()
 trade.agents[0].greeting='Fresh catch at the boardwalk until sundown.'
 trade.agents[0].name='Cove merchant'
 const ruins=grid(24);hills(ruins,37)
 ruins.materials=ruins.heights.map(h=>h>7?2:4)
 const sentinel=village()
 sentinel.agents=[{...sentinel.agents[1],name:'Cinder guard',trust:-80,range:8,greeting:'The last gate is sealed.'}]
 const tree=campfire();tree.nodes[2].key='ridge:ration'
 const panels=[{name:'Landing',items:[
  {type:'panel',x:5,y:8,w:90,h:84,color:'#107a9c',opacity:86,radius:26},
  {type:'text',text:'Windward Bay',x:20,y:24,w:60,h:14,color:'#ecfcff',font:36,motion:'rise'},
  {type:'button',text:'Open chart',target:'Chart',x:33,y:63,w:34,h:12,color:'#11785c'}
 ].map(normalize)},{name:'Chart',items:[
  {type:'text',text:'Tide forecast',y:20,color:'#ffffff',font:22},
  {type:'progress',value:64,color:'#61eed0',x:25,y:40,w:50,h:5},
  {type:'button',text:'Return',target:'Landing',y:70}
 ].map(normalize)}]
 return [
  wrap('South pier sparring','Practice a double jab and hook against a guarded target.',{boxingLab}),
  wrap('Monsoon orchard','Three crops in rainy weather. The garden starts on day one.',{garden:rules}),
  wrap('Boardwalk market','A merchant, two local creatures and a weighted supply chest. The shop and actor simulations run separately.',{npcLab:trade,economyLab:shop}),
  wrap('High pass bivouac','A campfire skill tree and a trail ration design. Progress starts at zero unlocks.',{skillTree:tree,contentCatalog:supplies([['item','Trail ration','ration',{nutrition:5,stack:8}]])}),
  wrap('Glass reef expedition','Design a pressure hood, underwater lamp and sample pouch.',{contentCatalog:supplies([
   ['armor','Pressure hood','hood',{slot:'head',defense:3,durability:260}],
   ['block','Reef lamp','lamp',{waterlogged:'on',surface:'translucent',light:14}],
   ['item','Sample pouch','pouch',{stack:4}]
  ])}),
  wrap('Cinder gate','Patrol a slate and clay ridge. Terrain and sentinel use separate boards.',{terrainDesign:ruins,npcLab:sentinel}),
  wrap('Windward glass','Two linked glass screens with forecast and entry motion.',{menuStudio:{schema:'lg.menu.1',pages:panels}})
 ]
}
function exact(o,keys){
 if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||!keys.every(k=>Object.hasOwn(o,k)))throw Error('Package contains missing or unknown fields.')
}
function checkKeys(data,depth=0){
 if(depth>12)throw Error('Package nesting too deep.')
 if(!data||typeof data!=='object')return
 for(const [key,value] of Object.entries(data)){
  if(['__proto__','constructor','prototype','script','eval','code','url','onclick','onload'].includes(key))throw Error('Unsafe package key.')
  checkKeys(value,depth+1)
 }
}
function fields(d,example){exact(d,Object.keys(example))}
function convert(key,d){
 switch(key){
 case 'boxingLab':{
  const b=check(d),model=presets()
  fields(b,model);fields(b.moves,model.moves);fields(b.target,model.target)
  for(const k of ['Jab','Hook'])fields(b.moves[k],model.moves[k])
  return b
 }
 case 'garden':{
  const r=validateRules(d),model=gardenTemplate()
  fields(r,model);r.crops.forEach(c=>fields(c,model.crops[0]))
  return {rules:r,state:start(r)}
 }
 case 'npcLab':return validateVillage(d)
 case 'skillTree':{
  validateTree(d);const model=campfire()
  fields(d,model);d.nodes.forEach(n=>fields(n,model.nodes[0]))
  return {tree:d,earned:0,order:[]}
 }
 case 'economyLab':return checkMarket(d)
 case 'terrainDesign':return decode(d)
 case 'contentCatalog':exact(d,['version','entries']);return validateRegistry(d)
 case 'menuStudio':{
  const menu=validateMenu(d)
  for(const page of menu.pages)for(const row of page.items){
   if(row.asset||row.type==='image')throw Error('Only self-contained, texture-free menus can be packaged.')
   if(row.target&&!menu.pages.some(p=>p.name===row.target))throw Error('Unresolved menu target.')
  }
  return menu
 }
 default:throw Error('Unrecognized design permission.')
 }
}
export function prepare(data){
 exact(data,['schema','name','description','permissions','designs'])
 checkKeys(data)
 if(data.schema!==schema||typeof data.name!=='string'||!data.name.trim()||data.name.length>80||typeof data.description!=='string'||data.description.length>260)
  throw Error('Use lg.template.1 with a name and description.')
 const perms=data.permissions
 if(!Array.isArray(perms)||!perms.length||perms.length>8||new Set(perms).size!==perms.length||
   !perms.every(p=>typeof p==='string'&&p.startsWith('write:')&&Object.hasOwn(names,p.slice(6))))throw Error('Unsupported or duplicate permission.')
 const keys=perms.map(p=>p.slice(6))
 exact(data.designs,keys)
 if(new TextEncoder().encode(JSON.stringify(data)).length>524288)throw Error('Package exceeds 512 KiB.')
 return Object.fromEntries(keys.map(k=>[k,convert(k,clone(data.designs[k]))]))
}
export function capture(project,keys,name){
 if(!Array.isArray(keys)||!keys.length||keys.some(k=>!Object.hasOwn(names,k)||!Object.hasOwn(project,k)))throw Error('Select saved designs to package.')
 const result=wrap(name,'Local project design transfer. Playthroughs and earned XP reset.',Object.fromEntries(keys.map(k=>{
  const d=project[k]
  return [k,clone(k==='garden'?d.rules:k==='skillTree'?d.tree:d)]
 })))
 prepare(result)
 return result
}
// All permissions and conversions are validated before mutating the project.
export function apply(project,data){
 const patch=prepare(data),keys=Object.keys(patch)
 const before=keys.map(k=>[k,Object.hasOwn(project,k),clone(project[k])])
 const after=JSON.stringify(patch)
 for(const k of keys)project[k]=patch[k]
 return ()=>{
  if(JSON.stringify(Object.fromEntries(keys.map(k=>[k,project[k]])))!==after)throw Error('Designs have changed. Refusing to overwrite newer edits.')
  for(const [k,present,value] of before)if(present)project[k]=value;else delete project[k]
 }
}
export function mount({root,project,save,download,esc}){
 const presets=library()
 let choice=0,closed=false,previous=[],backup=null
 const q=s=>root.querySelector(s)
 const notify=msg=>{q('#tplStatus').textContent=msg}
 function show(msg=''){
  const t=presets[choice],patch=prepare(t)
  root.innerHTML=`<section class="lgTpl glass">
   <h2>Template library</h2><p>Design packages can replace only the listed project fields. They contain no executable extensions.</p>
   <div class="tpLine"><label>Choose a package<select id="tplSelect">${presets.map((p,i)=>'<option value="'+i+'" '+(i===choice?'selected':'')+'>'+esc(p.name)+'</option>').join('')}</select></label>
    <label>Import JSON for review<input id="tplImport" type="file" accept=".json"></label></div>
   <article><h3>${esc(t.name)}</h3><p>${esc(t.description)}</p>
   ${Object.entries(patch).map(([k,d])=>'<div class="tpChange"><b>'+names[k]+'</b><code>write:'+k+'</code><span>'+count(k,project[k])+' → '+count(k,d)+'</span><strong>'+(Object.hasOwn(project,k)?'Replace':'Create')+'</strong></div>').join('')}
   <details><summary>Review exact field changes</summary><pre>${esc(JSON.stringify(Object.fromEntries(Object.entries(patch).map(([k,d])=>[k,{before:project[k]??null,after:d}])),null,2))}</pre></details>
   <p>Applying replaces whole designs and resets their simulations. Undo is available during this visit. Download the previous project before leaving.</p>
   <div class="tpLine"><button class="primary" id="tplApply">Apply package</button><button id="tplUndo" ${!previous.length?'disabled':''}>Undo apply</button>
   <button id="tplBackup" ${!backup?'disabled':''}>Previous project backup</button><button id="tplExport">Export package</button></div>
   <output id="tplStatus" role="status">${esc(msg||'Review all changes before applying.')}</output></article>
   <article><h3>Package saved designs</h3><p>Transfer a selection to another project. Referenced assets are excluded. A menu with images needs a full project backup.</p>
   <div class="tpLine">${Object.keys(names).filter(k=>Object.hasOwn(project,k)).map(k=>'<label><input type="checkbox" name="tpKey" value="'+k+'">'+names[k]+'</label>').join('')||'Save one of the supported designs to enable selection.'}</div>
   <div class="tpLine"><input aria-label="Package name" id="tplName" maxlength="80" value="Studio collection"><button id="tplCapture">Preview selection</button></div></article></section>`
 }
 function add(data){
  prepare(data)
  if(presets.length>=24)throw Error('Package preview limit reached. Leave and reopen this tool.')
  choice=presets.push(data)-1;show('Loaded for review. Project unchanged.')
 }
 function click(e){
  try{
   switch(e.target.closest('button')?.id){
    case 'tplCapture':return add(capture(project,[...root.querySelectorAll('[name=tpKey]:checked')].map(x=>x.value),q('#tplName').value.trim()))
    case 'tplExport':return download('studio-template.json',JSON.stringify(presets[choice]))
    case 'tplBackup':if(backup)download('before-template.lakeglass',backup);return
    case 'tplApply':{
     const data=presets[choice],keys=Object.keys(prepare(data))
     if(!confirm('Apply '+data.name+'? Replace or create '+keys.map(k=>names[k]).join(', ')+'. This resets those previews.'))return
     const {history,...base}=project
     backup=JSON.stringify({format:'lakeglass-project',schema:1,project:base})
     previous.push(apply(project,data));if(previous.length>8)previous.shift()
     save();show('Applied. Open the listed tools to edit these designs.');return
    }
    case 'tplUndo':
     if(previous.length&&confirm('Restore the previous designs?')){
      previous.at(-1)();previous.pop();save();show('Previous designs restored.')
     }
   }
  }catch(error){notify(error.message)}
 }
 async function change(e){
  if(e.target.id==='tplSelect'){choice=Number(e.target.value);show();return}
  if(e.target.id!=='tplImport')return
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  try{
   if(file.size>524288)throw Error('Package exceeds 512 KiB.')
   const text=await file.text();if(!closed)add(JSON.parse(text))
  }catch(error){if(!closed)notify(error.message)}
 }
 show()
 root.addEventListener('click',click);root.addEventListener('change',change)
 return ()=>{closed=true;root.removeEventListener('click',click);root.removeEventListener('change',change)}
}
