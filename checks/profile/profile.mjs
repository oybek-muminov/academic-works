// npm --prefix checks/profile install && npm --prefix checks/profile test
// In-memory PostgreSQL only. No network, real accounts or project credentials.
import {PGlite} from '@electric-sql/pglite'
import {readFile} from 'node:fs/promises'
import test,{before,after,beforeEach} from 'node:test'
import assert from 'node:assert/strict'

const db=new PGlite()
const sql=async(q,args=[]) => (await db.query(q,args)).rows
const save=(name='Karim',nick='karim',join=null)=>sql(
  "select public.aw_save_profile($1,' University ',$2,$3)",[name,nick,join])
const state=()=>sql('select * from profiles left join profile_logins on user_id=id left join lab_availability on profile_id=id')
before(async()=>{
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$
      select '00000000-0000-4000-8000-000000000001'::uuid $$;
    create function auth.jwt() returns jsonb language sql as $$
      select jsonb_build_object('email',current_setting('fixture.email',true)) $$;
    create table profiles(id uuid primary key, full_name text, university text, username text, orcid text);
    create table profile_logins(user_id uuid primary key,username text unique,email text);
    create table lab_availability(profile_id uuid primary key);
    create table works(user_id uuid,doi text);
  `)
  const migration=await readFile(new URL('../../supabase/migrations/20261222000100_profile_atomic.sql',import.meta.url),'utf8')
  await db.exec(migration)
  await db.exec(migration)
})
beforeEach(async()=>db.exec("truncate profiles,profile_logins,lab_availability,works; set fixture.email='test@example.invalid'"))
after(async()=>db.close())
test('save normalizes all profile fields',async()=>{
  await save('  Karim ',' KARIM ')
  const [row]=await state()
  assert.deepEqual([row.full_name,row.university,row.username,row.email],['Karim','University','karim','test@example.invalid'])
})
test('login conflict rolls back profile and new participation',async()=>{
  await save()
  await sql("update profiles set university='Old University'")
  const old=await state()
  await sql("insert into profile_logins values(gen_random_uuid(),'taken','other@example.invalid')")
  await assert.rejects(save('Changed','taken',true),{code:'23505'})
  assert.deepEqual(await state(),old)
})
test('failed final write rolls back both preceding writes',async()=>{
  await sql('alter table lab_availability add constraint simulated_failure check(false)')
  try{
    await assert.rejects(save('Test','valid',true),{code:'23514'})
    assert.deepEqual(await state(),[])
    assert.deepEqual(await sql('select * from profile_logins'),[])
  }finally{await sql('alter table lab_availability drop constraint simulated_failure')}
})
test('repeat save preserves lab membership and ORCID',async()=>{
  await save('Test','test',true)
  await sql("update profiles set orcid='fixture'")
  await save()
  const [row]=await state()
  assert.equal(row.id,row.profile_id)
  assert.equal(row.orcid,'fixture')
})
test('clear username removes login only',async()=>{
  await save();await save('Karim',' ')
  assert.equal((await state())[0].user_id,null)
})
test('ORCID account without email',async()=>{
  await sql("set fixture.email=''");await save()
  assert.equal((await sql('select username from profiles'))[0].username,'karim')
  assert.deepEqual(await sql('select * from profile_logins'),[])
})
for(const [name,nick] of [[' ','good'],['Valid','ab'],['Valid','bad-name']])
  test('reject invalid profile '+name+nick,async()=>{
    await assert.rejects(save(name,nick),{code:'22023'})
    assert.deepEqual(await state(),[])
  })
test('same owner DOI uniqueness ignores case, accepts different DOI',async()=>{
  await sql("insert into works values(auth.uid(),'10.1234/ABC'),(auth.uid(),'10.1234/xyz')")
  await assert.rejects(sql("insert into works values(auth.uid(),' 10.1234/abc ')"),{code:'23505'})
})
