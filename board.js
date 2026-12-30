const types=['Feature','Bug','Task','Performance','Decision','Dependency']
const states=['Planned','In progress','Untested','Done']
const limits={title:120,notes:2000,next:300}
export function check(rows){
 if(!Array.isArray(rows)||rows.length>300)throw Error('Use at most 300 entries')
 const ids=new Map()
 for(const r of rows){
  if(!Number.isSafeInteger(r?.id)||r.id<1||ids.has(r.id)||!types.includes(r.type)||!states.includes(r.state))throw Error('Check the entry ID, type and status')
  for(const [k,n] of Object.entries(limits))if(typeof r[k]!=='string'||r[k].length>n)throw Error('Check '+k)
  if(!r.title.trim())throw Error('Add a title first')
  if(!Array.isArray(r.needs)||new Set(r.needs).size!==r.needs.length)throw Error('Check prerequisites')
  ids.set(r.id,r)
 }
 const done=new Set(),stack=new Set()
 function visit(id){
  if(stack.has(id))throw Error('Dependency cycle at #'+id)
  if(done.has(id))return
  const r=ids.get(id)
  if(!r)throw Error('Missing prerequisite #'+id+' • unlink it first')
  stack.add(id)
  for(const n of r.needs){
   visit(n)
   if(r.state==='Done'&&ids.get(n).state!=='Done')throw Error('Complete #'+n+' before closing #'+id)
  }
  stack.delete(id);done.add(id)
 }
 rows.forEach(r=>visit(r.id))
 return rows
}
export function overview(rows){
 check(rows)
 const finished=new Set(rows.filter(r=>r.state==='Done').map(r=>r.id))
 const blocked=rows.filter(r=>r.needs.some(id=>!finished.has(id)))
 const ready=rows.filter(r=>!finished.has(r.id)&&!blocked.includes(r))
 return {text:finished.size+' of '+rows.length+' done · '+ready.length+' ready · '+blocked.length+' blocked · '+rows.filter(r=>r.state==='Untested').length+' untested',blocked,ready}
}
// Keep project text literal in Markdown, including links and embeds.
const plain=s=>String(s).replace(/\s+/g,' ').replace(/[\\`*_{}[\]()<>#+.!|~-]/g,'\\$&')
export function markdown(p){
 const rows=p.developmentBoard??[],{text,ready,blocked}=overview(rows)
 const out=['# '+plain(p.name)+' · Project board','',plain(p.namespace)+' · Minecraft '+plain(p.version),'',text,'','## Next actions','']
 for(const r of ready)out.push('- [ ] #'+r.id+' '+plain(r.next||r.title))
 if(!ready.length)out.push('No entries ready.')
 for(const type of types){
  const group=rows.filter(r=>r.type===type)
  if(!group.length)continue
  out.push('','## '+type+' log','')
  for(const r of group){
   out.push('- ['+(r.state==='Done'?'x':' ')+'] #'+r.id+' '+plain(r.title)+' · '+r.state+(blocked.includes(r)?' · Blocked':''))
   if(r.needs.length)out.push('  - Requires '+r.needs.map(i=>'#'+i).join(', '))
   if(r.notes)out.push('  - '+plain(r.notes))
   if(r.next)out.push('  - Next · '+plain(r.next))
  }
 }
 return out.join('\n')+'\n'
}
export function mount({root,project:p,save,download,esc}){
 let rows=check(p.developmentBoard??[]),id=null,dirty=false
 const history=[]
 const opts=xs=>xs.map(x=>'<option>'+x+'</option>').join('')
 root.innerHTML=`<section class="glass bench"><h2>Project board</h2>
 <p>Record tasks, test results and decisions. Save each entry before leaving. Export the saved board as an Obsidian note.</p>
 <article><h3 id="boardSummary"></h3><progress id="boardProgress"></progress>
 <div class="row"><button id="boardNew">New entry</button><button id="boardUndo">Undo</button><button id="boardExport">Export Markdown</button></div>
 <div class="row"><label>Title<input id="boardTitle" maxlength="120" placeholder="What needs attention?"></label>
 <label>Category<select id="boardType">${opts(types)}</select></label><label>Status<select id="boardState">${opts(states)}</select></label></div>
 <label>Notes, test results or rationale<textarea rows="3" id="boardNotes" maxlength="2000" style="width:100%"></textarea></label>
 <label>Next action<input id="boardNext" maxlength="300" style="width:100%"></label>
 <details><summary>Prerequisites</summary><div id="boardNeeds" style="max-height:210px;overflow:auto"></div></details>
 <div class="row"><button id="boardSave" class="primary">Save entry</button><button id="boardDelete">Delete</button><output id="boardStatus"></output></div></article>
 <article><div class="row"><input id="boardQuery" type="search" placeholder="Filter entries" aria-label="Filter entries"><select id="boardFilter" aria-label="Filter status">${opts(['All','Ready','Blocked',...states])}</select></div>
 <div id="boardList"></div></article></section>`
 const $=k=>root.querySelector('#board'+k)
 function render(){
  const {text,blocked,ready}=overview(rows)
  $('Summary').textContent=text
  $('Progress').max=rows.length||1;$('Progress').value=rows.length-blocked.length-ready.length
  const f=$('Filter').value,q=$('Query').value.toLowerCase()
  const shown=rows.filter(r=>(f==='All'||r.state===f||(f==='Ready'&&ready.includes(r))||(f==='Blocked'&&blocked.includes(r)))&&[r.title,r.notes,r.type,r.next,'#'+r.id].join(' ').toLowerCase().includes(q))
  $('List').innerHTML=shown.map(r=>'<div class="row"><button data-board="'+r.id+'" style="white-space:normal;overflow-wrap:anywhere;text-align:left">#'+r.id+' · '+esc(r.title)+'</button><small>'+r.type+' · '+r.state+(blocked.includes(r)?' · Blocked':'')+'</small></div>').join('')||'<p>No matching entries.</p>'
  $('Undo').disabled=!history.length
 }
 function open(r){
  dirty=false;id=r?.id??null
  for(const k of ['Title','Notes','Next','Type','State'])$(k).value=r?.[k.toLowerCase()]??({Type:types[0],State:states[0]}[k]||'')
  $('Needs').innerHTML=rows.filter(x=>x.id!==id).map(x=>'<label style="display:block"><input type="checkbox" value="'+x.id+'" '+(r?.needs.includes(x.id)?'checked':'')+'> #'+x.id+' '+esc(x.title)+'</label>').join('')||'Create another entry first.'
  $('Delete').disabled=!id
  $('Status').textContent=id?'Editing #'+id:'New entry'
  render()
 }
 function commit(next,focus){
  check(next)
  history.push(rows);if(history.length>20)history.shift()
  p.developmentBoard=rows=next;save();open(focus)
 }
 const leave=()=>!dirty||confirm('Discard unsaved board edits?')
 root.oninput=e=>{
  if(e.target===$('Query')||e.target===$('Filter'))return render()
  dirty=true;$('Status').textContent='Unsaved edits'
 }
 $('List').onclick=e=>{const b=e.target.closest('[data-board]');if(b&&leave())open(rows.find(r=>r.id===+b.dataset.board))}
 $('New').onclick=()=>{if(leave())open()}
 $('Save').onclick=()=>{
  const r={id:id??Math.max(0,...rows.map(x=>x.id))+1,title:$('Title').value.trim(),notes:$('Notes').value.trim(),next:$('Next').value.trim(),state:$('State').value,type:$('Type').value,needs:Array.from($('Needs').querySelectorAll(':checked'),x=>+x.value)}
  try{commit(id?rows.map(x=>x.id===id?r:x):[...rows,r],r);$('Status').textContent='Saved #'+r.id}
  catch(e){$('Status').textContent=e.message}
 }
 $('Delete').onclick=()=>{if(confirm('Delete entry #'+id+'?'))try{commit(rows.filter(r=>r.id!==id))}catch(e){$('Status').textContent=e.message}}
 $('Undo').onclick=()=>{if(history.length&&leave()){p.developmentBoard=rows=history.pop();save();open()}}
 $('Export').onclick=()=>download('Project-board.md',markdown(p),'text/markdown;charset=utf-8')
 open()
}
