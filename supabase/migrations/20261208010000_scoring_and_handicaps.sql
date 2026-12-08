-- Connect League Golf: scoring workflow and handicap data
--
-- Scoring
-- * A match becomes official only when both teams confirm a complete card
--   (or one team, if the season's rules say opponent confirmation is not
--   required), or when an admin finalizes it. Incomplete cards (any of the
--   nine holes missing a score) can never be finalized.
-- * Finalizing writes the result (holes won, halved, winner, margin, points)
--   from the hole-by-hole scores, and refreshes standings and statistics.
-- * Any score change after a team has confirmed clears both confirmations.
-- * Final scores cannot change. An admin reopens the match with a reason,
--   corrects it, and it is finalized again. Every step (and every corrected
--   score, with old and new values) is recorded in match_events, in addition
--   to the row-level audit log.
--
-- Handicaps
-- * Tees can hold front- and back-nine course and slope ratings (needed for
--   World Handicap System 9-hole Course Handicaps). Like 18-hole ratings,
--   they must come with a source.
-- * Matches keep a snapshot of how their strokes were calculated.
-- * handicap_scores holds individual (non-scramble) scores used by the
--   optional WHS calculation workflow. Score Differential follows Rule 5.1a:
--   (113 / Slope Rating) x (adjusted gross score - Course Rating - PCC).
-- * 'calculated' is added as a handicap source.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.matches
  add column team_a_confirmed_at timestamptz,
  add column team_a_confirmed_by uuid references public.profiles (id) on delete restrict,
  add column team_b_confirmed_at timestamptz,
  add column team_b_confirmed_by uuid references public.profiles (id) on delete restrict,
  add column handicap_snapshot jsonb check (handicap_snapshot is null or jsonb_typeof(handicap_snapshot) = 'object');

alter table public.tees
  add column front_course_rating numeric(4,1) check (front_course_rating is null or front_course_rating between 10 and 45),
  add column front_slope_rating smallint check (front_slope_rating is null or front_slope_rating between 55 and 155),
  add column back_course_rating numeric(4,1) check (back_course_rating is null or back_course_rating between 10 and 45),
  add column back_slope_rating smallint check (back_slope_rating is null or back_slope_rating between 55 and 155),
  add constraint tees_nine_ratings_need_source check (
    (front_course_rating is null and front_slope_rating is null and back_course_rating is null and back_slope_rating is null)
    or data_source is not null
  );

alter type public.handicap_source add value if not exists 'calculated';

-- ---------------------------------------------------------------------------
-- Match events (the scoring trail)
-- ---------------------------------------------------------------------------

