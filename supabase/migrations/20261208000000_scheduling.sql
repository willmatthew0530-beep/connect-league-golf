-- Connect League Golf: scheduling, course data and match management
--
-- * Nine-hole configuration: a match records the hole it starts on. Nine
--   consecutive holes are played from there (wrapping from 18 to 1), so the
--   front nine is start 1 (finish 9), the back nine is start 10 (finish 18),
--   and any other start (e.g. 5 to 13) is allowed. `nine` is kept for the
--   two standard cases and is null for other starts.
-- * Handicap strokes are spread over the nine holes actually played, by
--   stroke index.
-- * Scheduling safety: no team plays twice in one round or on one date, two
--   matches cannot share a course, date and tee time, a team's matchup,
--   course and holes lock once scores exist, and a final match's details
--   are locked so the schedule can be edited without touching results.
-- * A season can only start (status active) once its regular-season schedule
--   is complete and balanced: every team has the same number of matches.
-- * Unplayed matches can be removed (to regenerate a schedule) until the
--   season starts; matches with scores never can.
-- * Course hole data can be saved all at once (stroke indexes are checked at
--   the end of the save, so two holes can swap).

-- ---------------------------------------------------------------------------
-- Nine-hole configuration
-- ---------------------------------------------------------------------------

alter table public.matches
  add column start_hole smallint check (start_hole between 1 and 18);

update public.matches set start_hole = case when nine = 'back' then 10 else 1 end;

alter table public.matches
  alter column start_hole set not null,
  alter column nine drop not null;

-- The course hole played at position p_sequence (1-9) from p_start.
create or replace function public.hole_at(p_start smallint, p_sequence integer)
returns smallint
language sql
immutable
set search_path = ''
as $$
  select (((p_start - 1 + p_sequence - 1) % 18) + 1)::smallint
$$;

grant execute on function public.hole_at(smallint, integer) to authenticated;

-- Fills in start_hole from nine (or nine from start_hole) before validation.
create or replace function public.set_match_nine()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.start_hole is null then
    new.start_hole := case when new.nine = 'back' then 10 else 1 end;
  elsif tg_op = 'UPDATE' and new.start_hole is not distinct from old.start_hole
        and new.nine is distinct from old.nine and new.nine is not null then
    new.start_hole := case when new.nine = 'back' then 10 else 1 end;
  end if;
  new.nine := case new.start_hole when 1 then 'front'::public.course_nine
                                  when 10 then 'back'::public.course_nine
                                  else null end;
  return new;
end;
$$;

-- Runs before matches_validate (triggers fire in name order).
create trigger matches_a_set_nine
  before insert or update on public.matches
  for each row execute function public.set_match_nine();

-- ---------------------------------------------------------------------------
-- Match validation (replaces the original)
-- ---------------------------------------------------------------------------

create or replace function public.validate_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_has_scores boolean := false;
begin
  -- Serialise checks for this season so two admins cannot double-book a team.
  perform pg_advisory_xact_lock(hashtext('matches:' || new.season_id::text));

  if tg_op = 'UPDATE' then
    v_has_scores := exists (
      select 1 from public.scorecards s
      where s.match_id = new.id
        and (s.team_a_gross is not null or s.team_b_gross is not null)
    );
  end if;

  if new.status <> 'cancelled' then
    if exists (
      select 1 from public.matches m
      where m.season_id = new.season_id
        and m.week_number = new.week_number
        and m.stage = new.stage
        and coalesce(m.playoff_round, 0) = coalesce(new.playoff_round, 0)
        and m.status <> 'cancelled'
        and m.id <> new.id
        and (m.team_a_id in (new.team_a_id, new.team_b_id)
          or m.team_b_id in (new.team_a_id, new.team_b_id))
    ) then
      raise exception 'A team already has a match in week %', new.week_number
        using errcode = '23505';
    end if;

    if exists (
      select 1 from public.matches m
      where m.season_id = new.season_id
        and m.match_date = new.match_date
        and m.status not in ('cancelled', 'postponed')
        and m.id <> new.id
        and (m.team_a_id in (new.team_a_id, new.team_b_id)
          or m.team_b_id in (new.team_a_id, new.team_b_id))
    ) and new.status <> 'postponed' then
      raise exception 'A team already has a match on %', to_char(new.match_date, 'Mon DD, YYYY')
        using errcode = '23505';
    end if;

    if new.tee_time is not null and new.status <> 'postponed' and exists (
      select 1 from public.matches m
      where m.course_id = new.course_id
        and m.match_date = new.match_date
        and m.tee_time = new.tee_time
        and m.status not in ('cancelled', 'postponed')
        and m.id <> new.id
    ) then
      raise exception 'Another match already has the % tee time on that course and date', to_char(new.tee_time, 'HH24:MI')
        using errcode = '23505';
    end if;
  end if;

  if new.tee_id is not null and not exists (
    select 1 from public.tees t where t.id = new.tee_id and t.course_id = new.course_id
  ) then
    raise exception 'The tee does not belong to the match course';
  end if;

  if tg_op = 'UPDATE' then
    if new.season_id <> old.season_id or new.stage <> old.stage then
      raise exception 'A match cannot move to another season or stage';
    end if;

    -- Course and holes can only change before any score is entered.
    if (new.course_id, new.start_hole) is distinct from (old.course_id, old.start_hole) and v_has_scores then
      raise exception 'Scores have been entered; the course and holes can no longer change';
    end if;

    -- The matchup can only change before any score is entered.
    if (new.team_a_id, new.team_b_id) is distinct from (old.team_a_id, old.team_b_id) and v_has_scores then
      raise exception 'Scores have been entered; the teams in this match can no longer change';
    end if;

    -- A final match is part of league history.
    if old.status = 'final' and new.status = 'final' and
       (new.match_date, new.tee_time, new.week_number) is distinct from (old.match_date, old.tee_time, old.week_number) then
      raise exception 'This match is final; its date and time are part of league history';
    end if;

    if old.status = 'final' and new.status in ('cancelled', 'postponed') then
      raise exception 'A final match cannot be cancelled or postponed';
    end if;

    -- Strokes drive net scores, so they lock once the match is final.
    if (new.team_a_strokes, new.team_b_strokes) is distinct from (old.team_a_strokes, old.team_b_strokes)
       and old.status = 'final' then
      raise exception 'Reopen the match before changing strokes';
    end if;
  end if;

  return new;
