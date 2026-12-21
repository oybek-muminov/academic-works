'use client'
import OrcidBadge,{directory} from '../../components/OrcidBadge'
import WorkspaceHeader from '../../components/WorkspaceHeader'
import WorkFilter from '../../components/WorkFilter'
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
    <div className="aw-page">
      <WorkspaceHeader section="home" onBack={()=>router.back()}/>
      <div className="aw-dashboard-grid">
        <div className="aw-profile-side">
          <div className="aw-profile-panel">
            {profile && <div className="aw-profile-avatar"><ProfileAvatar url={profile.avatar_url} /></div>}
            <h2 className="aw-profile-name">{profile?.full_name || "Noma'lum"}<OrcidBadge id={profile?.verified_orcid}/></h2>
            {profile?.university && <p className="aw-profile-university">{profile.university}</p>}

          </div>
        </div>
        <div className="aw-dashboard-main">
          {error && <div className="bg-red-50 text-red-600 text-sm rounded-xl p-4 mb-4">{error}</div>}
          {!profile && !error && (
            <div className="bg-white rounded-xl shadow p-6 mb-4 text-sm text-gray-500">Profil topilmadi</div>
          )}
          <h3 className="mb-3 font-semibold text-gray-800">Saytdagi ishlar</h3>
          <WorkFilter search={search} onSearch={setSearch} category={category} onCategory={setCategory}/>
          {filtered.length === 0 ? (
            <div className="aw-empty">
              <p>Hech narsa topilmadi</p>
            </div>
          ) : (
            <div className="aw-work-list">
              {filtered.map(work => (
                <div key={work.id} onClick={() => router.push(`/works/${work.id}`)}
                  onKeyDown={e => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); router.push(`/works/${work.id}`) } }}
                  role="link" tabIndex={0}
                  className="aw-dashboard-row cursor-pointer">
                  <div className="flex justify-between items-start gap-3">
                    <div className="flex-1">

                      <h3 className="font-semibold text-gray-800">{work.title}</h3>
                      {work.authors && <p className="aw-byline">{namesInOrder(work.authors).join(', ')}</p>}
                      {(visibleCategory(work.category_id) || work.journal || work.doi) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {(visibleCategory(work.category_id)||work.journal) && <span className="aw-meta">{[visibleCategory(work.category_id),work.journal].filter(Boolean).join(" · ")}</span>}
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
