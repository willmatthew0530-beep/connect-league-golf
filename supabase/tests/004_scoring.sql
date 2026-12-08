-- Database tests: scoring workflow, confirmations, corrections, standings.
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


-- Fixtures: admin, four players with accounts (two teams), a course with par 4s.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'admin@example.com'),
  ('00000000-0000-0000-0000-000000000011', 'a1@example.com'),
  ('00000000-0000-0000-0000-000000000012', 'a2@example.com'),
  ('00000000-0000-0000-0000-000000000013', 'b1@example.com'),
  ('00000000-0000-0000-0000-000000000014', 'b2@example.com'),
  ('00000000-0000-0000-0000-000000000015', 'outsider@example.com');
update public.profiles set role = 'admin', is_active = true where id = '00000000-0000-0000-0000-000000000001';

insert into public.players (id, first_name, last_name, email) values
  ('00000000-0000-0000-0000-0000000001a1', 'Al', 'One', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000001a2', 'Al', 'Two', 'a2@example.com'),
  ('00000000-0000-0000-0000-0000000001b1', 'Bo', 'One', 'b1@example.com'),
  ('00000000-0000-0000-0000-0000000001b2', 'Bo', 'Two', 'b2@example.com');

insert into public.seasons (id, name, start_date, end_date, status) values
  ('00000000-0000-0000-0000-0000000005d1', 'Score Season', '2027-05-01', '2027-09-30', 'active');
insert into public.courses (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Course One');
insert into public.holes (course_id, hole_number, par, stroke_index)
select '00000000-0000-0000-0000-0000000000c1', h, 4, h from generate_series(1, 18) h;

alter table public.teams disable trigger teams_guard_changes;
insert into public.teams (id, season_id, name, slug, player_1_id, player_2_id) values
  ('00000000-0000-0000-0000-0000000002a1', '00000000-0000-0000-0000-0000000005d1', 'Aces', 'aces',
   '00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000001a2'),
  ('00000000-0000-0000-0000-0000000002b1', '00000000-0000-0000-0000-0000000005d1', 'Birdies', 'birdies',
   '00000000-0000-0000-0000-0000000001b1', '00000000-0000-0000-0000-0000000001b2');
alter table public.teams enable trigger teams_guard_changes;

insert into public.matches (id, season_id, week_number, team_a_id, team_b_id, course_id, start_hole, match_date) values
  ('00000000-0000-0000-0000-0000000003d1', '00000000-0000-0000-0000-0000000005d1', 1,
   '00000000-0000-0000-0000-0000000002a1', '00000000-0000-0000-0000-0000000002b1',
   '00000000-0000-0000-0000-0000000000c1', 1, '2027-05-06'),
  ('00000000-0000-0000-0000-0000000003d2', '00000000-0000-0000-0000-0000000005d1', 2,
   '00000000-0000-0000-0000-0000000002a1', '00000000-0000-0000-0000-0000000002b1',
   '00000000-0000-0000-0000-0000000000c1', 10, '2027-05-13');

-- Team A enters 8 holes.
select tests.as_user('00000000-0000-0000-0000-000000000011');
update public.scorecards set team_a_gross = case when hole_sequence in (1, 2) then 3 else 4 end
  where match_id = '00000000-0000-0000-0000-0000000003d1' and hole_sequence <= 8;
select tests.fails(
  $$select public.confirm_scorecard('00000000-0000-0000-0000-0000000003d1')$$,
  'all 9 holes', 'an incomplete card cannot be confirmed');
reset role;

-- Team B enters all 9; team A finishes hole 9.
select tests.as_user('00000000-0000-0000-0000-000000000013');
update public.scorecards set team_b_gross = case when hole_sequence = 5 then 3 else 4 end
  where match_id = '00000000-0000-0000-0000-0000000003d1';
reset role;
select tests.as_user('00000000-0000-0000-0000-000000000012');
update public.scorecards set team_a_gross = 4 where match_id = '00000000-0000-0000-0000-0000000003d1' and hole_sequence = 9;
select tests.ok(public.confirm_scorecard('00000000-0000-0000-0000-0000000003d1') = 'submitted',
  'one team confirming a complete card makes it submitted, not final');
reset role;

-- A change after confirmation clears it.
select tests.as_user('00000000-0000-0000-0000-000000000013');
update public.scorecards set team_b_gross = 5 where match_id = '00000000-0000-0000-0000-0000000003d1' and hole_sequence = 9;
reset role;
select tests.ok(
  (select status = 'in_progress' and team_a_confirmed_at is null from public.matches where id = '00000000-0000-0000-0000-0000000003d1'),
  'changing a score after a confirmation clears it');
select tests.ok(
  (select count(*) = 1 from public.match_events where match_id = '00000000-0000-0000-0000-0000000003d1' and kind = 'confirmation_cleared'),
  'clearing a confirmation is recorded');

-- An outsider cannot confirm.
select tests.as_user('00000000-0000-0000-0000-000000000015');
select tests.fails($$select public.confirm_scorecard('00000000-0000-0000-0000-0000000003d1')$$,
  'Only players in this match', 'a member outside the match cannot confirm');
select tests.fails($$select public.confirm_scorecard('00000000-0000-0000-0000-0000000003d1', 'team_a')$$,
  'own team', 'a member cannot confirm for a team they are not on');
reset role;

-- Both confirm: final. A wins holes 1, 2, 9 (3), B wins 5 (1), 5 halved: 2 UP.
select tests.as_user('00000000-0000-0000-0000-000000000011');
select public.confirm_scorecard('00000000-0000-0000-0000-0000000003d1');
reset role;
select tests.as_user('00000000-0000-0000-0000-000000000014');
select tests.ok(public.confirm_scorecard('00000000-0000-0000-0000-0000000003d1') = 'final',
  'the second team confirming makes the match final');
reset role;

select tests.ok(
  (select winner_team_id = team_a_id and team_a_holes_won = 3 and team_b_holes_won = 1 and holes_halved = 5
          and result_margin = '2 UP' and team_a_points = 2 and team_b_points = 0
     from public.matches where id = '00000000-0000-0000-0000-0000000003d1'),
  'the result is calculated from the holes: 3 won, 1 lost, 5 halved, 2 UP, 2 points to 0');
select tests.ok(
  (select wins = 1 and points = 2 and holes_won = 3 and match_differential = 1 and holes_lost = 1 and matches_played = 1
     from public.standings where team_id = '00000000-0000-0000-0000-0000000002a1'),
  'standings update when a match is final');
select tests.ok(
  (select rounds_played = 1 and lowest_score = 34 and average_score = 34 and birdies = 2 and pars = 7 and wins = 1
     from public.player_statistics where player_id = '00000000-0000-0000-0000-0000000001a1'),
  'player statistics update: score 34, 2 birdies, 7 pars');

-- Final scores are locked, even for admins.
select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.ok(
  tests.affected($$update public.scorecards set team_a_gross = 2 where match_id = '00000000-0000-0000-0000-0000000003d1' and hole_sequence = 3$$) = 0,
  'players cannot change a final score');
reset role;
select tests.as_user('00000000-0000-0000-0000-000000000001');
select tests.fails(
  $$update public.scorecards set team_a_gross = 2 where match_id = '00000000-0000-0000-0000-0000000003d1' and hole_sequence = 3$$,
  'reopen', 'admins must reopen a final match before correcting it');

-- Reopen needs a reason; then corrections are logged with old and new values.
select tests.fails($$select public.reopen_match('00000000-0000-0000-0000-0000000003d1', '  ')$$,
  'reason', 'reopening needs a reason');
select public.reopen_match('00000000-0000-0000-0000-0000000003d1', 'Hole 3 was entered as 4, card shows 5');
select tests.ok(
  (select status = 'in_progress' and winner_team_id is null and result_margin is null from public.matches where id = '00000000-0000-0000-0000-0000000003d1')
  and (select wins = 0 and points = 0 from public.standings where team_id = '00000000-0000-0000-0000-0000000002a1'),
  'reopening clears the result and the standings');
update public.scorecards set team_a_gross = 5 where match_id = '00000000-0000-0000-0000-0000000003d1' and hole_sequence = 3;
select tests.ok(
  (select details ->> 'old' = '4' and details ->> 'new' = '5' and side = 'team_a'
     from public.match_events where match_id = '00000000-0000-0000-0000-0000000003d1' and kind = 'score_corrected'),
  'an admin correction is recorded with the old and new score');
select tests.ok(
  (select reason like 'Hole 3%' from public.match_events where match_id = '00000000-0000-0000-0000-0000000003d1' and kind = 'reopened'),
  'the reopen reason is recorded');
select public.admin_finalize_match('00000000-0000-0000-0000-0000000003d1');
select tests.ok(
  (select status = 'final' and result_margin = '1 UP' from public.matches where id = '00000000-0000-0000-0000-0000000003d1'),
  'an admin can finalize a corrected card: now 1 UP');
reset role;

select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.fails($$select public.admin_finalize_match('00000000-0000-0000-0000-0000000003d2')$$,
  'Only an admin', 'players cannot finalize directly');
select tests.fails($$select public.reopen_match('00000000-0000-0000-0000-0000000003d1', 'x')$$,
  'Only an admin', 'players cannot reopen a match');
reset role;

-- Opponent confirmation can be switched off; a halved match gives a point each.
select tests.as_user('00000000-0000-0000-0000-000000000001');
update public.seasons set config = jsonb_set(config, '{require_opponent_confirmation}', 'false')
  where id = '00000000-0000-0000-0000-0000000005d1';
update public.scorecards set team_a_gross = 4, team_b_gross = 4 where match_id = '00000000-0000-0000-0000-0000000003d2';
reset role;
select tests.as_user('00000000-0000-0000-0000-000000000013');
select tests.ok(public.confirm_scorecard('00000000-0000-0000-0000-0000000003d2') = 'final',
  'without required opponent confirmation, one team confirming finalizes');
reset role;
select tests.ok(
  (select winner_team_id is null and result_margin = 'All square' and team_a_points = 1 and team_b_points = 1
     from public.matches where id = '00000000-0000-0000-0000-0000000003d2'),
  'a halved match is all square with a point each');
select tests.ok(
  (select ties = 1 and wins = 1 and points = 3 and matches_played = 2 from public.standings where team_id = '00000000-0000-0000-0000-0000000002a1'),
  'standings add up across matches');

-- Handicap score differential (Rule 5.1a): 113/125 x (85 - 71.3 - 0) = 12.38 -> 12.4.
select tests.as_user('00000000-0000-0000-0000-000000000001');
insert into public.handicap_scores (player_id, played_on, course_name, adjusted_gross_score, course_rating, slope_rating, source)
values ('00000000-0000-0000-0000-0000000001a1', '2027-04-20', 'Some Course', 85, 71.3, 125, 'Golf Canada record');
reset role;
select tests.ok(
  (select score_differential = 12.4 from public.handicap_scores where player_id = '00000000-0000-0000-0000-0000000001a1'),
  'score differential follows the WHS formula');

select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.fails(
  $$insert into public.handicap_scores (player_id, played_on, course_name, adjusted_gross_score, course_rating, slope_rating, source)
    values ('00000000-0000-0000-0000-0000000001a1', '2027-04-21', 'X', 70, 70, 113, 'me')$$,
  'row-level security', 'players cannot add handicap scores');
reset role;

rollback;
