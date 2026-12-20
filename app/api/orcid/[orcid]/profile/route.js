import { isValidOrcid,normalizeOrcid } from '../../../../lib/orcid'

export async function GET(request,{params}){
  const id=normalizeOrcid((await params).orcid)
  if(!isValidOrcid(id))return Response.json({},{status:400})
  try{
    const response=await fetch('https://pub.orcid.org/v3.0/'+id+'/record',{
      headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000),cache:'no-store'
    })
    if(!response.ok)return Response.json({})
    const data=await response.json()
    const n=data.person?.name
    const name=[n?.['given-names']?.value,n?.['family-name']?.value].filter(Boolean).join(' ')
    const groups=data['activities-summary']?.employments?.['affiliation-group']||[]
    const jobs=groups.flatMap(group=>group.summaries||[]).map(s=>s['employment-summary']).filter(job=>job&&!job['end-date'])
    const orgs=[...new Set(jobs.map(job=>job.organization?.name).filter(Boolean))]
    return Response.json({name,university:orgs.length===1?orgs[0]:''})
  }catch{return Response.json({})}
}
