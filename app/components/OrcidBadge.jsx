import {syncEnabled} from '../lib/syncEnabled'
import {supabase} from '../lib/supabase'

export function directory(id){
  if(syncEnabled)return supabase.rpc('aw_directory',{person:id||null})
  const query=supabase.from('profiles').select('id,full_name,university,avatar_url')
  return id?query.eq('id',id):query.order('full_name')
}

export default function OrcidBadge({id}){
  if(!id)return null
  const label='Tasdiqlangan ORCID · '+id
  return <span role="img" aria-label={label} title={label}
    className="inline-flex align-middle items-center justify-center ml-1 rounded-full bg-[#a6ce39] text-[#193040] font-bold"
    style={{width:18,height:18,fontSize:11,lineHeight:1}}>iD</span>
}
