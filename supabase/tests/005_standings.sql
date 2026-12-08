-- Database tests: standings columns and individual rounds.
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


insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'admin@example.com'),
  ('00000000-0000-0000-0000-000000000011', 'p1@example.com');
update public.profiles set role = 'admin', is_active = true where id = '00000000-0000-0000-0000-000000000001';
insert into public.players (id, first_name, last_name, email) values
  ('00000000-0000-0000-0000-0000000001a1', 'Pat', 'One', 'p1@example.com');
insert into public.courses (id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Course One');

select tests.ok(
  (select column_default like '%net_average%' from information_schema.columns
    where table_schema = 'public' and table_name = 'seasons' and column_name = 'config'),
  'new seasons default to the league tiebreaker order');
select tests.ok(
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'standings' and column_name = 'holes_lost'),
  'standings keep holes lost');

-- An admin enters an individual round hole by hole; the gross is their total.
select tests.as_user('00000000-0000-0000-0000-000000000001');
insert into public.player_rounds (id, player_id, played_on, course_id, gross_score, hole_scores, course_handicap)
values ('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000001a1', '2027-05-06',
        '00000000-0000-0000-0000-0000000000c1', 99, '{4,5,3,4,4,5,4,3,6}', 6);
select tests.ok(
  (select gross_score = 38 and net_score = 32 from public.player_rounds where id = '00000000-0000-0000-0000-0000000009a1'),
  'the gross is the sum of the hole scores and net is gross minus course handicap');
insert into public.player_rounds (player_id, played_on, course_id, gross_score)
values ('00000000-0000-0000-0000-0000000001a1', '2027-05-13', '00000000-0000-0000-0000-0000000000c1', 41);
select tests.ok(
  (select net_score is null from public.player_rounds where gross_score = 41),
  'without a course handicap there is no net score');
select tests.fails(
  $$insert into public.player_rounds (player_id, played_on, course_id, gross_score, hole_scores)
    values ('00000000-0000-0000-0000-0000000001a1', '2027-05-20', '00000000-0000-0000-0000-0000000000c1', 40, '{4,4,4}')$$,
  'check', 'hole-by-hole scores must cover all nine holes');
reset role;

select tests.ok(
  (select count(*) = 1 from public.audit_log where table_name = 'player_rounds' and row_id = '00000000-0000-0000-0000-0000000009a1'),
  'individual rounds are audited');

-- Players can read rounds but not add them.
select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.ok((select count(*) = 2 from public.player_rounds), 'members can read individual rounds');
select tests.fails(
  $$insert into public.player_rounds (player_id, played_on, course_id, gross_score)
    values ('00000000-0000-0000-0000-0000000001a1', '2027-05-20', '00000000-0000-0000-0000-0000000000c1', 30)$$,
  'row-level security', 'players cannot add individual rounds');
select tests.ok(tests.affected($$delete from public.player_rounds$$) = 0, 'players cannot delete individual rounds');
reset role;

select tests.ok((public.app_health() ->> 'schema_version') >= '20261208020000', 'health reports the new schema version');

rollback;
