'use client'
import { useWorkFilters } from '../components/WorkFilters'
import {syncEnabled} from '../lib/syncEnabled'
import { publicWorksChanged } from '../lib/publicWorks'
import { OrcidReminder } from '../components/OrcidSettings'
import { verifiedOrcid } from '../lib/orcidAuth'
import Bell,{useInbox} from '../components/Notifications'
import Mark from '../components/Mark'
import ProfileAvatar from '../components/ProfileAvatar'
import { useState, useEffect, useCallback, useRef } from 'react'
import { getSessionUser, supabase } from '../lib/supabase'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { CATEGORY_OPTIONS, doiApiPath, isValidDoi, normalizeDoi, categoryFromCrossrefType } from '../lib/works'
import { categoryFromOrcidType, findSiteMatch, possibleDuplicate, orcidUrl } from '../lib/orcid'
import { discardRejected } from '../lib/uploadQueue'
import { storagePath } from '../lib/filePath'
import DocumentRow from '../components/DocumentRow'
import dynamic from 'next/dynamic'
const AuthorReview=dynamic(()=>import('../components/AuthorReview'))
const OrcidWorks=dynamic(()=>import('../components/OrcidWorks'),{loading:()=> <p>Yuklanmoqda…</p>})

const MAX_FILE_MB = 20

