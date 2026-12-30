// Story data and preview saves are deliberately separate. A scene never auto-advances.
const scene=(id,speaker='Guide',line='New scene',choices=[])=>({id,speaker,line,choices})
const edge=(label,to,needs='',grant='')=>({label,to,needs,grant})
const byId=(s,id)=>s.scenes.find(n=>n.id===id)
export function sampleStory(){
  return {schema:1,title:'The signal fire',objective:'Light the beacon',goal:'beacon_lit',
    failure:'abandoned',reward:{xp:30,item:'minecraft:emerald',count:2},
    tasks:[{label:'Find flint in the shed',event:'has_flint',target:1,after:'',optional:false,xp:5},
      {label:'Check the oil reserve',event:'oil_checked',target:1,after:'has_flint',optional:true,xp:10}],scenes:[
    scene(1,'Mara','The channel is hidden in the fog. Can you light the beacon?',[
      edge('Search the shed',2),edge('Light the beacon',3,'has_flint','beacon_lit'),edge('Leave before dark',4,'','abandoned'),
      edge('Inspect the oil reserve',1,'has_flint','oil_checked')
    ]),scene(2,'You','A piece of flint glints in the dust.',[edge('Pocket the flint',1,'','has_flint')]),
    scene(3,'Mara','There! A light on the water. They saw us.'),
    scene(4,'You','The tide rolls in behind me.')
  ]}
}
const text=(x,max=120)=>typeof x==='string'&&x.trim().length>0&&x.length<=max
const flag=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{0,39}$/.test(x)
const integer=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max
const blankReward=()=>({xp:0,item:'',count:1})
const validItem=id=>typeof id==='string'&&id.length<=160&&/^[a-z0-9_.-]+:[a-z0-9_.-]+(\/[a-z0-9_.-]+)*$/.test(id)&&!id.split(/[:/]/).some(v=>v==='.'||v==='..')
export function validate(s){
  if(s?.schema!==1||!text(s.title)||!text(s.objective)||!flag(s.goal)||!Array.isArray(s.scenes)||
     s.scenes.length>100||!s.scenes.every(n=>Number.isInteger(n?.id)&&n.id>0&&n.id<=100&&text(n.speaker)&&text(n.line,1200)&&Array.isArray(n.choices)&&n.choices.length<=6)||
     new Set(s.scenes.map(n=>n.id)).size!==s.scenes.length||!byId(s,1))throw Error('Use 1–100 scenes with unique IDs, nonempty text and a lowercase goal flag.')
  for(const n of s.scenes)for(const e of n.choices){
    if(!text(e?.label)||!byId(s,e.to)||![e.needs,e.grant].every(f=>f===''||flag(f)))
      throw Error('Check #'+n.id+' choices. Flags must start with a lowercase letter and use lowercase letters, digits or underscores (40 max).')
  }
  const tasks=s.tasks===undefined?[]:s.tasks,reward=s.reward===undefined?blankReward():s.reward
  if(s.failure!==undefined&&s.failure!==''&&(!flag(s.failure)||s.failure===s.goal))throw Error('Choose a separate lowercase failure flag or leave it blank.')
  if(!integer(reward?.xp,0,100000)||!integer(reward.count,1,64)||(reward.item!==''&&!validItem(reward.item)))throw Error('Set 0–100000 XP, a namespace:item or blank and a count from 1 to 64.')
  if(!Array.isArray(tasks)||tasks.length>24)throw Error('Use up to 24 objectives.')
  const events=new Set()
  for(const t of tasks){
    if(!text(t?.label)||!flag(t.event)||events.has(t.event)||t.event===s.failure||!integer(t.target,1,256)||
      typeof t.optional!=='boolean'||!integer(t.xp,0,100000))throw Error('Each objective needs a unique grant flag, 1–256 repeats and 0–100000 XP.')
    if(t.after!==''&&!events.has(t.after))throw Error('Choose an earlier objective as prerequisite. Clear dependent links before editing that flag.')
    events.add(t.event)
  }
  return s
}
export function audit(s){
  validate(s)
  const reached=new Set([1]),flags=new Set(),warnings=[]
  let changed
  do{
    const size=reached.size+flags.size
    for(const n of s.scenes)if(reached.has(n.id))for(const e of n.choices)if(!e.needs||flags.has(e.needs)){
      reached.add(e.to)
      if(e.grant)flags.add(e.grant)
    }
    changed=size!==reached.size+flags.size
  }while(changed)
  for(const n of s.scenes){
    if(!reached.has(n.id))warnings.push('Unreachable #'+n.id)
    for(const e of n.choices)if(e.needs&&!flags.has(e.needs))warnings.push('Unavailable flag '+e.needs+' at #'+n.id)
  }
  if(!flags.has(s.goal))warnings.push('No reachable grant of '+s.goal)
  for(const t of s.tasks??[])if(!flags.has(t.event))warnings.push('Missing objective grant '+t.event)
  if(s.failure&&!flags.has(s.failure))warnings.push('Missing failure grant '+s.failure)
  if(!s.scenes.some(n=>reached.has(n.id)&&!n.choices.length))warnings.push('No reachable ending')
  return warnings
}
export function play(s,path=[]){
  validate(s)
  if(!Array.isArray(path)||path.length>256)throw Error('Restart the preview after 256 steps.')
  let current=byId(s,1)
  const flags=new Set(),history=[]
  const tasks=s.tasks??[],progress=tasks.map(()=>0),complete=i=>progress[i]===tasks[i].target
  const reward=s.reward??blankReward()
  let done=false,failed=false,xp=0
  for(const i of path){
    const e=Number.isInteger(i)&&current.choices[i]
    if(!e||(e.needs&&!flags.has(e.needs)))throw Error('Choice unavailable')
    history.push(current.speaker+' • '+current.line+' → '+e.label)
    if(e.grant)flags.add(e.grant)
    if(!failed&&!done&&e.grant){
      if(e.grant===s.failure)failed=true
      else {
        const index=tasks.findIndex(t=>t.event===e.grant)
        if(index>=0&&!complete(index)){
          const t=tasks[index]
          if(!t.after||complete(tasks.findIndex(a=>a.event===t.after))){
            progress[index]++
            if(complete(index))xp+=t.xp
          }
        }
        if(flags.has(s.goal)&&tasks.every((t,i)=>t.optional||complete(i))){
          done=true
          xp+=reward.xp
        }
      }
    }
    current=byId(s,e.to)
  }
  return {current,flags,history,done,failed,progress,xp,item:done&&reward.item?{id:reward.item,count:reward.count}:null}
}

