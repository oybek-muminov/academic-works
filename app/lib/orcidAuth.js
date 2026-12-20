import { isValidOrcid, normalizeOrcid } from './orcid.js'

export const provider = 'custom:orcid'

export function verifiedOrcid(user) {
  const identity = user?.identities?.find(item => item.provider === provider)
  const id = normalizeOrcid(identity?.identity_data?.sub || identity?.id)
  return isValidOrcid(id) ? id : ''
}

export function returnPath(lab, link) {
  const params = new URLSearchParams()
  if (lab) params.set('next','laboratoriya')
  if (link) params.set('link','1')
  return '/auth/finish' + (params.size ? '?' + params : '')
}
