create table aw_internal.lab_notices(
 id uuid primary key default gen_random_uuid(),recipient uuid not null,project uuid not null,actor uuid not null,title text not null,kind text not null,member uuid,entry uuid,batch uuid,quiet boolean not null default false,
 created_at timestamptz not null default clock_timestamp(),read_at timestamptz
);
create index lab_inbox on aw_internal.lab_notices(recipient,created_at desc);
create index lab_event_project on aw_internal.lab_notices(project);
create index lab_notice_expiry on aw_internal.lab_notices(created_at);
create table aw_internal.lab_snooze(recipient uuid not null,project uuid not null,until_at timestamptz not null,primary key(recipient,project));
alter table aw_internal.lab_notices enable row level security;
alter table aw_internal.lab_snooze enable row level security;
revoke all on aw_internal.lab_notices,aw_internal.lab_snooze from public,anon,authenticated;

create function aw_internal.preview_change(op text,j jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); oldp public.lab_projects; p public.lab_projects; e public.lab_entries;
 k text; team uuid[]; recipients uuid[]; previous uuid[]:='{}'; target_member uuid;
 res uuid; batch_id uuid; only_owner boolean:=false; already uuid[];
begin
 if u is null then raise exception 'Login required'; end if;
 if op<>'new' then
   select * into oldp from public.lab_projects where id=(j->>'id')::uuid
    and deleted_at is null and (owner_id=u or (status<>'draft' and u=any(members))) for update;
   if not found then raise exception 'Access denied'; end if;
   if oldp.status<>'draft' then previous:=oldp.members; end if;
   if op='add' then
     select array(select id from public.lab_entries where project_id=oldp.id and actor=u and kind=j->>'kind') into already;
   end if;
 end if;
 res:=aw_internal.change_lab(op,j);
 select * into strict p from public.lab_projects where id=coalesce(oldp.id,res);
 if p.status='draft' then return res; end if;
 team:=array_prepend(p.owner_id,p.members);
 recipients:=team;
 if op in ('new','edit','status') then
   delete from aw_internal.lab_notices where project=p.id and not (recipient=any(team));
   delete from aw_internal.lab_snooze where project=p.id and not (recipient=any(team));
   insert into aw_internal.lab_notices(recipient,actor,project,title,kind)
    select distinct x,u,p.id,p.title,'invite' from unnest(p.members) x where x<>u and not(x=any(previous));
   if op='edit' then
     if oldp.title is distinct from p.title then k:='renamed'; end if;
     if oldp.journal is distinct from p.journal then k:=case when k is null then 'journalChanged' else 'edited' end; end if;
     recipients:=previous;
   end if;
 elsif op='delete' then k:='deleted';
 elsif op='publish' then
   k:='published';
   recipients:=team||array(select profile_id from public.work_authors where work_id=res and profile_id is not null);
 elsif op='submit' then k:='submitted';
 elsif op='reopen' then k:='reopened';
 elsif op='ready' and oldp.ready is distinct from p.ready then
   k:=case when p.ready then 'ready' else 'notReady' end;
 elsif op='unfinal' then
   k:='removed';
   update aw_internal.lab_notices set read_at=now() where project=p.id and entry=(j->>'source')::uuid and read_at is null;
 elsif op in ('add','replace') then
   select * into strict e from public.lab_entries
    where project_id=p.id and actor=u and kind=j->>'kind' and
    (case when op='replace' then id=(j->>'source')::uuid else not(id=any(already)) end);
   k:=e.kind;
   if k in ('title','journal') then recipients:=array[p.owner_id];
   elsif k in ('task','forward') then recipients:=array[e.target]; target_member:=e.target;
   elsif k='note' then
     target_member:=e.target;
     recipients:=array[e.target]||array(select actor from public.lab_entries where project_id=p.id and target=e.target and kind='note');
   elsif k in ('file','final') then
     batch_id:=(j->>'batch')::uuid;
     if k='file' and u<>p.owner_id then
       target_member:=u;
       only_owner:=op='add';
       if op='replace' and exists(select from public.lab_entries where project_id=p.id and source_id=e.id and kind='shared') then target_member:=null; end if;
     end if;
     if op='replace' then
       k:='replaced';
       update aw_internal.lab_notices set read_at=now() where project=p.id and entry=e.id and read_at is null;
     end if;
   end if;
 end if;
 if k is null then return res; end if;
 if oldp.ready is distinct from p.ready then
   update aw_internal.lab_notices set read_at=now() where project=p.id and kind in ('ready','notReady') and read_at is null;
 end if;
 if k in ('deleted','published','submitted','reopened') then
   update aw_internal.lab_notices set read_at=now() where project=p.id and read_at is null;
 end if;
 if k in ('deleted','published') then delete from aw_internal.lab_snooze where project=p.id; end if;
 insert into aw_internal.lab_notices(recipient,actor,project,title,kind,member,entry,batch,quiet)
 select distinct x,u,p.id,case when k='published' then j->>'title' else p.title end,k,target_member,e.id,batch_id,
    only_owner and x<>p.owner_id
 from unnest(recipients) x where x<>u and (x=any(team) or k='published')
 and not exists(select from aw_internal.lab_snooze where recipient=x and project=p.id and until_at>now());
 return res;
