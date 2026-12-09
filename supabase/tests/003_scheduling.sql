-- Database tests: scheduling, nine-hole configuration and match management.
-- Rolled back at the end; fixtures only.

begin;

create schema tests;

create function tests.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok - %', msg;
end $$;

create function tests.fails(stmt text, expected text, msg text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if sqlerrm ilike '%' || expected || '%' then raise notice 'ok - %', msg; return; end if;
    raise exception 'FAIL: % (wrong error: %)', msg, sqlerrm;
  end;
  raise exception 'FAIL: % (no error raised)', msg;
end $$;

create function tests.affected(stmt text) returns integer language plpgsql as $$
declare n integer;
begin execute stmt; get diagnostics n = row_count; return n; end $$;

create function tests.as_user(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_id::text, ''), true);
  execute format('set local role %I', case when p_id is null then 'anon' else 'authenticated' end);
end $$;

grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;


-- Fixtures: an admin, a player, 16 players (8 on 4 teams), a draft season, two courses.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'admin@example.com'),
  ('00000000-0000-0000-0000-000000000021', 'player1@example.com');
update public.profiles set role = 'admin', is_active = true where id = '00000000-0000-0000-0000-000000000001';

insert into public.players (id, first_name, last_name, email)
select ('00000000-0000-0000-0000-0000000001' || lpad(g::text, 2, '0'))::uuid, 'Player', g::text, 'player' || g || '@example.com'
from generate_series(1, 16) g;

insert into public.seasons (id, name, start_date, end_date) values
  ('00000000-0000-0000-0000-0000000005c1', 'Sched Season', '2027-05-01', '2027-09-30');
insert into public.courses (id, name) values
  ('00000000-0000-0000-0000-0000000000c1', 'Course One'),
  ('00000000-0000-0000-0000-0000000000c2', 'Course Two');

select tests.as_user('00000000-0000-0000-0000-000000000001');

insert into public.teams (id, season_id, name, slug, player_1_id, player_2_id)
select ('00000000-0000-0000-0000-0000000002' || lpad(g::text, 2, '0'))::uuid,
       '00000000-0000-0000-0000-0000000005c1', 'Team ' || g, 'team-' || g,
       ('00000000-0000-0000-0000-0000000001' || lpad((g * 2 - 1)::text, 2, '0'))::uuid,
       ('00000000-0000-0000-0000-0000000001' || lpad((g * 2)::text, 2, '0'))::uuid
from generate_series(1, 4) g;

-- Course data can be saved in one statement even when stroke indexes swap.
insert into public.holes (course_id, hole_number, par, stroke_index)
select '00000000-0000-0000-0000-0000000000c1', h, 4, h from generate_series(1, 18) h;
update public.holes set stroke_index = case hole_number when 1 then 2 when 2 then 1 end
  where course_id = '00000000-0000-0000-0000-0000000000c1' and hole_number in (1, 2);
select tests.ok(
  (select stroke_index from public.holes where course_id = '00000000-0000-0000-0000-0000000000c1' and hole_number = 1) = 2,
  'two holes can swap stroke indexes in one save');

-- Nine-hole configuration.
insert into public.matches (id, season_id, week_number, team_a_id, team_b_id, course_id, start_hole, match_date, tee_time) values
  ('00000000-0000-0000-0000-0000000003a1', '00000000-0000-0000-0000-0000000005c1', 1,
   '00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000202',
   '00000000-0000-0000-0000-0000000000c1', 14, '2027-05-06', '17:00');
select tests.ok(
  (select array_agg(course_hole_number order by hole_sequence) from public.scorecards
    where match_id = '00000000-0000-0000-0000-0000000003a1') = array[14,15,16,17,18,1,2,3,4]::smallint[],
  'a custom start hole plays nine consecutive holes, wrapping from 18 to 1');
select tests.ok(
  (select nine is null from public.matches where id = '00000000-0000-0000-0000-0000000003a1'),
  'a non-standard start has no front/back label');

update public.matches set start_hole = 10 where id = '00000000-0000-0000-0000-0000000003a1';
select tests.ok(
  (select nine = 'back' from public.matches where id = '00000000-0000-0000-0000-0000000003a1')
  and (select min(course_hole_number) = 10 and max(course_hole_number) = 18 from public.scorecards
        where match_id = '00000000-0000-0000-0000-0000000003a1'),
  'changing to start on 10 rebuilds the scorecard as the back nine');

insert into public.matches (id, season_id, week_number, team_a_id, team_b_id, course_id, nine, match_date) values
  ('00000000-0000-0000-0000-0000000003a2', '00000000-0000-0000-0000-0000000005c1', 1,
   '00000000-0000-0000-0000-000000000203', '00000000-0000-0000-0000-000000000204',
   '00000000-0000-0000-0000-0000000000c1', 'front', '2027-05-06');
select tests.ok(
  (select start_hole = 1 from public.matches where id = '00000000-0000-0000-0000-0000000003a2'),
  'choosing the front nine sets start hole 1');

-- Strokes are spread over the holes actually played (start 14: holes 14-18, 1-4).
-- Stroke indexes there: 1->2, 2->1, 3, 4, 14..18 -> lowest are holes 2 then 1.
update public.matches set start_hole = 14, team_b_strokes = 2 where id = '00000000-0000-0000-0000-0000000003a1';
update public.scorecards set team_a_gross = 4, team_b_gross = 5
  where match_id = '00000000-0000-0000-0000-0000000003a1' and course_hole_number in (1, 2, 3);
