-- Database tests: awards, Player of the Week, archiving and the next season.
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


create function tests.standings() returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('team_id', tests.team(g), 'rank', g, 'team_name', 'Team ' || g) order by g) from generate_series(1, 8) g $$;
grant execute on function tests.standings() to authenticated;

-- Play the whole tournament quickly as the admin (seed 1 wins everything).
select tests.as_user('00000000-0000-0000-0000-000000000001');
select public.confirm_playoff_bracket('00000000-0000-0000-0000-0000000005d1', tests.seeds(), tests.schedule());
select tests.score('QF1', 4, 5); select public.admin_finalize_match(tests.slot('QF1'));
select tests.score('QF2', 4, 5); select public.admin_finalize_match(tests.slot('QF2'));
select tests.score('QF3', 4, 5); select public.admin_finalize_match(tests.slot('QF3'));
select tests.score('QF4', 4, 5); select public.admin_finalize_match(tests.slot('QF4'));
select tests.score('SF1', 4, 5); select public.admin_finalize_match(tests.slot('SF1'));
select tests.score('SF2', 4, 5); select public.admin_finalize_match(tests.slot('SF2'));
select tests.score('F', 4, 5); select public.admin_finalize_match(tests.slot('F'));


-- Awards and Player of the Week.
select tests.ok((select count(*) = 8 from public.award_types where is_active), 'eight default awards are configured');
insert into public.season_awards (season_id, award_type_id, player_id, method, citation)
select '00000000-0000-0000-0000-0000000005d1', id, '00000000-0000-0000-0000-000000000101', 'manual', 'Carried the team'
from public.award_types where name = 'League MVP';
select tests.ok((select award_name = 'League MVP' from public.season_awards limit 1), 'the award name is copied onto the winner');
update public.award_types set name = 'Player of the Year' where name = 'League MVP';
select tests.ok((select award_name = 'League MVP' from public.season_awards limit 1), 'renaming an award type never rewrites past winners');
select tests.fails($$insert into public.season_awards (season_id, award_type_id, team_id, method)
  select '00000000-0000-0000-0000-0000000005d1', id, tests.team(1), 'manual' from public.award_types where name = 'Lowest Handicap'$$,
  'goes to a player', 'a player award cannot go to a team');
select tests.fails($$delete from public.award_types where name = 'Player of the Year'$$, 'foreign key', 'an award type with winners cannot be deleted');
select tests.ok(tests.affected($$insert into public.player_of_week (season_id, week_number, player_id, method)
  values ('00000000-0000-0000-0000-0000000005d1', 8, '00000000-0000-0000-0000-000000000101', 'suggested')$$) = 1,
  'an admin approves a Player of the Week from that week''s matches');
select tests.fails($$insert into public.player_of_week (season_id, week_number, player_id, method)
  values ('00000000-0000-0000-0000-0000000005d1', 9, '00000000-0000-0000-0000-000000000116', 'manual')$$,
  'played a final match', 'Player of the Week must have played that week');
select tests.fails($$insert into public.player_of_week (season_id, week_number, player_id, method)
  values ('00000000-0000-0000-0000-0000000005d1', 8, '00000000-0000-0000-0000-000000000103', 'manual')$$,
  'duplicate key', 'only one Player of the Week per week');
reset role;

select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.fails($$insert into public.player_of_week (season_id, week_number, player_id, method)
  values ('00000000-0000-0000-0000-0000000005d1', 9, '00000000-0000-0000-0000-000000000101', 'manual')$$,
  'row-level security', 'players cannot approve Player of the Week');
select tests.fails($$select public.archive_season('00000000-0000-0000-0000-0000000005d1', tests.standings(), '{}'::jsonb)$$,
  'Only an admin', 'players cannot archive a season');
reset role;

-- Archiving.
select tests.as_user('00000000-0000-0000-0000-000000000001');
select tests.fails($$update public.seasons set status = 'completed' where id = '00000000-0000-0000-0000-0000000005d1'$$,
  'archiving it', 'a season is completed only by archiving it');
select tests.fails($$select public.archive_season('00000000-0000-0000-0000-0000000005d1', tests.standings(), '{}'::jsonb)$$,
  'third-place match', 'the third-place match must be final before archiving');
