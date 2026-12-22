export const CATEGORIES = ['Barchasi', 'Maqola', 'Tezis', 'Kitob', 'Sertifikat', 'Loyiha', 'Boshqa']
export const CATEGORY_OPTIONS = CATEGORIES.slice(1)

export const visibleCategory = (id) => (id >= 1 && id < CATEGORIES.length ? CATEGORIES[id] : '')

export const matchesWork = (work, { search = '', category = 0 } = {}) => {
  const term = search.trim().toLowerCase()
  const haystack = [work.title, work.authors, work.journal, work.doi, work.year]
    .filter(value => value !== null && value !== undefined && String(value).trim() !== '')
    .join(' ')
    .toLowerCase()
  const inText = !term || haystack.includes(term)
  return inText && (category === 0 || work.category_id === category)
}

// Crossref ish turini sayt kategoriyasiga moslashtiradi; noma'lum tur uchun 0.
const CATEGORY_BY_CROSSREF_TYPE = {
  'journal-article': 1,
  'posted-content': 1,
  'proceedings-article': 2,
  'book': 3,
  'book-chapter': 3,
  'edited-book': 3,
  'monograph': 3,
  'reference-book': 3,
  'report': 6,
  'dissertation': 6,
  'dataset': 6,
}

export const categoryFromCrossrefType = (type) =>
  CATEGORY_BY_CROSSREF_TYPE[String(type || '').toLowerCase()] || 0

// DOI har xil ko'rinishda kiritilishi mumkin: to'liq havola, "doi:" prefiksi,
// katta harflar yoki bo'sh joylar bilan. Hammasini bitta ko'rinishga keltiramiz.
const DOI_PREFIX = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i

export const normalizeDoi = (value) => {
  if (!value) return ''
  return String(value)
    .trim()
    .replace(DOI_PREFIX, '')
    .replace(/^\/+/, '')
    .toLowerCase()
}

export const isValidDoi = (value) => /^10\.\d{4,9}\/\S+$/.test(normalizeDoi(value))

// doi.org `#` va `?` belgilarini yo'l qismida qabul qilmaydi.
export const doiUrl = (value) => {
  const doi = normalizeDoi(value)
  if (!isValidDoi(doi)) return null
  return `https://doi.org/${doi.replace(/#/g, '%23').replace(/\?/g, '%3F')}`
}

// Crossref API uchun xavfsiz yo'l: `/` saqlanadi, qolgan belgilar kodlanadi.
export const doiApiPath = (value) => {
  const doi = normalizeDoi(value)
  if (!isValidDoi(doi)) return null
  return doi.split('/').map(encodeURIComponent).join('/')
}

// DOI bo‘lmasa faqat aynan bir yozuvni takror ko‘rsatmaymiz.
export const dedupeWorks = (works) => {
  const seen = new Set()
  return works.filter(work => {
    const doi = normalizeDoi(work.doi)
    const key = isValidDoi(doi) ? 'doi:' + doi : work.id ? 'id:' + work.id : null
    if (!key) return true
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function filterRow({w, facets}, selected, search) {
  const term = search.trim().toLowerCase()
  const found = matchesWork(w, {search}) ||
    (w.type || '').toLowerCase().includes(term) ||
    facets[1].join(' ').toLowerCase().includes(term)
  return found && selected.every((values,index) =>
    !values.length || values[index === 1 ? 'every' : 'some'](x => facets[index].includes(x)))
}
