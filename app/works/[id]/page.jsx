'use client'
import Eye from '../../components/Eye'
import { useState, useEffect } from 'react'
import { getCurrentUser, supabase } from '../../lib/supabase'
import { useRouter, useParams } from 'next/navigation'
import Link from 'next/link'
import Authors from '../../components/Authors'
import { doiUrl, visibleCategory } from '../../lib/works'
import { openWorkFile } from '../../lib/files'
import DoiLink from '../../components/DoiLink'

const WORK_COLUMNS = 'id,user_id,title,description,authors,category_id,journal,doi,file_url,file_name,is_public,created_at'

export default function WorkDetail() {
  const { id } = useParams()
  const router = useRouter()
  const [work, setWork] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    const fetchWork = async () => {
      const [{ data: work, error: workError }, currentUser] = await Promise.all([
        supabase.from('works').select(WORK_COLUMNS).eq('id', id).maybeSingle(),
        getCurrentUser()
      ])

      if (!active) return

      if (workError) {
        console.error('Work fetch failed:', workError)
        setError("Ishni yuklab bo'lmadi.")
        setLoading(false)
        return
      }

      if (!work) { router.push('/'); return }

      const isOwner = currentUser?.id === work.user_id
      if (!work.is_public && !isOwner) {
        setError("Bu ish shaxsiy yoki mavjud emas.")
        setLoading(false)
        return
      }

      setWork(work)
      if(currentUser){
        supabase.rpc('lab_preview_inbox').then(({data})=>{
          const ids=data?.items?.filter(n=>n.published===id&&!n.read_at).map(n=>n.id)
          if(active&&ids?.length)return supabase.rpc('lab_preview_inbox',{cmd:'read',ids})
        })
      }


      setLoading(false)
    }

    fetchWork()

    return () => {
      active = false
    }
  }, [id, router])

  const handleOpenFile = async () => {
    try {
      await openWorkFile(work?.file_url, work?.file_name)
    } catch (err) {
      alert(err.message)
    }
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center">Yuklanmoqda...</div>

  if (!work) return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm px-6 py-4 flex justify-between items-center">
        <Link href="/" className="text-xl font-bold text-blue-600">Bosh sahifa</Link>
      </header>
      <div className="max-w-3xl mx-auto p-6">
        <div className="bg-white rounded-xl shadow p-6 text-gray-600">{error || "Ish topilmadi."}</div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm px-6 py-4 flex justify-between items-center">
        <Link href="/" className="text-xl font-bold text-blue-600">Bosh sahifa</Link>
        <button onClick={() => router.back()} className="text-sm text-blue-600 hover:underline">Orqaga</button>
      </header>
      <div className="max-w-3xl mx-auto p-6 space-y-4">
        <div className="bg-white rounded-xl shadow p-6">
          {visibleCategory(work.category_id) && (
            <span className="bg-blue-100 text-blue-700 text-xs px-2 py-1 rounded-full">{visibleCategory(work.category_id)}</span>
          )}
          <h2 className="text-xl font-bold mt-3 mb-2">{work.title}</h2>
          {work.description && <p className="text-gray-600 mb-3">{work.description}</p>}

          {work.journal && <p className="text-sm text-gray-600 mb-2">{work.journal}</p>}
          {work.doi && <div className="mb-4"><DoiLink doi={work.doi} /></div>}
          <p className="text-xs text-gray-500 mb-4">{new Date(work.created_at).toLocaleDateString('uz')}</p>
          {doiUrl(work.doi) ? null : work.file_url ? (
            <button type="button" onClick={handleOpenFile} aria-label="Hujjatni ko‘rish" title="Ko‘rish" className="grid size-11 shrink-0 place-items-center rounded-lg text-blue-700 hover:bg-blue-100"><Eye /></button>
          ) : (
            <p className="text-sm text-gray-500">
              Fayl yuklanmagan.
            </p>
          )}
        </div>
        <section className="rounded-lg border border-gray-200 bg-white p-5">
          <h3 className="font-semibold">Mualliflar</h3>
          <Authors workId={work.id} value={work.authors} />
        </section>
      </div>
    </div>
  )
}
