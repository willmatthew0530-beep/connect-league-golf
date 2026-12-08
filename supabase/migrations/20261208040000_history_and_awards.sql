-- Historical records, league awards, Player of the Week and season archiving.
--
-- * Archiving a season (archive_season) records the champion, runner-up,
--   third and fourth place from the bracket, keeps a permanent snapshot of
--   the final standings, team and player statistics, handicap movement and
--   the bracket, and marks the season completed. Only an admin can do it, and
--   only once the championship and third-place matches are final.
-- * A completed season is locked: its matches, scorecards, teams, standings,
--   statistics, bracket and individual rounds can't be added to, changed or
--   deleted by anyone. There is no way to reopen it.
-- * Awards are configurable: admins add, rename, retire and reorder award
--   types. Winners are chosen by an admin each season, either by accepting
--   the app's suggestion or by picking someone by hand. The award's name is
--   copied onto each winner so renaming an award later never rewrites history.
-- * Player of the Week: the app suggests candidates from results and
--   recorded statistics; an admin approves one player per week.
-- * Awards and Player of the Week stay editable by admins after archiving
--   (so a forgotten award can still be given); every change is audited.
-- * create_next_season starts the next season as a draft, copying the rules
--   and, if asked, the teams. Earlier seasons are never touched.

-- ---------------------------------------------------------------------------
-- Season archives
-- ---------------------------------------------------------------------------

create table public.season_archives (
  id                    uuid primary key default gen_random_uuid(),
  season_id             uuid not null unique references public.seasons (id) on delete restrict,
  champion_team_id      uuid,
  runner_up_team_id     uuid,
  third_place_team_id   uuid,
  fourth_place_team_id  uuid,
  -- Final regular-season standings, as shown on the day of archiving.
  standings             jsonb not null check (jsonb_typeof(standings) = 'array'),
  -- Teams, player statistics, handicap movement and the bracket.
  snapshot              jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  archived_at           timestamptz not null default now(),
  archived_by           uuid references public.profiles (id) on delete set null,
  foreign key (champion_team_id, season_id) references public.teams (id, season_id) on delete restrict,
  foreign key (runner_up_team_id, season_id) references public.teams (id, season_id) on delete restrict,
  foreign key (third_place_team_id, season_id) references public.teams (id, season_id) on delete restrict,
  foreign key (fourth_place_team_id, season_id) references public.teams (id, season_id) on delete restrict
);

-- ---------------------------------------------------------------------------
-- Awards
-- ---------------------------------------------------------------------------

create table public.award_types (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 60),
  description  text check (description is null or char_length(description) <= 300),
  subject      text not null check (subject in ('player', 'team')),
  -- How the app suggests a winner; 'manual' means no suggestion.
  metric       text not null default 'manual' check (metric in (
                 'manual', 'mvp', 'regular_season_leader', 'most_improved', 'lowest_handicap',
                 'best_scoring_average', 'most_birdies', 'playoff_performance', 'most_consistent'
               )),
  is_active    boolean not null default true,
  sort_order   smallint not null default 100,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (metric <> 'regular_season_leader' or subject = 'team'),
  check (metric not in ('mvp', 'most_improved', 'lowest_handicap', 'best_scoring_average', 'most_birdies', 'playoff_performance', 'most_consistent') or subject = 'player')
);

create unique index award_types_name_key on public.award_types (lower(name));

insert into public.award_types (name, description, subject, metric, sort_order) values
  ('League MVP', 'The most valuable player of the season, chosen by the commissioner.', 'player', 'mvp', 10),
  ('Best Team', 'First place in the final regular-season standings.', 'team', 'regular_season_leader', 20),
  ('Most Improved Golfer', 'Largest drop in Handicap Index from the start of the season to the end.', 'player', 'most_improved', 30),
  ('Lowest Handicap', 'Lowest Handicap Index at the end of the season.', 'player', 'lowest_handicap', 40),
  ('Best Individual Scoring Average', 'Lowest average 9-hole gross score in individual rounds.', 'player', 'best_scoring_average', 50),
  ('Most Birdies', 'Most birdies in individual rounds entered hole by hole.', 'player', 'most_birdies', 60),
  ('Best Playoff Performance', 'The standout player of the championship tournament.', 'player', 'playoff_performance', 70),
  ('Most Consistent Player', 'Smallest spread of individual 9-hole gross scores.', 'player', 'most_consistent', 80);

