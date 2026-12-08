-- Standings and statistics.
--
-- * standings gains holes_lost, and match_differential now means matches won
--   minus matches lost (hole differential is holes_won - holes_lost).
-- * New seasons default to the league's tiebreaker order: points,
--   head-to-head, match differential, hole differential, net scoring average.
--   (The app reads the old default as this order too.)
-- * player_rounds holds individual 9-hole scores: a player's own ball, never a
--   team scramble score. Individual leaderboards (average gross and net, low
--   round, birdies, pars) use only these rows.

-- ---------------------------------------------------------------------------
-- Standings
-- ---------------------------------------------------------------------------

alter table public.standings
  add column holes_lost smallint not null default 0 check (holes_lost >= 0);

alter table public.seasons
  alter column config set default '{
    "points": {"win": 2, "tie": 1, "loss": 0},
    "holes_per_match": 9,
    "handicap_mode": "none",
    "tiebreakers": ["points", "head_to_head", "match_differential", "hole_differential", "net_average"],
    "require_opponent_confirmation": true,
    "playoff": {"format": "single_elimination", "consolation": true, "tie_rule": "sudden_death"}
  }'::jsonb;

create or replace function public.refresh_standings(p_season_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.standings (season_id, team_id, matches_played, wins, losses, ties, points, match_differential, holes_won, holes_lost, updated_at)
  select t.season_id, t.id,
         count(m.id),
         count(m.id) filter (where m.winner_team_id = t.id),
         count(m.id) filter (where m.winner_team_id is not null and m.winner_team_id <> t.id),
         count(m.id) filter (where m.winner_team_id is null),
         coalesce(sum(case when m.team_a_id = t.id then m.team_a_points else m.team_b_points end), 0),
         count(m.id) filter (where m.winner_team_id = t.id)
           - count(m.id) filter (where m.winner_team_id is not null and m.winner_team_id <> t.id),
         coalesce(sum(case when m.team_a_id = t.id then m.team_a_holes_won else m.team_b_holes_won end), 0),
         coalesce(sum(case when m.team_a_id = t.id then m.team_b_holes_won else m.team_a_holes_won end), 0),
         now()
  from public.teams t
  left join public.matches m
    on m.season_id = t.season_id and m.stage = 'regular' and m.status = 'final'
   and t.id in (m.team_a_id, m.team_b_id)
  where t.season_id = p_season_id
  group by t.season_id, t.id
  on conflict (season_id, team_id) do update set
    matches_played = excluded.matches_played, wins = excluded.wins, losses = excluded.losses,
    ties = excluded.ties, points = excluded.points, match_differential = excluded.match_differential,
    holes_won = excluded.holes_won, holes_lost = excluded.holes_lost, updated_at = now();
end;
$$;

revoke all on function public.refresh_standings(uuid) from public, anon, authenticated;

-- Bring every season's stored standings up to the new definitions.
do $$
declare s record;
begin
  for s in select id from public.seasons loop
    perform public.refresh_standings(s.id);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Individual rounds
-- ---------------------------------------------------------------------------

create table public.player_rounds (
  id               uuid primary key default gen_random_uuid(),
  player_id        uuid not null references public.players (id) on delete restrict,
  played_on        date not null,
  course_id        uuid not null references public.courses (id) on delete restrict,
  tee_id           uuid references public.tees (id) on delete set null,
  -- First course hole of the nine played; 1 is the front nine, 10 the back.
  start_hole       smallint not null default 1 check (start_hole between 1 and 18),
  -- The league match it was played alongside, if any.
  match_id         uuid references public.matches (id) on delete set null,
  gross_score      smallint not null check (gross_score between 18 and 120),
  -- Nine hole-by-hole scores, in playing order, when they were kept.
  hole_scores      smallint[] check (
                     hole_scores is null
                     or (array_length(hole_scores, 1) = 9 and array_ndims(hole_scores) = 1
                         and 1 <= all (hole_scores) and 15 >= all (hole_scores))
                   ),
  -- 9-hole course handicap used for the net score, when one was worked out.
  course_handicap  smallint check (course_handicap is null or course_handicap between -10 and 54),
  net_score        smallint generated always as (gross_score - course_handicap) stored,
  notes            text check (notes is null or char_length(notes) <= 300),
  entered_by       uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index player_rounds_player_idx on public.player_rounds (player_id, played_on);
create index player_rounds_course_idx on public.player_rounds (course_id);

-- With hole-by-hole scores the gross is their total, so the two can never disagree.
create or replace function public.player_rounds_set_gross()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.hole_scores is not null then
    new.gross_score := (select sum(x) from unnest(new.hole_scores) as x);
  end if;
  return new;
end;
$$;

create trigger player_rounds_a_set_gross
  before insert or update on public.player_rounds
  for each row execute function public.player_rounds_set_gross();

create trigger player_rounds_updated_at
  before update on public.player_rounds
  for each row execute function public.set_updated_at();

create trigger player_rounds_audit
  after insert or update or delete on public.player_rounds
  for each row execute function public.write_audit_log();

alter table public.player_rounds enable row level security;
grant select, insert, update, delete on public.player_rounds to authenticated;
create policy "Members can read individual rounds" on public.player_rounds
  for select to authenticated using ((select public.is_member()));
create policy "Admins can add individual rounds" on public.player_rounds
  for insert to authenticated with check ((select public.is_admin()));
create policy "Admins can update individual rounds" on public.player_rounds
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins can delete individual rounds" on public.player_rounds
  for delete to authenticated using ((select public.is_admin()));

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
    'schema_version', '20261208020000',
    'server_time', now(),
    'tables', (
      select count(*) from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    )
  );
$$;
