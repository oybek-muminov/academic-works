'use client'
import { watchPublicWorks } from '../lib/publicWorks'
import Bell,{useInbox} from '../components/Notifications'
import { useEffect, useState } from 'react'
import { getSessionUser } from '../lib/supabase'
import Link from 'next/link'
import Eye from './Eye'
import Authors, { namesInOrder } from './Authors'
import DoiLink from './DoiLink'
import { doiUrl, CATEGORIES, matchesWork, visibleCategory } from '../lib/works'
import { openWorkFile } from '../lib/files'

export default function HomeClient({ works: initialWorks = [], initialError = false }) {
  const [works, setWorks] = useState(initialWorks)
  const [failed, setFailed] = useState(initialError)
  useEffect(() => watchPublicWorks(result => {
    if (!result.failed) setWorks(result.works)
    setFailed(result.failed)
  }), [])
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState(0)
  const [user, setUser] = useState(null)
  const inbox = useInbox(user?.id)
  const [expandedId, setExpandedId] = useState(null)
  useEffect(() => {
    let active = true
    getSessionUser().then(currentUser => {
      if (active) setUser(currentUser)
    })
    return () => {
      active = false
    }
  }, [])

  const filtered = works.filter(w => matchesWork(w, { search, category }))

  const handleOpenFile = async (work) => {
    try {
      await openWorkFile(work.file_url, work.file_name)
    } catch (err) {
      alert(err.message)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-[#24333f] px-4 py-5 sm:px-6">
        <div className="max-w-[850px] mx-auto">
          <div className="flex justify-between items-center gap-3 mb-3 flex-wrap">
            <h1 className="text-xl font-semibold text-white">
              <Link href="/" className="hover:underline">Ilmiy ishlar bazasi</Link>
            </h1>
            <div className="flex items-center gap-2 flex-shrink-0">
              <div className="text-white"><Bell inbox={inbox}/></div>
              <Link href={user ? '/laboratoriya' : '/login?next=laboratoriya'} className="border border-white text-white px-3 py-2 rounded-lg text-sm hover:bg-blue-700">
                Laboratoriya{inbox.unread.some(n=>n.project&&!n.deleted&&!n.published)&&<i className="awDot"/>}
              </Link>
              {user ? (
                <Link href="/dashboard" className="bg-white text-blue-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-50">Dashboard</Link>
              ) : (
                <Link href="/login" className="bg-white text-blue-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-50">Kirish</Link>
              )}
            </div>
          </div>
          <input
            type="text"
            aria-label="Maqola nomi yoki muallif ismi bo'yicha qidirish"
            placeholder="Maqola nomi yoki muallif ismi bo'yicha qidirish..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full px-4 py-2 border border-blue-400 rounded-lg outline-none focus:border-white bg-white bg-opacity-90 text-gray-700"
          />
        </div>
      </header>

      <div className="max-w-[850px] mx-auto px-4 py-6 sm:px-6">
        <div className="flex gap-2 mb-6 flex-wrap">
          {CATEGORIES.map((cat, i) => (
            <button key={i} onClick={() => setCategory(i)} aria-pressed={category === i}
              className={`px-4 py-2 rounded-md text-sm font-medium transition ${category === i ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-100 shadow-sm'}`}>
              {cat}
            </button>
          ))}
        </div>

        {failed && (
          <div className="bg-red-50 text-red-600 text-sm rounded-lg p-4 mb-4">
            Ishlarni yuklab bo&apos;lmadi. Qayta urinib ko&apos;ring.
          </div>
        )}

        {!failed && filtered.length === 0 ? (
          <div className="text-center text-gray-500 py-12">
            <p>Hech narsa topilmadi</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-200 overflow-hidden rounded-lg border border-gray-200 bg-white">
            {filtered.map(work => (
              <div key={work.id} className="bg-white p-4 sm:p-5 hover:bg-gray-50">
                <div className="relative flex justify-between items-start">
                  <div className="min-w-0 flex-1 pr-3 break-words">
                    {visibleCategory(work.category_id) && (
                      <div className="flex items-center gap-2 mb-1">
                        <span className="bg-blue-100 text-blue-700 text-xs px-2 py-1 rounded-md">{visibleCategory(work.category_id)}</span>
                      </div>
                    )}
                    <h3 className="font-semibold text-gray-800"><button type="button" className="text-left after:absolute after:inset-0 after:content-[''] cursor-pointer hover:underline" aria-expanded={expandedId === work.id} onClick={() => setExpandedId(expandedId === work.id ? null : work.id)}>{work.title}</button></h3>
                    {work.authors && <p className="text-xs text-gray-500 mt-1">{namesInOrder(work.authors).join(', ')}</p>}

                    {(work.journal || work.doi) && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {work.journal && <span className="text-xs text-gray-500">{work.journal}</span>}
                        {work.doi && <span className="relative z-10"><DoiLink doi={work.doi} /></span>}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-2 items-end flex-shrink-0">
                    {expandedId === work.id && !doiUrl(work.doi) && (work.file_url ? (
                      <button
                        type="button"
                        onClick={() => handleOpenFile(work)}
                        aria-label="Hujjatni ko‘rish" title="Ko‘rish" className="relative z-10 grid size-11 place-items-center rounded-lg text-blue-700 hover:bg-blue-100">
                        <Eye />
                      </button>
                    ) : (
                      <span className="border border-gray-200 px-4 py-2 text-xs text-gray-400 whitespace-nowrap">Fayl yo&apos;q</span>
                    ))}

                  </div>
                </div>
                {expandedId === work.id && <Authors workId={work.id} value={work.authors} />}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
