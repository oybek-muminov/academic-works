import {normalizeOrcid, isValidOrcid} from './orcid.js'
// Legacy imports sometimes store "Surname, A.Y." or even two position rows.
const initials = /^(?:\p{Lu}\p{Ll}{0,2}\.\s*)+(?:\p{Lu}\p{Ll}{0,2})?$|^\p{Lu}$/u
const clean = s => s.trim().replace(/[*†‡]+$/g, '').trim().replace(/\s+[a-z]$/, '').trim()
const format = (family, short) => short.match(/\p{Lu}\p{Ll}{0,2}/gu).join('. ') + '. ' + family

function pairRows(rows) {
  const result = []
  for (const row of rows) {
    const prev = result.at(-1)
    if (prev && initials.test(row.name) && !initials.test(prev.name) &&
        !prev.name.includes('.') && !(prev.profile_id && row.profile_id && prev.profile_id !== row.profile_id)) {
      prev.name = format(prev.name, row.name)
      prev.profile_id ||= row.profile_id
    } else {
      result.push({ ...row })
    }
  }
  return result
}

export function namesInOrder(value) {
  const groups = (value || '').split(/[;\r\n]+/).filter(g => g.trim())
  return groups.flatMap(group => {
    const rows = group.split(',').map(clean).filter(Boolean).map(name => ({ name }))
    // Explicit separators disambiguate "Karimov, Aziz; Salimova, Lola".
    if (groups.length > 1 && rows.length === 2 && rows.every(r => /^\p{L}[\p{L}‘’ʻʼ'’-]+$/u.test(r.name)))
      return [rows.map(r => r.name).join(', ')]
    return pairRows(rows).map(row => row.name)
  })
}

export function linkedAuthors(links) {
  return pairRows(links.map(row => {
    const names = namesInOrder(row.name)
    return { ...row, name: names.length === 1 ? names[0] : row.name }
  }))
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

export function publicationAuthors(rows, people) {
  const ids = rows.map(row => isValidOrcid(row.orcid) ? normalizeOrcid(row.orcid) : '')
  return rows.map(({name,authenticated,orcid},i) => {
    const id=ids[i]
    const exact=id ? people.filter(p=>normalizeOrcid(p.verified_orcid)===id) : []
    const result={name,profile:''}
    if (orcid && (!id || ids.filter(x=>x===id).length!==1 || exact.length>1)) return result
    if (exact.length===1 && authenticated===true) return {...result,profile:exact[0].id}
    const candidates=exact.length ? exact : people.filter(p=>
      (!id || !p.verified_orcid) && matches(name,p.full_name))
    return candidates.length===1 ? {...result,suggestion:candidates[0]} : result
  })
}

// An old publication may have been edited. Never assign by position alone.
export function reviewAuthors(list, contributors, people) {
  const aligned = list.length === contributors.length &&
    list.every((row,i)=>row.name.trim() === contributors[i].name?.trim())
  const reserved = new Set(list.map(row=>row.profile_id).filter(Boolean))
  const proposed = aligned ? publicationAuthors(contributors, people) : []
  return list.map((row,i)=>{
    const id = proposed[i]?.profile
    const unique = id && !reserved.has(id) &&
      list.filter(x=>x.name.trim()===row.name.trim()).length===1
    return {...row, profile:row.profile_id || (unique ? id : '')}
  })
}
