-- Connect League Golf: core schema
-- Tables, keys, constraints and indexes. Behaviour (triggers) is in the next
-- migration and permissions (RLS) in the one after.
--
-- Principles
--   * Every row that describes something that happened (seasons, matches,
--     scores, handicaps) is kept permanently. Foreign keys use ON DELETE
--     RESTRICT so nothing historical disappears through a cascade.
--   * Seasons are self-contained: teams, matches, standings, statistics and
--     playoffs all carry a season_id.
--   * Golf data (ratings, slopes, pars, stroke indexes, handicap indexes) is
--     entered by the commissioner from an official source. Nothing here
--     invents or calculates it.

set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------------

create type public.user_role as enum ('admin', 'player');

create type public.season_status as enum (
  'draft',       -- being set up; teams and schedule can still be deleted
  'scheduled',   -- schedule published, not started
  'active',      -- regular season in progress
  'playoffs',    -- championship in progress
  'completed'    -- finished; kept permanently
);

create type public.match_stage as enum ('regular', 'playoff');

create type public.match_status as enum (
  'scheduled',
  'in_progress',
  'submitted',   -- both cards entered, waiting for confirmation / finalizing
  'final',       -- result locked; only an admin can change it
  'postponed',
  'cancelled'
);

create type public.course_nine as enum ('front', 'back');

create type public.hole_result as enum ('team_a', 'team_b', 'halved');

create type public.handicap_source as enum (
  'golf_canada',    -- official Golf Canada Score Centre index
  'commissioner',   -- set by the league commissioner
  'other'           -- any other source; describe it in source_reference
);

create type public.playoff_advancement as enum (
  'pending',
  'advanced',
  'eliminated',
  'champion'
);

-- ---------------------------------------------------------------------------
-- Shared helper: keep updated_at current
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Users  (one row per Supabase Auth account)
-- ---------------------------------------------------------------------------
-- Named "profiles" because Supabase Auth already owns auth.users; this table
-- holds the league's own data about each account.

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete restrict,
  full_name   text not null default '' check (char_length(full_name) <= 120),
  email       text not null check (char_length(email) <= 320),
  avatar_url  text check (avatar_url is null or char_length(avatar_url) <= 2048),
  role        public.user_role not null default 'player',
  is_active   boolean not null default true,
  joined_at   timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index profiles_email_key on public.profiles (lower(email));
create index profiles_role_idx on public.profiles (role) where role = 'admin';

-- ---------------------------------------------------------------------------
-- 2. Players  (a golfer, independent of any season)
-- ---------------------------------------------------------------------------

create table public.players (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid unique references public.profiles (id) on delete restrict,
  first_name               text not null check (char_length(first_name) between 1 and 60),
  last_name                text not null check (char_length(last_name) between 1 and 60),
  email                    text not null check (char_length(email) <= 320),
  -- Maintained automatically from public.handicaps; never edited directly.
  current_handicap_index   numeric(3,1),
  previous_handicap_index  numeric(3,1),
  is_active                boolean not null default true,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

-- No duplicate players: one player per email address and per account.
create unique index players_email_key on public.players (lower(email));
create index players_active_idx on public.players (is_active);

-- ---------------------------------------------------------------------------
-- 7. Handicaps  (append-only history of handicap indexes)
-- ---------------------------------------------------------------------------

create table public.handicaps (
  id                uuid primary key default gen_random_uuid(),
  player_id         uuid not null references public.players (id) on delete restrict,
  -- World Handicap System range. A "plus" handicap is stored as a negative
  -- number, e.g. +2.4 is -2.4.
  handicap_index    numeric(3,1) not null check (handicap_index between -10.0 and 54.0),
  effective_date    date not null,
  source            public.handicap_source not null,
  source_reference  text check (source_reference is null or char_length(source_reference) <= 500),
  recorded_by       uuid references public.profiles (id) on delete restrict,
  created_at        timestamptz not null default now(),
  unique (player_id, effective_date)
);

create index handicaps_player_date_idx on public.handicaps (player_id, effective_date desc);

-- ---------------------------------------------------------------------------
-- 4. Seasons
-- ---------------------------------------------------------------------------

create table public.seasons (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (char_length(name) between 1 and 80),
  start_date         date not null,
  end_date           date not null,
  status             public.season_status not null default 'draft',
  -- League configuration for this season. Each season keeps its own copy, so
  -- changing next year's rules never changes last year's results.
  config             jsonb not null default '{
    "points": {"win": 2, "tie": 1, "loss": 0},
    "holes_per_match": 9,
    "handicap_mode": "none",
    "tiebreakers": ["points", "head_to_head", "hole_differential", "holes_won"],
    "require_opponent_confirmation": true,
    "playoff": {"format": "single_elimination", "consolation": true, "tie_rule": "sudden_death"}
  }'::jsonb,
  config_locked_at   timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (end_date >= start_date),
  check (jsonb_typeof(config) = 'object'),
  check (config ? 'points' and config ? 'handicap_mode' and config ? 'tiebreakers')
);

