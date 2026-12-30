// Deterministic day-step garden economy. All balancing arithmetic uses whole units.
const settings={
  cash:['Starting coins',0,100000],fertilizer:['Fertilizer cost',0,999],
  decay:['Discount per unit sold (%)',0,50],rain:['Rain chance (%)',0,100],
  rng:['Weather and mutation seed',1,9999999]
}
const cropRules={
  price:['Seed cost',0,9999],sale:['Base sale',1,9999],days:['Wet days to maturity',1,60],
  count:['Yield',1,50],xp:['Harvest XP',0,999],unlock:['Unlock XP',0,99999],
  rare:['Double yield chance (%)',0,100],regrow:['Regrowth days (0 clears)',0,60]
}
const whole=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b
const valid=(obj,rules)=>Object.entries(rules).every(([k,[,lo,hi]])=>whole(obj?.[k],lo,hi))
export function gardenTemplate(){
  return {version:1,cash:28,fertilizer:3,decay:4,rain:25,rng:42,crops:[
    {name:'Pearl pea',price:3,sale:4,days:2,count:2,xp:3,unlock:0,rare:5,regrow:0},
    {name:'Cloudberry',price:9,sale:6,days:4,count:3,xp:5,unlock:6,rare:10,regrow:2},
    {name:'Sun reed',price:18,sale:13,days:6,count:4,xp:8,unlock:18,rare:15,regrow:0}
  ]}
}
export function validateRules(r){
  if(r?.version!==1||!valid(r,settings)||!Array.isArray(r.crops)||!whole(r.crops.length,1,12)||
    !r.crops.every(c=>valid(c,cropRules)&&typeof c.name==='string'&&c.name.trim()&&c.name.length<=32)||
    new Set(r.crops.map(c=>c.name.trim().toLowerCase())).size!==r.crops.length)
    throw Error('Check numeric ranges and use a unique name per crop (1–12 crops).')
  return r
}
export function start(r){
  validateRules(r)
  return {day:1,xp:0,coins:r.cash,wet:false,seed:r.rng,plots:Array(9).fill(null),stock:r.crops.map(()=>0),sold:r.crops.map(()=>0),message:'Select a seed and plant an empty plot.'}
}
function checkState(r,s){
  validateRules(r)
  const bucket=a=>Array.isArray(a)&&a.length===r.crops.length&&a.every(x=>whole(x,0,100000000))
  if(!whole(s?.day,1,10000)||!whole(s.xp,0,1e9)||!whole(s.coins,0,1e12)||!whole(s.seed,0,4294967295)||
     typeof s.wet!=='boolean'||typeof s.message!=='string'||!bucket(s.stock)||!bucket(s.sold)||
     !Array.isArray(s.plots)||s.plots.length!==9||!s.plots.every(p=>p===null||
       (whole(p?.crop,0,r.crops.length-1)&&whole(p.age,0,p.limit)&&whole(p.limit,1,60)&&typeof p.water==='boolean'&&typeof p.fed==='boolean')))
    throw Error('Invalid garden preview save')
  return s
}
function roll(s,chance){
  s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0
  return s.seed/4294967296<chance/100
}
export function value(r,s,i){
  const percent=Math.max(30,100-s.sold[i]*r.decay)
  return Math.max(1,Math.floor(r.crops[i].sale*percent/100))
}
export function step(r,state,action,index=0,selected=0){
  const s=structuredClone(checkState(r,state))
  if(!whole(index,0,8)||!whole(selected,0,r.crops.length-1))throw Error('Invalid selection')
  const p=s.plots[index],c=r.crops[selected]
  switch(action){
    case 'plot':
      if(!p){
        if(s.xp<c.unlock||s.coins<c.price)throw Error('Seed locked or insufficient coins.')
        s.coins-=c.price
        s.plots[index]={crop:selected,age:0,limit:c.days,water:false,fed:false}
        s.message='Planted '+c.name
      }else if(p.age===p.limit){
        const crop=r.crops[p.crop],rare=roll(s,crop.rare),yieldCount=crop.count*(rare?2:1)
        s.stock[p.crop]+=yieldCount;s.xp+=crop.xp
        s.message=(rare?'Rare harvest! ':'Harvested ')+yieldCount+' '+crop.name+' · +'+crop.xp+' XP'
        s.plots[index]=crop.regrow?{crop:p.crop,age:0,limit:crop.regrow,water:false,fed:false}:null
      }else{
        p.water=true;s.message='Watered plot '+(index+1)
      }
      break
    case 'feed':
      if(!p||p.fed||p.age===p.limit||s.coins<r.fertilizer)throw Error('Cannot fertilize that plot.')
      s.coins-=r.fertilizer;p.fed=true;s.message='Next wet day adds an extra growth stage.'
      break
    case 'sell':{
      if(!s.stock[selected])throw Error('No produce to sell.')
      const price=value(r,s,selected)
      s.coins+=price;s.stock[selected]--;s.sold[selected]++;s.message='Sold '+c.name+' for '+price+' coins'
      break
    }
    case 'day':
      if(s.day===10000)throw Error('Day limit reached. Restart the preview.')
      for(const plant of s.plots)if(plant&&(s.wet||plant.water)){
        plant.age=Math.min(plant.limit,plant.age+(plant.fed?2:1));plant.water=false;plant.fed=false
      }
      s.day++;s.sold.fill(0);s.wet=roll(s,r.rain)
      s.message=s.wet?'Rain waters every plot today.':'Clear weather. Water each plant to grow overnight.'
      break
    default:throw Error('Unknown action')
  }
  return checkState(r,s)
}

