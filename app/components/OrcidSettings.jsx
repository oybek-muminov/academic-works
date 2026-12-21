'use client'
import {useEffect,useState} from 'react'
import Link from 'next/link'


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

export function OrcidSettings({id,name,university,onName,onUniversity}){
  const [data,update]=useState(null)
  const [busy,setBusy]=useState(false)
  const [error,fail]=useState(false)
  useEffect(()=>{
    let active=true
    if(active)update({})
    return ()=>{active=false}
  },[])
  async function sync(){
    setBusy(true)
    try{
      const response=await fetch('/api/orcid/'+id+'/profile')
      const info=await response.json()
      if(!response.ok||!('name' in info))throw Error()
      update(info)
      if(info.name===name&&info.university===university)update({...info,same:true})
      fail(false)
    }catch{fail(true)}finally{setBusy(false)}
  }
  return <div className="mt-3 text-sm space-y-2 rounded-xl bg-slate-50 p-3">
    <p>ORCID’dagi ism va universitetni solishtiring.</p>
    {data?.checked&&<p className="text-xs text-gray-600">Oxirgi sinxronlash · {new Date(data.checked).toLocaleString('uz-UZ')}</p>}
    <button type="button" className="rounded-lg bg-[#35576b] px-4 py-2 text-white disabled:opacity-60" disabled={busy||(!data&&!error)} onClick={sync}>{busy?'Tekshirilmoqda…':'Profilni sinxronlashtirish'}</button>
    <div role="status">{data?.same&&!error&&"Ma’lumotlar bir xil."}
      {error||data?.failed?'ORCID bilan bog‘lanib bo‘lmadi. Keyinroq qayta urining.':data?.checked&&
        <p>{data.cached?'So‘nggi natija. ':''}{data.added?data.added+' ta nashr shaxsiy ro‘yxatga qo‘shildi.':'Yangi nashr topilmadi.'} {data.more?'Qolganlari navbatda.':''}</p>}
    </div>
    {data?.matches?.map((id,i)=><Link className="block underline" key={id} href={'/works/'+id}>Ombordagi mos nashrni tekshirish · {i+1}</Link>)}
    {[[data?.name,name,onName,'Ism-familiya'],[data?.university,university,onUniversity,'Universitet']].map(([value,old,apply,label])=>
      value&&value!==old?<div key={label} className="border-t pt-2">
        <p className="text-gray-500">{label} · ORCID</p>
        <p>{value}</p>
        <button type="button" className="font-semibold text-blue-700 py-1" onClick={()=>apply(value)}>Profilga qo‘yish</button>
        <small className="block">Tasdiqlash uchun profilni saqlang.</small>
      </div>:null)}
  </div>
}
