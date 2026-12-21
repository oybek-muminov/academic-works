'use client'
import { useWorkFilters } from '../../components/WorkFilters'
import OrcidBadge,{directory} from '../../components/OrcidBadge'
import ProfileAvatar from '../../components/ProfileAvatar'
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { useRouter, useParams } from 'next/navigation'
import Link from 'next/link'
import Mark from '../../components/Mark'
import DocumentRow from '../../components/DocumentRow'

const WORK_COLUMNS = 'id,user_id,title,description,authors,category_id,journal,doi,file_url,file_name,created_at'

export default function UserProfile() {
  const { id } = useParams()
  const router = useRouter()
  const [profile, setProfile] = useState(null)
  const [works, setWorks] = useState([])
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


  const {controls,filtered}=useWorkFilters(works)

  if (loading) return <div className="min-h-screen flex items-center justify-center">Yuklanmoqda...</div>

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-5xl mx-auto px-3 py-5 sm:p-6 flex flex-col lg:flex-row gap-6 items-start">
        <div className="w-full lg:w-64 flex-shrink-0 lg:sticky lg:top-6">
          <div className="bg-white rounded-xl shadow px-4 pt-2 pb-6">
            <div className="flex items-center justify-between mb-3 text-[#245e4e]">
              <button type="button" onClick={() => window.history.length > 1 ? router.back() : router.replace('/')}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-medium hover:underline">
                <Mark name="back"/> Orqaga
              </button>
              <Link href="/" aria-label="Bosh sahifa" title="Bosh sahifa"
                className="grid size-11 place-items-center rounded-lg hover:bg-gray-50">
                <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round">
                  <path d="M3 10 12 3l9 7v11h-6v-7H9v7H3Z"/>
                </svg>
              </Link>
            </div>
            {profile && <div className="mb-4"><ProfileAvatar url={profile.avatar_url} /></div>}
            <h2 className="font-bold text-center text-lg mb-1">{profile?.full_name || "Noma'lum"}<OrcidBadge id={profile?.verified_orcid}/></h2>
            {profile?.university && <p className="text-sm text-gray-500 text-center mb-1">{profile.university}</p>}

          </div>
        </div>
        <div className="flex-1 min-w-0 w-full">
          {error && <div className="bg-red-50 text-red-600 text-sm rounded-xl p-4 mb-4">{error}</div>}
          {!profile && !error && (
            <div className="bg-white rounded-xl shadow p-6 mb-4 text-sm text-gray-500">Profil topilmadi</div>
          )}
          <h3 className="mb-3 font-semibold text-gray-800">Saytdagi ishlar</h3>
          {controls}
        {filtered.length === 0 ? (
            <div className="bg-white rounded-xl shadow p-12 text-center text-gray-500">
              <p>Hech narsa topilmadi</p>
            </div>
          ) : (
            <div>
              {filtered.map(({w,facets})=><DocumentRow key={w.id} w={w} facets={facets}/>)}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
