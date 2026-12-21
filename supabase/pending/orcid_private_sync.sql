-- Keep the HTTP extension out of the API and restrict URLs to verified ORCID iDs.
create schema aw_orcid_http;
revoke all on schema aw_orcid_http from public, anon, authenticated;
create extension http with schema aw_orcid_http;
create extension if not exists pg_cron;
create table aw_internal.orcid_sync (
 uid uuid primary key references auth.users on delete cascade,
 orcid text not null, checked timestamptz, due timestamptz default now(),
 attempted timestamptz, info jsonb not null default '{}', failed boolean default false
);
create table aw_internal.orcid_seen(
 uid uuid references auth.users on delete cascade, orcid text, code text,
 work_id uuid references public.works on delete set null, primary key(uid,orcid,code)
);
create table aw_internal.orcid_news(
 id uuid primary key default gen_random_uuid(), uid uuid not null references auth.users on delete cascade,
 amount int not null, created_at timestamptz default now(), read_at timestamptz
);
create index on aw_internal.orcid_news(uid, created_at desc);
alter table aw_internal.orcid_sync enable row level security;
alter table aw_internal.orcid_seen enable row level security;
alter table aw_internal.orcid_news enable row level security;
revoke all on aw_internal.orcid_news,aw_internal.orcid_seen,aw_internal.orcid_sync from public,anon,authenticated;

create function aw_internal.orcid_id(u uuid) returns text language sql stable set search_path='' as $$
 select identity_data->>'sub' from auth.identities where user_id=u and provider='custom:orcid'
 and identity_data->>'sub' ~ '^[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X]$' limit 1
$$;
create function aw_internal.orcid_get(i text, endpoint text) returns jsonb language plpgsql set search_path='' as $$
declare r aw_orcid_http.http_response;
begin
 if i !~ '^[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{3}[0-9X]$' or endpoint !~ '^(record|works/[0-9]+(,[0-9]+)*)$' then raise exception 'Invalid endpoint'; end if;
 perform set_config('http.curlopt_timeout_ms','3500',true);
 r:=aw_orcid_http.http(('GET','https://pub.orcid.org/v3.0/'||i||'/'||endpoint,
 array[aw_orcid_http.http_header('Accept','application/json')],null,null)::aw_orcid_http.http_request);
 if r.status<>200 or r.content is null then raise exception 'ORCID unavailable';end if;
 return r.content::jsonb;
end $$;

create function aw_internal.orcid_pull(u uuid) returns jsonb language plpgsql set search_path='' as $$
declare
 st aw_internal.orcid_sync; rec jsonb; item jsonb; meta jsonb; details jsonb; snapshot jsonb;
 code text; codes text[]:='{}'; titles text[]:='{}'; pubs uuid[]:='{}'; match_id uuid;
 t text; d text; byline text; category int; w uuid; added int:=0; more boolean:=false;
