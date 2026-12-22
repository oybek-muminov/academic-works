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
