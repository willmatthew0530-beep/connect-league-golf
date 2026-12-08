-- Championship tournament.
--
-- * An 8-team single-elimination bracket: quarterfinals 1v8, 4v5, 2v7, 3v6
--   (QF1-QF4), semifinals (SF1 = winners of QF1 and QF2, SF2 = winners of QF3
--   and QF4), the championship (F) and a third-place match (3P).
-- * Seeds come from the final regular-season standings and are locked when
--   an admin confirms the bracket. Only an explicit reopen, with a reason,
--   unlocks them, and only before any playoff golf has been played.
-- * When a playoff match becomes final the winner advances automatically: the
--   next match is created once both of its teams are known. A unique slot per
--   season makes duplicate advancement impossible.
-- * Reopening a playoff match to correct it takes back the advancement it
--   caused, as long as the next match hasn't started.
-- * A higher seed is team A (the home designation) and picks tee times first.
--   It never receives strokes or any scoring advantage for its seed.
-- * A playoff match can't end all square: players add sudden-death holes,
--   replaying the nine from its first hole with the same strokes, until a
--   team wins a hole.
-- * Every bracket action is recorded in playoff_events.

alter type public.playoff_advancement add value if not exists 'runner_up';
alter type public.playoff_advancement add value if not exists 'third_place';
alter type public.playoff_advancement add value if not exists 'fourth_place';

-- ---------------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------------

alter table public.matches
  add column bracket_slot text check (bracket_slot is null or bracket_slot in ('QF1', 'QF2', 'QF3', 'QF4', 'SF1', 'SF2', 'F', '3P')),
  add constraint matches_bracket_slot_playoff check (bracket_slot is null or stage = 'playoff');

-- One match per bracket slot per season: a team can never be advanced twice.
create unique index matches_bracket_slot_key on public.matches (season_id, bracket_slot)
  where bracket_slot is not null;

create table public.playoff_brackets (
  season_id      uuid primary key references public.seasons (id) on delete restrict,
  status         text not null check (status in ('confirmed', 'reopened')),
  -- Per round: {"1": {"date", "course_id", "start_hole", "tee_times": [...]}, "2": ..., "3": ...}
  schedule       jsonb not null check (jsonb_typeof(schedule) = 'object'),
  confirmed_at   timestamptz,
  confirmed_by   uuid references public.profiles (id) on delete set null,
  reopened_at    timestamptz,
  reopened_by    uuid references public.profiles (id) on delete set null,
  reopen_reason  text check (reopen_reason is null or char_length(reopen_reason) <= 500),
  updated_at     timestamptz not null default now()
);

create table public.playoff_seeds (
  season_id  uuid not null references public.seasons (id) on delete restrict,
  seed       smallint not null check (seed between 1 and 8),
  team_id    uuid not null,
  primary key (season_id, seed),
  unique (season_id, team_id),
  foreign key (team_id, season_id) references public.teams (id, season_id) on delete restrict
);

