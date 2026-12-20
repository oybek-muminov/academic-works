'use client'
import {useState,useEffect} from 'react'
import {supabase} from '../lib/supabase'
import {provider,returnPath} from '../lib/orcidAuth'

export default function OrcidLogin({link=false,disabled=false}){
  const [enabled,setEnabled]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{
    supabase.rpc('orcid_login_enabled').then(({data})=>setEnabled(data===true))
  },[])
  if(!enabled)return null
  async function start(){
    setBusy(true)
    const params=new URLSearchParams(window.location.search)
    const lab=params.get(link?'from':'next')==='laboratoriya'
    const config={provider,options:{redirectTo:window.location.origin+returnPath(lab,link),scopes:'openid'}}
    try{
      const result=link?await supabase.auth.linkIdentity(config):await supabase.auth.signInWithOAuth(config)
      if(result.error)throw result.error
    }catch{
      setError('ORCID bilan bog‘lanib bo‘lmadi. Keyinroq qayta urinib ko‘ring.')
      setBusy(false)
    }
  }
  return <div className="my-4">
    <button type="button" disabled={busy||disabled} onClick={start} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#24333f] py-3 font-semibold text-white disabled:opacity-50">
      <span aria-hidden="true" className="rounded-full bg-[#a6ce39] text-[#193040] px-1.5">iD</span>
      {link?'ORCID hisobini ulash':'ORCID orqali kirish'}
    </button>
    {error&&<p role="alert" className="text-red-700 text-sm">{error}</p>}
    {!link&&<p className="mt-3 text-sm text-gray-600">Avval email bilan hisob ochgan bo‘lsangiz, o‘sha hisobga kirib profil orqali ORCIDni ulang.</p>}
  </div>
}
