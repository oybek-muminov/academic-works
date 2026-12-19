'use client'
import Image from 'next/image'
import { useState } from 'react'
import { useSignedUrls } from '../lib/files'

export default function ProfileAvatar({ url }) {
  const signed = useSignedUrls([url])
  const src = signed(url)
  const [failed, setFailed] = useState(null)
  return (
    <div className="mx-auto size-20 overflow-hidden rounded-full ring-1 ring-slate-200 ring-offset-2">
      {src && failed !== src ? (
        <Image unoptimized width={144} height={144} src={src} alt="Profil rasmi"
          onError={() => setFailed(src)} className="size-full object-cover" />
      ) : (
        <svg viewBox="0 0 100 100" aria-hidden="true" className="size-full">
          <circle cx="50" cy="50" r="50" fill="#e6eef3" />
          <path fill="#d1e0e9" d="M0 77Q59 81 92 14L110 100H0Z" />
          <path fill="#7694a8" d="M41 47h18v12l9 6-18 21-18-21 9-6Z" />
          <path fill="#90adbf" d="M31 34Q30 14 50 14T69 34C69 47 60 57 50 57S31 47 31 34Z" />
          <path fill="#688ba3" d="M54 14Q70 16 69 34C69 47 60 57 50 57Q44 57 39 52C58 53 65 27 54 14Z" />
          <path fill="#36566d" d="M5 103 11 82Q13 72 26 67L38 62 50 76 62 62 74 67Q87 72 89 82L95 103Z" />
          <path fill="#f7fafc" d="M39 60 50 70 61 60 65 64 50 91 35 64Z" />
          <path fill="#547990" d="M35 63 50 91 28 75 32 72 28 66ZM65 63 50 91 72 75 68 72 72 66Z" />
        </svg>
      )}
    </div>
  )
}
