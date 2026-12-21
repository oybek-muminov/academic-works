import { syncEnabled } from './syncEnabled.js'
import { dedupeWorks } from './works.js'

// Faqat ko'rsatish uchun kerakli ustunlar — ortiqcha ma'lumot yuklanmaydi.
const PUBLIC_WORK_COLUMNS = [
  'id',
  'user_id',
  'title',
  'authors',
  'category_id',
  'journal',
  'doi',
  'file_url',
  'file_name',
  'created_at',
].join(',')

export async function fetchPublicWorks(signal) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return { works: [], failed: true }

  try {
    const response = await fetch(
      `${url}/rest/v1/works?select=${PUBLIC_WORK_COLUMNS}&is_public=eq.true&order=created_at.desc`,
      {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        cache: 'no-store',
        signal,
      }
    )

    if (!response.ok) return { works: [], failed: true }

    const data = await response.json()
    if (!Array.isArray(data)) return { works: [], failed: true }
    return { works: dedupeWorks(data), failed: false }
  } catch {
    return { works: [], failed: true }
  }
}

// Only a revision marker crosses tabs. Never store work or profile data.
const revision = 'aw-public-works-revision'
let recheckOnMount = false
export function publicWorksChanged() {
  recheckOnMount = true
  try { window.localStorage.setItem(revision, String(Date.now())) } catch {}
}

export function watchPublicWorks(onResult) {
  let request, known
  // Check only a revision on the regular timer. Focus and local edits bypass it.
  const poll = async () => {
    if (document.hidden || request) return
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    const current = new AbortController()
    request = current
    let next
    try {
      const response = await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL + '/rest/v1/rpc/aw_public_revision', {
        method: 'POST', body: '{}', signal: current.signal, cache: 'no-store',
        headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }
      })
      if (response.ok) next = await response.json()
    } catch { /* Fall back to a fresh list. */ }
    if (current.signal.aborted) return
    request = null
    if (next && next === known) return
    if (await refresh()) known = next
  }
  const refresh = async () => {
    if (document.hidden) return
    request?.abort()
    const current = new AbortController()
    request = current
    const result = await fetchPublicWorks(current.signal)
    if (!current.signal.aborted) {
      request = null
      onResult(result)
      return !result.failed
    }
  }
  const changed = event => { if (event.key === revision) refresh() }
  const restored = event => { if (event.persisted) refresh() }
  window.addEventListener('storage', changed)
  window.addEventListener('pageshow', restored)
  const focus = () => { if (!request || request.signal.aborted) refresh() }
  window.addEventListener('focus', focus)
  document.addEventListener('visibilitychange', refresh)
  const timer = setInterval(syncEnabled ? poll : refresh, 15000)
  // Back navigation can mount a cached Next.js route even with no-store.
  if (recheckOnMount) refresh()
  recheckOnMount = true
  return () => {
    request?.abort()
    clearInterval(timer)
    window.removeEventListener('storage', changed)
    window.removeEventListener('pageshow', restored)
    window.removeEventListener('focus', focus)
    document.removeEventListener('visibilitychange', refresh)
  }
}