end $$;

create function aw_internal.preview_inbox(cmd text,ids uuid[],pid uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null then raise exception 'Login required'; end if;
 if cmd in ('read','all') then
   update aw_internal.lab_notices set read_at=clock_timestamp() where recipient=u and read_at is null and (cmd='all' or id=any(ids));
 elsif cmd='mute' then
   if not exists(select from public.lab_projects where id=pid and deleted_at is null and status not in ('published','draft')
       and (owner_id=u or u=any(members))) then raise exception 'Access denied'; end if;
   insert into aw_internal.lab_snooze values(u,pid,now()+interval '24 hours')
   on conflict(recipient,project) do update set until_at=excluded.until_at;
 elsif cmd='resume' then
   delete from aw_internal.lab_snooze where recipient=u and project=pid;
 end if;
 delete from aw_internal.lab_notices where created_at<now()-interval '30 days';
 delete from aw_internal.lab_snooze where until_at<=now();
 return jsonb_build_object('muted',array(select project from aw_internal.lab_snooze where recipient=u and until_at>now()),
 'items',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from (
   select n.id,n.project,n.actor,n.kind,n.member,n.entry,n.batch,n.quiet,n.created_at,n.read_at,
     coalesce(pr.full_name,'Ishtirokchi') as actor_name,
     case when n.kind in ('published','deleted') then n.title else p.title end title,p.status,
     p.deleted_at is not null as deleted,p.work_id as published
   from aw_internal.lab_notices n join public.lab_projects p on p.id=n.project
   left join public.profiles pr on pr.id=n.actor
   where n.recipient=u and (n.kind='published' or p.owner_id=u or u=any(p.members))
     and (not n.quiet or n.read_at is null)
 ) r),'[]'::jsonb));
end $$;
create function public.lab_preview_action(op text,j jsonb) returns uuid language sql set search_path=''
 as $$select aw_internal.preview_change(op,j)$$;
create function public.lab_preview_inbox(cmd text default 'list',ids uuid[] default '{}',pid uuid default null)
 returns jsonb language sql set search_path='' as $$select aw_internal.preview_inbox(cmd,ids,pid)$$;
revoke execute on function aw_internal.preview_change(text,jsonb),aw_internal.preview_inbox(text,uuid[],uuid),public.lab_preview_action(text,jsonb),public.lab_preview_inbox(text,uuid[],uuid) from public,anon;
grant execute on function aw_internal.preview_change(text,jsonb),aw_internal.preview_inbox(text,uuid[],uuid),public.lab_preview_action(text,jsonb),public.lab_preview_inbox(text,uuid[],uuid) to authenticated;