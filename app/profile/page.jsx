'use client'
import { OrcidSettings } from '../components/OrcidSettings'
import OrcidLogin from '../components/OrcidLogin'
import { verifiedOrcid } from '../lib/orcidAuth'
import Eye from '../components/Eye'
import { useState, useEffect } from 'react'
import { getCurrentUser, supabase } from '../lib/supabase'
import { useRouter } from 'next/navigation'
import { isValidOrcid, normalizeOrcid } from '../lib/orcid'

// Saqlashda chiqadigan xatolarni tushunarli ko'rinishga keltiradi.
const saveErrorText = (err) => {
  if (err.code === '23505') return 'Bu username allaqachon band'
  if (err.code === '42501') return "Ruxsat yo'q: Supabase RLS sozlamasi to'sib turibdi (migratsiyani tekshiring)"
  if (err.code === 'PGRST204') return "Bazada kerakli ustun yo'q — migratsiyani ishga tushiring"
  return `Profil saqlanmadi: ${err.message || err.code || "noma'lum xato"}`
}

async function saveParticipation(id,enabled) {
  const table=supabase.from('lab_availability')
  const result=enabled?await table.insert({profile_id:id}):await table.delete().eq('profile_id',id)
  if(result.error && !(enabled && result.error.code==='23505')) throw result.error
  if(typeof BroadcastChannel==='function'){
    const channel=new BroadcastChannel('aw-lab-availability')
    channel.postMessage('refresh')
    channel.close()
  }
}

