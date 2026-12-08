-- End-to-end: a whole season run through the real database as the real
-- users. 16 invited players sign up, the commissioner sets up 8 permanent
-- teams and the 28-match schedule, players enter and confirm their own
-- scores (one match with strokes), standings and statistics are checked
-- against hand-worked totals, the 8-team playoff is played to a champion
-- (including a sudden-death hole), and the season is archived and locked.
-- Then a security sweep. Rolled back at the end.
--
-- The designed results (holes won by team A and team B in each match) are
-- the same as in src/lib/league/season-simulation.test.ts, which checks the
-- ranking and tiebreakers worked out in the app.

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

-- True when the statement changes nothing: no rows, or refused outright.
create function tests.blocked(stmt text) returns boolean language plpgsql as $$
declare n integer;
begin
  begin
    execute stmt;
    get diagnostics n = row_count;
    return n = 0;
  exception when others then
    return true;
  end;
end $$;

create function tests.as_user(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_id::text, ''), true);
  execute format('set local role %I', case when p_id is null then 'anon' else 'authenticated' end);
end $$;

create function tests.reset() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

-- Ids: player n (1-16), the account of player n, team n (1-8).
create function tests.player(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.account(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000009' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.team(n integer) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000002' || lpad(n::text, 2, '0'))::uuid $$;
create function tests.season() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000005e1'::uuid $$;
create function tests.admin() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-000000000001'::uuid $$;
create function tests.stranger() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-000000000099'::uuid $$;
create function tests.team_no(t uuid) returns integer language sql immutable as $$ select right(t::text, 2)::integer $$;
-- The first player's account on a team (team n = players 2n-1 and 2n).
create function tests.captain(t uuid) returns uuid language sql immutable as $$ select tests.account(tests.team_no(t) * 2 - 1) $$;
create function tests.course(c text) returns uuid language sql immutable as $$
  select case c when 'EAST' then '00000000-0000-0000-0000-0000000000e1'::uuid else '00000000-0000-0000-0000-0000000000f1'::uuid end $$;
create function tests.slot(s text) returns uuid language sql as $$
  select id from public.matches where season_id = tests.season() and bracket_slot = s $$;

grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;

-- ===========================================================================
-- 1. Registration: the commissioner, 16 players, then invitations
-- ===========================================================================

insert into auth.users (id, email) values (tests.admin(), 'commissioner@example.com');
update public.profiles set role = 'admin', is_active = true where id = tests.admin();

select tests.as_user(tests.admin());
insert into public.players (id, first_name, last_name, email)
select tests.player(g), 'Player', 'No. ' || g, 'player' || g || '@example.com' from generate_series(1, 16) g;
select tests.reset();

select tests.ok((select count(*) = 16 and count(user_id) = 0 from public.players), 'the commissioner adds 16 players, none signed up yet');

-- Accepting an invitation creates the account; it links to the player by email.
insert into auth.users (id, email) select tests.account(g), 'Player' || g || '@Example.com' from generate_series(1, 16) g;
select tests.ok((select bool_and(p.user_id = tests.account(right(p.id::text, 2)::integer)) from public.players p),
  'each invited player''s account links to their player record, ignoring email case');
select tests.ok((select bool_and(is_active) from public.profiles where id in (select user_id from public.players)),
  'invited accounts are active members');

-- Someone who was never invited (if sign-ups were left on in Supabase).
insert into auth.users (id, email) values (tests.stranger(), 'stranger@example.com');
select tests.ok((select not is_active from public.profiles where id = tests.stranger()), 'an uninvited account starts switched off');

-- ===========================================================================
-- 2. Courses, season, 8 permanent teams, 28-match schedule
-- ===========================================================================

-- The schedule the app's generator produces for these 8 teams (single round
-- robin, two courses split each round, front and back nines alternating).
create table tests.plan (round integer, a integer, b integer, course text, start_hole integer, tee time, ha integer, hb integer);
grant select on tests.plan to authenticated;
insert into tests.plan values
 (1,3,6,'EAST',1,'17:00',4,2),(1,5,4,'EAST',1,'17:10',3,3),(1,1,8,'WEST',1,'17:00',5,1),(1,7,2,'WEST',1,'17:10',2,4),
 (2,2,5,'EAST',10,'17:00',4,3),(2,7,1,'EAST',10,'17:10',3,5),(2,4,3,'WEST',10,'17:00',3,2),(2,6,8,'WEST',10,'17:10',2,2),
 (3,8,4,'EAST',1,'17:00',1,4),(3,3,2,'EAST',1,'17:10',4,3),(3,5,7,'WEST',1,'17:00',4,1),(3,1,6,'WEST',1,'17:10',6,0),
 (4,7,3,'EAST',10,'17:00',4,2),(4,2,8,'EAST',10,'17:10',5,1),(4,5,1,'WEST',10,'17:00',4,3),(4,4,6,'WEST',10,'17:10',3,3),
 (5,1,4,'EAST',1,'17:00',4,2),(5,8,7,'EAST',1,'17:10',2,4),(5,6,2,'WEST',1,'17:00',1,3),(5,3,5,'WEST',1,'17:10',3,3),
 (6,7,6,'EAST',10,'17:00',2,4),(6,5,8,'EAST',10,'17:10',5,0),(6,2,4,'WEST',10,'17:00',4,2),(6,3,1,'WEST',10,'17:10',4,3),
 (7,1,2,'EAST',1,'17:00',2,2),(7,6,5,'EAST',1,'17:10',3,2),(7,8,3,'WEST',1,'17:00',1,5),(7,4,7,'WEST',1,'17:10',3,1);