create table public.season_awards (
  id             uuid primary key default gen_random_uuid(),
  season_id      uuid not null references public.seasons (id) on delete restrict,
  award_type_id  uuid not null references public.award_types (id) on delete restrict,
  -- Copied from the award type when given, so renaming an award never changes history.
  award_name     text not null check (char_length(award_name) between 1 and 60),
  player_id      uuid references public.players (id) on delete restrict,
  team_id        uuid,
  citation       text check (citation is null or char_length(citation) <= 200),
  method         text not null check (method in ('suggested', 'manual')),
  awarded_by     uuid references public.profiles (id) on delete set null default auth.uid(),
  awarded_at     timestamptz not null default now(),
  check ((player_id is null) <> (team_id is null)),
  foreign key (team_id, season_id) references public.teams (id, season_id) on delete restrict
);

create unique index season_awards_winner_key on public.season_awards (season_id, award_type_id, coalesce(player_id, team_id));
create index season_awards_season_idx on public.season_awards (season_id);

-- Player of the Week: one approved player per week of a season.
create table public.player_of_week (
  id           uuid primary key default gen_random_uuid(),
  season_id    uuid not null references public.seasons (id) on delete restrict,
  week_number  smallint not null check (week_number between 1 and 52),
  player_id    uuid not null references public.players (id) on delete restrict,
  citation     text check (citation is null or char_length(citation) <= 200),
  method       text not null check (method in ('suggested', 'manual')),
  approved_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  approved_at  timestamptz not null default now(),
  unique (season_id, week_number)
);

create trigger award_types_updated_at before update on public.award_types
  for each row execute function public.set_updated_at();

-- An award goes to the right kind of winner, someone who played that season.
create or replace function public.validate_season_award()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type public.award_types;
begin
  select * into v_type from public.award_types where id = new.award_type_id;
  if v_type.subject = 'player' and new.player_id is null then
    raise exception '% goes to a player', v_type.name;
  end if;
  if v_type.subject = 'team' and new.team_id is null then
    raise exception '% goes to a team', v_type.name;
  end if;
  if new.player_id is not null and not exists (
    select 1 from public.team_rosters where season_id = new.season_id and player_id = new.player_id
  ) then
    raise exception 'That player was not on a team that season';
  end if;
  if tg_op = 'INSERT' then
    new.award_name := v_type.name;
  end if;
  if (select status from public.seasons where id = new.season_id) = 'draft' then
    raise exception 'Awards can be given once the season is under way';
  end if;
  return new;
end;
$$;

create trigger season_awards_validate
  before insert or update on public.season_awards
  for each row execute function public.validate_season_award();

create or replace function public.validate_player_of_week()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.team_rosters where season_id = new.season_id and player_id = new.player_id) then
    raise exception 'That player was not on a team that season';
  end if;
  if not exists (
    select 1 from public.matches m
    join public.team_rosters r on r.season_id = m.season_id and r.team_id in (m.team_a_id, m.team_b_id)
    where m.season_id = new.season_id and m.week_number = new.week_number and m.status = 'final' and r.player_id = new.player_id
  ) then
    raise exception 'Player of the Week must have played a final match that week';
  end if;
  return new;
end;
$$;

create trigger player_of_week_validate
  before insert or update on public.player_of_week
  for each row execute function public.validate_player_of_week();

do $$
declare
  t text;
begin
  foreach t in array array['season_archives', 'award_types', 'season_awards', 'player_of_week'] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function public.write_audit_log()',
      t || '_audit', t
    );
  end loop;
end;
$$;

alter table public.season_archives enable row level security;
alter table public.award_types enable row level security;
alter table public.season_awards enable row level security;
alter table public.player_of_week enable row level security;

grant select on public.season_archives to authenticated;
grant select, insert, update, delete on public.award_types, public.season_awards, public.player_of_week to authenticated;

create policy "Members can read season archives" on public.season_archives
  for select to authenticated using ((select public.is_member()));

create policy "Members can read award types" on public.award_types
  for select to authenticated using ((select public.is_member()));
create policy "Admins can add award types" on public.award_types
  for insert to authenticated with check ((select public.is_admin()));
create policy "Admins can update award types" on public.award_types
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins can delete award types" on public.award_types
  for delete to authenticated using ((select public.is_admin()));

create policy "Members can read season awards" on public.season_awards
  for select to authenticated using ((select public.is_member()));
create policy "Admins can give awards" on public.season_awards
  for insert to authenticated with check ((select public.is_admin()));
create policy "Admins can update awards" on public.season_awards
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins can remove awards" on public.season_awards
  for delete to authenticated using ((select public.is_admin()));

create policy "Members can read Player of the Week" on public.player_of_week
  for select to authenticated using ((select public.is_member()));
create policy "Admins can approve Player of the Week" on public.player_of_week
  for insert to authenticated with check ((select public.is_admin()));
create policy "Admins can change Player of the Week" on public.player_of_week
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins can remove Player of the Week" on public.player_of_week
  for delete to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Locking completed seasons
