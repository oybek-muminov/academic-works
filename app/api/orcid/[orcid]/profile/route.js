import {createClient} from '@supabase/supabase-js'
import {verifiedOrcid} from '../../../../lib/orcidAuth'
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
    const info={name,university:orgs.length===1?orgs[0]:''}
    const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if(token){
      const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
      const {data:{user}}=await db.auth.getUser(token)
      if(!user||verifiedOrcid(user)!==id)return Response.json({},{status:403})
      info.emails=(data.person?.emails?.email||[]).filter(x=>x.visibility==='PUBLIC'&&x.verified===true).map(x=>x.email)
      const schools=data['activities-summary']?.educations?.['affiliation-group']||[]
      info.details=[
        ...(data.person?.['other-names']?.['other-name']||[]).map(x=>({label:'Boshqa ism',value:x.content})),
        ...jobs.map(x=>({label:'Lavozim',value:x['role-title']})),
        ...schools.flatMap(x=>x.summaries||[]).map(x=>({label:'Ta’lim',value:x['education-summary']?.organization?.name}))
      ].filter(x=>x.value)
    }
    return Response.json(info,{headers:{'Cache-Control':'private, no-store'}})
  }catch{return Response.json({})}
}
