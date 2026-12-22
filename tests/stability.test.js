import test from 'node:test'
import assert from 'node:assert/strict'
import {dedupeWorks, doiApiPath, isValidDoi, normalizeDoi} from '../app/lib/works.js'
import {findSiteMatch, possibleDuplicate} from '../app/lib/orcid.js'
import {linkedAuthors,namesInOrder} from '../app/lib/authorNames.js'
import {makeBatch,resumeBatch} from '../app/lib/uploadQueue.js'

const title='Analysis of solar cells in winter'
const a={id:1,doi:'10.1234/one',title,authors:'A. Karimov'}
const b={...a,id:2,doi:'10.1234/two'}
for(const input of ['', 'doi:', '10.1/a','10.1234/', '10.1234/a b','10.1234/a\nb','abc','10.1234567890/x']){
  test('reject '+JSON.stringify(input),()=>{
    assert.equal(isValidDoi(input),false)
    assert.equal(doiApiPath(input),null)
  })
}
for(const input of ['DOI: 10.1234/ONE','https://doi.org/10.1234/One',' 10.1234/one ']){
  test('same DOI '+input,()=>{
    assert.equal(normalizeDoi(input),a.doi)
    assert.equal(findSiteMatch({doi:input},[b,a]),a)
    assert.deepEqual(dedupeWorks([a,{...b,doi:input}]),[a])
  })
}
test('different DOI, identical title and authors',()=>{
  assert.deepEqual(dedupeWorks([a,b]),[a,b])
  assert.equal(findSiteMatch(b,[a]),null)
  assert.equal(possibleDuplicate(a,[b]),false)
})
test('missing DOI is advisory',()=>{
  const c={...a,doi:null}, d={...b,doi:null}
  assert.deepEqual(dedupeWorks([c,d,c]),[c,d])
  assert.equal(findSiteMatch(c,[a]),null)
  assert.equal(possibleDuplicate(c,[a]),true)
})
test('explicit author boundaries',()=>assert.deepEqual(namesInOrder('Karimov, Aziz; Salimova, Lola'),['Karimov, Aziz','Salimova, Lola']))
test('ordinary comma list',()=>assert.deepEqual(namesInOrder('Aziz Karimov, Lola Salimova'),['Aziz Karimov','Lola Salimova']))
test('legacy initials',()=>assert.deepEqual(namesInOrder('Boboev, A.Y, Muminov, O.S'),['A. Y. Boboev','O. S. Muminov']))
test('distinct confirmed profiles',()=>assert.equal(linkedAuthors([{name:'Ali',profile_id:1},{name:'B.',profile_id:2}]).length,2))

for(const phase of ['put','attach','lost']){
 for(const failAt of [0,5,9]){
  test(phase+' interruption at '+failAt,async()=>{
    const queue=makeBatch(Array.from({length:10},(_,i)=>({name:'paper.PDF',i})),'project/user/')
    const stored=new Set(), linked=new Set()
    let interrupted=false
    function stop(item,when){
      if(!interrupted && item.file.i===failAt && phase===when){
        interrupted=true
        throw Error('offline')
      }
    }
    const ops={
      exists:item=>linked.has(item.path),
      put:item=>{stop(item,'put');assert.ok(!stored.has(item.path));stored.add(item.path)},
      attach:item=>{stop(item,'attach');assert.ok(!linked.has(item.path));linked.add(item.path);stop(item,'lost')}
    }
    await assert.rejects(resumeBatch(queue,ops),new RegExp('^Error: '+failAt+'/10'))
    await resumeBatch(queue,ops)
    await resumeBatch(queue,ops)
    assert.equal(stored.size,10)
    assert.equal(linked.size,10)
    assert.ok(queue.every(x=>x.done&&x.path.endsWith('.pdf')))
  })
 }
}
