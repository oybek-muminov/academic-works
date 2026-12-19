'use client'
import Image from 'next/image'
import { useState } from 'react'
import { useSignedUrls } from '../lib/files'

export default function ProfileAvatar({ url, editable = false }) {
  const signed = useSignedUrls([url])
  const src = signed(url)
  const [failed, setFailed] = useState(null)
  const [large, setLarge] = useState(false)
  return <button type="button"
    aria-label={editable ? 'Profil rasmini tanlash' : large ? 'Avatarni kichraytirish' : 'Avatarni kattalashtirish'}
    aria-expanded={editable ? undefined : large}
    onClick={() => editable ? document.getElementById('avatar-file')?.click() : setLarge(!large)}
    className={'group relative mx-auto block overflow-hidden rounded-full ring-1 ring-slate-300 ring-offset-2 transition-all duration-300 hover:ring-blue-500 active:scale-95 motion-reduce:transition-none ' + (large ? 'size-36' : 'size-20')}>
    {src && failed !== src ?
      <Image unoptimized width={144} height={144} src={src} alt="Profil rasmi" onError={() => setFailed(src)} className="size-full object-cover" /> :
      <svg viewBox="0 0 100 100" aria-hidden="true" className="size-full bg-[#e4edf2] text-[#68869a] transition-colors group-hover:bg-[#d6e5ee] group-hover:text-[#395c74]">
        <circle cx="50" cy="36" r="19" fill="currentColor" className="transition-transform duration-300 motion-safe:group-hover:-translate-y-1" />
        <path fill="currentColor" d="M8 103C9 74 27 61 50 61S91 74 92 103Z" />
      </svg>}
  </button>
}
