'use client'
import {useEffect,useState} from 'react'
import {getSessionUser} from '../lib/supabase'
import Link from 'next/link'
import Mark from './Mark'
import Bell from './Notifications'

export default function WorkspaceHeader({section='home',inbox,loggedIn,back,onBack,fromLab=false,children}){
 const [session,setSession]=useState(false)
 useEffect(()=>{if(loggedIn===undefined)getSessionUser().then(u=>setSession(!!u))},[loggedIn])
 const signed=loggedIn??session
 return <header className="aw-header">
  <div className="aw-header-inner">
   <Link href="/" className="aw-brand" aria-label="Ilmiy ombor, bosh sahifa"><span className="aw-brand-icon"><Mark name="books"/></span><span>Ilmiy ombor</span></Link>
   <nav aria-label="Asosiy menyu" className="aw-main-nav">
    <Link href="/" aria-current={section==='home'?'page':undefined}>Ombor</Link>
    <Link href={signed?'/laboratoriya':'/login?next=laboratoriya'} aria-current={section==='lab'?'page':undefined}>Laboratoriya</Link>
    {signed&&<Link href={fromLab?'/dashboard?from=laboratoriya':'/dashboard'} aria-current={section==='dashboard'?'page':undefined}>Dashboard</Link>}
   </nav>
   <div className="aw-header-actions">
    {inbox&&signed&&<Bell inbox={inbox}/>}
    {onBack&&<button type="button" className="aw-icon-action" onClick={onBack} aria-label="Ortga" title="Ortga"><Mark name="back"/></button>}
    {back&&<Link href={back} className="aw-icon-action" aria-label="Ortga" title="Ortga"><Mark name="back"/></Link>}
    {children}
    {!signed&&section!=='login'&&<Link href="/login" className="aw-primary">Kirish</Link>}
   </div>
  </div>
 </header>
}
