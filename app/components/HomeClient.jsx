'use client'
import { watchPublicWorks } from '../lib/publicWorks'
import Bell,{useInbox} from '../components/Notifications'
import { useEffect, useState } from 'react'
import { getSessionUser } from '../lib/supabase'
import WorkspaceHeader from './WorkspaceHeader'
import WorkFilter from './WorkFilter'
import Mark from './Mark'
import Eye from './Eye'
import Authors, { namesInOrder } from './Authors'
import DoiLink from './DoiLink'
import { doiUrl, CATEGORIES, matchesWork, visibleCategory } from '../lib/works'
import { openWorkFile } from '../lib/files'

export default function HomeClient({ works: initialWorks = [], initialError = false }) {
  const [works, setWorks] = useState(initialWorks)
  const [failed, setFailed] = useState(initialError)
  useEffect(() => watchPublicWorks(result => {
    if (!result.failed) setWorks(result.works)
    setFailed(result.failed)
  }), [])
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState(0)
  const [user, setUser] = useState(null)
  const inbox = useInbox(user?.id)
  const [expandedId, setExpandedId] = useState(null)
  useEffect(() => {
    let active = true
    getSessionUser().then(currentUser => {
      if (active) setUser(currentUser)
    })
    return () => {
      active = false
    }
  }, [])

  const filtered = works.filter(w => matchesWork(w, { search, category }))

  const handleOpenFile = async (work) => {
    try {
      await openWorkFile(work.file_url, work.file_name)
    } catch (err) {
      alert(err.message)
    }
  }

  return <div className="aw-page">
    <WorkspaceHeader section="home" loggedIn={!!user} inbox={inbox}/>
    <main className="aw-library">
      <div className="aw-page-heading"><h1>Ilmiy ishlar</h1></div>
      <WorkFilter search={search} onSearch={setSearch} category={category} onCategory={setCategory}/>
      {failed&&<p className="aw-error" role="alert">Ishlarni yuklab bo‘lmadi. <button onClick={()=>location.reload()}>Qayta urinish</button></p>}
      {!failed&&filtered.length===0&&<div className="aw-empty"><Mark name="folder"/><p>{search||category?'Mos ish topilmadi':'Hozircha ilmiy ishlar yo‘q'}</p>{(search||category!==0)&&<button className="aw-secondary" onClick={()=>{setSearch('');setCategory(0)}}>Filtrlarni tozalash</button>}</div>}
      <div className="aw-work-list">
      {filtered.map(work=>{
        const expanded=expandedId===work.id
        return <article className={'aw-work-row'+(expanded?' expanded':'')} key={work.id}>
          <button type="button" className="aw-work-trigger" aria-expanded={expanded} onClick={()=>setExpandedId(expanded?null:work.id)}>
            <div className="aw-work-summary">
             <h2>{work.title}</h2>
             {work.authors&&<p className="aw-byline">{namesInOrder(work.authors).join(', ')}</p>}
             <p className="aw-meta">{[visibleCategory(work.category_id),work.journal].filter(Boolean).join(' · ')}</p>
            </div>
            <span className={'aw-chevron'+(expanded?' is-open':'')}><Mark name="next"/></span>
          </button>
          {work.doi&&<div className="aw-doi"><DoiLink doi={work.doi}/></div>}
          {expanded&&<div className="aw-work-details">
            {!doiUrl(work.doi)&&work.file_url&&<button className="aw-icon-action" onClick={()=>handleOpenFile(work)} aria-label="Hujjatni ko‘rish" title="Hujjatni ko‘rish"><Eye/></button>}
            <Authors workId={work.id} value={work.authors}/>
          </div>}
        </article>
      })}
      </div>
    </main>
  </div>
}
