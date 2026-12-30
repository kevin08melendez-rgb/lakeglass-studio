import {touch} from './tablet.js'
import {attachAsk} from './ask.js'
import {preferences} from './preferences.js'
const modules={
 viewport:'Model workshop',flipbook:'Texture timeline',logic:'Gameplay graphs',targets:'Project inspector',menus:'Menu studio',combat:'Combat lab',story:'Dialogue & quests',sound:'Audio bench',garden:'Garden lab',cinema:'Cutscene editor',particles:'Particle lab',content:'Item & block studio',world:'Terrain lab',pack:'Resource pack',source:'Source desk',metrics:'Performance bench',recipes:'Recipe studio',"skeleton":"Skeleton studio","atlas":"Atlas & UV","entities":"Entity studio","structures":"Structure workshop","economy":"Economy & loot","skills":"Progression studio","codebase":"Source explorer","fabric":"Fabric preview","links":"Texture references","materials":"Material studio","sounds":"Sound events","templates":"Template library","modkit":"Fabric content builder",datapack:"Data pack studio",questpack:"Quest data pack",npcpack:"NPC route pack",cinepack:"Cutscene pack",runtime:"Runtime bundle",live:"Live NPC",trades:"Merchant studio",board:"Project board",pixelops:"Pixel operations",scope:"Studio progress & help",logview:"Log inspector"
}
let dispose,epoch=0
export function leave(){
 epoch++
 if(typeof dispose==='function')dispose()
 dispose=null
}
export function openTool(view,api){
 if(!Object.hasOwn(modules,view))return false
 const ticket=epoch, root=document.createElement('div')
 root.className='module-host'
 api.root.replaceChildren(root)
 root.textContent='Opening '+modules[view]+'…'
  const styled=['viewport','menus','combat','flipbook','logic','garden','cinema','particles','world','content','story',"skeleton","atlas","entities","structures","economy","skills","codebase","links","materials","sounds","templates"]
 const css=styled.includes(view)?loadStyle(view):Promise.resolve()
 Promise.all([import('./'+view+'.js'),css]).then(([m])=>{
  if(ticket!==epoch)return
  root.replaceChildren()
  dispose=m.mount({...api,root})
 }).catch(e=>{
  if(ticket===epoch)root.textContent='Could not open '+modules[view]+'. '+e.message
  console.error(e)
 })
 return true
}
export function setup({navigate,esc,project,getState,switchProject}){
 const el=s=>document.querySelector(s)
 const top=el('.top-actions')
 top.insertAdjacentHTML('afterbegin','<button id="focusMode" title="Toggle sidebar (Alt+B)">☰</button><button id="commands" title="Search tools and projects">⌕ Tools · Ctrl K</button>')
 el('#nav').insertAdjacentHTML('beforebegin','<div class="nav-label engine-label">ENGINE</div><nav id="engine">'+Object.entries(modules).map(([k,n],i)=>'<button data-view="'+k+'"><span>'+['◈','▥','⌘','◎','▤','◷','⑂','♫','✿','▷','✦','▣','▧','⇩','≡','◴','⊞','⌬','▦','♙','⬡','◉','⑂','⌕','⬢','↔','◐','♬','▤','⚒','⬡','☷','♟','▷','▣','♙','¤','☑','▦','?','≣'][i]+'</span>'+n+'</button>').join('')+'</nav><div class="nav-label">STUDIO</div>')
 el('.nav-label').remove()
 const prefs=preferences()
 const engine=el('#engine')
 const sections=[
  ['Art & motion','viewport pixelops atlas materials flipbook skeleton cinema particles sound sounds links'],
  ['Gameplay','logic menus combat entities story skills garden economy content recipes datapack'],
  ['World','world structures'],
  ['Minecraft runtime','questpack npcpack live trades cinepack runtime'],
  ['Development','board scope templates fabric modkit targets pack codebase source logview metrics']
 ]
 const filter=document.createElement('input')
 filter.id='toolFilter';filter.type='search';filter.placeholder='Filter tools…';filter.setAttribute('aria-label','Filter tools')
 el('.project-card').after(filter)
 for(const [name,keys] of sections){
  const group=document.createElement('b');group.className='nav-label lgCategory';group.textContent=name
  engine.append(group)
  for(const key of keys.split(' ')){
   const b=engine.querySelector('[data-view="'+key+'"]')
   if(b){b.title=name+' / '+modules[key];engine.append(b)}
  }
 }
 el('.engine-label').remove()
 const notifications=[]
 let activeTool='Workspace'
 const ask=attachAsk({project,notifications,view:()=>activeTool})
 const feed=document.createElement('dialog')
 feed.id='lgFeed'
 document.body.append(feed)
 const bell=document.createElement('button');bell.id='lgHistory';bell.textContent='Activity';bell.className='quiet'
 el('#commands').after(bell)
 document.addEventListener('lg-status',e=>{
  notifications.unshift([new Date().toLocaleTimeString(),e.detail.slice(0,360)])
  if(notifications.length>40)notifications.pop()
  bell.textContent='Activity · '+notifications.length
 })
 bell.onclick=()=>{
  feed.innerHTML='<form method="dialog"><button>Close</button></form><h2>Session activity</h2>'+(notifications.length?notifications.map(([time,msg])=>'<p><small>'+esc(time)+'</small> '+esc(msg)+'</p>').join(''):'<p>No notifications yet.</p>')
  feed.showModal()
 }
 const dialog=document.createElement('dialog')
 dialog.id='palette'
 document.body.append(dialog)
 const focus=()=>document.body.classList.toggle('studioFocus')
 el('#focusMode').onclick=focus
 const buttons=[...document.querySelectorAll('.sidebar button[data-view]')]
 filter.oninput=()=>{
  const q=filter.value.trim().toLowerCase()
  for(const b of buttons)b.hidden=!b.textContent.toLowerCase().includes(q)
  for(const nav of document.querySelectorAll('.sidebar nav'))nav.hidden=!nav.querySelector('button:not([hidden])')
  for(const heading of document.querySelectorAll('.sidebar .nav-label'))heading.hidden=!!q
 }
 filter.onkeydown=e=>{
  if(e.key==='Escape'){filter.value='';filter.oninput()}
  if(e.key==='Enter'){const b=buttons.find(b=>!b.hidden);if(b){filter.value='';filter.oninput();b.click()}}
 }
 let fav=[]
 try{const stored=JSON.parse(localStorage.lgTools);if(Array.isArray(stored))fav=stored}catch{}
 function palette(){
  dialog.innerHTML='<button type="button" autofocus>Close</button><input aria-label="Find a command" placeholder="Search tools, projects and settings…"><section></section>'
  dialog.firstChild.onclick=()=>dialog.close()
  const input=dialog.querySelector('input'), list=dialog.querySelector('section')
  const rows=buttons.map(b=>[b.innerText.trim()||b.textContent.trim(),()=>navigate(b.dataset.view),b.dataset.view])
  rows.sort((a,b)=>Number(fav.includes(b[2]))-Number(fav.includes(a[2])))
  rows.push(['Ask Codex',ask],['Toggle sidebar',focus],['Workspace settings',prefs.open],['Toggle reduced motion',prefs.motion],['Toggle dark mode',()=>el('#themeToggle').click()],['Toggle fullscreen',()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.()])
  for(const p of getState().projects)rows.push(['Project / '+p.name,()=>switchProject(p.id)])
  function show(){
   list.replaceChildren()
   for(const [name,run,key] of rows){
    if(!name.toLowerCase().includes(input.value.toLowerCase()))continue
    const div=document.createElement('div')
    div.innerHTML='<button>'+esc(name)+'</button>'+(key?'<button title="Favorite">'+(fav.includes(key)?'★':'☆')+'</button>':'')
    if(run===ask)div.firstChild.dataset.askCommand='1'
    div.firstChild.onclick=()=>{dialog.close();run()}
    if(key)div.lastChild.onclick=()=>{fav=fav.includes(key)?fav.filter(x=>x!==key):[key,...fav];show();localStorage.lgTools=JSON.stringify(fav)}
    list.append(div)
   }
  }
  input.oninput=show
  input.onkeydown=e=>{if(e.key==='Enter')list.querySelector('button')?.click()}
  show();dialog.showModal();if(!touch)input.focus()
 }
 el('#commands').onclick=palette
 document.addEventListener('keydown',e=>{
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()===prefs.key()){e.preventDefault();if(!document.querySelector('dialog[open]'))palette()}
  if(e.altKey&&e.key.toLowerCase()==='b'){e.preventDefault();focus()}
 })
 const tabs=document.createElement('div')
 tabs.id='lgTabs'
 el('main').before(tabs)
 const group=document.createElement('div')
 tabs.before(group);group.className='lgGroup';group.append(tabs,el('main'))
 const projects=document.createElement('div');projects.id='lgProjects'
 tabs.before(projects)
 let last=[]
 try{last=JSON.parse(localStorage.lgRecent);if(!Array.isArray(last))last=[]}catch{}
 const recent=[]
 return view=>{
  activeTool=modules[view]||buttons.find(x=>x.dataset.view===view)?.textContent.trim()||view
  const all=getState().projects,active=project()
  last=[...new Set([active.id,...last,...all.map(p=>p.id)])].filter(id=>all.some(p=>p.id===id)).slice(0,6)
  try{localStorage.lgRecent=JSON.stringify(last)}catch{}
  projects.replaceChildren()
  if(all.length>1)for(const key of last){
   const p=all.find(p=>p.id===key),b=document.createElement('button')
   b.textContent=p.name;b.title=p.namespace+' / '+p.version;b.disabled=p===active
   b.onclick=()=>switchProject(key)
   projects.append(b)
  }
  if(recent.includes(view))recent.splice(recent.indexOf(view),1)
  recent.push(view)
  if(recent.length>6)recent.shift()
  tabs.replaceChildren()
  for(const key of recent){
   const b=document.createElement('button')
   b.textContent=modules[key]||buttons.find(x=>x.dataset.view===key)?.textContent.trim()||key
   b.className=view===key?'active':''
   b.onclick=()=>navigate(key)
   tabs.append(b)
  }
 }
}



const styles=new Map()
function loadStyle(view){
 if(!styles.has(view))styles.set(view,new Promise((resolve,reject)=>{
  const link=document.createElement('link')
  link.rel='stylesheet';link.href='./'+view+'.css'
  link.onload=resolve
  link.onerror=()=>{styles.delete(view);link.remove();reject(Error('Stylesheet unavailable'))}
  document.head.append(link)
 }))
 return styles.get(view)
}