select tests.as_user(tests.admin());
insert into public.courses (id, name) values (tests.course('EAST'), 'East'), (tests.course('WEST'), 'West');
-- Par 36 on every nine: 4 4 3 5 4 4 3 4 5. Stroke indexes: odd on the front, even on the back.
insert into public.holes (course_id, hole_number, par, stroke_index)
select tests.course(c), h,
       (array[4, 4, 3, 5, 4, 4, 3, 4, 5])[((h - 1) % 9) + 1],
       case c when 'EAST' then (array[7, 3, 15, 1, 11, 5, 17, 9, 13, 8, 4, 16, 2, 12, 6, 18, 10, 14])[h]
              else (array[5, 1, 13, 3, 9, 15, 7, 17, 11, 6, 2, 14, 4, 10, 16, 8, 18, 12])[h] end
from unnest(array['EAST', 'WEST']) c, generate_series(1, 18) h;

insert into public.seasons (id, name, start_date, end_date, status) values (tests.season(), '2027 Test Season', '2027-05-01', '2027-09-30', 'draft');

insert into public.teams (id, season_id, name, slug, player_1_id, player_2_id)
select tests.team(g), tests.season(), 'Team ' || g, 'team-' || g, tests.player(g * 2 - 1), tests.player(g * 2) from generate_series(1, 7) g;
select tests.fails($$update public.seasons set status = 'scheduled' where id = tests.season()$$, 'exactly 8 teams', 'a season cannot be published with 7 teams');
select tests.fails($$insert into public.teams (season_id, name, slug, player_1_id, player_2_id) values (tests.season(), 'Dup', 'dup', tests.player(1), tests.player(15))$$,
  '', 'a player cannot be on two teams in a season');
insert into public.teams (id, season_id, name, slug, player_1_id, player_2_id) values (tests.team(8), tests.season(), 'Team 8', 'team-8', tests.player(15), tests.player(16));
select tests.fails($$insert into public.teams (season_id, name, slug, player_1_id, player_2_id) values (tests.season(), 'Ninth', 'ninth', tests.player(1), tests.player(2))$$,
  '', 'a ninth team is refused');
select tests.ok((select count(*) = 16 from public.team_rosters where season_id = tests.season()), 'all 16 players are on exactly one team');

insert into public.matches (season_id, week_number, team_a_id, team_b_id, course_id, start_hole, match_date, tee_time)
select tests.season(), round, tests.team(a), tests.team(b), tests.course(course), start_hole, date '2027-05-06' + (round - 1) * 7, tee from tests.plan;

select tests.ok((select count(*) = 28 from public.matches where season_id = tests.season()), '28 regular-season matches');
select tests.ok((select bool_and(n = 4) from (select count(*) n from public.matches where season_id = tests.season() group by week_number) w),
  'four matches in each of the seven rounds');
select tests.ok((select count(distinct least(team_a_id::text, team_b_id::text) || greatest(team_a_id::text, team_b_id::text)) = 28 from public.matches where season_id = tests.season()),
  'every pair of teams meets exactly once');
