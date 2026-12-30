export function trim(buffer,start,end,gain,fade){
 const rate=buffer.sampleRate,a=Math.floor(start*rate),b=Math.round(end*rate),n=b-a
 if(![start,end,gain,fade].every(Number.isFinite)||a<0||b>buffer.length||n<1||gain<0||gain>2||fade<0||n>12000000)throw Error('Check the trim range and gain')
 const samples=new Float32Array(n)
 for(let c=0;c<buffer.numberOfChannels;c++){
  const src=buffer.getChannelData(c)
  for(let i=0;i<n;i++)samples[i]+=src[i+a]/buffer.numberOfChannels
 }
 for(let i=0;i<n;i++)samples[i]=Math.max(-1,Math.min(1,samples[i]*gain*(fade?Math.min(1,i/(fade*rate),(n-1-i)/(fade*rate)):1)))
 return samples
}
export function wav(samples,rate){
 const d=new DataView(new ArrayBuffer(44+samples.length*2))
 function str(offset,text){for(let i=0;i<text.length;i++)d.setUint8(offset+i,text.charCodeAt(i))}
 const u=(i,v)=>d.setUint32(i,v,true)
 str(0,'RIFF');u(4,d.byteLength-8);str(8,'WAVEfmt ');u(16,16);u(20,65537);u(24,rate);u(28,rate*2);u(32,1048578);str(36,'data');u(40,samples.length*2)
 samples.forEach((v,i)=>d.setInt16(44+i*2,Math.round(v*32767),true))
 return d.buffer
}
export function mount({root,project,save,toast,download}){
 root.innerHTML=`<section class="glass bench"><h2>Audio bench</h2><p>Local audio • mono mixdown • 16-bit WAV intermediate. For Minecraft, convert to Ogg Vorbis separately.</p>
 <label>Choose your own clip (up to 12 MiB, 120 seconds)<input type="file" accept="audio/*"></label>
 <canvas width="1000" height="200"></canvas>
 <div class="row">${['In (s)','Out (s)','Gain ×','Fade each end (s)'].map((s,i)=>'<label>'+s+'<input type="number" min="0" step="any" value="'+(i===2?1:0)+'"></label>').join('')}</div>
 <div class="row"><button>Preview</button><button>Stop</button><label><input type="checkbox"> Loop</label><button>Save settings</button><button class="primary">Export WAV</button></div>
 <output>Only edit settings are stored. Reselect the original file to resume.</output></section>`
 const [file,...inputs]=root.querySelectorAll('input'),loop=inputs.pop()
 const [play,stop,store,out]=root.querySelectorAll('button'),status=root.querySelector('output')
 const ctx=root.querySelector('canvas').getContext('2d')
 let audio,buf,source,token=0,key
 const values=()=>inputs.map(x=>x.valueAsNumber)
 function halt(){source?.stop();source=null}
 function paint(){
  halt();ctx.clearRect(0,0,1000,200)
  if(!buf)return
  const data=buf.getChannelData(0),[a,b]=values()
  ctx.fillStyle='#176586';ctx.fillRect(1000*a/buf.duration,0,1000*(b-a)/buf.duration,200)
  ctx.fillStyle='#97f6d5'
  for(let x=0;x<1000;x++){
   let amp=0
   for(let j=Math.floor(x*data.length/1000);j<(x+1)*data.length/1000;j++)amp=Math.max(amp,Math.abs(data[j]))
   ctx.fillRect(x,100-amp*95,1,1+amp*190)
  }
 }
 inputs.forEach(i=>i.onchange=paint)
 file.onchange=async()=>{
  const t=++token,f=file.files[0];buf=null;paint()
  if(!f)return
  try{
   if(f.size>12582912)throw Error('Clip exceeds 12 MiB')
   audio??=new AudioContext()
   const decoded=await audio.decodeAudioData(await f.arrayBuffer())
   if(t!==token)return
   if(decoded.duration>120)throw Error('Use a shorter clip')
   buf=decoded;key=[f.name,f.size,f.lastModified].join('|')
   const vals=project.audioCut?.key===key&&Array.isArray(project.audioCut.values)?project.audioCut.values:[0,buf.duration,1,0]
   inputs.forEach((i,j)=>i.value=vals[j]);paint()
   status.textContent=buf.sampleRate+' Hz • '+buf.duration.toFixed(3)+' seconds • reselect this file to restore saved settings'
  }catch(e){status.textContent=e.message}
 }
 stop.onclick=halt
 loop.onchange=()=>{if(source)source.loop=loop.checked}
 for(const button of [play,store,out])button.onclick=()=>{
  try{
   if(!buf)throw Error('Choose an audio clip first')
   const samples=trim(buf,...values())
   if(button===store){project.audioCut={key,values:values()};save();toast('Settings saved');return}
   if(button===out)return download('cut.wav',wav(samples,buf.sampleRate),'audio/wav')
   halt();audio.resume();source=audio.createBufferSource()
   source.buffer=audio.createBuffer(1,samples.length,buf.sampleRate);source.buffer.copyToChannel(samples,0)
   source.loop=loop.checked;source.connect(audio.destination);source.start()
  }catch(e){toast(e.message)}
 }
 return ()=>{token++;halt();audio?.close()}
}
