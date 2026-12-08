-- Database tests: permanent partners, 8-team seasons, player removal and
-- account activation. Rolled back at the end; fixtures only.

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

-- Fixtures: an admin, 18 players, a draft season, a course.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'admin@example.com'),
  ('00000000-0000-0000-0000-000000000021', 'player1@example.com');
update public.profiles set role = 'admin', is_active = true where id = '00000000-0000-0000-0000-000000000001';

insert into public.players (id, first_name, last_name, email)
select ('00000000-0000-0000-0000-0000000001' || lpad(g::text, 2, '0'))::uuid, 'Player', g::text, 'player' || g || '@example.com'
from generate_series(1, 18) g;

insert into public.seasons (id, name, start_date, end_date) values
  ('00000000-0000-0000-0000-0000000005b1', 'Test Season', '2027-05-01', '2027-09-30');
insert into public.courses (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Test Course');

select tests.ok(
  (select user_id = '00000000-0000-0000-0000-000000000021' from public.players where email = 'player1@example.com'),
  'an existing account is linked when its player is added with the same email');

select tests.as_user('00000000-0000-0000-0000-000000000001');

-- Eight teams from players 1-16.
insert into public.teams (id, season_id, name, slug, player_1_id, player_2_id)
select ('00000000-0000-0000-0000-0000000002' || lpad(g::text, 2, '0'))::uuid,
       '00000000-0000-0000-0000-0000000005b1', 'Team ' || g, 'team-' || g,
       ('00000000-0000-0000-0000-0000000001' || lpad((g * 2 - 1)::text, 2, '0'))::uuid,
       ('00000000-0000-0000-0000-0000000001' || lpad((g * 2)::text, 2, '0'))::uuid
from generate_series(1, 7) g;

select tests.fails(
  $$update public.seasons set status = 'scheduled' where id = '00000000-0000-0000-0000-0000000005b1'$$,
  'exactly 8 teams', 'a season cannot be published with fewer than 8 teams');

insert into public.teams (id, season_id, name, slug, player_1_id, player_2_id) values
  ('00000000-0000-0000-0000-000000000208', '00000000-0000-0000-0000-0000000005b1', 'Team 8', 'team-8',
   '00000000-0000-0000-0000-000000000115', '00000000-0000-0000-0000-000000000116');

select tests.fails(
  $$insert into public.teams (season_id, name, slug, player_1_id, player_2_id) values
    ('00000000-0000-0000-0000-0000000005b1', 'Team 9', 'team-9',
     '00000000-0000-0000-0000-000000000117', '00000000-0000-0000-0000-000000000118')$$,
  'already has 8', 'a season cannot have a ninth team');

-- While the season is a draft, partners can still be changed.
select tests.ok(
  tests.affected($$update public.teams set player_2_id = '00000000-0000-0000-0000-000000000117'
    where id = '00000000-0000-0000-0000-000000000201'$$) = 1,
  'partners can be changed while the season is a draft');
update public.teams set player_2_id = '00000000-0000-0000-0000-000000000102'
  where id = '00000000-0000-0000-0000-000000000201';

update public.seasons set status = 'scheduled' where id = '00000000-0000-0000-0000-0000000005b1';
select tests.ok(
  (select config_locked_at is not null from public.seasons where id = '00000000-0000-0000-0000-0000000005b1'),
  'publishing a season with 8 teams works and locks its configuration');

select tests.fails(
  $$update public.teams set player_2_id = '00000000-0000-0000-0000-000000000117'
    where id = '00000000-0000-0000-0000-000000000201'$$,
  'permanent', 'partners cannot change once the season is published');

select tests.ok(
  tests.affected($$update public.teams set name = 'The Renamed' where id = '00000000-0000-0000-0000-000000000201'$$) = 1,
  'a team can still be renamed after the season is published');

select tests.fails(
  $$update public.seasons set status = 'draft' where id = '00000000-0000-0000-0000-0000000005b1'$$,
  'cannot go back to draft', 'a published season cannot return to draft (which would unlock partners)');

select tests.ok(
  tests.affected($$delete from public.teams where id = '00000000-0000-0000-0000-000000000201'$$) = 0,
  'teams cannot be deleted once the season is published');

-- Player removal.
select tests.ok(
  tests.affected($$delete from public.players where id = '00000000-0000-0000-0000-000000000118'$$) = 1,
  'a player with no history can be removed');
select tests.ok(
  tests.affected($$delete from public.players where id = '00000000-0000-0000-0000-000000000103'$$) = 0,
  'a player who has been on a team cannot be deleted');

-- Activation.
select public.set_player_active('00000000-0000-0000-0000-000000000101', false);
select tests.ok(
  (select not p.is_active and not pr.is_active
     from public.players p join public.profiles pr on pr.id = p.user_id
    where p.id = '00000000-0000-0000-0000-000000000101'),
  'deactivating a player also deactivates their account');
select public.set_player_active('00000000-0000-0000-0000-000000000101', true);
select tests.ok(
  (select pr.is_active from public.players p join public.profiles pr on pr.id = p.user_id
    where p.id = '00000000-0000-0000-0000-000000000101'),
  'reactivating a player restores their account');
reset role;

select tests.as_user('00000000-0000-0000-0000-000000000021');
select tests.fails($$select public.set_player_active('00000000-0000-0000-0000-000000000103', false)$$,
  'only an admin', 'players cannot deactivate accounts');
select tests.ok(
  tests.affected($$delete from public.players where id = '00000000-0000-0000-0000-000000000117'$$) = 0,
  'players cannot remove players');
select tests.ok(
  tests.affected($$update public.teams set name = 'Hacked'$$) = 0,
  'players cannot rename teams');
reset role;

rollback;
