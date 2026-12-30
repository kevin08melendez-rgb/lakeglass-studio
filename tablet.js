export const touch=navigator.maxTouchPoints>0||matchMedia('(pointer:coarse)').matches
const surface='canvas,.cube-stage,.ui-el,.lgstage,.lghandle,#paintWrap,.preview-ui,.swatches,button,.toolbar'
const editable='textarea,input:not([type=checkbox],[type=radio],[type=file],[type=color],[type=range],[type=button]),[contenteditable=true]'
export function readPref(key,fallback){
 try{return JSON.parse(localStorage.getItem('lg-touch-'+key))??fallback}catch{return fallback}
}
export function remember(key,value){
 if(touch)try{localStorage.setItem('lg-touch-'+key,JSON.stringify(value))}catch{}
}
export function setupTablet(project,view){
 if(!touch)return
 const root=document.documentElement
 root.classList.add('touchStudio')
 const focus=document.createElement('button')
 focus.id='tabletFocus'
 document.querySelector('#commands').after(focus)
 function mode(on){
  document.body.classList.toggle('tabletFocused',on)
  focus.textContent=on?'Exit focus':'Focus'
  focus.setAttribute('aria-pressed',String(on))
  remember('focus',on)
 }
 mode(readPref('focus',false)===true)
 focus.onclick=()=>{document.body.classList.remove('studioFocus');mode(!document.body.classList.contains('tabletFocused'))}
 for(const event of ['contextmenu','selectstart','dragstart']){
  document.addEventListener(event,e=>{
   if(e.target.closest?.(surface)&&!e.target.closest('input,textarea,select,pre,code,[contenteditable]'))e.preventDefault()
  },true)
 }
 const done=document.createElement('button')
 done.id='tabletDone';done.textContent='Done';done.hidden=true
 document.body.append(done)
 const vv=window.visualViewport
 function fit(){
  const el=document.activeElement,h=vv?.height||innerHeight,top=vv?.offsetTop||0
  root.style.setProperty('--doneRight',((vv?.width||innerWidth)+(vv?.offsetLeft||0))+'px')
  root.style.setProperty('--visibleHeight',h+'px')
  done.hidden=!el?.matches(editable)||!!el.closest('dialog')||el.readOnly
  if(!el?.matches(editable))return
  root.style.setProperty('--doneTop',Math.max(top+4,top+h-58)+'px')
  const rect=el.getBoundingClientRect()
  if(rect.bottom>top+h-62||rect.top<top+54)el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
 }
 done.onpointerdown=e=>e.preventDefault()
 done.onclick=()=>{document.activeElement?.blur();done.hidden=true}
 document.addEventListener('focusin',()=>requestAnimationFrame(fit))
 document.addEventListener('focusout',()=>requestAnimationFrame(fit))
 vv?.addEventListener('resize',fit)
 vv?.addEventListener('scroll',()=>root.style.setProperty('--doneTop',(vv.offsetTop+vv.height-58)+'px'))
 document.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='mouse'&&document.activeElement?.matches(editable)&&e.target.closest(surface)&&!e.target.closest('input,textarea,select,button,[contenteditable]'))document.activeElement.blur()
 },true)
 const snapshot=()=>remember('position',{project:project().id,view:view(),y:scrollY,nav:document.querySelector('.sidebar').scrollTop})
 addEventListener('pagehide',snapshot)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)snapshot()})
 const last=readPref('position',null)
 if(last?.project!==project().id||typeof last.view!=='string'||![...document.querySelectorAll('.sidebar [data-view]')].some(b=>b.dataset.view===last.view))return
 if(['sync','pcAssets','mods'].includes(last.view))return
 let canceled=false
 const stop=()=>{canceled=true}
 addEventListener('pointerdown',stop,{once:true,capture:true})
 setTimeout(()=>{
  removeEventListener('pointerdown',stop,true)
  if(canceled||last.view!==view())return
  document.querySelector('.sidebar').scrollTop=Number(last.nav)||0
  window.scrollTo(0,Number(last.y)||0)
 },450)
 return last.view
}
