const defaults={width:235,blur:0,opacity:100,accent:'#116c89',motion:false,low:false,right:false,key:'k'}
export function clean(s){
 const out={...defaults}
 for(const [name,min,max] of [['width',200,340],['blur',0,26],['opacity',50,100]])
  if(Number.isInteger(s?.[name]))out[name]=Math.max(min,Math.min(max,s[name]))
 for(const name of ['motion','low','right'])out[name]=s?.[name]===true
 if(/^#[a-f0-9]{6}$/i.test(s?.accent))out.accent=s.accent
 if(['k','j','p'].includes(s?.key))out.key=s.key
 if(out.width===258&&out.blur===24&&out.opacity===58&&out.accent==="#1484a5")Object.assign(out,{width:235,blur:0,opacity:100,accent:defaults.accent})
 return out
}
export function preferences(){
 let prefs=clean()
 try{prefs=clean(JSON.parse(localStorage.lgLayout))}catch{}
 const root=document.body
 function apply(){
  const s=root.style
  s.setProperty('--lg-sidebar',prefs.width+'px')
  s.setProperty('--lg-accent',prefs.accent)
  const rgb=prefs.accent.match(/[a-f\d]{2}/gi).map(v=>parseInt(v,16)/255).map(v=>v<.04045?v/12.92:((v+.055)/1.055)**2.4)
  s.setProperty('--lg-contrast',rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.179?'#000':'#fff')
  s.setProperty('--lg-blur',(prefs.low?0:prefs.blur)+'px')
  s.setProperty('--lg-opacity',(prefs.low?100:prefs.opacity)+'%')
  root.classList.toggle('still',prefs.motion||prefs.low)
  root.classList.toggle('lgRight',prefs.right)
  document.querySelector('#commands').textContent='⌕ Tools · Ctrl '+prefs.key.toUpperCase()
  try{localStorage.lgLayout=JSON.stringify(prefs)}catch{}
 }
 const d=document.createElement('dialog')
 d.id='layoutPrefs'
 d.innerHTML=`<form method="dialog"><div class="row"><h2>Workspace settings</h2><button>Done</button></div>
 <fieldset><legend>Layout presets</legend><button type="button" value="default">Standard</button> <button type="button" value="compact">Compact</button></fieldset>
 <label>Sidebar width<input type="range" min="200" max="340" name="width"></label>
 <label>Panel opacity<input type="range" min="50" max="100" name="opacity"></label>
 <label>Blur<input type="range" min="0" max="26" name="blur"></label>
 <label>Active tool<input name="accent" type="color"></label>
 <label>Sidebar on right<input type="checkbox" name="right"></label>
 <label>Reduce UI motion<input type="checkbox" name="motion"></label>
 <label>Performance mode<input type="checkbox" name="low"></label>
 <label>Command palette<select name="key"><option value="k">Ctrl / ⌘ K</option><option value="j">Ctrl / ⌘ J</option><option value="p">Ctrl / ⌘ P</option></select></label>
 <small>Preferences stay on this device. Performance mode disables glass blur and CSS animation. Preview playback has separate controls.</small></form>`
 root.append(d)
 function sync(){
  for(const input of d.querySelectorAll('[name]')){
   if(input.type==='checkbox')input.checked=prefs[input.name]
   else input.value=prefs[input.name]
  }
  apply()
 }
 d.oninput=({target:t})=>{
  prefs=clean({...prefs,[t.name]:t.type==='range'?t.valueAsNumber:t.type==='checkbox'?t.checked:t.value})
  apply()
 }
 for(const b of d.querySelectorAll('fieldset button'))b.onclick=()=>{
  prefs=clean({...prefs,...(b.value==='compact'?{width:200,low:true,accent:'#385681'}:defaults)})
  sync()
 }
 const btn=document.createElement('button')
 btn.textContent='Layout';btn.className='quiet';btn.onclick=()=>{sync();d.showModal()}
 document.querySelector('#themeToggle').before(btn)
 apply()
 return {key:()=>prefs.key,open:()=>btn.click(),motion:()=>{prefs.motion=!prefs.motion;apply()}}
}