select tests.ok((select count(*) = 9 * 28 from public.scorecards s join public.matches m on m.id = s.match_id where m.season_id = tests.season()),
  'every match gets a 9-hole scorecard automatically');
select tests.ok((select bool_and(course_hole_number = hole_sequence + 9) from public.scorecards s join public.matches m on m.id = s.match_id where m.season_id = tests.season() and m.start_hole = 10),
  'back-nine matches score holes 10 to 18');

update public.seasons set status = 'scheduled' where id = tests.season();
select tests.fails($$update public.teams set player_2_id = tests.player(3) where id = tests.team(1)$$, 'permanent', 'partners are permanent once the season is published');
update public.seasons set status = 'active' where id = tests.season();
select tests.reset();

-- ===========================================================================
-- 3. Scoring: players enter and confirm their own team's scores
-- ===========================================================================

-- In each designed match team A wins its first `ha` holes with a birdie,
-- team B wins the next `hb` with a birdie, and the rest are halved in par.
create function tests.play(p_match uuid, ha integer, hb integer) returns void language plpgsql as $$
declare m public.matches%rowtype;
begin
  select * into m from public.matches where id = p_match;
  perform tests.as_user(tests.captain(m.team_a_id));
  update public.scorecards s set team_a_gross = h.par - case when s.hole_sequence <= ha then 1 else 0 end
    from public.holes h where h.course_id = m.course_id and h.hole_number = s.course_hole_number and s.match_id = p_match and s.hole_sequence <= 9;
  perform tests.reset();
  perform tests.as_user(tests.captain(m.team_b_id));
  update public.scorecards s set team_b_gross = h.par - case when s.hole_sequence > ha and s.hole_sequence <= ha + hb then 1 else 0 end
    from public.holes h where h.course_id = m.course_id and h.hole_number = s.course_hole_number and s.match_id = p_match and s.hole_sequence <= 9;
  perform public.confirm_scorecard(p_match);
  perform tests.reset();
  perform tests.as_user(tests.captain(m.team_a_id));
  perform public.confirm_scorecard(p_match);
  perform tests.reset();
end $$;
grant execute on function tests.play(uuid, integer, integer) to authenticated;

create function tests.match_of(r integer, a integer) returns uuid language sql as $$
  select id from public.matches where season_id = tests.season() and week_number = r and team_a_id = tests.team(a) $$;
grant execute on function tests.match_of(integer, integer) to authenticated;

-- A player cannot enter the other team's scores, or scores in a match they're not in.
select tests.as_user(tests.account(5));  -- team 3 (team A in round 1 vs team 6)
select tests.ok(tests.blocked(format('update public.scorecards set team_b_gross = 3 where match_id = %L', tests.match_of(1, 3))),
  'a player cannot enter the other team''s scores');
select tests.ok(tests.blocked(format('update public.scorecards set team_a_gross = 3 where match_id = %L', tests.match_of(1, 5))),
  'a player cannot enter scores in another pair''s match');
select tests.ok(tests.blocked(format('update public.matches set team_a_strokes = 9 where id = %L', tests.match_of(1, 3))),
  'a player cannot give their team strokes');
select tests.ok(tests.blocked(format('update public.matches set status = ''final'', winner_team_id = %L where id = %L', tests.team(3), tests.match_of(1, 3))),
  'a player cannot declare a result');
select tests.fails(format('select public.admin_finalize_match(%L)', tests.match_of(1, 3)), 'Only an admin', 'a player cannot make a result official');
select tests.reset();

-- The handicap match: round 7, team 1 (A) v team 2 (B) on East front nine.
-- Team 2 receives 3 strokes: one on each of the three hardest holes of the
-- nine (stroke index 1, 3, 5 = holes 4, 2, 6).
select tests.as_user(tests.admin());
update public.matches set team_b_strokes = 3 where id = tests.match_of(7, 1);
select tests.reset();

select tests.play(tests.match_of(round, a), ha, hb) from tests.plan where not (round = 7 and a = 1);

