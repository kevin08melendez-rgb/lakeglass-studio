import {extras} from './datapack.js'
import {validateRegistry} from './content.js'
import {dataFiles} from './recipes.js'
import {zip} from './pack.js'
const unsafe=/^(?:aux|prn|con|nul|com[1-9]|lpt[1-9])(?:\.|$)/i
function simple(s){
 return typeof s==='string'&&/^[a-z0-9_][a-z0-9_-]{0,58}$/.test(s)&&!unsafe.test(s)
}
export function bundle(p){
 if(p?.version!=='26.3')throw Error('Only Minecraft 26.3 has a build adapter.')
 const ns=p.namespace
 if(!simple(ns)||!/^([a-z][a-z0-9_-]+)$/.test(ns)||['minecraft','fabric','fabricloader','java','lakeglass_preview','lakeglass_probe'].includes(ns))throw Error('Choose a custom Fabric namespace of 2–59 lowercase characters.')
 const rows=validateRegistry(p.contentCatalog).entries
 if(!rows.length||rows.length>100)throw Error('Save 1–100 item or block entries first.')
 const paths=[],lang=Object.create(null),seen=new Set(),linked=new Set(),catalog=[]
 const add=(k,v)=>{if(seen.has(k))throw Error('Duplicate output '+k);seen.add(k);paths.push([k,v instanceof Uint8Array?v:JSON.stringify(v,null,2)])}
 const base='assets/'+ns+'/'
 for(const r of rows){
  const [namespace,name]=r.identifier.split(':')
  if(namespace!==ns||!simple(name))throw Error('Use '+ns+':name without folders or periods • '+r.identifier)
  if(!['item','block'].includes(r.kind))throw Error('Unsupported equipment type • '+r.identifier)
  if(r.model||r.sound||
     (r.kind==='block'&&(r.surface!=='opaque'||r.collision==='slab'||r.waterlogged!=='off')))
   throw Error('Unsupported fields on '+r.identifier+' • check the supported subset below.')
  const images=p.assets.filter(a=>a.type==='texture'&&a.name===r.texture)
  if(!r.texture||images.length!==1)throw Error('Choose one uniquely named project PNG for '+r.identifier)
  const a=images[0]
  if(!/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(a.data)||a.data.length>500000)throw Error('Expected a small PNG')
  const bytes=Uint8Array.from(atob(a.data.split(',')[1]),c=>c.charCodeAt(0)),v=new DataView(bytes.buffer)
  if(bytes.length<33||v.getUint32(0)!==0x89504e47||v.getUint32(4)!==0x0d0a1a0a||
     ![8,16,32,64,128,256].includes(v.getUint32(16))||v.getUint32(16)!==v.getUint32(20))
   throw Error('Use square PNGs, power of two, from 8 to 256 pixels')
  const model=ns+':'+r.kind+'/'+name
  add(base+'textures/'+r.kind+'/'+name+'.png',bytes)
  add(base+'items/'+name+'.json',{model:{type:'minecraft:model',model}})
  if(r.kind==='block'){
   if(r.drop&&!r.drop.startsWith('minecraft:')&&!rows.some(entry=>entry.identifier===r.drop))
    throw Error('Unresolved block drop '+r.drop+' • use a catalog entry or a vanilla item ID.')
   add(base+'blockstates/'+name+'.json',{variants:{'':{model}}})
   add(base+'models/block/'+name+'.json',{parent:'minecraft:block/cube_all',textures:{all:model}})
   add('data/'+ns+'/loot_table/blocks/'+name+'.json',{type:'minecraft:block',pools:[{rolls:1,entries:[{type:'minecraft:item',name:r.drop||r.identifier}],conditions:[{condition:'minecraft:survives_explosion'}]}]})
  }else add(base+'models/item/'+name+'.json',{parent:'minecraft:item/generated',textures:{layer0:model}})
  lang[r.kind+'.'+ns+'.'+name]=r.name
  const lore=r.description.trim()?r.kind+'.'+ns+'.'+name+'.description':undefined
  if(lore)lang[lore]=r.description.trim()
  linked.add(r.texture)
  catalog.push({identifier:r.identifier,kind:r.kind,rarity:r.rarity,lore,stack:r.stack,durability:r.durability,
   nutrition:r.nutrition,cooldown:r.cooldown,enchantability:r.enchantability,
   hardness:r.hardness,resistance:r.resistance,light:r.light,collision:r.collision})
 }
 if(p.recipes?.length){
  const ids=new Set(rows.map(r=>r.identifier))
  for(const r of p.recipes){
   if(!r.id.startsWith(ns+':')||!simple(r.id.slice(ns.length+1)))throw Error('Use simple recipe names inside '+ns)
   for(const id of [...r.grid,r.output])if(id&&!id.startsWith('#')&&!id.startsWith('minecraft:')&&!ids.has(id))throw Error('Unresolved item '+id)
  }
  for(const [path,json] of dataFiles(p.recipes,p.version).slice(1))add(path,JSON.parse(json))
 }
 for(const [file,body] of extras(p,true))add(file,JSON.parse(body))
 add(base+'lang/en_us.json',lang)
 add('m_'+ns.replaceAll('-','_')+'-entries.json',catalog)
 add('fabric.mod.json',{schemaVersion:1,id:ns,version:'0.1.0',name:ns+' · Studio build',environment:'*',entrypoints:{main:['studio.lakeglass.generated.m_'+ns.replaceAll('-','_')+'.ContentMod']},depends:{'fabric-api':'*',fabricloader:'>=0.20.1',minecraft:'26.3',java:'>=25'}})
 return {files:paths,linked,ns,rows:rows.length}
}
export function mount({root,project:p,download,esc}){
 root.innerHTML=`<section class="bench glass"><h2>Fabric content builder</h2>
 <p>Compile saved catalog designs, recipes, tags, advancements and matching project loot pools into a separate test mod. The generated JAR changes registries. Use a new test instance and a disposable world.</p>
 <article><h3>Build check</h3><output id="kitState"></output>
 <div class="row"><button class="primary" id="kitInput">Download build input</button><button id="kitZip">Inspect resources ZIP</button></div>
 <details><summary>Output paths</summary><pre id="kitFiles"></pre></details></article>
 <article><h3>Supported subset</h3><p>Use a unique project namespace and simple registry names. In Item &amp; block studio assign a square project PNG by filename. Save each design first. Both types support rarity, English names and optional tooltip descriptions. Items support stack size, durability, nutrition, cooldown ticks and enchantability. Positive nutrition enables eating with a 0.3 saturation modifier. Cooldowns require an action and enchantments require compatible tags.</p>
 <p>Opaque cubes support full or no collision, hardness, blast resistance and light. Leave Drop ID empty for a self drop or enter one catalog or vanilla item ID. Check vanilla IDs in game. External models, sounds, weapons and armor are unsupported.</p>
 <p>Install Fabric API 0.170.0-26.3 in the test instance. Run the build command from Studio. Replace the example path with your download. No installed files change. Use the registered IDs in a disposable creative test with commands enabled.</p>
 <pre>node preview/build.mjs "path/to/content.lakeglass"</pre></article></section>`
 const [input,zipButton]=root.querySelectorAll('button')
 try{
  const kit=bundle(p)
  root.querySelector('#kitState').textContent=kit.rows+' registrations · '+kit.files.length+' files · Minecraft 26.3 / Fabric / Java 25'
  root.querySelector('#kitFiles').textContent=kit.files.map(x=>x[0]).join('\n')
  input.onclick=()=>download('content.lakeglass',JSON.stringify({schema:1,format:'lakeglass-content',project:{version:p.version,namespace:p.namespace,recipes:p.recipes,packRules:p.packRules,economyLab:p.economyLab,contentCatalog:p.contentCatalog,assets:p.assets.filter(a=>kit.linked.has(a.name)&&a.type==='texture').map(({name,type,data})=>({name,type,data}))}}))
  zipButton.onclick=()=>download('generated-resources.zip',zip(kit.files))
 }catch(e){input.disabled=zipButton.disabled=true;root.querySelector('#kitState').textContent=e.message}
}

