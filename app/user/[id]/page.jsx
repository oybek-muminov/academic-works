'use client'
import OrcidBadge,{directory} from '../../components/OrcidBadge'
import ProfileAvatar from '../../components/ProfileAvatar'
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { useRouter, useParams } from 'next/navigation'
import Link from 'next/link'
import { CATEGORIES, matchesWork, visibleCategory } from '../../lib/works'
import DoiLink from '../../components/DoiLink'
import { namesInOrder } from '../../lib/authorNames'

const WORK_COLUMNS = 'id,user_id,title,authors,category_id,journal,doi,file_url,file_name,created_at'

export default function UserProfile() {
  const { id } = useParams()
  const router = useRouter()
  const [profile, setProfile] = useState(null)
  const [works, setWorks] = useState([])
  const [category, setCategory] = useState(0)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    const fetchData = async () => {
      if(!/^[a-f0-9-]{36}$/i.test(id)){setLoading(false);return}
    const { data: linked } = await supabase.from('work_authors').select('work_id').eq('profile_id', id)
    const ids = (linked || []).map(a=>a.work_id)
    const filter = 'user_id.eq.' + id + (ids.length ? ',id.in.(' + ids.join(',') + ')' : '')
      const [profileResult, worksResult] = await Promise.all([
        directory(id).maybeSingle(),
        supabase
          .from('works')
          .select(WORK_COLUMNS + ',work_authors(profile_id)')
          .or(filter)
          .eq('is_public', true)
          .order('created_at', { ascending: false }),
      ])

      if (!active) return

      if (profileResult.error) {
        console.error('Profile fetch failed:', profileResult.error)
        setError("Profilni yuklab bo'lmadi.")
        setLoading(false)
        return
      }

      if (worksResult.error) console.error('Works fetch failed:', worksResult.error)

      setProfile(profileResult.data)
      setWorks((worksResult.data || []).filter(w=>w.user_id===id || !w.work_authors?.length || w.work_authors.some(a=>a.profile_id===id)))
      setLoading(false)
    }

    fetchData()

    return () => {
      active = false
    }
  }, [id])


  const filtered = works.filter(w => matchesWork(w, { search, category }))

  if (loading) return <div className="min-h-screen flex items-center justify-center">Yuklanmoqda...</div>

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm px-6 py-4 flex justify-between items-center">
        <Link href="/" className="text-xl font-bold text-blue-600">Academic Works</Link>
        <button onClick={() => router.back()} className="text-sm text-blue-600 hover:underline">Orqaga</button>
      </header>
      <div className="max-w-5xl mx-auto p-6 flex flex-col lg:flex-row gap-6 items-start">
        <div className="w-full lg:w-64 flex-shrink-0">
          <div className="bg-white rounded-xl shadow p-6 lg:sticky lg:top-6">
            {profile && <div className="mb-4"><ProfileAvatar url={profile.avatar_url} /></div>}
            <h2 className="font-bold text-center text-lg mb-1">{profile?.full_name || "Noma'lum"}<OrcidBadge id={profile?.verified_orcid}/></h2>
            {profile?.university && <p className="text-sm text-gray-500 text-center mb-1">{profile.university}</p>}

          </div>
        </div>
        <div className="flex-1 w-full">
          {error && <div className="bg-red-50 text-red-600 text-sm rounded-xl p-4 mb-4">{error}</div>}
          {!profile && !error && (
            <div className="bg-white rounded-xl shadow p-6 mb-4 text-sm text-gray-500">Profil topilmadi</div>
          )}
          <h3 className="mb-3 font-semibold text-gray-800">Saytdagi ishlar</h3>
          <input
            type="text"
            aria-label="Ishlar ichida qidirish"
            placeholder="Ishlar ichida qidirish..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full px-4 py-2 border border-gray-200 rounded-xl outline-none focus:border-blue-500 bg-gray-50 mb-4"
          />
          <div className="flex gap-2 mb-4 flex-wrap">
            {CATEGORIES.map((cat, i) => (
              <button key={i} onClick={() => setCategory(i)} aria-pressed={category === i}
                className={`px-3 py-1.5 rounded-full text-sm font-medium transition ${category === i ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-100 shadow-sm'}`}>
                {cat}
              </button>
            ))}
          </div>
          {filtered.length === 0 ? (
            <div className="bg-white rounded-xl shadow p-12 text-center text-gray-500">
              <p>Hech narsa topilmadi</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map(work => (
                <div key={work.id} onClick={() => router.push(`/works/${work.id}`)}
                  onKeyDown={e => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); router.push(`/works/${work.id}`) } }}
                  role="link" tabIndex={0}
                  className="bg-white rounded-xl shadow p-5 cursor-pointer hover:shadow-md transition">
                  <div className="flex justify-between items-start gap-3">
                    <div className="flex-1">
                      {visibleCategory(work.category_id) && (
                        <div className="flex items-center gap-2 mb-1">
                          <span className="bg-blue-100 text-blue-700 text-xs px-2 py-1 rounded-full">{visibleCategory(work.category_id)}</span>
                        </div>
                      )}
                      <h3 className="font-semibold text-gray-800">{work.title}</h3>
                      {work.authors && <p className="text-xs text-gray-500 mt-1">{namesInOrder(work.authors).join(', ')}</p>}
                      {(work.journal || work.doi) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {work.journal && <span className="text-xs text-gray-500">{work.journal}</span>}
                          {work.doi && <DoiLink doi={work.doi} stopPropagation />}
                        </div>
                      )}
                    </div>

                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
