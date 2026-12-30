const marker=/\b(ERROR|FATAL|WARN|INFO|DEBUG|TRACE)\b/
export function parseLog(text){
 if(typeof text!=='string'||text.length>4000000)throw Error('Choose a log under 4 MB')
 const rows=[]
 for(const [i,line] of text.split(/\r?\n/).entries()){
  if(!line.trim())continue
  if(rows.length>=40000)throw Error('Use a smaller log segment, up to 40,000 events')
  const header=line.slice(0,160).match(marker)
  const continuation=/^\s+(at |\.\.\.|Suppressed:)|^Caused by:/.test(line)
  if(rows.length&&(continuation||(!header&&/^[\w.$]+(?:Exception|Error)\b/.test(line)))){
   rows.at(-1).lines.push(line)
   continue
  }
  rows.push({line:i+1,level:header?.[1]??(/Exception|Error|error:|Crash Report/.test(line)?'ERROR':'OTHER'),lines:[line]})
 }
 return rows
}
export function mount({root}){
 root.innerHTML=`<section class="glass bench"><h2>Log inspector</h2><p>Open a local Minecraft log or crash report. Contents stay in memory until you leave. Logs can contain private paths or account information.</p>
 <article><div class="row"><input type="file" id="logFile" accept=".txt,.log"><button id="logClear">Clear</button></div>
 <div class="row"><select id="logLevel" aria-label="Severity"><option value="">All levels</option><option>ERROR</option><option>FATAL</option><option>WARN</option><option>INFO</option><option>DEBUG</option><option>TRACE</option><option>OTHER</option></select>
 <input type="search" id="logQuery" placeholder="Message or class name"><label><input type="checkbox" id="logStacks"> Stack traces only</label></div>
 <output id="logSummary"></output><div class="row"><button id="logPrev">Previous</button><button id="logNext">Next</button></div>
 <div id="logEvents"></div></article></section>`
 const $=k=>root.querySelector('#log'+k)
 let rows=[],page=0,ticket=0
 function show(){
  const q=$('Query').value.toLowerCase(),level=$('Level').value
  const matches=rows.filter(r=>(!level||level===r.level)&&(!$('Stacks').checked||r.lines.length>1)&&(!q||r.lines.some(l=>l.toLowerCase().includes(q))))
  const start=page*40
  $('Prev').disabled=!page;$('Next').disabled=start+40>=matches.length
  $('Summary').textContent=matches.length+' matching events of '+rows.length+' · '+rows.filter(r=>['ERROR','FATAL'].includes(r.level)).length+' errors · page '+(page+1)
  const host=$('Events');host.replaceChildren()
  for(const r of matches.slice(start,start+40)){
   const d=document.createElement('details'),s=document.createElement('summary')
   s.style.cssText='padding:9px;cursor:pointer;overflow-wrap:anywhere'
   s.textContent='Line '+r.line+' · '+r.level+' · '+r.lines[0].slice(0,180)
   d.append(s)
   d.ontoggle=()=>{
    if(!d.open||d.children.length>1)return
    const pre=document.createElement('pre')
    pre.style.cssText='white-space:pre-wrap;overflow:auto;max-height:36vh'
    pre.textContent=r.lines.join('\n');d.append(pre)
   }
   host.append(d)
  }
 }
 $('Clear').onclick=()=>{ticket++;rows=[];page=0;$('File').value=$('Query').value=$('Level').value='';$('Stacks').checked=false;show()}
 $('File').onchange=async()=>{
  const f=$('File').files[0];if(!f)return
  const id=++ticket
  try{
   if(f.size>4000000)throw Error('Choose a log under 4 MB')
   const text=await f.text()
   if(id!==ticket)return
   rows=parseLog(text);page=0;show()
  }catch(e){if(id===ticket){rows=[];page=0;show();$('Summary').textContent=e.message}}
 }
 for(const k of ['Query','Level','Stacks'])$(k).oninput=()=>{page=0;show()}
 $('Next').onclick=()=>{page++;show()}
 $('Prev').onclick=()=>{page--;show()}
 show()
 return ()=>{ticket++;rows=[]}
}
