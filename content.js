// Studio design schema only. Ranges are design constraints, not a loader API.
const common={
  identifier:['Resource ID',128,''],name:['Display name',80,'Untitled'],description:['Description',256,''],
  rarity:['Rarity',['common','uncommon','rare','epic'],'common'],texture:['Texture filename',160,''],
  model:['Model ID',128,''],sound:['Sound ID',128,'']
}
const properties={
  item:{stack:['Stack limit',1,64,16],durability:['Durability',0,99999,0],nutrition:['Nutrition',0,20,0],cooldown:['Cooldown (ticks)',0,24000,0],enchantability:['Enchantability',0,100,0]},
  block:{hardness:['Hardness',0,10000,2,.1],resistance:['Blast resistance',0,100000,6,.1],light:['Light level',0,15,0],collision:['Collision',['full','slab','none'],'full'],surface:['Surface',['opaque','cutout','translucent'],'opaque'],waterlogged:['Waterlogging',['off','on'],'off'],drop:['Drop ID',128,'']},
  weapon:{damage:['Damage',0,1000,5,.1],speed:['Attacks / second',.1,20,1.5,.1],range:['Reach',.1,64,3,.1],knockback:['Knockback',0,30,1,.1],stamina:['Stamina / hit',0,100,10],durability:['Durability',1,99999,250],animation:['Attack clip ID',128,'']},
  armor:{slot:['Slot',['head','chest','legs','feet'],'chest'],defense:['Defense',0,100,6],toughness:['Toughness',0,50,1,.1],durability:['Durability',1,99999,300],bonus:['Set bonus ID',128,'']}
}
const keys=['identifier','model','sound','drop','animation','bonus']
const namespace=n=>typeof n==='string'&&/^[a-z0-9][a-z0-9_.-]*$/.test(n)&&n.length<=64
const rid=id=>{
  const parts=id.split(':')
  return parts.length===2&&namespace(parts[0])&&parts[1].split('/').every(x=>/^[a-z0-9_][a-z0-9_.-]*$/.test(x))
}
const fields=kind=>({...common,...properties[kind]})
export function createEntry(kind,ns,list=[]){
  if(!Object.hasOwn(properties,kind))throw Error('Unknown design kind')
  const record={kind}
  for(const [key,spec] of Object.entries(fields(kind)))record[key]=spec.length===3?spec[2]:spec[3]
  let index=1
  do{record.identifier=(namespace(ns)?ns:'example')+':'+kind+'_'+index++}while(list.some(x=>x.identifier===record.identifier))
  record.name='New '+kind
  return record
}
export function validateRegistry(catalog){
  if(catalog?.version!==1||!Array.isArray(catalog.entries)||catalog.entries.length>300)throw Error('Expected a v1 design catalog of at most 300 entries.')
  const seen=new Set()
  for(const row of catalog.entries){
    if(typeof row?.kind!=='string'||!Object.hasOwn(properties,row.kind))throw Error('Unknown design kind')
    const specs=fields(row.kind)
    if(Object.keys(row).some(k=>k!=='kind'&&!Object.hasOwn(specs,k)))throw Error('Unexpected field in '+row.kind)
    for(const [key,spec] of Object.entries(specs)){
      const v=row[key],[title,a,b,,increment=1]=spec
      if(Array.isArray(a)){
        if(!a.includes(v))throw Error('Invalid '+title)
      }else if(spec.length===3){
        if(typeof v!=='string'||v.length>a||(key==='name'&&!v.trim())||
           (keys.includes(key)&&(v||key==='identifier')&&!rid(v)))throw Error('Check '+title+'. Use namespace:path for resource IDs.')
      }else if(!Number.isFinite(v)||v<a||v>b||Math.abs(v/increment-Math.round(v/increment))>1e-7)throw Error(title+' requires '+a+'–'+b+' in steps of '+increment)
    }
    if(row.kind==='item'&&row.durability&&row.stack!==1)throw Error('Durable items require a stack limit of 1.')
    if(seen.has(row.identifier))throw Error('Duplicate ID '+row.identifier)
    seen.add(row.identifier)
  }
  return catalog
}
export function stats(r){
  switch(r.kind){
    case 'weapon':return [['Raw damage / second',+(r.damage*r.speed).toFixed(2)],['Hits per 100 stamina',r.stamina?Math.floor(100/r.stamina):'No cost'],['Reach',r.range]]
    case 'item':return [['Max stack',r.stack],['Nutrition / stack',r.stack*r.nutrition],['Cooldown (ticks)',r.cooldown]]
    case 'armor':return [['Defense',r.defense],['Toughness',r.toughness],['Durability',r.durability]]
    case 'block':return [['Light level',r.light],['Collision',r.collision],['Hardness',r.hardness]]
  }
}