-- ---------------------------------------------------------------------------

create or replace function public.season_is_archived(p_season_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.seasons where id = p_season_id and status = 'completed');
$$;

-- Blocks any change to a completed season's records. Applies to everyone,
-- including admins and the system: a completed season can't be reopened.
create or replace function public.guard_archived_season()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb[] := array_remove(array[
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  ], null);
  v_row jsonb;
  v_season uuid;
begin
  foreach v_row in array v_rows loop
    if tg_table_name = 'player_rounds' then
      if exists (
        select 1 from public.seasons
        where status = 'completed' and (v_row ->> 'played_on')::date between start_date and end_date
      ) then
        raise exception 'This individual round falls in a completed season, which is archived and locked';
      end if;
      continue;
    end if;

    if tg_table_name in ('scorecards', 'match_events') then
      select season_id into v_season from public.matches where id = (v_row ->> 'match_id')::uuid;
    else
      v_season := (v_row ->> 'season_id')::uuid;
    end if;
    if v_season is not null and public.season_is_archived(v_season) then
      raise exception 'This season is completed, so its records are archived and locked';
    end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'matches', 'scorecards', 'match_events', 'teams', 'team_rosters', 'standings', 'player_statistics',
    'playoffs', 'playoff_brackets', 'playoff_seeds', 'playoff_events', 'player_rounds'
  ] loop
    execute format(
      'create trigger %I before insert or update or delete on public.%I
         for each row execute function public.guard_archived_season()',
      'a_' || t || '_guard_archived', t
    );
  end loop;
end;
$$;

-- Season status: a season is completed only by archiving it, and a completed
-- season can't be edited at all.
create or replace function public.guard_season_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_min integer;
  v_max integer;
  v_system boolean := coalesce(current_setting('app.system', true), '') = 'on';
begin
  if old.status = 'completed' then
    raise exception 'A completed season is archived and cannot be changed or reopened';
  end if;

  if new.status <> 'draft' and old.status = 'draft' then
    if (select count(*) from public.teams where season_id = new.id) <> 8 then
      raise exception 'A season needs exactly 8 teams (16 players) before it can be published';
    end if;
  end if;

  if new.status = 'active' and old.status in ('draft', 'scheduled') then
    select min(n), max(n) into v_min, v_max
    from (
      select t.id, count(m.id) as n
      from public.teams t
      left join public.matches m
        on m.season_id = t.season_id and m.stage = 'regular' and m.status <> 'cancelled'
       and t.id in (m.team_a_id, m.team_b_id)
      where t.season_id = new.id
      group by t.id
    ) counts;
    if coalesce(v_max, 0) = 0 then
      raise exception 'Schedule the regular season before starting it';
    end if;
    if v_min <> v_max then
      raise exception 'The schedule is unbalanced: teams have between % and % matches. Every team needs the same number before the season starts', v_min, v_max;
    end if;
  end if;

  -- The playoffs start by confirming the bracket, and end with the championship.
  if new.status = 'playoffs' and old.status <> 'playoffs' and not v_system then
    raise exception 'Start the playoffs by confirming the bracket in Admin, Playoffs';
  end if;
  if old.status = 'playoffs' and new.status = 'active' and not v_system then
    raise exception 'To go back to the regular season, reopen the playoff seeds (with a reason)';
  end if;
  if new.status = 'completed' and not exists (
    select 1 from public.matches where season_id = new.id and bracket_slot = 'F' and status = 'final'
  ) then
    raise exception 'Finish the championship match before completing the season';
  end if;
  if new.status = 'completed' and not v_system then
    raise exception 'Complete the season by archiving it in Admin, Season, Archive';
  end if;

  if old.status <> 'draft' and new.status = 'draft' then
    raise exception 'A published season cannot go back to draft';
  end if;

  if new.status in ('scheduled', 'active') and new.config_locked_at is null then
    new.config_locked_at := now();
  end if;

  return new;
end;
$$;

-- A completed season's own row (name, dates, rules) is locked too.
create or replace function public.guard_archived_season_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'completed' then
    raise exception 'A completed season is archived and cannot be changed or reopened';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger a_seasons_guard_archived
  before update or delete on public.seasons
  for each row execute function public.guard_archived_season_row();

-- ---------------------------------------------------------------------------
-- Archiving
-- ---------------------------------------------------------------------------