create unique index seasons_name_key on public.seasons (lower(name));
-- At most one season can be running at a time.
create unique index seasons_one_running_idx on public.seasons ((true))
  where status in ('active', 'playoffs');
create index seasons_start_idx on public.seasons (start_date desc);

-- ---------------------------------------------------------------------------
-- Courses, tees and holes (entered from the official scorecard)
-- ---------------------------------------------------------------------------

create table public.courses (
  id          uuid primary key default gen_random_uuid(),
  facility    text not null default 'Hidden Lake Golf Club',
  name        text not null check (char_length(name) between 1 and 80),
  city        text not null default 'Burlington, Ontario',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (facility, name)
);

create table public.tees (
  id              uuid primary key default gen_random_uuid(),
  course_id       uuid not null references public.courses (id) on delete restrict,
  name            text not null check (char_length(name) between 1 and 40),
  -- Ratings stay empty until copied from the official scorecard or the
  -- Golf Canada course rating record. Never estimated.
  course_rating   numeric(4,1) check (course_rating is null or course_rating between 20 and 90),
  slope_rating    smallint check (slope_rating is null or slope_rating between 55 and 155),
  data_source     text check (data_source is null or char_length(data_source) <= 500),
  verified_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (course_id, name),
  check ((course_rating is null and slope_rating is null) or data_source is not null)
);

create table public.holes (
  course_id     uuid not null references public.courses (id) on delete restrict,
  hole_number   smallint not null check (hole_number between 1 and 18),
  par           smallint not null check (par between 3 and 6),
  stroke_index  smallint not null check (stroke_index between 1 and 18),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (course_id, hole_number),
  unique (course_id, stroke_index)
);

-- ---------------------------------------------------------------------------
-- 3. Teams  (two permanent partners per season)
-- ---------------------------------------------------------------------------

create table public.teams (
  id           uuid primary key default gen_random_uuid(),
  season_id    uuid not null references public.seasons (id) on delete restrict,
  name         text not null check (char_length(name) between 1 and 60),
  slug         text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  player_1_id  uuid not null references public.players (id) on delete restrict,
  player_2_id  uuid not null references public.players (id) on delete restrict,
  logo_url     text check (logo_url is null or char_length(logo_url) <= 2048),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (player_1_id <> player_2_id),
  unique (season_id, slug),
  -- Lets other tables require that a team belongs to a given season.
  unique (id, season_id)
);

create unique index teams_season_name_key on public.teams (season_id, lower(name));

-- One row per player per season, kept in step with teams by trigger. Its
-- unique key is what stops a player being on two teams in the same season.
create table public.team_rosters (
  season_id  uuid not null references public.seasons (id) on delete restrict,
  player_id  uuid not null references public.players (id) on delete restrict,
  team_id    uuid not null,
  primary key (season_id, player_id),
  foreign key (team_id, season_id) references public.teams (id, season_id) on delete cascade
);

create index team_rosters_team_idx on public.team_rosters (team_id);
create index team_rosters_player_idx on public.team_rosters (player_id);