export function mount({root,project,save,esc,download}){
  let list=[],undo=[],redo=[],index=-1,record,dirty=false,query=''
  try{list=validateRegistry(project.contentCatalog??{version:1,entries:[]}).entries}
  catch(e){root.textContent=e.message;return}
  const textures=project.assets.filter(a=>a.type==='texture'&&/^data:image\/png;base64,/.test(a.data))
  const q=s=>root.querySelector(s)
  const button=(action,title,disabled=false)=>'<button type="button" data-content-op="'+action+'" '+(disabled?'disabled':'')+'>'+esc(title)+'</button>'
  function field([key,spec]){
    const v=record[key],[label,a,b,,step=1]=spec
    const html=Array.isArray(a)?'<select name="'+key+'">'+a.map(o=>'<option '+(v===o?'selected':'')+'>'+o+'</option>').join('')+'</select>':
      '<input name="'+key+'" value="'+esc(v)+'" '+(spec.length===3?'maxlength="'+a+'" '+(key==='texture'?'list="lgcontenttextures"':''):'required type="number" min="'+a+'" max="'+b+'" step="'+step+'"')+'>'
    return '<label>'+label+html+'</label>'
  }
  function rows(){
    q('.ctlist').innerHTML=list.map((x,i)=>[x,i]).filter(([x])=>(x.identifier+' '+x.name+' '+x.kind).toLowerCase().includes(query.toLowerCase())).map(([x,i])=>
      '<button type="button" data-content-op="pick:'+i+'" aria-pressed="'+(i===index)+'"><b>'+esc(x.name)+'</b><small>'+esc(x.identifier)+' · '+x.kind+'</small></button>').join('')||'<small>No matching saved entries</small>'
  }
  const catalog=entries=>({version:1,entries})
  const replacement=()=>index===-1?[...list,record]:list.map((r,i)=>i===index?record:r)
  function preview(){
    const area=q('.ctpreview'),t=textures.find(a=>a.name===record.texture)
    q('.ctsubmit').disabled=true
    try{
      validateRegistry(catalog(replacement()))
      q('.ctsubmit').disabled=false
      area.innerHTML=(t?'<img alt="Project texture" src="'+esc(t.data)+'">':record.texture?'<b>Texture missing in project</b>':'')+
        '<h3>'+esc(record.name)+'</h3><small>'+esc(record.identifier)+'</small><p>'+esc(record.description)+'</p>'+
        stats(record).map(([title,value])=>'<div><span>'+title+'</span><b>'+esc(value)+'</b></div>').join('')+
        '<p>'+(dirty||index<0?'Unsaved draft':'Saved')+'</p><small>Design estimates only. External resource IDs are syntax checked, not resolved.</small>'
    }catch(e){area.textContent=e.message}
  }
  function show(i,custom){
    index=i;record=custom??list[i]??createEntry('item',project.namespace,list);dirty=!!custom
    root.innerHTML=`<section class="lgcontent">
      <div class="ctbar"><strong>Content registry · ${list.length}</strong>
      ${Object.keys(properties).map(k=>button('new:'+k,'+ '+k)).join('')}
      ${button('undo','Undo',!undo.length)}${button('redo','Redo',!redo.length)}
      ${button('download','Export saved JSON',!list.length)}
      <label>Merge JSON <input type="file" accept=".json"></label></div>
      <div role="status">Save each entry before leaving this view. Export includes saved designs only.</div>
      <div class="ctgrid">
        <section class="glass"><input type="search" placeholder="Search IDs and names" value="${esc(query)}"><div class="ctlist"></div></section>
        <form class="glass"><div class="ctbar"><b>${esc(record.kind.toUpperCase())}</b><button class="primary ctsubmit">Save entry</button>
        ${button('copy','Duplicate',index<0)}${button('remove','Remove',index<0)}</div>
        <div class="ctfields">${Object.entries(fields(record.kind)).map(field).join('')}</div>
        <datalist id="lgcontenttextures">${textures.map(t=>'<option value="'+esc(t.name)+'"></option>').join('')}</datalist></form>
        <section class="glass ctpreview"></section></div></section>`
    rows();preview()
    q('input[type=search]').oninput=e=>{query=e.target.value;rows()}
    q('form').oninput=e=>{
      const t=e.target
      record={...record,[t.name]:t.type==='number'?t.valueAsNumber:t.value}
      dirty=true;preview()
    }
    q('form').onsubmit=e=>{e.preventDefault();try{update(replacement(),index<0?list.length:index)}catch(err){warn(err)}}
    q('.lgcontent').onclick=act
    q('input[type=file]').onchange=async e=>{
      const input=e.target,file=input.files[0];input.value=''
      if(!file)return
      try{
        if(file.size>2*1024*1024)throw Error('2 MB limit')
        const imported=validateRegistry(JSON.parse(await file.text())).entries
        if(input.isConnected&&imported.length&&discard())update([...list,...imported],list.length)
      }catch(err){if(input.isConnected)warn(err)}
    }
  }
  function warn(e){q('[role=status]').textContent=e.message}
  const discard=()=>!dirty||confirm('Discard unsaved draft changes?')
  function act(e){
    const b=e.target.closest('[data-content-op]')
    if(!b)return
    const [op,arg]=b.dataset.contentOp.split(':')
    if(op==='download')return download('content-catalog.json',JSON.stringify(catalog(list),null,2))
    if(!discard())return
    if(op==='new')return show(-1,createEntry(arg,project.namespace,list))
    if(op==='pick')return show(Number(arg))
    if(op==='copy')return show(-1,{...list[index],identifier:createEntry(record.kind,project.namespace,list).identifier})
    if(op==='remove'){
      if(confirm('Remove this saved entry? References in other designs will remain unchanged.'))update(list.filter((_,i)=>i!==index),list.length>1?0:-1)
      return
    }
    const [from,to]=op==='undo'?[undo,redo]:[redo,undo]
    to.push(list);const next=from.pop();persist(next,next.length?0:-1)
  }
  function persist(next,i){
    list=next;project.contentCatalog=catalog(list);save();query='';show(i)
  }
  function update(next,i){
    validateRegistry(catalog(next));undo.push(list);if(undo.length>30)undo.shift();redo=[];persist(next,i)
  }
  show(list.length?0:-1)
}
