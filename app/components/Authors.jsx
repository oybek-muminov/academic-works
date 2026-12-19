'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { supabase } from '../lib/supabase'

export function namesInOrder(value) {
  return (value || '').split(/[,;\n]+/)
    .map(s => s.trim().replace(/[.*†‡]+$/g, '').trim().replace(/\s+[a-z]$/, ''))
    .filter(Boolean)
}

const key = s => s.toLowerCase().replace(/[‘’ʻʼ'`]/g, '').replace(/mo?uminov|mominov/g, 'muminov')
export function matches(name, full) {
  if (!full) return false
  if (key(name) === key(full)) return true
  const parts = key(name).split(/\s*\.\s*/).filter(Boolean)
  if (parts.length < 2 || parts[0].length > 3) return false
  const words = key(full).trim().split(/\s+/)
  const surname = parts.at(-1)
  return (words[0] === surname && words[1]?.startsWith(parts[0])) ||
    (words.slice(1).includes(surname) && words[0].startsWith(parts[0]))
}

export default function Authors({ value, workId }) {
  const [links, setLinks] = useState([])
  const [profiles, setProfiles] = useState([])
  useEffect(() => {
    let active = true
    if (workId) supabase.from('work_authors').select('position,name,profile_id').eq('work_id',workId).order('position').then(({data})=>{if(active)setLinks(data||[])})
    supabase.from('profiles').select('id,full_name,university').then(({ data }) => {
      if (active && data) setProfiles(data)
    })
    return () => { active = false }
  }, [workId])
  const names = links.length ? links.map(a=>a.name) : namesInOrder(value)
  return <ol className="mt-3 divide-y divide-gray-100 border-t border-gray-200 text-sm">
    {!names.length && <li className="py-3 text-gray-500">Mualliflar ko‘rsatilmagan</li>}
    {names.map((name, i) => {
      const candidates = profiles.filter(p => matches(name, p.full_name))
      const profile = links.length ? profiles.find(x=>x.id===links[i].profile_id) : candidates.length === 1 ? candidates[0] : null
      return <li key={i} className="py-3">
        {profile ? <Link href={'/user/' + profile.id} className="block text-blue-700 hover:underline">
          {name} {!links.length && <span className="text-xs text-gray-500">· Ehtimoliy moslik</span>}
          {profile.university && <span className="block text-xs text-gray-500">{profile.university}</span>}
        </Link> : name}
      </li>
    })}
  </ol>
}
