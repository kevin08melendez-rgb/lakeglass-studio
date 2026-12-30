export function inspect(m){
 if(m?.schemaVersion!==1||!/^([a-z][a-z0-9_-]{1,63})$/.test(m.id)||typeof m.id!=='string'||typeof m.version!=='string'||!m.version.trim())throw Error('Expected Fabric schema 1 with a valid mod id and version.')
 const deps=m.depends??{}
 if(typeof deps!=='object'||Array.isArray(deps)||Object.values(deps).some(v=>!(typeof v==='string'||Array.isArray(v)&&v.every(x=>typeof x==='string'))))throw Error('Invalid dependency declarations')
 return {schemaVersion:1,id:m.id,version:m.version,environment:String(m.environment??'*'),depends:deps}
}
export function dictionary(text){
 const d=JSON.parse(text)
 if(!d||typeof d!=='object'||Array.isArray(d)||Object.entries(d).some(([k,v])=>!k.trim()||typeof v!=='string'))throw Error('Expected a JSON object of translation keys and strings')
 return d
}
export function mount({root,project:p,esc,save,download,toast}){
 root.innerHTML=`<section class="glass bench"><h2>Project inspector</h2>
 <p>Read a local Fabric manifest. Only the profile shown below is saved with your design. Build scripts and source folders stay on disk.</p>
 <article><label>fabric.mod.json<input type="file" accept=".json"></label><pre></pre><div class="row"><button class="primary">Save profile</button><button>Export profile</button></div></article>
 <article><h2>Localization editor</h2><p>Edit a project copy. Repeated JSON keys use their last value. Export writes a separate download.</p>
 <div class="row"><input type="file" accept=".json"><label>Locale<input value="en_us" maxlength="16"></label></div>
 <textarea rows="12" spellcheck="false" aria-label="Translation JSON"></textarea><output></output>
 <div class="row"><button>Format</button><button>Save draft</button><button class="primary">Export JSON</button></div></article>
 <article><h2>Asset audit</h2><pre></pre></article></section>`
 const [manifest,lang,locale]=root.querySelectorAll('input')
 const [info,audit]=root.querySelectorAll('pre')
 const [store,exp,format,draft,out]=root.querySelectorAll('button')
 const code=root.querySelector('textarea'),status=root.querySelector('output')
 let current
 function show(m){
  current=null;store.disabled=exp.disabled=true
  try{
   current=inspect(m)
   const mc=current.depends.minecraft
   info.textContent='Fabric • '+current.id+' '+current.version+' • '+current.environment+'\n'+
    (mc===p.version?'Exact Minecraft declaration matches project.':'Check version constraints manually against '+p.version+'.')+
    '\nMappings unknown • no runtime compatibility test\n'+JSON.stringify(current.depends,null,2)
   store.disabled=exp.disabled=false
  }catch(e){info.textContent=e.message}
 }
 if(p.fabricProfile)show(p.fabricProfile)
 else{store.disabled=exp.disabled=true;info.textContent='No manifest selected'}
 async function read(input,fn){
  const file=input.files[0]
  if(!file)return
  try{if(file.size>512*1024)throw Error('Maximum 512 KiB');const s=await file.text();if(root.isConnected)fn(s)}
  catch(e){toast(e.message)}
 }
 manifest.onchange=()=>{store.disabled=exp.disabled=true;info.textContent='Choose a valid manifest';read(manifest,s=>show(JSON.parse(s)))}
 store.onclick=()=>{p.fabricProfile=current;save();toast('Profile saved')}
 exp.onclick=()=>download(current.id+'.profile.json',JSON.stringify(current,null,2))
 code.value=typeof p.translation?.text==='string'?p.translation.text:'{}'
 locale.value=p.translation?.locale??'en_us'
 function validate(){
  try{
   if(!/^[a-z]{2,3}_[a-z]{2,4}$/.test(locale.value))throw Error('Use a locale like en_us')
   if(code.value.length>524288)throw Error('Draft too large')
   const data=dictionary(code.value)
   status.textContent=Object.keys(data).length+' entries • assets/'+(p.fabricProfile?.id??p.namespace)+'/lang/'+locale.value+'.json'
   format.disabled=draft.disabled=out.disabled=false
   return JSON.stringify(data,null,2)
  }catch(e){status.textContent=e.message;format.disabled=draft.disabled=out.disabled=true}
 }
 code.oninput=locale.oninput=validate;validate()
 lang.onchange=()=>read(lang,s=>{dictionary(s);if(code.value!=='{}'&&!confirm('Replace current editor text?'))return;code.value=s;validate()})
 format.onclick=()=>{code.value=validate()}
 draft.onclick=()=>{p.translation={text:validate(),locale:locale.value};save();toast('Saved project copy')}
 out.onclick=()=>download(locale.value+'.json',validate())
 const names=new Set(),files=new Set(),notes=[]
 for(const a of p.assets){
  if(names.has(a.name))notes.push('Repeated name • '+a.name)
  if(files.has(a.data))notes.push('Duplicate content • '+a.name)
  names.add(a.name);files.add(a.data)
 }
 audit.textContent=p.assets.length+' project assets • '+files.size+' unique payloads\n'+notes.join('\n')
}
