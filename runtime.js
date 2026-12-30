import {liveFiles} from './live.js'
import {tradeFiles} from './trades.js'
import {questFiles} from './questpack.js'
import {npcFiles} from './npcpack.js'
import {cinePack} from './cinepack.js'
import {combined} from './datapack.js'
import {zip} from './pack.js'

const sources={
 quest:['Quest and journal',p=>questFiles(p),['lakeglass/setup','lakeglass/start']],
 route:['First NPC route · 20 ticks per step',p=>npcFiles(p),['studio_npc/spawn','studio_npc/play','studio_npc/cleanup']],
 camera:['Camera and subtitles',p=>cinePack(p).files,['lg_camera/start','lg_camera/stop']],
 live:['Reactive NPC',p=>liveFiles(p),['lg_live/spawn','lg_live/talk','lg_live/cleanup']],
 trades:['Merchant',p=>tradeFiles(p),['studio_shop/spawn','studio_shop/cleanup']],
 data:['Project data · omit when using the Fabric content JAR',p=>combined(p),[]]
}
export function bundleRuntime(p,selection){
 if(p.version!=='26.3'||!Array.isArray(selection)||!selection.length)throw Error('Choose at least one module for 26.3')
 const files=new Map(),commands=[]
 for(const name of new Set(selection)){
  if(!Object.hasOwn(sources,name))throw Error('Unknown module')
  const [label,build,actions]=sources[name]
  let entries
  try{entries=build(p)}catch(e){throw Error(label+' • '+e.message)}
  for(let [file,text] of entries){
   if(file==='pack.mcmeta')continue
   if(files.has(file)){
    if(!/^data\/minecraft\/tags\/function\/(tick|load)\.json$/.test(file))throw Error('Duplicate file '+file)
    text=JSON.stringify({values:[...new Set([...JSON.parse(files.get(file)).values,...JSON.parse(text).values])]})
   }
   files.set(file,text)
  }
  commands.push(...actions.map(act=>'/function '+p.namespace+':'+act))
 }
 return {entries:[['pack.mcmeta',JSON.stringify({pack:{description:'Lakeglass runtime',min_format:[121,1],max_format:[121,1]}})],...files],commands}
}
export function mount({root,project:p,download,save,esc}){
 const selected=p.runtimeModules??[p.story&&'quest',p.npcLab&&'route',p.cameraTrack&&'camera'].filter(Boolean)
 root.innerHTML=`<section class="glass bench"><h2>Runtime bundle</h2><p>Combine saved designs into one Java 26.3 data pack. Use a disposable world with commands enabled. Install this ZIP alone in place of the individual packs.</p><article><h3>Include in build</h3>${Object.entries(sources).map(([id,[name]])=>'<div class="row"><label><input type="checkbox" value="'+id+'" '+(Array.isArray(selected)&&selected.includes(id)?'checked':'')+'> '+esc(name)+'</label></div>').join('')}<p>Quest rewards change inventory and XP. With no saved story the quest uses the demo. The recorded NPC follows a fixed path on a clear 13 × 9 area. Camera playback turns your view.</p><output></output><div class="row"><button class="primary" id="rtZip">Export runtime ZIP</button><button id="rtSave">Save selection</button></div></article><article><h3>Test commands</h3><p>After /reload, run setup once. Start commands separately. Use stop or cleanup when finished.</p><pre id="rtCommands"></pre><details><summary>Generated files</summary><pre id="rtFiles"></pre></details></article></section>`
 const $=s=>root.querySelector(s)
 function refresh(){
  const ids=[...root.querySelectorAll('input:checked')].map(x=>x.value)
  $('#rtSave').onclick=()=>{p.runtimeModules=ids;save();$('output').textContent='Selection saved'}
  $('#rtZip').disabled=true
  $('#rtCommands').textContent=$('#rtFiles').textContent=''
  try{
   const {entries,commands}=bundleRuntime(p,ids)
   const blob=zip(entries)
   $('output').textContent=entries.length+' files · '+Math.ceil(blob.size/1024)+' KiB'
   $('#rtCommands').textContent=commands.join('\n')||'Use /reload to load the data.'
   $('#rtFiles').textContent=entries.map(x=>x[0]).join('\n')
   $('#rtZip').disabled=false
   $('#rtZip').onclick=()=>download('lakeglass-runtime.zip',blob)
  }catch(e){$('output').textContent=e.message}
 }
 root.onchange=refresh;refresh()
}
