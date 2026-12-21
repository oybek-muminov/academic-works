'use client'
import { useWorkFilters } from '../../components/WorkFilters'
import OrcidBadge,{directory} from '../../components/OrcidBadge'
import ProfileAvatar from '../../components/ProfileAvatar'
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import { useRouter, useParams } from 'next/navigation'
import Link from 'next/link'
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
      <header className="bg-white shadow-sm px-6 py-4 flex justify-between items-center">
        <Link href="/" className="text-xl font-bold text-blue-600">Academic Works</Link>
        <button onClick={() => router.back()} className="text-sm text-blue-600 hover:underline">Orqaga</button>
      </header>
      <div className="max-w-5xl mx-auto px-3 py-5 sm:p-6 flex flex-col lg:flex-row gap-6 items-start">
        <div className="w-full lg:w-64 flex-shrink-0">
          <div className="bg-white rounded-xl shadow p-6 lg:sticky lg:top-6">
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
