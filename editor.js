const snippets={
 'Java initializer':['java','import net.fabricmc.api.ModInitializer;\n\npublic class ExampleMod implements ModInitializer {\n    @Override public void onInitialize() {\n        // Register content here\n    }\n}\n'],
 'Kotlin initializer':['kt','import net.fabricmc.api.ModInitializer\n\nclass ExampleMod : ModInitializer {\n    override fun onInitialize() {\n        // Register content here\n    }\n}\n'],
 'Gradle Java toolchain':['gradle','java {\n    toolchain {\n        languageVersion = JavaLanguageVersion.of(25)\n    }\n}\n'],
 'Fabric descriptor':['json',JSON.stringify({schemaVersion:1,id:'example_mod',version:'0.1.0',name:'Example mod',entrypoints:{main:['ExampleMod']},depends:{minecraft:'26.3',java:'>=25'}},null,2)],
 'Function message':['mcfunction','tellraw @s {"text":"Welcome to the harbor"}\n']
}
const keywords='public private final static class enum import package new interface extends implements return if else for while switch case break null true false int void boolean String val var fun object override data when dependencies repositories plugins implementation minecraft java execute scoreboard function tellraw'.split(' ')
export function tokens(s){
 const out=[]
 const pattern=/(?:\/\/|#)[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b\d+(?:\.\d+)?\b|[a-zA-Z_$][\w$]*/g
 let at=0
 for(const m of s.matchAll(pattern)){
  const v=m[0],kind=/^[#\/]/.test(v)?'comment':/^['"]/.test(v)?'literal':/^\d/.test(v)?'number':keywords.includes(v)?'keyword':''
  if(!kind)continue
  if(m.index>at)out.push(['',s.slice(at,m.index)])
  out.push([kind,v]);at=m.index+v.length
 }
 out.push(['',s.slice(at)])
 return out
}
export function suggest(s,pos){
 const word=s.slice(0,pos).match(/[a-zA-Z_$][\w$]*$/)?.[0]
 if(!word)return []
 const names=new Set([...keywords,...s.match(/[a-zA-Z_$][\w$]*/g)??[]])
 return [...names].filter(x=>x!==word&&x.startsWith(word)).slice(0,12)
}
export function findDrafts(drafts,q){
 const rows=[]
 if(!q)return rows
 for(const [name,s] of Object.entries(drafts)){
  let pos=0,n=0
  for(const line of s.split('\n')){
   const i=line.indexOf(q);n++
   if(i>=0)rows.push({name,n,pos:pos+i,text:line.slice(Math.max(0,i-30),i+80)})
   if(rows.length>=100)return rows
   pos+=line.length+1
  }
 }
 return rows
}
export function tools({root,code,name,open,drafts,status}){
 code.insertAdjacentHTML('beforebegin',`<div class="row"><select id="edSnippet" aria-label="Code template"></select><button id="edNew">New from template</button><button id="edHint">Complete · Ctrl Space</button><button id="edHighlight">Highlight preview</button></div><div class="row"><input id="edLine" type="number" min="1" placeholder="Line" aria-label="Line number" style="width:90px"><button id="edGo">Go to line</button><button id="edAll">Replace all</button><button id="edSearch">Find in saved drafts</button></div><div class="row" id="edResults"></div><pre id="edView" hidden style="max-height:360px;overflow:auto;white-space:pre"></pre>`)
 const $=id=>root.querySelector('#'+id),results=$('edResults'),view=$('edView')
 for(const label of Object.keys(snippets))$('edSnippet').add(new Option(label))
 function note(msg){results.textContent=msg}
 function select(start,end){
  code.focus();code.setSelectionRange(start,end)
  code.scrollTop=Math.max(0,(code.value.slice(0,start).split('\n').length-3)*(parseFloat(getComputedStyle(code).lineHeight)||18))
  status()
 }
 function button(text,fn){
  const b=document.createElement('button');b.textContent=text;b.onclick=fn;results.append(b)
 }
 function reset(){
  note('');view.hidden=true;view.replaceChildren()
  $('edAll').disabled=$('edHint').disabled=code.readOnly
 }
 code.addEventListener('input',reset)
 $('edNew').onclick=()=>{
  const [ext,text]=snippets[$('edSnippet').value]
  open(({java:'ExampleMod.java',kt:'ExampleMod.kt',gradle:'build.gradle',json:'fabric.mod.json',mcfunction:'welcome.mcfunction'})[ext],text,false,true)
 }
 $('edGo').onclick=()=>{
  const n=$('edLine').valueAsNumber,lines=code.value.split('\n')
  if(!Number.isInteger(n)||n<1||n>lines.length)return note('Choose a line from 1 to '+lines.length)
  const start=lines.slice(0,n-1).reduce((a,b)=>a+b.length+1,0)
  select(start,start+lines[n-1].length)
 }
 $('edHint').onclick=()=>{
  const s=code.value,pos=code.selectionStart,items=suggest(s,pos)
  note(items.length?'':'Type the start of a word first.')
  for(const v of items)button(v,()=>{
   if(code.readOnly||code.value!==s)return
   const start=pos-s.slice(0,pos).match(/[\w$]+$/)[0].length
   code.setRangeText(v,start,pos,'end');reset();code.focus();status()
  })
 }
 code.addEventListener('keydown',e=>{
  if(e.ctrlKey&&e.code==='Space'&&!code.readOnly){e.preventDefault();$('edHint').click()}
 })
 $('edSearch').onclick=()=>{
  const q=$('needle').value,all=drafts(),rows=findDrafts(all,q)
  note(!q?'Enter exact text in Find.':rows.length+' matching lines · up to 100')
  for(const r of rows)button(r.name+' · '+r.n+' · '+r.text,()=>{
   if(all!==drafts())return note('Drafts changed. Search again.')
   if(open(r.name,all[r.name]))select(r.pos,r.pos+q.length)
  })
 }
 $('edAll').onclick=()=>{
  const q=$('needle').value,repl=$('replacement').value
  if(!q||code.readOnly)return note('Find text in an editable draft first.')
  const pieces=code.value.split(q),count=pieces.length-1
  if(!count)return note('No matches')
  if(code.value.length+count*(repl.length-q.length)>524288)return note('Result exceeds the draft limit')
  if(!confirm('Replace '+count+' matches in this draft?'))return
  code.setRangeText(pieces.join(repl),0,code.value.length,'end');reset();status();note(count+' replaced')
 }
 $('edHighlight').onclick=()=>{
  if(!view.hidden){view.hidden=true;return}
  view.replaceChildren()
  const colors={comment:'#94abc7',literal:'#9fe9bd',number:'#ffd89a',keyword:'#c8abff'}
  for(const [kind,value] of tokens(code.value.slice(0,32000))){
   const span=document.createElement('span')
   if(kind)span.style.color=colors[kind]
   span.textContent=value;view.append(span)
  }
  view.hidden=false
  note(code.value.length>32000?'Preview shows the first 32,000 characters':'Read-only syntax preview')
 }
 return reset
}