select tests.as_user(tests.captain(tests.team(1)));
update public.scorecards set team_a_gross = (array[4, 4, 3, 5, 4, 4, 3, 4, 5])[hole_sequence] where match_id = tests.match_of(7, 1);
select tests.reset();
select tests.as_user(tests.captain(tests.team(2)));
update public.scorecards set team_b_gross = (array[5, 5, 3, 5, 4, 4, 4, 4, 5])[hole_sequence] where match_id = tests.match_of(7, 1);
select tests.reset();
select tests.ok(
  (select array_agg(team_b_net::integer order by hole_sequence) = array[5, 4, 3, 4, 4, 3, 4, 4, 5] from public.scorecards where match_id = tests.match_of(7, 1)),
  'strokes fall on stroke index 1, 3 and 5 (holes 4, 2 and 6) and net scores are gross minus strokes');
select tests.ok(
  (select array_agg(coalesce(hole_winner::text, '-') order by hole_sequence) = array['team_a', 'halved', 'halved', 'team_b', 'halved', 'team_b', 'team_a', 'halved', 'halved']
     from public.scorecards where match_id = tests.match_of(7, 1)),
  'the lower net score wins each hole; equal nets halve it');

select tests.as_user(tests.captain(tests.team(2)));
select tests.ok(public.confirm_scorecard(tests.match_of(7, 1)) = 'submitted', 'one team confirming does not make the result official');
select tests.reset();
select tests.as_user(tests.account(2));  -- the other player on team 1
select tests.ok(public.confirm_scorecard(tests.match_of(7, 1)) = 'final', 'the second team confirming makes it final');
select tests.reset();
select tests.ok(
  (select winner_team_id is null and team_a_holes_won = 2 and team_b_holes_won = 2 and result_margin = 'All square' and team_a_points = 1 and team_b_points = 1
     from public.matches where id = tests.match_of(7, 1)),
  'with strokes, 39 gross v 36 is a halved match (2 holes each), 1 point each');

-- Every designed result came out as planned.
select tests.ok(
  (select bool_and(m.status = 'final' and m.team_a_holes_won = p.ha and m.team_b_holes_won = p.hb
                   and m.winner_team_id is not distinct from (case when p.ha > p.hb then tests.team(p.a) when p.hb > p.ha then tests.team(p.b) end)
                   and m.team_a_points = case when p.ha > p.hb then 2 when p.ha = p.hb then 1 else 0 end
                   and m.team_b_points = case when p.hb > p.ha then 2 when p.ha = p.hb then 1 else 0 end
                   and m.result_margin = case when p.ha = p.hb then 'All square' else abs(p.ha - p.hb) || ' UP' end)
     from tests.plan p join public.matches m on m.id = tests.match_of(p.round, p.a)),
  'all 28 results: holes won, winner, margin and points (win 2, halve 1, loss 0) match the design');

-- A final result is locked for players.
select tests.as_user(tests.captain(tests.team(3)));
select tests.ok(tests.blocked(format('update public.scorecards set team_a_gross = 2 where match_id = %L', tests.match_of(1, 3))),
  'players cannot change a final scorecard');
select tests.reset();

-- ===========================================================================
-- 4. Standings and individual statistics (hand-worked totals)
-- ===========================================================================

-- team: matches, W, L, T, points, holes won, hole differential (holes won - lost; ranked in the app)
create table tests.expected (team integer, mp integer, w integer, l integer, t integer, pts numeric, hw integer, hd integer);
insert into tests.expected values
 (1, 7, 4, 2, 1, 9, 28, 12), (2, 7, 5, 1, 1, 11, 25, 10), (3, 7, 4, 2, 1, 9, 24, 5), (4, 7, 3, 2, 2, 8, 20, 2),
 (5, 7, 3, 2, 2, 8, 24, 7), (6, 7, 2, 3, 2, 6, 15, -7), (7, 7, 2, 5, 0, 4, 17, -7), (8, 7, 0, 6, 1, 1, 8, -22);
select tests.ok(
  (select bool_and(s.matches_played = e.mp and s.wins = e.w and s.losses = e.l and s.ties = e.t and s.points = e.pts
                   and s.holes_won = e.hw and s.match_differential = e.w - e.l)
     from tests.expected e join public.standings s on s.team_id = tests.team(e.team) and s.season_id = tests.season()),
  'standings table: played, wins, losses, halves, points, holes won and match differential (wins - losses) match the hand count for all 8 teams');