select tests.ok(
  (select bool_and(case when course_hole_number in (1, 2) then team_b_net = 4 else team_b_net = 5 end)
     from public.scorecards
    where match_id = '00000000-0000-0000-0000-0000000003a1' and course_hole_number in (1, 2, 3)),
  'strokes go to the hardest holes among the nine being played');

-- Conflicts.
select tests.fails(
  $$insert into public.matches (season_id, week_number, team_a_id, team_b_id, course_id, start_hole, match_date) values
    ('00000000-0000-0000-0000-0000000005c1', 2,
     '00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000203',
     '00000000-0000-0000-0000-0000000000c2', 1, '2027-05-06')$$,
  'already has a match on', 'a team cannot play two matches on the same date');

insert into public.matches (id, season_id, week_number, team_a_id, team_b_id, course_id, start_hole, match_date, tee_time) values
  ('00000000-0000-0000-0000-0000000003a9', '00000000-0000-0000-0000-0000000005c1', 2,
   '00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000203',
   '00000000-0000-0000-0000-0000000000c1', 1, '2027-05-13', '17:00');
select tests.fails(
  $$insert into public.matches (season_id, week_number, team_a_id, team_b_id, course_id, start_hole, match_date, tee_time) values
    ('00000000-0000-0000-0000-0000000005c1', 2,
     '00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000204',
     '00000000-0000-0000-0000-0000000000c1', 1, '2027-05-13', '17:00')$$,
  'tee time', 'two matches cannot share a tee time on the same course');
delete from public.matches where id = '00000000-0000-0000-0000-0000000003a9';

-- Matchups and holes lock once scores exist.
select tests.fails(
  $$update public.matches set team_a_id = '00000000-0000-0000-0000-000000000202', team_b_id = '00000000-0000-0000-0000-000000000201' where id = '00000000-0000-0000-0000-0000000003a1'$$,
  'teams in this match can no longer change', 'the matchup locks once scores are entered');
select tests.fails(
  $$update public.matches set start_hole = 1 where id = '00000000-0000-0000-0000-0000000003a1'$$,
  'course and holes can no longer change', 'the holes lock once scores are entered');

-- Unscored matches can be edited, postponed and rescheduled.
update public.matches set team_a_id = '00000000-0000-0000-0000-000000000204', team_b_id = '00000000-0000-0000-0000-000000000203' where id = '00000000-0000-0000-0000-0000000003a2';
select tests.ok(
  (select team_a_id = '00000000-0000-0000-0000-000000000204' from public.matches where id = '00000000-0000-0000-0000-0000000003a2'),
  'an unplayed matchup can be changed');
update public.matches set status = 'postponed' where id = '00000000-0000-0000-0000-0000000003a2';
update public.matches set status = 'scheduled', match_date = '2027-05-20', tee_time = '17:10' where id = '00000000-0000-0000-0000-0000000003a2';
select tests.ok(
  (select status = 'scheduled' and match_date = '2027-05-20' from public.matches where id = '00000000-0000-0000-0000-0000000003a2'),
  'a postponed match can be rescheduled');

-- A final match keeps its history.
update public.scorecards set team_a_gross = 4, team_b_gross = 4
  where match_id = '00000000-0000-0000-0000-0000000003a1' and team_a_gross is null;
update public.matches set status = 'final', finalized_at = now() where id = '00000000-0000-0000-0000-0000000003a1';
select tests.fails(
  $$update public.matches set match_date = '2027-06-01' where id = '00000000-0000-0000-0000-0000000003a1'$$,
  'part of league history', 'a final match cannot be moved');
select tests.fails(
  $$update public.matches set status = 'cancelled' where id = '00000000-0000-0000-0000-0000000003a1'$$,
  'cannot be cancelled', 'a final match cannot be cancelled');
select tests.ok(
  tests.affected($$delete from public.matches where id = '00000000-0000-0000-0000-0000000003a1'$$) = 0,
  'a match with scores cannot be removed');
select tests.ok(
  tests.affected($$delete from public.matches where id = '00000000-0000-0000-0000-0000000003a2'$$) = 1,
  'an unplayed match can be removed before the season starts');

-- Starting the season needs a complete, balanced schedule.
update public.seasons set status = 'scheduled' where id = '00000000-0000-0000-0000-0000000005c1';
select tests.fails(
  $$update public.seasons set status = 'active' where id = '00000000-0000-0000-0000-0000000005c1'$$,
  'unbalanced', 'a season cannot start with an unbalanced schedule');

-- Teams 3 and 4 play too, so with team 1 v 2 already final every team has one match.
insert into public.matches (season_id, week_number, team_a_id, team_b_id, course_id, start_hole, match_date) values
  ('00000000-0000-0000-0000-0000000005c1', 1, '00000000-0000-0000-0000-000000000203', '00000000-0000-0000-0000-000000000204', '00000000-0000-0000-0000-0000000000c2', 1, '2027-05-06');
update public.seasons set status = 'active' where id = '00000000-0000-0000-0000-0000000005c1';
select tests.ok(
  (select status = 'active' from public.seasons where id = '00000000-0000-0000-0000-0000000005c1'),
  'a season with a balanced schedule can start');
select tests.ok(
  tests.affected($$delete from public.matches where team_a_id = '00000000-0000-0000-0000-000000000203'$$) = 0,
  'matches cannot be removed once the season has started');
reset role;

-- Players cannot change the schedule.
select tests.as_user('00000000-0000-0000-0000-000000000021');
select tests.ok(
  tests.affected($$update public.matches set match_date = '2027-07-01'$$) = 0,
  'players cannot edit the schedule');
select tests.ok(
  tests.affected($$update public.holes set par = 3$$) = 0,
  'players cannot edit course data');
reset role;

rollback;
