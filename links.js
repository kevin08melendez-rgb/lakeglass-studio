// Explicit reference paths only. Never rewrite arbitrary notes, keys, or code.
export function references(p){
 const links=[]
 function add(holder,key,label,byName=false){
  if(typeof holder?.[key]!=='string'||!holder[key])return
  links.push({holder,key,label,byName,value:holder[key]})
 }
 add(p.rig,'skin','Rig • skin')
 add(p.rig,'item','Rig • held item')
 add(p.materialDesign,'asset','Material source')
 for(const [i,q] of (p.builder?.parts??[]).entries()){
  add(q,'texture','Model • cuboid '+(i+1))
  for(const [name,f] of Object.entries(q.faces??{}))add(f,'texture','Cuboid '+(i+1)+' • '+name)
 }
 for(const [i,f] of (p.flipbook?.frames??[]).entries())add(f,'asset','Timeline • frame '+(i+1))
 for(const f of p.cameraTrack?.keys??[])add(f,'asset','Camera • frame '+f.frame)
 for(const page of p.menuStudio?.pages??[])for(const [i,t] of page.items.entries())add(t,'asset',page.name+' • layer '+(i+1))
 for(const r of p.contentCatalog?.entries??[])add(r,'texture',r.identifier+' • filename',true)
 const textures=p.assets.filter(a=>a.type==='texture')
 const index=new Map(),names=new Map()
 for(const t of textures){
  if(index.has(t.id))throw Error('Duplicate texture ID in project.')
  index.set(t.id,t)
  names.set(t.name,names.has(t.name)?null:t)
 }
 for(const link of links){
  const target=(link.byName?names:index).get(link.value)
  link.id=target?.id
  link.state=target?'linked':target===null?'ambiguous':'missing'
 }
 return {textures,links}
}
export function relink(p,link,id){
 const {textures,links}=references(p)
 const t=textures.find(t=>t.id===id)
 if(!t||!links.some(v=>v.holder===link.holder&&v.key===link.key&&v.value===link.value))throw Error('Stale reference. Reopen the tool.')
 if(link.byName&&textures.filter(a=>a.name===t.name).length!==1)throw Error('Choose a unique texture filename')
 if(link.holder===p.materialDesign&&t.width!==t.height)throw Error('Choose a square material source')
 if(p.flipbook?.frames?.includes(link.holder)){
  if(t.width!==t.height)throw Error('Animation frames must be square')
  const other=p.flipbook.frames.find(f=>f!==link.holder&&textures.some(t=>t.id===f.asset))
  if(other&&textures.find(t=>t.id===other.asset).width!==t.width)throw Error('Frame size must match the animation')
 }
 const next=link.byName?t.name:t.id
 link.holder[link.key]=next
 return ()=>{if(link.holder[link.key]!==next)throw Error('Link changed');link.holder[link.key]=link.value}
}
export function mount({root,project:p,esc,save,toast,download}){
 root.innerHTML=`<section class="glass bench"><h2>Texture references</h2><p>Check saved menus, animation frames, camera keys, model faces, rig, material and content entries. Names in external files and source code are outside this scan.</p>
 <div class="row"><input type="search" placeholder="Search textures or tags" id="refSearch"><select id="refFilter"><option>All</option><option>Favorites</option><option>Unused here</option><option>Duplicates</option></select><button id="refUndo">Undo relink</button><button id="refReport">Download audit</button></div>
 <output id="refStatus"></output><div class="refPanels"><article id="refGrid"></article><article id="refDetails"></article></div></section>`
 const $=s=>root.querySelector(s)
 const grid=$('#refGrid'),details=$('#refDetails')
 let selected,history=[],page=0,report
 function show(){
  const {textures,links}=references(p),missing=links.filter(l=>!l.id)
  const counts=new Map(),uses=new Map()
  for(const l of links)uses.set(l.id,(uses.get(l.id)??0)+1)
  for(const t of textures)counts.set(t.data,(counts.get(t.data)??0)+1)
  report={textures:textures.map(t=>({name:t.name,id:t.id,references:uses.get(t.id)??0,identicalCopies:counts.get(t.data)-1})),links:links.map(({label,value,state})=>({label,value,state}))}
  $('#refStatus').textContent=textures.length+' textures · '+links.length+' references · '+missing.length+' unresolved'
  $('#refUndo').disabled=!history.length
  const search=$('#refSearch').value.trim().toLowerCase(),mode=$('#refFilter').selectedIndex
  const hits=textures.filter(t=>(t.name+' '+(t.tags??'')).toLowerCase().includes(search)&&[true,t.favorite,!uses.has(t.id),counts.get(t.data)>1][mode])
  page=Math.min(page,Math.max(0,Math.ceil(hits.length/30)-1))
  const subset=hits.slice(page*30,page*30+30)
  if(!hits.some(t=>t.id===selected))selected=hits[0]?.id
  const current=textures.find(t=>t.id===selected)
  grid.innerHTML='<div class="row"><button id="refBack">←</button><strong>'+hits.length+' matches · Page '+(page+1)+'</strong><button id="refNext">→</button></div><div class="refTiles">'+subset.map((t,i)=>'<button data-ref="'+i+'" aria-pressed="'+(t===current)+'"><img alt="" loading="lazy"><span>'+(t.favorite?'★ ':'')+esc(t.name)+'</span><small>'+t.width+' × '+t.height+' · '+(uses.get(t.id)??0)+' links</small></button>').join('')+'</div>'
  grid.querySelectorAll('img').forEach((img,i)=>{if(/^data:image\/png;base64,/.test(subset[i].data))img.src=subset[i].data})
  $('#refNext').disabled=(page+1)*30>=hits.length;$('#refBack').disabled=!page
  grid.onclick=e=>{
   const b=e.target.closest('button');if(!b)return
   if(b.dataset.ref!==undefined)selected=subset[+b.dataset.ref].id
   else{page+=b.id==='refNext'?1:-1;selected=undefined}
   show()
  }
  const relevant=missing.concat(current?links.filter(l=>l.id===current.id):[])
  details.innerHTML=(current?'<div class="row"><strong>'+esc(current.name)+'</strong><button id="refFav">'+(current.favorite?'★ Favorite':'☆ Favorite')+'</button><button id="refDetach">Open preview</button></div><label>Tags<input maxlength="180" id="refTags" value="'+esc(current.tags??'')+'"></label>':'')+
    '<h3>Unresolved and selected links</h3><p>Choose one link and a replacement. Relinking keeps both files.</p><select id="refLink" size="7" aria-label="Reference">'+relevant.map((l,i)=>'<option value="'+i+'">'+esc(l.state+' · '+l.label+' · '+l.value)+'</option>').join('')+'</select><label>Replacement<select id="refChoice">'+textures.map((t,i)=>'<option value="'+i+'">'+esc(t.name)+'</option>').join('')+'</select></label><button class="primary" id="refApply">Relink selected</button>'
  $('#refLink').selectedIndex=relevant.length?0:-1
  $('#refApply').disabled=!relevant.length||!textures.length
  $('#refApply').onclick=()=>{
   const l=relevant[$('#refLink').selectedIndex],t=textures[$('#refChoice').selectedIndex]
   if(!l||!t||!confirm('Replace '+l.label+' with '+t.name+'?'))return
   try{history.push(relink(p,l,t.id));if(history.length>50)history.shift();selected=t.id;save();show()}catch(e){toast(e.message)}
  }
  if(!current)return
  $('#refFav').onclick=()=>{current.favorite=!current.favorite;save();show()}
  $('#refTags').onchange=e=>{current.tags=e.target.value.trim();save()}
  $('#refDetach').onclick=()=>{
   if(!/^data:image\/png;base64,/.test(current.data))return
   const popup=window.open('','_blank','width=560,height=560')
   if(!popup)return toast('Allow popups for this site to open the preview.')
   popup.opener=null
   const d=popup.document;d.title=current.name
   d.body.style.cssText='margin:0;background:#122837;height:100vh;display:grid;place-items:center'
   const image=d.createElement('img');image.alt=current.name;image.style.cssText='width:90vw;height:90vh;object-fit:contain;image-rendering:pixelated';image.src=current.data;d.body.append(image)
  }
 }
 $('#refReport').onclick=()=>download('texture-audit.json',JSON.stringify(report,null,2))
 $('#refUndo').onclick=()=>{if(history.length){history.pop()();save();show()}}
 $('#refSearch').oninput=$('#refFilter').onchange=()=>{page=0;show()}
 show()
}
