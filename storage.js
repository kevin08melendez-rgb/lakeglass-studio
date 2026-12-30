// A project copy gets independent identifiers. Keep dangling references visible to editors.
export function rekey(p,id){
 const changes=new Map()
 for(const a of p.assets){
  if(!a.id||changes.has(a.id))throw Error('Missing or duplicate asset identifier')
  changes.set(a.id,id())
 }
 const replace=(obj,key)=>{if(obj&&changes.has(obj[key]))obj[key]=changes.get(obj[key])}
 for(const a of p.assets)replace(a,'id')
 replace(p,'active')
 replace(p.materialDesign,'asset')
 for(const field of ['skin','item'])replace(p.rig,field)
 for(const part of p.builder?.parts??[]){
  replace(part,'texture')
  for(const face of Object.values(part.faces??{}))replace(face,'texture')
 }
 for(const frame of p.flipbook?.frames??[])replace(frame,'asset')
 for(const key of p.cameraTrack?.keys??[])replace(key,'asset')
 for(const page of p.menuStudio?.pages??[])for(const item of page.items)replace(item,'asset')
}
export function loadWorkspace(db){
 if(!db)return Promise.reject(Error('Device storage unavailable'))
 return new Promise((resolve,reject)=>{
  const r=db.transaction('workspace').objectStore('workspace').get('state')
  r.onerror=()=>reject(r.error)
  r.onsuccess=()=>{
   const s=r.result
   if(s===undefined)return resolve(null)
   if(s?.schema!==1||!Array.isArray(s.projects)||!s.projects.length||
     !s.projects.every(p=>p&&typeof p.id==='string'&&Array.isArray(p.assets)&&Array.isArray(p.ui)&&p.model))
    return reject(Error('Unrecognized workspace. Existing data was preserved.'))
   resolve(s)
  }
 })
}

// A metadata key avoids deserializing the entire previous workspace on each write.
// The comparison and both records share a single IndexedDB write transaction.
export function writeWorkspace(db,snapshot,expected){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('workspace','readwrite'),store=tx.objectStore('workspace')
  const request=store.get('revision')
  const next=expected+1
  let error
  tx.oncomplete=()=>resolve(next)
  tx.onabort=()=>reject(error??tx.error??Error('Workspace save aborted'))
  request.onsuccess=()=>{
   if((request.result??0)!==expected||!Number.isSafeInteger(next)){
    error=Object.assign(Error('Newer revision in another tab'),{name:'StaleWorkspace'})
    tx.abort();return
   }
   try{
    store.put({...snapshot,localRevision:next},'state')
    store.put(next,'revision')
   }catch(e){error=e;tx.abort()}
  }
 })
}
export function checkRevision(db,expected){
 return new Promise((resolve,reject)=>{
  const req=db.transaction('workspace').objectStore('workspace').get('revision')
  req.onsuccess=()=>resolve((req.result??0)===expected)
  req.onerror=()=>reject(req.error)
 })
}