-- Team 8: 7 rounds, 8 birdies (holes won), every other hole a par.
-- Gross 36 - holes won each round: 35, 34, 35, 35, 34, 36, 35 = 244, average 34.86, low 34.
select tests.ok(
  (select bool_and(rounds_played = 7 and average_score = 34.86 and lowest_score = 34 and birdies = 8 and pars = 55 and wins = 0 and losses = 6 and ties = 1)
     from public.player_statistics where season_id = tests.season() and player_id in (tests.player(15), tests.player(16))),
  'both team 8 players: 7 rounds, average 34.86, low 34, 8 birdies, 55 pars, 0-6-1');
-- Team 2 in the handicap match shot 39 gross: its average includes it.
-- Team 2 holes won: 4, 4, 3, 5, 3, 4, (39 gross) -> 32, 32, 33, 31, 33, 32, 39 = 232 / 7 = 33.14.
select tests.ok(
  (select average_score = 33.14 and lowest_score = 31 and birdies = 23 from public.player_statistics where season_id = tests.season() and player_id = tests.player(3)),
  'team 2: statistics use gross scores (average 33.14, low 31, 23 birdies)');

-- ===========================================================================
-- 5. Playoffs: seeds from the standings, quarterfinals to champion
-- ===========================================================================

-- Seeds as the app ranks them (see season-simulation.test.ts):
-- 1 T2 (11), 2 T3 (9, beat T1 head to head), 3 T1 (9), 4 T5 (8, level with
-- T4 on head to head and match record; better hole differential), 5 T4, 6 T6, 7 T7, 8 T8.
create function tests.seeds() returns uuid[] language sql as $$ select array[tests.team(2), tests.team(3), tests.team(1), tests.team(5), tests.team(4), tests.team(6), tests.team(7), tests.team(8)] $$;
create function tests.pschedule() returns jsonb language sql as $$
  select jsonb_build_object(
    '1', jsonb_build_object('date', '2027-06-24', 'course_id', tests.course('EAST'), 'start_hole', 1, 'tee_times', jsonb_build_array('17:00', '17:10', '17:20', '17:30')),
    '2', jsonb_build_object('date', '2027-07-01', 'course_id', tests.course('WEST'), 'start_hole', 10, 'tee_times', jsonb_build_array('17:00', '17:10')),
    '3', jsonb_build_object('date', '2027-07-08', 'course_id', tests.course('EAST'), 'start_hole', 1, 'tee_times', jsonb_build_array('17:00', '17:10'))) $$;
-- Admin scoring for playoff matches: same pattern as tests.play.
create function tests.pscore(s text, ha integer, hb integer) returns void language sql as $$
  update public.scorecards sc set
    team_a_gross = h.par - case when sc.hole_sequence <= ha then 1 else 0 end,
    team_b_gross = h.par - case when sc.hole_sequence > ha and sc.hole_sequence <= ha + hb then 1 else 0 end
  from public.matches m join public.holes h on h.course_id = m.course_id
  where m.id = tests.slot(s) and sc.match_id = m.id and h.hole_number = sc.course_hole_number and sc.hole_sequence <= 9 $$;
grant execute on all functions in schema tests to authenticated;

select tests.as_user(tests.captain(tests.team(1)));
select tests.fails($$select public.confirm_playoff_bracket(tests.season(), tests.seeds(), tests.pschedule())$$, 'Only an admin', 'players cannot generate the bracket');
select tests.reset();

select tests.as_user(tests.admin());
select public.confirm_playoff_bracket(tests.season(), tests.seeds(), tests.pschedule());
select tests.ok(
  (select team_a_id = tests.team(2) and team_b_id = tests.team(8) from public.matches where id = tests.slot('QF1'))
  and (select team_a_id = tests.team(5) and team_b_id = tests.team(4) from public.matches where id = tests.slot('QF2'))
  and (select team_a_id = tests.team(3) and team_b_id = tests.team(7) from public.matches where id = tests.slot('QF3'))
  and (select team_a_id = tests.team(1) and team_b_id = tests.team(6) from public.matches where id = tests.slot('QF4')),
  'quarterfinals: 1 v 8 (T2-T8), 4 v 5 (T5-T4), 2 v 7 (T3-T7), 3 v 6 (T1-T6)');

