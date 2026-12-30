import {decode as terrain} from './world.js'

// A bounded, block-only subset of Java structure and Sponge v3 NBT.
const VERSION=5023, LIMIT=6*1024*1024, MAX=48**3, MAX_STATES=1024
const ids=['grass_block','sand','stone','snow_block','clay','spruce_planks'].map(k=>'minecraft:'+k)
const air='minecraft:air', soil='minecraft:dirt'
const check=(ok,msg='Invalid structure data')=>{if(!ok)throw Error(msg)}
const inRange=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi
function volume(size){
 check(Array.isArray(size)&&size.length===3&&size.every(v=>inRange(v,1,48)),'Each dimension must be 1–48 blocks')
 return size[0]*size[1]*size[2]
}
function parseState(state){
 check(typeof state==='string'&&state.length<=512,'Invalid palette string')
 const m=/^([a-z0-9_.-]+:[a-z0-9_./-]+)(?:\[([a-z0-9_]+=[a-z0-9_.-]+(?:,[a-z0-9_]+=[a-z0-9_.-]+)*)\])?$/.exec(state)
 check(m,'Use a namespaced block ID with optional state properties')
 const pairs=m[2]?m[2].split(',').map(v=>v.split('=')):[]
 check(new Set(pairs.map(([k])=>k)).size===pairs.length,'Duplicate property')
 return {name:m[1],pairs}
}
export function validate(s){
 check(s?.schema==='lg.structure.1'&&s.dataVersion===VERSION,'Expected Minecraft 26.3 data version 5023')
 const n=volume(s.size)
 check(Array.isArray(s.offset)&&s.offset.length===3&&s.offset.every(v=>inRange(v,-2147483648,2147483647)),'Invalid offset')
 check(Array.isArray(s.palette)&&inRange(s.palette.length,1,MAX_STATES)&&new Set(s.palette).size===s.palette.length,'Expected 1–1024 distinct palette states')
 s.palette.forEach(parseState)
 check(Array.isArray(s.cells)&&s.cells.length===n&&s.cells.every(v=>inRange(v,-1,s.palette.length-1)),'Invalid cell count or palette index')
 return s
}
function blank(size,palette,offset=[0,0,0]){
 return {schema:'lg.structure.1',dataVersion:VERSION,size,palette,offset,cells:Array(volume(size)).fill(-1)}
}
export function fromTerrain(d){
 const {size,heights,materials}=terrain(d)
 const s=blank([size,Math.max(1,...heights),size],[air,soil,...ids])
 s.cells.fill(0)
 heights.forEach((height,col)=>{
  for(let y=0;y<height;y++)s.cells[col+y*size*size]=y===height-1?2+materials[col]:1
 })
 return s
}

