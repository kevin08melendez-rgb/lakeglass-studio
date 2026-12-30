import {items,guides} from './scope-data.js'
export function filterScope(group,state,q){
 const words=q.trim().toLowerCase().split(/\s+/)
 return items.filter(x=>(!group||group===x.group)&&(state==='all'||x.done===(state==='checked'))&&words.every(w=>[x.group,x.part,x.name].join(' ').toLowerCase().includes(w)))
}
export function mount({root,download,esc}){
 const n=items.filter(x=>x.done).length
 root.innerHTML=`<section class="glass bench"><h2>Studio progress & help</h2><article><h3>${n} of ${items.length} checked · ${items.length-n} open</h3>
 <progress style="width:100%" max="${items.length}" value="${n}"></progress>
 <p>This release checklist includes partial and unverified work in the open count. Entries overlap and vary in effort. Use Project board for your own tasks.</p>
 <div class="row"><select id="scopeGroup" aria-label="Area"><option value="">All areas</option></select><select id="scopeState" aria-label="Status"><option value="open">Open</option><option value="checked">Checked</option><option value="all">All</option></select>
 <input type="search" placeholder="Search features…" id="scopeQuery"><button id="scopeExport">Export list</button></div>
 <output id="scopeCount"></output><div id="scopeRows" style="max-height:36vh;overflow:auto"></div></article>
 <article><h3>Offline tool guides</h3><select id="scopeGuide" aria-label="Guide"></select><pre style="white-space:pre-wrap;overflow:auto;max-height:40vh"></pre></article></section>`
 const $=id=>root.querySelector('#scope'+id)
 for(const group of new Set(items.map(x=>x.group)))$('Group').add(new Option(group,group))
 guides.forEach((g,i)=>$('Guide').add(new Option(g.split('\n')[0].replace(/^# /,''),i)))
 function refresh(){
  const rows=filterScope($('Group').value,$('State').value,$('Query').value)
  $('Count').textContent=rows.length+' matching entries'
  const groups=new Map()
  for(const r of rows){if(!groups.has(r.group))groups.set(r.group,[]);groups.get(r.group).push(r)}
  let text=''
  $('Rows').replaceChildren()
  for(const [g,entries] of groups){
   const d=document.createElement('details')
   d.open=groups.size===1
   d.innerHTML='<summary style="cursor:pointer;padding:8px">'+esc(g)+' · '+entries.length+'</summary>'
   const block=entries.map(r=>'- ['+(r.done?'x':' ')+'] '+(r.part?r.part+' / ':'')+r.name).join('\n')
   const pre=document.createElement('pre');pre.textContent=block;pre.style.whiteSpace='pre-wrap';d.append(pre)
   $('Rows').append(d);text+='## '+g+'\n\n'+block+'\n\n'
  }
  $('Export').disabled=!rows.length
  $('Export').onclick=()=>download('studio-scope.md',text,'text/markdown')
 }
 for(const id of ['Query','Group','State'])$(id).oninput=refresh
 const show=()=>root.querySelector('article:last-child pre').textContent=guides[+$('Guide').value]
 $('Guide').onchange=show;show();refresh()
}
