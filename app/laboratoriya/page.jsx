'use client'
import OrcidBadge,{directory as getDirectory} from '../components/OrcidBadge'
import {syncEnabled} from '../lib/syncEnabled'
import { publicWorksChanged } from '../lib/publicWorks'
import Bell,{useInbox,useVisibleNotices} from '../components/Notifications'
import Mark from '../components/Mark'
const formats='.pdf,.docx,.jpg,.jpeg,.png,.webp,.gif'
function validate(list){
 for(const file of list){
  if(!/[.](pdf|docx|jpg|jpeg|png|webp|gif)$/i.test(file.name))throw Error(file.name+' — bu format qo‘llanmaydi. PDF, DOCX, JPG, PNG, WebP yoki GIF tanlang.')
  if(file.size>20971520)throw Error(file.name+' — hajmi 20 MB dan oshgan.')
  if(!file.size)throw Error(file.name+' — fayl bo‘sh.')
 }
}
function positionActions(panel){
 const rect=panel.previousElementSibling.getBoundingClientRect()
 const above=rect.top>window.innerHeight-rect.bottom && window.innerHeight-rect.bottom<340
 Object.assign(panel.style,{
   right:Math.max(12,window.innerWidth-rect.right)+'px',
   top:above?'auto':rect.bottom+4+'px',
   bottom:above?window.innerHeight-rect.top+4+'px':'auto',
   maxHeight:Math.max(100,(above?rect.top:window.innerHeight-rect.bottom)-16)+'px'
 })
}
function closeActions(event){
 event.currentTarget.closest('[popover]')?.hidePopover()
}
function Picker({required=false}){
 const [names,setNames]=useState([])
 return <label className="picker"><Mark name="upload"/><strong>{names.length?names.length+' ta fayl tanlandi':'Fayllarni tanlash'}</strong>
 <small>{names.length?names.join(', '):'PDF, DOCX, JPG, PNG, WebP, GIF · har biri 20 MB gacha'}</small>
 <input type="file" multiple name="files" accept={formats} required={required} onChange={e=>setNames(Array.from(e.target.files,f=>f.name))}/></label>
}
import {useState,useEffect,useCallback,useRef} from 'react'
import Link from 'next/link'
import {useRouter} from 'next/navigation'
import {supabase as db,getCurrentUser} from '../lib/supabase'
import {makeBatch,resumeBatch} from '../lib/uploadQueue'
import {doiApiPath,normalizeDoi} from '../lib/works'
import {namesInOrder,matches} from '../components/Authors'
import './lab.css'

