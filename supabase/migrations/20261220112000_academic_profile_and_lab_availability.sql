create table public.lab_availability (
 profile_id uuid primary key references public.profiles(id) on delete cascade
);
alter table public.lab_availability enable row level security;
revoke all on public.lab_availability from public, anon, authenticated;
grant select,insert,delete on public.lab_availability to authenticated;
create policy availability_read on public.lab_availability for select to authenticated using (true);
create policy availability_join on public.lab_availability for insert to authenticated
 with check (profile_id=(select auth.uid()) and exists(select from public.profiles p where p.id=profile_id and nullif(trim(p.full_name),'') is not null));
create policy availability_leave on public.lab_availability for delete to authenticated using (profile_id=(select auth.uid()));
-- Preserve current visibility only for existing named profiles.
insert into public.lab_availability select id from public.profiles where nullif(trim(full_name),'') is not null;

create function aw_internal.check_lab_invites() returns trigger
 language plpgsql security definer set search_path='' as $$
declare retained uuid[]:='{}';
begin
 if tg_op='UPDATE' and old.status<>'draft' then retained:=old.members; end if;
 if exists(select from unnest(new.members) m(id) where not (m.id=any(retained)) and not exists
   (select from public.lab_availability a where a.profile_id=m.id)) then
   raise exception 'Tanlangan ishtirokchi hozir yangi ishlar uchun yopiq. Ro‘yxatni yangilang.';
 end if;
 return new;
end $$;
revoke all on function aw_internal.check_lab_invites() from public,anon,authenticated;
create trigger check_lab_invites before insert or update of members,status on public.lab_projects
 for each row execute function aw_internal.check_lab_invites();

create function aw_internal.create_academic_profile() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.email_confirmed_at is not null and nullif(trim(new.raw_user_meta_data->>'full_name'),'') is not null then
   insert into public.profiles(id,full_name) values(new.id,left(trim(new.raw_user_meta_data->>'full_name'),150)) on conflict(id) do nothing;
 end if;
 return new;
end $$;
revoke all on function aw_internal.create_academic_profile() from public,anon,authenticated;
create trigger create_academic_profile after insert or update of email_confirmed_at on auth.users
 for each row execute function aw_internal.create_academic_profile();

create function public.orcid_login_enabled() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from auth.custom_oauth_providers where identifier='custom:orcid' and enabled and provider_type='oidc' and rtrim(issuer,'/')='https://orcid.org')
$$;
revoke all on function public.orcid_login_enabled() from public;
grant execute on function public.orcid_login_enabled() to anon,authenticated;