-- ---------------------------------------------------------------------------
-- 5. Matches
-- ---------------------------------------------------------------------------

create table public.matches (
  id                 uuid primary key default gen_random_uuid(),
  season_id          uuid not null references public.seasons (id) on delete restrict,
  stage              public.match_stage not null default 'regular',
  week_number        smallint not null check (week_number between 1 and 52),
  playoff_round      smallint check (playoff_round is null or playoff_round between 1 and 6),
  team_a_id          uuid not null,
  team_b_id          uuid not null,
  course_id          uuid not null references public.courses (id) on delete restrict,
  nine               public.course_nine not null,
  tee_id             uuid references public.tees (id) on delete restrict,
  match_date         date not null,
  tee_time           time,
  status             public.match_status not null default 'scheduled',
  -- Strokes each team receives for this match. Entered by the commissioner
  -- only when the season uses handicaps; 0 means gross.
  team_a_strokes     smallint not null default 0 check (team_a_strokes between 0 and 36),
  team_b_strokes     smallint not null default 0 check (team_b_strokes between 0 and 36),
  -- Result, written once when the match is finalized.
  winner_team_id     uuid,
  team_a_holes_won   smallint check (team_a_holes_won is null or team_a_holes_won >= 0),
  team_b_holes_won   smallint check (team_b_holes_won is null or team_b_holes_won >= 0),
  holes_halved       smallint check (holes_halved is null or holes_halved >= 0),
  result_margin      text check (result_margin is null or char_length(result_margin) <= 20),
  team_a_points      numeric(5,2),
  team_b_points      numeric(5,2),
  config_snapshot    jsonb,          -- the season rules used to produce the result
  finalized_by       uuid references public.profiles (id) on delete restrict,
  finalized_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (team_a_id <> team_b_id),
  check ((stage = 'playoff') = (playoff_round is not null)),
  check (winner_team_id is null or winner_team_id in (team_a_id, team_b_id)),
  check (status <> 'final' or finalized_at is not null),
  foreign key (team_a_id, season_id) references public.teams (id, season_id) on delete restrict,
  foreign key (team_b_id, season_id) references public.teams (id, season_id) on delete restrict
);

create index matches_season_week_idx on public.matches (season_id, week_number);
create index matches_date_idx on public.matches (match_date);
create index matches_team_a_idx on public.matches (team_a_id);
create index matches_team_b_idx on public.matches (team_b_id);
create index matches_status_idx on public.matches (season_id, status);

-- ---------------------------------------------------------------------------
-- 6. Scorecards  (one row per hole per match; both teams on the same row)
-- ---------------------------------------------------------------------------
-- Rows are created automatically when a match is created. Players fill in
-- their own team's gross score; net scores and the hole winner are always
-- calculated by trigger, never typed.

create table public.scorecards (
  id                  uuid primary key default gen_random_uuid(),
  match_id            uuid not null references public.matches (id) on delete cascade,
  hole_sequence       smallint not null check (hole_sequence between 1 and 27), -- 1-9 regular, 10+ playoff extra holes
  course_hole_number  smallint not null check (course_hole_number between 1 and 18),
  team_a_gross        smallint check (team_a_gross is null or team_a_gross between 1 and 15),
  team_b_gross        smallint check (team_b_gross is null or team_b_gross between 1 and 15),
  team_a_net          smallint,
  team_b_net          smallint,
  hole_winner         public.hole_result,
  team_a_entered_by   uuid references public.profiles (id) on delete restrict,
  team_b_entered_by   uuid references public.profiles (id) on delete restrict,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (match_id, hole_sequence)
);

-- ---------------------------------------------------------------------------
-- 8. Statistics  (per player per season; recalculated from final matches)
-- ---------------------------------------------------------------------------
-- In a scramble every score is a team score, so a player's statistics are
-- their team's results in the matches they played.

