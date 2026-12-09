-- A smaller league: 4 teams of 2 (8 players).
--
-- * public.league_team_count() is the one place the league size lives.
-- * Publishing needs exactly 4 complete teams; a fifth is refused.
-- * The regular season can repeat the round robin (each pair meets 1 to 4
--   times); the existing rules already keep every team's match count equal.
-- * Playoffs: all 4 teams. Round 1 is the semifinals (1 v 4, 2 v 3), round 2
--   the final and the third-place match. Slots keep their names (SF1, SF2,
--   F, 3P), so advancement, undo and the season's end work as before.

create or replace function public.league_team_count()
returns integer
language sql
immutable
set search_path = ''
as $$ select 4 $$;

grant execute on function public.league_team_count() to authenticated;

alter table public.playoff_seeds drop constraint if exists playoff_seeds_seed_check;
alter table public.playoff_seeds add constraint playoff_seeds_seed_check check (seed between 1 and 4);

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
    if (select count(*) from public.teams where season_id = new.season_id) >= public.league_team_count() then
      raise exception 'A season has exactly % teams; this season already has %', public.league_team_count(), public.league_team_count();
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
    if (select count(*) from public.teams where season_id = new.id) <> public.league_team_count() then
      raise exception 'A season needs exactly % teams (% players) before it can be published', public.league_team_count(), public.league_team_count() * 2;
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

create or replace function public.playoff_create_match(p_season_id uuid, p_slot text, p_team_1 uuid, p_team_2 uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_round smallint := case when p_slot like 'SF%' then 1 else 2 end;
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

  if coalesce(array_length(p_seeds, 1), 0) <> 4
     or (select count(distinct s) from unnest(p_seeds) s) <> 4
     or (select count(*) from public.teams t where t.season_id = p_season_id and t.id = any (p_seeds)) <> 4
     or (select count(*) from public.teams t where t.season_id = p_season_id) <> 4 then
    raise exception 'Seeds must list each of the season''s 4 teams once';
  end if;

  v_prev := v_last;
  for v_round in 1..2 loop
    v_cfg := p_schedule -> v_round::text;
    if v_cfg is null or v_cfg ->> 'date' is null or v_cfg ->> 'course_id' is null
       or (v_cfg ->> 'start_hole') not in ('1', '10')
       or jsonb_array_length(coalesce(v_cfg -> 'tee_times', '[]'::jsonb)) < 2 then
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

  for i in 1..4 loop
    insert into public.playoff_seeds (season_id, seed, team_id) values (p_season_id, i, p_seeds[i]);
  end loop;

  insert into public.playoff_brackets (season_id, status, schedule, confirmed_at, confirmed_by)
  values (p_season_id, 'confirmed', p_schedule, now(), (select auth.uid()))
  on conflict (season_id) do update set status = 'confirmed', schedule = excluded.schedule,
    confirmed_at = now(), confirmed_by = (select auth.uid()), updated_at = now();

  update public.standings set current_seed = null where season_id = p_season_id;
  update public.standings s set current_seed = ps.seed, current_rank = ps.seed
  from public.playoff_seeds ps where ps.season_id = p_season_id and ps.team_id = s.team_id and s.season_id = p_season_id;

  -- Four teams: semifinals 1 v 4 and 2 v 3; the winners meet in the final.
  perform public.playoff_create_match(p_season_id, 'SF1', p_seeds[1], p_seeds[4]);
  perform public.playoff_create_match(p_season_id, 'SF2', p_seeds[2], p_seeds[3]);
  perform set_config('app.system', 'on', true);

  update public.seasons set status = 'playoffs' where id = p_season_id;

  insert into public.playoff_events (season_id, kind, details, actor_id)
  values (p_season_id, 'bracket_confirmed', jsonb_build_object('seeds', to_jsonb(p_seeds), 'schedule', p_schedule), (select auth.uid()));
  perform set_config('app.system', 'off', true);
end;
$$;

create or replace function public.app_health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'schema_version', '20261209000000',
    'server_time', now(),
    'tables', (select count(*) from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')
  );
$$;
