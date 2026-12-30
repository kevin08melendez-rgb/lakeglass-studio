const schema='lg.skills.1'
const make=(id,name,cost,parents,reward,key,amount=1,rule='all')=>({id,name,cost,parents,rule,reward,key,amount})
export function campfire(){
 return {schema,title:'Hearth on the ridge',start:40,nodes:[
  make(1,'Light the fire',10,[],'flag','lit_fire'),
  make(2,'Bank the coals',15,[1],'stat','warmth',2),
  make(3,'Field kitchen',20,[1],'item','harbor:trail_ration',3),
  make(4,'Overnight watch',25,[2,3],'stat','endurance',5,'any'),
  make(5,'Deep shelter',35,[2,3],'flag','winter_camp'),
  make(6,'Ridge guide',50,[4,5],'stat','stamina',8)
 ]}
}
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max
const label=x=>typeof x==='string'&&x.length<=56&&x.trim().length>0
const key=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{0,44}$/.test(x)
const item=x=>typeof x==='string'&&x.length<=120&&/^[a-z0-9_-]+:[a-z0-9_-]+(\/[a-z0-9_-]+)*$/.test(x)
const by=(tree,id)=>tree.nodes.find(n=>n.id===id)
export function validate(tree){
 if(tree?.schema!==schema||!label(tree.title)||!int(tree.start,0,1000000)||!Array.isArray(tree.nodes)||!int(tree.nodes.length,1,64))
  throw Error('Expected a named lg.skills.1 tree with 1–64 skills and 0–1,000,000 starting XP.')
 const ids=new Set()
 for(const n of tree.nodes){
  if(!int(n?.id,1,99999)||ids.has(n.id)||!label(n.name)||!int(n.cost,0,10000))throw Error('Check unique IDs, names and XP costs (0–10,000).')
  ids.add(n.id)
  if(!['all','any'].includes(n.rule)||!Array.isArray(n.parents)||n.parents.length>8||new Set(n.parents).size!==n.parents.length)throw Error('Use up to eight different prerequisites.')
  if(!['stat','item','flag'].includes(n.reward)||!(n.reward==='item'?item(n.key):key(n.key))||!int(n.amount,1,n.reward==='flag'?1:n.reward==='item'?64:1000))
   throw Error('Reward needs a lowercase key or namespace:path for an item. Maximums are one flag, 64 items or 1,000 stat points.')
 }
 const levels=new Map(),stack=new Set()
 function depth(id){
  if(!ids.has(id))throw Error('Unknown prerequisite')
  if(stack.has(id))throw Error('Prerequisite cycle at #'+id+'. Remove a connection.')
  if(levels.has(id))return levels.get(id)
  stack.add(id)
  const level=1+Math.max(-1,...by(tree,id).parents.map(depth))
  stack.delete(id);levels.set(id,level)
  return level
 }
 for(const id of ids)depth(id)
 return levels
}
function ready(n,learned){
 return !n.parents.length||n.parents[n.rule==='all'?'every':'some'](p=>learned.has(p))
}
export function simulate(tree,earned=0,order=[]){
 const levels=validate(tree)
 if(!int(earned,0,10000000)||!Array.isArray(order)||order.length>tree.nodes.length)throw Error('Invalid XP or unlock history.')
 const learned=new Set(),rewards=new Map()
 let balance=tree.start+earned
 for(const id of order){
  const n=by(tree,id)
  if(!n||learned.has(id)||!ready(n,learned))throw Error('Unavailable skill or missing prerequisite.')
  if(n.cost>balance)throw Error('Earn more XP before unlocking this skill.')
  balance-=n.cost;learned.add(id)
  const k=n.reward+' · '+n.key
  rewards.set(k,n.reward==='flag'?1:(rewards.get(k)||0)+n.amount)
 }
 const status=n=>learned.has(n.id)?'Learned':!ready(n,learned)?'Locked':balance<n.cost?'Need XP':'Ready'
 return {levels,balance,learned,rewards,status}
}
export function mount({root,project,save,download,esc}){
 let data=structuredClone(project.skillTree??{tree:campfire(),earned:0,order:[]})
 let selected,dirty=false,dead=false,history=[],future=[],revision=0
 const $=s=>root.querySelector(s)
 const button=(id,title,disabled=false)=>'<button id="skill'+id+'" '+(disabled?'disabled':'')+'>'+title+'</button>'
 const warn=text=>{$('#skillMessage').textContent=text}
 function show(message=''){
  const {tree,earned,order}=data
  const sim=simulate(tree,earned,order)
  const n=by(tree,selected)??tree.nodes[0];selected=n.id
  const tiers=[]
  for(const node of tree.nodes)(tiers[sim.levels.get(node.id)]??=[]).push(node)
  const width=Math.max(...tiers.map(t=>t.length))*178,height=tiers.length*112
  const loc=new Map()
  tiers.forEach((t,j)=>t.forEach((node,i)=>loc.set(node.id,[width/2+(i-(t.length-1)/2)*178,56+j*112])))
  const links=tree.nodes.map(node=>node.parents.map(id=>{
   const [x,y]=loc.get(id),[u,v]=loc.get(node.id),mid=(y+v)/2
   return '<path d="M'+x+' '+(y+35)+' C'+x+' '+mid+' '+u+' '+mid+' '+u+' '+(v-35)+'" stroke="'+(sim.learned.has(id)?'#43dacc':'#709bb0')+'" stroke-width="'+(node.id===selected?4:2)+'" '+(node.rule==='any'?'stroke-dasharray="5 4"':'')+'/>'
  }).join('')).join('')
  const boxes=tree.nodes.map(t=>{
   const [x,y]=loc.get(t.id),s=sim.status(t)
   return '<button data-skill="'+t.id+'" class="skillBox" data-phase="'+s+'" aria-pressed="'+(t.id===selected)+'" style="left:'+(x-79)+'px;top:'+(y-35)+'px" title="'+esc(t.name)+'"><b>'+esc(t.name)+'</b><small>#'+t.id+' · '+t.cost+' XP · '+s+'</small></button>'
  }).join('')
  const scroll=$('.skillScroll'),old=scroll?[scroll.scrollLeft,scroll.scrollTop]:null
  const choices=(vals,k)=>vals.map(v=>'<option '+(n[k]===v?'selected':'')+'>'+v+'</option>').join('')
  const inputs=(id,title,v,max)=>'<label>'+title+'<input id="skill'+id+'" '+(typeof v==='string'?'maxlength="'+max+'"':'type="number" min="0" max="'+max+'"')+' value="'+esc(v)+'"></label>'
  const available=sim.status(n)==='Ready'
  root.innerHTML=`<section class="lgSkills">
   <div class="skillBar"><h2>Progression studio</h2>${button('Add','+ Branch',tree.nodes.length>=64)}${button('Undo','Undo',!history.length)}${button('Redo','Redo',!future.length)}
    ${button('Save','Save tree')}${button('Export','Export JSON')}<label>Import <input id="skillImport" type="file" accept=".json"></label></div>
   <p id="skillMessage" role="status">${esc(message||(project.skillTree?'Saved to project · dashed paths allow any prerequisite.':'Campfire example · save or make a change to keep it. Dashed paths allow any prerequisite.'))}</p>
   <div class="skillGrid">
    <div><article class="glass skillSummary">
     <div class="skillBar"><strong>${esc(tree.title)}</strong><output id="skillBalance">${sim.balance} XP left · ${order.length}/${tree.nodes.length} learned</output></div>
     <div class="skillBar"><label>Earn XP <input type="number" id="skillXp" min="1" max="1000000" value="25"></label>${button('Earn','Award XP')}${button('Unlock',available?'Unlock · '+n.cost+' XP':sim.status(n),!available)}${button('Reset','Reset preview',!earned&&!order.length)}</div>
    </article>
    <div class="skillScroll" tabindex="0" aria-label="Skill tree"><div class="skillMap" style="width:${width}px;height:${height}px"><svg width="${width}" height="${height}" fill="none" aria-hidden="true">${links}</svg>${boxes}</div></div>
    <article class="glass"><strong>Preview rewards</strong><p>${[...sim.rewards].map(([k,v])=>esc(k)+' × '+v).join(' &nbsp; · &nbsp; ')||'Unlock a skill to collect rewards.'}</p></article></div>
    <article class="glass skillEdit">
     ${inputs('Title','Tree title',tree.title,56)}${inputs('Start','Starting XP',tree.start,1000000)}
     <strong>Skill #${n.id}</strong>
     ${inputs('Name','Display name',n.name,56)}${inputs('Cost','XP cost',n.cost,10000)}
     <label>Require<select id="skillRule">${choices(['all','any'],'rule')}</select></label>
     <div class="skillParents">${tree.nodes.filter(t=>t.id!==n.id).map(t=>'<label><input type="checkbox" value="'+t.id+'" '+(n.parents.includes(t.id)?'checked':'')+'> #'+t.id+' '+esc(t.name)+'</label>').join('')||'No other skills'}</div>
     <label>Reward<select id="skillReward">${choices(['stat','flag','item'],'reward')}</select></label>
     ${inputs('Key','Key or item ID',n.key,120)}${inputs('Amount','Quantity',n.amount,1000)}
     <div class="skillBar">${button('Apply','Apply')}${button('Revert','Revert')}${button('Delete','Delete',tree.nodes.length===1)}</div>
    </article>
   </div></section>`
  dirty=false
  if(old)$('.skillScroll').scrollTo(...old)
  else $('.skillScroll').scrollLeft=(width-$('.skillScroll').clientWidth)/2
 }
 function persist(note){
  revision++;project.skillTree=structuredClone(data);save();show(note)
 }
 function commit(next,id,note){
  validate(next.tree)
  try{simulate(next.tree,next.earned,next.order)}catch(e){
   if(!confirm('This edit invalidates the current playthrough. Reset the preview and continue?'))return
   next.earned=0;next.order=[]
  }
  history.push({data,selected});if(history.length>40)history.shift()
  future=[];data=next;selected=id;persist(note)
 }
 function undo(from,to){
  if(!from.length)return
  to.push({data,selected});const q=from.pop();data=q.data;selected=q.selected;persist()
 }
 const proceed=()=>!dirty||confirm('Discard unapplied inspector changes?')
 function click(e){
  const b=e.target.closest('button')
  if(!b)return
  try{
   if(b.id!=='skillApply'&&b.id!=='skillSave'&&!proceed())return
   if(b.dataset.skill){selected=+b.dataset.skill;show();return}
   const next=structuredClone(data),tree=next.tree,n=by(tree,selected)
   switch(b.id){
    case 'skillUndo':return undo(history,future)
    case 'skillRedo':return undo(future,history)
    case 'skillRevert':return show()
    case 'skillExport':return download('progression.json',JSON.stringify(data.tree,null,2))
    case 'skillReset':next.earned=0;next.order=[];break
    case 'skillEarn':{
     const xp=$('#skillXp').valueAsNumber
     if(!int(xp,1,1000000)||next.earned+xp>10000000)throw Error('Award 1–1,000,000 XP per step, up to 10,000,000 overall.')
     next.earned+=xp;break
    }
    case 'skillUnlock':next.order.push(selected);simulate(tree,next.earned,next.order);break
    case 'skillSave':if(!dirty)return persist('Tree and preview saved to this project.')
    case 'skillApply':
     tree.title=$('#skillTitle').value.trim();tree.start=$('#skillStart').valueAsNumber
     n.name=$('#skillName').value.trim();n.cost=$('#skillCost').valueAsNumber;n.rule=$('#skillRule').value
     n.parents=[...root.querySelectorAll('.skillParents input:checked')].map(c=>+c.value)
     n.reward=$('#skillReward').value;n.key=$('#skillKey').value.trim()
     n.amount=n.reward==='flag'?1:$('#skillAmount').valueAsNumber
     break
    case 'skillAdd':{
     let id=1;while(by(tree,id))id++
     tree.nodes.push(make(id,'New skill '+id,10,[selected],'stat','stamina'))
     commit(next,id)
     $('.skillScroll').querySelector('[aria-pressed=true]').scrollIntoView({block:'nearest',inline:'nearest'})
     return
    }
    case 'skillDelete':
     if(tree.nodes.some(t=>t.parents.includes(selected)))throw Error('Remove this prerequisite from dependent skills first.')
     if(!confirm('Delete this skill?'))return
     tree.nodes=tree.nodes.filter(t=>t.id!==selected)
     return commit(next,tree.nodes[0].id)
    default:return
   }
   commit(next,selected)
  }catch(err){warn(err.message)}
 }
 function input(e){if(e.target.closest('.skillEdit')){dirty=true;warn('Unapplied changes · Apply or Save tree before switching tools.')}}
 async function change(e){
  if(e.target.id!=='skillImport')return
  const file=e.target.files[0],stamp=revision;e.target.value=''
  if(!file)return
  try{
   if(file.size>131072)throw Error('Maximum tree size is 128 KiB')
   const obj=JSON.parse(await file.text());validate(obj)
   if(dead||stamp!==revision||!confirm('Replace the current tree and reset the preview?'))return
   const tree={schema,title:obj.title,start:obj.start,nodes:obj.nodes.map(n=>make(n.id,n.name,n.cost,n.parents,n.reward,n.key,n.amount,n.rule))}
   commit({tree,earned:0,order:[]},tree.nodes[0].id)
  }catch(err){if(!dead)warn(err.message)}
 }
 try{show()}catch(err){root.textContent='Could not restore progression. '+err.message+' Restore a backup.';return}
 root.addEventListener('click',click);root.addEventListener('input',input);root.addEventListener('change',change)
 return ()=>{dead=true;root.removeEventListener('click',click);root.removeEventListener('input',input);root.removeEventListener('change',change)}
}
