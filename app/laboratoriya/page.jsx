'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { getCurrentUser, supabase } from '../lib/supabase'

export default function Laboratory() {
  const router = useRouter()
  const [preview, setPreview] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') {
        active = false
        setPreview('')
        router.replace('/login?next=laboratoriya')
      }
    })
    async function open() {
      const user = await getCurrentUser()
      if (!active) return
      if (!user) return router.replace('/login?next=laboratoriya')
      const module = await import('./preview')
      if (active) setPreview(module.default)
    }
    open().catch(() => { if (active) setFailed(true) })
    return () => { active = false; subscription.unsubscribe() }
  }, [router])
  return <main className="flex h-dvh flex-col bg-gray-50">
    <header className="bg-[#24333f] text-white">
      <div className="mx-auto flex max-w-[850px] items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" aria-label="Ilmiy omborga qaytish" className="flex items-center gap-3 font-semibold">
          <span className="rounded border border-gray-400 px-1.5 py-1 text-sm">AW</span> Laboratoriya
        </Link>
        <Link href="/profile" className="rounded-md border border-gray-400 px-4 py-1.5 text-sm">Profil</Link>
      </div>
    </header>
    {preview ? <iframe title="Laboratoriya" className="min-h-0 w-full flex-1 border-0"
        sandbox="allow-scripts allow-downloads allow-forms allow-popups" srcDoc={preview} />
      : <p role="status" className="m-auto">{failed ? 'Sahifa ochilmadi. Qayta urinib ko‘ring.' : 'Yuklanmoqda…'}</p>}
    {preview && <small className="pb-2 text-center text-gray-500">Sinov rejimi · O‘zgarishlar saqlanmaydi</small>}
  </main>
}
