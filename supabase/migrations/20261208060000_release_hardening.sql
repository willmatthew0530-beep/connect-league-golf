-- Connect League Golf: release hardening (found in the first-release review)
--
-- 1. Invite-only accounts, enforced by the database. Until now an account was
--    a full member as soon as it existed, so the league relied entirely on
--    "Allow new users to sign up" being switched off in Supabase. Now a new
--    account is active only when its email matches a player the commissioner
--    added (an invitation), and every other new account starts switched off
--    until an admin turns it on. Existing accounts are not changed.
-- 2. Profile photo uploads by players also require an active account.
-- 3. Signed-out visitors can call no database function except the health
--    check. Postgres lets everyone (PUBLIC) run a new function by default,
--    and the earlier per-schema revoke could not change that global default,
--    so functions added after the permissions migration were callable while
--    signed out. Each one still checked who was calling, so nothing leaked,
--    but the door is now shut at the source.

-- ---------------------------------------------------------------------------
-- 1. New accounts: active only when invited
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invited boolean;
begin
  select exists (
    select 1 from public.players
    where user_id is null and is_active and lower(email) = lower(coalesce(new.email, ''))
  ) into v_invited;

  insert into public.profiles (id, email, full_name, avatar_url, is_active)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    new.raw_user_meta_data ->> 'avatar_url',
    v_invited
  );

  update public.players
     set user_id = new.id
   where user_id is null
     and lower(email) = lower(new.email);

  return new;
end;
$$;

-- An account that existed before its player record (for example the
-- commissioner adding themselves as a player) becomes active when the
-- player is linked to it: adding the player is the invitation. Only a new
-- link does this, so an account an admin turned off stays off.
create or replace function public.activate_linked_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is not null and new.is_active
     and (tg_op = 'INSERT' or old.user_id is distinct from new.user_id) then
    update public.profiles set is_active = true where id = new.user_id and not is_active;
  end if;
  return null;
end;
$$;

revoke all on function public.activate_linked_account() from public, anon, authenticated;

drop trigger if exists players_activate_linked_account on public.players;
create trigger players_activate_linked_account
  after insert or update of user_id on public.players
  for each row execute function public.activate_linked_account();

-- ---------------------------------------------------------------------------
-- 2. Profile photos: only active members upload or remove their own
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    execute 'drop policy if exists "Players upload their own profile photo" on storage.objects';
    execute 'drop policy if exists "Players delete their own profile photo" on storage.objects';
    execute $p$
      create policy "Players upload their own profile photo" on storage.objects
        for insert to authenticated
        with check (bucket_id = 'player-photos' and (select public.is_member())
                    and (storage.foldername(name))[1] = (select public.current_player_id())::text)
    $p$;
    execute $p$
      create policy "Players delete their own profile photo" on storage.objects
        for delete to authenticated
        using (bucket_id = 'player-photos' and (select public.is_member())
               and (storage.foldername(name))[1] = (select public.current_player_id())::text)
    $p$;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Functions: nothing for signed-out visitors except the health check
-- ---------------------------------------------------------------------------

do $$
declare
  f record;
begin
  -- Keep exactly what signed-in users can run today, but as an explicit grant
  -- instead of through PUBLIC.
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'EXECUTE')
  loop
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end;
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.app_health() to anon, authenticated;

-- Internal helpers that only the database's own functions use.
revoke execute on function public.match_label(public.matches) from authenticated;
revoke execute on function public.when_label(date, time) from authenticated;
revoke execute on function public.notification_default(text, text) from authenticated;

-- From now on, new functions are private until granted.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Health
-- ---------------------------------------------------------------------------

create or replace function public.app_health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'schema_version', '20261208060000',
    'server_time', now(),
    'tables', (
      select count(*) from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    )
  );
$$;
