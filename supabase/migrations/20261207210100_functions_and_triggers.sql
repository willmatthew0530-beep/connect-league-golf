-- Connect League Golf: functions and triggers
-- Identity helpers, data-integrity rules, automatic scorecards, per-hole net
-- scoring, handicap history and the audit trail.

-- ---------------------------------------------------------------------------
-- Identity helpers (used by RLS policies)
-- ---------------------------------------------------------------------------

-- True when the signed-in user is an active admin.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and is_active
  );
$$;

-- True when the signed-in user has an active league account.
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and is_active
  );
$$;

-- The player record linked to the signed-in user, if any.
create or replace function public.current_player_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.players where user_id = (select auth.uid()) and is_active;
$$;

-- True when the signed-in user is one of the two players on a team.
create or replace function public.is_on_team(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_rosters r
    join public.players p on p.id = r.player_id
    where r.team_id = p_team_id and p.user_id = (select auth.uid()) and p.is_active
  );
$$;

-- True for SQL run by the server or the dashboard (no signed-in user) and for
-- admins. Used inside triggers to allow privileged changes.
create or replace function public.is_privileged()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is null or public.is_admin();
$$;

-- ---------------------------------------------------------------------------
-- New accounts: create a profile and link the matching player
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    new.raw_user_meta_data ->> 'avatar_url'
  );

  update public.players
     set user_id = new.id
   where user_id is null
     and lower(email) = lower(new.email);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep profile email in step when a user changes it in Supabase Auth.
