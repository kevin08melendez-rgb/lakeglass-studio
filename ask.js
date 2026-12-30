const kinds=['Ask a question','Fix a problem','Change a feature','Download or set up a tool','Review a project']
export function compose(kind,message,p,view,options={}){
 if(!kinds.includes(kind)||!message.trim())throw Error('Write a question or request first.')
 const parts=['Lakeglass Studio 0.11.1 · '+kind,'Current tool · '+view,'Minecraft · '+p.version]
 if(options.project)parts.push('Project · '+p.name+' ('+p.namespace+')')
 if(options.counts)parts.push('Design counts · '+[
  ['assets',p.assets],['items and blocks',p.contentCatalog?.entries],['recipes',p.recipes],['data rules',p.packRules],['story scenes',p.story?.scenes],['camera keys',p.cameraTrack?.keys]
 ].map(([label,items])=>(Array.isArray(items)?items.length:0)+' '+label).join(', '))
 parts.push('',message.trim())
 if(options.selection)parts.push('','Selected text from Source desk',options.selection.slice(0,4000))
 if(options.activity?.length)parts.push('','Recent Studio messages supplied for diagnosis',...options.activity.slice(0,4).map(([time,msg])=>'• '+time+' '+msg))
 return parts.join('\n')
}
export function attachAsk({project,notifications,view}){
 const button=document.createElement('button')
 button.id='lgAsk';button.textContent='Ask Codex';button.title='Prepare a request for this chat'
 document.querySelector('#toolFilter').after(button)
 const box=document.createElement('dialog')
 box.id='lgAskBox'
 box.innerHTML=`<div class="row"><h2>Ask Codex</h2><button id="askClose">Close</button></div>
 <p>Prepare a message for your existing Codex chat. Nothing is sent from Studio. Paste the message there to get an answer or request work.</p>
 <label>What would you like to do?<select id="askKind"></select></label>
 <textarea rows="4" id="askText" maxlength="8000" aria-label="Your request" placeholder="What would you like to know or change?"></textarea>
 <div id="askOptions"><label id="askCodeRow"><input type="checkbox" id="askCode"> Selected source text · first 4,000 characters</label><label><input type="checkbox" id="askProject"> Project name and namespace</label><label><input type="checkbox" id="askCounts"> Design counts</label><label><input type="checkbox" id="askActivity"> Last four activity messages</label></div>
 <label>Review before sharing<textarea readonly id="askPreview" rows="7"></textarea></label>
 <p>Check for private details. Attach a project backup in chat separately if the design itself is needed. Keep passwords and keys out.</p>
 <div class="row"><button class="primary" id="askCopy">Copy for chat</button><button id="askDownload">Save request</button><button id="askClear">Clear</button></div><output aria-live="polite"></output>`
 document.body.append(box)
 const $=id=>box.querySelector('#ask'+id),status=box.querySelector('output')
 for(const k of kinds)$('Kind').add(new Option(k))
 let selectedText=""
 function update(){
  status.textContent=''
  $('Text').placeholder=['What would you like to know?','What did you try, what happened and what did you expect?','Describe the change and how you want it to work.','Name the tool, its official link if known and where you want it installed.','What would you like checked?'][ $('Kind').selectedIndex ]
  const empty=!$('Text').value.trim()
  $('Copy').disabled=$('Download').disabled=empty
  $('Preview').value=empty?'':compose($('Kind').value,$('Text').value,project(),view(),{selection:$('Code').checked?selectedText:null,project:$('Project').checked,counts:$('Counts').checked,activity:$('Activity').checked?notifications:null})
 }
 box.oninput=update
 $('Close').onclick=()=>box.close()
 $('Clear').onclick=()=>{
  $('Text').value='';$('Kind').selectedIndex=0
  for(const el of box.querySelectorAll('input'))el.checked=false
  update()
 }
 $('Copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('Preview').value);status.textContent='Copied. Paste into your Codex chat.'}
  catch{$('Preview').focus();$('Preview').select();status.textContent='Use Ctrl+C or Copy to copy the selected message.'}
 }
 $('Download').onclick=()=>{
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([$('Preview').value],{type:'text/plain;charset=utf-8'}))
  link.download='lakeglass-request.txt';link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 }
 box.onclose=()=>{for(const el of box.querySelectorAll('input'))el.checked=false;$('Preview').value=''}
 let active
 return button.onclick=()=>{
  if(active!==project().id)$('Clear').click()
  const code=document.querySelector('main textarea[aria-label="Source text"]')
  selectedText=code?code.value.slice(code.selectionStart,code.selectionEnd):''
  $('CodeRow').style.display=selectedText?'block':'none'
  active=project().id
  update();box.showModal();if(!navigator.maxTouchPoints)$('Text').focus()
 }
}
