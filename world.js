// Bounded design grid. One record per column. No access to installed worlds.
const palette=[
  ['Meadow','#7ac891','#427e5e','#345e50'],
  ['Sand','#eccd87','#aa8754','#866639'],
  ['Slate','#8fa7c1','#546c85','#384764'],
  ['Snow','#e1ffff','#8ac1d5','#6393b4'],
  ['Clay','#da937b','#a45b4c','#79403a'],
  ['Pine','#329785','#266758','#214946']
]
export function grid(size=24){
  if(![12,24,32,48].includes(size))throw Error('Choose 12, 24, 32 or 48 columns')
  return {schema:'lg.terrain.1',size,heights:Array(size*size).fill(2),materials:Array(size*size).fill(0)}
}
export function decode(source){
  if(source?.schema!=='lg.terrain.1')throw Error('Expected Lakeglass terrain JSON')
  const {size,heights,materials}=source
  if(!Number.isInteger(size))throw Error('Invalid grid dimensions')
  const d=grid(size)
  for(const [cells,limit] of [[heights,16],[materials,palette.length-1]]){
    if(!Array.isArray(cells)||cells.length!==size*size||!Array.from(cells).every(v=>Number.isInteger(v)&&v>=0&&v<=limit))
      throw Error('Invalid grid values')
  }
  return {...d,heights:[...heights],materials:[...materials]}
}
export function stamp(d,x,y,brush,radius,value,material){
  const n=d.size,snapshot=brush==='Smooth'?d.heights.slice():null
  for(let z=Math.max(0,y-radius);z<=Math.min(y+radius,n-1);z++){
    for(let u=Math.max(0,x-radius);u<=Math.min(x+radius,n-1);u++){
      if((u-x)**2+(z-y)**2>radius**2)continue
      const i=z*n+u,h=d.heights[i]
      if(brush==='Paint')d.materials[i]=material
      if(brush==='Raise')d.heights[i]=Math.min(16,h+1)
      if(brush==='Lower')d.heights[i]=Math.max(0,h-1)
      if(brush==='Level')d.heights[i]=value
      if(brush==='Smooth'){
        const values=[snapshot[i]]
        if(u>0)values.push(snapshot[i-1])
        if(u<n-1)values.push(snapshot[i+1])
        if(z>0)values.push(snapshot[i-n])
        if(z<n-1)values.push(snapshot[i+n])
        d.heights[i]=Math.round(values.reduce((a,b)=>a+b,0)/values.length)
      }
    }
  }
}
export function hills(d,seed){
  const n=d.size
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const u=x/n*6,v=z/n*6
    const h=Math.round(6+3*Math.cos(u+seed)*Math.sin(v+seed*1.7)+2*Math.sin(2*u-v+seed*.5)+Math.cos(3*v+u))
    d.heights[z*n+x]=h
    d.materials[z*n+x]=h>=10?3:h>=8?2:h<4?1:0
  }
}
function renderMap(ctx,d){
  const s=ctx.canvas.width/d.size
  for(let i=0;i<d.heights.length;i++){
    const x=(i%d.size)*s,y=Math.floor(i/d.size)*s,h=d.heights[i]
    ctx.fillStyle=h?palette[d.materials[i]][1]:'#132838'
    ctx.fillRect(x,y,s,s)
    ctx.fillStyle='rgba(0,15,38,'+(16-h)*.028+')'
    ctx.fillRect(x,y,s,s)
    ctx.strokeStyle='#07283e40';ctx.strokeRect(x,y,s,s)
  }
}
function renderIso(ctx,d){
  const n=d.size,w=ctx.canvas.width,h=ctx.canvas.height,s=Math.min(w/(2*n+2),h/(n+18))
  ctx.clearRect(0,0,w,h)
  function face(color,x,y,a,b,c,e){
    ctx.fillStyle=color
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+a,y+b)
    ctx.lineTo(x+a+c,y+b+e);ctx.lineTo(x+c,y+e);ctx.closePath()
    ctx.fill();ctx.stroke()
  }
  ctx.strokeStyle='#0d293c44';ctx.lineWidth=.8
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const i=z*n+x,v=d.heights[i],p=palette[d.materials[i]]
    const a=w/2+s*(x-z),b=(h-s*(n+16))/2+s*(16+(x+z)*.5-v)
    const right=v-(x<n-1?d.heights[i+1]:0),left=v-(z<n-1?d.heights[i+n]:0)
    if(left>0)face(p[2],a-s,b+s/2,s,s/2,0,left*s)
    if(right>0)face(p[3],a+s,b+s/2,-s,s/2,0,right*s)
    face(v?p[1]:'#243f55',a,b,s,s/2,-s,s/2)
  }
}
export function mount({root,project,save,toast,download}){
  const host=document.createElement('div')
  host.className='lgworld';root.replaceChildren(host)
  let d
  try{d=decode(project.terrainDesign??grid())}catch(e){host.textContent=e.message+'. Restore a project backup.';return}
  const undo=[],redo=[], $=s=>host.querySelector(s)
  host.innerHTML=`
    <div class="worldbar"><h2>Terrain studio</h2><button id="wu">Undo</button><button id="wr">Redo</button>
    <button id="wi">Import JSON</button><button id="wp">Height PNG</button><button class="primary" id="wo">Export JSON</button></div>
    <p>One column per tile · 0–16 blocks high · Local design only</p>
    <div class="glass panel worldbar">
      <label>Brush<select id="wb">${['Raise','Lower','Level','Smooth','Paint'].map(t=>'<option>'+t+'</option>').join('')}</select></label>
      <label>Radius<select id="wRad">${[0,1,2,3,4,5].map(t=>'<option>'+t+'</option>').join('')}</select></label>
      <label>Level height<input id="wh" type="number" min="0" max="16" value="4"></label>
      <label>Paint surface<select id="wm">${palette.map(([name],i)=>'<option value="'+i+'">'+name+'</option>').join('')}</select></label>
    </div>
    <div class="worldpair">
      <section class="glass panel"><h2>Top view</h2><canvas id="wmap" width="768" height="768" aria-label="Draw terrain here"></canvas>
      <p id="wcursor">Drag to sculpt. Right-click a tile to sample its height and surface.</p></section>
      <section class="glass panel"><h2>Isometric preview</h2><canvas id="wiso" width="1024" height="896"></canvas>
      <p id="wstats"></p></section>
    </div>
    <div class="glass panel worldbar"><label>New size<select id="wn">${[12,24,32,48].map(n=>'<option value="'+n+'">'+n+' × '+n+'</option>').join('')}</select></label>
    <button id="wflat">New flat grid</button><label>Seed<input type="number" id="wseed" min="0" max="99999" value="17"></label>
    <button id="wgen">Generate hills</button><small>Hills replace heights and surfaces on the current grid.</small></div>`
  const canvas=$('#wmap'),map=canvas.getContext('2d'),iso=$('#wiso').getContext('2d')
  $('#wn').value=d.size
  let raf=0,stroke=null,last=-1
  function render(){
    raf=0
    renderMap(map,d);renderIso(iso,d)
    $('#wu').disabled=!undo.length;$('#wr').disabled=!redo.length
    $('#wstats').textContent=d.size+' × '+d.size+' tiles · '+d.heights.reduce((a,b)=>a+b,0)+' blocks · Peak '+Math.max(...d.heights)
  }
  function request(){if(!raf)raf=requestAnimationFrame(render)}
  function commit(next){
    d=decode(next);project.terrainDesign=structuredClone(d)
    save();request()
  }
  function change(next,before=d){
    undo.push(before)
    if(undo.length>40)undo.shift()
    redo.length=0
    commit(next)
  }
  function pop(from,to){
    if(from.length&&!stroke){to.push(d);commit(from.pop())}
  }
  $('#wu').onclick=()=>pop(undo,redo)
  $('#wr').onclick=()=>pop(redo,undo)
  const bounded=(el,max)=>Math.min(max,Math.max(0,Math.round(+el.value||0)))
  function point(e){
    const r=canvas.getBoundingClientRect()
    const x=Math.floor((e.clientX-r.left)/r.width*d.size),z=Math.floor((e.clientY-r.top)/r.height*d.size)
    if(x<0||z<0||x>=d.size||z>=d.size)return
    const i=z*d.size+x
    if(stroke&&last!==i){
      const steps=last<0?1:Math.max(Math.abs(last%d.size-x),Math.abs(Math.floor(last/d.size)-z))
      for(let j=1;j<=steps;j++){
        const a=last<0?x:Math.round(x+(last%d.size-x)*(1-j/steps))
        const b=last<0?z:Math.round(z+(Math.floor(last/d.size)-z)*(1-j/steps))
        stamp(d,a,b,$('#wb').value,+$('#wRad').value,bounded($('#wh'),16),+$('#wm').value)
      }
      last=i;request()
    }
    $('#wcursor').textContent='X '+x+' · Z '+z+' · Height '+d.heights[i]+' · '+palette[d.materials[i]][0]
    return i
  }
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||stroke)return
    canvas.setPointerCapture(e.pointerId)
    stroke=structuredClone(d);last=-1;point(e)
  }
  canvas.onpointermove=e=>{if(e.isPrimary)point(e)}
  canvas.onlostpointercapture=()=>{
    if(!stroke)return
    const before=stroke;stroke=null
    if(last>=0)change(d,before)
  }
  canvas.oncontextmenu=e=>{
    e.preventDefault()
    const i=point(e)
    if(i!==undefined){$('#wh').value=d.heights[i];$('#wm').value=d.materials[i]}
  }
  $('#wflat').onclick=()=>{if(!stroke&&confirm('Replace current grid?'))change(grid(+$('#wn').value))}
  $('#wgen').onclick=()=>{
    if(stroke||!confirm('Replace current grid with hills?'))return
    const next=grid(d.size)
    hills(next,bounded($('#wseed'),99999));change(next)
  }
  $('#wo').onclick=()=>download('terrain.lg.json',JSON.stringify(decode(d)))
  $('#wi').onclick=()=>{
    const input=document.createElement('input')
    input.type='file';input.accept='.json'
    input.onchange=async()=>{
      try{
        const f=input.files[0]
        if(f.size>262144)throw Error('Maximum 256 KiB')
        const n=decode(JSON.parse(await f.text()))
        if(host.isConnected&&!stroke&&confirm('Replace current grid?'))change(n)
      }catch(e){toast(e.message)}
    }
    input.click()
  }
  $('#wp').onclick=()=>{
    const c=document.createElement('canvas')
    c.width=c.height=d.size
    const ctx=c.getContext('2d')
    d.heights.forEach((v,i)=>{
      const shade=Math.round(v*255/16)
      ctx.fillStyle='rgb('+[shade,shade,shade].join(',')+')'
      ctx.fillRect(i%d.size,Math.floor(i/d.size),1,1)
    })
    c.toBlob(blob=>blob?download('height.png',blob,'image/png'):toast('PNG export failed'))
  }
  render()
  return ()=>cancelAnimationFrame(raf)
}
