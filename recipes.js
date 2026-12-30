import {zip} from './pack.js'
export function resource(s){
 if(typeof s!=='string'||!/^([a-z0-9_-][a-z0-9_.-]{0,62}):([a-z0-9_.\/-]{1,118})$/.test(s)||
   s.split(':')[1].split('/').some(v=>!v||v==='.'||v==='..'))throw Error('Use namespace:path • '+String(s).slice(0,120))
 return s
}
function integer(x,max){
 if(!Number.isInteger(x)||x<1||x>max)throw Error('Enter a whole number from 1 to '+max)
 return x
}
const cooking=['smelting','smoking','blasting','campfire_cooking']
export function ingredient(s){return s.startsWith('#')?'#'+resource(s.slice(1)):resource(s)}
export function compile(row){
 resource(row.id)
 if(!Array.isArray(row.grid)||row.grid.length!==9||row.grid.some(s=>typeof s!=='string'))throw Error('Expected nine grid cells')
 const ingredients=row.grid.filter(Boolean).map(ingredient)
 if(!ingredients.length)throw Error('Add an ingredient')
 const result={id:resource(row.output),count:integer(row.count,64)}
 if(row.kind==='stonecutting'){
  if(ingredients.length!==1||!row.grid[0])throw Error('Stonecutting needs one input at top left')
  return {type:'minecraft:stonecutting',ingredient:ingredients[0],result}
 }
 if(cooking.includes(row.kind)){
  if(ingredients.length!==1||!row.grid[0]||row.count!==1)throw Error('Cooking needs one input at top left and one output')
  if(!Number.isFinite(row.xp)||row.xp<0||row.xp>1000)throw Error('XP must be between 0 and 1000')
  return {type:'minecraft:'+row.kind,ingredient:ingredients[0],cookingtime:integer(row.ticks,72000),experience:row.xp,result}
 }
 if(row.kind==='shapeless')return {type:'minecraft:crafting_shapeless',ingredients,result}
 if(row.kind!=='shaped')throw Error('Unknown recipe type')
 const symbols=new Map()
 const lines=row.grid.map(v=>{
  if(!v)return ' '
  if(!symbols.has(v))symbols.set(v,String.fromCharCode(65+symbols.size))
  return symbols.get(v)
 }).join('').match(/.{3}/g)
 while(!lines[0].trim())lines.shift()
 while(!lines.at(-1).trim())lines.pop()
 while(lines.every(s=>s.startsWith(' ')))lines.forEach((s,i)=>lines[i]=s.slice(1))
 while(lines.every(s=>s.endsWith(' ')))lines.forEach((s,i)=>lines[i]=s.slice(0,-1))
 return {type:'minecraft:crafting_shaped',key:Object.fromEntries([...symbols].map(([id,key])=>[key,id])),pattern:lines,result}
}
export function dataFiles(rows,version){
 if(version!=='26.3')throw Error('Export is restricted to inspected version 26.3')
 if(!Array.isArray(rows)||!rows.length||rows.length>256)throw Error('Save 1–256 recipes')
 const ids=new Set()
 return [['pack.mcmeta',JSON.stringify({pack:{description:'Lakeglass recipes',min_format:121,max_format:121}})],...rows.map(row=>{
  const output=compile(row)
  if(ids.has(row.id))throw Error('Duplicate recipe ID')
  ids.add(row.id)
  const [ns,path]=row.id.split(':')
  return ['data/'+ns+'/recipe/'+path+'.json',JSON.stringify(output,null,2)]
 })]
}
export function mount({root,project:p,save,download,esc,toast}){
 let rows=structuredClone(p.recipes??[]),at=-1,dirty=false
 if(!Array.isArray(rows)||rows.length>256)throw Error('Invalid recipe collection')
 rows.forEach(compile)
 const ids=[...(p.contentCatalog?.entries??[]).map(x=>x.identifier),...(p.packRules??[]).filter(x=>x.kind==='item').map(x=>'#'+x.id)].map(x=>'<option value="'+esc(x)+'"></option>').join('')
 root.innerHTML=`<section class="glass bench"><h2>Recipe studio</h2><p>Choose saved design IDs or type a registered item ID. Use #namespace:tag for ingredients. Cooking and stonecutting use the top left cell only. Verify external items in a test profile. Export uses saved recipes only.</p>
 <article><div class="row"><select id="recipeList" aria-label="Saved recipe"></select><button id="fresh">New</button><button id="drop">Delete saved</button><button id="buildData">Build data pack</button></div>
 <datalist id="registryHints">${ids}</datalist>
 <div class="row"><label>Recipe ID<input id="recipeId"></label><label>Type<select id="recipeKind"><option>shaped</option><option>shapeless</option><option>smelting</option><option>smoking</option><option>blasting</option><option>campfire_cooking</option><option>stonecutting</option></select></label></div>
 <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">${Array.from({length:9},(_,i)=>'<input class="ingredient" list="registryHints" placeholder="Empty" aria-label="Ingredient '+(i+1)+'" style="min-width:0;width:100%">').join('')}</div>
 <div class="row"><label>Result<input id="resultId" list="registryHints"></label><label>Count<input id="yieldCount" type="number" min="1" max="64"></label><label>Cooking ticks<input id="cook" type="number"></label><label>Cooking XP<input id="xp" type="number" step=".1"></label></div>
 <div class="row"><button id="keep" class="primary">Save recipe</button><output></output></div><pre></pre></article></section>`
 const $=s=>root.querySelector(s),cells=[...root.querySelectorAll('.ingredient')],list=$('#recipeList')
 function row(){return {id:$('#recipeId').value.trim(),kind:$('#recipeKind').value,grid:cells.map(c=>c.value.trim()),output:$('#resultId').value.trim(),count:$('#yieldCount').valueAsNumber,ticks:$('#cook').valueAsNumber,xp:$('#xp').valueAsNumber}}
 function preview(){
  const r=row()
  $('#cook').disabled=$('#xp').disabled=!cooking.includes(r.kind)
  $('#keep').disabled=true
  try{
   const result=compile(r)
   if(rows.some((e,i)=>i!==at&&e.id===r.id))throw Error('Duplicate recipe ID')
   if(at<0&&rows.length>=256)throw Error('Limit of 256 recipes')
   $('pre').textContent=JSON.stringify(result,null,2)
   $('output').textContent=dirty?'Unsaved changes':'Saved recipe'
   $('#keep').disabled=false
  }catch(e){$('pre').textContent='';$('output').textContent=e.message}
  $('#buildData').disabled=dirty||!rows.length
 }
 function open(i){
  at=i;dirty=false
  list.innerHTML='<option value="-1">New recipe</option>'+rows.map((s,j)=>'<option value="'+j+'">'+esc(s.id)+'</option>').join('')
  list.value=i;$('#drop').disabled=i<0
  const r=rows[i]??{id:p.namespace+':recipe_'+(rows.length+1),kind:'shaped',grid:Array(9).fill(''),output:'',count:1,ticks:200,xp:0}
  for(const [id,key] of Object.entries({recipeId:'id',recipeKind:'kind',resultId:'output',yieldCount:'count',cook:'ticks',xp:'xp'}))$('#'+id).value=r[key]
  cells.forEach((c,j)=>c.value=r.grid[j]);preview()
 }
 root.oninput=e=>{if(e.target!==list){dirty=true;preview()}}
 function choose(i){if(!dirty||confirm('Discard unsaved recipe changes?'))open(i);else list.value=at}
 list.onchange=()=>choose(+list.value)
 $('#fresh').onclick=()=>choose(-1)
 $('#keep').onclick=()=>{
  const r=row();if(!cooking.includes(r.kind)){r.xp=0;r.ticks=200}
  if(at<0)at=rows.length
  rows[at]=r;p.recipes=structuredClone(rows);save();open(at)
 }
 $('#drop').onclick=()=>{if(confirm('Delete this saved recipe?')){rows.splice(at,1);p.recipes=structuredClone(rows);save();open(rows.length?0:-1)}}
 $('#buildData').onclick=()=>{try{download('lakeglass-recipes.zip',zip(dataFiles(rows,p.version)))}catch(e){toast(e.message)}}
 open(rows.length?0:-1)
}
