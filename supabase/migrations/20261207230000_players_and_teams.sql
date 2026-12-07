-- Connect League Golf: player accounts, photos and permanent teams
--
-- * Players get a profile photo (stored in the private "player-photos"
--   storage bucket) and an invited_at time.
-- * A season holds at most 8 teams, and can only be published once it has
--   exactly 8 complete teams (16 players).
-- * Partners are permanent: once a season is published (scheduled or later)
--   or any of the team's matches is final, its two players cannot change.
--   Team names can still be edited; results are linked to the team's id, so
--   a rename never changes history.
-- * A player can be deleted only if they have no history (never on a team
--   and no handicap records). Otherwise they are deactivated instead.

alter table public.players
  add column photo_path text check (photo_path is null or char_length(photo_path) <= 300),
  add column invited_at timestamptz;

-- ---------------------------------------------------------------------------
-- Teams: at most 8 per season; partners locked once the season is published
-- ---------------------------------------------------------------------------

create or replace function public.guard_team_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.season_status;
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('teams:' || new.season_id::text));
    select status into v_status from public.seasons where id = new.season_id;
    if v_status not in ('draft', 'scheduled') then
      raise exception 'Teams cannot be added after the season has started';
    end if;
    if (select count(*) from public.teams where season_id = new.season_id) >= 8 then
      raise exception 'A season has exactly 8 teams; this season already has 8';
    end if;
    return new;
  end if;

  -- UPDATE
  if new.season_id <> old.season_id then
    raise exception 'A team cannot move to a different season';
  end if;

  if (new.player_1_id, new.player_2_id) is distinct from (old.player_1_id, old.player_2_id) then
    select status into v_status from public.seasons where id = new.season_id;
    if v_status <> 'draft' then
      raise exception 'Partners are permanent once the season is published; this team''s players cannot change';
    end if;
    if exists (
      select 1 from public.matches m
      where m.status = 'final' and new.id in (m.team_a_id, m.team_b_id)
    ) then
      raise exception 'This team has final results, so its players cannot change';
    end if;
  end if;

  return new;
end;
$$;

create trigger teams_guard_changes
  before insert or update on public.teams
  for each row execute function public.guard_team_changes();

-- ---------------------------------------------------------------------------
-- Seasons: publishing needs exactly 8 complete teams
-- ---------------------------------------------------------------------------

create or replace function public.guard_season_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'draft' and old.status = 'draft' then
    if (select count(*) from public.teams where season_id = new.id) <> 8 then
      raise exception 'A season needs exactly 8 teams (16 players) before it can be published';
    end if;
  end if;

  if old.status <> 'draft' and new.status = 'draft' then
    raise exception 'A published season cannot go back to draft';
  end if;

  if old.status = 'completed' and new.status <> 'completed' then
    raise exception 'A completed season is archived and cannot be reopened';
  end if;

  if new.status in ('scheduled', 'active') and new.config_locked_at is null then
    new.config_locked_at := now();
  end if;

  return new;
end;
$$;

create trigger seasons_guard_status
  before update of status on public.seasons
  for each row execute function public.guard_season_status();

-- ---------------------------------------------------------------------------
-- Players: delete only when there is no history
-- ---------------------------------------------------------------------------

grant delete on public.players to authenticated;

create policy "Admins can delete players with no history" on public.players
  for delete to authenticated
  using (
    (select public.is_admin())
    and user_id is null
    and not exists (select 1 from public.team_rosters r where r.player_id = players.id)
    and not exists (select 1 from public.handicaps h where h.player_id = players.id)
  );

-- Admins record when an invitation was sent.
-- (players.invited_at is covered by the existing admin update policy.)

-- Deactivating a player also deactivates their account, and vice versa.
create or replace function public.set_player_active(p_player_id uuid, p_is_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if not public.is_privileged() then
    raise exception 'Only an admin can change account status' using errcode = '42501';
  end if;

  update public.players set is_active = p_is_active where id = p_player_id
  returning user_id into v_user;
  if not found then
    raise exception 'No player with id %', p_player_id;
  end if;

  if v_user is not null then
    if not p_is_active and v_user = (select auth.uid()) then
      raise exception 'You cannot deactivate your own account';
    end if;
    update public.profiles set is_active = p_is_active where id = v_user;
  end if;
end;
$$;

revoke execute on function public.set_player_active(uuid, boolean) from public, anon;
grant execute on function public.set_player_active(uuid, boolean) to authenticated;

-- A player added after their account exists is linked to it by email.
create or replace function public.link_player_by_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is null then
    select pr.id into new.user_id
    from public.profiles pr
    where lower(pr.email) = lower(new.email)
      and not exists (select 1 from public.players p where p.user_id = pr.id and p.id <> new.id);
  end if;
  return new;
end;
$$;

create trigger players_link_by_email
  before insert or update of email on public.players
  for each row execute function public.link_player_by_email();

-- Link an existing account to a player (for accounts created before the
-- player record, or with a different email).
create or replace function public.link_player_account(p_player_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_privileged() then
    raise exception 'Only an admin can link accounts' using errcode = '42501';
  end if;
  update public.players set user_id = p_user_id where id = p_player_id;
end;
$$;

revoke execute on function public.link_player_account(uuid, uuid) from public, anon;
grant execute on function public.link_player_account(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Profile photos: private bucket, members can view, admins manage
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('player-photos', 'player-photos', false, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;

    execute $p$
      create policy "Members can view player photos" on storage.objects
        for select to authenticated
        using (bucket_id = 'player-photos' and (select public.is_member()))
    $p$;
    execute $p$
      create policy "Admins can upload player photos" on storage.objects
        for insert to authenticated
        with check (bucket_id = 'player-photos' and (select public.is_admin()))
    $p$;
    execute $p$
      create policy "Admins can replace player photos" on storage.objects
        for update to authenticated
        using (bucket_id = 'player-photos' and (select public.is_admin()))
    $p$;
    execute $p$
      create policy "Admins can delete player photos" on storage.objects
        for delete to authenticated
        using (bucket_id = 'player-photos' and (select public.is_admin()))
    $p$;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Health check reports the new schema version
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
    'schema_version', '20261207230000',
    'server_time', now(),
    'tables', (
      select count(*) from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    )
  );
$$;