select tests.pscore('QF1', 4, 1); select public.admin_finalize_match(tests.slot('QF1'));
select tests.pscore('QF3', 1, 3); select public.admin_finalize_match(tests.slot('QF3'));  -- 7 seed upsets 2
select tests.pscore('QF4', 3, 2); select public.admin_finalize_match(tests.slot('QF4'));
select tests.pscore('QF2', 2, 2);
select tests.fails($$select public.admin_finalize_match(tests.slot('QF2'))$$, 'sudden-death', 'a quarterfinal cannot end all square');
select tests.ok(public.add_playoff_hole(tests.slot('QF2')) = 10, 'sudden death adds a 10th hole');
select tests.ok((select course_hole_number = 1 from public.scorecards where match_id = tests.slot('QF2') and hole_sequence = 10), 'the playoff hole replays hole 1');
update public.scorecards set team_a_gross = 5, team_b_gross = 4 where match_id = tests.slot('QF2') and hole_sequence = 10;
select public.admin_finalize_match(tests.slot('QF2'));
select tests.ok((select winner_team_id = tests.team(4) and result_margin = 'Won on hole 10' from public.matches where id = tests.slot('QF2')),
  '5 seed T4 wins the quarterfinal on the first extra hole');

select tests.ok(
  (select team_a_id = tests.team(2) and team_b_id = tests.team(4) from public.matches where id = tests.slot('SF1'))
  and (select team_a_id = tests.team(1) and team_b_id = tests.team(7) from public.matches where id = tests.slot('SF2')),
  'semifinals: QF1 v QF2 winners (T2-T4) and QF3 v QF4 winners with the higher seed as team A (T1-T7)');
select tests.ok(
  (select array_agg(team_id order by team_id) = array[tests.team(3), tests.team(5), tests.team(6), tests.team(8)]
     from public.playoffs where season_id = tests.season() and advancement_status = 'eliminated'),
  'the four quarterfinal losers are eliminated');

select tests.pscore('SF1', 1, 2); select public.admin_finalize_match(tests.slot('SF1'));
select tests.pscore('SF2', 5, 0); select public.admin_finalize_match(tests.slot('SF2'));
select tests.ok(
  (select team_a_id = tests.team(1) and team_b_id = tests.team(4) from public.matches where id = tests.slot('F'))
  and (select team_a_id = tests.team(2) and team_b_id = tests.team(7) from public.matches where id = tests.slot('3P')),
  'final: T1 (3 seed) v T4 (5 seed); third place: T2 v T7');

select tests.pscore('F', 2, 3); select public.admin_finalize_match(tests.slot('F'));
select tests.pscore('3P', 4, 2); select public.admin_finalize_match(tests.slot('3P'));
select tests.ok(
  (select bool_and(case team_id when tests.team(4) then advancement_status = 'champion' when tests.team(1) then advancement_status = 'runner_up'
                                when tests.team(2) then advancement_status = 'third_place' when tests.team(7) then advancement_status = 'fourth_place'
                                else advancement_status = 'eliminated' end)
     from (select distinct on (team_id) team_id, advancement_status from public.playoffs where season_id = tests.season() order by team_id, round desc) p),
  'T4 champions, T1 runners-up, T2 third, T7 fourth');
select tests.ok((select points = 11 from public.standings where team_id = tests.team(2)), 'playoff results do not change regular-season standings');

-- ===========================================================================
-- 6. Archive: the season is locked permanently
-- ===========================================================================

select public.archive_season(tests.season(),
  (select jsonb_agg(jsonb_build_object('team_id', tests.team(t), 'rank', r, 'team_name', 'Team ' || t) order by r)
     from unnest(array[2, 3, 1, 5, 4, 6, 7, 8]) with ordinality as x(t, r)),
  '{"note": "test"}'::jsonb);
select tests.ok((select status = 'completed' from public.seasons where id = tests.season()), 'archiving completes the season');
select tests.fails(format('update public.scorecards set team_a_gross = 3 where match_id = %L', tests.match_of(1, 3)), 'archived', 'even an admin cannot change an archived score');
select tests.fails($$update public.teams set name = 'Renamed' where id = tests.team(1)$$, 'archived', 'or rename an archived team');
select tests.fails($$update public.seasons set status = 'active' where id = tests.season()$$, 'archived', 'or reopen the season');
select tests.reset();

-- ===========================================================================
-- 7. Security sweep
-- ===========================================================================

select tests.ok(
  not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  'row-level security is on for every table');
select tests.ok(
  not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'v')
              and has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE')),
  'signed-out visitors have no access to any table or view');
