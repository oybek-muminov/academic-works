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
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-gray-600">
      <Link href="/" className="font-semibold text-blue-700">← Ilmiy ombor</Link>
      <span>Sinov rejimi · O‘zgarishlar saqlanmaydi</span>
    </div>
    {preview ? <iframe title="Laboratoriya" className="min-h-0 w-full flex-1 border-0"
        sandbox="allow-scripts allow-downloads allow-forms allow-popups" srcDoc={preview} />
      : <p role="status" className="m-auto">{failed ? 'Sahifa ochilmadi. Qayta urinib ko‘ring.' : 'Yuklanmoqda…'}</p>}
  </main>
}