create table public.match_events (
  id          bigint generated always as identity primary key,
  match_id    uuid not null references public.matches (id) on delete cascade,
  kind        text not null check (kind in ('confirmed', 'confirmation_cleared', 'finalized', 'reopened', 'score_corrected', 'strokes_set')),
  side        text check (side is null or side in ('team_a', 'team_b')),
  reason      text check (reason is null or char_length(reason) <= 500),
  details     jsonb,
  actor_id    uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

create index match_events_match_idx on public.match_events (match_id, created_at);

alter table public.match_events enable row level security;
grant select on public.match_events to authenticated;
create policy "Members can read match events" on public.match_events
  for select to authenticated using ((select public.is_member()));

-- ---------------------------------------------------------------------------
-- Handicap scores for the optional calculation workflow
-- ---------------------------------------------------------------------------

create table public.handicap_scores (
  id                    uuid primary key default gen_random_uuid(),
  player_id             uuid not null references public.players (id) on delete restrict,
  played_on             date not null,
  course_name           text not null check (char_length(course_name) between 1 and 120),
  tee_name              text check (tee_name is null or char_length(tee_name) <= 40),
  adjusted_gross_score  smallint not null check (adjusted_gross_score between 40 and 200),
  course_rating         numeric(4,1) not null check (course_rating between 50 and 90),
  slope_rating          smallint not null check (slope_rating between 55 and 155),
  pcc                   smallint not null default 0 check (pcc between -1 and 3),
  score_differential    numeric(4,1) generated always as (
                          round((113.0 / slope_rating) * (adjusted_gross_score - course_rating - pcc), 1)
                        ) stored,
  source                text not null check (char_length(source) between 1 and 300),
  entered_by            uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index handicap_scores_player_idx on public.handicap_scores (player_id, played_on);

create trigger handicap_scores_updated_at
  before update on public.handicap_scores
  for each row execute function public.set_updated_at();

create trigger handicap_scores_audit
  after insert or update or delete on public.handicap_scores
  for each row execute function public.write_audit_log();

alter table public.handicap_scores enable row level security;
grant select, insert, update, delete on public.handicap_scores to authenticated;
create policy "Members can read handicap scores" on public.handicap_scores
  for select to authenticated using ((select public.is_member()));
create policy "Admins can add handicap scores" on public.handicap_scores
  for insert to authenticated with check ((select public.is_admin()));
create policy "Admins can update handicap scores" on public.handicap_scores
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins can delete handicap scores" on public.handicap_scores
  for delete to authenticated using ((select public.is_admin()));

-- Calculated handicap entries are derived from handicap_scores and are
-- rebuilt when those scores change, so admins may remove them. Manually
-- entered (official) entries are never deleted.
grant delete on public.handicaps to authenticated;
create policy "Admins can remove calculated handicap entries" on public.handicaps
  for delete to authenticated
  using ((select public.is_admin()) and source::text = 'calculated');

-- ---------------------------------------------------------------------------
-- Scores: final cards are locked; corrections and confirmations tracked
-- ---------------------------------------------------------------------------

create or replace function public.score_hole()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_privileged boolean := public.is_privileged();
begin
  select * into v_match from public.matches where id = new.match_id;

  if tg_op = 'UPDATE' and v_match.status = 'final' and (select auth.uid()) is not null
     and (new.team_a_gross is distinct from old.team_a_gross or new.team_b_gross is distinct from old.team_b_gross) then
    raise exception 'This match is final. An admin must reopen it to correct a score' using errcode = '42501';
  end if;

  if not v_privileged then
    if tg_op = 'INSERT' then
      raise exception 'Only an admin can add scorecard rows' using errcode = '42501';
    end if;

    if (new.match_id, new.hole_sequence, new.course_hole_number)
       is distinct from (old.match_id, old.hole_sequence, old.course_hole_number) then
      raise exception 'Only an admin can change which hole a row is for' using errcode = '42501';
    end if;

    if v_match.status not in ('scheduled', 'in_progress', 'submitted') then
      raise exception 'This match is %; only an admin can change its scores', v_match.status
        using errcode = '42501';
    end if;

    if new.team_a_gross is distinct from old.team_a_gross
       and not public.is_on_team(v_match.team_a_id) then
      raise exception 'You can only enter your own team''s score' using errcode = '42501';
    end if;

    if new.team_b_gross is distinct from old.team_b_gross
       and not public.is_on_team(v_match.team_b_id) then
      raise exception 'You can only enter your own team''s score' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' or new.team_a_gross is distinct from old.team_a_gross then
    new.team_a_entered_by := case when new.team_a_gross is null then null else (select auth.uid()) end;
  else
    new.team_a_entered_by := old.team_a_entered_by;
  end if;
  if tg_op = 'INSERT' or new.team_b_gross is distinct from old.team_b_gross then
    new.team_b_entered_by := case when new.team_b_gross is null then null else (select auth.uid()) end;
  else
    new.team_b_entered_by := old.team_b_entered_by;
  end if;

  new.team_a_net := case when new.team_a_gross is null then null else new.team_a_gross
    - public.strokes_on_hole(v_match.team_a_strokes, v_match.course_id, v_match.start_hole, new.course_hole_number) end;
  new.team_b_net := case when new.team_b_gross is null then null else new.team_b_gross
    - public.strokes_on_hole(v_match.team_b_strokes, v_match.course_id, v_match.start_hole, new.course_hole_number) end;

  new.hole_winner := case
    when new.team_a_net is null or new.team_b_net is null then null
    when new.team_a_net < new.team_b_net then 'team_a'::public.hole_result
    when new.team_b_net < new.team_a_net then 'team_b'::public.hole_result
    else 'halved'::public.hole_result
  end;

  return new;
end;
$$;

-- After a score changes: clear confirmations, and log admin corrections.
create or replace function public.after_score_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_side text;
begin
  if new.team_a_gross is not distinct from old.team_a_gross and new.team_b_gross is not distinct from old.team_b_gross then
    return new;
  end if;
  select * into v_match from public.matches where id = new.match_id;

  if v_match.team_a_confirmed_at is not null or v_match.team_b_confirmed_at is not null then
    update public.matches
       set team_a_confirmed_at = null, team_a_confirmed_by = null,
           team_b_confirmed_at = null, team_b_confirmed_by = null,
           status = case when status = 'submitted' then 'in_progress'::public.match_status else status end
     where id = new.match_id;
    insert into public.match_events (match_id, kind, details, actor_id)
    values (new.match_id, 'confirmation_cleared', jsonb_build_object('hole', new.course_hole_number), (select auth.uid()));
  end if;

  -- A corrected score (an existing value changed by an admin) is logged.
  if public.is_admin() then
    foreach v_side in array array['team_a', 'team_b'] loop
      if v_side = 'team_a' and old.team_a_gross is not null and new.team_a_gross is distinct from old.team_a_gross
         or v_side = 'team_b' and old.team_b_gross is not null and new.team_b_gross is distinct from old.team_b_gross then
        insert into public.match_events (match_id, kind, side, details, actor_id)
        values (new.match_id, 'score_corrected', v_side, jsonb_build_object(
          'hole', new.course_hole_number,
          'sequence', new.hole_sequence,
          'old', case when v_side = 'team_a' then old.team_a_gross else old.team_b_gross end,
          'new', case when v_side = 'team_a' then new.team_a_gross else new.team_b_gross end
        ), (select auth.uid()));
      end if;
    end loop;
  end if;
  return new;
end;
$$;

create trigger scorecards_after_change
  after update of team_a_gross, team_b_gross on public.scorecards
  for each row execute function public.after_score_change();

-- Strokes set on a match are logged too.
create or replace function public.log_strokes_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.match_events (match_id, kind, details, actor_id)
  values (new.id, 'strokes_set', jsonb_build_object(
    'team_a', new.team_a_strokes, 'team_b', new.team_b_strokes,
    'previous_team_a', old.team_a_strokes, 'previous_team_b', old.team_b_strokes
  ), (select auth.uid()));
  return new;
end;
$$;

create trigger matches_log_strokes
  after update of team_a_strokes, team_b_strokes on public.matches
  for each row
  when ((old.team_a_strokes, old.team_b_strokes) is distinct from (new.team_a_strokes, new.team_b_strokes))
  execute function public.log_strokes_change();

-- ---------------------------------------------------------------------------
-- Standings and statistics, recalculated from final matches
-- ---------------------------------------------------------------------------

create or replace function public.refresh_standings(p_season_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.standings (season_id, team_id, matches_played, wins, losses, ties, points, match_differential, holes_won, updated_at)
  select t.season_id, t.id,
         count(m.id),
         count(m.id) filter (where m.winner_team_id = t.id),
         count(m.id) filter (where m.winner_team_id is not null and m.winner_team_id <> t.id),
         count(m.id) filter (where m.winner_team_id is null),
         coalesce(sum(case when m.team_a_id = t.id then m.team_a_points else m.team_b_points end), 0),
         coalesce(sum(case when m.team_a_id = t.id then m.team_a_holes_won - m.team_b_holes_won
                           else m.team_b_holes_won - m.team_a_holes_won end), 0),
         coalesce(sum(case when m.team_a_id = t.id then m.team_a_holes_won else m.team_b_holes_won end), 0),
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
    holes_won = excluded.holes_won, updated_at = now();
end;
$$;

-- In a scramble every score is a team score, so each player's statistics are
-- their team's: rounds, average and low (complete 9-hole cards only), birdies
-- (one under par) and pars, and match record.
create or replace function public.refresh_player_statistics(p_season_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  with team_rounds as (
    select t.id as team_id, m.id as match_id, m.winner_team_id,
           sum(case when m.team_a_id = t.id then s.team_a_gross else s.team_b_gross end) as gross,
           count(*) filter (where (case when m.team_a_id = t.id then s.team_a_gross else s.team_b_gross end) is not null) as holes,
           count(*) filter (where (case when m.team_a_id = t.id then s.team_a_gross else s.team_b_gross end) = h.par - 1) as birdies,
           count(*) filter (where (case when m.team_a_id = t.id then s.team_a_gross else s.team_b_gross end) = h.par) as pars
    from public.teams t
    join public.matches m on m.season_id = t.season_id and m.status = 'final' and t.id in (m.team_a_id, m.team_b_id)
    join public.scorecards s on s.match_id = m.id and s.hole_sequence <= 9
    left join public.holes h on h.course_id = m.course_id and h.hole_number = s.course_hole_number
    where t.season_id = p_season_id
    group by t.id, m.id, m.winner_team_id
  ),
  team_totals as (
    select team_id,
           count(*) as rounds,
           round(avg(gross) filter (where holes = 9), 2) as avg_score,
           min(gross) filter (where holes = 9) as low,
           sum(birdies) as birdies, sum(pars) as pars,
           count(*) filter (where winner_team_id = team_id) as wins,
           count(*) filter (where winner_team_id is not null and winner_team_id <> team_id) as losses,
           count(*) filter (where winner_team_id is null) as ties
    from team_rounds group by team_id
  )
  insert into public.player_statistics (player_id, season_id, rounds_played, average_score, lowest_score, birdies, pars, wins, losses, ties, updated_at)
  select r.player_id, p_season_id,
         coalesce(tt.rounds, 0), tt.avg_score, tt.low, coalesce(tt.birdies, 0), coalesce(tt.pars, 0),
         coalesce(tt.wins, 0), coalesce(tt.losses, 0), coalesce(tt.ties, 0), now()
  from public.team_rosters r
  left join team_totals tt on tt.team_id = r.team_id
  where r.season_id = p_season_id
  on conflict (player_id, season_id) do update set
    rounds_played = excluded.rounds_played, average_score = excluded.average_score, lowest_score = excluded.lowest_score,
    birdies = excluded.birdies, pars = excluded.pars, wins = excluded.wins, losses = excluded.losses,
    ties = excluded.ties, updated_at = now();
end;
$$;

-- ---------------------------------------------------------------------------
-- Finalize, confirm, reopen
-- ---------------------------------------------------------------------------

-- Internal: writes the result of a complete card. Callers check permission.
create or replace function public.finalize_match_internal(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_config jsonb;
  v_a smallint;
  v_b smallint;
  v_halved smallint;
  v_winner uuid;
  v_win numeric;
  v_tie numeric;
  v_loss numeric;
begin
  select * into v_match from public.matches where id = p_match_id for update;
  if v_match.status in ('cancelled', 'postponed') then
    raise exception 'A % match cannot be finalized', v_match.status;
  end if;

  if (select count(*) from public.scorecards where match_id = p_match_id and hole_sequence <= 9
        and team_a_gross is not null and team_b_gross is not null) < 9 then
    raise exception 'The scorecard is incomplete: both teams need a score on all 9 holes before it can be finalized';
  end if;

  select count(*) filter (where hole_winner = 'team_a'),
         count(*) filter (where hole_winner = 'team_b'),
         count(*) filter (where hole_winner = 'halved')
    into v_a, v_b, v_halved
  from public.scorecards where match_id = p_match_id;

  if v_match.stage = 'playoff' and v_a = v_b then
    raise exception 'A playoff match cannot finish all square; play extra holes under the playoff tie rule';
  end if;

  v_winner := case when v_a > v_b then v_match.team_a_id when v_b > v_a then v_match.team_b_id else null end;

  select config into v_config from public.seasons where id = v_match.season_id;
  v_win := coalesce((v_config #>> '{points,win}')::numeric, 2);
  v_tie := coalesce((v_config #>> '{points,tie}')::numeric, 1);
  v_loss := coalesce((v_config #>> '{points,loss}')::numeric, 0);

  update public.matches set
    status = 'final',
    winner_team_id = v_winner,
    team_a_holes_won = v_a,
    team_b_holes_won = v_b,
    holes_halved = v_halved,
    result_margin = case when v_a = v_b then 'All square' else abs(v_a - v_b) || ' UP' end,
    team_a_points = case when v_winner is null then v_tie when v_winner = v_match.team_a_id then v_win else v_loss end,
    team_b_points = case when v_winner is null then v_tie when v_winner = v_match.team_b_id then v_win else v_loss end,
    config_snapshot = v_config,
    finalized_by = (select auth.uid()),
    finalized_at = now()
  where id = p_match_id;

  insert into public.match_events (match_id, kind, details, actor_id)
  values (p_match_id, 'finalized', jsonb_build_object('team_a_holes', v_a, 'team_b_holes', v_b, 'halved', v_halved), (select auth.uid()));

  perform public.refresh_standings(v_match.season_id);
  perform public.refresh_player_statistics(v_match.season_id);
end;
$$;

-- A player on either team (or an admin, naming the side) confirms a complete
-- card. When both sides have confirmed (or the season does not require the
-- opponent's confirmation) the match becomes final.
create or replace function public.confirm_scorecard(p_match_id uuid, p_side text default null)
returns public.match_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
  v_side text := p_side;
  v_required boolean;
begin
  select * into v_match from public.matches where id = p_match_id for update;
  if not found then raise exception 'Match not found'; end if;

  if v_side is null then
    v_side := case when public.is_on_team(v_match.team_a_id) then 'team_a'
                   when public.is_on_team(v_match.team_b_id) then 'team_b' end;
  end if;
  if v_side is null or v_side not in ('team_a', 'team_b') then
    raise exception 'Only players in this match can confirm its scorecard' using errcode = '42501';
  end if;
  if not (public.is_admin() or public.is_on_team(case when v_side = 'team_a' then v_match.team_a_id else v_match.team_b_id end)) then
    raise exception 'You can only confirm for your own team' using errcode = '42501';
  end if;

  if v_match.status not in ('scheduled', 'in_progress', 'submitted') then
    raise exception 'This match is %', v_match.status;
  end if;

  if exists (
    select 1 from public.scorecards
    where match_id = p_match_id and hole_sequence <= 9 and (team_a_gross is null or team_b_gross is null)
  ) then
    raise exception 'Enter both teams'' scores on all 9 holes before confirming';
  end if;

  if v_side = 'team_a' then
    update public.matches set team_a_confirmed_at = now(), team_a_confirmed_by = (select auth.uid()), status = 'submitted' where id = p_match_id;
  else
    update public.matches set team_b_confirmed_at = now(), team_b_confirmed_by = (select auth.uid()), status = 'submitted' where id = p_match_id;
  end if;
  insert into public.match_events (match_id, kind, side, actor_id) values (p_match_id, 'confirmed', v_side, (select auth.uid()));

  select coalesce((config ->> 'require_opponent_confirmation')::boolean, true) into v_required
  from public.seasons where id = v_match.season_id;
  select * into v_match from public.matches where id = p_match_id;

  if (v_match.team_a_confirmed_at is not null and v_match.team_b_confirmed_at is not null) or not v_required then
    perform public.finalize_match_internal(p_match_id);
    return 'final';
  end if;
  return 'submitted';
end;
$$;

-- Kept for compatibility: submitting is confirming for your own team.
create or replace function public.submit_scorecard(p_match_id uuid)
returns public.match_status
language sql
security definer
set search_path = ''
as $$ select public.confirm_scorecard(p_match_id, null) $$;

-- Admins can make a complete card official without waiting for confirmations.
create or replace function public.admin_finalize_match(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can finalize a match directly' using errcode = '42501';
  end if;
  perform public.finalize_match_internal(p_match_id);
end;
$$;

-- Admins reopen a final (or confirmed) match to correct it, with a reason.
create or replace function public.reopen_match(p_match_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can reopen a match' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason for reopening the match';
  end if;
  select * into v_match from public.matches where id = p_match_id for update;
  if v_match.status not in ('final', 'submitted') then
    raise exception 'Only a final or confirmed match can be reopened';
  end if;

  update public.matches set
    status = 'in_progress',
    winner_team_id = null, team_a_holes_won = null, team_b_holes_won = null, holes_halved = null,
    result_margin = null, team_a_points = null, team_b_points = null,
    finalized_by = null, finalized_at = null,
    team_a_confirmed_at = null, team_a_confirmed_by = null,
    team_b_confirmed_at = null, team_b_confirmed_by = null
  where id = p_match_id;

  insert into public.match_events (match_id, kind, reason, details, actor_id)
  values (p_match_id, 'reopened', left(trim(p_reason), 500), jsonb_build_object(
    'previous_status', v_match.status, 'previous_margin', v_match.result_margin,
    'previous_winner', v_match.winner_team_id
  ), (select auth.uid()));

  perform public.refresh_standings(v_match.season_id);
  perform public.refresh_player_statistics(v_match.season_id);
end;
$$;

revoke all on function public.finalize_match_internal(uuid) from public, anon, authenticated;
revoke all on function public.refresh_standings(uuid) from public, anon, authenticated;
revoke all on function public.refresh_player_statistics(uuid) from public, anon, authenticated;
grant execute on function public.confirm_scorecard(uuid, text) to authenticated;
grant execute on function public.admin_finalize_match(uuid) to authenticated;
grant execute on function public.reopen_match(uuid, text) to authenticated;

-- Live updates for the confirmation trail.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.match_events;
  end if;
end $$;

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
    'schema_version', '20261208010000',
    'server_time', now(),
    'tables', (
      select count(*) from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    )
  );
$$;