select tests.ok(
  (select array_agg(p.proname::text) = array['app_health'] from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')),
  'signed-out visitors can call only the health check');
select tests.ok(
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.prosecdef and not coalesce(array_to_string(p.proconfig, ',') like '%search_path=%', false)),
  'every privileged function pins its search path');

-- An uninvited account sees nothing and can do nothing.
select tests.as_user(tests.stranger());
select tests.ok((select count(*) = 0 from public.matches) and (select count(*) = 0 from public.players) and (select count(*) = 0 from public.teams),
  'an uninvited account reads no league data');
select tests.ok(tests.blocked(format('insert into public.match_comments (match_id, author_id, body) values (%L, %L, ''hi'')', tests.match_of(1, 3), tests.stranger())),
  'an uninvited account cannot comment');
select tests.ok(tests.blocked(format('insert into storage.objects (bucket_id, name) values (''league-photos'', %L)', tests.stranger() || '/x.jpg')),
  'an uninvited account cannot upload photos');
select tests.reset();

-- Members: private details and uploads.
select tests.as_user(tests.account(1));
select tests.fails($$select email from public.players limit 1$$, 'permission denied', 'members cannot read players'' email addresses');
select tests.fails($$select email from public.profiles limit 1$$, 'permission denied', 'members cannot read account email addresses');
select tests.fails($$select * from public.admin_player_emails()$$, 'Only an admin', 'members cannot call the admin email list');
select tests.ok((select count(*) = 0 from public.audit_log), 'members cannot read the audit log');
select tests.ok((select count(*) = 0 from public.notifications where profile_id <> tests.account(1)), 'members only see their own notifications');
select tests.ok(tests.blocked($$update public.profiles set role = 'admin' where id = tests.account(1)$$), 'members cannot make themselves admin');
select tests.fails($$select public.set_user_role(tests.account(1), 'admin')$$, 'Only an admin', 'or promote themselves through the role function');
select tests.ok(tests.blocked($$update public.players set current_handicap_index = 0 where id = tests.player(1)$$), 'members cannot change their handicap');
insert into storage.objects (bucket_id, name) values ('league-photos', tests.account(1) || '/course.jpg');
select tests.ok(true, 'members upload league photos to their own folder');
select tests.ok(tests.blocked(format('insert into storage.objects (bucket_id, name) values (''league-photos'', %L)', tests.account(2) || '/fake.jpg')),
  'but not into someone else''s folder');
insert into storage.objects (bucket_id, name) values ('player-photos', tests.player(1) || '/me.jpg');
select tests.ok(true, 'players upload their own profile photo');
select tests.ok(tests.blocked(format('insert into storage.objects (bucket_id, name) values (''player-photos'', %L)', tests.player(2) || '/me.jpg')),
  'but not another player''s');
select tests.ok(tests.blocked(format('delete from storage.objects where bucket_id = ''league-photos'' and name = %L', tests.account(1) || '/course.jpg')) = false,
  'and can remove their own league photo');
select tests.reset();

select tests.as_user(tests.account(2));
insert into storage.objects (bucket_id, name) values ('league-photos', tests.account(2) || '/mine.jpg');
select tests.reset();
select tests.as_user(tests.account(1));
select tests.ok(tests.blocked(format('delete from storage.objects where bucket_id = ''league-photos'' and name = %L', tests.account(2) || '/mine.jpg')),
  'members cannot delete other members'' photos');
select tests.reset();

-- A turned-off account loses access straight away.
select tests.as_user(tests.admin());
select public.set_user_active(tests.account(1), false);
select tests.reset();
select tests.as_user(tests.account(1));
select tests.ok((select count(*) = 0 from public.matches), 'a turned-off account reads nothing');
select tests.ok(tests.blocked(format('insert into storage.objects (bucket_id, name) values (''player-photos'', %L)', tests.player(1) || '/again.jpg')),
  'and cannot upload a profile photo');
select tests.reset();

-- The daily reminder job runs with the service key (no signed-in user).
set local role service_role;
select public.queue_match_reminders('2027-07-07') as queued \gset
reset role;
select tests.ok(:queued >= 0, 'the daily job (service key) can queue match reminders');
select tests.as_user(tests.account(3));
select tests.fails($$select public.queue_match_reminders('2027-07-07')$$, '', 'members cannot run the reminder job');
select tests.reset();

rollback;
