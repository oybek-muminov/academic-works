'use client'
import {useState,useRef,useEffect} from 'react'
import {directory} from './OrcidBadge'
import {doiApiPath} from '../lib/works'
import {namesInOrder,matches,reviewAuthors} from '../lib/authorNames'
import {supabase} from '../lib/supabase'

export default function AuthorReview({work}){
  const [people,setPeople]=useState([])
  const [rows,setRows]=useState(null)
  const [busy,lock]=useState(false)
  const [note,tell]=useState('')
  const dialog=useRef(null)
  const shown=!!rows
  useEffect(()=>{
    if(shown && !dialog.current?.open)dialog.current?.showModal()
  },[shown])
  async function open(){
    lock(true);tell('')
    try{
      const path=doiApiPath(work.doi)
      const [profiles,links,metadata]=await Promise.all([
        directory(),supabase.from('work_authors').select('position,name,profile_id').eq('work_id',work.id).order('position'),
        path ? fetch('/api/doi/'+path,{signal:AbortSignal.timeout(5000)})
          .then(r=>r.ok?r.json():null).catch(()=>null) : null
      ])
      if(links.error||profiles.error)throw Error()
      setPeople(profiles.data)
      const list=links.data.length?links.data:namesInOrder(work.authors).map(name=>({name}))
      setRows(reviewAuthors(list,metadata?.contributors||[],profiles.data))
    }catch{tell('Mualliflar yuklanmadi. Qayta urining.')}
    finally{lock(false)}
  }
  async function save(){
    lock(true)
    try{
      const {data,error}=await supabase.rpc('aw_confirm_authors',{wid:work.id,people:rows.map(({name,profile})=>({name,profile}))})
      if(error||!data)throw Error()
      tell(data+' ta muallif bog‘landi.')
      setRows(null)
    }catch{tell('Saqlanmadi. Mualliflar tartibini qayta tekshiring.')}
    finally{lock(false)}
  }
  return <div className="mt-2 text-sm">
    {!rows&&<button disabled={busy} className="text-blue-700" onClick={open}>Mualliflarni tekshirish</button>}
    {rows&&<dialog ref={dialog} aria-label="Mualliflarni tekshirish" onCancel={e=>{e.preventDefault();if(!busy)setRows(null)}}
      className="m-auto w-[92vw] max-w-lg max-h-[85dvh] overflow-auto space-y-3 rounded-xl bg-white p-5 backdrop:bg-black/30">
      <h2 className="font-semibold">Mualliflarni tekshirish</h2>
      {rows.map((r,i)=><label key={i} className="block">{i+1}. {r.name}
        <select className="block w-full max-w-full bg-white rounded border p-2" disabled={!!r.profile_id||busy} value={r.profile}
          onChange={e=>setRows(rows.map((v,k)=>k===i?{...v,profile:e.target.value}:v))}>
          <option value="">Bog‘lanmagan</option>
          {people.map(person=><option key={person.id} value={person.id} disabled={rows.some((v,k)=>k!==i&&v.profile===person.id)}>
            {matches(r.name,person.full_name)?'Ehtimoliy moslik · ':''}{person.full_name} · {person.university} {person.verified_orcid}
          </option>)}
        </select>
      </label>)}
      {rows.some(x=>!x.profile_id&&x.profile)&&<button className="mr-3 text-blue-700" disabled={busy} onClick={save}>Tanlanganlarni bog‘lash</button>}
      <button disabled={busy} onClick={()=>{setRows(null);tell('')}}>Yopish</button>
      <p role="status">{note}</p>
    </dialog>}
    {!rows&&<p role="status">{note}</p>}
  </div>
}