export function mount({root,project,save,esc,download}){
  let s,path=project.storyPath??[],sel=1,previous=[],future=[],warning=''
  try{s=validate(structuredClone(project.story??sampleStory()))}catch(e){root.textContent=e.message;return}
  try{play(s,path)}catch{path=[];warning='Invalid preview save. Showing the start scene.'}
  const q=selector=>root.querySelector(selector)
  const btn=(key,label,disabled=false)=>'<button data-story="'+key+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>'
  const field=(key,label,v,max=120)=>'<label>'+label+'<input maxlength="'+max+'" data-field="'+key+'" value="'+esc(v)+'"></label>'
  const number=(key,label,v,min,max)=>'<label>'+label+'<input type="number" min="'+min+'" max="'+max+'" data-field="'+key+'" value="'+v+'"></label>'
  function show(){
    const n=byId(s,sel),{current,flags,history,done,failed,progress,xp,item}=play(s,path)
    const tasks=s.tasks??[],reward=s.reward??blankReward()
    const expanded=q('.stquest')?.open
    const options=to=>s.scenes.map(a=>'<option value="'+a.id+'" '+(a.id===to?'selected':'')+'>#'+a.id+' '+esc(a.speaker)+'</option>').join('')
    const issues=audit(s)
    root.innerHTML=`<section class="lgstory">
      <div class="strow"><strong>Story studio</strong>
      ${btn('new','+ Scene',s.scenes.length>=100)}${btn('undo','Undo',!previous.length)}${btn('redo','Redo',!future.length)}
      ${btn('save','Save story')}${btn('download','Export JSON')}
      <label>Import <input type="file" accept=".json"></label></div>
      <div class="strow">${field('title','Story',s.title)}${field('objective','Quest objective',s.objective)}${field('goal','Completion flag',s.goal,40)}</div>
      <details class="glass stquest" ${expanded?'open':''}><summary>Objectives & rewards · ${tasks.length} tasks · ${reward.xp} completion XP</summary>
      <div class="strow">${field('failure','Failure flag',s.failure??'',40)}${number('reward:xp','Completion XP',reward.xp,0,100000)}${field('reward:item','Reward item (optional)',reward.item,160)}${number('reward:count','Item count',reward.count,1,64)}</div>
      <small>Each choice that grants the matching flag advances an unlocked task. Optional tasks award bonus XP. Completion and failure freeze the journal.</small>
      ${tasks.map((t,i)=>`<div class="stchoice">
      <div class="strow">${field('task:'+i+':label','Objective '+(i+1),t.label)}${field('task:'+i+':event','Grant flag',t.event,40)}
      <label>Requires<select data-field="task:${i}:after"><option value="">None</option>${tasks.slice(0,i).map(a=>'<option '+(a.event===t.after?'selected':'')+' value="'+a.event+'">'+esc(a.label)+'</option>').join('')}</select></label></div>
      <div class="strow">${number('task:'+i+':target','Repeats',t.target,1,256)}${number('task:'+i+':xp','Task XP',t.xp,0,100000)}
      <label>Role<select data-field="task:${i}:optional"><option value="no">Required</option><option value="yes" ${t.optional?'selected':''}>Optional</option></select></label>
      ${btn('dropTask:'+i,'Remove objective')}</div></div>`).join('')}
      ${btn('addTask','+ Objective',tasks.length>=24)}</details>
      <div class="stnotice" role="status">${esc(warning||issues.join(' • ')||(project.story?'Edits restart the preview. Choices save as you play.':'Editable example • your first edit or choice saves it to this project.'))}</div>
      <div class="stgrid">
      <section class="glass"><b>Scenes · ${s.scenes.length}</b>
      ${s.scenes.map(a=>`<button data-story="goto:${a.id}" aria-pressed="${n===a}"><b>#${a.id} ${esc(a.speaker)}</b><span>${esc(a.line.slice(0,44))}</span><small>${a.choices.length?'→ '+a.choices.map(e=>'#'+e.to).join(' · '):'Ending'}</small></button>`).join('')}
      </section>
      <section class="glass"><div class="strow"><b>Scene #${n.id}</b>${btn('remove','Remove scene',n.id===1)}</div>
      ${field('speaker','Speaker',n.speaker)}
      <label>Dialogue<textarea maxlength="1200" rows="3" data-field="line">${esc(n.line)}</textarea></label>
      <div class="strow"><b>Choices</b>${btn('add','+ Choice',n.choices.length>=6)}</div>
      ${n.choices.map((e,i)=>`<div class="stchoice">
      ${field('label:'+i,'Response',e.label)}
      <div class="strow"><label>Goes to<select data-field="to:${i}">${options(e.to)}</select></label>${btn('goto:'+e.to,'Go →')}${btn('delete:'+i,'Remove')}</div>
      <div class="strow">${field('needs:'+i,'Requires flag',e.needs,40)}${field('grant:'+i,'Grants flag',e.grant,40)}</div>
      </div>`).join('')}
      <small>Leave flags blank for unconditional choices. Scenes without choices end a story.</small>
      </section>
      <section class="glass"><div class="strow"><b>Playthrough</b>${btn('back','Back',!path.length)}${btn('reset','Restart',!path.length)}</div>
      <div class="stplay"><small>${failed?'× Failed':done?'✓ Complete':'○ In progress'} · ${esc(s.objective)}</small>
      <div class="stjournal">${tasks.map((t,i)=>`<div>${progress[i]===t.target?'✓':t.after&&progress[tasks.findIndex(a=>a.event===t.after)]!==tasks.find(a=>a.event===t.after).target?'Locked':'○'} ${esc(t.label)}${t.optional?' (optional)':''} · ${progress[i]}/${t.target}</div>`).join('')}
      <b>Earned · ${xp} XP${item?' · '+item.count+' × '+esc(item.id):''}</b></div>
      <h3>${esc(current.speaker)}</h3><p>${esc(current.line)}</p>
      ${current.choices.map((e,i)=>{
        const locked=e.needs&&!flags.has(e.needs)
        return btn('choose:'+i,e.label+(locked?' • needs '+e.needs:''),locked||path.length>=256)
      }).join('')||'<b>End of story</b>'}
      ${path.length>=256?'Preview limit reached. Restart to continue.':current.choices.length&&current.choices.every(e=>e.needs&&!flags.has(e.needs))?'No available choices. Go back or revise the flags.':''}
      </div>
      ${btn('goto:'+current.id,'Edit scene #'+current.id)}
      <p>Flags · ${esc([...flags].join(', ')||'none')}</p>
      <details><summary>History · ${history.length}</summary>${history.map(h=>'<p>'+esc(h)+'</p>').join('')}</details>
      </section></div></section>`
    q('.lgstory').onclick=action
    q('.lgstory').onchange=change
  }
  function persist(){
    project.story=structuredClone(s);project.storyPath=path.slice();save();warning='';show()
  }
  function apply(next,id=sel){
    validate(next)
    previous.push({s,sel,path});if(previous.length>24)previous.shift();future=[]
    s=next;sel=id;path=[];persist()
  }
  function problem(e){warning=e.message;show()}
  async function change(e){
    const input=e.target
    try{
      if(input.type==='file'){
        const f=input.files[0];input.value=''
        if(!f)return
        if(f.size>1024*1024)throw Error('1 MB limit')
        const next=validate(JSON.parse(await f.text()))
        if(input.isConnected&&confirm('Replace story and restart preview?'))apply(next,1)
        return
      }
      const [key,i,prop]=input.dataset.field.split(':'),next=structuredClone(s),n=byId(next,sel)
      if(key==='task'||key==='reward'){
        const obj=key==='task'?next.tasks[i]:(next.reward??=blankReward())
        obj[prop??i]=input.type==='number'?input.valueAsNumber:prop==='optional'?input.value==='yes':input.value.trim()
        return apply(next)
      }
      const obj=i!==undefined?n.choices[i]:['line','speaker'].includes(key)?n:next
      obj[key]=key==='to'?Number(input.value):input.value.trim()
      apply(next)
    }catch(err){problem(err)}
  }
  function action(e){
    const b=e.target.closest('[data-story]')
    if(!b)return
    const [op,index]=b.dataset.story.split(':'),i=Number(index),next=structuredClone(s),n=byId(next,sel)
    try{
      switch(op){
        case 'goto':sel=i;return show()
        case 'save':return persist()
        case 'download':return download('story.json',JSON.stringify(s,null,2))
        case 'choose':play(s,[...path,i]);path=[...path,i];return persist()
        case 'back':path=path.slice(0,-1);return persist()
        case 'reset':path=[];return persist()
        case 'addTask':{
          next.tasks??=[]
          let j=1
          while(next.tasks.some(t=>t.event==='task_'+j)||next.failure==='task_'+j)j++
          next.tasks.push({label:'Objective '+j,event:'task_'+j,target:1,after:'',optional:false,xp:0})
          break
        }
        case 'dropTask':next.tasks.splice(i,1);break
        case 'undo':case 'redo':{
          const [from,to]=op==='undo'?[previous,future]:[future,previous]
          to.push({s,sel,path});({s,sel,path}=from.pop());return persist()
        }
        case 'new':{
          let id=1;while(byId(next,id))id++
          next.scenes.push(scene(id));return apply(next,id)
        }
        case 'remove':
          if(next.scenes.some(a=>a.id!==sel&&a.choices.some(c=>c.to===sel)))throw Error('Redirect incoming choices first.')
          if(!confirm('Remove scene #'+sel+'?'))return
          next.scenes=next.scenes.filter(a=>a.id!==sel);return apply(next,1)
        case 'add':n.choices.push(edge('Continue',1));break
        case 'delete':n.choices.splice(i,1);break
      }
      apply(next)
    }catch(err){problem(err)}
  }
  show()
}
