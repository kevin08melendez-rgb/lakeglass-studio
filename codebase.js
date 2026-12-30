// File objects stay in this view. No writes, drag-in directories, code execution or script evaluation.
const MAX_FILE=524288,MAX_TOTAL=4194304,MAX_FILES=64
const declared=new Set(['minecraft_version','minecraft_version_range','mc_version','java_version','fabric_version','fabric_api_version','loader_version','loader_version_range','neo_version','neoforge_version','forge_version','mod_id','mod_version','yarn_mappings','mapping_channel','mapping_version'])
export function accepted(name){
 return typeof name==='string'&&name.length<=180&&!/[/\\\x00-\x1f]/.test(name)&&
  (/^(gradle\.properties|(?:neoforge\.)?mods\.toml)$/i.test(name)||/^[\w$ -][\w$. -]*\.(?:java|kt|kts|gradle|json|mcmeta|log|md|txt)$/i.test(name))&&
  !/(?:credential|password|secret|access[-_]?token|private[-_]?key|authlib|launcher_accounts|client[-_]?id)/i.test(name)
}
const clean=text=>text.replace(/\r\n?/g,'\n')
export function inspectFile(name,raw){
 if(!accepted(name)||typeof raw!=='string'||raw.length>MAX_FILE||raw.includes('\0'))throw Error('Unsupported name, binary data or oversized text')
 const text=clean(raw),lines=text.split('\n'),details=[]
 const note=(label,value)=>{if(details.length<100&&typeof value==='string'&&value.trim())details.push(label+' · '+value.trim().slice(0,180))}
 if(name==='fabric.mod.json'){
  const m=JSON.parse(text)
  if(m?.schemaVersion!==1||typeof m.id!=='string'||typeof m.version!=='string')throw Error('Unsupported Fabric manifest')
  note('Fabric',m.id+' '+m.version)
  note('Environment',m.environment??'*')
  for(const [id,v] of Object.entries(m.depends??{}))note('Requires '+id.slice(0,80),Array.isArray(v)?v.join(' or '):v)
 }else if(name==='mods.toml'||name==='neoforge.mods.toml'){
  note('Descriptor',name==='mods.toml'?'Forge-style TOML':'NeoForge TOML')
  let section='header',dependency
  for(const rawLine of lines){
   const line=rawLine.trim()
   if(line.includes('"""')||line.includes("'''")){note('Review manually','Stopped at multiline TOML string');break}
   if(line.startsWith('[')){
    section=line==='[[mods]]'?'mod':line.startsWith('[[dependencies.')?'dependency':'other'
    dependency='';continue
   }
   const m=/^(modId|version|modLoader|loaderVersion|versionRange)\s*=\s*(["'])([^"']+)\2\s*(?:#.*)?$/.exec(line)
   if(!m)continue
   const [,key,,value]=m
   if(section==='header'&&['modLoader','loaderVersion'].includes(key))note(key,value)
   if(section==='mod'&&['modId','version'].includes(key))note(key,value)
   if(section==='dependency'){
    if(key==='modId'){dependency=value;note('Requires or references',value)}
    if(key==='versionRange')note((dependency||'Dependency')+' range',value)
   }
  }
 }else if(name==='gradle.properties'){
  for(const line of lines){
   const m=/^\s*([\w]+)\s*[=:]\s*(\S+)\s*$/.exec(line)
   if(m&&declared.has(m[1]))note(m[1],m[2])
  }
 }else if(/\.(?:gradle|kts)$/.test(name)){
  for(const line of lines){
   if(/^\s*(?:\/\/|\/\*|\*)/.test(line))continue
   const coord=/['"]((?:com\.mojang:minecraft|net\.fabricmc:(?:fabric-loader|yarn)|net\.minecraftforge:forge|net\.neoforged:neoforge):[^\s'"]+)['"]/.exec(line)
   if(coord)note('Coordinate',coord[1])
   const target=/(?:JavaLanguageVersion\.of\(\s*|JavaVersion\.VERSION_|options\.release(?:\.set\(|\s*=\s*))(\d+)/.exec(line)
   if(target)note('Java target hint',target[1])
   if(/officialMojangMappings\(\)/.test(line))note('Mapping hint','Mojang official')
   const plugin=/^\s*id\s*\(?\s*['"]([\w.-]+)['"]/.exec(line)
   if(plugin)note('Plugin',plugin[1])
  }
 }else if(/\.(java|kt)$/.test(name)){
  for(const line of lines){
   const pkg=/^\s*package\s+([\w.]+)/.exec(line)
   if(pkg)note('Package',pkg[1])
   const cls=/^\s*(?:(?:public|private|protected|final|abstract|sealed|data|static)\s+)*(class|interface|record|enum|object)\s+([\w$]+)/.exec(line)
   if(cls)note(cls[1],cls[2])
   const loader=/^\s*import\s+(net\.(?:fabricmc|neoforged|minecraftforge))\./.exec(line)
   if(loader&&!details.includes('Import · '+loader[1]))note('Import',loader[1])
  }
 }
 if(lines.length>50000)throw Error('Over 50,000 lines')
 return {name,text,lines,details}
}
export function searchFiles(files,needle,exact=false){
 const hits=[]
 if(!needle)return hits
 const q=exact?needle:needle.toLowerCase()
 for(let f=0;f<files.length;f++){
  const lines=files[f].lines
  for(let i=0;i<lines.length;i++){
   const at=(exact?lines[i]:lines[i].toLowerCase()).indexOf(q)
   if(at<0)continue
   hits.push({file:f,line:i+1,excerpt:lines[i].slice(Math.max(0,at-22),at+74)})
   if(hits.length===100)return hits
  }
 }
 return hits
}
export function lineRange(lines,n){
 if(!Number.isInteger(n)||n<1||n>lines.length)throw Error('Choose a line between 1 and '+lines.length)
 let start=0
 for(let i=0;i<n-1;i++)start+=lines[i].length+1
 return [start,start+lines[n-1].length]
}
export function mount({root}){
 root.innerHTML='<section class="glass bench cbDesk"><h2>Source explorer</h2>'+
 '<p>Choose individual UTF-8 sources, manifests, Gradle files or logs. Read-only in this tab. No uploads, automatic execution or project saves. Skip credentials. Leave this view to clear the selection.</p>'+
 '<div class="row"><label>Add files<input type="file" multiple id="cbFiles" accept=".java,.kt,.kts,.gradle,.json,.mcmeta,.log,.md,.txt,.properties,.toml"></label><button id="cbClear">Clear all</button><output id="cbCount"></output></div>'+
 '<output role="status" id="cbStatus"></output>'+
 '<div class="cbPanes"><article><label>Open source<select id="cbOpen"></select></label>'+
 '<details open><summary>Declared metadata</summary><pre id="cbSummary"></pre></details>'+
 '<small>Literal hints only. Build substitutions, registry availability and compatibility require verification.</small>'+
 '<div class="row"><input id="cbQuery" type="search" maxlength="180" aria-label="Find in files" placeholder="Find in files"><label><input id="cbCase" type="checkbox"> Match case</label></div>'+
 '<output id="cbHitCount"></output><div id="cbResults"></div></article>'+
 '<article><div class="row"><label>Go to line<input id="cbLine" type="number" value="1" min="1"></label><button id="cbGo">Go</button><output id="cbPosition"></output></div>'+
 '<textarea id="cbText" aria-label="Read-only source" readonly wrap="off" spellcheck="false" rows="26"></textarea></article></div></section>'
 const $=id=>root.querySelector('#cb'+id),files=[],code=$('Text'),select=$('Open'),status=$('Status')
 let total=0,ticket=0,timeout
 function jump(n){
  try{
   const file=files[+select.value]
   if(!file)return
   const [a,b]=lineRange(file.lines,n)
   $('Line').value=n
   code.focus({preventScroll:true});code.setSelectionRange(a,b)
   code.scrollTop=Math.max(0,(n-1)*20-code.clientHeight/3)
   code.scrollLeft=0
   $('Position').textContent='Line '+n+' of '+file.lines.length
  }catch(e){$('Position').textContent=e.message}
 }
 function open(i,n){
  const f=files[i]
  select.value=i
  code.value=f?.text??''
  $('Summary').textContent=f?f.details.join('\n')||'No recognized declarations':'Select a file first'
  $('Go').disabled=$('Line').disabled=select.disabled=!f
  $('Line').max=f?.lines.length??1
  $('Line').value=n??1
  $('Position').textContent=f?f.lines.length+' lines':''
  if(n)jump(n)
 }
 function search(){
  const hits=searchFiles(files,$('Query').value,$('Case').checked)
  const box=$('Results')
  box.replaceChildren()
  $('HitCount').textContent=$('Query').value?(hits.length===100?'First 100 matches':hits.length+' matching lines'):''
  for(const hit of hits){
   const b=document.createElement('button')
   b.textContent=(hit.file+1)+' · '+files[hit.file].name+' · L'+hit.line+'\\n'+hit.excerpt
   b.onclick=()=>open(hit.file,hit.line)
   box.append(b)
  }
 }
 function refresh(i){
  select.replaceChildren(...files.map((f,j)=>new Option((j+1)+' · '+f.name,j)))
  $('Count').textContent=files.length+'/64 files · '+Math.ceil(total/1024)+'/4096 KiB'
  open(i);search()
 }
 $('Files').onchange=async e=>{
  const chosen=[...e.target.files],t=++ticket
  e.target.value=''
  if(chosen.length>MAX_FILES-files.length){status.textContent='Choose at most '+(MAX_FILES-files.length)+' more files';return}
  const skipped=[],first=files.length
  for(const f of chosen){
   try{
    if(!accepted(f.name))throw Error('Unsupported or sensitive name')
    if(f.size>MAX_FILE||total+f.size>MAX_TOTAL)throw Error('512 KiB per file and 4 MiB total')
    const raw=await f.arrayBuffer()
    if(t!==ticket)return
    const next=inspectFile(f.name,new TextDecoder('utf-8',{fatal:true}).decode(raw))
    files.push(next);total+=f.size
   }catch(error){skipped.push(f.name+' · '+error.message)}
  }
  if(t!==ticket)return
  refresh(files.length>first?first:0)
  status.textContent=skipped.slice(0,5).join(' / ')+(skipped.length>5?' / '+(skipped.length-5)+' more skipped':'')
 }
 $('Clear').onclick=()=>{ticket++;files.length=total=0;status.textContent=$('Query').value='';refresh(0)}
 $('Query').oninput=()=>{clearTimeout(timeout);timeout=setTimeout(search,140)}
 $('Case').onchange=search
 $('Go').onclick=()=>jump($('Line').valueAsNumber)
 $('Line').onkeydown=e=>{if(e.key==='Enter')$('Go').click()}
 select.onchange=()=>open(+select.value)
 refresh(0)
 return ()=>{ticket++;clearTimeout(timeout);files.length=0;code.value=''}
}
