import {tools} from './editor.js'
import {java} from './logic.js'
export function validFile(name){
 return typeof name==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,100}\.(java|kt|kts|gradle|mcfunction|json|mcmeta|txt|log|md)$/.test(name)
}
export function diagnose(name,text){
 if(/\.(json|mcmeta)$/.test(name)){
  try{JSON.parse(text);return 'JSON parses successfully'}
  catch(e){return e.message}
 }
 const matches=text.split('\n').flatMap((line,i)=>/error:|exception|caused by:|\[error\]|failed to/i.test(line)?[i+1]:[])
 return matches.length?'Possible error lines • '+matches.slice(0,15).join(', '):'Text view • no compiler attached'
}
export function differences(before,after){
 const a=before.split('\n'),b=after.split('\n'),out=[]
 for(let i=0;i<Math.max(a.length,b.length)&&out.length<150;i++)
  if(a[i]!==b[i])out.push((i+1)+' − '+(a[i]??'')+'\n'+(i+1)+' + '+(b[i]??''))
 return out.join('\n')||'No changes'
}
export function mount({root,project,download,toast,esc}){
 root.innerHTML=`<section class="glass bench"><h2>Source desk</h2>
 <p>Local drafts stay in this browser. No files are executed. Keep secrets out of drafts. Download copies to keep them outside browser storage.</p>
 <article><div class="row"><input type="file" aria-label="Open text copy" accept=".java,.kt,.kts,.gradle,.mcfunction,.json,.mcmeta,.log,.txt,.md"><button id="blank">New draft</button><button id="generated">View graph Java</button></div>
 <div class="row"><label>Local drafts<select id="draftList"></select></label><button id="loadDraft">Open</button><label>File name<input id="sourceName" value="draft.json" maxlength="112"></label></div>
 <div class="row"><input id="needle" placeholder="Find exact text"><input id="replacement" placeholder="Replace with"><button id="seek">Next</button><button id="replaceOne">Replace selection</button><button id="pretty">Format JSON</button></div>
 <textarea aria-label="Source text" rows="20" spellcheck="false" wrap="off"></textarea>
 <output></output><div class="row"><button id="remember">Save local copy</button><button id="diff">Compare by line</button><button id="sendCopy" class="primary">Download copy</button></div><pre hidden></pre></article></section>`
 const $=s=>root.querySelector(s),code=$('textarea'),name=$('#sourceName'),list=$('#draftList'),info=$('output'),report=$('pre')
 const key='lg-local-code-'+project.id
 let drafts={},base='',opened='',locked=false
 try{drafts=JSON.parse(localStorage.getItem(key)??'{}')
 if(!drafts||Array.isArray(drafts)||typeof drafts!=='object'||Object.keys(drafts).some(n=>!validFile(n)||typeof drafts[n]!=='string'))throw Error()}
 catch{drafts={};locked=true;$('#remember').disabled=true;toast('Draft storage unavailable. Use Download copy.')}
 function refresh(){
  list.innerHTML=Object.keys(drafts).sort().map(n=>'<option>'+esc(n)+'</option>').join('')
  $('#loadDraft').disabled=!list.length
 }
 function status(){
  const pos=code.value.slice(0,code.selectionStart)
  info.textContent=(code.readOnly?'Generated • read only':code.value===base?'Unchanged':'Unsaved edits')+' · Ln '+pos.split('\n').length+' · Col '+(pos.length-pos.lastIndexOf('\n'))+' · '+diagnose(name.value,code.value)
 }
 const resetTools=tools({root,code,name,open,drafts:()=>drafts,status})
 function open(n,s,generated=false,template=false){
  if(code.value!==base&&!confirm('Discard unsaved editor changes?'))return
  name.value=n;code.value=s;base=template?'':code.value;opened=n
  name.readOnly=code.readOnly=generated
  $('#remember').disabled=locked||generated
  $('#replaceOne').disabled=$('#pretty').disabled=generated
  report.hidden=true;resetTools();status();return true
 }
 refresh();open('draft.json','{}')
 code.oninput=code.onkeyup=code.onclick=name.oninput=status
 $('#blank').onclick=()=>open('draft.java','')
 $('#loadDraft').onclick=()=>open(list.value,drafts[list.value])
 $('#generated').onclick=()=>{
  try{
   if(!project.gameGraph)throw Error('Save a graph in Gameplay graphs first')
   open('LakeglassGraph.java',java(project.gameGraph),true)
  }catch(e){toast(e.message)}
 }
 $('input[type=file]').onchange=async e=>{
  const f=e.target.files[0];if(!f)return
  e.target.value=''
  try{
   if(!validFile(f.name)||f.size>524288)throw Error('Use a supported file name up to 512 KiB')
   const s=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
   if(root.isConnected)open(f.name,s)
  }catch(err){toast(err.message)}
 }
 $('#remember').onclick=()=>{
  if(!validFile(name.value)||code.value.length>524288)return toast('Use a valid file name and up to 512K characters')
  if(Object.hasOwn(drafts,name.value)&&!confirm('Replace the local draft for '+name.value+'?'))return
  const next={...drafts,[name.value]:code.value}
  try{
   const old=localStorage.getItem(key)??'{}'
   if(JSON.stringify(drafts)!==old)throw Error('Drafts changed elsewhere. Download this copy first.')
   if(JSON.stringify(next).length>1000000)throw Error('Draft limit reached. Download a copy.')
   localStorage.setItem(key,JSON.stringify(next));drafts=next;refresh();list.value=name.value
   base=code.value;opened=name.value;status();toast('Saved on this device')
  }catch(e){toast(e.message)}
 }
 $('#seek').onclick=()=>{
  const q=$('#needle').value;if(!q)return
  let i=code.value.indexOf(q,code.selectionEnd)
  if(i<0)i=code.value.indexOf(q)
  if(i<0)return toast('No match')
  code.focus();code.setSelectionRange(i,i+q.length);status()
 }
 $('#replaceOne').onclick=()=>{
  if(code.selectionStart===code.selectionEnd||code.value.slice(code.selectionStart,code.selectionEnd)!==$('#needle').value)return toast('Find the text first')
  code.setRangeText($('#replacement').value,code.selectionStart,code.selectionEnd,'end');resetTools();status()
 }
 $('#pretty').onclick=()=>{
  try{code.value=JSON.stringify(JSON.parse(code.value),null,2);resetTools();status()}
  catch(e){toast(e.message)}
 }
 $('#diff').onclick=()=>{report.hidden=false;report.textContent='Compared with '+opened+' • up to 150 changed lines\n'+differences(base,code.value)}
 $('#sendCopy').onclick=()=>{
  if(!validFile(name.value))return toast('Enter a supported file name')
  download(name.value,code.value,'text/plain;charset=utf-8')
 }
 function guard(e){
  if(code.value!==base){e.preventDefault();e.returnValue=true}
 }
 function protect(e){
  if(code.value===base||root.contains(e.target)||e.target.closest('#lgAsk,#lgAskBox,#commands,[data-ask-command]')||!e.target.closest('button'))return
  if(!confirm('Leave source desk and discard unsaved edits?')){e.preventDefault();e.stopImmediatePropagation()}
 }
 window.addEventListener('beforeunload',guard)
 document.addEventListener('click',protect,true)
 return ()=>{window.removeEventListener('beforeunload',guard);document.removeEventListener('click',protect,true)}
}
