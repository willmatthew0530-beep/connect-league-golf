-- Database tests: integrity rules, scoring triggers and permissions.
-- Runs inside one transaction that is rolled back, so it leaves no data.
-- Course and hole values below are test fixtures only, not real course data.

begin;

create schema tests;

-- ---------------------------------------------------------------------------
-- Test helpers
-- ---------------------------------------------------------------------------

create function tests.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is distinct from true then
    raise exception 'FAIL: %', msg;
  end if;
  raise notice 'ok - %', msg;
end $$;

-- Runs a statement as the current role and passes only if it raises an error
-- whose message contains the expected text.
create function tests.fails(stmt text, expected text, msg text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if sqlerrm ilike '%' || expected || '%' then
      raise notice 'ok - %', msg;
      return;
    end if;
    raise exception 'FAIL: % (wrong error: %)', msg, sqlerrm;
  end;
  raise exception 'FAIL: % (no error raised)', msg;
end $$;

-- Runs an UPDATE/DELETE and returns how many rows it changed.
create function tests.affected(stmt text) returns integer language plpgsql as $$
declare n integer;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

grant execute on all functions in schema tests to anon, authenticated;
grant usage on schema tests to anon, authenticated;

create function tests.as_user(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_id::text, ''), true);
  execute format('set local role %I', case when p_id is null then 'anon' else 'authenticated' end);
end $$;

-- ---------------------------------------------------------------------------
-- Fixtures (as the database owner)
-- ---------------------------------------------------------------------------

insert into public.players (id, first_name, last_name, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'Pat',   'One',   'p1@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'Sam',   'Two',   'p2@example.com'),
  ('00000000-0000-0000-0000-0000000000a3', 'Alex',  'Three', 'p3@example.com'),
  ('00000000-0000-0000-0000-0000000000a4', 'Jo',    'Four',  'p4@example.com'),
  ('00000000-0000-0000-0000-0000000000a5', 'Chris', 'Five',  'p5@example.com');

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'admin@example.com', '{"full_name":"League Admin"}'),
  ('00000000-0000-0000-0000-000000000011', 'P1@example.com',    '{"full_name":"Pat One"}'),
  ('00000000-0000-0000-0000-000000000013', 'p3@example.com',    '{}'),
  ('00000000-0000-0000-0000-000000000099', 'outsider@example.com', '{}');

update public.profiles set role = 'admin', is_active = true where id = '00000000-0000-0000-0000-000000000001';

select tests.ok(
  (select count(*) from public.profiles) = 4,
  'a profile is created for every new account');
select tests.ok(
  (select user_id from public.players where email = 'p1@example.com') = '00000000-0000-0000-0000-000000000011',
  'a new account is linked to its player by email, ignoring case');

select tests.fails(
  $$insert into public.players (first_name, last_name, email) values ('Dup', 'Player', 'P2@EXAMPLE.com')$$,
  'players_email_key', 'duplicate players (same email) are rejected');

insert into public.seasons (id, name, start_date, end_date, status) values
  ('00000000-0000-0000-0000-0000000005a1', '2027 Season', '2027-05-01', '2027-09-30', 'active'),
  ('00000000-0000-0000-0000-0000000005a2', '2026 Season', '2026-05-01', '2026-09-30', 'scheduled');  -- a past season (completed seasons are locked; see 007)

select tests.fails(
  $$insert into public.seasons (name, start_date, end_date, status) values ('Another', '2028-05-01', '2028-09-30', 'active')$$,
  'seasons_one_running_idx', 'only one season can be running at a time');

insert into public.courses (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Test Course');
-- Fixture stroke indexes for the front nine: hole 4 is the hardest (1), hole 7 next (3).
insert into public.holes (course_id, hole_number, par, stroke_index)
select '00000000-0000-0000-0000-0000000000c1', h, 4,
       (array[9, 11, 5, 1, 15, 13, 3, 17, 7])[h]
from generate_series(1, 9) h;

-- These fixtures predate the team rules in 002; switch those checks off here.
alter table public.teams disable trigger teams_guard_changes;

insert into public.teams (id, season_id, name, slug, player_1_id, player_2_id) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000005a1', 'Fairway Kings', 'fairway-kings',
   '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000005a1', 'Bogey Boys', 'bogey-boys',
   '00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a4');

select tests.fails(
  $$insert into public.teams (season_id, name, slug, player_1_id, player_2_id) values
    ('00000000-0000-0000-0000-0000000005a1', 'Third', 'third',
     '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a5')$$,
  'only be on one team per season', 'a player cannot be on two teams in the same season');

select tests.fails(
  $$insert into public.teams (season_id, name, slug, player_1_id, player_2_id) values
    ('00000000-0000-0000-0000-0000000005a1', 'Solo', 'solo',
     '00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-0000000000a5')$$,
  'check', 'a team needs two different players');

insert into public.teams (season_id, name, slug, player_1_id, player_2_id) values
  ('00000000-0000-0000-0000-0000000005a2', 'Old Team', 'old-team',
   '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a5');
select tests.ok(true, 'the same player can be on a different team in another season');
alter table public.teams enable trigger teams_guard_changes;