create table public.playoff_events (
  id          bigint generated always as identity primary key,
  season_id   uuid not null references public.seasons (id) on delete restrict,
  kind        text not null check (kind in (
                'bracket_confirmed', 'seeds_reopened', 'advanced', 'advancement_undone', 'champion', 'champion_undone', 'playoff_hole_added'
              )),
  match_id    uuid references public.matches (id) on delete set null,
  team_id     uuid,
  details     jsonb,
  reason      text check (reason is null or char_length(reason) <= 500),
  actor_id    uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

create index playoff_events_season_idx on public.playoff_events (season_id, created_at);

create trigger playoff_brackets_audit
  after insert or update or delete on public.playoff_brackets
  for each row execute function public.write_audit_log();
create trigger playoff_seeds_audit
  after insert or update or delete on public.playoff_seeds
  for each row execute function public.write_audit_log();

-- Read by every member; written only through the functions below.
alter table public.playoff_brackets enable row level security;
alter table public.playoff_seeds enable row level security;
alter table public.playoff_events enable row level security;
grant select on public.playoff_brackets, public.playoff_seeds, public.playoff_events to authenticated;
create policy "Members can read playoff brackets" on public.playoff_brackets for select to authenticated using ((select public.is_member()));
create policy "Members can read playoff seeds" on public.playoff_seeds for select to authenticated using ((select public.is_member()));
create policy "Members can read playoff events" on public.playoff_events for select to authenticated using ((select public.is_member()));

-- Bracket bookkeeping in public.playoffs is done by the functions below.
revoke insert, update on public.playoffs from authenticated;

-- ---------------------------------------------------------------------------
-- System changes made by the functions below
-- ---------------------------------------------------------------------------

-- Functions set app.system for the rest of their transaction step so the
-- normal guards (for example, only admins add scorecard rows) let their own
-- writes through. Users can't set it: it is only read here.
create or replace function public.is_privileged()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is null or public.is_admin() or coalesce(current_setting('app.system', true), '') = 'on';
$$;

-- Teams in a bracket match are set by the bracket, not by editing the match.
create or replace function public.guard_playoff_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.system', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.stage = 'playoff' then
      raise exception 'Playoff matches are created by the bracket. Confirm the bracket in Admin, Playoffs';
    end if;
    return new;
  end if;
  if old.bracket_slot is not null then
    if (new.team_a_id, new.team_b_id) is distinct from (old.team_a_id, old.team_b_id)
       or new.bracket_slot is distinct from old.bracket_slot then
      raise exception 'The teams in a playoff match come from the bracket and can''t be changed here';
    end if;
    if new.status = 'cancelled' then
      raise exception 'A playoff match can be postponed or rescheduled, but not cancelled';
    end if;
  end if;
  return new;
end;
$$;

create trigger matches_b_guard_playoff
  before insert or update on public.matches
  for each row execute function public.guard_playoff_match();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.playoff_seed_of(p_season_id uuid, p_team_id uuid)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select seed from public.playoff_seeds where season_id = p_season_id and team_id = p_team_id;
$$;

-- Gives the round's tee times to its unplayed matches, best seed first.
create or replace function public.playoff_assign_tee_times(p_season_id uuid, p_round smallint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_times jsonb;
  v_match record;
  v_i integer := 0;
  v_ids uuid[];
begin
  select schedule -> p_round::text -> 'tee_times' into v_times from public.playoff_brackets where season_id = p_season_id;
  if v_times is null then return; end if;

  select array_agg(m.id order by least(public.playoff_seed_of(p_season_id, m.team_a_id), public.playoff_seed_of(p_season_id, m.team_b_id)), m.bracket_slot)
    into v_ids
  from public.matches m
  where m.season_id = p_season_id and m.playoff_round = p_round and m.bracket_slot is not null
    and m.status = 'scheduled'
    and not exists (select 1 from public.scorecards s where s.match_id = m.id and (s.team_a_gross is not null or s.team_b_gross is not null));
  if v_ids is null then return; end if;

  -- Clear first so swapping times never collides with itself.
  update public.matches set tee_time = null where id = any (v_ids);
  for v_match in select unnest(v_ids) as id loop
    if v_i < jsonb_array_length(v_times) then
      update public.matches set tee_time = (v_times ->> v_i)::time where id = v_match.id;
    end if;
    v_i := v_i + 1;
  end loop;
end;
$$;

-- Creates a bracket match; the better seed is team A (home).
create or replace function public.playoff_create_match(p_season_id uuid, p_slot text, p_team_1 uuid, p_team_2 uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_round smallint := case when p_slot like 'QF%' then 1 when p_slot like 'SF%' then 2 else 3 end;
  v_cfg jsonb;
  v_week smallint;
  v_a uuid;
  v_b uuid;
  v_id uuid;
begin
  select schedule -> v_round::text into v_cfg from public.playoff_brackets where season_id = p_season_id;
  if v_cfg is null then
    raise exception 'The schedule for playoff round % is missing', v_round;
  end if;
  select coalesce(max(week_number), 0) + v_round into v_week from public.matches where season_id = p_season_id and stage = 'regular';

  if public.playoff_seed_of(p_season_id, p_team_1) <= public.playoff_seed_of(p_season_id, p_team_2) then
    v_a := p_team_1; v_b := p_team_2;
  else
    v_a := p_team_2; v_b := p_team_1;
  end if;

  perform set_config('app.system', 'on', true);
  insert into public.matches (season_id, stage, week_number, playoff_round, bracket_slot, team_a_id, team_b_id, course_id, start_hole, match_date)
  values (p_season_id, 'playoff', least(v_week, 52), v_round, p_slot, v_a, v_b,
          (v_cfg ->> 'course_id')::uuid, (v_cfg ->> 'start_hole')::smallint, (v_cfg ->> 'date')::date)
  returning id into v_id;

  insert into public.playoffs (season_id, team_id, seed, round, match_id)
  values (p_season_id, v_a, public.playoff_seed_of(p_season_id, v_a), v_round, v_id),
         (p_season_id, v_b, public.playoff_seed_of(p_season_id, v_b), v_round, v_id)
  on conflict (season_id, team_id, round) do update set match_id = excluded.match_id, advancement_status = 'pending';

  perform public.playoff_assign_tee_times(p_season_id, v_round);
  perform set_config('app.system', 'off', true);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Confirm the bracket (locks the seeds)
-- ---------------------------------------------------------------------------

create or replace function public.confirm_playoff_bracket(p_season_id uuid, p_seeds uuid[], p_schedule jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_season public.seasons%rowtype;
  v_bracket public.playoff_brackets%rowtype;
  v_unfinished integer;
  v_last date;
  v_round integer;
  v_cfg jsonb;
  v_prev date;
  i integer;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can confirm the playoff bracket' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('playoffs:' || p_season_id::text));

  select * into v_season from public.seasons where id = p_season_id for update;
  if not found then raise exception 'Season not found'; end if;
  select * into v_bracket from public.playoff_brackets where season_id = p_season_id;
  if found and v_bracket.status = 'confirmed' then
    raise exception 'The bracket is already confirmed and its seeds are locked. Reopen the seeds first to change it';
  end if;

  if v_season.status <> 'active' then
    raise exception 'The bracket can be confirmed while the season is active (it is %)', v_season.status;
  end if;

  select count(*) filter (where status not in ('final', 'cancelled')), max(match_date) filter (where status = 'final')
    into v_unfinished, v_last
  from public.matches where season_id = p_season_id and stage = 'regular';
  if v_unfinished > 0 then
    raise exception '% regular-season matches are not final or cancelled yet', v_unfinished;
  end if;

  if coalesce(array_length(p_seeds, 1), 0) <> 8
     or (select count(distinct s) from unnest(p_seeds) s) <> 8
     or (select count(*) from public.teams t where t.season_id = p_season_id and t.id = any (p_seeds)) <> 8
     or (select count(*) from public.teams t where t.season_id = p_season_id) <> 8 then
    raise exception 'Seeds must list each of the season''s 8 teams once';
  end if;

  v_prev := v_last;
  for v_round in 1..3 loop
    v_cfg := p_schedule -> v_round::text;
    if v_cfg is null or v_cfg ->> 'date' is null or v_cfg ->> 'course_id' is null
       or (v_cfg ->> 'start_hole') not in ('1', '10')
       or jsonb_array_length(coalesce(v_cfg -> 'tee_times', '[]'::jsonb)) < (case when v_round = 1 then 4 else 2 end) then
      raise exception 'Playoff round % needs a date, course, nine and enough tee times', v_round;
    end if;
    if not exists (select 1 from public.courses where id = (v_cfg ->> 'course_id')::uuid) then
      raise exception 'Playoff round %: course not found', v_round;
    end if;
    if v_prev is not null and (v_cfg ->> 'date')::date <= v_prev then
      raise exception 'Playoff round % must be after the previous round', v_round;
    end if;
    v_prev := (v_cfg ->> 'date')::date;
  end loop;

  perform set_config('app.system', 'on', true);

  -- Any matches left from an earlier, reopened bracket were unplayed; clear them.
  delete from public.playoffs where season_id = p_season_id;
  delete from public.matches where season_id = p_season_id and stage = 'playoff';
  delete from public.playoff_seeds where season_id = p_season_id;

  for i in 1..8 loop
    insert into public.playoff_seeds (season_id, seed, team_id) values (p_season_id, i, p_seeds[i]);
  end loop;

  insert into public.playoff_brackets (season_id, status, schedule, confirmed_at, confirmed_by)
  values (p_season_id, 'confirmed', p_schedule, now(), (select auth.uid()))
  on conflict (season_id) do update set status = 'confirmed', schedule = excluded.schedule,
    confirmed_at = now(), confirmed_by = (select auth.uid()), updated_at = now();

  update public.standings set current_seed = null where season_id = p_season_id;
  update public.standings s set current_seed = ps.seed, current_rank = ps.seed
  from public.playoff_seeds ps where ps.season_id = p_season_id and ps.team_id = s.team_id and s.season_id = p_season_id;

  perform public.playoff_create_match(p_season_id, 'QF1', p_seeds[1], p_seeds[8]);
  perform public.playoff_create_match(p_season_id, 'QF2', p_seeds[4], p_seeds[5]);
  perform public.playoff_create_match(p_season_id, 'QF3', p_seeds[2], p_seeds[7]);
  perform public.playoff_create_match(p_season_id, 'QF4', p_seeds[3], p_seeds[6]);
  perform set_config('app.system', 'on', true);

  update public.seasons set status = 'playoffs' where id = p_season_id;

  insert into public.playoff_events (season_id, kind, details, actor_id)
  values (p_season_id, 'bracket_confirmed', jsonb_build_object('seeds', to_jsonb(p_seeds), 'schedule', p_schedule), (select auth.uid()));
  perform set_config('app.system', 'off', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Reopen the seeds (only before any playoff golf)
-- ---------------------------------------------------------------------------

create or replace function public.reopen_playoff_seeds(p_season_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can reopen the playoff seeds' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason for reopening the seeds';
  end if;
  perform pg_advisory_xact_lock(hashtext('playoffs:' || p_season_id::text));
  if not exists (select 1 from public.playoff_brackets where season_id = p_season_id and status = 'confirmed') then
    raise exception 'The bracket isn''t confirmed, so there are no locked seeds to reopen';
  end if;
  if exists (
    select 1 from public.matches m
    where m.season_id = p_season_id and m.stage = 'playoff'
      and (m.status in ('final', 'submitted') or exists (
        select 1 from public.scorecards s where s.match_id = m.id and (s.team_a_gross is not null or s.team_b_gross is not null)))
  ) then
    raise exception 'Playoff scores have been entered, so the seeds can no longer be reopened. Reopen and clear those matches first';
  end if;
  if (select status from public.seasons where id = p_season_id) <> 'playoffs' then
    raise exception 'The season is no longer in the playoffs';
  end if;

  perform set_config('app.system', 'on', true);
  delete from public.playoffs where season_id = p_season_id;
  delete from public.matches where season_id = p_season_id and stage = 'playoff';
  delete from public.playoff_seeds where season_id = p_season_id;
  update public.standings set current_seed = null, current_rank = null where season_id = p_season_id;
  update public.playoff_brackets set status = 'reopened', reopened_at = now(), reopened_by = (select auth.uid()),
    reopen_reason = left(trim(p_reason), 500), updated_at = now()
  where season_id = p_season_id;
  update public.seasons set status = 'active' where id = p_season_id;
  insert into public.playoff_events (season_id, kind, reason, actor_id)
  values (p_season_id, 'seeds_reopened', left(trim(p_reason), 500), (select auth.uid()));
  perform set_config('app.system', 'off', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Advancement
-- ---------------------------------------------------------------------------

create or replace function public.playoff_advance(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.matches%rowtype;
  v_loser uuid;
  v_sibling text;
  v_next text;
  v_other public.matches%rowtype;
  v_other_loser uuid;
  v_sf1 public.matches%rowtype;
  v_sf2 public.matches%rowtype;
begin
  select * into v_m from public.matches where id = p_match_id;
  if v_m.bracket_slot is null or v_m.status <> 'final' or v_m.winner_team_id is null then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('playoffs:' || v_m.season_id::text));
  v_loser := case when v_m.winner_team_id = v_m.team_a_id then v_m.team_b_id else v_m.team_a_id end;
  perform set_config('app.system', 'on', true);

  -- Record both teams' outcome for this round.
  update public.playoffs set advancement_status = case
      when v_m.bracket_slot = 'F' then 'champion'::public.playoff_advancement
      when v_m.bracket_slot = '3P' then 'third_place'::public.playoff_advancement
      else 'advanced'::public.playoff_advancement end
    where season_id = v_m.season_id and match_id = v_m.id and team_id = v_m.winner_team_id;
  update public.playoffs set advancement_status = case
      when v_m.bracket_slot = 'F' then 'runner_up'::public.playoff_advancement
      when v_m.bracket_slot = '3P' then 'fourth_place'::public.playoff_advancement
      else 'eliminated'::public.playoff_advancement end
    where season_id = v_m.season_id and match_id = v_m.id and team_id = v_loser;

  insert into public.playoff_events (season_id, kind, match_id, team_id, details, actor_id)
  values (v_m.season_id, case when v_m.bracket_slot = 'F' then 'champion' else 'advanced' end, v_m.id, v_m.winner_team_id,
          jsonb_build_object('slot', v_m.bracket_slot, 'loser', v_loser, 'margin', v_m.result_margin), (select auth.uid()));

  if v_m.bracket_slot like 'QF%' then
    v_sibling := case v_m.bracket_slot when 'QF1' then 'QF2' when 'QF2' then 'QF1' when 'QF3' then 'QF4' else 'QF3' end;
    v_next := case when v_m.bracket_slot in ('QF1', 'QF2') then 'SF1' else 'SF2' end;
    select * into v_other from public.matches where season_id = v_m.season_id and bracket_slot = v_sibling;
    if found and v_other.status = 'final' and v_other.winner_team_id is not null
       and not exists (select 1 from public.matches where season_id = v_m.season_id and bracket_slot = v_next) then
      perform public.playoff_create_match(v_m.season_id, v_next, v_m.winner_team_id, v_other.winner_team_id);
    end if;
  elsif v_m.bracket_slot like 'SF%' then
    select * into v_sf1 from public.matches where season_id = v_m.season_id and bracket_slot = 'SF1';
    select * into v_sf2 from public.matches where season_id = v_m.season_id and bracket_slot = 'SF2';
    if v_sf1.status = 'final' and v_sf2.status = 'final' and v_sf1.winner_team_id is not null and v_sf2.winner_team_id is not null
       and not exists (select 1 from public.matches where season_id = v_m.season_id and bracket_slot in ('F', '3P')) then
      v_loser := case when v_sf1.winner_team_id = v_sf1.team_a_id then v_sf1.team_b_id else v_sf1.team_a_id end;
      v_other_loser := case when v_sf2.winner_team_id = v_sf2.team_a_id then v_sf2.team_b_id else v_sf2.team_a_id end;
      perform public.playoff_create_match(v_m.season_id, 'F', v_sf1.winner_team_id, v_sf2.winner_team_id);
      perform public.playoff_create_match(v_m.season_id, '3P', v_loser, v_other_loser);
    end if;
  end if;
  perform set_config('app.system', 'off', true);
end;
$$;

-- Undo what a final playoff match caused, when it is reopened for correction.
create or replace function public.playoff_undo_advance(p_match_id uuid, p_previous_winner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.matches%rowtype;
  v_next text[];
  v_started text;
begin
  select * into v_m from public.matches where id = p_match_id;
  if v_m.bracket_slot is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('playoffs:' || v_m.season_id::text));

  v_next := case
    when v_m.bracket_slot in ('QF1', 'QF2') then array['SF1']
    when v_m.bracket_slot in ('QF3', 'QF4') then array['SF2']
    when v_m.bracket_slot like 'SF%' then array['F', '3P']
    else array[]::text[] end;

  select string_agg(case m.bracket_slot when 'F' then 'championship' when '3P' then 'third-place match' else lower(m.bracket_slot) end, ' and ')
    into v_started
  from public.matches m
  where m.season_id = v_m.season_id and m.bracket_slot = any (v_next)
    and (m.status in ('final', 'submitted') or exists (
      select 1 from public.scorecards s where s.match_id = m.id and (s.team_a_gross is not null or s.team_b_gross is not null)));
  if v_started is not null then
    raise exception 'The % has already started. Reopen and clear it before correcting this match', v_started;
  end if;

  perform set_config('app.system', 'on', true);
  delete from public.playoffs where season_id = v_m.season_id
    and match_id in (select id from public.matches where season_id = v_m.season_id and bracket_slot = any (v_next));
  delete from public.matches where season_id = v_m.season_id and bracket_slot = any (v_next);
  update public.playoffs set advancement_status = 'pending' where season_id = v_m.season_id and match_id = v_m.id;
  insert into public.playoff_events (season_id, kind, match_id, team_id, details, actor_id)
  values (v_m.season_id, case when v_m.bracket_slot = 'F' then 'champion_undone' else 'advancement_undone' end,
          v_m.id, p_previous_winner, jsonb_build_object('slot', v_m.bracket_slot, 'removed', to_jsonb(v_next)), (select auth.uid()));
  perform set_config('app.system', 'off', true);
end;
$$;

create or replace function public.playoff_on_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.bracket_slot is null then return new; end if;
  if new.status = 'final' and old.status <> 'final' then
    perform public.playoff_advance(new.id);
  elsif old.status = 'final' and new.status <> 'final' then
    perform public.playoff_undo_advance(new.id, old.winner_team_id);
  end if;
  return new;
end;
$$;

create trigger matches_playoff_advance
  after update of status on public.matches
  for each row execute function public.playoff_on_status_change();

-- ---------------------------------------------------------------------------
-- Sudden-death holes
-- ---------------------------------------------------------------------------

alter table public.match_events drop constraint if exists match_events_kind_check;
alter table public.match_events add constraint match_events_kind_check
  check (kind in ('confirmed', 'confirmation_cleared', 'finalized', 'reopened', 'score_corrected', 'strokes_set', 'playoff_hole_added'));

-- A player in the match (or an admin) adds the next sudden-death hole when
-- every hole so far is scored and the match is all square.
create or replace function public.add_playoff_hole(p_match_id uuid)
returns smallint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.matches%rowtype;
  v_n smallint;
  v_a integer;
  v_b integer;
  v_hole smallint;
begin
  select * into v_m from public.matches where id = p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if not (public.is_admin() or public.is_on_team(v_m.team_a_id) or public.is_on_team(v_m.team_b_id)) then
    raise exception 'Only players in this match can add a playoff hole' using errcode = '42501';
  end if;
  if v_m.stage <> 'playoff' then
    raise exception 'Only playoff matches go to extra holes';
  end if;
  if v_m.status not in ('scheduled', 'in_progress') then
    raise exception 'This match is %', v_m.status;
  end if;
  select count(*), count(*) filter (where hole_winner = 'team_a'), count(*) filter (where hole_winner = 'team_b')
    into v_n, v_a, v_b
  from public.scorecards where match_id = p_match_id;
  if exists (select 1 from public.scorecards where match_id = p_match_id and (team_a_gross is null or team_b_gross is null)) then
    raise exception 'Finish scoring every hole before adding a playoff hole';
  end if;
  if v_a <> v_b then
    raise exception 'The match isn''t all square, so no playoff hole is needed';
  end if;
  if v_n >= 27 then
    raise exception 'The scorecard can''t take more playoff holes; the commissioner decides the winner';
  end if;

  -- Sudden death replays the nine from its first hole.
  v_hole := public.hole_at(v_m.start_hole, (v_n % 9) + 1);
  perform set_config('app.system', 'on', true);
  insert into public.scorecards (match_id, hole_sequence, course_hole_number) values (p_match_id, v_n + 1, v_hole);
  insert into public.match_events (match_id, kind, details, actor_id)
  values (p_match_id, 'playoff_hole_added', jsonb_build_object('sequence', v_n + 1, 'hole', v_hole), (select auth.uid()));
  perform set_config('app.system', 'off', true);
  return v_n + 1;
end;
$$;

-- Finalizing counts every hole on the card, sudden-death holes included.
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
  v_holes smallint;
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
  if exists (select 1 from public.scorecards where match_id = p_match_id and (team_a_gross is null or team_b_gross is null)) then
    raise exception 'Both teams need a score on every playoff hole before the match can be finalized';
  end if;

  select count(*) filter (where hole_winner = 'team_a'),
         count(*) filter (where hole_winner = 'team_b'),
         count(*) filter (where hole_winner = 'halved'),
         count(*)
    into v_a, v_b, v_halved, v_holes
  from public.scorecards where match_id = p_match_id;

  if v_match.stage = 'playoff' and v_a = v_b then
    raise exception 'All square after % holes. A playoff match needs a winner: add a sudden-death hole and play on', v_holes;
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
    result_margin = case when v_a = v_b then 'All square'
                         when v_holes > 9 then 'Won on hole ' || v_holes
                         else abs(v_a - v_b) || ' UP' end,
    team_a_points = case when v_match.stage = 'playoff' then null when v_winner is null then v_tie when v_winner = v_match.team_a_id then v_win else v_loss end,
    team_b_points = case when v_match.stage = 'playoff' then null when v_winner is null then v_tie when v_winner = v_match.team_b_id then v_win else v_loss end,
    config_snapshot = v_config,
    finalized_by = (select auth.uid()),
    finalized_at = now()
  where id = p_match_id;

  insert into public.match_events (match_id, kind, details, actor_id)
  values (p_match_id, 'finalized', jsonb_build_object('team_a_holes', v_a, 'team_b_holes', v_b, 'halved', v_halved, 'holes', v_holes), (select auth.uid()));

  perform public.refresh_standings(v_match.season_id);
  perform public.refresh_player_statistics(v_match.season_id);
end;
$$;

-- Reopening clears the result; for playoff matches the advancement trigger
-- takes back what the result caused. Sudden-death holes stay on the card.


-- ---------------------------------------------------------------------------
-- Season status follows the bracket
-- ---------------------------------------------------------------------------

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
  if old.status = 'playoffs' and new.status = 'completed' and not exists (
    select 1 from public.matches where season_id = new.id and bracket_slot = 'F' and status = 'final'
  ) then
    raise exception 'Finish the championship match before completing the season';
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

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

revoke all on function public.playoff_seed_of(uuid, uuid) from public, anon, authenticated;
revoke all on function public.playoff_assign_tee_times(uuid, smallint) from public, anon, authenticated;
revoke all on function public.playoff_create_match(uuid, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.playoff_advance(uuid) from public, anon, authenticated;
revoke all on function public.playoff_undo_advance(uuid, uuid) from public, anon, authenticated;
revoke all on function public.finalize_match_internal(uuid) from public, anon, authenticated;
grant execute on function public.confirm_playoff_bracket(uuid, uuid[], jsonb) to authenticated;
grant execute on function public.reopen_playoff_seeds(uuid, text) to authenticated;
grant execute on function public.add_playoff_hole(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.playoff_events;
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
    'schema_version', '20261208030000',
    'server_time', now(),
    'tables', (
      select count(*) from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    )
  );
$$;
