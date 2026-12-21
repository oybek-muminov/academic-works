import {CATEGORIES} from '../lib/works'
import Mark from './Mark'

export default function WorkFilter({search,onSearch,category,onCategory}){
 return <div className="aw-filter">
  <div className="aw-search">
   <Mark name="search"/>
   <input type="search" aria-label="Ilmiy ishlarni qidirish" placeholder="Nomi, muallifi yoki DOI…" value={search} onChange={e=>onSearch(e.target.value)}/>
   {search&&<button type="button" aria-label="Qidiruvni tozalash" onClick={()=>onSearch('')}><Mark name="close"/></button>}
  </div>
  <label className="aw-category"><span className="sr-only">Ish turi</span><select value={category} onChange={e=>onCategory(Number(e.target.value))}>
   {CATEGORIES.map((cat,i)=><option key={cat} value={i}>{i===0?'Barcha turlar':cat}</option>)}
  </select></label>
 </div>
}
