import test from 'node:test'
import assert from 'node:assert/strict'
import { publicationAuthors } from '../app/lib/authorNames.js'
import { filterRow, doiApiPath, doiUrl } from '../app/lib/works.js'
import { discardRejected, validate } from '../app/lib/uploadQueue.js'

const orcid='0000-0002-1825-0097'
const person={id:1,full_name:'Aziz Karimov',verified_orcid:orcid}
const author={name:'A. Karimov',orcid,authenticated:true}
const different={...person,id:2,verified_orcid:'0000-0001-5109-3700'}
const resolve=(changes={},people=[person])=>publicationAuthors([{...author,...changes}],people)[0]
test('authenticated ORCID links',()=>assert.equal(resolve().profile,1))
test('ORCID URL normalized',()=>assert.equal(resolve({orcid:'https://orcid.org/'+orcid}).profile,1))
test('verified ORCID overrides spelling',()=>assert.equal(resolve({name:'Karimoff'}).profile,1))
test('conflicting ID not suggested',()=>assert.equal(resolve({},[different]).suggestion,undefined))
test('unverified ID is advisory',()=>assert.deepEqual(resolve({authenticated:false}),{name:author.name,profile:'',suggestion:person}))
test('non-boolean authentication does not link',()=>assert.equal(resolve({authenticated:'true'}).profile,''))
test('invalid check digit',()=>assert.equal(resolve({orcid:'0000-0002-1825-0098'}).profile,''))
test('ambiguous initials',()=>assert.equal(resolve({orcid:null},[person,different]).suggestion,undefined))
test('name only is advisory',()=>assert.equal(resolve({orcid:null}).profile,''))
test('duplicate directory ID',()=>assert.equal(resolve({},[person,{...person,id:3}]).profile,''))
test('duplicate author ID',()=>assert.deepEqual(publicationAuthors([author,author],[person]).map(x=>x.profile),['','']))
test('publication order preserved',()=>assert.deepEqual(publicationAuthors([{name:'Ali'},author],[person]).map(x=>x.name),['Ali',author.name]))

const row={w:{title:'Solar cells',doi:'10.1234/abc'},facets:[['Maqola'],['Ali','Lola'],['Journal'],['2026']]}
const show=(types=[],names=[],journals=[],years=[],q='')=>filterRow(row,[types,names,journals,years],q)
test('all',()=>assert.ok(show()))
test('type union',()=>assert.ok(show(['Kitob','Maqola'])))
test('author intersection',()=>assert.ok(show([],['Ali','Lola'])))
test('absent third author',()=>assert.ok(!show([],['Ali','Lola','Anvar'])))
test('journal union',()=>assert.ok(show([],[],['Journal','Other'])))
test('years union',()=>assert.ok(show([],[],[],['2025','2026'])))
test('combined year mismatch',()=>assert.ok(!show(['Maqola'],['Lola'],['Journal'],['2024'])))
test('query and filters',()=>assert.ok(show(['Maqola'],['Ali'],[],[],'lOLA')))
test('DOI search',()=>assert.ok(show([],[],[],[],'ABC')))
test('search does not override type',()=>assert.ok(!show(['Kitob'],[],[],[],'Solar')))

for(const ext of ['PDF','DOCX','jpg','jpeg','png','webp','gif'])
  test('allowed '+ext,()=>assert.doesNotThrow(()=>validate([{name:'a.'+ext,size:100}])))
for(const [name,size] of [['empty.pdf',0],['huge.pdf',20971521],['unknown',54],['a.pdf.bak',11]])
  test('reject '+name,()=>assert.throws(()=>validate([{name,size}])))
test('20 MB inclusive',()=>assert.doesNotThrow(()=>validate([{name:'a.pdf',size:20971520}])))
test('check whole batch before upload',()=>assert.throws(()=>validate([{name:'a.png',size:1},{name:'b.jpg',size:0}])))
for(const [code,expected] of [['23505',true],['P0001',true],['',false],['PGRST116',false],['08006',false]]){
  test('cleanup on '+(code||'unknown result'),async()=>{
    let paths=[]
    const bucket={remove:async p=>{paths=p;return {data:p}}}
    assert.equal(await discardRejected(bucket,'new',{code}),expected)
    assert.deepEqual(paths,expected?['new']:[])
  })
}
test('cleanup failure preserves original error',async()=>{
  assert.equal(await discardRejected({remove:async()=>{throw Error('offline')}},'new',{code:'23505'}),false)
})
test('no object to remove',async()=>assert.equal(await discardRejected({},null,{code:'23505'}),false))
test('encode reserved DOI delimiters',()=>assert.equal(doiUrl('10.1234/abc?x#y'),'https://doi.org/10.1234/abc%3Fx%23y'))
test('retain nested DOI path',()=>assert.equal(doiApiPath('10.1234/ABC/xyz'),'10.1234/abc/xyz'))

import {reviewAuthors} from '../app/lib/authorNames.js'
test('preselect a verified profile for review',()=>{
  assert.equal(reviewAuthors([{name:author.name}],[author],[person])[0].profile,1)
})
test('keep existing manual choice',()=>{
  assert.equal(reviewAuthors([{name:author.name,profile_id:2}],[author],[person])[0].profile,2)
})
test('never infer against reordered rows',()=>{
  const rows=reviewAuthors([{name:'Other'},{name:author.name}],[author,{name:'Other'}],[person])
  assert.deepEqual(rows.map(x=>x.profile),['',''])
})
test('offline review stays manual',()=>{
  assert.equal(reviewAuthors([{name:author.name}],[],[person])[0].profile,'')
})
