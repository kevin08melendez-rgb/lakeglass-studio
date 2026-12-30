import {zip} from './pack.js'
// A design has one shop and one weighted pool. Preview inventory never mutates registry data.
const settings={
  cash:['Opening coins',0,1000000],seed:['Preview seed',1,4294967295],spread:['Buyback fee %',0,100],
  slope:['Scarcity % per unit',0,100],fee:['Chest cost',0,100000],empty:['Empty weight',0,10000],rolls:['Rolls per chest',1,16]
}
const columns={
  price:['Price',1,99999],stock:['Stock',0,999],weight:['Weight',0,10000],
  low:['Min',1,64],high:['Max',1,64],xp:['Trade XP',0,999],unlock:['Unlock XP',0,99999]
}
const validId=s=>typeof s==='string'&&s.length<=128&&/^[a-z0-9][a-z0-9_.-]*:[a-z0-9_][a-z0-9_.-]*(?:\/[a-z0-9_][a-z0-9_.-]*)*$/.test(s)
function fields(obj,spec){
  for(const [key,[label,min,max]] of Object.entries(spec)){
    if(!Number.isInteger(obj[key])||obj[key]<min||obj[key]>max)throw Error(label+' must be an integer from '+min+' to '+max+'.')
  }
}
export function market(){
  return {schema:'lg.economy.1',id:'harbor:chests/market',cash:80,seed:59,spread:25,slope:6,fee:8,empty:10,rolls:1,rows:[
    {id:'minecraft:kelp',price:4,stock:16,weight:65,low:1,high:3,xp:1,unlock:0},
    {id:'minecraft:clay_ball',price:11,stock:6,weight:20,low:1,high:2,xp:2,unlock:0},
    {id:'minecraft:amethyst_shard',price:45,stock:3,weight:5,low:1,high:1,xp:4,unlock:5}
  ]}
}
export function checkMarket(m){
  if(m?.schema!=='lg.economy.1'||!validId(m.id)||!Array.isArray(m.rows)||!m.rows.length||m.rows.length>64||
    Object.keys(m).length!==Object.keys(settings).length+3)throw Error('Use a namespace:path for the table and 1–64 rows.')
  fields(m,settings)
  const seen=new Set()
  for(const r of m.rows){
    if(!validId(r?.id)||Object.keys(r).length!==Object.keys(columns).length+1)throw Error('Each row needs a lowercase namespace:item ID and all numeric fields.')
    if(seen.has(r.id))throw Error('Repeated ID • '+r.id)
    seen.add(r.id);fields(r,columns)
    if(r.low>r.high)throw Error(r.id+' minimum exceeds maximum.')
  }
  if(!m.rows.some(r=>r.weight>0))throw Error('At least one item needs positive weight.')
  return m
}
const total=m=>m.rows.reduce((sum,r)=>sum+r.weight,m.empty)
export function odds(m){
  checkMarket(m)
  const sum=total(m)
  const rows=m.rows.map(r=>{
    const chance=r.weight/sum
    return {chance,any:1-(1-chance)**m.rolls,units:m.rolls*chance*(r.low+r.high)/2}
  })
  const value=rows.reduce((v,r,i)=>v+r.units*m.rows[i].price,0)
  return {rows,value,blank:(m.empty/sum)**m.rolls}
}
export function openShop(m){
  checkMarket(m)
  return {cash:m.cash,seed:m.seed,xp:0,stock:m.rows.map(r=>r.stock),bag:m.rows.map(()=>0),turn:0,day:1,log:[]}
}
export function quote(m,s,i){
  const row=m.rows[i]
  const at=stock=>Math.max(1,Math.round(row.price*Math.max(10,100+(row.stock-stock)*m.slope)/100))
  return {buy:at(s.stock[i]),sell:Math.floor(at(s.stock[i]+1)*(100-m.spread)/100)}
}
// Deterministic simulation only. One weighted pick and one size sample per roll.
function random(s){
  s.seed=(Math.imul(1664525,s.seed)+1013904223)>>>0
  return s.seed/4294967296
}
function draw(m,s){
  let pick=random(s)*total(m)-m.empty
  const size=random(s)
  if(pick<0)return -1
  for(const [i,r] of m.rows.entries()){
    pick-=r.weight
    if(pick<0){
      s.bag[i]+=r.low+Math.floor(size*(r.high-r.low+1))
      return i
    }
  }
  throw Error('Invalid weight sum')
}
export function estimate(m){
  const s=openShop(m),hits=m.rows.map(()=>0)
  let empty=0
  for(let i=0;i<1000;i++){
    const hit=draw(m,s)
    if(hit<0)empty++
    else hits[hit]++
  }
  return {hits,empty,units:s.bag}
}
export function transaction(m,s,command,i){
  if(s.turn>=10000)throw Error('Reset after 10,000 preview actions.')
  const n=structuredClone(s)
  let message
  if(command==='chest'){
    if(s.cash<m.fee)throw Error('Not enough coins for a chest.')
    n.cash-=m.fee
    for(let k=0;k<m.rolls;k++)draw(m,n)
    const rewards=m.rows.flatMap((r,j)=>n.bag[j]>s.bag[j]?[(n.bag[j]-s.bag[j])+' × '+r.id]:[])
    message='Chest −'+m.fee+' · '+(rewards.join(', ')||'Empty')
  }else if(command==='day'){
    n.day++
    n.stock=m.rows.map(r=>r.stock)
    message='Day '+n.day+' · Opening stock restored'
  }else{
    if(!Number.isInteger(i)||!m.rows[i]||!['buy','sell'].includes(command))throw Error('Unknown trade')
    const row=m.rows[i],cost=quote(m,s,i)
    if(s.xp<row.unlock)throw Error('Reach '+row.unlock+' XP to trade '+row.id)
    if(command==='buy'){
      if(!s.stock[i])throw Error('Out of stock.')
      if(s.cash<cost.buy)throw Error('Insufficient coins.')
      n.stock[i]--;n.bag[i]++;n.cash-=cost.buy
      message='Bought '+row.id+' · −'+cost.buy
    }else{
      if(!s.bag[i])throw Error('Nothing to sell.')
      n.stock[i]++;n.bag[i]--;n.cash+=cost.sell
      message='Sold '+row.id+' · +'+cost.sell
    }
    n.xp+=row.xp
  }
  n.turn++
  n.log=[message,...s.log].slice(0,8)
  return n
}
export function lootPack(m,version){
  checkMarket(m)
  if(version!=='26.3')throw Error('Only Minecraft 26.3 was inspected.')
  const [ns,path]=m.id.split(':')
  const entries=m.rows.filter(r=>r.weight>0).map(r=>{
    const item={type:'minecraft:item',name:r.id,weight:r.weight}
    if(r.high>1)item.modifier={type:'minecraft:set_count',count:r.low===r.high?r.low:{type:'minecraft:uniform',min:r.low,max:r.high}}
    return item
  })
  if(m.empty)entries.push({type:'minecraft:empty',weight:m.empty})
  return [
    ['pack.mcmeta',JSON.stringify({pack:{description:'Lakeglass chest pool',min_format:121,max_format:121}})],
    ['data/'+ns+'/loot_table/'+path+'.json',JSON.stringify({type:'minecraft:chest',pools:[{rolls:m.rolls,entries}]},null,2)]
  ]
}