export default function ProfilePage() {
  const router = useRouter()
  const [user, setUser] = useState(null)
  const [fullName, setFullName] = useState('')
  const [university, setUniversity] = useState('')
  const [hasProfile,setHasProfile]=useState(false)
  const [changing,setChanging]=useState(false)
  const [availabilityError,setAvailabilityError]=useState('')
  const [visible,setVisible]=useState(false)
  const [availabilityLoaded,setAvailabilityLoaded]=useState(false)
  const [contact,setContact]=useState('')
  const [sent,setSent]=useState(false)
  const verified=verifiedOrcid(user)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')
  const [username, setUsername] = useState('')
  const [orcid, setOrcid] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [passwordSuccess, setPasswordSuccess] = useState(false)
  const [passwordError, setPasswordError] = useState('')

  useEffect(() => {
    const getProfile = async () => {
      const user = await getCurrentUser()
      if (!user) { router.push('/login'); return }
      setUser(user)
      const [{data},status]=await Promise.all([
        supabase.from('profiles').select('full_name,university,username,orcid').eq('id',user.id).maybeSingle(),
        supabase.from('lab_availability').select('profile_id').eq('profile_id',user.id).maybeSingle()
      ])
      if (data) { setHasProfile(true); setFullName(data.full_name || ''); setUniversity(data.university || ''); setUsername(data.username || ''); setOrcid(data.orcid || '') }
      if(verifiedOrcid(user))setOrcid(verifiedOrcid(user))

      if(status.error)setError('Laboratoriya sozlamasi yuklanmadi.')
      else {setVisible(Boolean(status.data));setAvailabilityLoaded(true)}
      setLoading(false)
      if(location.hash==='#orcid') requestAnimationFrame(()=>document.getElementById('orcid')?.scrollIntoView({block:'center'}))
    }
    getProfile()
  }, [router])

  async function changeAvailability(next) {
    if (!availabilityLoaded || changing || saving) return
    setSuccess(false)
    setAvailabilityError('')
    if (!hasProfile) { setVisible(next); return }
    setChanging(true)
    try {
      await saveParticipation(user.id,next)
      setVisible(next)
    } catch {
      setAvailabilityError('Sozlama saqlanmadi. Qayta urinib ko‘ring.')
    } finally {
      setChanging(false)
    }
  }

  const handleSave = async () => {
    setError('')
    setSuccess(false)
    if (!fullName.trim()) {
      setError("To'liq ismni kiriting")
      return
    }

    const cleanUsername = username.trim().toLowerCase()
    if (cleanUsername && !/^[a-z0-9_]{3,30}$/.test(cleanUsername)) {
      setError('Username 3-30 belgidan iborat bo\'lsin: lotin harflari, raqam va _')
      return
    }

    const cleanOrcid = orcid.trim() ? normalizeOrcid(orcid) : ''
    if (orcid.trim() && !isValidOrcid(cleanOrcid)) {
      setError("ORCID iD noto'g'ri. Ko'rinishi: 0000-0002-1825-0097")
      return
    }

    setSaving(true)
    const { error: profileError } = await supabase
      .from('profiles')
      .upsert({
        id: user.id,
        full_name: fullName.trim(),
        university,
        username: cleanUsername || null,
        orcid: cleanOrcid || null,
      })

    if(!profileError && !hasProfile){
      setHasProfile(true)
      if (availabilityLoaded && visible) {
        try { await saveParticipation(user.id,true) }
        catch {
          setVisible(false)
          setAvailabilityError('Ishtirok saqlanmadi. Kalitni qayta yoqing.')
        }
      }
    }
    const loginResult = !user.email ? {error:profileError} : profileError
      ? { error: profileError }
      : cleanUsername
        ? await supabase.from('profile_logins').upsert(
            { user_id: user.id, username: cleanUsername, email: user.email },
            { onConflict: 'user_id' }
          )
        : await supabase.from('profile_logins').delete().eq('user_id', user.id)

    setSaving(false)

    if (loginResult.error) {
      setError(saveErrorText(loginResult.error))
      return
    }

    setUsername(cleanUsername)
    setOrcid(cleanOrcid)
    setSuccess(true)
    if(new URLSearchParams(location.search).get('initial')==='1')router.replace(new URLSearchParams(location.search).get('from')==='laboratoriya'?'/laboratoriya':'/dashboard')
    setTimeout(() => setSuccess(false), 2000)
  }

  const handlePasswordChange = async () => {
    if (newPassword.length < 6) { setPasswordError("Parol kamida 6 ta belgi bo'lsin"); return }
    setPasswordError('')
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) setPasswordError(error.message)
    else {
      setPasswordSuccess(true)
      setNewPassword('')
      setTimeout(() => setPasswordSuccess(false), 3000)
    }
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center">Yuklanmoqda...</div>

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm px-6 py-4 flex justify-between items-center">
        <button onClick={() => router.push(new URLSearchParams(window.location.search).get('from') === 'laboratoriya' ? '/dashboard?from=laboratoriya' : '/dashboard')} className="text-sm bg-blue-50 text-blue-600 border border-blue-200 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition">Dashboard</button>
      </header>
      <div className="max-w-lg mx-auto p-6">
        <h2 className="text-lg font-semibold mb-6">Profil sozlamalari</h2>
        <div className="bg-white rounded-xl shadow p-6 space-y-4">
          <div>
            <label className="text-sm text-gray-600 mb-1 block">To&apos;liq ism *</label>
            <input aria-label="To'liq ism" placeholder="Ism Familiya" value={fullName} onChange={e => setFullName(e.target.value)} className="w-full border rounded-lg p-3 outline-none focus:border-blue-500" />
          </div>
          <div>
            <label className="text-sm text-gray-600 mb-1 block">Universitet</label>
            <input aria-label="Universitet" placeholder="Masalan: TATU, NUUz..." value={university} onChange={e => setUniversity(e.target.value)} className="w-full border rounded-lg p-3 outline-none focus:border-blue-500" />
          </div>

          <div>
            <button type="button" role="switch" aria-checked={visible}
              aria-busy={changing} disabled={!availabilityLoaded||saving||changing}
              aria-describedby="participation-note" onClick={()=>changeAvailability(!visible)}
              className="flex w-full min-h-11 items-center justify-between gap-3 text-left text-sm font-medium text-[#192f29] disabled:opacity-60">
              Maqola yozishda ishtirok etish
              <span aria-hidden="true" className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${visible?'bg-[#245e4e]':'bg-slate-400'}`}>
                <span className={`size-5 rounded-full bg-white shadow-sm motion-safe:transition-transform ${visible?'translate-x-5':'translate-x-0'}`}/>
              </span>
            </button>
            <p id="participation-note" className="text-xs text-gray-500">
              {hasProfile?'Yoqilganda bosh sahifada Laboratoriya tugmasi chiqadi va sizni jamoaga taklif qilish mumkin.':'Tanlov profil bilan birga saqlanadi.'}
            </p>
            {availabilityError&&<p role="alert" className="mt-1 text-xs text-red-700">{availabilityError}</p>}
          </div>
          <div>
            <label id="orcid" className="text-sm text-gray-600 mb-1 block">{verified?'ORCID orqali tasdiqlangan':'ORCID iD (ixtiyoriy)'}</label>
            {!verified&&<OrcidLogin link disabled={saving}/>} 
            <input
              aria-label="ORCID iD"
              placeholder="0000-0002-1825-0097"
              value={orcid} readOnly={!!verified}
              onChange={e => setOrcid(e.target.value)}
              className="w-full border rounded-lg p-3 outline-none focus:border-blue-500"
            />
            <p className="text-xs text-gray-500 mt-1">
              Nashrlaringiz dashboard&apos;dagi
              «ORCID nashrlari» bo&apos;limida avtomatik ko&apos;rinadi.
            </p>
          </div>
          {verified&&<OrcidSettings id={verified} onEmail={!user.email&&!sent?setContact:null} name={fullName} university={university} onName={v=>{setFullName(v);setSuccess(false)}} onUniversity={v=>{setUniversity(v);setSuccess(false)}}/>}
          {!user?.email&&<form onSubmit={async e=>{
            e.preventDefault()
            const {error}=await supabase.auth.updateUser({email:contact.trim()},{emailRedirectTo:location.origin+'/profile'})
            if(error)setError('Emailni saqlab bo‘lmadi. Manzilni tekshiring.')
            else setSent(true)
          }}>
            <label className="text-sm">Email manzili (ixtiyoriy)
            <input required type="email" value={contact} onChange={e=>{setSent(false);setContact(e.target.value)}} className="w-full border rounded-lg p-3"/></label>
            <button className="text-sm py-2 text-blue-700" disabled={sent}>{sent?'Tasdiqlash havolasi yuborildi':'Havola yuborish'}</button>
          </form>}
          <div>
            <label className="text-sm text-gray-600 mb-1 block">Username (ixtiyoriy)</label>
            <input
              aria-label="Username"
              placeholder="masalan: oybek_mominov"
              value={username}
              onChange={e => setUsername(e.target.value)}
              className="w-full border rounded-lg p-3 outline-none focus:border-blue-500"
            />
            <p className="text-xs text-gray-500 mt-1">{user?.email?'Kirishda email o‘rniga ishlatiladi.':'Username bilan kirish uchun emailni tasdiqlang, parol o‘rnating va profilni saqlang.'}</p>
          </div>
          {error && <p className="text-red-500 text-sm">{error}</p>}
          <button onClick={handleSave} disabled={saving||changing} className="w-full bg-blue-600 text-white py-3 rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50">
            {saving ? 'Saqlanmoqda...' : success ? 'Saqlandi!' : 'Saqlash'}
          </button>
          <div className="mt-6 pt-6 border-t">
            <h3 className="font-semibold text-gray-700 mb-4">Parolni almashtirish</h3>
            {passwordError && <p className="text-red-500 text-sm mb-3">{passwordError}</p>}
            {passwordSuccess && <p className="text-green-500 text-sm mb-3">Parol muvaffaqiyatli yangilandi!</p>}
            <div className="relative mb-3">
              <input
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                aria-label="Yangi parol"
                placeholder="Yangi parol (kamida 6 belgi)"
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                className="w-full border rounded-lg p-3 outline-none focus:border-blue-500 pr-12"
              />
              <button type="button" onClick={() => setShowNewPassword(!showNewPassword)}
                aria-label={showNewPassword ? 'Parolni yashirish' : "Parolni ko'rsatish"}
                className="absolute right-3 top-3 text-gray-500 hover:text-gray-600 text-lg">
                <Eye hidden={showNewPassword} />
              </button>
            </div>
            <button
              onClick={handlePasswordChange}
              className="w-full bg-gray-800 text-white py-3 rounded-lg font-medium hover:bg-gray-900"
            >
              Parolni yangilash
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
