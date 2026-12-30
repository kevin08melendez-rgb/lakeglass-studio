const types = ['button','text','panel','image','slider','checkbox','input','progress','slot']
const anchors = ['fluid','top left','top center','top right','center left','center center','center right','bottom left','bottom center','bottom right']
const effects = ['none','fade','rise','spring']
const clamp = (v,lo,hi) => Math.min(hi,Math.max(lo,v))
const num = (v,lo,hi,fallback) => Number.isFinite(+v) ? clamp(+v,lo,hi) : fallback
const str = s => typeof s==='string' ? s.slice(0,160) : ''
const hex = (s,d) => /^#[a-f0-9]{6}$/i.test(str(s)) ? s : d

// Store percentages relative to 960 × 540. Fixed anchors preserve distances in GUI units.
export function normalize(t) {
  if (!t || !types.includes(t.type)) throw Error('Unrecognized component')
  const w=num(t.w,2,100,28), h=num(t.h,2,100,10)
  return {
    type:t.type, text:str(t.text), w,h, x:num(t.x,0,100-w,(100-w)/2), y:num(t.y,0,100-h,(100-h)/2),
    color:hex(t.color,'#127494'), ink:hex(t.ink,t.type==='text'?hex(t.color,'#ffffff'):'#ffffff'),
    opacity:num(t.opacity,0,100,100),radius:num(t.radius,0,100,12), font:num(t.font,6,120,20),
    value:num(t.value,0,100,70), anchor:anchors.includes(t.anchor)?t.anchor:'fluid',
    asset:str(t.asset), hint:str(t.hint), hidden:t.hidden===true,locked:t.locked===true,
    motion:effects.includes(t.motion)?t.motion:'none', duration:num(t.duration,50,8000,450),
    delay:num(t.delay,0,8000,0),target:str(t.target)
  }
}

export function layout(t,width,height,scale) {
  const factor=scale*2
  if(t.anchor==='fluid') return [t.x,t.y,t.w,t.h]
  const [v,h]=t.anchor.split(' ')
  const left={left:0,center:50,right:100}[h], top={top:0,center:50,bottom:100}[v]
  const sx=960*factor/width,sy=540*factor/height
  return [left+(t.x-left)*sx,top+(t.y-top)*sy,t.w*sx,t.h*sy]
}

export function validate(data) {
  if(data?.schema!=='lg.menu.1'||!Array.isArray(data.pages)||!data.pages.length||data.pages.length>32)
    throw Error('Expected a Lakeglass menu with 1–32 screens')
  const names=new Set()
  const pages=data.pages.map(p=>{
    const name=str(p?.name).trim()
    if(!name || names.has(name)||!Array.isArray(p.items)||p.items.length>128) throw Error('Invalid screen name or layer count')
    names.add(name)
    return {name,items:p.items.map(normalize)}
  })
  return {schema:'lg.menu.1',pages}
}