export function mount({root,project,save,esc,download}){
  let r,s,selected=0,undo=[],redo=[],error=''
  try{r=validateRules(structuredClone(project.garden?.rules??gardenTemplate()))}
  catch(e){root.textContent=e.message;return}
  try{s=checkState(r,structuredClone(project.garden?.state??start(r)))}
  catch(e){s=start(r);error=e.message+'. Starting a fresh preview.'}
  const button=(op,label,disabled=false)=>'<button data-farm="'+op+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>'
  const fields=(rules,obj)=>Object.entries(rules).map(([k,[label,min,max]])=>
    `<label>${label}<input name="${k}" type="number" min="${min}" max="${max}" required value="${obj[k]}"></label>`).join('')
  function show(){
    const c=r.crops[selected]
    const shop=r.crops.map((item,i)=>`<div class="gcrop" aria-current="${i===selected}">
      ${button('pick:'+i,item.name+' · '+item.price)}
      <small>${item.unlock>s.xp?'Needs '+item.unlock+' XP':item.days+' days · '+item.count+' yield'} · ${s.stock[i]} stored</small>
      ${button('sell:'+i,'Sell 1 · +'+value(r,s,i),!s.stock[i])}</div>`).join('')
    const plots=s.plots.map((p,i)=>{
      if(!p)return '<div class="gplot">'+button('plot:'+i,'+ Plant '+c.name,c.unlock>s.xp||s.coins<c.price)+'</div>'
      const ready=p.age===p.limit
      return `<div class="gplot"><b>${esc(r.crops[p.crop].name)}</b>
       <progress value="${p.age}" max="${p.limit}"></progress><small>${p.age}/${p.limit} days${p.fed?' · Fed':''}</small>
       ${button('plot:'+i,ready?'Harvest':p.water||s.wet?'Watered':'Water',!ready&&(p.water||s.wet))}
       ${ready?'':button('feed:'+i,'Feed · '+r.fertilizer,p.fed||s.coins<r.fertilizer)}</div>`
    }).join('')
    root.innerHTML=`<section class="lggarden">
      <div class="grow"><strong>Garden lab</strong>${button('undo','Undo',!undo.length)}${button('redo','Redo',!redo.length)}
      ${button('reset','Reset preview')}${button('export','Export rules')}${button('save','Save garden')}
      <label>Import rules <input type="file" accept=".json"></label></div>
      <div class="grow"><b>Day ${s.day} · ${s.wet?'Rain':'Clear'}</b><b>${s.coins} coins</b><b>${s.xp} XP</b>${button('day','Next day →')}</div>
      <div role="status">${esc(error||s.message)} ${project.garden?'':'Example • first action saves to this project.'}</div>
      <div class="gcols"><section class="glass"><b>Seed shop</b>${shop}
      <p>Planting buys a seed. Selling reduces the current crop’s price until tomorrow.</p></section>
      <div class="gplots">${plots}</div>
      <form class="glass"><b>Balance · ${esc(c.name)}</b>
      <label>Crop name<input required maxlength="32" name="name" value="${esc(c.name)}"></label>
      <div class="gfields">${fields(cropRules,c)}</div>
      <details><summary>Weather & economy</summary><div class="gfields">${fields(settings,r)}</div></details>
      <button class="primary" type="submit">Apply & restart preview</button>
      ${button('add','+ Crop',r.crops.length>=12)}${button('remove','Remove crop',r.crops.length===1)}
      <small>Apply changes before switching crops. Rule changes restart the simulation.</small></form></div></section>`
    const panel=root.querySelector('.lggarden')
    panel.onclick=e=>{
      const b=e.target.closest('[data-farm]')
      if(!b)return
      e.preventDefault()
      const [op,index]=b.dataset.farm.split(':'),i=Number(index)
      try{
        if(op==='pick'){selected=i;error='';show();return}
        if(op==='export')return download('garden-rules.json',JSON.stringify(r,null,2))
        if(op==='save')return persist()
        if(op==='undo'||op==='redo'){
          const [from,to]=op==='undo'?[undo,redo]:[redo,undo]
          to.push({r,s,selected});({r,s,selected}=from.pop());return persist()
        }
        if(op==='add'||op==='remove'){
          const next=structuredClone(r)
          if(op==='add'){
            let k=1;while(next.crops.some(a=>a.name.toLowerCase()==='crop '+k))k++
            next.crops.push({...c,name:'Crop '+k})
          }else next.crops.splice(selected,1)
          return restart(next,op==='add'?next.crops.length-1:0)
        }
        if(op==='reset')return restart(r,selected)
        update(r,step(r,s,op,op==='sell'?0:i,op==='sell'?i:selected),selected)
      }catch(err){warn(err)}
    }
    panel.querySelector('form').onsubmit=e=>{
      e.preventDefault()
      const form=new FormData(e.target),next=structuredClone(r)
      next.crops[selected].name=form.get('name').trim()
      for(const k in cropRules)next.crops[selected][k]=Number(form.get(k))
      for(const k in settings)next[k]=Number(form.get(k))
      try{restart(next,selected)}catch(err){warn(err)}
    }
    panel.querySelector('input[type=file]').onchange=async e=>{
      const file=e.target.files[0];e.target.value=''
      if(!file)return
      try{
        if(file.size>65536)throw Error('64 KB import limit')
        const next=JSON.parse(await file.text())
        if(panel.isConnected)restart(next,0)
      }catch(err){if(panel.isConnected)warn(err)}
    }
  }
  function warn(err){root.querySelector('[role=status]').textContent=err.message}
  function persist(){
    project.garden=structuredClone({rules:r,state:s});save();error='';show()
  }
  function update(next,state,index){
    undo.push({r,s,selected});if(undo.length>60)undo.shift();redo=[]
    r=next;s=state;selected=index;persist()
  }
  function restart(next,index){
    validateRules(next)
    if(confirm('Apply these rules and restart the garden preview?'))update(next,start(next),index)
  }
  show()
}
