// Design-time grid is isolated from game worlds. All coordinates are row-major tile indices.
const W=13,H=9,N=W*H,limit=672
const point=p=>[p%W,Math.floor(p/W)]
const distance=(a,b)=>Math.abs(a%W-b%W)+Math.abs(Math.floor(a/W)-Math.floor(b/W))
const bounded=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max
const tile=p=>integer(p,0,N-1)
const distinct=a=>new Set(a).size===a.length
const clone=v=>structuredClone(v)
const labels={
  low:'Health ≤ 30%', threat:'Threat in range', nearby:'Player in range',
  trusted:'Friend in range', tired:'Energy ≤ 20', night:'Sleep hours', shift:'Work hours',always:'Otherwise'
}
const actions={
  flee:'Flee player',attack:'Pursue & strike',rest:'Rest at home',work:'Visit workplace',
  follow:'Follow player',greet:'Approach & greet',patrol:'Patrol route',wait:'Wait'
}
const attributes={
  name:['Name',40],id:['Registry ID',80],faction:['Faction',40],greeting:['Greeting',120],
  health:['Max health',1,500],speed:['Tiles / step',1,4],range:['Sensing radius',1,20],
  damage:['Strike damage',0,50],trust:['Initial trust',-100,100],friend:['Friend at',-99,100],
  aggression:['Hostile at',-100,99],bed:['Sleep at',0,23],wake:['Wake at',0,23],
  start:['Shift begins',0,23],end:['Shift ends',0,23]
}
const roles={
  keeper:{name:'Harbor keeper',faction:'Dockworkers',greeting:'The lamps are lit. Safe passage!',priority:[
    ['low','flee'],['threat','flee'],['tired','rest'],['night','rest'],['trusted','greet'],['shift','work'],['always','patrol']
  ]},
  sentinel:{name:'Ridge sentinel',faction:'Wardens',greeting:'Stand clear of the ridge.',health:36,damage:4,trust:-55,range:7,priority:[
    ['low','flee'],['threat','attack'],['night','patrol'],['shift','work'],['always','rest']
  ]},
  glider:{name:'Meadow glider',faction:'Wildlife',greeting:'A gentle trill.',speed:2,health:12,damage:0,trust:65,priority:[
    ['threat','flee'],['night','rest'],['trusted','follow'],['nearby','flee'],['always','patrol']
  ]}
}
export function createActor(key='keeper',index=1){
  if(!Object.hasOwn(roles,key))throw Error('Unknown template')
  const {priority,...extra}=roles[key]
  return {id:'harbor:'+key+'_'+index,health:20,speed:1,range:5,damage:2,trust:10,friend:40,aggression:-20,
    bed:21,wake:6,start:8,end:17,home:14,office:102,route:[16,94,100,22],
    ...extra,rules:priority.map(([when,doIt])=>({when,doIt}))}
}
export function village(){
  return {schema:'lg.npc.1',walls:[5,18,31,44,70,83,96,109,36,37,38,74,75],
    player:9,agents:[createActor('keeper'),createActor('sentinel'),createActor('glider')]}
}
function shape(obj,keys){
  return obj&&typeof obj==='object'&&!Array.isArray(obj)&&
    Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
}
export function validateVillage(d){
  if(!shape(d,['schema','walls','player','agents'])||d.schema!=='lg.npc.1'||!tile(d.player)||
    !Array.isArray(d.walls)||d.walls.length>=N||!d.walls.every(tile)||!distinct(d.walls)||
    !Array.isArray(d.agents)||!integer(d.agents.length,1,16))throw Error('Expected a 13 × 9 board and 1–16 actor designs.')
  const open=p=>tile(p)&&!d.walls.includes(p)
  if(!open(d.player))throw Error('Player cannot spawn inside a wall.')
  for(const a of d.agents){
    if(!shape(a,[...Object.keys(attributes),'home','office','route','rules']))throw Error('Invalid actor shape.')
    for(const [k,[label,min,max]] of Object.entries(attributes)){
      if(max===undefined?typeof a[k]!=='string'||!a[k].trim()||a[k].length>min:!integer(a[k],min,max))
        throw Error(label+' must be '+(max===undefined?'1–'+min+' characters':'an integer from '+min+' to '+max)+'.')
    }
    if(!/^[a-z][a-z0-9_.-]*:[a-z0-9_-][a-z0-9_.-]*$/.test(a.id))throw Error('Use a lowercase namespace:id.')
    if(a.aggression>=a.friend)throw Error('Hostility threshold must be lower than friendship.')
    if(a.bed===a.wake||a.start===a.end)throw Error('Choose different start and end hours.')
    if(!open(a.home)||!open(a.office)||!Array.isArray(a.route)||!integer(a.route.length,1,12)||
      !a.route.every(open)||!distinct(a.route)||a.home===d.player)
      throw Error('Keep spawn, home, workplace and patrol tiles clear for every design. Use 1–12 unique waypoints.')
    if(!Array.isArray(a.rules)||!integer(a.rules.length,1,8)||a.rules.at(-1)?.when!=='always'||
      !a.rules.every(r=>shape(r,['when','doIt'])&&Object.hasOwn(labels,r.when)&&Object.hasOwn(actions,r.doIt))||
      !distinct(a.rules.map(r=>r.when)))throw Error('Use unique conditions with Otherwise last.')
  }
  if(!distinct(d.agents.map(a=>a.id)))throw Error('Registry IDs must be unique.')
  return d
}
export function spawn(a,d){
  return {position:a.home,player:d.player,health:a.health,playerHp:20,trust:a.trust,
    energy:100,day:1,minute:480,steps:0,waypoint:0,mode:'Ready',path:[],history:[],lastGreet:-10}
}
function adjacent(p){return [p-1,p+1,p-W,p+W].filter(v=>tile(v)&&distance(p,v)===1)}
// Breadth-first search over at most 117 cells. The player is a solid obstacle.
function reachable(s,walls){
  const blocked=new Set([...walls,s.player])
  const parent=new Map([[s.position,null]]),queue=[s.position]
  for(let i=0;i<queue.length;i++)for(const q of adjacent(queue[i])){
    if(parent.has(q)||blocked.has(q))continue
    queue.push(q);parent.set(q,queue[i])
  }
  return {queue,path(p){
    if(!parent.has(p))return null
    const route=[]
    for(let cursor=p;cursor!==s.position;cursor=parent.get(cursor))route.push(cursor)
    return route.reverse()
  }}
}
function hours(now,start,end){return start<end?now>=start&&now<end:now>=start||now<end}
export function decide(a,s){
  const hour=s.minute/60,nearby=distance(s.player,s.position)<=a.range
  const tests={low:s.health*10<=a.health*3,threat:nearby&&s.trust<=a.aggression,nearby,
    trusted:nearby&&s.trust>=a.friend,tired:s.energy<=20,night:hours(hour,a.bed,a.wake),
    shift:hours(hour,a.start,a.end),always:true}
  const index=a.rules.findIndex(r=>tests[r.when])
  return {index,tests,rule:a.rules[index]}
}
export function advance(d,a,s){
  if(s.steps>=limit||!s.playerHp||!s.health)throw Error('Preview ended. Reset to start again.')
  const {rule:{when,doIt}}=decide(a,s)
  const map=reachable(s,d.walls)
  const n={...s,day:s.day+(s.minute>=1425?1:0),minute:(s.minute+15)%1440,steps:s.steps+1,mode:actions[doIt]}
  let destination=s.position,detail=''
  if(doIt==='flee'){
    for(const p of map.queue)if(distance(p,s.player)>distance(destination,s.player))destination=p
  }else if(['attack','follow','greet'].includes(doIt)){
    destination=map.queue.find(p=>distance(p,s.player)===1)
  }else if(doIt==='rest')destination=a.home
  else if(doIt==='work')destination=a.office
  else if(doIt==='patrol')destination=a.route[s.waypoint]
  const path=map.path(destination)
  n.path=path?.slice(a.speed)??[]
  if(path?.length)n.position=path[Math.min(path.length,a.speed)-1]
  n.energy=Math.max(0,s.energy-(path?.length?3:1))
  if(!path)detail='Blocked route'
  else if(n.position===destination){
    if(doIt==='patrol')n.waypoint=(s.waypoint+1)%a.route.length
    if(doIt==='attack'){
      n.playerHp=Math.max(0,s.playerHp-a.damage)
      detail='−'+(s.playerHp-n.playerHp)+' player HP'
    }
    if(doIt==='greet'&&s.steps-s.lastGreet>=4){
      n.trust=Math.min(100,s.trust+1);n.lastGreet=s.steps;detail=a.greeting
    }
    if(doIt==='rest'){
      n.energy=Math.min(100,s.energy+10);n.health=Math.min(a.health,s.health+1)
    }
    if(doIt==='work')detail='On duty'
  }else detail='Moving'
  n.history=[clock(s.minute)+' · '+labels[when]+' → '+n.mode+(detail?' · '+detail:''),...s.history].slice(0,6)
  return n
}
function clock(minute){
  const two=n=>String(n).padStart(2,'0')
  return two(Math.floor(minute/60))+':'+two(minute%60)
}

