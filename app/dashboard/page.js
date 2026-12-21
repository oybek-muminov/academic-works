'use client'
import WorkspaceHeader from '../components/WorkspaceHeader'
import WorkFilter from '../components/WorkFilter'
import OrcidBadge from '../components/OrcidBadge'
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
import { CATEGORIES, CATEGORY_OPTIONS, matchesWork, visibleCategory, doiApiPath, isValidDoi, normalizeDoi, categoryFromCrossrefType } from '../lib/works'
import { categoryFromOrcidType, findSiteMatch, orcidUrl } from '../lib/orcid'
import { storagePath } from '../lib/filePath'
import DoiLink from '../components/DoiLink'
import { namesInOrder } from '../lib/authorNames'
import dynamic from 'next/dynamic'
const AuthorReview=dynamic(()=>import('../components/AuthorReview'))
const OrcidWorks=dynamic(()=>import('../components/OrcidWorks'),{loading:()=> <p>Yuklanmoqda…</p>})

const MAX_FILE_MB = 20

export default function Dashboard() {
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
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState(0)
  const [tab, setTab] = useState('works')
  const [isPublic, setIsPublic] = useState(false)
  const [profile, setProfile] = useState(null)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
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


  const handleAvatarUpload = async (file) => {
    if (!file || !user) return
    if (!file.type.startsWith('image/')) {
      alert('Faqat rasm fayl yuklang!')
      return
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      alert(`Rasm hajmi ${MAX_FILE_MB} MB dan oshmasligi kerak!`)
      return
    }
    setUploadingAvatar(true)
    const fileExt = file.name.split('.').pop()
    const fileName = `avatars/${user.id}.${fileExt}`
    const { error: uploadError } = await supabase.storage.from('works-files').upload(fileName, file, { upsert: true })
    if (uploadError) {
      alert('Avatar yuklanmadi!')
      setUploadingAvatar(false)
      return
    }
    const { data: { publicUrl } } = supabase.storage.from('works-files').getPublicUrl(fileName)
    const { error: profileError } = await supabase.from('profiles').upsert({ id: user.id, avatar_url: publicUrl })
    if (profileError) {
      alert('Avatar profilda saqlanmadi!')
      setUploadingAvatar(false)
      return
    }
    setProfile(prev => ({ ...prev, avatar_url: publicUrl }))
    setUploadingAvatar(false)
  }

  // Crossref'dan DOI bo'yicha ma'lumot oladi.
  const fetchDoiData = async (value) => {
    const response = await fetch(`/api/doi/${doiApiPath(value)}`)
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || "Crossref'da topilmadi.")
    return data
  }

  // DOI kiritilganda sarlavha, mualliflar va jurnalni Crossref'dan to'ldiradi.
  const fillFromDoi = async (rawDoi = doi, { force = false } = {}) => {
    const value = normalizeDoi(rawDoi)
    if (!value) return
    if (!isValidDoi(value)) {
      setDoiError(true)
      setDoiMessage("DOI noto'g'ri. Masalan: 10.1038/nature12373")
      return
    }
    if (doiLoading) return
    if (!force && lastHydratedDoi.current === value) return

    setDoi(value)
    setDoiLoading(true)
    setDoiMessage('')
    setDoiError(false)

    try {
      const data = await fetchDoiData(value)

      const filled = []
      if (data.title && !title.trim()) { setTitle(data.title); filled.push('sarlavha') }
      if (data.authors && !authors.trim()) { setAuthors(data.authors); filled.push('mualliflar') }
      if (data.journal) { setJournal(data.journal); filled.push('jurnal') }
      const suggested = categoryFromCrossrefType(data.type)
      if (categoryId === 1 && suggested) setCategoryId(suggested)
      setDoiYear(data.year || null)
      lastHydratedDoi.current = value
      setDoiMessage(
        filled.length
          ? `Crossref'dan to'ldirildi: ${filled.join(', ')}.`
          : "Ma'lumot olindi, lekin maydonlar allaqachon to'ldirilgan."
      )
    } catch (err) {
      setDoiError(true)
      setDoiMessage(err.message)
    } finally {
      setDoiLoading(false)
    }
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
  const filtered = works.filter(w => matchesWork(w, { search, category }))
  const publicCount = works.filter(w => w.is_public).length
  const hasOrcid = Boolean(profile?.orcid && orcidUrl(profile.orcid))

  // ORCID nashrini saytga qo'shadi: fayl talab qilinmaydi, avval "Shaxsiy" holatda.
  const handleOrcidImport = async (item) => {
    if (!user) return { error: 'Avval tizimga kiring.' }
    if (!item?.title) return { error: 'Sarlavha topilmadi.' }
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
      // DOI kiritilgan bo'lsa, bo'sh maydonlarni Crossref'dan avtomatik to'ldiramiz.
      if (cleanDoi && (!finalTitle || !finalAuthors || !finalJournal)) {
        if (!isValidDoi(cleanDoi)) {
          setDoiError(true)
          setDoiMessage("DOI noto'g'ri. Masalan: 10.1038/nature12373")
          return
        }

        try {
          const data = await fetchDoiData(cleanDoi)
          finalTitle = finalTitle || (data.title || '').trim()
          finalAuthors = finalAuthors || (data.authors || '').trim()
          finalJournal = finalJournal || (data.journal || '').trim()
          const suggested = categoryFromCrossrefType(data.type)
          if (categoryId === 1 && suggested) finalCategory = suggested

          setDoi(cleanDoi)
          setTitle(finalTitle)
          setAuthors(finalAuthors)
          setJournal(finalJournal)
          setCategoryId(finalCategory)
          setDoiYear(data.year || null)
          setDoiError(false)
          setDoiMessage("Crossref'dan avtomatik to'ldirildi.")
          lastHydratedDoi.current = cleanDoi
        } catch (err) {
          // Sarlavha qo'lda kiritilgan bo'lsa, DOI xatosiga qaramay davom etamiz.
          if (!finalTitle) {
            setDoiError(true)
            setDoiMessage(err.message)
            return
          }
        }
      }

      if (!finalTitle) {
        alert('Sarlavha kerak yoki DOI kiriting!')
        return
      }

      let fileUrl = null
      let storedFileName = null

      if (file) {
        if (file.size > MAX_FILE_MB * 1024 * 1024) {
          alert(`Fayl hajmi ${MAX_FILE_MB} MB dan oshmasligi kerak!`)
          return
        }
        const fileExt = file.name.split('.').pop() || 'bin'
        const storageName = `${user.id}/${Date.now()}.${fileExt}`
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
        if (path) await supabase.storage.from('works-files').remove([path])
        alert('Ish bazaga saqlanmadi!')
        return
      }

      if (saved.is_public) publicWorksChanged()
      setWorks(prev => [saved, ...prev.filter(w => w.id !== saved.id)])
      resetUploadForm()
      setShowForm(false)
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
    <div className="aw-page aw-dashboard">
      <WorkspaceHeader section="dashboard" loggedIn={!!user} inbox={inbox} onBack={()=>router.push(new URLSearchParams(location.search).get('from')==='laboratoriya'?'/laboratoriya':'/')}>
        <button className="aw-exit" onClick={handleLogout}><Mark name="logout"/><span>Chiqish</span></button>
      </WorkspaceHeader>
      {user&&!verifiedOrcid(user)&&<OrcidReminder uid={user.id}/>} 
      <div className="aw-dashboard-grid">
        {/* LEFT COLUMN - Profile */}
        <div className="aw-profile-side">
          <div className="aw-profile-panel">
            
            {/* Avatar */}
            <div className="aw-profile-avatar relative w-20 h-20">
              <ProfileAvatar url={profile?.avatar_url} editable />
              <label className="absolute bottom-0 right-0 bg-blue-600 text-white rounded-full w-7 h-7 flex items-center justify-center cursor-pointer hover:bg-blue-700 text-sm" title="Avatar yuklash">
                <span aria-hidden="true"><Mark name="plus"/></span>
                <span className="sr-only">Avatar yuklash</span>
                <input id="avatar-file" type="file" accept="image/*" className="hidden" onChange={e => { if(e.target.files[0]) handleAvatarUpload(e.target.files[0]) }} />
              </label>
              {uploadingAvatar && (
                <div className="absolute inset-0 bg-white bg-opacity-70 rounded-full flex items-center justify-center text-xs text-blue-600">...</div>
              )}
            </div>

            {/* Name */}
            <h2 className="aw-profile-name">
              {profile?.full_name || 'Ism kiritilmagan'}<OrcidBadge id={verifiedOrcid(user)}/>
            </h2>


            {/* University */}
            {profile?.university && (
              <p className="aw-profile-university">{profile.university}</p>
            )}


            <button
              onClick={() => router.push(new URLSearchParams(window.location.search).get('from') === 'laboratoriya' ? '/profile?from=laboratoriya' : '/profile')}
              className="aw-secondary aw-profile-action"
            >
              <Mark name="edit"/> Profilni tahrirlash
            </button>

            {user && (
              <Link
                href={`/user/${user.id}`}
                className="aw-profile-link"
              >
                Ommaviy profilim <Mark name="external"/>
              </Link>
            )}

            {hasOrcid ? (
              <a
                href={orcidUrl(profile.orcid)}
                target="_blank"
                rel="noopener noreferrer"
                className="aw-profile-orcid"
              >
                <span className="font-semibold">iD</span> ORCID iD
                <span className="mt-0.5 block font-mono text-[10px] text-green-600">{profile.orcid}</span>
              </a>
            ) : (
              <button
                onClick={() => router.push(new URLSearchParams(window.location.search).get('from') === 'laboratoriya' ? '/profile?from=laboratoriya' : '/profile')}
                className="aw-profile-link"
              >
                <Mark name="plus"/> ORCID iD qo&apos;shish
              </button>
            )}
          </div>
        </div>
        
        {/* RIGHT COLUMN - Works */}
        <div className="aw-dashboard-main">
        <div className="aw-page-heading">
          <div>
            <h1>Mening ishlarim</h1>
          </div>
          <button
            onClick={() => { setTab('works'); setShowForm(!showForm) }}
            className="aw-primary"
          >
            <Mark name={showForm?'close':'plus'}/> {showForm?'Yopish':'Yangi ish'}
          </button>
        </div>

        <div className="aw-tabs" role="tablist" aria-label="Dashboard bo'limlari">
          <button
            role="tab"
            aria-selected={tab === 'works'}
            onClick={() => setTab('works')}
            className={`aw-tab ${
              tab === 'works' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600 hover:text-gray-800'
            }`}
          >
            Ishlarim
          </button>
          {hasOrcid && (
            <button
              role="tab"
              aria-selected={tab === 'orcid'}
              onClick={() => setTab('orcid')}
              className={`aw-tab ${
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
        {!showForm&&<WorkFilter search={search} onSearch={setSearch} category={category} onCategory={setCategory}/>}
        {showForm && (
          <div className="aw-form-panel">
            <h2 className="aw-section-title">Yangi ish</h2>
            <div className="mb-4">
              <label htmlFor="doiInput" className="mb-1 block text-xs font-medium text-blue-800">
                DOI (ixtiyoriy)
              </label>
              <div className="flex gap-2">
                <input
                  id="doiInput"
                  aria-label="DOI"
                  placeholder="10.1038/nature12373"
                  value={doi}
                  onChange={e => { setDoi(e.target.value); setDoiMessage(''); setDoiError(false) }}
                  onBlur={() => { if (doi.trim()) fillFromDoi() }}
                  className="min-w-0 flex-1 rounded-lg border border-blue-200 bg-white p-2 text-sm outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => fillFromDoi(doi, { force: true })}
                  disabled={doiLoading || !doi.trim()}
                  className="whitespace-nowrap rounded-lg bg-blue-600 px-3 py-2 text-sm text-white transition hover:bg-blue-700 disabled:opacity-50"
                >
                  {doiLoading ? 'Yuklanmoqda...' : 'To\'ldirish'}
                </button>
              </div>
              {doiMessage && (
                <p className={`mt-1 text-xs ${doiError ? 'text-red-600' : 'text-green-700'}`}>{doiMessage}</p>
              )}

            </div>
            <div className="relative mb-3">
              <label className="aw-field-label">Nomi</label><input
                aria-label="Sarlavha"
                placeholder="Sarlavha *"
                value={title}
                onChange={e => setTitle(e.target.value)}
                className="w-full border rounded-lg p-3 outline-none focus:border-blue-500"
              />
            </div>
            <label className="aw-field-label">Izoh</label><textarea aria-label="Tavsif" placeholder="Tavsif (ixtiyoriy)" value={description} onChange={e => setDescription(e.target.value)} className="w-full border rounded-lg p-3 mb-3 outline-none focus:border-blue-500 h-24 resize-none" />
            <div className="relative mb-3">
              <label className="aw-field-label">Mualliflar</label><input
                aria-label="Mualliflar"
                placeholder="Mualliflar"
                value={authors}
                onChange={e => setAuthors(e.target.value)}
                className="w-full border rounded-lg p-3 outline-none focus:border-blue-500"
              />
            </div>
            <label className="aw-field-label">Jurnal</label><input aria-label="Jurnal" value={journal} onChange={e=>setJournal(e.target.value)} className="w-full border rounded-lg p-3 mb-3" placeholder="Jurnal (ixtiyoriy)"/>
            <label className="aw-field-label">Ish turi</label><select aria-label="Ish turi" value={categoryId} onChange={e => setCategoryId(Number(e.target.value))} className="w-full border rounded-lg p-3 mb-3 outline-none focus:border-blue-500">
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
              onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();fileInputRef.current?.click()}}}
              role="button" tabIndex={0} aria-label="Fayl tanlash" className="aw-upload-target"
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
                    className="absolute -right-2 -top-4 flex h-7 w-7 items-center justify-center rounded-full border border-red-200 bg-white text-red-500 opacity-100 transition hover:bg-red-50"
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
                  <p className="font-medium"><Mark name="upload"/> Fayl tanlash (ixtiyoriy)</p><p className="aw-meta">PDF, DOC, DOCX, rasm · 20 MB gacha</p>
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
          </div>
        )}
        {!showForm && !error && (works.length === 0 ? (
          <div className="aw-empty">
            <p>Hozircha ishlar yo‘q</p>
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
          <div className="aw-empty">
            <p>Mos ish topilmadi</p>
          </div>
        ) : (
          <div className="aw-work-list">
            {filtered.map(work => (
              <div key={work.id} className="aw-dashboard-row">
                <div className="aw-work-summary">
                  <h3 className="font-semibold text-gray-900"><Link href={`/works/${work.id}`} className="hover:underline">{work.title}</Link></h3>
                  {work.authors && <p className="aw-byline">{namesInOrder(work.authors).join(', ')}</p>}
                  {(visibleCategory(work.category_id) || work.journal || work.doi) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {(visibleCategory(work.category_id)||work.journal) && <span className="aw-meta">{[visibleCategory(work.category_id),work.journal].filter(Boolean).join(" · ")}</span>}
                      {work.doi && <DoiLink doi={work.doi} />}
                    </div>
                  )}
                </div>
                <div className="aw-row-actions">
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

                    {work.user_id === user?.id && <button type="button" onClick={e=>{const rect=e.currentTarget.getBoundingClientRect(),panel=document.getElementById('work-actions-'+work.id);if(panel){panel.style.right=Math.max(12,innerWidth-rect.right)+'px';panel.style.top=Math.min(rect.bottom+6,innerHeight-200)+'px'}}} popoverTarget={'work-actions-'+work.id} className="aw-icon-action" aria-label="Ish amallari" title="Ish amallari"><Mark name="more"/></button>}
                    {work.user_id === user?.id && <div popover="auto" id={'work-actions-'+work.id} className="aw-action-popover">
                      <Link href={'/works/'+work.id}>Batafsil</Link>
                      {syncEnabled&&work.authors&&<AuthorReview work={work}/>}
                      <button className="aw-danger" onClick={()=>handleDelete(work)}><Mark name="trash"/> O‘chirish</button>
                    </div>}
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
