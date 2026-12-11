-- Database tests: notifications, preferences, privacy and social features.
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


-- Fixtures: an admin, 16 players (one with an account), 4 teams, a course.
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
from generate_series(1, 4) g;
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
create function tests.seeds() returns uuid[] language sql as $$ select array_agg(tests.team(g) order by g) from generate_series(1, 4) g $$;
create function tests.schedule() returns jsonb language sql as $$
  select jsonb_build_object(
    '1', jsonb_build_object('date', '2027-09-02', 'course_id', '00000000-0000-0000-0000-0000000000c1', 'start_hole', 1, 'tee_times', jsonb_build_array('17:00', '17:10')),
    '2', jsonb_build_object('date', '2027-09-09', 'course_id', '00000000-0000-0000-0000-0000000000c1', 'start_hole', 10, 'tee_times', jsonb_build_array('16:30', '16:40'))) $$;
grant execute on all functions in schema tests to anon, authenticated;


create function tests.count(p uuid, k text) returns integer language sql security definer as $$
  select count(*)::int from public.notifications where profile_id = p and kind = k $$;
grant execute on function tests.count(uuid, text) to authenticated;

-- Contact details are private.
select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.fails($$select email from public.players limit 1$$, 'permission denied', 'members cannot read players'' email addresses');
select tests.fails($$select email from public.profiles limit 1$$, 'permission denied', 'members cannot read account email addresses');
select tests.ok((select count(*) = 16 from public.players), 'members still read player names');
select tests.fails($$select * from public.admin_player_emails()$$, 'Only an admin', 'only admins see email addresses');
reset role;
select tests.as_user('00000000-0000-0000-0000-000000000001');
select tests.ok((select count(*) = 16 from public.admin_player_emails()), 'admins see email addresses through the admin function');

-- Playoff qualification and matchups.
select public.confirm_playoff_bracket('00000000-0000-0000-0000-0000000005d1', tests.seeds(), tests.schedule());
reset role;
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'playoff_qualification') = 1, 'each team''s players hear they qualified');
select tests.ok((select title like '%seed 1' from public.notifications where profile_id = '00000000-0000-0000-0000-000000000011' and kind = 'playoff_qualification'), 'the qualification names the seed');
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'playoff_matchup') = 1, 'players hear their semifinal matchup');

-- Schedule change.
select tests.as_user('00000000-0000-0000-0000-000000000001');
update public.matches set match_date = '2027-09-03' where id = tests.slot('SF1');
reset role;
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'schedule_change') = 1, 'a schedule change notifies the match''s players');
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'schedule_change') = 1 and tests.count('00000000-0000-0000-0000-000000000001', 'schedule_change') = 0, 'players not in the match are not told');

-- Confirmation request, then the result.
select tests.as_user('00000000-0000-0000-0000-000000000001');
select tests.score('SF1', 4, 5);
select public.confirm_scorecard(tests.slot('SF1'), 'team_b');
reset role;
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'confirmation_request') = 1, 'the other team is asked to confirm the scorecard');
select tests.as_user('00000000-0000-0000-0000-000000000001');
insert into public.notification_preferences (profile_id, kind, in_app, email) values ('00000000-0000-0000-0000-000000000001', 'result_league', true, false);
select public.admin_finalize_match(tests.slot('SF1'));
reset role;
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'result_mine') = 1, 'players get their own match result');
select tests.ok(tests.count('00000000-0000-0000-0000-000000000001', 'result_league') = 1, 'a member who opted in gets every league result');
select tests.ok((select email_status is null from public.notifications where profile_id = '00000000-0000-0000-0000-000000000011' and kind = 'result_mine'), 'results are not emailed by default');
select tests.ok((select email_status = 'pending' from public.notifications where profile_id = '00000000-0000-0000-0000-000000000011' and kind = 'confirmation_request'), 'confirmation requests are queued for email by default');

-- Preferences: off means nothing is sent.
select tests.as_user('00000000-0000-0000-0000-000000000011');
insert into public.notification_preferences (profile_id, kind, in_app, email) values ('00000000-0000-0000-0000-000000000011', 'match_comment', false, false);
select tests.fails($$insert into public.notification_preferences (profile_id, kind, in_app, email) values ('00000000-0000-0000-0000-000000000001', 'announcement', false, false)$$, 'row-level security', 'members only set their own preferences');
reset role;
select tests.as_user('00000000-0000-0000-0000-000000000001');
insert into public.match_comments (match_id, body) values (tests.slot('SF1'), 'Great match');
reset role;
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'match_comment') = 0, 'a member who turned comments off is not notified');
select tests.as_user('00000000-0000-0000-0000-000000000011');
delete from public.notification_preferences where kind = 'match_comment';
reset role;
select tests.as_user('00000000-0000-0000-0000-000000000001');
insert into public.match_comments (match_id, body) values (tests.slot('SF1'), 'Rematch next year');
reset role;
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'match_comment') = 1, 'back on the default, comments on your match notify you');

-- Inbox privacy.
select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.ok((select bool_and(profile_id = '00000000-0000-0000-0000-000000000011') from public.notifications), 'members only see their own notifications');
select tests.ok(tests.affected($$update public.notifications set read_at = now()$$) >= 5, 'members mark their notifications read');
select tests.fails($$update public.notifications set title = 'x'$$, 'permission denied', 'members cannot rewrite notifications');
select tests.fails($$insert into public.notifications (profile_id, kind, title, dedupe_key) values ('00000000-0000-0000-0000-000000000011', 'announcement', 'x', 'x')$$, 'permission denied', 'members cannot create notifications');
reset role;