insert into public.matches (id, season_id, week_number, team_a_id, team_b_id, course_id, nine, match_date) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000005a1', 1,
   '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f2',
   '00000000-0000-0000-0000-0000000000c1', 'front', '2027-05-06');

select tests.ok(
  (select count(*) from public.scorecards where match_id = '00000000-0000-0000-0000-0000000000b1') = 9,
  'nine scorecard rows are created with each match');

select tests.fails(
  $$insert into public.matches (season_id, week_number, team_a_id, team_b_id, course_id, nine, match_date) values
    ('00000000-0000-0000-0000-0000000005a1', 1,
     '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f1',
     '00000000-0000-0000-0000-0000000000c1', 'back', '2027-05-06')$$,
  'already has a match in week 1', 'a team cannot be booked twice in one week');

select tests.fails(
  $$insert into public.matches (season_id, week_number, team_a_id, team_b_id, course_id, nine, match_date) values
    ('00000000-0000-0000-0000-0000000005a2', 2,
     '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f2',
     '00000000-0000-0000-0000-0000000000c1', 'front', '2026-05-06')$$,
  'foreign key', 'a match can only use teams from its own season');

-- ---------------------------------------------------------------------------
-- Signed-out visitors
-- ---------------------------------------------------------------------------

select tests.as_user(null);
select tests.fails($$select * from public.seasons$$, 'permission denied', 'signed-out visitors cannot read league data');
select tests.ok((public.app_health() ->> 'ok')::boolean, 'signed-out visitors can call the health check');
reset role;

-- ---------------------------------------------------------------------------
-- Player entering scores
-- ---------------------------------------------------------------------------

select tests.as_user('00000000-0000-0000-0000-000000000011');  -- Pat, team A

select tests.ok((select count(*) from public.seasons) = 2, 'members can read seasons');
select tests.ok((select count(*) from public.scorecards) = 9, 'members can read scorecards');

select tests.ok(
  tests.affected($$update public.scorecards set team_a_gross = 4
    where match_id = '00000000-0000-0000-0000-0000000000b1' and hole_sequence = 1$$) = 1,
  'a player can enter their own team''s score');

select tests.fails(
  $$update public.scorecards set team_b_gross = 9
    where match_id = '00000000-0000-0000-0000-0000000000b1' and hole_sequence = 1$$,
  'own team', 'a player cannot enter the other team''s score');

-- Typed net scores and winners are ignored; checked after this block.
update public.scorecards set team_a_gross = 5, team_a_net = 1, hole_winner = 'team_a'
  where match_id = '00000000-0000-0000-0000-0000000000b1' and hole_sequence = 2;

select tests.fails($$insert into public.seasons (name, start_date, end_date) values ('Hack', '2030-01-01', '2030-02-01')$$,
  'row-level security', 'a player cannot create a season');
select tests.ok(
  tests.affected($$update public.players set first_name = 'Hacked'$$) = 0,
  'a player cannot edit players');
select tests.fails($$update public.profiles set role = 'admin', is_active = true where id = '00000000-0000-0000-0000-000000000011'$$,
  'permission denied', 'a player cannot make themselves an admin');
select tests.fails($$select public.set_user_role('00000000-0000-0000-0000-000000000011', 'admin')$$,
  'only an admin', 'a player cannot call the role function');
select tests.ok(
  tests.affected($$update public.profiles set full_name = 'Pat O.' where id = '00000000-0000-0000-0000-000000000011'$$) = 1,
  'a user can edit their own name');
select tests.ok(
  tests.affected($$update public.profiles set full_name = 'Nope' where id = '00000000-0000-0000-0000-000000000013'$$) = 0,
  'a user cannot edit someone else''s profile');
select tests.ok(tests.affected($$delete from public.matches$$) = 0, 'a player cannot delete matches');
select tests.fails($$delete from public.scorecards$$, 'permission denied', 'nobody can delete scores');
select tests.ok((select count(*) from public.audit_log) = 0, 'a player cannot read the audit log');
select tests.fails($$select public.submit_scorecard('00000000-0000-0000-0000-0000000000b1')$$,
  'all 9 holes', 'an incomplete card cannot be submitted');
reset role;

select tests.ok(
  (select team_a_net = 5 and hole_winner is null from public.scorecards
    where match_id = '00000000-0000-0000-0000-0000000000b1' and hole_sequence = 2),
  'typed net scores and winners are replaced by calculated values');
select tests.ok(
  (select status = 'in_progress' from public.matches where id = '00000000-0000-0000-0000-0000000000b1'),
  'the first score moves the match to in progress');
select tests.ok(
  (select team_a_entered_by = '00000000-0000-0000-0000-000000000011' from public.scorecards
    where match_id = '00000000-0000-0000-0000-0000000000b1' and hole_sequence = 1),
  'the scorecard records who entered each score');

select tests.as_user('00000000-0000-0000-0000-000000000013');  -- Alex, team B
update public.scorecards set team_b_gross = 5
  where match_id = '00000000-0000-0000-0000-0000000000b1' and hole_sequence = 1;
reset role;