begin
 select * into strict st from aw_internal.orcid_sync where uid=u for update;
 if st.orcid is distinct from aw_internal.orcid_id(u) then
   delete from aw_internal.orcid_sync where uid=u;return null;
 end if;
 if st.attempted>now()-interval '1 minute' then return st.info||jsonb_build_object('checked',st.checked,'failed',st.failed,'cached',true);end if;
 update aw_internal.orcid_sync set attempted=now(),due=now()+interval '6 hours' where uid=u;
 begin
 rec:=aw_internal.orcid_get(st.orcid,'record');
 if rec#>>'{orcid-identifier,path}' is distinct from st.orcid then raise exception 'Unexpected ORCID'; end if;
 snapshot:=jsonb_build_object('name',trim(concat_ws(' ',rec#>>'{person,name,given-names,value}',rec#>>'{person,name,family-name,value}')),
 'university',(select case when count(distinct org)=1 then max(org) end from (
 select j#>>'{employment-summary,organization,name}' org from jsonb_array_elements(rec#>'{activities-summary,employments,affiliation-group}') a,
 lateral jsonb_array_elements(a->'summaries') j where j#>>'{employment-summary,end-date}' is null) s));
 for item in select g#>'{work-summary,0}' from jsonb_array_elements(rec#>'{activities-summary,works,group}') g loop
   code:=item->>'put-code';t:=trim(item#>>'{title,title,value}');
   if coalesce(code,'')!~'^[0-9]+$' or coalesce(t,'')='' then continue;end if;
   select lower(regexp_replace(trim(x->>'external-id-value'),'^(https?://(dx\.)?doi\.org/|doi:\s*)','','i')) into d
   from jsonb_array_elements(item#>'{external-ids,external-id}') x where lower(x->>'external-id-type')='doi' limit 1;
   if d !~ '^10\.[0-9]{4,9}/[^[:space:]]+$' then d:=null;end if;
   -- A removed import remains dismissed. Never expose another person's private work.
   if exists(select from aw_internal.orcid_seen s where s.uid=u and s.orcid=st.orcid and s.code=item->>'put-code') then continue;end if;
   select a.id into match_id from public.works a
   where (a.user_id=u or a.is_public) and
   (case when d is not null and nullif(trim(a.doi),'') is not null then
     lower(regexp_replace(trim(a.doi),'^(https?://(dx\.)?doi\.org/|doi:\s*)','','i'))=d
    else lower(trim(a.title))=lower(t) end)
   order by (a.user_id=u) desc nulls last limit 1;
   if match_id is not null then
     if exists(select from public.works where id=match_id and user_id<>u and is_public)
       and not exists(select from public.work_authors where work_id=match_id and profile_id=u) then
       pubs:=array_append(pubs,match_id);
     end if;
     continue;
   end if;
   if cardinality(codes)>=40 then more:=true;exit;end if;
   if coalesce(d,lower(t))=any(titles) then continue;end if;
   titles:=array_append(titles,coalesce(d,lower(t)));
   codes:=array_append(codes,code);
 end loop;
 if cardinality(codes)>0 then
   details:=aw_internal.orcid_get(st.orcid,'works/'||array_to_string(codes,','));
   for meta in select v->'work' from jsonb_array_elements(details->'bulk') v loop
     code:=meta->>'put-code';
     if code is null or not code=any(codes) then continue;end if;
     t:=nullif(trim(meta#>>'{title,title,value}'),'');
     if t is null then continue; end if;
     d:=titles[array_position(codes,code)];
     if d !~ '^10\.[0-9]{4,9}/[^[:space:]]+$' then d:=null;end if;
     category:=case meta->>'type' when 'journal-article' then 1 when 'book-review' then 1 when 'conference-paper' then 2 when 'conference-abstract' then 2 when 'book' then 3 when 'book-chapter' then 3 when 'edited-book' then 3 else 6 end;
     select string_agg(nullif(trim(c#>>'{credit-name,value}'),''),'; ' order by idx) into byline
     from jsonb_array_elements(meta#>'{contributors,contributor}') with ordinality x(c,idx);
     insert into public.works(user_id,title,category_id,doi,journal,authors,is_public)
     values(u,t,category,d,meta#>>'{journal-title,value}',byline,false) returning id into w;
     insert into aw_internal.orcid_seen values(u,st.orcid,code,w);
     added:=added+1;
   end loop;
   if added=0 then raise exception 'No usable work details';end if;
 end if;
 if added>0 then insert into aw_internal.orcid_news(uid,amount) values(u,added);end if;
 snapshot:=snapshot||jsonb_build_object('added',added,'matches',pubs,'more',more);
 update aw_internal.orcid_sync set checked=now(),failed=false,due=now()+case when more then interval '1 hour' else interval '7 days' end,
 info=snapshot where uid=u;
 return snapshot||jsonb_build_object('checked',now());
 exception when others then
   update aw_internal.orcid_sync set failed=true where uid=u;
   return jsonb_build_object('failed',true,'checked',st.checked);
 end;
end $$;
create function aw_internal.orcid_settings(run_now boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); i text:=aw_internal.orcid_id(u); st aw_internal.orcid_sync;
begin
 if i is null then raise exception 'Verify ORCID first';end if;
 insert into aw_internal.orcid_sync(uid,orcid) values(u,i)
 on conflict(uid) do update set orcid=i,info='{}',due=now(),checked=null,attempted=null,failed=false
 where aw_internal.orcid_sync.orcid<>i;
 if run_now then return aw_internal.orcid_pull(u);end if;
 select * into st from aw_internal.orcid_sync where uid=u;
 return st.info||jsonb_build_object('checked',st.checked,'failed',st.failed);
end $$;
create function public.aw_orcid_sync(run_now boolean default false) returns jsonb language sql set search_path='' as $$
 select aw_internal.orcid_settings(run_now)
$$;
create function aw_internal.orcid_tick() returns void language plpgsql set search_path='' as $$
declare u uuid;
begin
 select uid into u from aw_internal.orcid_sync where due<=now() order by due limit 1 for update skip locked;
 if u is not null then perform aw_internal.orcid_pull(u);end if;
 delete from aw_internal.orcid_news where created_at<now()-interval '30 days';
end $$;
revoke execute on function aw_internal.orcid_get(text,text),aw_internal.orcid_pull(uuid),aw_internal.orcid_tick(),aw_internal.orcid_id(uuid),aw_internal.orcid_settings(boolean),public.aw_orcid_sync(boolean) from public,anon,authenticated;
grant execute on function aw_internal.orcid_settings(boolean),public.aw_orcid_sync(boolean) to authenticated;
select cron.schedule('aw-orcid-due','17 * * * *','select aw_internal.orcid_tick()');

create function aw_internal.inbox_v2(cmd text,ids uuid[],pid uuid,known text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rev text; result jsonb;
begin
 if u is null then raise exception 'Login required'; end if;
 if cmd in ('read','all','orcid') then
   update aw_internal.orcid_news set read_at=now() where uid=u and read_at is null and (cmd in ('all','orcid') or id=any(ids));
 end if;
 if cmd<>'list' then result:=aw_internal.preview_inbox(cmd,ids,pid);end if;
 select concat_ws('/',(select concat(count(*),':',max(created_at),':',max(read_at)) from aw_internal.lab_notices where recipient=u and created_at>=now()-interval '30 days'),
 (select concat(count(*),':',max(created_at),':',max(read_at)) from aw_internal.orcid_news where uid=u and created_at>=now()-interval '30 days'),
 (select concat(count(*),':',max(until_at)) from aw_internal.lab_snooze where recipient=u and until_at>now())) into rev;
 if cmd='list' and known=rev then return jsonb_build_object('unchanged',true);end if;
 if result is null then result:=aw_internal.preview_inbox(cmd,ids,pid);end if;
 return jsonb_build_object('revision',rev,'muted',result->'muted','items',coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
 select value x from jsonb_array_elements(result->'items')
 union all select jsonb_build_object('id',id,'actor_name','ORCID','kind','orcid','created_at',created_at,'read_at',read_at,'title',amount||' ta yangi nashr shaxsiy ro‘yxatga qo‘shildi') from aw_internal.orcid_news where uid=u and created_at>=now()-interval '30 days') a),'[]'::jsonb));
end $$;
create function public.aw_inbox(cmd text default 'list',ids uuid[] default '{}',pid uuid default null,known text default null) returns jsonb language sql set search_path='' as $$
 select aw_internal.inbox_v2(cmd,ids,pid,known)
$$;
revoke execute on function aw_internal.inbox_v2(text,uuid[],uuid,text),public.aw_inbox(text,uuid[],uuid,text) from public,anon;
grant execute on function aw_internal.inbox_v2(text,uuid[],uuid,text),public.aw_inbox(text,uuid[],uuid,text) to authenticated;
-- Invoker rights: only rows visible under existing policies are included.
create function public.aw_public_revision() returns text language sql stable set search_path='' as $$
 select concat(count(*),':',sum(xmin::text::bigint)) from public.works where is_public
$$;
grant execute on function public.aw_public_revision() to anon,authenticated;
create function public.aw_my_works() returns setof public.works language sql stable set search_path='' as $$
 select w.* from public.works w where w.user_id=(select auth.uid()) or w.id in
 (select a.work_id from public.work_authors a where a.profile_id=(select auth.uid()))
 order by w.created_at desc
$$;
create function public.aw_lab_view(current_project uuid default null, known text default null)
returns jsonb language plpgsql stable set search_path='' as $$
declare stamp text;
begin
 if auth.uid() is null then raise exception 'Login required';end if;
 select concat(current_project,':',count(*),':',sum(xmin::text::bigint)) into stamp
 from public.lab_projects where status<>'published';
 if stamp=known then return jsonb_build_object('unchanged',true);end if;
 return jsonb_build_object('revision',stamp,
 'projects',coalesce((select jsonb_agg(p order by created_at desc) from public.lab_projects p where status<>'published'),'[]'),
 'entries',coalesce((select jsonb_agg(e order by updated_at desc) from public.lab_entries e where project_id=current_project),'[]'));
end $$;
revoke execute on function public.aw_my_works(),public.aw_lab_view(uuid,text) from public,anon;
grant execute on function public.aw_my_works(),public.aw_lab_view(uuid,text) to authenticated;