-- Reminders: once per match and day.
select tests.as_user('00000000-0000-0000-0000-000000000001');
select tests.ok(public.queue_match_reminders('2027-09-02') = 1, 'the daily job finds the day''s unfinished matches');
select public.queue_match_reminders('2027-09-02');
reset role;
select tests.ok((select count(*) = 0 from public.notifications where kind = 'match_reminder' and profile_id = '00000000-0000-0000-0000-000000000011'), 'teams not playing that day get no reminder');
select tests.as_user('00000000-0000-0000-0000-000000000001');
update public.matches set match_date = '2027-09-02' where id = tests.slot('F');
select public.queue_match_reminders('2027-09-09');
select public.queue_match_reminders('2027-09-09');
reset role;
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'match_reminder') <= 1, 'running the job twice never repeats a reminder');
select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.fails($$select public.queue_match_reminders('2027-09-09')$$, 'scheduled job', 'players cannot trigger reminders');
reset role;

-- Announcements.
select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.fails($$insert into public.announcements (title, body) values ('Hi', 'Hello')$$, 'row-level security', 'players cannot post announcements');
reset role;
select tests.as_user('00000000-0000-0000-0000-000000000001');
insert into public.announcements (title, body, pinned) values ('Season dinner', 'Friday at the clubhouse.', true);
reset role;
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'announcement') = 1 and tests.count('00000000-0000-0000-0000-000000000001', 'announcement') = 0, 'members are told about a new announcement (not the author)');

-- Comments.
select tests.as_user('00000000-0000-0000-0000-000000000011');
select tests.fails($$insert into public.match_comments (match_id, author_id, body) values (tests.slot('SF2'), '00000000-0000-0000-0000-000000000001', 'Impersonating')$$, 'row-level security', 'members comment only as themselves');
insert into public.match_comments (match_id, body) values (tests.slot('SF2'), 'Good luck both');
select tests.fails($$select public.remove_match_comment((select id from public.match_comments where body = 'Great match'))$$, 'your own', 'members cannot remove other people''s comments');
select public.remove_match_comment((select id from public.match_comments where body = 'Good luck both'));
select tests.ok((select removed_at is not null from public.match_comments where body = 'Good luck both'), 'authors remove their own comments (the record is kept)');
reset role;

-- Team descriptions.
select tests.as_user('00000000-0000-0000-0000-000000000011');
select public.set_team_description(tests.team(1), 'Fairways and greens.');
select tests.ok((select description = 'Fairways and greens.' from public.teams where id = tests.team(1)), 'players describe their own team');
select tests.fails($$select public.set_team_description(tests.team(2), 'Hacked')$$, 'Only the team', 'players cannot describe other teams');

-- Photos.
select tests.fails($$select public.set_my_photo('00000000-0000-0000-0000-000000000102/x.jpg')$$, 'not in your folder', 'players set only photos in their own folder');
select tests.ok(public.set_my_photo('00000000-0000-0000-0000-000000000101/me.jpg') is null, 'players set their own profile photo');
select tests.fails($$insert into public.league_photos (path) values ('someone-else/x.jpg')$$, 'row-level security', 'league photos are uploaded to your own folder');
select tests.ok(tests.affected($$insert into public.league_photos (path, caption, match_id) values ('00000000-0000-0000-0000-000000000011' || '/shot.jpg', 'Hole 9', tests.slot('SF1'))$$) = 1, 'members share a photo on a match');

-- Clubhouse feed: text highlights and likes.
select tests.ok(tests.affected($$insert into public.league_photos (caption) values ('Chip-in on 7 to win it')$$) = 1, 'members post a text-only highlight');
select tests.fails($$insert into public.league_photos (caption) values ('   ')$$, 'league_photos_has_content', 'a post needs a photo or some words');
select tests.ok(tests.affected($$insert into public.clubhouse_likes (photo_id) select id from public.league_photos where caption = 'Chip-in on 7 to win it'$$) = 1, 'members like a post');
select tests.fails($$insert into public.clubhouse_likes (photo_id) select id from public.league_photos where caption = 'Chip-in on 7 to win it'$$, 'duplicate key', 'one like per member per post');
select tests.fails($$insert into public.clubhouse_likes (photo_id, user_id) select id, '00000000-0000-0000-0000-000000000001' from public.league_photos where caption = 'Hole 9'$$, 'row-level security', 'members cannot like on someone else''s behalf');
select tests.ok(tests.affected($$delete from public.clubhouse_likes where user_id = '00000000-0000-0000-0000-000000000011'$$) = 1, 'members take back their like');
reset role;

-- Championship.
select tests.as_user('00000000-0000-0000-0000-000000000001');
select tests.score('SF2', 4, 5); select public.admin_finalize_match(tests.slot('SF2'));
reset role;
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'weekly_recap') = 1, 'the semifinals recap goes out when the round is done');
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'playoff_matchup') = 2, 'the final matchup is announced to its teams');
select tests.as_user('00000000-0000-0000-0000-000000000001');
select tests.score('F', 4, 5); select public.admin_finalize_match(tests.slot('F'));
reset role;
select tests.ok(tests.count('00000000-0000-0000-0000-000000000011', 'championship') = 1 and tests.count('00000000-0000-0000-0000-000000000001', 'championship') = 1, 'everyone hears who won the championship');

select tests.ok((public.app_health() ->> 'schema_version') >= '20261208050000', 'health reports the notifications schema');

rollback;