end;
$$;

-- Scorecard rows follow the start hole.
create or replace function public.create_match_scorecards()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if (new.course_id, new.start_hole) is not distinct from (old.course_id, old.start_hole) then
      return new;
    end if;
    delete from public.scorecards where match_id = new.id;
  end if;

  insert into public.scorecards (match_id, hole_sequence, course_hole_number)
  select new.id, g, public.hole_at(new.start_hole, g)
  from generate_series(1, 9) as g;

  return new;
end;
$$;

drop trigger matches_create_scorecards on public.matches;
create trigger matches_create_scorecards
  after insert or update of course_id, start_hole, nine on public.matches
  for each row execute function public.create_match_scorecards();

-- ---------------------------------------------------------------------------
-- Strokes over the nine holes actually played
-- ---------------------------------------------------------------------------

create or replace function public.strokes_on_hole(
  p_strokes smallint,
  p_course_id uuid,
  p_start_hole smallint,
  p_course_hole_number smallint
)
returns smallint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rank integer;
begin
  if p_strokes is null or p_strokes = 0 then
    return 0;
  end if;

  select count(*) into v_rank
  from public.holes h
  join public.holes this
    on this.course_id = h.course_id and this.hole_number = p_course_hole_number
  where h.course_id = p_course_id
    and h.hole_number in (select public.hole_at(p_start_hole, g) from generate_series(1, 9) g)
    and h.stroke_index <= this.stroke_index;

  if v_rank = 0 then
    raise exception 'Hole data (par and stroke index) is missing for this course; enter it before giving strokes';
  end if;

  return (p_strokes / 9) + case when v_rank <= p_strokes % 9 then 1 else 0 end;
end;
$$;

drop function public.strokes_on_hole(smallint, uuid, smallint);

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

  -- Net scores and the hole winner are always derived, never typed.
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

-- ---------------------------------------------------------------------------
-- Seasons start only with a complete, balanced schedule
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
-- Removing matches: only unplayed ones, only before the season starts
-- ---------------------------------------------------------------------------

drop policy "Admins can delete matches in draft seasons" on public.matches;

create policy "Admins can delete unplayed matches before the season starts" on public.matches
  for delete to authenticated
  using (
    (select public.is_admin())
    and status in ('scheduled', 'postponed', 'cancelled')
    and exists (select 1 from public.seasons s where s.id = season_id and s.status in ('draft', 'scheduled'))
    and not exists (
      select 1 from public.scorecards sc
      where sc.match_id = matches.id and (sc.team_a_gross is not null or sc.team_b_gross is not null)
    )
  );

-- ---------------------------------------------------------------------------
-- Course data
-- ---------------------------------------------------------------------------

-- Checked at the end of a save, so a whole scorecard can be saved at once.
alter table public.holes drop constraint holes_course_id_stroke_index_key;
alter table public.holes
  add constraint holes_course_id_stroke_index_key unique (course_id, stroke_index) deferrable initially deferred;

alter table public.holes
  add column yardage smallint check (yardage is null or yardage between 50 and 700);

alter table public.courses
  add column data_source text check (data_source is null or char_length(data_source) <= 500),
  add column notes text check (notes is null or char_length(notes) <= 1000);

-- Tees can be removed while no match uses them.
grant delete on public.tees to authenticated;
create policy "Admins can delete unused tees" on public.tees
  for delete to authenticated
  using (
    (select public.is_admin())
    and not exists (select 1 from public.matches m where m.tee_id = tees.id)
  );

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
    'schema_version', '20261208000000',
    'server_time', now(),
    'tables', (
      select count(*) from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    )
  );
$$;