select tests.ok(
  (select hole_winner = 'team_a' and team_a_net = 4 and team_b_net = 5 from public.scorecards
    where match_id = '00000000-0000-0000-0000-0000000000b1' and hole_sequence = 1),
  'the lower score wins the hole (gross when no strokes are given)');

select tests.as_user('00000000-0000-0000-0000-000000000099');  -- signed in, not on a team
select tests.ok(
  tests.affected($$update public.scorecards set team_a_gross = 3
    where match_id = '00000000-0000-0000-0000-0000000000b1'$$) = 0,
  'a member who is not in the match cannot enter scores');
reset role;

-- ---------------------------------------------------------------------------
-- Admin actions
-- ---------------------------------------------------------------------------

select tests.as_user('00000000-0000-0000-0000-000000000001');

-- Team B receives 2 strokes: one each on the two hardest front-nine holes (4 and 7).
update public.matches set team_b_strokes = 2 where id = '00000000-0000-0000-0000-0000000000b1';
update public.scorecards set team_a_gross = 4, team_b_gross = 5
  where match_id = '00000000-0000-0000-0000-0000000000b1' and course_hole_number in (3, 4, 7);

select tests.ok(
  (select bool_and(case when course_hole_number in (4, 7) then team_b_net = 4 and hole_winner = 'halved'
                        else team_b_net = 5 and hole_winner = 'team_a' end)
     from public.scorecards
    where match_id = '00000000-0000-0000-0000-0000000000b1' and course_hole_number in (3, 4, 7)),
  'strokes are applied to the hardest holes of the nine by stroke index');

-- 11 strokes = 1 on every hole plus 1 more on the two hardest.
update public.matches set team_b_strokes = 11 where id = '00000000-0000-0000-0000-0000000000b1';
select tests.ok(
  (select bool_and(case when course_hole_number in (4, 7) then team_b_net = 3 else team_b_net = 4 end)
     from public.scorecards
    where match_id = '00000000-0000-0000-0000-0000000000b1' and course_hole_number in (3, 4, 7)),
  'changing strokes recalculates existing net scores (more than 9 strokes)');
update public.matches set team_b_strokes = 0 where id = '00000000-0000-0000-0000-0000000000b1';

-- Handicap history.
insert into public.handicaps (player_id, handicap_index, effective_date, source) values
  ('00000000-0000-0000-0000-0000000000a1', 12.4, '2027-04-01', 'golf_canada'),
  ('00000000-0000-0000-0000-0000000000a1', 11.8, '2027-05-15', 'golf_canada');
select tests.ok(
  (select current_handicap_index = 11.8 and previous_handicap_index = 12.4
     from public.players where id = '00000000-0000-0000-0000-0000000000a1'),
  'current and previous handicap follow the handicap history');
update public.players set current_handicap_index = 2.0 where id = '00000000-0000-0000-0000-0000000000a1';
select tests.ok(
  (select current_handicap_index = 11.8 from public.players where id = '00000000-0000-0000-0000-0000000000a1'),
  'the current handicap cannot be overwritten without a history entry');
select tests.fails($$insert into public.handicaps (player_id, handicap_index, effective_date, source)
  values ('00000000-0000-0000-0000-0000000000a1', 60, '2027-06-01', 'commissioner')$$,
  'check', 'handicap indexes outside the World Handicap System range are rejected');
select tests.ok(tests.affected($$delete from public.handicaps$$) = 0, 'official handicap history cannot be deleted');
select tests.ok(
  (select recorded_by = '00000000-0000-0000-0000-000000000001' from public.handicaps limit 1),
  'each handicap entry records who added it');

select tests.ok(
  tests.affected($$delete from public.matches where id = '00000000-0000-0000-0000-0000000000b1'$$) = 0,
  'an admin cannot delete a match once the season is under way');

select tests.fails($$select public.set_user_role('00000000-0000-0000-0000-000000000001', 'player')$$,
  'at least one admin', 'the last admin cannot be removed');

select tests.ok((select count(*) from public.audit_log) > 0, 'admins can read the audit log');

-- Finalize the match: players are locked out afterwards.
update public.matches set status = 'final', finalized_at = now(), finalized_by = '00000000-0000-0000-0000-000000000001'
  where id = '00000000-0000-0000-0000-0000000000b1';
reset role;

select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.ok(
  tests.affected($$update public.scorecards set team_a_gross = 3
    where match_id = '00000000-0000-0000-0000-0000000000b1' and hole_sequence = 5$$) = 0,
  'players cannot change scores once a match is final');
reset role;

-- Deactivated accounts lose access.
select set_config('request.jwt.claim.sub', '', true);  -- back to the database owner
select public.set_user_active('00000000-0000-0000-0000-000000000011', false);
select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.ok((select count(*) from public.seasons) = 0, 'a deactivated user can no longer read league data');
select tests.ok((select count(*) from public.profiles) = 1, 'a deactivated user can still see their own profile');
reset role;

select tests.ok(
  (select count(*) from public.audit_log where table_name = 'scorecards' and action = 'UPDATE') > 0,
  'score changes are recorded in the audit log');

rollback;
