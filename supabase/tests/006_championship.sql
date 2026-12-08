-- Database tests: championship bracket, seeds, advancement, corrections.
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


-- Fixtures: an admin, 16 players (one with an account), 8 teams, a course.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'admin@example.com'),
  ('00000000-0000-0000-0000-000000000011', 'p1@example.com');
update public.profiles set role = 'admin', is_active = true where id = '00000000-0000-0000-0000-000000000001';

insert into public.players (id, first_name, last_name, email)
select ('00000000-0000-0000-0000-0000000001' || lpad(g::text, 2, '0'))::uuid, 'P', 'Player ' || g, 'p' || g || '@example.com'
from generate_series(1, 16) g;

insert into public.seasons (id, name, start_date, end_date, status) values
  ('00000000-0000-0000-0000-0000000005d1', 'Playoff Season', '2027-05-01', '2027-09-30', 'active');
insert into public.courses (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Course One');
insert into public.holes (course_id, hole_number, par, stroke_index)
select '00000000-0000-0000-0000-0000000000c1', h, 4, h from generate_series(1, 18) h;

alter table public.teams disable trigger teams_guard_changes;
insert into public.teams (id, season_id, name, slug, player_1_id, player_2_id)
select ('00000000-0000-0000-0000-0000000002' || lpad(g::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000005d1',
       'Team ' || g, 'team-' || g,
       ('00000000-0000-0000-0000-0000000001' || lpad((g * 2 - 1)::text, 2, '0'))::uuid,
       ('00000000-0000-0000-0000-0000000001' || lpad((g * 2)::text, 2, '0'))::uuid
from generate_series(1, 8) g;
alter table public.teams enable trigger teams_guard_changes;

-- One regular-season match, final on paper (cancelled keeps the fixture small).
insert into public.matches (season_id, week_number, team_a_id, team_b_id, course_id, start_hole, match_date, status) values
  ('00000000-0000-0000-0000-0000000005d1', 7, '00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000202',
   '00000000-0000-0000-0000-0000000000c1', 1, '2027-08-26', 'cancelled');

-- Helpers for this file.
create function tests.team(n integer) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000002' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.slot(s text) returns uuid language sql as $$
  select id from public.matches where season_id = '00000000-0000-0000-0000-0000000005d1' and bracket_slot = s $$;
-- Scores a whole card: a and b are each team's gross on every hole (lower wins).
create function tests.score(s text, a integer, b integer) returns void language sql as $$
  update public.scorecards set team_a_gross = a, team_b_gross = b where match_id = tests.slot(s) $$;
create function tests.seeds() returns uuid[] language sql as $$ select array_agg(tests.team(g) order by g) from generate_series(1, 8) g $$;
create function tests.schedule() returns jsonb language sql as $$
  select jsonb_build_object(
    '1', jsonb_build_object('date', '2027-09-02', 'course_id', '00000000-0000-0000-0000-0000000000c1', 'start_hole', 1, 'tee_times', jsonb_build_array('17:00', '17:10', '17:20', '17:30')),
    '2', jsonb_build_object('date', '2027-09-09', 'course_id', '00000000-0000-0000-0000-0000000000c1', 'start_hole', 10, 'tee_times', jsonb_build_array('17:00', '17:10')),
    '3', jsonb_build_object('date', '2027-09-16', 'course_id', '00000000-0000-0000-0000-0000000000c1', 'start_hole', 1, 'tee_times', jsonb_build_array('16:30', '16:40'))) $$;
grant execute on all functions in schema tests to anon, authenticated;

-- Only an admin confirms the bracket.
select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.fails($$select public.confirm_playoff_bracket('00000000-0000-0000-0000-0000000005d1', tests.seeds(), tests.schedule())$$,
  'Only an admin', 'players cannot confirm the bracket');
reset role;

select tests.as_user('00000000-0000-0000-0000-000000000001');
select tests.fails($$select public.confirm_playoff_bracket('00000000-0000-0000-0000-0000000005d1', (tests.seeds())[1:7], tests.schedule())$$,
  'each of the season', 'seeds must cover all 8 teams');
select tests.fails($$select public.confirm_playoff_bracket('00000000-0000-0000-0000-0000000005d1', tests.seeds(), tests.schedule() - '3')$$,
  'round 3', 'every round needs a schedule');
select tests.fails($$insert into public.matches (season_id, stage, week_number, playoff_round, team_a_id, team_b_id, course_id, start_hole, match_date)
  values ('00000000-0000-0000-0000-0000000005d1', 'playoff', 8, 1, tests.team(1), tests.team(8), '00000000-0000-0000-0000-0000000000c1', 1, '2027-09-02')$$,
  'created by the bracket', 'playoff matches cannot be added by hand');

select tests.fails($$update public.seasons set status = 'playoffs' where id = '00000000-0000-0000-0000-0000000005d1'$$,
  'confirming the bracket', 'the playoffs only start by confirming the bracket');
select public.confirm_playoff_bracket('00000000-0000-0000-0000-0000000005d1', tests.seeds(), tests.schedule());
select tests.ok(
  (select count(*) = 4 from public.matches where season_id = '00000000-0000-0000-0000-0000000005d1' and stage = 'playoff' and playoff_round = 1),
  'confirming creates the four quarterfinals');
select tests.ok(
  (select team_a_id = tests.team(1) and team_b_id = tests.team(8) from public.matches where id = tests.slot('QF1'))
  and (select team_a_id = tests.team(4) and team_b_id = tests.team(5) from public.matches where id = tests.slot('QF2'))
  and (select team_a_id = tests.team(2) and team_b_id = tests.team(7) from public.matches where id = tests.slot('QF3'))
  and (select team_a_id = tests.team(3) and team_b_id = tests.team(6) from public.matches where id = tests.slot('QF4')),
  'quarterfinals are 1v8, 4v5, 2v7, 3v6 with the higher seed as team A');
select tests.ok(
  (select array_agg(to_char(tee_time, 'HH24:MI') order by bracket_slot) = array['17:00', '17:30', '17:10', '17:20']
     from public.matches where season_id = '00000000-0000-0000-0000-0000000005d1' and playoff_round = 1),
  'the match with the best seed picks the first tee time');
select tests.ok(
  (select team_a_strokes = 0 and team_b_strokes = 0 from public.matches where id = tests.slot('QF1')),
  'seeds give no strokes');
select tests.ok((select status = 'playoffs' from public.seasons where id = '00000000-0000-0000-0000-0000000005d1'), 'the season moves to the playoffs');
select tests.ok((select count(*) = 8 from public.playoff_seeds where season_id = '00000000-0000-0000-0000-0000000005d1'), 'seeds are stored');
select tests.fails($$select public.confirm_playoff_bracket('00000000-0000-0000-0000-0000000005d1', tests.seeds(), tests.schedule())$$,
  'locked', 'locked seeds cannot be confirmed again');

-- Reopening the seeds before any golf clears the bracket; it can then be confirmed again.
select tests.fails($$select public.reopen_playoff_seeds('00000000-0000-0000-0000-0000000005d1', ' ')$$, 'reason', 'reopening seeds needs a reason');
select public.reopen_playoff_seeds('00000000-0000-0000-0000-0000000005d1', 'Wrong tiebreak applied');
select tests.ok(
  (select count(*) = 0 from public.matches where season_id = '00000000-0000-0000-0000-0000000005d1' and stage = 'playoff')
  and (select status = 'active' from public.seasons where id = '00000000-0000-0000-0000-0000000005d1')
  and (select status = 'reopened' from public.playoff_brackets where season_id = '00000000-0000-0000-0000-0000000005d1'),
  'reopening the seeds removes the unplayed bracket and returns the season to active');
select public.confirm_playoff_bracket('00000000-0000-0000-0000-0000000005d1', tests.seeds(), tests.schedule());

-- The bracket's teams can't be edited and its matches can't be cancelled.
select tests.fails($$update public.matches set team_b_id = tests.team(7) where id = tests.slot('QF1')$$, 'come from the bracket', 'playoff teams cannot be edited');
select tests.fails($$update public.matches set status = 'cancelled' where id = tests.slot('QF1')$$, 'not cancelled', 'playoff matches cannot be cancelled');
select tests.ok(tests.affected($$update public.matches set match_date = '2027-09-03' where id = tests.slot('QF1')$$) = 1, 'playoff matches can be rescheduled');

-- Quarterfinals: seed 1 and seed 4 win; the semifinal is created once both are known.
select tests.score('QF1', 4, 5);
select public.admin_finalize_match(tests.slot('QF1'));
select tests.ok(tests.slot('SF1') is null, 'a semifinal waits for both quarterfinals');
select tests.score('QF2', 4, 5);
select public.admin_finalize_match(tests.slot('QF2'));
select tests.ok(
  (select team_a_id = tests.team(1) and team_b_id = tests.team(4) and playoff_round = 2 and start_hole = 10 and match_date = '2027-09-09'
     from public.matches where id = tests.slot('SF1')),
  'the winners of QF1 and QF2 meet in SF1 on the semifinal schedule');
select tests.ok(
  (select advancement_status = 'eliminated' from public.playoffs where team_id = tests.team(8) and round = 1)
  and (select advancement_status = 'advanced' from public.playoffs where team_id = tests.team(1) and round = 1),
  'the loser is recorded and the winner advances');
reset role;
select public.playoff_advance(tests.slot('QF2'));
select tests.ok((select count(*) = 1 from public.matches where season_id = '00000000-0000-0000-0000-0000000005d1' and bracket_slot = 'SF1'),
  'advancing again never creates a duplicate match');

-- Correcting a quarterfinal takes back the advancement while the semifinal is unplayed.
select tests.as_user('00000000-0000-0000-0000-000000000001');
select public.reopen_match(tests.slot('QF1'), 'Hole 3 score entered wrong');
select tests.ok(tests.slot('SF1') is null
  and (select advancement_status = 'pending' from public.playoffs where team_id = tests.team(1) and round = 1),
  'reopening a quarterfinal removes the unplayed semifinal it created');
select tests.ok(
  (select count(*) >= 1 from public.playoff_events where kind = 'advancement_undone'),
  'the correction is recorded');
select tests.score('QF1', 5, 4);
select public.admin_finalize_match(tests.slot('QF1'));
select tests.ok((select team_a_id = tests.team(4) and team_b_id = tests.team(8) from public.matches where id = tests.slot('SF1')),
  'after the correction the right team advances (seed 4 is the higher seed, team A)');

select tests.score('QF3', 4, 5);
select public.admin_finalize_match(tests.slot('QF3'));
select tests.score('QF4', 5, 4);
select public.admin_finalize_match(tests.slot('QF4'));
select tests.ok(
  (select team_a_id = tests.team(2) and team_b_id = tests.team(6) from public.matches where id = tests.slot('SF2'))
  and (select to_char(tee_time, 'HH24:MI') = '17:00' from public.matches where id = tests.slot('SF2'))
  and (select to_char(tee_time, 'HH24:MI') = '17:10' from public.matches where id = tests.slot('SF1')),
  'SF2 (seed 2) takes the first semifinal tee time ahead of SF1 (seed 4)');

-- A started semifinal blocks correcting the quarterfinal before it.
select tests.score('SF1', 4, 4);
select tests.fails($$select public.reopen_match(tests.slot('QF1'), 'oops')$$, 'already started', 'a quarterfinal cannot be reopened once its semifinal has started');

-- All square: sudden death.
select tests.fails($$select public.admin_finalize_match(tests.slot('SF1'))$$, 'sudden-death', 'a playoff match cannot finish all square');
reset role;
select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.fails($$select public.add_playoff_hole(tests.slot('SF1'))$$, 'Only players in this match', 'only players in the match can add a playoff hole');
reset role;
select tests.as_user('00000000-0000-0000-0000-000000000001');
select tests.ok(public.add_playoff_hole(tests.slot('SF1')) = 10, 'an admin or player adds hole 10');
select tests.ok(
  (select course_hole_number = 10 from public.scorecards where match_id = tests.slot('SF1') and hole_sequence = 10),
  'sudden death replays the nine from its first hole (hole 10 on the back nine)');
select tests.fails($$select public.add_playoff_hole(tests.slot('SF1'))$$, 'every hole', 'the playoff hole must be scored before adding another');
update public.scorecards set team_a_gross = 5, team_b_gross = 4 where match_id = tests.slot('SF1') and hole_sequence = 10;
select public.admin_finalize_match(tests.slot('SF1'));
select tests.ok(
  (select winner_team_id = tests.team(8) and result_margin = 'Won on hole 10' and team_a_points is null from public.matches where id = tests.slot('SF1')),
  'the sudden-death winner wins the match; playoff matches carry no standings points');

select tests.score('SF2', 4, 5);
select public.admin_finalize_match(tests.slot('SF2'));
select tests.ok(
  (select team_a_id = tests.team(2) and team_b_id = tests.team(8) and match_date = '2027-09-16' from public.matches where id = tests.slot('F'))
  and (select team_a_id = tests.team(4) and team_b_id = tests.team(6) from public.matches where id = tests.slot('3P')),
  'semifinal winners play for the championship and the losers for third place');

select tests.fails($$update public.seasons set status = 'completed' where id = '00000000-0000-0000-0000-0000000005d1'$$,
  'championship', 'the season cannot be completed before the championship');
select tests.score('F', 5, 4);
select public.admin_finalize_match(tests.slot('F'));
select tests.score('3P', 4, 5);
select public.admin_finalize_match(tests.slot('3P'));
select tests.ok(
  (select advancement_status = 'champion' from public.playoffs where team_id = tests.team(8) and round = 3)
  and (select advancement_status = 'runner_up' from public.playoffs where team_id = tests.team(2) and round = 3)
  and (select advancement_status = 'third_place' from public.playoffs where team_id = tests.team(4) and round = 3)
  and (select advancement_status = 'fourth_place' from public.playoffs where team_id = tests.team(6) and round = 3),
  'champion, runner-up, third and fourth are recorded');
select tests.ok((select count(*) = 1 from public.playoff_events where kind = 'champion'), 'the championship is recorded in the playoff trail');
select tests.fails($$update public.seasons set status = 'active' where id = '00000000-0000-0000-0000-0000000005d1'$$,
  'reopen the playoff seeds', 'the season cannot slip back to active without reopening the seeds');
select tests.fails($$select public.reopen_playoff_seeds('00000000-0000-0000-0000-0000000005d1', 'try')$$,
  'scores have been entered', 'seeds cannot be reopened once playoff golf is played');
reset role;

-- Members read the bracket; nobody writes it directly.
select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.ok((select count(*) = 8 from public.playoff_seeds), 'members can read seeds');
select tests.fails($$insert into public.playoff_seeds (season_id, seed, team_id) values ('00000000-0000-0000-0000-0000000005d1', 1, tests.team(1))$$,
  'permission denied', 'seeds cannot be written directly');
reset role;

select tests.ok((public.app_health() ->> 'schema_version') >= '20261208030000', 'health reports the championship schema');

rollback;
