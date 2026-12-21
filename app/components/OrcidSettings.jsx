'use client'
import {useEffect,useState,useRef} from 'react'
import Link from 'next/link'
import {supabase} from '../lib/supabase'

export function OrcidReminder({uid}){
  const key='aw-orcid-reminder:'+uid
  const [show,setShow]=useState(false)
  useEffect(()=>{
    try{setShow(Number(localStorage.getItem(key)||0)<=Date.now())}
    catch{setShow(true)}
  },[key])
  function later(){
    try{localStorage.setItem(key,String(Date.now()+14*86400000))}catch{}
    setShow(false)
  }
  if(!show)return null
  return <aside className="max-w-6xl mx-auto px-4 pt-4">
    <div className="rounded-xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
      <div><strong>ORCID hisobingizni ulang</strong>
        <p className="text-gray-600 mt-1">Profilingizni tasdiqlang va nashrlaringizni ORCID’dan oling.</p>
      </div>
      <div className="flex items-center gap-4">
        <Link className="bg-[#24333f] text-white py-2 px-4 rounded-lg" href="/profile#orcid">ORCID bilan ulash</Link>
        <button onClick={later}>Keyinroq</button>
      </div>
    </div>
  </aside>
}

export function OrcidSettings({id,uid,disabled,onBusy,emailMissing,setContact,onApplied}){
  const details=useRef(null)
  const [data,update]=useState(null)
  const [busy,setBusy]=useState(false)
  const [message,tell]=useState('')
  const [failed,fail]=useState(false)
  useEffect(()=>{
    let active=true
    async function load(){
      let result=await supabase.rpc('aw_orcid_sync')
      if(active&&!result.error&&!result.data?.checked&&!result.data?.failed)
        result=await supabase.rpc('aw_orcid_sync',{run_now:true})
      if(!active)return
      update(result.data)
      fail(!!result.error||!!result.data?.failed||new URLSearchParams(location.search).get('retry')==='1')
    }
    load().catch(()=>{if(active)fail(true)})
    return ()=>{active=false}
  },[id,uid])
  useEffect(()=>{
    if(emailMissing&&!data?.failed&&data?.emails?.length===1)
      setContact(old=>old||data.emails[0])
  },[data,emailMissing,setContact])
  async function sync(){
    setBusy(true)
    onBusy(true)
    tell('')
    try{
      const {data:info,error}=await supabase.rpc('aw_orcid_sync',{run_now:true})
      if(error||!info||info.failed)throw Error()
      const fields={orcid:id}
      if(info.name?.trim())fields.full_name=info.name.trim()
      if(info.university?.trim())fields.university=info.university.trim()
      const saved=await supabase.from('profiles').update(fields).eq('id',uid).select('id').single()
      if(saved.error||!saved.data)throw Error()
      onApplied(fields)
      update(info)
      fail(false)
      tell(info.name||info.university?'Profil yangilandi.':'Ism yoki universitet haqida ochiq ma’lumot topilmadi.')
    }catch{fail(true)}finally{setBusy(false);onBusy(false)}
  }
  return <div className="space-y-2 text-sm">
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <a className="inline-flex gap-2 items-center text-[#245e4e]" href={'https://orcid.org/'+id} target="_blank" rel="noopener noreferrer">
        <span className="grid size-6 place-items-center rounded-full bg-[#a6ce39] text-[#193040] font-semibold">iD</span>{id}
      </a>
      <button type="button" className="rounded-lg bg-[#245e4e] px-3 py-2 text-white disabled:opacity-60" disabled={disabled||busy||(!data&&!failed)} onClick={sync}>{busy?'Yangilanmoqda…':'Sinxronlash'}</button>
    </div>
    <div role="status" className="text-xs text-gray-600">
      {failed?'ORCID ulangan. Ma’lumotlarni yangilash uchun qayta sinxronlang.':message}
      {data?.added>0&&<p>Shaxsiy ro‘yxatga {data.added} ta nashr qo‘shildi.</p>}
      {data?.more&&<p>Qolgan nashrlar navbatda.</p>}
    </div>
    {emailMissing&&data?.emails?.length>1&&<select aria-label="ORCID emailini tanlash" defaultValue="" onChange={e=>setContact(e.target.value)} className="w-full rounded-lg border p-2">
      <option value="">ORCID emailini tanlang</option>
      {data.emails.map(email=><option key={email} value={email}>{email}</option>)}
    </select>}
    {data?.details?.length>0&&<>
      <button type="button" className="text-xs text-[#245e4e] underline" onClick={()=>details.current?.showModal()}>ORCID’dagi boshqa ma’lumotlar</button>
      <dialog ref={details} aria-label="ORCID ma’lumotlari" className="m-auto max-h-[80dvh] w-[92%] max-w-md rounded-xl p-5 backdrop:bg-black/25" onClick={e=>{if(e.target===details.current)details.current.close()}}>
        {data.details.map((row,i)=><p key={i} className="py-1">{row.label} · {row.value}</p>)}
        <button type="button" className="mt-3 rounded-lg bg-[#245e4e] px-4 py-2 text-white" onClick={()=>details.current.close()}>Yopish</button>
      </dialog>
    </>}
    {data?.matches?.map((wid,i)=><Link className="block underline" key={wid} href={'/works/'+wid}>Ombordagi mos nashrni tekshirish · {i+1}</Link>)}
  </div>
}
