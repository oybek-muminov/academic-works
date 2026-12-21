'use client'
import {useEffect,useState} from 'react'
import {supabase,getCurrentUser} from '../../lib/supabase'
import {verifiedOrcid} from '../../lib/orcidAuth'
import Link from 'next/link'

export default function Finish(){
  const [error,setError]=useState('')
  useEffect(()=>{
    let active=true
    async function finish(){
      const params=new URLSearchParams(location.search)
      const lab=params.get('next')==='laboratoriya'
      const link=params.get('link')==='1'
      const failed=params.has('error')||new URLSearchParams(location.hash.slice(1)).has('error')
      const user=await getCurrentUser()
      const orcid=verifiedOrcid(user)
      if(failed||!orcid)throw Error('ORCID tasdiqlanmadi. Avvalgi hisobingiz bo‘lsa, uning profilidan ulang.')
      const {data:profile,error}=await supabase.from('profiles').select('full_name,university,orcid').eq('id',user.id).maybeSingle()
      if(error)throw Error('Profilni yuklab bo‘lmadi.')
      const info=(!profile?.full_name||(!profile?.university&&!profile?.orcid))
        ?await fetch('/api/orcid/'+orcid+'/profile').then(r=>r.json()).catch(()=>({})):{}
      if(!active)return
      const name=profile?.full_name||info.name||''
      const record={id:user.id,orcid}
      if(!profile?.full_name)record.full_name=name
      if(!profile?.university&&info.university)record.university=info.university
      const saved=profile?.orcid===orcid&&Object.keys(record).length===2?{}:await supabase.from('profiles').upsert(record)
      if(saved.error)throw Error('Profilni saqlab bo‘lmadi.')
      const target=lab?'/laboratoriya':'/dashboard'
      const settings='/profile?initial='+(link?'0':'1')+(lab?'&from=laboratoriya':'')
      if(active)location.replace(link||!name||!profile?.orcid?settings:target)
    }
    finish().catch(e=>{if(active)setError(e.message)})
    return ()=>{active=false}
  },[])
  return <main className="max-w-md mx-auto p-8">{error?<><p role="alert">{error}</p><Link href="/login">Kirishga qaytish</Link></>:'ORCID tekshirilmoqda…'}</main>
}
