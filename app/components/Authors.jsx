'use client'

import { useEffect, useState } from 'react'
import OrcidBadge,{directory} from './OrcidBadge'
import Link from 'next/link'
import { supabase } from '../lib/supabase'

import { namesInOrder, linkedAuthors } from '../lib/authorNames'
export { namesInOrder }

export { matches } from '../lib/authorNames'

export default function Authors({ value, workId }) {
  const [links, setLinks] = useState([])
  const [profiles, setProfiles] = useState([])
  useEffect(() => {
    let active = true
    if (workId) supabase.from('work_authors').select('position,name,profile_id').eq('work_id',workId).order('position').then(({data})=>{if(active)setLinks(linkedAuthors(data || []))})
    directory().then(({ data }) => {
      if (active && data) setProfiles(data)
    })
    return () => { active = false }
  }, [workId])
  const names = links.length ? links.map(a=>a.name) : namesInOrder(value)
  return <ol className="mt-3 divide-y divide-gray-100 border-t border-gray-200 text-sm">
    {!names.length && <li className="py-3 text-gray-500">Mualliflar ko‘rsatilmagan</li>}
    {names.map((name, i) => {
      const profile = links[i]?.profile_id && profiles.find(x=>x.id===links[i].profile_id)
      return <li key={i} className="py-3">
        {profile ? <Link href={'/user/' + profile.id} className="block text-blue-700 hover:underline">
          {name}<OrcidBadge id={profile.verified_orcid}/>
          {profile.university && <span className="block text-xs text-gray-500">{profile.university}</span>}
        </Link> : name}
      </li>
    })}
  </ol>
}