select tests.score('3P', 4, 5); select public.admin_finalize_match(tests.slot('3P'));
select tests.fails($$select public.archive_season('00000000-0000-0000-0000-0000000005d1', tests.standings() - 0, '{}'::jsonb)$$,
  'each of the season', 'the archived standings must cover every team');
select public.archive_season('00000000-0000-0000-0000-0000000005d1', tests.standings(), '{"teams": []}'::jsonb);
select tests.ok((select status = 'completed' from public.seasons where id = '00000000-0000-0000-0000-0000000005d1'), 'archiving completes the season');
select tests.ok(
  (select champion_team_id = tests.team(1) and runner_up_team_id = tests.team(2) and third_place_team_id = tests.team(3) and fourth_place_team_id = tests.team(4)
     from public.season_archives where season_id = '00000000-0000-0000-0000-0000000005d1'),
  'champion, runner-up, third and fourth come from the bracket');
select tests.ok((select current_rank = 3 from public.standings where team_id = tests.team(3)), 'final ranks are kept on the standings');
select tests.fails($$select public.archive_season('00000000-0000-0000-0000-0000000005d1', tests.standings(), '{}'::jsonb)$$,
  'already archived', 'a season is archived once');

-- The completed season is locked for everyone.
select tests.fails($$update public.scorecards set team_a_gross = 3 where match_id = tests.slot('F')$$, 'archived and locked', 'scorecards are locked');
select tests.fails($$update public.matches set match_date = '2027-10-01' where id = tests.slot('F')$$, 'archived and locked', 'matches are locked');
select tests.fails($$select public.reopen_match(tests.slot('F'), 'late correction')$$, 'locked', 'final results cannot be reopened');
select tests.fails($$update public.teams set name = 'Renamed' where id = tests.team(1)$$, 'archived and locked', 'teams are locked');
select tests.fails($$update public.seasons set name = 'Renamed' where id = '00000000-0000-0000-0000-0000000005d1'$$, 'cannot be changed', 'the season row is locked');
select tests.fails($$update public.seasons set status = 'active' where id = '00000000-0000-0000-0000-0000000005d1'$$, 'cannot be changed or reopened', 'a completed season cannot be reopened');
select tests.fails($$insert into public.player_rounds (player_id, played_on, course_id, start_hole, gross_score)
  values ('00000000-0000-0000-0000-000000000101', '2027-06-01', '00000000-0000-0000-0000-0000000000c1', 1, 40)$$,
  'archived and locked', 'individual rounds inside a completed season are locked');
reset role;
select tests.fails($$delete from public.playoff_seeds where season_id = '00000000-0000-0000-0000-0000000005d1'$$, 'archived and locked', 'even the database owner cannot change an archived bracket');
select tests.as_user('00000000-0000-0000-0000-000000000001');
select tests.ok(tests.affected($$update public.season_awards set citation = 'Updated' where season_id = '00000000-0000-0000-0000-0000000005d1'$$) = 1,
  'awards stay editable by admins after archiving');

-- The next season.
select tests.fails($$select public.create_next_season('00000000-0000-0000-0000-0000000005d1', '2028 Season', '2027-09-01', '2027-12-01', true)$$,
  'must start after', 'the next season starts after the last one ends');
update public.players set is_active = false where id = '00000000-0000-0000-0000-000000000116';
select tests.ok(public.create_next_season('00000000-0000-0000-0000-0000000005d1', '2028 Season', '2028-05-01', '2028-09-30', true) is not null, 'an admin creates the next season');
select tests.ok(
  (select status = 'draft' and config = (select config from public.seasons where id = '00000000-0000-0000-0000-0000000005d1') from public.seasons where name = '2028 Season')
  and (select count(*) = 7 from public.teams t join public.seasons s on s.id = t.season_id where s.name = '2028 Season'),
  'it starts as a draft with the same rules and the teams whose players are still active');
select tests.ok((select count(*) = 8 from public.teams where season_id = '00000000-0000-0000-0000-0000000005d1')
  and (select count(*) = 1 from public.season_archives), 'the archived season is untouched');
reset role;

select tests.ok((public.app_health() ->> 'schema_version') >= '20261208040000', 'health reports the history schema');

rollback;