create table public.player_statistics (
  player_id      uuid not null references public.players (id) on delete restrict,
  season_id      uuid not null references public.seasons (id) on delete restrict,
  rounds_played  smallint not null default 0 check (rounds_played >= 0),
  average_score  numeric(5,2),
  lowest_score   smallint,
  birdies        smallint not null default 0 check (birdies >= 0),
  pars           smallint not null default 0 check (pars >= 0),
  wins           smallint not null default 0 check (wins >= 0),
  losses         smallint not null default 0 check (losses >= 0),
  ties           smallint not null default 0 check (ties >= 0),
  updated_at     timestamptz not null default now(),
  primary key (player_id, season_id)
);

create index player_statistics_season_idx on public.player_statistics (season_id);

-- ---------------------------------------------------------------------------
-- 9. Standings  (per team per season; recalculated from final matches)
-- ---------------------------------------------------------------------------

create table public.standings (
  season_id           uuid not null references public.seasons (id) on delete restrict,
  team_id             uuid not null,
  matches_played      smallint not null default 0 check (matches_played >= 0),
  wins                smallint not null default 0 check (wins >= 0),
  losses              smallint not null default 0 check (losses >= 0),
  ties                smallint not null default 0 check (ties >= 0),
  points              numeric(6,2) not null default 0,
  match_differential  smallint not null default 0,  -- holes won minus holes lost
  holes_won           smallint not null default 0 check (holes_won >= 0),
  current_rank        smallint check (current_rank is null or current_rank >= 1),
  current_seed        smallint check (current_seed is null or current_seed >= 1),
  updated_at          timestamptz not null default now(),
  primary key (season_id, team_id),
  foreign key (team_id, season_id) references public.teams (id, season_id) on delete cascade
);

create unique index standings_seed_key on public.standings (season_id, current_seed)
  where current_seed is not null;

-- ---------------------------------------------------------------------------
-- 10. Playoffs  (one row per team per playoff round)
-- ---------------------------------------------------------------------------

create table public.playoffs (
  id                   uuid primary key default gen_random_uuid(),
  season_id            uuid not null references public.seasons (id) on delete restrict,
  team_id              uuid not null,
  seed                 smallint not null check (seed >= 1),
  round                smallint not null check (round between 1 and 6),
  match_id             uuid references public.matches (id) on delete restrict,
  advancement_status   public.playoff_advancement not null default 'pending',
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (season_id, team_id, round),
  foreign key (team_id, season_id) references public.teams (id, season_id) on delete restrict
);

create index playoffs_season_round_idx on public.playoffs (season_id, round);
create index playoffs_match_idx on public.playoffs (match_id);

-- ---------------------------------------------------------------------------
-- Audit log  (who changed what, kept forever)
-- ---------------------------------------------------------------------------

create table public.audit_log (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  row_id      text not null,
  action      text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  actor_id    uuid,
  old_data    jsonb,
  new_data    jsonb,
  at          timestamptz not null default now()
);

create index audit_log_row_idx on public.audit_log (table_name, row_id, at desc);
create index audit_log_at_idx on public.audit_log (at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger players_updated_at before update on public.players
  for each row execute function public.set_updated_at();
create trigger seasons_updated_at before update on public.seasons
  for each row execute function public.set_updated_at();
create trigger courses_updated_at before update on public.courses
  for each row execute function public.set_updated_at();
create trigger tees_updated_at before update on public.tees
  for each row execute function public.set_updated_at();
create trigger holes_updated_at before update on public.holes
  for each row execute function public.set_updated_at();
create trigger teams_updated_at before update on public.teams
  for each row execute function public.set_updated_at();
create trigger matches_updated_at before update on public.matches
  for each row execute function public.set_updated_at();
create trigger scorecards_updated_at before update on public.scorecards
  for each row execute function public.set_updated_at();
create trigger player_statistics_updated_at before update on public.player_statistics
  for each row execute function public.set_updated_at();
create trigger standings_updated_at before update on public.standings
  for each row execute function public.set_updated_at();
create trigger playoffs_updated_at before update on public.playoffs
  for each row execute function public.set_updated_at();