export function mount({root,project,save,toast,esc,download}) {
  const host=document.createElement('div')
  host.className='lgmenus'
  root.replaceChildren(host)
  let doc
  try {
    doc=validate(project.menuStudio??{schema:'lg.menu.1',pages:[{name:'Home',items:project.ui.map(normalize)}]})
  } catch(error) {
    host.textContent='Unable to open layout. '+error.message+'. Restore a project backup.'
    return
  }
  const undo=[],redo=[], $=s=>host.querySelector(s)
  let page=0,selected=0,playing=false,original=0,res='1920×1080',scale=1,snap=1
  const screen=()=>doc.pages[page]
  const items=()=>screen().items
  const layers=()=>items()[selected]
  const textures=project.assets.filter(a=>a.type==='texture'&&/^data:image\/(png|webp|jpeg);base64,/i.test(a.data))
  const option=(v,text,val)=>'<option value="'+esc(v)+'" '+(v===val?'selected':'')+'>'+esc(text)+'</option>'
  const choices=(list,v)=>list.map(x=>option(x,x,v)).join('')
  const button=(key,label,disabled=false,cls='')=>'<button class="'+cls+'" data-lgcmd="'+key+'" '+(disabled?'disabled':'')+'>'+label+'</button>'
  const snapshot=()=>structuredClone({doc,page,selected})
  function persist(){
    project.menuStudio=structuredClone(doc)
    save()
    draw()
  }
  function change(fn,before=snapshot()){
    undo.push(before)
    if(undo.length>50) undo.shift()
    redo.length=0
    fn()
    persist()
  }
  function restore(from,to){
    if(!from.length)return
    to.push(snapshot())
    ;({doc,page,selected}=from.pop())
    persist()
  }
  function add(type,x=50,y=50){
    if(items().length>=128)return toast('128 layers per screen')
    const t=normalize({type,text:['image','panel','slot'].includes(type)?'':type,
      asset:type==='image'?textures[0]?.id:'',w:type==='slot'?9:28,h:type==='slot'?16:10})
    change(()=>{
      items().push(normalize({...t,x:x-t.w/2,y:y-t.h/2}))
      selected=items().length-1
    })
  }
  function inspect(t){
    if(!t)return 'Add a component to begin.'
    const field=(k,name,kind='number')=>'<label>'+name+'<input data-field="'+k+'" type="'+kind+'" '+(kind==='checkbox'?(t[k]?'checked':''):'value="'+esc(t[k])+'"')+'></label>'
    const select=(k,name,html)=>'<label>'+name+'<select data-field="'+k+'">'+html+'</select></label>'
    return '<div class="lgform">'+field('text','Label','text')+field('hint','Tooltip','text')+
      field('x','X %')+field('y','Y %')+field('w','Width %')+field('h','Height %')+
      field('ink','Type color','color')+(t.type==='text'?'':field('color','Tint','color'))+
      field('font','Type size')+field('radius','Radius')+field('opacity','Opacity %')+
      select('anchor','Anchor',choices(anchors,t.anchor))+
      (['progress','slider'].includes(t.type)?field('value','Value %'):'')+
      (['image','slot'].includes(t.type)?select('asset','Texture',option('','None',t.asset)+textures.map(a=>option(a.id,a.name,t.asset)).join('')):'')+
      (t.type==='button'?select('target','Open screen',option('','No link',t.target)+choices(doc.pages.map(p=>p.name),t.target)):'')+
      select('motion','Entry',choices(effects,t.motion))+field('duration','Length (ms)')+field('delay','Delay (ms)')+
      field('hidden','Hide','checkbox')+field('locked','Lock drag','checkbox')+'</div>'+
      button('copy','Duplicate',items().length>=128)+button('delete','Delete',false,'danger')+
      button('up','Raise',selected===items().length-1)+button('down','Lower',selected===0)
  }
  function draw(){
    const [W,H]=res.split('×').map(Number)
    const editing=!playing
    host.innerHTML=`
      <div class="lgbar"><h2>Menu studio</h2>
      <select aria-label="Screen" id="lgpage">${doc.pages.map((p,i)=>option(i,p.name,page)).join('')}</select>
      ${editing?button('new','+ Screen',doc.pages.length>=32)+button('remove','Remove screen',doc.pages.length===1)+
        button('undo','Undo',!undo.length)+button('redo','Redo',!redo.length)+button('load','Import')+button('export','Export JSON'):''}
      ${button('play',playing?'Exit preview':'▶ Preview',false,'primary')}</div>
      <div class="lggrid ${playing?'lgplay':''}">
      ${editing?'<section class="panel glass"><h2>Components</h2><div class="lgtools">'+types.map(t=>'<button draggable="true" data-add="'+t+'">'+t+'</button>').join('')+
      '</div><h2>Layers</h2>'+items().map((t,i)=>button('layer'+i,(t.hidden?'◌ ':'')+esc(t.text||t.type),false,i===selected?'active':'')).reverse().join('')+'</section>':''}
      <section class="glass panel"><div class="lgbar">
      ${playing?'<select aria-label="Resolution" id="lgres">'+choices(['1920×1080','1280×720','1024×768','2560×1080','1080×1920'],res)+'</select> GUI scale <select id="lgscale">'+choices([0.5,1,1.5,2],scale)+'</select>':
      '1920 × 1080 · Snap % <select id="lgsnap">'+choices([0.1,1,2,5,10],snap)+'</select>'}</div>
      <div class="lgstage" style="aspect-ratio:${W}/${H};max-width:${68*W/H}vh"></div>
      <p class="muted" role="status"></p></section>
      ${editing?'<section class="glass panel"><h2>Inspector</h2>'+inspect(layers())+'</section>':''}</div>`
    const stage=$('.lgstage'), status=$('[role=status]')
    status.textContent=playing?'Browser simulation · Tab to navigate. Values reset on screen changes.':'Drag to move · Pull corner to resize · Preview to test screen links.'
    const warnings=[]
    items().forEach((t,i)=>{
      const image=textures.find(a=>a.id===t.asset)
      if((t.asset||t.type==='image')&&!image)warnings.push('Missing texture on layer '+(i+1))
      if(t.hidden)return
      const [x,y,w,h]=layout(t,W,H,scale)
      if(x<0||y<0||x+w>100.001||y+h>100.001)warnings.push('Clipped layer '+(i+1))
      const node=document.createElement(playing&&t.type==='button'?'button':'div')
      node.className='lgnode '+(editing&&i===selected?'lgsel':'')
      node.dataset.idx=i
      node.title=t.hint
      node.setAttribute('aria-label',t.text||t.type)
      const unit=scale*200/W
      Object.assign(node.style,{left:x+'%',top:y+'%',width:w+'%',height:h+'%',fontSize:t.font*unit+'cqw',
        borderRadius:t.radius*unit+'cqw',color:t.ink,opacity:t.opacity/100,
        background:['text','image'].includes(t.type)?'transparent':t.color+'dd'})
      if(['image','slot'].includes(t.type)&&image){
        const img=document.createElement('img')
        img.src=image.data;img.alt=t.text;node.append(img)
      }else if(['input','checkbox','progress','slider'].includes(t.type)){
        const el=document.createElement(t.type==='progress'?'progress':'input')
        if(t.type!=='progress')el.type=({input:'text',checkbox:'checkbox',slider:'range'})[t.type]
        el.placeholder=t.text;el.max=100
        if(['progress','slider'].includes(t.type))el.value=t.value
        el.setAttribute('aria-label',t.text||t.type)
        if(editing)el.inert=true
        node.append(el)
        if(t.type==='checkbox')node.append(t.text)
      }else node.textContent=t.text
      stage.append(node)
      if(editing&&i===selected&&!t.locked)node.append(document.createElement('b'))
      if(playing&&t.type==='button')node.onclick=()=>{
        const next=doc.pages.findIndex(p=>p.name===t.target)
        if(next<0)status.textContent=t.text+' · No screen assigned'
        else {page=next;draw()}
      }
      if(playing&&t.motion!=='none'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
        node.animate({opacity:[0,t.opacity/100],transform:t.motion==='spring'?['scale(.7)','scale(1.05)','scale(1)']:t.motion==='rise'?['translateY(50%)','none']:['none','none']},
          {duration:t.duration,delay:t.delay,fill:'backwards',easing:'ease-out'})
    })
    if(warnings.length)status.textContent=warnings.join(' · ')
    if(editing)bindCanvas(stage)
  }
  function bindCanvas(stage){
    host.querySelectorAll('[data-add]').forEach(b=>b.ondragstart=e=>e.dataTransfer.setData('text/plain',b.dataset.add))
    stage.ondragover=e=>e.preventDefault()
    stage.ondrop=e=>{
      e.preventDefault()
      const r=stage.getBoundingClientRect(),type=e.dataTransfer.getData('text/plain')
      if(types.includes(type))add(type,100*(e.clientX-r.left)/r.width,100*(e.clientY-r.top)/r.height)
    }
    stage.onpointerdown=e=>{
      const node=e.target.closest('.lgnode')
      if(!node||!e.isPrimary||e.button!==0)return
      selected=+node.dataset.idx
      const t=layers(),r=stage.getBoundingClientRect(),resize=e.target.tagName==='B'
      if(t.locked){draw();return}
      const round=v=>Math.round(Math.round(v/snap)*snap*10)/10
      let next=t
      node.setPointerCapture(e.pointerId)
      node.onpointermove=m=>{
          if(m.pointerId!==e.pointerId)return
        const dx=100*(m.clientX-e.clientX)/r.width,dy=100*(m.clientY-e.clientY)/r.height
        next=normalize(resize?{...t,w:Math.min(100-t.x,round(t.w+dx)),h:Math.min(100-t.y,round(t.h+dy))}:
          {...t,x:round(t.x+dx),y:round(t.y+dy)})
        Object.assign(node.style,{left:next.x+'%',top:next.y+'%',width:next.w+'%',height:next.h+'%'})
      }
      node.onpointercancel=m=>{if(m.pointerId===e.pointerId)draw()}
      node.onpointerup=m=>m.pointerId!==e.pointerId?undefined:next===t?draw():change(()=>items()[selected]=next)
    }
  }
  host.onchange=e=>{
    const {id,value,dataset,type,checked}=e.target
    if(id==='lgpage'){page=+value;if(!playing)selected=0}
    if(id==='lgres')res=value
    if(id==='lgscale')scale=+value
    if(id==='lgsnap')snap=+value
    if(dataset.field)return change(()=>items()[selected]=normalize({...layers(),[dataset.field]:type==='checkbox'?checked:value}))
    draw()
  }
  host.onclick=e=>{
    const {lgcmd:c,add:type}=e.target.dataset
    if(type)return add(type)
    if(!c)return
    if(c.startsWith('layer')){selected=+c.slice(5);draw();return}
    if(c==='play'){
      playing=!playing
      if(playing)original=page
      else {page=original;scale=1;res='1920×1080'}
      draw()
    }
    if(c==='undo')restore(undo,redo)
    if(c==='redo')restore(redo,undo)
    if(c==='new'){
      const name=str(prompt('New screen name')).trim()
      if(!name||doc.pages.some(p=>p.name===name))return toast('Use a unique screen name')
      change(()=>{page=doc.pages.push({name,items:[]})-1;selected=0})
    }
    if(c==='remove'&&confirm('Remove screen and clear links to it?'))change(()=>{
      const name=screen().name
      doc.pages.splice(page,1)
      for(const p of doc.pages)for(const t of p.items)if(t.target===name)t.target=''
      page=selected=0
    })
    if(c==='copy')change(()=>{selected=items().push(normalize({...layers(),x:layers().x+2,y:layers().y+2}))-1})
    if(c==='delete'&&confirm('Delete selected layer?'))change(()=>{items().splice(selected,1);selected=Math.max(0,selected-1)})
    if(c==='up'||c==='down')change(()=>{
      const t=items().splice(selected,1)[0]
      selected+=c==='up'?1:-1
      items().splice(selected,0,t)
    })
    if(c==='export'){
      for(const p of doc.pages)for(const t of p.items){
        if(t.target&&!doc.pages.some(q=>q.name===t.target))return toast('Fix screen link in '+p.name)
        if((t.type==='image'||t.asset)&&!textures.some(a=>a.id===t.asset))return toast('Assign missing texture in '+p.name)
      }
      download('screens.lgmenu.json',JSON.stringify(validate(doc),null,2))
    }
    if(c==='load'){
      const input=document.createElement('input')
      input.type='file';input.accept='.json'
      input.onchange=async()=>{
        try{
          const f=input.files[0]
          if(f.size>8*1024*1024)throw Error('Maximum 8 MB')
          const next=validate(JSON.parse(await f.text()))
          if(host.isConnected&&confirm('Replace current screens? Undo is available.'))change(()=>{doc=next;page=selected=0})
        }catch(error){toast(error.message)}
      }
      input.click()
    }
  }
  draw()
}
