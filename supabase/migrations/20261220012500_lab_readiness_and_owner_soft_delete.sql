alter table public.lab_projects add column ready boolean not null default false, add column deleted_at timestamptz;
alter policy lab_read on public.lab_projects using (deleted_at is null and (owner_id=(select auth.uid()) or (status<>'draft' and (select auth.uid())=any(members))));
CREATE OR REPLACE FUNCTION aw_internal.change_lab(op text, j jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 if not found or p.deleted_at is not null or p.status='published' or (u<>p.owner_id and (p.status='draft' or not u=any(p.members))) then raise exception 'Access denied'; end if;
 if t is not null and t<>p.owner_id and not t=any(p.members) then raise exception 'Invalid member'; end if;
 if op='edit' and u=p.owner_id then
 update public.lab_projects set title=j->>'title',journal=j->>'journal',note=j->>'note',members=m where id=p.id;
 elsif op='delete' and u=p.owner_id then
 update public.lab_projects set deleted_at=now(),ready=false where id=p.id;
 elsif op='ready' and p.status not in ('draft','submitted','accepted') then
 if (j->>'ready')::boolean and not exists(select from public.lab_entries where project_id=p.id and kind='final') then
 raise exception 'Avval yakuniy faylni yuklang.'; end if;
 update public.lab_projects set ready=(j->>'ready')::boolean where id=p.id;
 elsif op='unfinal' and p.status not in ('draft','submitted','accepted') then
 update public.lab_entries set kind='file' where project_id=p.id and id=src and kind='final';
 if not found then raise exception 'Yakuniy fayl topilmadi.'; end if;
 update public.lab_projects set ready=false where id=p.id;
 elsif op='status' and j->>'status'='started' and p.status='draft' and u=p.owner_id then
 update public.lab_projects set status='started' where id=p.id;
 elsif op='submit' and p.ready and p.status not in ('draft','submitted','accepted') then
 update public.lab_projects set status='submitted',ready=false where id=p.id;
 elsif op='reopen' and p.status in ('submitted','accepted') then
 update public.lab_projects set status='in_progress',ready=false where id=p.id;
 elsif op in ('add','replace') then
 if k='task' and u<>p.owner_id then raise exception 'Owner only'; end if;
 if k='final' then
 if p.status in ('draft','submitted','accepted') then raise exception 'Final closed'; end if;
 update public.lab_projects set ready=false where id=p.id;
 end if;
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
 elsif op='publish' and p.status in ('submitted','accepted') then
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
end $function$
;