const group=s=>s==='draft'?1:['submitted','accepted'].includes(s)?2:0
async function result(query){const {data,error}=await query;if(error)throw error;return data}
function action(op,j){return result(db.rpc('lab_preview_action',{op,j}))}
const bucket=db.storage.from('lab-private')
export default function Laboratory(){
 const router=useRouter()
 const [uid,user]=useState(null),[people,profiles]=useState([]),[rows,projects]=useState([]),[entries,items]=useState([])
 const [id,select]=useState(''),[tab,switchTab]=useState(0),[member,visit]=useState(''),[editing,edit]=useState(false)
 const [available,setAvailable]=useState([])
 const [batch,nextBatch]=useState(0)
 const [busy,lock]=useState(false),[error,warn]=useState(''),[loaded,ready]=useState(false)
 const p=rows.find(x=>x.id===id)
 const verified=u=>people.find(x=>x.id===u)?.verified_orcid
 const name=u=>people.find(x=>x.id===u)?.full_name||'Ism kiritilmagan'
 const creating=id==='new'
 const revision=useRef(null), sequence=useRef(0)
 const directory=useCallback(async()=>{
   const [users,visible]=await Promise.all([
    result(getDirectory()),
    result(db.from('lab_availability').select('profile_id'))
   ])
   setAvailable(visible.map(x=>x.profile_id));profiles(users)
 },[])
 const activeProject=useRef('')
 const refresh=useCallback(async(force=true)=>{
   const id=activeProject.current
   const ticket=++sequence.current
   let data
   if(syncEnabled){
     data=await result(db.rpc('aw_lab_view',{current_project:id&&id!=='new'?id:null,known:force?null:revision.current}))
   }else{
     const list=await result(db.from('lab_projects').select('*').neq('status','published').order('created_at',{ascending:false}))
     const stamp=JSON.stringify([id,list])
     if(!force&&stamp===revision.current)return
     const entries=id&&list.some(p=>p.id===id)?await result(db.from('lab_entries').select('*').eq('project_id',id).order('updated_at',{ascending:false})):[]
     data={projects:list,entries,revision:stamp}
   }
   if(ticket!==sequence.current||data.unchanged)return
   revision.current=data.revision
   projects(data.projects);items(data.entries);ready(true)
 },[])
 useEffect(()=>{
   let alive=true
   const sub=db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){user(null);router.replace('/login?next=laboratoriya')}})
   async function init(){
    const me=await getCurrentUser()
    if(!alive)return
    if(!me)return router.replace('/login?next=laboratoriya')
    const q=new URLSearchParams(location.search)
    if(q.get('project')){activeProject.current=q.get('project');select(activeProject.current);visit(q.get('member')||'')}
    user(me.id)
   }
   init().catch(e=>warn(e.message))
   return ()=>{alive=false;sub.data.subscription.unsubscribe()}
 },[router])
 useEffect(()=>{
  const dismiss=()=>document.querySelector('.lab .fileActions:popover-open')?.hidePopover()
  window.addEventListener('scroll',dismiss)
  window.addEventListener('resize',dismiss)
  return ()=>{window.removeEventListener('scroll',dismiss);window.removeEventListener('resize',dismiss)}
 },[])
 useEffect(()=>{
  if(!uid)return
  const run=()=>{if(!document.hidden)refresh(false).catch(e=>warn(e.message))}
  refresh().catch(e=>warn(e.message))
  const timer=setInterval(run,15000)
  document.addEventListener('visibilitychange',run)
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',run)}
 },[uid,refresh,id])
 useEffect(()=>{
  if(uid)directory().catch(e=>warn(e.message))
 },[uid,directory,editing,creating])
 const saving=useRef(false)
 const [retry,setRetry]=useState(null)
 const prompt=useRef(null)
 useEffect(()=>{
  if(retry&&!prompt.current?.open)prompt.current?.showModal()
 },[retry])
 async function save(fn){
  if(saving.current)return
  saving.current=true
  lock(true);warn('')
  try{
   try{await fn()}
   catch(e){
    warn(e.message||'Amal tasdiqlanmadi.')
    return
   }
   try{await refresh();await inbox.send()}
   catch{warn('Saqlandi. Ro‘yxatni yangilang.')}
  }finally{saving.current=false;lock(false)}
 }
 function open(x){activeProject.current=x;sequence.current++;revision.current=null;select(x);items([]);visit('');edit(false);warn('');setRetry(null)}
 async function upload(list,project,kind,body,source,finish=()=>{}){
  validate(list)
  const queue=makeBatch(list,project+'/'+uid+'/')
  async function run(){
   try{
    await resumeBatch(queue,{
     exists:async({path})=>{
      const rows=await result(db.from('lab_entries').select('id').eq('project_id',project).eq('path',path).limit(1))
      return rows.length>0
     },
     put:async({path,file})=>{
      const {error}=await bucket.upload(path,file)
      if(error&&Number(error.statusCode)!==409)throw error
     },
     attach:({file,batch,path})=>action(source?'replace':'add',{id:project,kind,batch,path,filename:file.name,body,source})
    })
   }catch(e){
    setRetry({run,message:e.message})
    return
   }
   setRetry(null)
   await finish()
  }
  await run()
 }
 function submit(e){
  e.preventDefault()
  const form=e.currentTarget,fd=new FormData(form),start=e.nativeEvent.submitter?.value==='start'
  save(async()=>{
   if(!fd.get('title').trim())throw Error('Maqola nomini kiriting.')
   validate(fd.getAll('files').filter(f=>f.name))
   const members=fd.getAll('members')
   if((start||p&&p.status!=='draft')&&!members.length)throw Error('Boshqa ishtirokchini tanlang.')
   if(!p&&!id)throw Error('Ishni qayta oching')
   const key=await action(p?'edit':'new',{id:p?.id,title:fd.get('title').trim(),journal:fd.get('journal').trim(),note:fd.get('note'),members})
   if(!p){switchTab(1);open(key)}
   async function finish(){
    if(start)await action('status',{id:key,status:'started'})
    switchTab(start?0:group(p?.status||'draft'));if(p)open(key)
   }
   if(!p)await upload(fd.getAll('files').filter(f=>f.name),key,'file','',null,finish)
   else await finish()
  })
 }
 const team=p?[p.owner_id,...p.members]:[]
 const mine=p?.owner_id===uid
 const candidates=people.filter(x=>x.id!==uid&&(available.includes(x.id)||(p?.status!=='draft'&&p?.members.includes(x.id))))
 const lines=entries.filter(e=>e.project_id===id)
 const inbox=useInbox(uid)
 const news=inbox.unread.filter(n=>n.project===id)
 const muted=inbox.muted.includes(id)
 const counts=inbox.groups.filter(n=>!n.read_at&&!n.deleted&&!n.published)
 const badge=list=>list.length?<b className="awCount">{list.length}</b>:null
 const seen=entry=>news.filter(n=>n.entry===entry).map(n=>n.id).join(',')||undefined
 useVisibleNotices(inbox.send,p&&news.length?[id,member,editing,p.status,lines.length,...news.map(n=>n.id)].join(':'):'')
 useEffect(()=>{
  if(!p)return
  if(member&&(!p.members.includes(member)&&member!==p.owner_id||group(p.status)===2)){visit('');return}
  const q=new URLSearchParams(location.search)
  if(q.get('project')!==p.id)return
  switchTab(group(p.status))
  const entry=q.get('entry')
  if(entry&&!lines.length&&group(p.status)!==2)return
  window.history.replaceState(window.history.state,'',location.pathname)
  if(!entry)return
  const el=document.getElementById('entry-'+entry)||document.getElementById('source-'+entry)
  if(el){
   el.scrollIntoView({block:'center'})
   el.classList.add('awFocus')
   setTimeout(()=>el.classList.remove('awFocus'),3200)
  }
 },[p,member,lines.length])
 function files(kind,who){
  const list=lines.filter(e=>kind==='final'?e.kind==='final':e.kind==='file'&&e.actor===who||who===p.owner_id&&e.kind==='shared')
  const can=kind==='final'||who===uid
  return <section className="documents"><h2><Mark name="folder"/>{kind==='final'?'Yakuniy fayllar':who===p.owner_id?'Umumiy fayllar':'Fayllar'}</h2>
  {list.map(e=>{
    const f=e.source_id?lines.find(x=>x.id===e.source_id):e
    if(!f)return null
    const updates=news.filter(n=>n.entry===e.id||n.entry===f.id)
    return <div id={'entry-'+e.id} className={updates.length?'line awFresh':'line'} key={e.id}><div className="doc" id={'source-'+f.id}><Mark name="file"/><div>{f.filename}{updates.length>0&&<span className="awLabel">{updates.some(n=>n.kind==='replaced')?'Yangilangan':'Yangi'}</span>}<small>{name(f.actor)} · {e.body||f.body} </small></div></div>
    <button type="button" className="fileMore" onClick={ev=>positionActions(ev.currentTarget.nextElementSibling)} aria-label={'Fayl amallari: '+f.filename} popoverTarget={'actions-'+kind+'-'+e.id}><Mark name="more"/></button>
    <div className="fileActions" id={'actions-'+kind+'-'+e.id} popover="auto">
    {[false,true].map(download=><button key={String(download)} onClick={event=>{closeActions(event);const win=window.open('','_blank');if(win)win.opener=null;result(bucket.createSignedUrl(f.path,600,download?{download:f.filename}:{})).then(r=>{inbox.send('read',updates.map(n=>n.id));if(win)win.location.replace(r.signedUrl);else location.assign(r.signedUrl)}).catch(err=>{win?.close();warn(err.message)})}}>{download?'Yuklab olish':'Ko‘rish'}</button>)}
    {kind==='final'&&<button onClick={event=>{closeActions(event);if(window.confirm('Yakuniy ro‘yxatdan chiqarilsinmi? Fayl yuklagan odamning maydonida qoladi.'))save(()=>action('unfinal',{id,source:e.id}))}}>Yakuniy ro‘yxatdan chiqarish</button>}
    {f.actor===uid&&<><button type="button" onClick={ev=>ev.currentTarget.nextElementSibling.click()}>Almashtirish</button>
    <input hidden type="file" accept={formats} onChange={ev=>{const file=ev.target.files[0];ev.target.value='';closeActions(ev);if(file)save(()=>upload([file],id,f.kind,f.body,f.id))}}/></>}
    {member&&<details><summary>Ulashish</summary><form onSubmit={ev=>{ev.preventDefault();closeActions(ev);const data=new FormData(ev.currentTarget);const target=data.get('to');save(()=>action('add',{id,kind:target?'forward':'shared',body:data.get('body'),target:target||null,source:f.id}))}}>
    <select name="to">{!lines.some(x=>x.kind==='shared'&&x.source_id===f.id)&&<option value="">Umumiy fayllarga qo‘shish</option>}{team.filter(u=>u!==uid).map(u=><option key={u} value={u}>{name(u)}ga uzatish</option>)}</select><input name="body" placeholder="Izoh"/><button>Ulashish</button></form></details>}
    </div></div>
  })}
  {can&&<details className="add"><summary><Mark name="plus"/> Fayl qo‘shish</summary><form onSubmit={ev=>{ev.preventDefault();const form=ev.currentTarget,data=new FormData(form);save(()=>upload(data.getAll('files'),id,kind,data.get('body'),null,()=>{form.reset();nextBatch(v=>v+1)}))}}><Picker required key={batch}/><input name="body" placeholder="Qisqa izoh"/><button>Yuklash</button></form></details>}</section>
 }
 function message(kind,target,label){
  return <form className="compose" onSubmit={ev=>{ev.preventDefault();const form=ev.currentTarget;if(!form.elements.body.value.trim())return warn('Matn kiriting.');save(async()=>{await action('add',{id,kind,target,body:form.elements.body.value.trim()});form.reset()})}}><input required name="body" placeholder={label}/><button className="primary" aria-label="Yuborish"><Mark name="send"/></button></form>
 }
 const wide=p&&!editing&&group(p.status)!==2
 const showTasks=mine||lines.some(x=>x.kind==='task'&&x.target===member)
 return <><header className="bg-[#24333f] text-white"><div className={'mx-auto flex max-w-[850px] items-center justify-between px-4 py-4'+(wide?' labWorkHeader':'')}>
 <Link href="/"><Mark name="back"/> Laboratoriya</Link><div className="flex items-center gap-2"><Bell inbox={inbox}/><Link href="/dashboard?from=laboratoriya">Hisob</Link></div></div></header>
 <main className={wide?'lab labWork':'lab'}><fieldset disabled={busy}>
 {retry&&<dialog ref={prompt} className="m-auto max-w-sm rounded-xl p-5 backdrop:bg-black/30" onCancel={e=>e.preventDefault()}>
  <p className="break-words">{retry.message}</p>
  <button className="primary" disabled={busy} onClick={()=>save(retry.run)}>Qayta urinish</button>
  <button disabled={busy} onClick={()=>{setRetry(null);nextBatch(v=>v+1)}}>Yopish</button>
 </dialog>}
 {error&&<p style={{position:'fixed',top:16,left:'50%',transform:'translateX(-50%)',zIndex:100,width:'min(92vw,480px)'}} role="alert">{error}<button aria-label="Yopish" onClick={()=>warn("")}><Mark name="close"/></button></p>}
 {!uid||!loaded?'Yuklanmoqda…':<>
 {id&&<button onClick={()=>member?visit(''):editing&&p?edit(false):open('')}><Mark name="back"/> Ortga</button>}
 {editing||id==='new'?<form onSubmit={submit} key={id}><h1>{p?'Tahrirlash':'Yangi ish'}</h1>
 <input required name="title" placeholder="Maqola nomi" defaultValue={p?.title}/><input name="journal" placeholder="Jurnal" defaultValue={p?.journal}/>
 <textarea name="note" placeholder="Izoh" defaultValue={p?.note}/>{!p&&<input type="file" name="files" multiple/>}
 <h2>Ishtirokchilar</h2>{!candidates.length&&<p>Hozircha yangi ishga qo‘shish mumkin bo‘lgan ishtirokchi yo‘q.</p>}{candidates.map(x=><label key={x.id}><input type="checkbox" name="members" value={x.id} defaultChecked={p?.members.includes(x.id)}/> {x.full_name}<OrcidBadge id={x.verified_orcid}/> · {x.university}</label>)}
 <button>{p?'Saqlash':'Qoralama'}</button>{(!p||p.status==='draft')&&<button className="primary" value="start">Yuborish</button>}</form>
 :!p?<><nav>{['Jarayonda','Qoralamalar','Yuborilganlar'].map((t,i)=><button key={t} aria-pressed={tab===i} onClick={()=>switchTab(i)}>{t}{counts.some(n=>group(n.status)===i)&&<i className="awDot"/>}</button>)}</nav>
 <section className="papers">{rows.filter(x=>group(x.status)===tab).map(x=><button className="row" key={x.id} onClick={()=>open(x.id)}><Mark name="file"/><span>{x.title}{badge(counts.filter(n=>n.project===x.id))}<small>{name(x.owner_id)}{x.ready&&<strong className="readyBadge">Yuborishga tayyor</strong>}</small></span><Mark name="next"/></button>)}
 {!rows.some(x=>group(x.status)===tab)&&<div className="blank"><Mark name="folder"/>{['Hozircha ish yo‘q','Qoralamalar yo‘q','Yuborilgan ishlar yo‘q'][tab]}</div>}</section><button className="row create" onClick={()=>open('new')}><Mark name="plus"/> Yangi ish</button></>
 :member?<div key={member}>
 <div className="worker"><div><h1>{member===uid?'Ish maydoni':name(member)}<OrcidBadge id={verified(member)}/></h1><p>{p.title}</p></div><Link href={'/user/'+member}>Ombor <Mark name="external"/></Link></div>
 <div className={showTasks?'workColumns':'workColumns withoutTasks'}>
 {showTasks?<section className="tasks"><h2><Mark name="task"/>Topshiriq</h2>
 {lines.filter(x=>x.kind==='task'&&x.target===member).map(x=><p id={'entry-'+x.id} data-seen={seen(x.id)} key={x.id}>{x.body}</p>)}
 {mine&&message('task',member,'Topshiriq yozing')}</section>:null}
 {files('file',member)}
 <section className="notes"><h2><Mark name="note"/>Izohlar</h2>
 {message('note',member,'Izoh yozing')}
 {lines.filter(x=>['note','forward'].includes(x.kind)&&(x.target===member||x.actor===member)).map(x=><article id={'entry-'+x.id} data-seen={seen(x.id)} key={x.id}><strong>{name(x.actor)}</strong><time>{new Date(x.created_at).toLocaleString('uz-UZ',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</time><p>{x.body}</p>{x.source_id&&<button onClick={()=>visit(lines.find(y=>y.id===x.source_id)?.actor||'')}>Faylga o‘tish</button>}</article>)}</section></div></div>
 :<><div className="heading" data-seen={seen(null)}><h1>{p.title}{badge(news.filter(n=>n.kind==='title'))}</h1><p>{p.journal}{badge(news.filter(n=>n.kind==='journal'))}</p>
 {p.status!=='draft'&&<button className="awMute" onClick={()=>inbox.send(muted?'resume':'mute',[],id)}>{muted?'Xabarlarni yoqish':'Xabarlarni 24 soatga o‘chirish'}</button>}
 </div>
 {mine&&<button className="deleteWork" onClick={()=>{if(window.confirm('«'+p.title+'» ishi barcha ishtirokchilarning Laboratoriyasidan o‘chirilsinmi?'))save(async()=>{await action('delete',{id});open('')})}}><Mark name="trash"/> Ishni o‘chirish</button>}
 {group(p.status)===2&&<button onClick={()=>save(async()=>{await action('reopen',{id});switchTab(0)})}>Ishga qaytarish</button>}
 {group(p.status)===2?<Publish key={id} {...{p,people,uid,save}} done={()=>{open('');switchTab(2)}}/>:<>
 {mine?<button onClick={()=>edit(true)}><Mark name="edit"/> Tahrirlash</button>:<details><summary>Taklif kiritish</summary>{message('title',p.owner_id,'Maqola nomi')}{message('journal',p.owner_id,'Jurnal')}</details>}
 {mine&&lines.filter(x=>['title','journal'].includes(x.kind)).map(x=><p id={'entry-'+x.id} data-seen={seen(x.id)} key={x.id}>{name(x.actor)} · {x.body} <button onClick={()=>save(()=>action('edit',{...p,[x.kind]:x.body}))}>Tanlash</button></p>)}
 <div className={p.status==='draft'?'workColumns draftColumns':'workColumns'}>
 <section className="team"><h2><Mark name="people"/>Ishtirokchilar</h2><details><summary>{name(p.owner_id)}<OrcidBadge id={verified(p.owner_id)}/>{news.some(n=>n.member===p.owner_id)&&<button onClick={()=>visit(p.owner_id)}>Yangi xabar</button>}</summary><p>{p.note}</p><Link href={'/user/'+p.owner_id}>Ombor <Mark name="external"/></Link></details>
 {p.members.map(u=><button key={u} className="row" onClick={()=>visit(u)}>{u===uid?<><Mark name="upload"/> Yuklash</>:<>{name(u)}<OrcidBadge id={verified(u)}/></>} {news.some(n=>n.member===u)?<span className="dot" title="Yangilik bor"/>:null}<Mark name="next"/></button>)}</section>
 {files('file',p.owner_id)}{group(p.status)===0&&<div className="finalColumn">
 {files('final')}
 <div className="readyBar">
 <label className={p.ready?'checked':''}><input type="checkbox" checked={p.ready} disabled={!p.ready&&!lines.some(x=>x.kind==='final')} onChange={ev=>{const checked=ev.target.checked;save(()=>action('ready',{id,ready:checked}))}}/>Yuborishga tayyor</label>
 {p.ready?<button className="primary" onClick={()=>{if(window.confirm('Maqola jurnalga yuborildimi? Ish «Yuborilganlar» bo‘limiga o‘tadi.'))save(async()=>{await action('submit',{id});switchTab(2);open('')})}}>Jurnalga yuborildi</button>:!lines.some(x=>x.kind==='final')&&<small>Avval yakuniy faylni yuklang.</small>}
 </div></div>}</div></>}</>}
 </>}</fieldset></main></>
}

function Publish({p,people,uid,save,done}){
 const [authors,set]=useState([{name:'',profile:''}])
 const [doi,change]=useState('')
 const original=useRef(null)
 function editDoi(value){
  if(original.current&&normalizeDoi(value)!==normalizeDoi(doi)){
   if(!window.confirm('Avvalgi DOI ma’lumotlari o‘rniga to‘ldirishdan oldingi ma’lumotlar qaytarilsinmi?'))return
   rename(original.current.title);update(original.current.journal);set(original.current.authors)
   original.current=null
  }
  change(value)
 }
 const [title,rename]=useState(p.title),[journal,update]=useState(p.journal)
 function fill(){
  save(async()=>{
   const path=doiApiPath(doi)
   if(!path)throw Error('DOI ni tekshiring')
   const res=await fetch('/api/doi/'+path)
   const data=await res.json()
   if(!res.ok)throw Error('DOI topilmadi')
   if(data.title)rename(data.title)
   if(data.journal)update(data.journal)
   if(data.authors){
    const rows=data.contributors?.length?data.contributors:namesInOrder(data.authors).map(name=>({name}))
    set(rows.map(({name,orcid,authenticated})=>{
     const exact=orcid&&people.find(person=>person.verified_orcid===orcid)
     const possible=people.filter(person=>matches(name,person.full_name)&&(!orcid||!person.verified_orcid||person.verified_orcid===orcid))
     if(exact&&authenticated&&rows.filter(r=>r.orcid===orcid).length===1)return {name,profile:exact.id}
     return {name,profile:'',suggestion:exact||(possible.length===1?possible[0]:null)}
    }))
   }
  })
 }
 function submit(e){
  e.preventDefault()
  const form=new FormData(e.currentTarget)
  const pdf=form.get('pdf')
  if(doi.trim()&&!doiApiPath(doi))return window.alert('DOI raqamini tekshiring.')
  if(!title.trim()||!journal.trim()||authors.some(a=>!a.name.trim()))return window.alert('Nom, jurnal va mualliflarni to‘ldiring.')
  if(pdf.name&&!pdf.size)return window.alert('PDF bo‘sh.')
  const ids=authors.map(a=>a.profile).filter(Boolean)
  if(new Set(ids).size!==ids.length)return window.alert('Bitta profil ikki marta tanlangan.')
  if(!window.confirm('Mualliflar tartibi va profillarni tekshirdingizmi? Nashr omborda hammaga ochiq bo‘ladi.'))return
  save(async()=>{
   let url
   if(pdf.size){
    if(pdf.type!=='application/pdf'||pdf.size>20971520)throw Error('20 MB gacha PDF tanlang')
    const store=db.storage.from('works-files')
    const path=uid+'/'+crypto.randomUUID()+'.pdf'
    await result(store.upload(path,pdf))
    url=store.getPublicUrl(path).data.publicUrl
   }
   await action('publish',{id:p.id,doi:normalizeDoi(doi),title:title.trim(),journal:journal.trim(),authors:authors.map(({name,profile})=>({name:name.trim(),profile})),url,filename:pdf.name,citation:form.get('citation')})
   publicWorksChanged()
   done()
  })
 }
 return <form onSubmit={submit}><h2>Nashr ma’lumotlari</h2>
 <input placeholder="DOI" value={doi} onChange={e=>editDoi(e.target.value)}/>
 <button type="button" onClick={fill}>DOI orqali to‘ldirish</button>
 <input type="file" name="pdf" required={!doi.trim()} accept="application/pdf"/>
 <input required aria-label="Maqola nomi" value={title} onChange={e=>rename(e.target.value)}/>
 <input required placeholder="Jurnal" value={journal} onChange={e=>update(e.target.value)}/>
 <input name="citation" placeholder="Yil, jild, son va sahifalar"/>
 <h2>Mualliflar</h2>
 {authors.map((a,i)=><div key={i}><input placeholder={(i+1)+'. Muallif'} required value={a.name} onChange={e=>set(authors.map((x,j)=>i===j?{name:e.target.value,profile:''}:x))}/>
 {a.suggestion&&!a.profile&&<button type="button" onClick={()=>set(authors.map((x,j)=>i===j?{...a,profile:a.suggestion.id}:x))}>Ehtimoliy moslik · {a.suggestion.full_name} · {a.suggestion.university} — tanlash</button>}
 <select aria-label="Profil" value={a.profile} onChange={e=>set(authors.map((x,j)=>i===j?{...a,profile:e.target.value}:x))}><option value="">Profilga bog‘lanmagan</option>{people.map(x=><option key={x.id} value={x.id}>{x.full_name} · {x.university}{x.verified_orcid?' · ORCID '+x.verified_orcid:''}</option>)}</select>
 {i>0&&<button type="button" onClick={()=>{const list=authors.slice();list.splice(i,1);list.splice(i-1,0,a);set(list)}} aria-label="Yuqoriga"><Mark name="up"/></button>}
 {authors.length>1&&<button type="button" onClick={()=>set(authors.filter((_,j)=>j!==i))}>Olib tashlash</button>}</div>)}
 <button type="button" onClick={()=>set([...authors,{name:'',profile:''}])}><Mark name="plus"/> Muallif</button>
 <button className="primary">Tasdiqlash va omborga o‘tkazish</button></form>
}
