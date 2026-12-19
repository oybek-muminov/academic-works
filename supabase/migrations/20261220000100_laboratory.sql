create schema aw_internal;
revoke all on schema aw_internal from public;
grant usage on schema aw_internal to authenticated;
create table public.lab_projects(
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users,
 title text not null check(length(trim(title)) between 1 and 800), journal text not null default '', note text not null default '',
 members uuid[] not null default '{}', status text not null default 'draft' check(status in ('draft','started','in_progress','final_edit','submitted','returned','accepted','published')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 work_id uuid unique references public.works(id), check(status='draft' or cardinality(members)>0));
create table public.lab_entries(
 id uuid primary key default gen_random_uuid(), project_id uuid not null references public.lab_projects,
 actor uuid not null default auth.uid() references auth.users, target uuid references public.profiles,
 kind text not null check(kind in ('note','file','final','task','title','journal','shared','forward')),
 body text not null default '', path text unique, filename text, source_id uuid references public.lab_entries,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index lab_entry_project on public.lab_entries(project_id,created_at);
create unique index lab_shared on public.lab_entries(source_id) where kind='shared';
create table public.work_authors(
 work_id uuid references public.works on delete cascade, position int not null, name text not null check(length(trim(name))>0),
 profile_id uuid references public.profiles on delete set null, primary key(work_id,position),unique(work_id,profile_id));
create index work_authors_profile on public.work_authors(profile_id);
alter table public.lab_projects enable row level security;
alter table public.lab_entries enable row level security;
alter table public.work_authors enable row level security;
revoke all on public.lab_projects,public.lab_entries,public.work_authors from anon,authenticated,public;
grant select on public.lab_projects,public.lab_entries,public.work_authors to authenticated;
grant select on public.work_authors to anon;
create policy lab_read on public.lab_projects for select to authenticated using(owner_id=(select auth.uid()) or (status<>'draft' and (select auth.uid())=any(members)));
create policy entry_read on public.lab_entries for select to authenticated using(exists(select from public.lab_projects p where p.id=lab_entries.project_id and (p.owner_id=auth.uid() or (p.status<>'draft' and auth.uid()=any(p.members)))));
create policy author_read on public.work_authors for select to anon,authenticated using(exists(select from public.works w where w.id=work_authors.work_id and (w.is_public or w.user_id=auth.uid())));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('lab-private','lab-private',false,20971520,array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png','image/webp','image/gif']);
create policy lab_upload on storage.objects for insert to authenticated with check(bucket_id='lab-private' and split_part(name,'/',2)=auth.uid()::text and exists(select from public.lab_projects p where p.id::text=split_part(name,'/',1) and p.status<>'published' and (p.owner_id=auth.uid() or (p.status<>'draft' and auth.uid()=any(p.members)))));
create policy lab_download on storage.objects for select to authenticated using(bucket_id='lab-private' and exists(select from public.lab_entries e join public.lab_projects p on p.id=e.project_id where e.path=objects.name and (p.owner_id=auth.uid() or (p.status<>'draft' and auth.uid()=any(p.members)))));
create function aw_internal.change_lab(op text, j jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p public.lab_projects; m uuid[]; t uuid:=(j->>'target')::uuid; k text:=j->>'kind'; f text:=j->>'path'; src uuid:=(j->>'source')::uuid; w uuid; d text; names text; filelink text; 
begin
 if u is null then raise exception 'Login required'; end if;
 if op in ('new','edit') then
 select coalesce(array_agg(id),'{}') into m from public.profiles where id<>u and id::text in(select jsonb_array_elements_text(j->'members'));
 end if;
 if op='new' then
 insert into public.lab_projects(owner_id,title,journal,note,members,status) values(u,j->>'title',coalesce(j->>'journal',''),coalesce(j->>'note',''),m,case when j->>'status'='started' then 'started' else 'draft' end) returning * into p;
 return p.id;
 end if;
 select * into p from public.lab_projects where id=(j->>'id')::uuid for update;
 if not found or p.status='published' or (u<>p.owner_id and (p.status='draft' or not u=any(p.members))) then raise exception 'Access denied'; end if;
 if t is not null and t<>p.owner_id and not t=any(p.members) then raise exception 'Invalid member'; end if;
 if op='edit' and u=p.owner_id then
 update public.lab_projects set title=j->>'title',journal=j->>'journal',note=j->>'note',members=m where id=p.id;
 elsif op='status' and j->>'status' in ('started','in_progress','final_edit','submitted','returned','accepted') then
 update public.lab_projects set status=j->>'status' where id=p.id;
 elsif op in ('add','replace') then
 if k='task' and u<>p.owner_id then raise exception 'Owner only'; end if;
 if k='final' and p.status<>'final_edit' then raise exception 'Final closed'; end if;
 if k in ('file','final') then
 if f is null or split_part(f,'/',1)<>p.id::text or split_part(f,'/',2)<>u::text or not exists(select from storage.objects where bucket_id='lab-private' and name=f and owner_id=u::text) then raise exception 'Invalid file'; end if;
 elsif f is not null or nullif(trim(j->>'body'),'') is null and k not in ('shared','forward') then raise exception 'Invalid entry'; end if;
 if k in ('shared','forward') and not exists(select from public.lab_entries where id=src and project_id=p.id and kind='file') then raise exception 'Invalid source'; end if;
 if k='forward' and (t is null or t=u) then raise exception 'Invalid recipient'; end if;
 if op='replace' then
 update public.lab_entries set path=f,filename=j->>'filename',body=coalesce(j->>'body',''),updated_at=now() where id=src and actor=u and project_id=p.id and kind=k and k in ('file','final');
 if not found then raise exception 'Invalid replacement'; end if;
 else
 insert into public.lab_entries(project_id,actor,target,kind,body,path,filename,source_id) values(p.id,u,t,k,coalesce(j->>'body',''),f,j->>'filename',case when k in ('shared','forward') then src end);
 end if;
 elsif op='publish' and p.status='accepted' then
 d:=nullif(lower(regexp_replace(trim(j->>'doi'),'^https?://(dx\.)?doi\.org/','','i')),'');
 filelink:=nullif(j->>'url','');
 if filelink is not null and not exists(select from storage.objects where bucket_id='works-files' and owner_id=u::text and name ~ '^[a-f0-9-]+/[a-f0-9-]+\.pdf$' and filelink='https://gmdqqiducrpmxytdeafe.supabase.co/storage/v1/object/public/works-files/'||name) then raise exception 'Invalid PDF'; end if;
 if d is null and filelink is null or d is not null and d !~ '^10\.[0-9]{4,9}/[^[:space:]]+$' then raise exception 'DOI yoki PDF kerak'; end if;
 perform pg_advisory_xact_lock(hashtextextended(coalesce(d,lower(trim(j->>'title'))),0));
 if exists(select from public.works where lower(regexp_replace(trim(doi),'^https?://(dx\.)?doi\.org/','','i'))=d or (d is null and lower(trim(title))=lower(trim(j->>'title')) and journal=j->>'journal')) then raise exception 'Nashr omborda mavjud'; end if;
 select string_agg(a->>'name',', ' order by i) into names from jsonb_array_elements(j->'authors') with ordinality x(a,i);
 if names is null or nullif(trim(j->>'title'),'') is null then raise exception 'Muallif va nom kerak'; end if;
 insert into public.works(user_id,title,journal,authors,doi,category_id,is_public,file_url,file_name,description) values(u,j->>'title',j->>'journal',names,d,1,true,filelink,j->>'filename',j->>'citation') returning id into w;
 insert into public.work_authors(work_id,position,name,profile_id) select w,i,a->>'name',nullif(a->>'profile','')::uuid from jsonb_array_elements(j->'authors') with ordinality x(a,i);
 update public.lab_projects set status='published',work_id=w where id=p.id;
 else raise exception 'Invalid action'; end if;
 update public.lab_projects set updated_at=now() where id=p.id;
 return coalesce(w,p.id);
end $$;
revoke all on function aw_internal.change_lab(text,jsonb) from public,anon;
grant execute on function aw_internal.change_lab(text,jsonb) to authenticated;
create function public.lab_action(op text,j jsonb) returns uuid language sql security invoker set search_path='' as $$select aw_internal.change_lab(op,j)$$;
revoke all on function public.lab_action(text,jsonb) from public,anon;
grant execute on function public.lab_action(text,jsonb) to authenticated;
notify pgrst,'reload schema';