export default function AccountPage() {
  const router = useRouter()
  const [user, setUser] = useState(null)
  const inbox = useInbox(user?.id)
  const [works, setWorks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState(1)
  const [file, setFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [authors, setAuthors] = useState('')
  const [tab, setTab] = useState('works')
  const [isPublic, setIsPublic] = useState(false)
  const [profile, setProfile] = useState(null)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [avatarError, setAvatarError] = useState('')
  const avatarInput = useRef(null)
  const [doi, setDoi] = useState('')
  const [journal, setJournal] = useState('')
  const [doiYear, setDoiYear] = useState(null)
  const [doiLoading, setDoiLoading] = useState(false)
  const [doiMessage, setDoiMessage] = useState('')
  const [doiError, setDoiError] = useState(false)
  const fileInputRef = useRef(null)
  const lastHydratedDoi = useRef('')

  const fetchWorks = useCallback(async (userId) => {
    let query
    if(syncEnabled)query=supabase.rpc('aw_my_works')
    else {
      const {data:linked}=await supabase.from('work_authors').select('work_id').eq('profile_id',userId)
      const ids=(linked||[]).map(row=>row.work_id)
      query=supabase.from('works').select('id,user_id,title,description,authors,category_id,is_public,file_url,file_name,doi,journal,created_at')
        .or('user_id.eq.'+userId+(ids.length?',id.in.('+ids.join(',')+')':''))
    }
    const { data, error } = await (syncEnabled ? query.select('id,user_id,title,description,authors,category_id,is_public,file_url,file_name,doi,journal,created_at') : query)
      .order('created_at', { ascending: false })
    if (error) {
      console.error('Works fetch failed:', error)
      setError("Ishlarni yuklab bo'lmadi. Qayta urinib ko'ring.")
    } else {
      setWorks(data || [])
    }
    setLoading(false)
  }, [])

  const fetchProfile = useCallback(async (userId) => {
    const { data } = await supabase
      .from('profiles')
      .select('id,full_name,username,university,avatar_url,orcid')
      .eq('id', userId)
      .maybeSingle()
    setProfile(data)
  }, [])


  async function clearOldAvatar(url) {
    if (!url) return
    try {
      const path = storagePath(url)
      if (!path?.startsWith('avatars/' + user.id + '.') || path.split('/').length !== 2) return
      const { error, data } = await supabase.storage.from('works-files').remove([path])
      if (error || !data?.length) throw new Error()
    } catch {
      setAvatarError('Profil yangilandi, ammo avvalgi rasmni fayl omboridan o‘chirib bo‘lmadi.')
    }
  }

  async function changeAvatar(file) {
    if (!user || uploadingAvatar) return
    const old = profile?.avatar_url
    setAvatarError('')
    if (!file && (!old || !window.confirm('Profil rasmini olib tashlaysizmi?'))) return
    if (file && !file.type.startsWith('image/')) return setAvatarError('Faqat rasm tanlang.')
    if (file && file.size > MAX_FILE_MB * 1024 * 1024) return setAvatarError('Rasm hajmi 20 MB dan oshmasligi kerak.')
    setUploadingAvatar(true)
    try {
      let next = null
      if (file) {
        const bucket = supabase.storage.from('works-files')
        const ext = file.name.match(/\.([a-z0-9]{1,10})$/i)?.[1] || 'img'
        const path = 'avatars/' + user.id + '.' + crypto.randomUUID() + '.' + ext
        const uploaded = await bucket.upload(path,file)
        if (uploaded.error) throw new Error()
        next = bucket.getPublicUrl(path).data.publicUrl
      }
      // A stale tab must not detach a more recently uploaded photo.
      const query = old
        ? supabase.from('profiles').update({avatar_url:next}).eq('id',user.id).eq('avatar_url',old)
        : supabase.from('profiles').upsert({id:user.id,avatar_url:next})
      const {data,error} = await query.select('avatar_url').single()
      if (error || !data || data.avatar_url !== next) {
        if (error?.code === 'PGRST116') {
          await clearOldAvatar(next)
          await fetchProfile(user.id)
        }
        throw new Error()
      }
      setProfile(prev=>({...prev,avatar_url:next}))
      await clearOldAvatar(old)
    } catch {
      setAvatarError('Profil rasmini yangilab bo‘lmadi. Qayta urinib ko‘ring.')
    } finally {
      setUploadingAvatar(false)
    }
  }

  const fetchDoiData = async (value) => {
    const response = await fetch(`/api/doi/${doiApiPath(value)}`)
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || "Crossref'da topilmadi.")
    return data
  }

  const generation = useRef(0)
  const manual = useRef(new Set())
  const pending = useRef(null)
  function changeDoi(raw) {
    if (normalizeDoi(raw) !== normalizeDoi(doi)) {
      generation.current++
      pending.current = null
      setDoiLoading(false)
      if (!manual.current.has('title')) setTitle('')
      if (!manual.current.has('authors')) setAuthors('')
      if (!manual.current.has('category')) setCategoryId(1)
      setJournal('')
      setDoiYear(null)
      lastHydratedDoi.current = ''
    }
    setDoi(raw)
    setDoiMessage('')
    setDoiError(false)
  }

  function fillFromDoi(force = false) {
    const value = normalizeDoi(doi)
    if (!value) return
    if (!isValidDoi(value)) {
      setDoiError(true)
      setDoiMessage('DOI noto‘g‘ri. Masalan, 10.1038/nature12373')
      return
    }
    if (pending.current) return pending.current
    if (!force && lastHydratedDoi.current === value) return
    const ticket = ++generation.current
    setDoiLoading(true)
    setDoiError(false)
    setDoiMessage('')
    pending.current = fetchDoiData(value).then(data => {
      if (ticket !== generation.current) return
      if (!manual.current.has('title')) setTitle(data.title || '')
      if (!manual.current.has('authors')) setAuthors(data.authors || '')
      if (!manual.current.has('category')) setCategoryId(categoryFromCrossrefType(data.type) || 1)
      setJournal(data.journal || '')
      setDoiYear(data.year || null)
      lastHydratedDoi.current = value
      setDoiMessage('Crossref ma’lumotlari olindi.')
      return data
    }).catch(err => {
      if (ticket !== generation.current) return
      setDoiError(true)
      setDoiMessage(err.message || 'Crossref javob bermadi.')
    }).finally(() => {
      if (ticket === generation.current) {
        pending.current = null
        setDoiLoading(false)
      }
    })
    return pending.current
  }

  useEffect(() => {
    const getUser = async () => {
      const currentUser = await getSessionUser()
      if (!currentUser) { router.push('/login'); return }
      setUser(currentUser)
      if (syncEnabled && verifiedOrcid(currentUser)) supabase.rpc('aw_orcid_sync').then(({error})=>{
        if(error) console.warn('ORCID jadvali yuklanmadi')
      })
      await Promise.all([fetchWorks(currentUser.id), fetchProfile(currentUser.id)])
    }
    getUser()
  }, [fetchWorks, fetchProfile, router])

  useEffect(() => {
    if(!user || loading || error || !inbox.unread.some(n=>n.kind==='orcid'))return
    if(new URLSearchParams(location.search).get('orcid')==='imports') inbox.send('orcid')
  }, [user, loading, error, inbox.send, inbox.count])
  const {controls,filtered}=useWorkFilters(works,{account:true,enabled:tab==='works'})
  const publicCount = works.filter(w => w.is_public).length
  const hasOrcid = Boolean(profile?.orcid && orcidUrl(profile.orcid))

  // ORCID nashrini saytga qo'shadi: fayl talab qilinmaydi, avval "Shaxsiy" holatda.
  const handleOrcidImport = async (item) => {
    if (!user) return { error: 'Avval tizimga kiring.' }
    if (!item?.title) return { error: 'Sarlavha topilmadi.' }
    if (item.doi && !isValidDoi(item.doi)) return { error: 'Nashr DOI raqamini tekshiring.' }
    if (possibleDuplicate(item, works) && !confirm('O‘xshash sarlavhali ish mavjud. Alohida qo‘shilsinmi?')) return {error:'Import bekor qilindi.'}
    if (findSiteMatch(item, works)) return { error: 'Bu ish allaqachon saytda bor.' }

    const { data, error: insertError } = await supabase
      .from('works')
      .insert({
        user_id: user.id,
        title: item.title,
        authors: item.authors || null,
        category_id: categoryFromOrcidType(item.type),
        is_public: false,
        doi: normalizeDoi(item.doi) || null,
        journal: item.journal || null,
      })
      .select('*')
      .single()

    if (insertError) {
      console.error('ORCID import failed:', insertError)
      return { error: "Ishni saqlab bo'lmadi. Qayta urinib ko'ring." }
    }

    if (data) setWorks(prev => [data, ...prev])
    return { ok: true }
  }

  const handleFileSelect = async (selectedFile) => {
    setFile(selectedFile)
  }

  const resetUploadForm = () => {
    generation.current++
    manual.current.clear()
    pending.current = null
    setDoiLoading(false)
    setTitle('')
    setDescription('')
    setAuthors('')
    setCategoryId(1)
    setFile(null)
    setIsPublic(false)
    setDoi('')
    setJournal('')
    setDoiYear(null)
    setDoiMessage('')
    setDoiError(false)
    lastHydratedDoi.current = ''
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleCancelUpload = () => {
    resetUploadForm()
    setShowForm(false)
  }

  const handleUpload = async () => {
    if (uploading || !user) return

    const cleanDoi = normalizeDoi(doi)
    let finalTitle = title.trim()
    let finalAuthors = authors.trim()
    let finalJournal = journal.trim()
    let finalCategory = categoryId

    setUploading(true)

    try {
      if (doi.trim() && !isValidDoi(cleanDoi)) {
        setDoiError(true)
        setDoiMessage('DOI raqamini tekshiring.')
        return
      }
      if (findSiteMatch({doi:cleanDoi}, works)) return alert('Bu DOI allaqachon hisobingizda bor.')
      if (cleanDoi && (pending.current || lastHydratedDoi.current !== cleanDoi)) {
        const data = await fillFromDoi()
        if (!data) return
        if (!manual.current.has('title')) finalTitle = (data.title || '').trim()
        if (!manual.current.has('authors')) finalAuthors = (data.authors || '').trim()
        if (!manual.current.has('category')) finalCategory = categoryFromCrossrefType(data.type) || 1
        finalJournal = (data.journal || '').trim()
      }
      if (possibleDuplicate({title:finalTitle,doi:cleanDoi}, works) &&
          !confirm('O‘xshash sarlavhali ish mavjud. Alohida saqlansinmi?')) return

      if (!finalTitle) {
        alert('Sarlavha kerak yoki DOI kiriting!')
        return
      }

      let fileUrl = null
      let storedFileName = null

      if (file) {
        if (!file.size || !/[.](pdf|docx?|jpe?g|png)$/i.test(file.name)) return alert('Bo‘sh fayl yoki noto‘g‘ri format.')
        if (file.size > MAX_FILE_MB * 1024 * 1024) {
          alert(`Fayl hajmi ${MAX_FILE_MB} MB dan oshmasligi kerak!`)
          return
        }
        const fileExt = file.name.split('.').pop() || 'bin'
        const storageName = `${user.id}/${crypto.randomUUID()}.${fileExt}`
        const { error: uploadError } = await supabase.storage.from('works-files').upload(storageName, file)
        if (uploadError) {
          alert('Fayl yuklanmadi!')
          return
        }
        const { data: { publicUrl } } = supabase.storage.from('works-files').getPublicUrl(storageName)
        fileUrl = publicUrl
        storedFileName = file.name
      }

      const { data: saved, error: insertError } = await supabase.from('works').insert({
        user_id: user.id,
        title: finalTitle,
        description,
        authors: finalAuthors || null,
        category_id: finalCategory,
        is_public: isPublic,
        file_url: fileUrl,
        file_name: storedFileName,
        doi: cleanDoi || null,
        journal: finalJournal || null,
      }).select('id,user_id,title,description,authors,category_id,is_public,file_url,file_name,doi,journal,created_at').single()

      if (insertError) {
        const path = storagePath(fileUrl)
        await discardRejected(supabase.storage.from('works-files'), path, insertError)
        alert(insertError.code === '23505' ? 'Bu ish allaqachon mavjud.' : 'Saqlash tasdiqlanmadi. Ro‘yxatni tekshiring.')
        return
      }

      if (saved.is_public) publicWorksChanged()
      setWorks(prev => [saved, ...prev.filter(w => w.id !== saved.id)])
      resetUploadForm()
      setShowForm(false)
    } catch {
      alert('Natija tasdiqlanmadi. Qayta yuklashdan oldin ro‘yxatni tekshiring.')
    } finally {
      setUploading(false)
    }
  }

  const handleDelete = async (work) => {
    if (!confirm("O'chirishni tasdiqlaysizmi?")) return
    const { error } = await supabase.from('works').delete().eq('id', work.id)
    if (error) {
      alert("O'chirib bo'lmadi!")
      return
    }
    if (work.is_public) publicWorksChanged()
    const path = storagePath(work.file_url)
    if (path) await supabase.storage.from('works-files').remove([path])
    fetchWorks(user.id)
  }

  const handleVisibilityToggle = async (work) => {
    const nextIsPublic = !work.is_public
    const { error } = await supabase
      .from('works')
      .update({ is_public: nextIsPublic })
      .eq('id', work.id)
      .eq('user_id', user.id)
      .select('id').single()

    if (error) {
      alert('Holat yangilanmadi!')
      return
    }

    publicWorksChanged()
    setWorks(prev => prev.map(item => (
      item.id === work.id ? { ...item, is_public: nextIsPublic } : item
    )))
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/login')
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center">Yuklanmoqda...</div>

  return (
    <div className="min-h-screen bg-gray-50">
      {user&&!verifiedOrcid(user)&&<OrcidReminder uid={user.id}/>} 
      <div className="max-w-6xl mx-auto px-3 py-5 sm:p-6 flex flex-col lg:flex-row gap-6 items-start">
        {/* LEFT COLUMN - Profile */}
        <div className="w-full lg:w-64 flex-shrink-0">
          <div className="bg-white rounded-xl shadow px-4 pt-3 pb-4 lg:sticky lg:top-6">
            
            <div className="flex items-center justify-between mb-3 text-[#245e4e]">
              <Link href="/" className="flex items-center gap-1 min-h-10 text-sm font-medium hover:underline"><Mark name="back"/> Bosh sahifa</Link>
              <Bell inbox={inbox}/>
            </div>
            {/* Avatar */}
            <div className="relative mx-auto w-20 h-20 mb-3">
              <ProfileAvatar url={profile?.avatar_url} />
              <input ref={avatarInput} id="avatar-file" type="file" accept="image/*" className="hidden"
                onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)changeAvatar(file)}} />
              <button type="button" className="absolute -bottom-1 -right-2 grid size-8 place-items-center rounded-full bg-[#245e4e] text-white ring-2 ring-white disabled:opacity-60"
                aria-label={profile?.avatar_url?'Rasmni almashtirish':'Rasm qo‘shish'} title={profile?.avatar_url?'Rasmni almashtirish':'Rasm qo‘shish'}
                disabled={uploadingAvatar} onClick={()=>avatarInput.current?.click()}><Mark name="plus"/></button>
              {profile?.avatar_url && <button type="button" className="absolute -bottom-1 -left-2 grid size-8 place-items-center rounded-full bg-red-50 text-red-700 ring-2 ring-white hover:bg-red-100 disabled:opacity-60"
                title="Rasmni olib tashlash" aria-label="Rasmni olib tashlash" disabled={uploadingAvatar}
                onClick={()=>changeAvatar(null)}><Mark name="trash"/></button>}
            </div>
            {avatarError&&<p role="alert" className="mb-2 text-center text-xs text-red-700">{avatarError}</p>}

            {/* Name */}
            <h2 className="font-bold text-center text-base mb-1 text-gray-900">
              {profile?.full_name || 'Ism kiritilmagan'}
            </h2>

            {/* Email */}
            <p className="text-xs text-gray-500 text-center mb-3 break-all">{user?.email}</p>

            {/* University */}
            {profile?.university && (
              <p className="text-sm text-gray-600 text-center mb-1">{profile.university}</p>
            )}


            <div className="account-actions" role="group" aria-label="Hisob amallari">
              <Link href="/profile" title="Sozlamalar" aria-label="Sozlamalar"><Mark name="settings"/></Link>
              {user && <Link href={`/user/${user.id}`} title="Ommaviy profil" aria-label="Ommaviy profil"><Mark name="globe"/></Link>}
              {hasOrcid ? <a href={orcidUrl(profile.orcid)} target="_blank" rel="noopener noreferrer" title="ORCID profilini ochish" aria-label="ORCID profilini ochish"><span className="account-orcid" aria-hidden="true">iD</span></a>
              : <Link href="/profile#orcid" title="ORCID ulash" aria-label="ORCID ulash"><span className="account-orcid" aria-hidden="true">iD</span></Link>}
              <button type="button" onClick={handleLogout} aria-label="Chiqish" title="Chiqish"><Mark name="logout"/></button>
            </div>
          </div>
        </div>
        
        {/* RIGHT COLUMN - Works */}
        <div className="flex-1 min-w-0 w-full">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Mening ishlarim</h2>
            <p className="text-xs text-gray-500">
              {works.length} ta ish · {publicCount} ta ochiq
            </p>
          </div>
          <button
            onClick={() => { setTab('works'); setShowForm(!showForm) }}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700"
          >
            + Yangi ish
          </button>
        </div>

        <div className="mb-4 flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1" role="tablist" aria-label="Hisob bo‘limlari">
          <button
            role="tab"
            aria-selected={tab === 'works'}
            onClick={() => setTab('works')}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
              tab === 'works' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600 hover:text-gray-800'
            }`}
          >
            Saytdagi ishlar ({works.length})
          </button>
          {hasOrcid && (
            <button
              role="tab"
              aria-selected={tab === 'orcid'}
              onClick={() => setTab('orcid')}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                tab === 'orcid' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600 hover:text-gray-800'
              }`}
            >
              ORCID nashrlari
            </button>
          )}
        </div>

        {error && <div className="bg-red-50 text-red-600 text-sm rounded-xl p-4 mb-4">{error}</div>}

        {tab === 'works' ? (
        <>
        {controls}
        {showForm && (
          <fieldset disabled={uploading} className="bg-white rounded-xl shadow p-6 mb-6">
            <h3 className="font-semibold mb-4">Yangi ish yuklash</h3>
            <p className="text-sm text-green-500 mb-3">DOI raqamini kiriting va «Yuklash»ni bosing — sarlavha, mualliflar va jurnal o&apos;zi to&apos;ldiriladi. Fayl yuklash shart emas.</p>
            <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
              <label htmlFor="doiInput" className="mb-1 block text-xs font-medium text-blue-800">
                DOI (ixtiyoriy)
              </label>
              <div className="flex gap-2">
                <input
                  id="doiInput"
                  aria-label="DOI"
                  placeholder="10.1038/nature12373"
                  value={doi}
                  onChange={e => changeDoi(e.target.value)}
                  onBlur={() => { if (doi.trim()) fillFromDoi() }}
                  className="min-w-0 flex-1 rounded-lg border border-blue-200 bg-white p-2 text-sm outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => fillFromDoi(true)}
                  disabled={doiLoading || !doi.trim()}
                  className="whitespace-nowrap rounded-lg bg-blue-600 px-3 py-2 text-sm text-white transition hover:bg-blue-700 disabled:opacity-50"
                >
                  {doiLoading ? 'Yuklanmoqda...' : 'To\'ldirish'}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-blue-700">
                DOI kiritilsa sarlavha, mualliflar va jurnal avtomatik to&apos;ldiriladi. Fayl yuklash ixtiyoriy.
              </p>
              {doiMessage && (
                <p className={`mt-1 text-xs ${doiError ? 'text-red-600' : 'text-green-700'}`}>{doiMessage}</p>
              )}
              {journal && !doiError && (
                <p className="mt-1 text-xs text-blue-800">
                  Jurnal: <span className="font-medium">{journal}</span>{doiYear ? ` (${doiYear})` : ''}
                </p>
              )}
            </div>
            <div className="relative mb-3">
              <input
                aria-label="Sarlavha"
                placeholder="Sarlavha *"
                value={title}
                onChange={e => { manual.current.add('title'); setTitle(e.target.value) }}
                className="w-full border rounded-lg p-3 outline-none focus:border-blue-500"
              />
            </div>
            <textarea aria-label="Tavsif" placeholder="Tavsif (ixtiyoriy)" value={description} onChange={e => setDescription(e.target.value)} className="w-full border rounded-lg p-3 mb-3 outline-none focus:border-blue-500 h-24 resize-none" />
            <div className="relative mb-3">
              <input
                aria-label="Mualliflar"
                placeholder="Mualliflar"
                value={authors}
                onChange={e => { manual.current.add('authors'); setAuthors(e.target.value) }}
                className="w-full border rounded-lg p-3 outline-none focus:border-blue-500"
              />
            </div>
            <select value={categoryId} onChange={e => { manual.current.add('category'); setCategoryId(Number(e.target.value)) }} className="w-full border rounded-lg p-3 mb-3 outline-none focus:border-blue-500">
              {CATEGORY_OPTIONS.map((cat, i) => <option key={cat} value={i + 1}>{cat}</option>)}
            </select>
            <div className="flex items-center justify-between border rounded-lg p-3 mb-3">
              <div>
                <p className="text-sm font-medium text-gray-700">
                  {isPublic ? 'Ochiq' : 'Shaxsiy'}
                </p>
                <p className="text-xs text-gray-500">
                  {isPublic ? 'Hamma ko\'ra oladi' : 'Faqat siz ko\'rasiz'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPublic(!isPublic)}
                role="switch"
                aria-checked={isPublic}
                aria-label="Ishni ochiq qilish"
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  isPublic ? 'bg-blue-600' : 'bg-gray-300'
                }`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  isPublic ? 'translate-x-6' : 'translate-x-1'
                }`} />
              </button>
            </div>
            <div
              onDragOver={e => { e.preventDefault(); e.currentTarget.classList.add('border-blue-500', 'bg-blue-50') }}
              onDragLeave={e => { e.currentTarget.classList.remove('border-blue-500', 'bg-blue-50') }}
              onDrop={e => {
                e.preventDefault()
                e.currentTarget.classList.remove('border-blue-500', 'bg-blue-50')
                const droppedFile = e.dataTransfer.files[0]
                if (droppedFile) handleFileSelect(droppedFile)
              }}
              onClick={() => fileInputRef.current?.click()}
              className="w-full border-2 border-dashed border-gray-300 rounded-xl p-8 mb-4 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition"
            >
              {file ? (
                <div className="relative text-green-600 group">
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation()
                      setFile(null)
                      if (fileInputRef.current) fileInputRef.current.value = ''
                    }}
                    className="absolute -right-2 -top-4 flex h-7 w-7 items-center justify-center rounded-full border border-red-200 bg-white text-red-500 opacity-0 shadow-sm transition group-hover:opacity-100 hover:bg-red-50"
                    aria-label="Faylni olib tashlash"
                    title="Faylni olib tashlash"
                  >
                    x
                  </button>
                  <p className="font-medium">{file.name}</p>
                  <p className="text-xs text-gray-500 mt-1">Boshqa fayl tanlash uchun bosing</p>
                </div>
              ) : (
                <div className="text-gray-500">
                  <p className="font-medium">Fayl (ixtiyoriy) — shu yerga tashlang</p>
                  <p className="text-sm mt-1">yoki bosib tanlang</p>
                  <p className="text-xs mt-2">DOI orqali qo&apos;shsangiz, fayl shart emas · PDF, DOC, DOCX, JPG, PNG</p>
                </div>
              )}
            </div>
            <input
              ref={fileInputRef}
              id="fileInput"
              type="file"
              accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
              onChange={e => { if (e.target.files[0]) handleFileSelect(e.target.files[0]) }}
              className="hidden"
            />
            <div className="flex gap-3">
              <button onClick={handleUpload} disabled={uploading} className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50">{uploading ? 'Yuklanmoqda...' : 'Yuklash'}</button>
              <button onClick={handleCancelUpload} className="bg-gray-200 text-gray-700 px-6 py-2 rounded-lg hover:bg-gray-300">Bekor</button>
            </div>
          </fieldset>
        )}
        {!error && (works.length === 0 ? (
          <div className="bg-white rounded-xl shadow p-12 text-center text-gray-500">
            <p>Hali hech qanday ish yuklanmagan</p>
            {hasOrcid && (
              <button
                onClick={() => setTab('orcid')}
                className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-700 transition hover:bg-blue-100"
              >
                ORCID&apos;dagi nashrlarni ko&apos;rish <Mark name="next"/>
              </button>
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl shadow p-12 text-center text-gray-500">
            <p>Hech narsa topilmadi</p>
          </div>
        ) : (
          <div>
            {filtered.map(({w:work,facets}) => (
              <div key={work.id}>
                <DocumentRow w={work} facets={facets}/>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
                  {syncEnabled&&work.authors&&work.user_id===user.id&&<AuthorReview work={work}/>}
                <div className="ml-auto flex gap-3 items-center">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-600">{work.is_public ? 'Ochiq' : 'Shaxsiy'}</span>
                    <button
                      type="button"
                      disabled={work.user_id !== user?.id} onClick={() => handleVisibilityToggle(work)}
                      role="switch"
                      aria-checked={work.is_public}
                      aria-label={`${work.title} — ${work.is_public ? 'ochiq' : 'shaxsiy'}`}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        work.is_public ? 'bg-blue-600' : 'bg-gray-300'
                      }`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        work.is_public ? 'translate-x-6' : 'translate-x-1'
                      }`} />
                    </button>
                  </div>
                  <div className="flex flex-col gap-2 items-end">

                    {work.user_id === user?.id && <button onClick={() => handleDelete(work)} className="flex items-center gap-1 bg-red-50 text-red-500 border border-red-200 px-3 py-1.5 rounded-lg text-sm hover:bg-red-100 transition whitespace-nowrap"><Mark name="trash"/> O&apos;chirish</button>}
                  </div>
                </div>
                </div>
              </div>
            ))}
          </div>
        ))}
        </>
        ) : (
          <OrcidWorks
            orcid={profile.orcid}
            siteWorks={works}
            onImport={handleOrcidImport}
            onOpenWorks={() => setTab('works')}
          />
        )}
        </div>
      </div>
    </div>
  )
}