// Length, nesting, tag and byte limits are checked before allocating containers.
function unpack(bytes){
 check(bytes instanceof Uint8Array&&bytes.length<=LIMIT,'Maximum uncompressed file size is 6 MiB')
 let i=0,budget=1000000
 const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
 const take=n=>{check(n>=0&&i+n<=bytes.length,'Truncated NBT');const start=i;i+=n;return start}
 const byte=()=>data.getUint8(take(1)),int=()=>data.getInt32(take(4))
 const decoder=new TextDecoder('utf-8',{fatal:true})
 function string(){
  const length=data.getUint16(take(2));check(length<=8192,'Unexpectedly long NBT string')
  return decoder.decode(bytes.subarray(take(length),i))
 }
 function value(tag,depth){
  check(depth<=16&&--budget>=0,'NBT complexity limit reached')
  if(tag===1)return data.getInt8(take(1))
  if(tag===2)return data.getInt16(take(2))
  if(tag===3)return int()
  if(tag===4)return data.getBigInt64(take(8))
  if(tag===5)return data.getFloat32(take(4))
  if(tag===6)return data.getFloat64(take(8))
  if(tag===8)return string()
  if(tag===10){
   const o=Object.create(null)
   for(let t=byte();t!==0;t=byte()){
    const k=string();check(!Object.hasOwn(o,k),'Duplicate NBT field')
    o[k]=value(t,depth+1)
   }
   return o
  }
  if(tag===7||tag===9||tag===11||tag===12){
   const kind=tag===9?byte():tag===11?3:4
   const n=int()
   if(tag===7)return bytes.subarray(take(n),i)
   check(inRange(n,0,MAX)&&n<=budget,'Excessive NBT list')
   const a=[]
   for(let j=0;j<n;j++)a.push(value(kind,depth+1))
   return a
  }
  throw Error('Unexpected NBT tag')
 }
 check(byte()===10,'Expected a Java NBT compound')
 string()
 const root=value(10,0)
 check(i===bytes.length,'Unexpected trailing bytes')
 return root
}
function noRecords(records){
 check(records===undefined||(Array.isArray(records)&&records.length===0),'Entities and block entities are unsupported')
}
function fromVanilla(r){
 check(!r.palettes&&Array.isArray(r.palette)&&r.palette.length<=MAX_STATES,'Expected one palette')
 noRecords(r.entities)
 const s=blank(r.size,r.palette.map(entry=>{
  check(typeof entry?.Name==='string'&&!entry.Name.includes('['),'Invalid block name')
  const props=Object.entries(entry.Properties??{})
  check(props.every(([k,v])=>/^[a-z0-9_]+$/.test(k)&&typeof v==='string'&&/^[a-z0-9_.-]+$/.test(v)),'Invalid block properties')
  return entry.Name+(props.length?'['+props.map(p=>p.join('=')).join(',')+']':'')
 }))
 const [w,h,l]=s.size
 check(Array.isArray(r.blocks)&&r.blocks.length<=s.cells.length,'Invalid blocks list')
 for(const block of r.blocks){
  check(block?.nbt===undefined,'Block entity payload rejected')
  check(Array.isArray(block.pos)&&block.pos.length===3&&block.pos.every((x,i)=>inRange(x,0,s.size[i]-1)),'Position outside structure')
  const [x,y,z]=block.pos,i=x+w*(z+y*l)
  check(s.cells[i]===-1&&inRange(block.state,0,s.palette.length-1),'Duplicate position or unknown block')
  s.cells[i]=block.state
 }
 return validate(s)
}
function fromSponge(r){
 check(r.Version===3&&r.Blocks&&r.Biomes===undefined,'Expected a block-only Sponge v3 schematic without biomes')
 noRecords(r.Entities);noRecords(r.Blocks.BlockEntities)
 const {Palette,Data}=r.Blocks
 check(Palette&&Data instanceof Uint8Array,'Missing schematic blocks')
 const palette=[]
 for(const [key,n] of Object.entries(Palette)){
  check(inRange(n,0,MAX_STATES-1)&&palette[n]===undefined,'Invalid Sponge palette')
  palette[n]=key
 }
 check(Object.keys(palette).length===palette.length,'Sponge indices must be contiguous')
 const s=blank([r.Width,r.Height,r.Length],palette,r.Offset)
 let i=0
 for(let c=0;c<s.cells.length;c++){
  check(i<Data.length,'Truncated schematic data')
  let n=Data[i++]
  if(n&128){
   check(i<Data.length&&inRange(Data[i],1,7),'Invalid palette varint')
   n=(n&127)+(Data[i++]<<7)
  }
  s.cells[c]=n
 }
 check(i===Data.length,'Extra schematic data')
 return validate(s)
}
export function parse(bytes){
 const root=unpack(bytes),r=root.Schematic??root
 check(r.DataVersion===VERSION,'Only 26.3 block data version 5023 is supported')
 return root.Schematic?fromSponge(r):fromVanilla(r)
}
export function encode(s,sponge=false,fill=false){
 validate(s)
 const [w,h,l]=s.size
 const bytes=new Uint8Array(LIMIT),view=new DataView(bytes.buffer)
 let i=0
 const b=n=>view.setUint8(i++,n),short=n=>{view.setInt16(i,n);i+=2},int=n=>{view.setInt32(i,n);i+=4}
 // Supported keys and state values are ASCII, identical in UTF-8 and Java modified UTF.
 const str=key=>{short(key.length);for(let j=0;j<key.length;j++)b(key.charCodeAt(j))}
 const tag=(type,key)=>{b(type);str(key)}
 const num=(key,n)=>{tag(3,key);int(n)}
 const list=(key,type,n)=>{tag(9,key);b(type);int(n)}
 const vector=(key,a)=>{list(key,3,3);a.forEach(int)}
 tag(10,'')
 if(sponge){
  const palette=s.palette.slice()
  if(s.cells.includes(-1)){
   check(fill,'Enable Fill gaps with air to convert sparse data to Sponge')
   if(!palette.includes(air))palette.push(air)
   check(palette.length<=MAX_STATES,'No room for air in palette')
  }
  tag(10,'Schematic');num('Version',3);num('DataVersion',VERSION)
  for(const [key,n] of [['Width',w],['Height',h],['Length',l]]){tag(2,key);short(n)}
  tag(11,'Offset');int(3);s.offset.forEach(int)
  tag(10,'Blocks');tag(10,'Palette');palette.forEach(num);b(0)
  const airIndex=palette.indexOf(air)
  tag(7,'Data');const count=i;int(0)
  for(const value of s.cells){
   const n=value<0?airIndex:value
   if(n>=128){b(128|(n&127));b(n>>7)}else b(n)
  }
  view.setInt32(count,i-count-4)
  b(0);b(0)
 }else{
  check(!s.offset.some(Boolean),'Vanilla structures cannot retain the Sponge offset. Reset it first.')
  num('DataVersion',VERSION);vector('size',s.size)
  list('palette',10,s.palette.length)
  for(const state of s.palette){
   const {name,pairs}=parseState(state)
   tag(8,'Name');str(name)
   if(pairs.length){
    tag(10,'Properties')
    for(const [k,v] of pairs){tag(8,k);str(v)}
    b(0)
   }
   b(0)
  }
  list('blocks',10,s.cells.reduce((n,v)=>n+Number(v>=0),0))
  s.cells.forEach((state,j)=>{
   if(state<0)return
   vector('pos',[j%w,Math.floor(j/(w*l)),Math.floor(j/w)%l])
   num('state',state);b(0)
  })
  list('entities',10,0)
 }
 b(0);return bytes.slice(0,i)
}
export async function readStructure(blob){
 check(blob.size<=LIMIT,'File exceeds 6 MiB')
 const head=new Uint8Array(await blob.slice(0,2).arrayBuffer())
 if(head[0]!==31||head[1]!==139)return parse(new Uint8Array(await blob.arrayBuffer()))
 const reader=blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
 const bytes=new Uint8Array(LIMIT)
 let n=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   check(n+value.length<=LIMIT,'Expanded input exceeds 6 MiB')
   bytes.set(value,n);n+=value.length
  }
 }finally{await reader.cancel().catch(()=>{})}
 return parse(bytes.subarray(0,n))
}
export async function compressed(s,sponge=false,fill=false){
 return new Response(new Blob([encode(s,sponge,fill)]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
}

const swatches=new Map([...ids,soil,air].map((v,i)=>[v,['#6eb980','#edcd8f','#8299ad','#edfaff','#afbbc9','#b47e47','#996349','#21405b'][i]]))
function shade(state,index){
 return swatches.get(state.split('[')[0])??('hsl('+(index*137)%360+' 48% 60%)')
}
export function mount({root,project,save,toast,download}){
 root.innerHTML='<section class="glass bench lgStructure">'+
  '<h2>Structure workshop</h2><p>Java 26.3 · Block geometry only · 48³ maximum · 6 MiB expanded</p>'+
  '<div class="row"><button id="structureTerrain">Copy saved terrain</button><label>Import NBT or Sponge v3<input type="file" id="structureFile" accept=".nbt,.schem"></label>'+
  '<button id="structureUndo">Undo</button><button id="structureRedo">Redo</button></div>'+
  '<output id="structureInfo" role="status"></output><div class="structurePair">'+
  '<article><div class="row"><label>View<select id="structureView"><option>Top surface</option><option>Layer</option></select></label>'+
  '<label>Y level<input type="range" min="0" id="structureHeight"></label><strong id="structureY"></strong></div>'+
  '<canvas width="640" height="640" id="structureCanvas" aria-label="Structure seen from above"></canvas><output id="structureCoord">X runs right, Z runs down. Choose Layer to edit cells.</output></article>'+
  '<article><h3>Block palette</h3><label>Paint with<select id="structurePalette"></select></label>'+
  '<label>Additional state<input type="text" maxlength="512" placeholder="minecraft:oak_log[axis=y]" id="structureState"></label><button id="structureAdd">Add state</button>'+
  '<p>Click a cell in Layer view to paint. Right-click to sample. A gap leaves the target cell untouched in a Java structure. Air replaces it.</p>'+
  '<button id="structureSave">Save design</button><button id="structureReset">Zero offset</button>'+
  '<label><input type="checkbox" id="structureFill"> Fill Sponge gaps with air</label>'+
  '<div class="row"><button class="primary" id="structureNbt">Java .nbt</button><button class="primary" id="structureSchem">Sponge .schem</button></div>'+
  '<small>Save or export only block data you created or may reuse. Author and custom metadata are omitted. Block availability must be checked in game.</small></article></div></section>'
 const $=id=>root.querySelector('#structure'+id)
 const info=$('Info'),height=$('Height'),palette=$('Palette'),view=$('View'),canvas=$('Canvas'),ctx=canvas.getContext('2d')
 const undo=[],redo=[]
 let s,alive=true,serial=0
 const fail=e=>{info.textContent=e.message;toast(e.message)}
 try{
  if(project.structureDesign)s=validate(structuredClone(project.structureDesign))
  else if(project.terrainDesign)s=fromTerrain(project.terrainDesign)
 }catch(e){fail(e)}
 function render(){
  for(const id of ['Nbt','Schem','Save','Add','View','Palette','State','Fill'])$(id).disabled=!s
  $('Undo').disabled=!undo.length;$('Redo').disabled=!redo.length
  $('Terrain').disabled=!project.terrainDesign
  $('Reset').disabled=!s?.offset.some(Boolean)
  height.disabled=!s||view.value!=='Layer'
  ctx.clearRect(0,0,640,640)
  if(!s){
   info.textContent='Import a structure or edit and save a patch in Terrain lab first.'
   return
  }
  const [w,h,l]=s.size
  height.max=h-1
  const layer=+height.value
  $('Y').textContent=height.disabled?'All':layer
  const previous=palette.value
  palette.replaceChildren(new Option('Gap • skip placement','-1'),...s.palette.map((name,i)=>new Option(name,i)))
  palette.value=previous!==''&&+previous<s.palette.length?previous:'0'
  const gaps=s.cells.reduce((n,v)=>n+Number(v<0),0)
  info.textContent=(project.structureDesign?'Project':'Terrain preview')+' · '+s.size.join(' × ')+' · '+s.palette.length+' states · '+gaps+' gaps · offset '+s.offset.join(', ')
  const side=640/Math.max(w,l)
  canvas.width=Math.round(w*side);canvas.height=Math.round(l*side)
  const colors=s.palette.map(shade)
  for(let i=0;i<w*l;i++){
   let y=height.disabled?h-1:layer,v=s.cells[y*w*l+i]
   if(height.disabled)while(y>0&&(v<0||s.palette[v]===air))v=s.cells[--y*w*l+i]
   ctx.fillStyle=v<0?'#0e2137':colors[v]
   ctx.globalAlpha=height.disabled?.6+.4*(y+1)/h:1
   ctx.fillRect((i%w)*side,Math.floor(i/w)*side,side-1,side-1)
  }
  ctx.globalAlpha=1
 }
 function commit(next){
  validate(next)
  if(s){undo.push(s);if(undo.length>12)undo.shift()}
  redo.length=0;s=next;persist()
 }
 function persist(){
  serial++
  project.structureDesign=s;save();render()
 }
 function restore(src,dst){if(src.length){dst.push(s);s=src.pop();persist()}}
 $('Undo').onclick=()=>restore(undo,redo)
 $('Redo').onclick=()=>restore(redo,undo)
 $('Save').onclick=()=>{persist();toast('Saved structure design')}
 $('Reset').onclick=()=>commit({...s,offset:[0,0,0]})
 height.oninput=view.onchange=render
 function replace(next){
  if(project.structureDesign&&!confirm('Replace this structure design? The source file and Terrain lab are unchanged.'))return
  view.selectedIndex=0;height.value=0;palette.value='';$('Fill').checked=false;commit(next)
 }
 $('Terrain').onclick=()=>{try{replace(fromTerrain(project.terrainDesign))}catch(e){fail(e)}}
 $('File').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  const ticket=++serial
  try{
   const next=await readStructure(file)
   if(alive&&ticket===serial)replace(next)
  }catch(error){if(alive&&ticket===serial)fail(error)}
 }
 $('Add').onclick=()=>{
  const state=$('State').value.trim()
  try{
   parseState(state)
   if(!s.palette.includes(state))commit({...s,palette:[...s.palette,state]})
   palette.value=s.palette.indexOf(state);$('State').value='';view.selectedIndex=1;render()
  }catch(e){fail(e)}
 }
 function pick(e){
  if(!s||height.disabled)return
  const [w,,l]=s.size,r=canvas.getBoundingClientRect(),x=Math.floor((e.clientX-r.left)*w/r.width),z=Math.floor((e.clientY-r.top)*l/r.height),y=+height.value
  if(!inRange(x,0,w-1)||!inRange(z,0,l-1))return
  const i=x+w*(z+y*l)
  if(e.type==='contextmenu')palette.value=s.cells[i]
  if(e.type==='click'&&+palette.value!==s.cells[i]){
   const cells=s.cells.slice();cells[i]=+palette.value;commit({...s,cells})
  }
  $('Coord').textContent=[x,y,z].join(', ')+' · '+(s.palette[s.cells[i]]??'Gap')
 }
 canvas.onclick=canvas.onpointermove=pick
 canvas.oncontextmenu=e=>{e.preventDefault();pick(e)}
 for(const key of ['Nbt','Schem'])$(key).onclick=async()=>{
  const ticket=serial
  try{
   const blob=await compressed(s,key==='Schem',$('Fill').checked)
   if(alive&&ticket===serial)download('structure.'+key.toLowerCase(),blob)
  }catch(e){if(alive)fail(e)}
 }
 height.value=0;render()
 return ()=>{alive=false}
}
