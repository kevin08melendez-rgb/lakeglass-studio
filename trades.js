import {checkMarket,openShop,quote} from './economy.js'
import {zip} from './pack.js'

export const shopDefaults={currency:'minecraft:emerald',direction:'both',cap:64,tier:0}
export function offers(project){
 const m=checkMarket(project.economyLab)
 const {currency,direction,cap,tier}={...shopDefaults,...project.tradeSettings}
 if(typeof currency!=='string'||currency.length>128||!(/^[a-z0-9][a-z0-9_.-]*:[a-z0-9_][a-z0-9_.-]*(?:\/[a-z0-9_][a-z0-9_.-]*)*$/).test(currency)||currency==='minecraft:air')throw Error('Choose a valid registered currency item.')
 if(!['buy','sell','both'].includes(direction))throw Error('Choose a trade direction.')
 if(!Number.isInteger(cap)||cap<1||cap>999||!Number.isInteger(tier)||tier<0||tier>99999)throw Error('Set stock cap from 1 to 999 and XP tier from 0 to 99999.')
 const result=[],state=openShop(m)
 const add=(buy,sell,r)=>{
  if(buy.count>64||sell.count>64)throw Error('Price exceeds 64 for '+r.id+'. Reduce the base price in Economy & loot.')
  result.push({buy,sell,maxUses:Math.min(r.stock,cap),xp:0,priceMultiplier:0,rewardExp:false})
 }
 m.rows.forEach((r,i)=>{
  if(!r.stock||r.unlock>tier)return
  if(r.id===currency||r.id==='minecraft:air')throw Error('Choose a currency distinct from the offered items and remove air.')
  const {buy,sell}=quote(m,state,i)
  const item={id:r.id,count:1}
  if(direction!=='sell')add({id:currency,count:buy},item,r)
  if(direction!=='buy'&&sell>0)add(item,{id:currency,count:sell},r)
 })
 if(!result.length)throw Error('No available offers. Check stock, tier, direction and buyback fee.')
 return result
}

export function tradeFiles(project){
 if(project.version!=='26.3')throw Error('Choose Minecraft 26.3.')
 const ns=project.namespace
 if(typeof ns!=='string'||!/^[a-z][a-z0-9_-]{1,47}$/.test(ns)||/^(minecraft|aux|prn|nul|con|lpt[1-9]|com[1-9])$/.test(ns))throw Error('Choose a unique lowercase project namespace, 2–48 characters.')
 if(!project.economyLab)throw Error('Save a design in Economy & loot first.')
 const tag='lg.'+ns+'.shop',path='data/'+ns+'/function/studio_shop/'
 const trades=offers(project)
 const nbt={Tags:[tag],NoAI:true,PersistenceRequired:true,Silent:true,CustomName:{text:'Market trader'},CustomNameVisible:true,VillagerData:{type:'minecraft:plains',profession:'minecraft:farmer',level:5},VillagerDataFinalized:true,Offers:{Recipes:trades}}
 const nearby='@e[type=minecraft:villager,tag='+tag+',distance=..16,limit=1,sort=nearest]'
 const spawn='execute if entity @s[type=minecraft:player] unless entity @e[type=minecraft:villager,tag='+tag+'] run summon minecraft:villager ~ ~ ~2 '+JSON.stringify(nbt)
 if(spawn.length>31000)throw Error('Reduce the number of trading rows or shorten IDs.')
 return [
  ['pack.mcmeta',JSON.stringify({pack:{description:'Lakeglass market · '+ns,min_format:[121,1],max_format:[121,1]}})],
  [path+'spawn.mcfunction',spawn+'\n'],
  [path+'inspect.mcfunction','execute if entity @s[type=minecraft:player] run data get entity '+nearby+' Offers\n'],
  [path+'cleanup.mcfunction','execute if entity @s[type=minecraft:player] run kill '+nearby+'\n']
 ]
}

export function mount({root,project,save,download,toast}){
 root.innerHTML=`<section class="glass bench"><h2>Merchant pack</h2><p>Turn a saved Economy &amp; loot design into a stationary Java 26.3 market trader. Each offer uses its own limited stock and the opening quote. Choose which rows to include with a fixed XP tier.</p>
 <article><div class="row"><label>Currency item<input id="tradeCurrency" maxlength="128"></label><label>Player action<select id="tradeDirection"><option value="both">Buy and sell</option><option value="buy">Buy only</option><option value="sell">Sell only</option></select></label><label>Stock cap per offer<input id="tradeCap" type="number" min="1" max="999"></label><label>XP tier at export<input id="tradeTier" type="number" min="0" max="99999"></label></div>
 <p>Check currency stack limits and item registration. Zero stock and locked rows are skipped. Zero payout hides the sell offer. Player XP, dynamic pricing and automatic restocking remain in Studio.</p>
 <div class="row"><button id="tradeSave">Save settings</button><button id="tradeZip" class="primary">Export merchant ZIP</button></div><output></output><pre id="tradePreview"></pre></article>
 <article><h3>Try in a disposable world</h3><p>Install the ZIP and reload. Stand on clear ground with space two blocks south. Spawn once and use the villager. Cleanup removes the nearest tagged trader within 16 blocks. Keep the area loaded.</p><pre id="tradeCommands"></pre></article></section>`
 const $=s=>root.querySelector('#trade'+s)
 const current={...shopDefaults,...project.tradeSettings}
 for(const k of ['Currency','Direction','Cap','Tier'])$(k).value=current[k.toLowerCase()]
 function show(){
  $('Zip').disabled=$('Save').disabled=true
  $('Commands').textContent=$('Preview').textContent=''
  const tradeSettings={currency:$('Currency').value.trim(),direction:$('Direction').value,cap:$('Cap').valueAsNumber,tier:$('Tier').valueAsNumber}
  try{
   const p={...project,tradeSettings},files=tradeFiles(p),rows=offers(p)
   const unit=r=>r.count+' × '+r.id
   $('Preview').textContent=rows.map(r=>unit(r.buy)+' → '+unit(r.sell)+'  ·  '+r.maxUses+' uses').join('\n')
   $('Commands').textContent=['spawn','inspect','cleanup'].map(x=>'/function '+p.namespace+':studio_shop/'+x).join('\n')
   $('Save').onclick=()=>{project.tradeSettings=tradeSettings;save();toast('Merchant settings saved')}
   $('Zip').onclick=()=>download(p.namespace+'-merchant.zip',zip(files))
   root.querySelector('output').textContent=rows.length+' offers · Export uses current settings. Save for future builds.'
   $('Zip').disabled=$('Save').disabled=false
  }catch(e){root.querySelector('output').textContent=e.message}
 }
 root.oninput=show;show()
}