-- p_standings: the final standings as the app shows them, best first:
--   [{"team_id", "rank", "tied", "team_name", "players", "played", "wins", ...}, ...]
-- p_snapshot: {"teams": [...], "players": [...], "bracket": [...], ...}
-- Placings come from the bracket here, never from the caller.
create or replace function public.archive_season(p_season_id uuid, p_standings jsonb, p_snapshot jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_season public.seasons;
  v_teams uuid[];
  v_given uuid[];
begin
  if not public.is_admin() then
    raise exception 'Only an admin can archive a season';
  end if;
  select * into v_season from public.seasons where id = p_season_id for update;
  if v_season.id is null then
    raise exception 'Season not found';
  end if;
  if v_season.status = 'completed' then
    raise exception 'This season is already archived';
  end if;
  if v_season.status <> 'playoffs' then
    raise exception 'A season is archived after its championship tournament';
  end if;
  if not exists (select 1 from public.matches where season_id = p_season_id and bracket_slot = 'F' and status = 'final') then
    raise exception 'Finish the championship match before archiving the season';
  end if;
  if exists (select 1 from public.matches where season_id = p_season_id and bracket_slot = '3P' and status <> 'final') then
    raise exception 'Finish the third-place match before archiving the season';
  end if;
  if exists (select 1 from public.matches where season_id = p_season_id and status in ('in_progress', 'submitted')) then
    raise exception 'A match is still being scored. Finish or postpone it before archiving';
  end if;

  if jsonb_typeof(p_standings) is distinct from 'array' or jsonb_typeof(p_snapshot) is distinct from 'object' then
    raise exception 'The archive snapshot is incomplete';
  end if;
  select array_agg(id order by id) into v_teams from public.teams where season_id = p_season_id;
  select array_agg(distinct (e ->> 'team_id')::uuid order by (e ->> 'team_id')::uuid) into v_given
  from jsonb_array_elements(p_standings) e;
  if v_given is distinct from v_teams or jsonb_array_length(p_standings) <> coalesce(array_length(v_teams, 1), 0) then
    raise exception 'The archived standings must list each of the season''s teams once';
  end if;

  insert into public.season_archives (
    season_id, champion_team_id, runner_up_team_id, third_place_team_id, fourth_place_team_id, standings, snapshot, archived_by
  ) values (
    p_season_id,
    (select team_id from public.playoffs where season_id = p_season_id and advancement_status = 'champion' limit 1),
    (select team_id from public.playoffs where season_id = p_season_id and advancement_status = 'runner_up' limit 1),
    (select team_id from public.playoffs where season_id = p_season_id and advancement_status = 'third_place' limit 1),
    (select team_id from public.playoffs where season_id = p_season_id and advancement_status = 'fourth_place' limit 1),
    p_standings,
    p_snapshot,
    (select auth.uid())
  );

  -- Keep the final regular-season ranks on the standings rows too.
  update public.standings s
  set current_rank = (e ->> 'rank')::smallint
  from jsonb_array_elements(p_standings) e
  where s.season_id = p_season_id and s.team_id = (e ->> 'team_id')::uuid and (e ->> 'rank') ~ '^[0-9]+$';

  perform set_config('app.system', 'on', true);
  update public.seasons set status = 'completed' where id = p_season_id;
  perform set_config('app.system', 'off', true);
end;
$$;

-- Starts the next season as a draft. Rules are copied from p_from; teams too
-- when p_copy_teams is true (only teams whose two players are still active).
-- Returns the new season's id. Nothing about p_from is changed.
create or replace function public.create_next_season(p_from uuid, p_name text, p_start date, p_end date, p_copy_teams boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from public.seasons;
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can create a season';
  end if;
  select * into v_from from public.seasons where id = p_from;
  if v_from.id is null then
    raise exception 'Season not found';
  end if;
  if p_end < p_start then
    raise exception 'The end date must be after the start date';
  end if;
  if p_start <= v_from.end_date then
    raise exception 'The next season must start after % ends (%)', v_from.name, v_from.end_date;
  end if;

  insert into public.seasons (name, start_date, end_date, config)
  values (btrim(p_name), p_start, p_end, v_from.config)
  returning id into v_id;

  if p_copy_teams then
    insert into public.teams (season_id, name, slug, player_1_id, player_2_id, logo_url)
    select v_id, t.name, t.slug, t.player_1_id, t.player_2_id, t.logo_url
    from public.teams t
    join public.players p1 on p1.id = t.player_1_id and p1.is_active
    join public.players p2 on p2.id = t.player_2_id and p2.is_active
    where t.season_id = p_from;
  end if;

  return v_id;
end;
$$;

revoke all on function public.season_is_archived(uuid) from public, anon;
grant execute on function public.season_is_archived(uuid) to authenticated;
grant execute on function public.archive_season(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.create_next_season(uuid, text, date, date, boolean) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.season_awards, public.player_of_week, public.season_archives;
  end if;
end;
$$;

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
    'schema_version', '20261208040000',
    'server_time', now(),
    'tables', (
      select count(*) from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    )
  );
$$;
