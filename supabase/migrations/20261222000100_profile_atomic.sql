begin;

create or replace function public.aw_save_profile(
  display_name text, institution text, handle text, join_lab boolean
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  me uuid := auth.uid();
  login_email text := nullif(auth.jwt() ->> 'email', '');
  nick text := nullif(lower(btrim(handle)), '');
begin
  if me is null or nullif(btrim(display_name), '') is null
     or (nick is not null and nick !~ '^[a-z0-9_]{3,30}$') then
    raise exception 'Invalid profile' using errcode='22023';
  end if;

  -- ORCID is managed by the existing identity sync, never by this form.
  insert into public.profiles (id, full_name, university, username)
    values (me, btrim(display_name), btrim(institution), nick)
    on conflict (id) do update set
      full_name=excluded.full_name, university=excluded.university, username=excluded.username;
  if login_email is not null and nick is not null then
    insert into public.profile_logins (user_id, username, email)
      values (me, nick, login_email)
      on conflict (user_id) do update set username=excluded.username, email=excluded.email;
  elsif nick is null then
    delete from public.profile_logins where user_id=me;
  end if;

  -- Null preserves the independently saved participation switch.
  if join_lab is true then
    insert into public.lab_availability(profile_id) values (me) on conflict do nothing;
  end if;
end;
$$;
revoke all on function public.aw_save_profile(text,text,text,boolean) from public, anon;
grant execute on function public.aw_save_profile(text,text,text,boolean) to authenticated;

-- Protect against concurrent duplicate submissions without merging different owners.
create unique index if not exists aw_owner_doi_unique on public.works
  (user_id, lower(btrim(doi))) where btrim(doi) ~ '^10[.][0-9]{4,9}/[^[:space:]]+$';

commit;
