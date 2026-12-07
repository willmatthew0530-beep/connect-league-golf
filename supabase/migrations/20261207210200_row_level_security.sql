-- Connect League Golf: permissions
--
-- Roles
--   anon           signed-out visitors: no access to league data at all
--   authenticated  signed-in users: read access if their account is active;
--                  writes depend on the policies below
--   admin          an authenticated user whose profile role is 'admin'
--
-- Rules
--   * Every table has row-level security enabled.
--   * Active members can read league information.
--   * Only admins manage seasons, players, handicaps, courses, teams,
--     matches, standings, statistics and playoffs.
--   * Players may enter their own team's hole scores in their own matches
--     until the match is final (enforced by policy plus the score_hole
--     trigger, which also checks which column is being changed).
--   * Nobody can delete historical data. Admins may delete seasons, teams and
--     matches only while the season is still a draft.

-- ---------------------------------------------------------------------------
-- Start from nothing, then grant only what is needed
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Functions the app calls directly or that policies use.
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_member() to authenticated;
grant execute on function public.is_on_team(uuid) to authenticated;
grant execute on function public.current_player_id() to authenticated;
grant execute on function public.set_user_role(uuid, public.user_role) to authenticated;
grant execute on function public.submit_scorecard(uuid) to authenticated;
grant execute on function public.app_health() to anon, authenticated;

-- Read access for signed-in users (rows are still filtered by policies).
grant select on
  public.profiles, public.players, public.handicaps, public.seasons,
  public.courses, public.tees, public.holes, public.teams, public.team_rosters,
  public.matches, public.scorecards, public.player_statistics,
  public.standings, public.playoffs, public.audit_log
to authenticated;

-- Write access (policies decide who may use it).
grant insert, update on
  public.players, public.handicaps, public.seasons, public.courses,
  public.tees, public.holes, public.teams, public.matches,
  public.scorecards, public.player_statistics, public.standings,
  public.playoffs
to authenticated;

grant delete on public.seasons, public.teams, public.matches to authenticated;

-- Profiles: users edit their own name and photo only. Role and active status
-- change through admin functions, never by direct update.
grant update (full_name, avatar_url) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------

alter table public.profiles          enable row level security;
alter table public.players           enable row level security;
alter table public.handicaps         enable row level security;
alter table public.seasons           enable row level security;
alter table public.courses           enable row level security;
alter table public.tees              enable row level security;
alter table public.holes             enable row level security;
alter table public.teams             enable row level security;
alter table public.team_rosters      enable row level security;
alter table public.matches           enable row level security;
alter table public.scorecards        enable row level security;
alter table public.player_statistics enable row level security;
alter table public.standings         enable row level security;
alter table public.playoffs          enable row level security;
alter table public.audit_log         enable row level security;

-- ---------------------------------------------------------------------------
-- Read policies: active members read league information
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'players', 'handicaps', 'seasons', 'courses', 'tees', 'holes',
    'teams', 'team_rosters', 'matches', 'scorecards', 'player_statistics',
    'standings', 'playoffs'
  ] loop
    execute format(
      'create policy "Members can read %1$s" on public.%1$I
         for select to authenticated
         using ((select public.is_member()))',
      t
    );
  end loop;
end;
$$;

-- A deactivated user can still see their own profile (to be told why).
create policy "Users can read their own profile" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy "Admins can read the audit log" on public.audit_log
  for select to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Admin write policies
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'players', 'handicaps', 'seasons', 'courses', 'tees', 'holes', 'teams',
    'matches', 'player_statistics', 'standings', 'playoffs'
  ] loop
    execute format(
      'create policy "Admins can add %1$s" on public.%1$I
         for insert to authenticated
         with check ((select public.is_admin()))',
      t
    );
    execute format(
      'create policy "Admins can update %1$s" on public.%1$I
         for update to authenticated
         using ((select public.is_admin()))
         with check ((select public.is_admin()))',
      t
    );
  end loop;
end;
$$;

-- Deletes: only while a season is still being set up.
create policy "Admins can delete draft seasons" on public.seasons
  for delete to authenticated
  using ((select public.is_admin()) and status = 'draft');

create policy "Admins can delete teams in draft seasons" on public.teams
  for delete to authenticated
  using (
    (select public.is_admin())
    and exists (select 1 from public.seasons s where s.id = season_id and s.status = 'draft')
  );

create policy "Admins can delete matches in draft seasons" on public.matches
  for delete to authenticated
  using (
    (select public.is_admin())
    and exists (select 1 from public.seasons s where s.id = season_id and s.status = 'draft')
  );

-- ---------------------------------------------------------------------------
-- Profiles: users edit themselves
-- ---------------------------------------------------------------------------

create policy "Users can update their own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Scorecards: admins, or players in the match while it is open
-- ---------------------------------------------------------------------------

create policy "Admins can add scorecard rows" on public.scorecards
  for insert to authenticated
  with check ((select public.is_admin()));

create policy "Admins can update scorecards" on public.scorecards
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Players can enter scores in their open matches" on public.scorecards
  for update to authenticated
  using (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and m.status in ('scheduled', 'in_progress', 'submitted')
        and (public.is_on_team(m.team_a_id) or public.is_on_team(m.team_b_id))
    )
  )
  with check (
    exists (
      select 1 from public.matches m
      where m.id = match_id
        and m.status in ('scheduled', 'in_progress', 'submitted')
        and (public.is_on_team(m.team_a_id) or public.is_on_team(m.team_b_id))
    )
  );

-- ---------------------------------------------------------------------------
-- Admin: activate or deactivate a user
-- ---------------------------------------------------------------------------

create or replace function public.set_user_active(p_user_id uuid, p_is_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_privileged() then
    raise exception 'Only an admin can change account status' using errcode = '42501';
  end if;

  if not p_is_active and p_user_id = (select auth.uid()) then
    raise exception 'You cannot deactivate your own account';
  end if;

  update public.profiles set is_active = p_is_active where id = p_user_id;
  if not found then
    raise exception 'No user with id %', p_user_id;
  end if;
end;
$$;

revoke execute on function public.set_user_active(uuid, boolean) from public, anon;
grant execute on function public.set_user_active(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Live updates for scorecards, matches and standings
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.scorecards, public.matches, public.standings;
  end if;
end;
$$;