export function mount({root,project,save,download,esc,toast}){
  const $=selector=>root.querySelector(selector)
  let d
  try{d=validateVillage(clone(project.npcLab??village()))}
  catch(e){root.textContent=e.message+' Restore a trusted backup.';return}
  let index=0,s,brush='player',timer=null,alive=true
  const actor=()=>d.agents[index],undo=[],redo=[]
  const opts=(map,selected)=>Object.entries(map).map(([v,l])=>'<option value="'+esc(v)+'" '+(v===selected?'selected':'')+'>'+esc(l)+'</option>').join('')
  const button=(id,label,disabled=false,primary=false)=>'<button type="button" id="npc'+id+'" '+(disabled?'disabled':'')+' class="'+(primary?'primary':'')+'">'+label+'</button>'
  root.innerHTML='<div class="npcLab"></div>'
  const host=$('.npcLab')
  const header=()=>`<header class="npcRow"><h2>Entity studio</h2>
    ${button('Undo','Undo',!undo.length)}${button('Redo','Redo',!redo.length)}
    ${button('Import','Import')}${button('Export','Export JSON')}${button('Save','Save roster',false,true)}
    <input hidden id="npcFile" type="file" accept=".json"></header>
    <div class="npcRow glass npcRoster">
      <label>Design<select id="npcRoster">${opts(d.agents.map(a=>a.name),String(index))}</select></label>
      <label>Template<select id="npcTemplate">${opts(Object.fromEntries(Object.entries(roles).map(([k,a])=>[k,a.name])))}</select></label>
      ${button('Add','+ Add',d.agents.length>=16)}${button('Clone','Duplicate',d.agents.length>=16)}${button('Delete','Remove',d.agents.length===1)}
      <small id="npcStatus" role="status">${project.npcLab?'Design changes autosave and reset this preview.':'Editable examples · Save roster to keep all three.'}</small>
    </div>`
  const field=k=>{
    const [title,min,max]=attributes[k]
    return '<label class="'+(max===undefined?'npcWide':'')+'">'+title+'<input data-npc-field="'+k+'" '+(max===undefined?'maxlength="'+min+'"':'type="number" min="'+min+'" max="'+max+'"')+' value="'+esc(actor()[k])+'"></label>'
  }
  function card(r,i){
    const last=actor().rules.length-1
    const move=(key,title,icon,off)=>'<button title="'+title+'" aria-label="'+title+' '+(i+1)+'" data-rank="'+key+'" '+(off?'disabled':'')+'>'+icon+'</button>'
    return `<div class="npcCard" data-rule="${i}">
      <div class="npcRow"><b>Priority ${i+1}</b><span class="npcMatch"></span>
      ${i===last?'':move('up','Raise','↑',i===0)+move('down','Lower','↓',i===last-1)+move('remove','Delete','×',false)}</div>
      <label>If<select data-branch="when" ${i===last?'disabled':''}>${opts(i===last?{always:labels.always}:Object.fromEntries(Object.entries(labels).filter(([k])=>k!=='always')),r.when)}</select></label>
      <label>Then<select data-branch="doIt">${opts(actions,r.doIt)}</select></label>
    </div>`
  }
  function show(){
    pause()
    const a=actor()
    s=spawn(a,d)
    host.innerHTML=header()+`<div class="npcColumns">
      <section class="glass npcDesign"><h3>Actor profile</h3>
        <div class="npcFields">${Object.keys(attributes).map(field).join('')}</div>
        <small>Hours use a 24-hour clock. Sensing uses tile distance. Hostility and friendship compare against trust.</small>
      </section>
      <section class="glass npcPreview">
        <div class="npcRow"><h3>Test arena</h3><strong id="npcClock"></strong>
          ${button('Reset','Reset')}${button('Step','Step')}${button('Run','Play',false,true)}</div>
        <div class="npcRow"><label>Tile tool<select id="npcBrush">${opts({player:'Move player',wall:'Toggle wall',route:'Toggle patrol point',home:'Set home',office:'Set workplace',spawn:'Set player spawn'},brush)}</select></label>
        <label>Time<input type="time" id="npcTime" step="900"></label></div>
        <div class="npcBoard">${Array.from({length:N},(_,i)=>'<button data-tile="'+i+'"></button>').join('')}</div>
        <small>A · Actor &nbsp; P · Player &nbsp; H · Home &nbsp; W · Workplace &nbsp; 1–12 · Patrol &nbsp; • · Route</small>
        <p id="npcVitals"></p>
        <div class="npcRow">${button('Hit','Hit actor −25%')}${button('Gift','Gift +20 trust')}${button('Provoke','Provoke −30 trust')}</div>
        <h3 id="npcNext"></h3><ol id="npcHistory"></ol>
        <small>One actor at a time · 15 minutes per step · up to 7 days. Preview events are temporary. Board edits persist for this roster.</small>
      </section>
      <section class="glass npcRules"><div class="npcRow"><h3>Behavior selector</h3>${button('Rule','+ Rule',a.rules.length>=8)}</div>
      <small>First true branch wins. Selecting an existing condition swaps the two conditions.</small>
      ${a.rules.map(card).join('')}</section></div>`
    paint()
  }
  function paint(){
    const a=actor(),decision=decide(a,s),dead=!s.health||!s.playerHp||s.steps>=limit
    if(dead)pause()
    $('#npcStep').disabled=$('#npcRun').disabled=dead
    $('#npcClock').textContent='Day '+s.day+' · '+clock(s.minute)
    if(document.activeElement!==$('#npcTime'))$('#npcTime').value=clock(s.minute)
    $('#npcVitals').textContent='HP '+s.health+'/'+a.health+' · Energy '+s.energy+' · Trust '+s.trust+' · Player HP '+s.playerHp
    $('#npcHistory').innerHTML=s.history.map(v=>'<li>'+esc(v)+'</li>').join('')
    $('#npcNext').textContent=dead?'Preview ended · Reset to start again':'Next · '+actions[decision.rule.doIt]
    for(const b of host.querySelectorAll('[data-tile]')){
      const p=Number(b.dataset.tile),num=a.route.indexOf(p)+1
      const [x,y]=point(p)
      const type=p===s.position?'actor':p===s.player?'player':d.walls.includes(p)?'wall':p===a.home?'home':p===a.office?'office':num?'route':'floor'
      b.className='npc-'+type+(s.path.includes(p)?' npcPath':'')
      b.textContent={actor:'A',player:'P',wall:'',home:'H',office:'W',route:num,floor:s.path.includes(p)?'•':''}[type]
      b.title=x+', '+y+' · '+type+(num?' · Patrol '+num:'')
      b.setAttribute('aria-label',b.title)
    }
    for(const card of host.querySelectorAll('[data-rule]')){
      const i=Number(card.dataset.rule),hit=decision.tests[a.rules[i].when],chosen=!dead&&i===decision.index
      card.classList.toggle('npcChosen',chosen)
      card.querySelector('.npcMatch').textContent=chosen?'Next':hit?'True':'False'
    }
  }
  function pause(){
    clearInterval(timer);timer=null
    if($('#npcRun'))$('#npcRun').textContent='Play'
  }
  function step(){
    try{s=advance(d,actor(),s);paint()}catch(e){pause();toast(e.message)}
  }
  function status(message){$('#npcStatus').textContent=message}
  function store(){project.npcLab=clone(d);save()}
  function commit(next,selected=index,inline=false){
    validateVillage(next)
    const scroll=$('.npcRules').scrollTop
    undo.push({d,index});if(undo.length>30)undo.shift()
    redo.length=0
    d=next;index=selected;store()
    if(inline){
      pause()
      $('#npcRoster').options[index].textContent=actor().name
      $('#npcUndo').disabled=false;$('#npcRedo').disabled=true
      s=spawn(actor(),d);paint()
      status('Profile updated. Preview reset.')
      return
    }
    show()
    $('.npcRules').scrollTop=scroll
  }
  function restore(from,to){
    if(!from.length)return
    to.push({d,index})
    const prev=from.pop()
    d=prev.d;index=prev.index;store();show()
  }
  host.onchange=async e=>{
    const el=e.target
    try{
      if(el.id==='npcFile'){
        const f=el.files[0];if(!f)return
        el.value=''
        if(f.size>131072)throw Error('Limit imports to 128 KiB.')
        const version=d
        const imported=validateVillage(JSON.parse(await f.text()))
        if(alive&&d===version&&confirm('Replace the whole roster and test board?'))commit(imported,0)
        return
      }
      if(el.id==='npcRoster'){index=+el.value;show();return}
      if(el.id==='npcBrush'){brush=el.value;return}
      if(el.id==='npcTime'){
        pause()
        if(Number.isFinite(el.valueAsNumber))s.minute=Math.floor(el.valueAsNumber/60000)
        el.value=clock(s.minute);paint();return
      }
      const next=clone(d),a=next.agents[index]
      if(el.dataset.npcField){
        a[el.dataset.npcField]=el.type==='number'?el.valueAsNumber:el.value.trim()
      }else if(el.dataset.branch){
        const i=+el.closest('[data-rule]').dataset.rule
        if(el.dataset.branch==='when'){
          const other=a.rules.find(r=>r.when===el.value)
          if(other)other.when=a.rules[i].when
        }
        a.rules[i][el.dataset.branch]=el.value
      }else return
      commit(next,index,!!el.dataset.npcField)
      if(el.dataset.npcField)el.value=a[el.dataset.npcField]
    }catch(err){
      if(!alive)return
      if(el.dataset.npcField)el.value=actor()[el.dataset.npcField]
      status(err.message);toast(err.message)
    }
  }
  host.onclick=e=>{
    const b=e.target.closest('button')
    if(!b||b.disabled)return
    try{
      const next=clone(d),a=next.agents[index]
      if(b.hasAttribute('data-tile')){
        const p=+b.dataset.tile
        if(brush==='player'){
          if(p===s.position||d.walls.includes(p))throw Error('Choose an unoccupied tile.')
          s.player=p;s.path=[];paint();return
        }
        if(brush==='wall'||brush==='route'){
          const array=brush==='wall'?next.walls:a.route
          if(array.includes(p))array.splice(array.indexOf(p),1)
          else array.push(p)
        }else if(brush==='spawn')next.player=p
        else a[brush]=p
        commit(next);return
      }
      if(b.dataset.rank){
        const i=+b.closest('[data-rule]').dataset.rule,rank=b.dataset.rank
        const [r]=a.rules.splice(i,1)
        if(rank!=='remove')a.rules.splice(i+(rank==='up'?-1:1),0,r)
        commit(next);return
      }
      switch(b.id){
        case 'npcStep':pause();step();return
        case 'npcRun':
          if(timer){pause();return}
          b.textContent='Pause';timer=setInterval(step,450);return
        case 'npcReset':pause();s=spawn(actor(),d);paint();return
        case 'npcGift':s.trust=Math.min(100,s.trust+20);paint();return
        case 'npcProvoke':s.trust=Math.max(-100,s.trust-30);paint();return
        case 'npcHit':s.health=Math.max(0,s.health-Math.ceil(a.health/4));s.trust=Math.max(-100,s.trust-20);paint();return
        case 'npcUndo':restore(undo,redo);return
        case 'npcRedo':restore(redo,undo);return
        case 'npcImport':pause();$('#npcFile').click();return
        case 'npcSave':store();status('Roster stored in this project.');return
        case 'npcExport':download('actors.lg.json',JSON.stringify(validateVillage(d),null,2));return
        case 'npcRule':
          a.rules.splice(-1,0,{when:Object.keys(labels).find(k=>!a.rules.some(r=>r.when===k)),doIt:'wait'})
          commit(next);return
        case 'npcDelete':
          if(confirm('Remove '+a.name+' from this roster?')){next.agents.splice(index,1);commit(next,0)}return
        case 'npcAdd':
        case 'npcClone':{
          const fresh=b.id==='npcAdd'?createActor($('#npcTemplate').value):clone(a)
          let serial=1
          const base=fresh.id.slice(0,73)
          while(next.agents.some(v=>v.id===fresh.id))fresh.id=base+'_'+(++serial)
          fresh.home=a.home;fresh.office=a.office;fresh.route=clone(a.route)
          if(b.id==='npcClone')fresh.name=fresh.name.slice(0,34)+' copy'
          next.agents.push(fresh);commit(next,next.agents.length-1);return
        }
      }
    }catch(err){status(err.message);toast(err.message)}
  }
  function suspend(){if(document.hidden)pause()}
  show()
  document.addEventListener('visibilitychange',suspend)
  return ()=>{alive=false;pause();document.removeEventListener('visibilitychange',suspend)}
}
