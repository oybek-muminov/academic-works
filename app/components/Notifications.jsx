'use client'
import {syncEnabled} from '../lib/syncEnabled'
import {useEffect,useId,useState,useCallback,useRef} from 'react'
import {supabase} from '../lib/supabase'
import './notifications.css'
const verbs={
 orcid:'· Sinxronlash',
 invite:'sizni ishga qo‘shdi',task:'sizga topshiriq berdi',forward:'sizga fayl uzatdi',note:'izoh yozdi',
 renamed:'maqola nomini o‘zgartirdi',journalChanged:'jurnalni o‘zgartirdi',edited:'nom va jurnalni o‘zgartirdi',
 title:'yangi nom taklif qildi',journal:'jurnal taklif qildi',file:'fayl yukladi',shared:'faylni ulashdi',
 final:'yakuniy fayl yukladi',replaced:'faylni almashtirdi',removed:'faylni yakuniy ro‘yxatdan chiqardi',
 ready:'ishni yuborishga tayyor deb belgiladi',notReady:'tayyorlik belgisini olib tashladi',
 submitted:'ishni yuborilgan deb belgiladi',reopened:'ishni jarayonga qaytardi',
 published:'maqolani omborga qo‘shdi',deleted:'ishni o‘chirdi'
}
function grouped(items){
 const last=new Map(),groups=[]
 for(const n of items){
  if(n.quiet)continue
  const key=[n.project,n.actor,n.kind,n.member,n.batch||(n.kind==='note'?'notes':n.id),!!n.read_at].join('/')
  const prev=last.get(key)
  if(prev && (n.batch||Date.parse(prev.created_at)-Date.parse(n.created_at)<300000))prev.total++
  else {const row={...n,total:1};last.set(key,row);groups.push(row)}
 }
 return groups
}
export function useInbox(uid){
 const [box,set]=useState(null),[failed,fail]=useState(false)
 const revision=useRef({})
 const queue=useRef(Promise.resolve())
 const send=useCallback((cmd='list',ids=[],pid=null)=>{
  if(!uid||cmd==='read'&&!ids.length)return
  queue.current=queue.current.then(async()=>{
   const {data,error}=syncEnabled
     ? await supabase.rpc('aw_inbox',{cmd,ids,pid,known:revision.current.uid===uid?revision.current.value:null})
     : await supabase.rpc('lab_preview_inbox',{cmd,ids,pid})
   fail(!!error)
   if(!error&&!data.unchanged){revision.current={uid,value:data.revision};set({...data,uid})}
  }).catch(()=>fail(true))
  return queue.current
 },[uid])
 useEffect(()=>{
  if(!uid)return
  const refresh=()=>{if(!document.hidden)send()}
  refresh()
  const timer=setInterval(refresh,15000)
  window.addEventListener('focus',refresh)
  return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh)}
 },[send,uid])
 const current=uid&&box?.uid===uid?box:null
 const items=current?.items||[],groups=grouped(items)
 return {uid,send,groups,failed,loading:!current,muted:current?.muted||[],unread:items.filter(n=>!n.read_at),count:groups.filter(n=>!n.read_at).length}
}
export default function Bell({inbox}){
 const id=useId()
 const {groups,count,send,failed,loading}=inbox
 if(!inbox.uid)return null
 return <>
 <button type="button" className="awBell" aria-label={'Bildirishnomalar, '+count+' ta yangi'} popoverTarget={id}>
 <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8M10 20a2.4 2.4 0 0 0 4 0"/></svg>
 {count>0&&<b>{count>99?'99+':count}</b>}</button>
 <div id={id} popover="auto" className="awInbox">
 <div><strong>Bildirishnomalar</strong>{count>0&&<button onClick={()=>send('all')}>Barchasini o‘qidim</button>}</div>
 {failed?<p role="alert">Yangilab bo‘lmadi. <button onClick={()=>send()}>Qayta urinish</button></p>:!groups.length&&<p>{loading?'Yuklanmoqda…':'Hozircha xabar yo‘q'}</p>}
 {groups.map(n=>{
 const href=n.kind==='orcid'?'/dashboard?orcid=imports':n.deleted?null:n.published?'/works/'+n.published:'/laboratoriya?project='+n.project+(n.member?'&member='+n.member:'')+(n.entry?'&entry='+n.entry:'')
 const Tag=href?'a':'button'
 return <Tag key={n.id} href={href||undefined} className="awNotice" data-new={!n.read_at} onClick={()=>{if(!href&&!n.read_at)send('read',[n.id])}}>
 <strong>{n.actor_name}</strong> {n.total>1?n.total+' ta ':''}{verbs[n.kind]}
 <span>{n.title}</span>
 <small>{new Date(n.created_at).toLocaleString('uz-UZ',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}{!href&&!n.read_at?' · O‘qildi deb belgilash':''}</small>
 </Tag>})}
 </div></>
}
export function useVisibleNotices(send,key){
 useEffect(()=>{
  if(!key)return
  const visible=new Map()
  const observer=new IntersectionObserver(entries=>{
   for(const e of entries){
    if(e.isIntersecting)visible.set(e.target,Date.now())
    else visible.delete(e.target)
   }
  })
  document.querySelectorAll('.lab [data-seen]').forEach(el=>observer.observe(el))
  const timer=setInterval(()=>{
   const ids=new Set()
   for(const [el,start] of visible){
    if(!document.hasFocus()||document.hidden||document.querySelector('.awInbox:popover-open'))visible.set(el,Date.now())
    else if(Date.now()-start>=1500){
     el.dataset.seen?.split(',').filter(Boolean).forEach(x=>ids.add(x))
     visible.set(el,Date.now()+12000)
    }
   }
   if(ids.size)send('read',[...ids])
  },500)
  return ()=>{observer.disconnect();clearInterval(timer)}
 },[send,key])
}
