import {validate} from './menus.js'
import {java} from './logic.js'
import {zip} from './pack.js'

// A fixed set of generated paths. No project path or method text is evaluated.
export function generate(p){
 if(p.version!=='26.3')throw Error('Preview target must be Minecraft 26.3')
 if(!p.menuStudio)throw Error('Save a Menu studio design first')
 const {pages}=validate(p.menuStudio)
 const warnings=new Set(),files=[],images=new Map()
 const layout=pages.map(page=>({name:page.name,items:page.items.filter(w=>!w.hidden).map(w=>{
  const {type,text,x,y,w:width,h,value}=w
  if(!['panel','text','progress','slider','image','button'].includes(type))throw Error('Unsupported widget • '+type+' on '+page.name)
  if(w.anchor!=='fluid')warnings.add('Fixed anchors are flattened to percentages.')
  if(type==='slider')warnings.add('Sliders show saved values only.')
  if(type==='button'&&!w.target)warnings.add('Unlinked buttons are disabled.')
  const target=pages.findIndex(q=>q.name===w.target)
  if(type==='button'&&w.target&&target<0)throw Error('Missing screen '+w.target)
  let image=''
  if(type==='image'){
   const asset=p.assets.find(a=>a.id===w.asset&&a.type==='texture')
   if(!asset||!/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(asset.data)||asset.data.length>2000000)throw Error('Assign a PNG on '+page.name)
   if(!images.has(w.asset)){
    const bytes=Uint8Array.from(atob(asset.data.split(',')[1]),c=>c.charCodeAt(0))
    const view=new DataView(bytes.buffer)
    if(bytes.length<33||view.getUint32(0)!==0x89504e47||view.getUint32(4)!==0x0d0a1a0a||
       ![16,20].every(k=>view.getUint32(k)>0&&view.getUint32(k)<=1024))throw Error('Invalid PNG dimensions')
    const path='textures/gui/page_'+images.size+'.png'
    images.set(w.asset,'lakeglass_preview:'+path)
    files.push(['assets/lakeglass_preview/'+path,bytes])
   }
   image=images.get(w.asset)
  }
  const color=(Math.round(w.opacity*2.55)<<24)|parseInt((type==='text'?w.ink:w.color).slice(1),16)
  return {type,text,x,y,w:width,h,color,value:Math.round(value),target,image}
 })}))
 const graph=p.gameGraph
 if(graph&&(graph.side!=='server'||!['itemUse','playerJoin'].includes(graph.event)))throw Error('Preview JAR accepts server itemUse or playerJoin only. Export other graphs separately.')
 const prefix='package studio.lakeglass.preview;\n'
 const source=graph?java(graph):'public final class LakeglassGraph {public interface Context {int health(); void health(int n); void give(String key,int count);}}'
 const invoke=graph?'LakeglassGraph.'+graph.event+'(ctx);':''
 const wrapper='final class GeneratedEvent {static final String NAME="'+(graph?.event??'')+'"; static void run(LakeglassGraph.Context ctx){'+invoke+'}}'
 files.push(['lg-preview.json',JSON.stringify({pages:layout})],['LakeglassGraph.java',prefix+source],['GeneratedEvent.java',prefix+wrapper])
 return {files,warnings:[...warnings],count:layout.length,source,event:graph?.event??'none'}
}
export function mount({root,project:p,download,esc}){
 root.innerHTML=`<section class="glass bench"><h2>Fabric preview builder</h2>
 <p>Local Minecraft 26.3 · Fabric Loader 0.20.1 · Java 25</p>
 <article><h3>Check the saved design</h3><output></output>
 <p>The title-screen preview supports text, panels, images, progress, linked buttons and static sliders. Buttons use native styling above other layers. Fonts, transitions, rounded corners and image tint are omitted.</p>
 <div class="row"><button id="fabricProject" class="primary">Download build input</button><button id="fabricGenerated">Generated files ZIP</button></div>
 <details><summary>Generated Java</summary><pre></pre></details></article>
 <article><h3>Build in a separate directory</h3><p>Run this from the Studio folder in PowerShell. Replace the path with your downloaded file.</p>
 <pre>node preview/build.mjs "path/to/preview.lakeglass"</pre>
 <p>Use the resulting JAR only in a disposable test instance. Press F8 on the title screen. Gameplay is off by default. See preview/README.md before enabling a graph.</p></article></section>`
 const [input,generated]=root.querySelectorAll('button')
 try{
  const result=generate(p)
  root.querySelector('output').textContent=result.count+' screens · event '+result.event+' · '+result.files.length+' generated files. '+result.warnings.join(' ')
  root.querySelector('pre').textContent=result.source
  generated.onclick=()=>download('preview-generated.zip',zip(result.files))
  input.onclick=()=>{
   const used=new Set(p.menuStudio.pages.flatMap(q=>q.items.filter(i=>i.type==='image'&&!i.hidden).map(i=>i.asset)))
   const data={version:p.version,gameGraph:p.gameGraph,menuStudio:p.menuStudio,assets:p.assets.filter(a=>used.has(a.id)).map(({id,type,data})=>({id,type,data}))}
   download('preview.lakeglass',JSON.stringify({format:'lakeglass-preview',schema:1,project:data}))
  }
 }catch(e){input.disabled=generated.disabled=true;root.querySelector('output').textContent=e.message}
}