create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- Only admins may change a role, and the last admin cannot be removed.
create or replace function public.set_user_role(p_user_id uuid, p_role public.user_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_privileged() then
    raise exception 'Only an admin can change roles' using errcode = '42501';
  end if;

  if p_role <> 'admin' and exists (
    select 1 from public.profiles where id = p_user_id and role = 'admin'
  ) and (
    select count(*) from public.profiles where role = 'admin' and is_active
  ) <= 1 then
    raise exception 'The league must keep at least one admin';
  end if;

  update public.profiles set role = p_role where id = p_user_id;
  if not found then
    raise exception 'No user with id %', p_user_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Teams: one team per player per season
-- ---------------------------------------------------------------------------

create or replace function public.sync_team_rosters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    delete from public.team_rosters where team_id = old.id;
  end if;

  begin
    insert into public.team_rosters (season_id, player_id, team_id)
    values (new.season_id, new.player_1_id, new.id),
           (new.season_id, new.player_2_id, new.id);
  exception when unique_violation then
    raise exception 'A player can only be on one team per season'
      using errcode = '23505';
  end;

  return new;
end;
$$;

create trigger teams_sync_rosters
  after insert or update of season_id, player_1_id, player_2_id on public.teams
  for each row execute function public.sync_team_rosters();

-- ---------------------------------------------------------------------------
-- Matches: no team plays twice in the same week; scorecards created
-- automatically; a final match is locked
-- ---------------------------------------------------------------------------

create or replace function public.validate_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Serialise checks for this season so two admins cannot double-book a team.
  perform pg_advisory_xact_lock(hashtext('matches:' || new.season_id::text));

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

  if new.tee_id is not null and not exists (
    select 1 from public.tees t where t.id = new.tee_id and t.course_id = new.course_id
  ) then
    raise exception 'The tee does not belong to the match course';
  end if;

  if tg_op = 'UPDATE' then
    -- Course and nine can only change before any score is entered.
    if (new.course_id, new.nine) is distinct from (old.course_id, old.nine)
       and exists (
         select 1 from public.scorecards s
         where s.match_id = new.id
           and (s.team_a_gross is not null or s.team_b_gross is not null)
       ) then
      raise exception 'Scores have been entered; the course and nine can no longer change';
    end if;

    -- Strokes drive net scores, so they lock once scores exist too.
    if (new.team_a_strokes, new.team_b_strokes) is distinct from (old.team_a_strokes, old.team_b_strokes)
       and old.status = 'final' then
      raise exception 'Reopen the match before changing strokes';
    end if;
  end if;

  return new;
end;
$$;

create trigger matches_validate
  before insert or update on public.matches
  for each row execute function public.validate_match();

-- Creates the nine scorecard rows for a match.
create or replace function public.create_match_scorecards()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first smallint := case when new.nine = 'front' then 1 else 10 end;
begin
  if tg_op = 'UPDATE' then
    if (new.course_id, new.nine) is not distinct from (old.course_id, old.nine) then
      return new;
    end if;
    delete from public.scorecards where match_id = new.id;
  end if;

  insert into public.scorecards (match_id, hole_sequence, course_hole_number)
  select new.id, g, v_first + g - 1
  from generate_series(1, 9) as g;

  return new;
end;
$$;

create trigger matches_create_scorecards
  after insert or update of course_id, nine on public.matches
  for each row execute function public.create_match_scorecards();

-- ---------------------------------------------------------------------------
-- Per-hole net scoring
-- ---------------------------------------------------------------------------
-- Strokes received are spread across the nine by stroke index: every hole
-- gets floor(strokes / 9), and the hardest (strokes mod 9) holes of that nine
-- get one more. The stroke indexes come from the course's hole data, which
-- the commissioner enters from the official scorecard.

create or replace function public.strokes_on_hole(
  p_strokes smallint,
  p_course_id uuid,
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
  v_nine_first smallint := case when p_course_hole_number <= 9 then 1 else 10 end;
begin
  if p_strokes is null or p_strokes = 0 then
    return 0;
  end if;

  select count(*) into v_rank
  from public.holes h
  join public.holes this
    on this.course_id = h.course_id and this.hole_number = p_course_hole_number
  where h.course_id = p_course_id
    and h.hole_number between v_nine_first and v_nine_first + 8
    and h.stroke_index <= this.stroke_index;

  if v_rank = 0 then
    raise exception 'Hole data (par and stroke index) is missing for this course; enter it before giving strokes';
  end if;

  return (p_strokes / 9) + case when v_rank <= p_strokes % 9 then 1 else 0 end;
end;
$$;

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

  -- Who entered each score.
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
  new.team_a_net := new.team_a_gross
    - public.strokes_on_hole(v_match.team_a_strokes, v_match.course_id, new.course_hole_number);
  new.team_b_net := new.team_b_gross
    - public.strokes_on_hole(v_match.team_b_strokes, v_match.course_id, new.course_hole_number);

  new.hole_winner := case
    when new.team_a_net is null or new.team_b_net is null then null
    when new.team_a_net < new.team_b_net then 'team_a'::public.hole_result
    when new.team_b_net < new.team_a_net then 'team_b'::public.hole_result
    else 'halved'::public.hole_result
  end;

  return new;
end;
$$;

create trigger scorecards_score_hole
  before insert or update on public.scorecards
  for each row execute function public.score_hole();

-- The first score entered moves a scheduled match to in progress.
create or replace function public.mark_match_in_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.team_a_gross is not null or new.team_b_gross is not null then
    update public.matches set status = 'in_progress'
    where id = new.match_id and status = 'scheduled';
  end if;
  return new;
end;
$$;

create trigger scorecards_mark_in_progress
  after update of team_a_gross, team_b_gross on public.scorecards
  for each row execute function public.mark_match_in_progress();

-- Recalculate net scores when an admin changes a match's strokes.
create or replace function public.rescore_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.scorecards set team_a_gross = team_a_gross where match_id = new.id;
  return new;
end;
$$;

create trigger matches_rescore
  after update of team_a_strokes, team_b_strokes on public.matches
  for each row
  when ((old.team_a_strokes, old.team_b_strokes) is distinct from (new.team_a_strokes, new.team_b_strokes))
  execute function public.rescore_match();

-- A player on either team marks a completed card as submitted.
create or replace function public.submit_scorecard(p_match_id uuid)
returns public.match_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match public.matches%rowtype;
begin
  select * into v_match from public.matches where id = p_match_id for update;
  if not found then
    raise exception 'Match not found';
  end if;

  if not (public.is_privileged()
          or public.is_on_team(v_match.team_a_id)
          or public.is_on_team(v_match.team_b_id)) then
    raise exception 'Only players in this match can submit its scorecard' using errcode = '42501';
  end if;

  if v_match.status not in ('scheduled', 'in_progress') then
    raise exception 'This match is already %', v_match.status;
  end if;

  if exists (
    select 1 from public.scorecards
    where match_id = p_match_id and hole_sequence <= 9
      and (team_a_gross is null or team_b_gross is null)
  ) then
    raise exception 'Enter both teams'' scores on all 9 holes before submitting';
  end if;

  update public.matches set status = 'submitted' where id = p_match_id;
  return 'submitted';
end;
$$;

-- ---------------------------------------------------------------------------
-- Handicap history drives the player's current and previous index
-- ---------------------------------------------------------------------------

create or replace function public.refresh_player_handicap(p_player_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current numeric(3,1);
  v_previous numeric(3,1);
begin
  select handicap_index into v_current from public.handicaps
  where player_id = p_player_id
  order by effective_date desc, created_at desc limit 1;

  select handicap_index into v_previous from public.handicaps
  where player_id = p_player_id
  order by effective_date desc, created_at desc offset 1 limit 1;

  perform set_config('app.handicap_refresh', 'on', true);
  update public.players
     set current_handicap_index = v_current,
         previous_handicap_index = v_previous
   where id = p_player_id;
  perform set_config('app.handicap_refresh', 'off', true);
end;
$$;

create or replace function public.handicaps_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.refresh_player_handicap(old.player_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.refresh_player_handicap(new.player_id);
  end if;
  return null;
end;
$$;

create trigger handicaps_refresh_player
  after insert or update or delete on public.handicaps
  for each row execute function public.handicaps_changed();

create or replace function public.handicaps_set_recorder()
returns trigger
language plpgsql
as $$
begin
  if new.recorded_by is null then
    new.recorded_by := (select auth.uid());
  end if;
  return new;
end;
$$;

create trigger handicaps_recorder
  before insert on public.handicaps
  for each row execute function public.handicaps_set_recorder();

-- current/previous handicap can only be set from the handicap history.
create or replace function public.protect_player_handicap()
returns trigger
language plpgsql
as $$
begin
  if coalesce(current_setting('app.handicap_refresh', true), 'off') <> 'on' then
    if tg_op = 'INSERT' then
      new.current_handicap_index := null;
      new.previous_handicap_index := null;
    else
      new.current_handicap_index := old.current_handicap_index;
      new.previous_handicap_index := old.previous_handicap_index;
    end if;
  end if;
  return new;
end;
$$;

create trigger players_protect_handicap
  before insert or update on public.players
  for each row execute function public.protect_player_handicap();

-- ---------------------------------------------------------------------------
-- Audit trail
-- ---------------------------------------------------------------------------

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then
    return null;
  end if;

  insert into public.audit_log (table_name, row_id, action, actor_id, old_data, new_data)
  values (
    tg_table_name,
    coalesce(v_new ->> 'id', v_old ->> 'id',
             concat_ws(':', coalesce(v_new, v_old) ->> 'match_id', coalesce(v_new, v_old) ->> 'course_id',
                       coalesce(v_new, v_old) ->> 'hole_number')),
    tg_op,
    (select auth.uid()),
    v_old,
    v_new
  );
  return null;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'players', 'handicaps', 'seasons', 'courses', 'tees', 'holes',
    'teams', 'matches', 'scorecards', 'playoffs'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function public.write_audit_log()',
      t || '_audit', t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Health check (used to verify the app is connected to this database)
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
    'schema_version', '20261207210300',
    'server_time', now(),
    'tables', (
      select count(*) from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    )
  );
$$;