export function mount({root,project,save,download,esc,toast}){
  const $=s=>root.querySelector(s)
  let m,s,active=true,sample=null
  try{m=checkMarket(structuredClone(project.economyLab??market()))}
  catch(e){root.textContent=e.message+' Restore a trusted backup.';return}
  const undo=[],redo=[]
  const items=new Map((Array.isArray(project.contentCatalog?.entries)?project.contentCatalog.entries:[]).filter(r=>validId(r?.identifier)).map(r=>[r.identifier,r]))
  const btn=(id,text,disabled=false)=>'<button id="econ'+id+'" '+(disabled?'disabled':'')+'>'+text+'</button>'
  const number=(spec,key,data)=>'<input type="number" aria-label="'+spec[key][0]+'" min="'+spec[key][1]+'" max="'+spec[key][2]+'" data-econ="'+key+'" value="'+data[key]+'">'
  const pct=v=>(100*v).toFixed(2)+'%'
  function show(){
    s=openShop(m);sample=null
    root.innerHTML=`<section class="econLab">
      <header class="econRow"><h2>Economy & loot</h2>
        ${btn('Undo','Undo',!undo.length)}${btn('Redo','Redo',!redo.length)}
        ${btn('Import','Import')}${btn('Export','Export JSON')}${btn('Save','Save design')}${btn('Pack','Loot ZIP')}
        <input type="file" accept=".json" id="econFile" hidden>
      </header>
      <article class="glass"><div class="econRow"><h3>Market rules</h3>
        <label>Loot table ID<input data-econ="id" maxlength="128" value="${esc(m.id)}"></label>
        <small id="econStatus" role="status">${project.economyLab?'Edits save and reset the simulation.':'Example · Save design or edit a value to keep these rules.'}</small>
      </div>
      <div class="econSettings">${Object.keys(settings).map(k=>'<label>'+settings[k][0]+number(settings,k,m)+'</label>').join('')}</div>
      <div class="econRow"><label>Catalog or external ID<input id="econId" list="econIds" placeholder="namespace:item" maxlength="128"></label>
        <datalist id="econIds">${[...items].map(([id,r])=>'<option value="'+esc(id)+'">'+esc(r.name)+'</option>').join('')}</datalist>
        ${btn('Add','+ Item',m.rows.length>=64)}<label>Filter<input type="search" id="econFilter" placeholder="Name or ID"></label>
      </div>
      <div class="econScroll"><table><thead><tr><th>Registry ID</th>${Object.values(columns).map(([name])=>'<th>'+name+'</th>').join('')}<th>Remove</th></tr></thead>
      <tbody>${m.rows.map((r,i)=>'<tr data-eindex="'+i+'"><td><input aria-label="Item ID" data-econ="id" list="econIds" maxlength="128" value="'+esc(r.id)+'"><small></small></td>'+
        Object.keys(columns).map(k=>'<td>'+number(columns,k,r)+'</td>').join('')+
        '<td><button title="Remove item" data-delete-row="'+i+'" '+(m.rows.length===1?'disabled':'')+'>×</button></td></tr>').join('')}</tbody></table></div>
      <small>Weight zero keeps an item shop-only. Empty weight competes per roll. XP gates apply only to trades. The 26.3 ZIP provides a chest table only. Check item availability in a test profile.</small></article>
      <article class="glass"><div class="econRow"><h3>Drop analysis</h3>${btn('Sample','Sample 1,000 rolls')}</div>
      <p id="econStats"></p><div id="econOdds" class="econScroll"></div></article>
      <article class="glass"><div class="econRow"><h3>Shop preview</h3>${btn('Roll','Open chest')}${btn('Day','Restock')}${btn('Reset','Reset preview')}</div>
      <strong id="econWallet"></strong><div class="econScroll" id="econShop"></div>
      <ol id="econHistory"></ol>
      <small>Each transaction trades one unit. Buying reduces stock and raises the next price. Selling uses the price after restocking that unit, less the fee. The wallet and random sequence are temporary.</small></article>
    </section>`
    refresh()
  }
  function filter(){
    const q=$('#econFilter').value.trim().toLowerCase()
    for(const tr of root.querySelectorAll('tr[data-eindex]')){
      const r=m.rows[+tr.dataset.eindex],entry=items.get(r.id)
      tr.hidden=!(r.id+' '+(entry?.name??'')).toLowerCase().includes(q)
      tr.querySelector('small').textContent=entry?entry.name+' · '+entry.rarity:'External ID · unverified'
    }
  }
  function results(){
    const data=odds(m)
    $('#econStats').textContent='Empty chest '+pct(data.blank)+' · Expected value at base prices '+data.value.toFixed(2)+' coins · After cost '+(data.value-m.fee).toFixed(2)+(sample?' · '+sample.empty+' empty rolls':'')
    $('#econOdds').innerHTML='<table><thead><tr><th>Item</th><th>Per roll</th><th>At least one per chest</th><th>Units / chest</th><th>Sample hits</th></tr></thead><tbody>'+
      m.rows.map((r,i)=>'<tr><td>'+esc(r.id)+'</td><td><meter min="0" max="1" value="'+data.rows[i].chance+'"></meter> '+pct(data.rows[i].chance)+'</td><td>'+pct(data.rows[i].any)+'</td><td>'+data.rows[i].units.toFixed(3)+'</td><td>'+(sample?sample.hits[i]:'—')+'</td></tr>').join('')+'</tbody></table>'
  }
  function wallet(){
    $('#econWallet').textContent='Day '+s.day+' · '+s.cash.toLocaleString()+' coins · '+s.xp+' XP · '+s.turn+' actions'
    $('#econShop').innerHTML='<table><thead><tr><th>Item</th><th>Stock</th><th>Bag</th><th>Buy</th><th>Sell</th></tr></thead><tbody>'+
      m.rows.map((r,i)=>{
        const cost=quote(m,s,i)
        const trade=(op,disabled)=>'<button data-eop="'+op+'" data-eline="'+i+'" '+(disabled?'disabled':'')+'>'+op+' '+cost[op]+'</button>'
        return '<tr><td>'+esc(r.id)+'</td><td>'+s.stock[i]+'</td><td>'+s.bag[i]+'</td>'+
          (s.xp<r.unlock?'<td colspan="2">Requires '+r.unlock+' XP</td>':'<td>'+trade('buy',!s.stock[i]||s.cash<cost.buy)+'</td><td>'+trade('sell',!s.bag[i])+'</td>')+'</tr>'
      }).join('')+'</tbody></table>'
    $('#econHistory').innerHTML=s.log.map(v=>'<li>'+esc(v)+'</li>').join('')
  }
  function refresh(){
    $('#econUndo').disabled=!undo.length;$('#econRedo').disabled=!redo.length
    filter();results();wallet()
  }
  function store(){project.economyLab=structuredClone(m);save()}
  function commit(next,inline=false){
    checkMarket(next)
    undo.push(m);if(undo.length>40)undo.shift()
    redo.length=0;m=next;store()
    if(inline){s=openShop(m);sample=null;refresh();$('#econStatus').textContent='Updated · Simulation reset.'}
    else show()
  }
  function restore(src,dst){
    if(!src.length)return
    dst.push(m);m=src.pop();store();show()
  }
  function error(e){toast(e.message);$('#econStatus').textContent=e.message}
  root.oninput=e=>{if(e.target.id==='econFilter')filter()}
  root.onchange=async e=>{
    const input=e.target
    if(input.id==='econFile'){
      const file=input.files[0];input.value=''
      if(!file)return
      const before=m
      try{
        if(file.size>65536)throw Error('Maximum import size is 64 KiB.')
        const next=checkMarket(JSON.parse(await file.text()))
        if(active&&m===before&&confirm('Replace this market design?'))commit(next)
      }catch(err){if(active)error(err)}
      return
    }
    const key=input.dataset.econ
    if(!key)return
    const next=structuredClone(m)
    const row=input.closest('tr'),obj=row?next.rows[+row.dataset.eindex]:next
    const old=obj[key]
    obj[key]=key==='id'?input.value.trim():input.valueAsNumber
    try{commit(next,true);input.value=obj[key]}catch(err){input.value=old;error(err)}
  }
  root.onclick=e=>{
    const b=e.target.closest('button')
    if(!b||b.disabled)return
    try{
      if(b.dataset.eop){s=transaction(m,s,b.dataset.eop,+b.dataset.eline);wallet();return}
      if(b.dataset.deleteRow!==undefined){
        const next=structuredClone(m)
        if(confirm('Remove '+m.rows[+b.dataset.deleteRow].id+' from the market?')){
          next.rows.splice(+b.dataset.deleteRow,1);commit(next)
        }
        return
      }
      switch(b.id){
        case 'econSample':sample=estimate(m);results();return
        case 'econRoll':s=transaction(m,s,'chest');wallet();return
        case 'econDay':s=transaction(m,s,'day');wallet();return
        case 'econReset':s=openShop(m);wallet();return
        case 'econUndo':restore(undo,redo);return
        case 'econRedo':restore(redo,undo);return
        case 'econSave':store();$('#econStatus').textContent='Stored in project.';return
        case 'econExport':download('market.lg.json',JSON.stringify(checkMarket(m),null,2));return
        case 'econPack':download('lakeglass-loot.zip',zip(lootPack(m,project.version)));return
        case 'econImport':$('#econFile').click();return
        case 'econAdd':{
          const next=structuredClone(m)
          next.rows.push({id:$('#econId').value.trim(),price:5,stock:8,weight:1,low:1,high:1,xp:1,unlock:0})
          commit(next);return
        }
      }
    }catch(err){error(err)}
  }
  show()
  return ()=>{active=false;root.onclick=root.onchange=root.oninput=null}
}
