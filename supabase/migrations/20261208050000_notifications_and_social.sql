-- Notifications and social features.
--
-- * Notifications are created by the database when something happens (a
--   schedule change, a result, a confirmation request, the bracket, an
--   announcement, a comment, a finished week) and by a daily job (match
--   reminders). Each member chooses, per kind, whether they get it in the app
--   and by email. Email is sent by the app when an email service is set up.
-- * Social: a league announcement board (admins post), match comments
--   (members), team descriptions (the team's players or an admin), player
--   profile photos (players can now upload their own) and optional league
--   photos.
-- * Contact details stay private: members can no longer read anyone's email
--   address from players or profiles. Admins read them through
--   admin-only functions.

-- ---------------------------------------------------------------------------
-- Private contact details
-- ---------------------------------------------------------------------------

revoke select on public.players from authenticated;
grant select (id, user_id, first_name, last_name, current_handicap_index, previous_handicap_index, is_active, photo_path, invited_at, created_at, updated_at)
  on public.players to authenticated;

revoke select on public.profiles from authenticated;
grant select (id, full_name, avatar_url, role, is_active, joined_at, created_at, updated_at)
  on public.profiles to authenticated;

-- Email addresses for the admin pages.
create or replace function public.admin_player_emails()
returns table (player_id uuid, email text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can see email addresses' using errcode = '42501';
  end if;
  return query select p.id, p.email from public.players p;
end;
$$;

create or replace function public.admin_profile_emails()
returns table (profile_id uuid, email text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can see email addresses' using errcode = '42501';
  end if;
  return query select p.id, p.email from public.profiles p;
end;
$$;

grant execute on function public.admin_player_emails() to authenticated;
grant execute on function public.admin_profile_emails() to authenticated;

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------

create table public.notifications (
  id            bigint generated always as identity primary key,
  profile_id    uuid not null references public.profiles (id) on delete cascade,
  kind          text not null check (kind in (
                  'match_reminder', 'schedule_change', 'result_mine', 'result_league', 'confirmation_request',
                  'playoff_qualification', 'playoff_matchup', 'championship', 'announcement', 'match_comment', 'weekly_recap'
                )),
  title         text not null check (char_length(title) <= 160),
  body          text check (body is null or char_length(body) <= 600),
  link          text check (link is null or (link ~ '^/' and char_length(link) <= 300)),
  -- Repeats of the same event (same key) are never sent twice.
  dedupe_key    text not null check (char_length(dedupe_key) <= 200),
  in_app        boolean not null default true,
  -- null: no email wanted; pending/sent/failed/expired otherwise.
  email_status  text check (email_status is null or email_status in ('pending', 'sent', 'failed', 'expired')),
  emailed_at    timestamptz,
  read_at       timestamptz,
  created_at    timestamptz not null default now(),
  unique (profile_id, dedupe_key)
);

create index notifications_inbox_idx on public.notifications (profile_id, created_at desc) where in_app;
create index notifications_email_idx on public.notifications (created_at) where email_status = 'pending';

create table public.notification_preferences (
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in (
                'match_reminder', 'schedule_change', 'result_mine', 'result_league', 'confirmation_request',
                'playoff_qualification', 'playoff_matchup', 'championship', 'announcement', 'match_comment', 'weekly_recap'
              )),
  in_app      boolean not null,
  email       boolean not null,
  updated_at  timestamptz not null default now(),
  primary key (profile_id, kind)
);

alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, update, delete on public.notification_preferences to authenticated;

create policy "Members read their own notifications" on public.notifications
  for select to authenticated using (profile_id = (select auth.uid()));
create policy "Members mark their own notifications read" on public.notifications
  for update to authenticated using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));
create policy "Members read their own preferences" on public.notification_preferences
  for select to authenticated using (profile_id = (select auth.uid()));
create policy "Members set their own preferences" on public.notification_preferences
  for insert to authenticated with check (profile_id = (select auth.uid()));
create policy "Members change their own preferences" on public.notification_preferences
  for update to authenticated using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));
create policy "Members reset their own preferences" on public.notification_preferences
  for delete to authenticated using (profile_id = (select auth.uid()));

-- Defaults when a member hasn't chosen: (in app, email).
create or replace function public.notification_default(p_kind text, p_channel text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_kind = 'result_league' then false
    when p_channel = 'in_app' then true
    else p_kind in ('match_reminder', 'schedule_change', 'confirmation_request', 'playoff_qualification', 'playoff_matchup', 'championship', 'announcement')
  end;
$$;

-- Sends one notification to each active member in p_profiles, following
-- their preferences. Members who turned both channels off get nothing.
create or replace function public.notify(
  p_kind text, p_profiles uuid[], p_title text, p_body text, p_link text, p_dedupe text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (profile_id, kind, title, body, link, dedupe_key, in_app, email_status)
  select pr.id, p_kind, left(p_title, 160), left(p_body, 600), p_link, left(p_dedupe, 200),
         coalesce(np.in_app, public.notification_default(p_kind, 'in_app')),
         case when coalesce(np.email, public.notification_default(p_kind, 'email')) then 'pending' end
  from public.profiles pr
  left join public.notification_preferences np on np.profile_id = pr.id and np.kind = p_kind
  where pr.id = any(p_profiles) and pr.is_active
    and (coalesce(np.in_app, public.notification_default(p_kind, 'in_app')) or coalesce(np.email, public.notification_default(p_kind, 'email')))
  on conflict (profile_id, dedupe_key) do nothing;
end;
$$;

-- Accounts of the players on a team (players without an account are skipped).
create or replace function public.team_profiles(p_team_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(p.user_id), '{}') from public.team_rosters r
  join public.players p on p.id = r.player_id
  where r.team_id = p_team_id and p.user_id is not null and p.is_active;
$$;

create or replace function public.member_profiles()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(id), '{}') from public.profiles where is_active;
$$;

create or replace function public.match_label(p_match public.matches)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case p_match.bracket_slot
    when 'F' then 'Championship'
    when '3P' then 'Third-place match'
    when 'SF1' then 'Semifinal' when 'SF2' then 'Semifinal'
    when 'QF1' then 'Quarterfinal' when 'QF2' then 'Quarterfinal' when 'QF3' then 'Quarterfinal' when 'QF4' then 'Quarterfinal'
    else 'Week ' || p_match.week_number end
  || ': ' || (select name from public.teams where id = p_match.team_a_id)
  || ' vs ' || (select name from public.teams where id = p_match.team_b_id);
$$;

create or replace function public.when_label(p_date date, p_time time)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(to_char(p_date, 'FMDay, FMMonth FMDD')) || coalesce(' at ' || ltrim(to_char(p_time, 'HH12:MI AM'), '0'), '');
$$;

-- Notifications for match changes, confirmations, results and finished weeks.
create or replace function public.notify_match_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_system boolean := coalesce(current_setting('app.system', true), '') = 'on';
  v_players uuid[];
  v_others uuid[];
  v_label text := public.match_label(new);
  v_winner text;
  v_link text := '/matches/' || new.id;
  v_last_regular smallint;
begin
  v_players := public.team_profiles(new.team_a_id) || public.team_profiles(new.team_b_id);

  -- Schedule changes (not the bracket's own tee-time assignments).
  if not v_system and old.status not in ('final', 'cancelled') and (
       new.match_date is distinct from old.match_date or new.tee_time is distinct from old.tee_time
    or new.course_id is distinct from old.course_id or new.start_hole is distinct from old.start_hole
    or (new.status in ('postponed', 'cancelled') and new.status is distinct from old.status)
    or (old.status = 'postponed' and new.status = 'scheduled')
  ) then
    perform public.notify('schedule_change', v_players,
      case when new.status = 'postponed' then 'Postponed: ' || v_label
           when new.status = 'cancelled' then 'Cancelled: ' || v_label
           else 'Schedule change: ' || v_label end,
      case when new.status in ('postponed', 'cancelled') then 'This match won''t be played as scheduled. Check the schedule for updates.'
           else 'Now ' || public.when_label(new.match_date, new.tee_time) || ' at ' || (select name from public.courses where id = new.course_id) || '.' end,
      v_link,
      'schedule:' || new.id || ':' || new.updated_at);
  end if;

  -- One team confirmed: ask the other team to confirm (when the season asks for it).
  if new.status = 'submitted' and coalesce((select (config ->> 'require_opponent_confirmation')::boolean from public.seasons where id = new.season_id), true) then
    if old.team_a_confirmed_at is null and new.team_a_confirmed_at is not null and new.team_b_confirmed_at is null then
      perform public.notify('confirmation_request', public.team_profiles(new.team_b_id),
        'Confirm the scorecard: ' || v_label, (select name from public.teams where id = new.team_a_id) || ' confirmed the scores. Check them and confirm, or ask the commissioner to fix a mistake.',
        v_link, 'confirm:' || new.id || ':' || new.team_a_confirmed_at);
    end if;
    if old.team_b_confirmed_at is null and new.team_b_confirmed_at is not null and new.team_a_confirmed_at is null then
      perform public.notify('confirmation_request', public.team_profiles(new.team_a_id),
        'Confirm the scorecard: ' || v_label, (select name from public.teams where id = new.team_b_id) || ' confirmed the scores. Check them and confirm, or ask the commissioner to fix a mistake.',
        v_link, 'confirm:' || new.id || ':' || new.team_b_confirmed_at);
    end if;
  end if;

  -- Results.
  if new.status = 'final' and old.status is distinct from 'final' then
    v_winner := (select name from public.teams where id = new.winner_team_id);
    perform public.notify('result_mine', v_players,
      'Final: ' || v_label,
      coalesce(v_winner || ' won ' || coalesce(new.result_margin, ''), 'Halved') || '.',
      v_link, 'result:' || new.id || ':' || new.finalized_at);
    select coalesce(array_agg(x), '{}') into v_others from unnest(public.member_profiles()) x where not (x = any(v_players));
    perform public.notify('result_league', v_others,
      'Final: ' || v_label,
      coalesce(v_winner || ' won ' || coalesce(new.result_margin, ''), 'Halved') || '.',
      v_link, 'result:' || new.id || ':' || new.finalized_at);

    if new.bracket_slot = 'F' and new.winner_team_id is not null then
      perform public.notify('championship', public.member_profiles(),
        v_winner || ' are the champions',
        v_winner || ' won the championship ' || coalesce(new.result_margin, '') || ' over ' ||
          (select name from public.teams where id = case when new.winner_team_id = new.team_a_id then new.team_b_id else new.team_a_id end) || '.',
        '/playoffs', 'champion:' || new.season_id || ':' || new.id || ':' || new.finalized_at);
    end if;

    -- The last match of a regular-season week: the weekly recap is ready.
    if new.stage = 'regular' and not exists (
      select 1 from public.matches m
      where m.season_id = new.season_id and m.week_number = new.week_number and m.id <> new.id
        and m.status in ('scheduled', 'in_progress', 'submitted')
    ) then
      perform public.notify('weekly_recap', public.member_profiles(),
        'Week ' || new.week_number || ' recap',
        'Results, the biggest upset, standings movement and next week''s matchups.',
        '/clubhouse/recap?season=' || new.season_id || '&week=' || new.week_number,
        'recap:' || new.season_id || ':' || new.week_number);
    end if;
    if new.stage = 'playoff' then
      select max(week_number) into v_last_regular from public.matches where season_id = new.season_id and stage = 'regular';
      if not exists (
        select 1 from public.matches m
        where m.season_id = new.season_id and m.playoff_round = new.playoff_round and m.id <> new.id and m.status <> 'final'
      ) then
        perform public.notify('weekly_recap', public.member_profiles(),
          case new.playoff_round when 1 then 'Quarterfinals' when 2 then 'Semifinals' else 'Finals' end || ' recap',
          'Every playoff result and what comes next.',
          '/clubhouse/recap?season=' || new.season_id || '&week=' || new.week_number,
          'recap:' || new.season_id || ':' || new.week_number);
      end if;
    end if;
  end if;
  return null;
end;
$$;

create trigger matches_notify
  after update on public.matches
  for each row execute function public.notify_match_update();

-- A playoff match is created: tell both teams who and when.
create or replace function public.notify_playoff_matchup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stage = 'playoff' and new.bracket_slot is not null then
    perform public.notify('playoff_matchup', public.team_profiles(new.team_a_id) || public.team_profiles(new.team_b_id),
      public.match_label(new),
      'Seed ' || coalesce(public.playoff_seed_of(new.season_id, new.team_a_id)::text, '?') || ' vs seed ' ||
        coalesce(public.playoff_seed_of(new.season_id, new.team_b_id)::text, '?') || ', ' ||
        public.when_label(new.match_date, null) || ' at ' || (select name from public.courses where id = new.course_id) ||
        '. The higher seed is the home team and picks tee times first.',
      '/matches/' || new.id, 'matchup:' || new.id);
  end if;
  return null;
end;
$$;

create trigger matches_notify_matchup
  after insert on public.matches
  for each row execute function public.notify_playoff_matchup();

-- The bracket is confirmed: every team has qualified.
create or replace function public.notify_playoff_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if new.kind = 'bracket_confirmed' then
    for r in select s.seed, s.team_id, t.name from public.playoff_seeds s join public.teams t on t.id = s.team_id where s.season_id = new.season_id loop
      perform public.notify('playoff_qualification', public.team_profiles(r.team_id),
        r.name || ' qualified as seed ' || r.seed,
        'The championship bracket is set. All eight teams qualify; seeds come from the final regular-season standings.',
        '/playoffs', 'qualified:' || new.season_id || ':' || new.id || ':' || r.team_id);
    end loop;
  end if;
  return null;
end;
$$;

create trigger playoff_events_notify
  after insert on public.playoff_events
  for each row execute function public.notify_playoff_event();

-- Daily job: remind players about tomorrow's matches. Run by the app's
-- scheduled job with the secret key; safe to run more than once.
create or replace function public.queue_match_reminders(p_date date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  n integer := 0;
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    raise exception 'Only the scheduled job or an admin can send reminders' using errcode = '42501';
  end if;
  for m in select * from public.matches where match_date = p_date and status in ('scheduled', 'in_progress') loop
    perform public.notify('match_reminder', public.team_profiles(m.team_a_id) || public.team_profiles(m.team_b_id),
      'Tomorrow: ' || public.match_label(m),
      public.when_label(m.match_date, m.tee_time) || ' at ' || (select name from public.courses where id = m.course_id) ||
        ', starting on hole ' || m.start_hole || '.',
      '/matches/' || m.id, 'reminder:' || m.id || ':' || m.match_date);
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.notify(text, uuid[], text, text, text, text) from public, anon, authenticated;
revoke all on function public.team_profiles(uuid) from public, anon, authenticated;
revoke all on function public.member_profiles() from public, anon, authenticated;
revoke all on function public.queue_match_reminders(date) from public, anon;
grant execute on function public.queue_match_reminders(date) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Announcements
-- ---------------------------------------------------------------------------

create table public.announcements (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 120),
  body        text not null check (char_length(body) between 1 and 4000),
  pinned      boolean not null default false,
  author_id   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index announcements_recent_idx on public.announcements (pinned desc, created_at desc);
create trigger announcements_updated_at before update on public.announcements for each row execute function public.set_updated_at();
create trigger announcements_audit after insert or update or delete on public.announcements for each row execute function public.write_audit_log();

alter table public.announcements enable row level security;
grant select, insert, update, delete on public.announcements to authenticated;
create policy "Members read announcements" on public.announcements for select to authenticated using ((select public.is_member()));
create policy "Admins post announcements" on public.announcements for insert to authenticated with check ((select public.is_admin()));
create policy "Admins edit announcements" on public.announcements for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins remove announcements" on public.announcements for delete to authenticated using ((select public.is_admin()));

create or replace function public.notify_announcement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_to uuid[];
begin
  select coalesce(array_agg(x), '{}') into v_to from unnest(public.member_profiles()) x where x is distinct from new.author_id;
  perform public.notify('announcement', v_to, new.title, left(new.body, 280), '/clubhouse#a-' || new.id, 'announcement:' || new.id);
  return null;
end;
$$;

create trigger announcements_notify after insert on public.announcements for each row execute function public.notify_announcement();

-- ---------------------------------------------------------------------------
-- Match comments
-- ---------------------------------------------------------------------------

create table public.match_comments (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid not null references public.matches (id) on delete cascade,
  author_id   uuid not null references public.profiles (id) on delete restrict default auth.uid(),
  body        text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at  timestamptz not null default now(),
  edited_at   timestamptz,
  removed_at  timestamptz,
  removed_by  uuid references public.profiles (id) on delete set null
);

create index match_comments_match_idx on public.match_comments (match_id, created_at);
create trigger match_comments_audit after insert or update or delete on public.match_comments for each row execute function public.write_audit_log();

alter table public.match_comments enable row level security;
grant select, insert on public.match_comments to authenticated;
grant update (body, edited_at) on public.match_comments to authenticated;
create policy "Members read match comments" on public.match_comments for select to authenticated using ((select public.is_member()));
create policy "Members comment as themselves" on public.match_comments for insert to authenticated
  with check ((select public.is_member()) and author_id = (select auth.uid()) and removed_at is null);
create policy "Authors edit their comments" on public.match_comments for update to authenticated
  using (author_id = (select auth.uid()) and removed_at is null) with check (author_id = (select auth.uid()));

-- Authors and admins remove a comment; the row is kept, the text is hidden.
create or replace function public.remove_match_comment(p_comment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.match_comments set removed_at = now(), removed_by = (select auth.uid())
  where id = p_comment_id and removed_at is null and (author_id = (select auth.uid()) or public.is_admin());
  if not found then
    raise exception 'You can only remove your own comments' using errcode = '42501';
  end if;
end;
$$;
grant execute on function public.remove_match_comment(uuid) to authenticated;

create or replace function public.notify_match_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  v_to uuid[];
  v_name text;
begin
  select * into m from public.matches where id = new.match_id;
  select coalesce(array_agg(x), '{}') into v_to
  from unnest(public.team_profiles(m.team_a_id) || public.team_profiles(m.team_b_id)) x where x <> new.author_id;
  select coalesce(nullif(p.first_name || ' ' || p.last_name, ' '), nullif(pr.full_name, ''), 'A member') into v_name
  from public.profiles pr left join public.players p on p.user_id = pr.id where pr.id = new.author_id;
  perform public.notify('match_comment', v_to, v_name || ' commented on ' || public.match_label(m), left(new.body, 280),
    '/matches/' || m.id || '#comments', 'comment:' || new.id);
  return null;
end;
$$;

create trigger match_comments_notify after insert on public.match_comments for each row execute function public.notify_match_comment();

-- ---------------------------------------------------------------------------
-- Team descriptions
-- ---------------------------------------------------------------------------

alter table public.teams add column description text check (description is null or char_length(description) <= 500);

create or replace function public.set_team_description(p_team_id uuid, p_description text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.is_admin() or public.is_on_team(p_team_id)) then
    raise exception 'Only the team''s players or an admin can edit the description' using errcode = '42501';
  end if;
  update public.teams set description = nullif(btrim(p_description), '') where id = p_team_id;
  if not found then raise exception 'Team not found'; end if;
end;
$$;
grant execute on function public.set_team_description(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Photos
-- ---------------------------------------------------------------------------

-- A player sets their own profile photo (uploaded to player-photos/<player id>/...).
create or replace function public.set_my_photo(p_path text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player uuid := public.current_player_id();
  v_old text;
begin
  if v_player is null then
    raise exception 'Only players can set a profile photo' using errcode = '42501';
  end if;
  if p_path is not null and (p_path not like v_player::text || '/%' or char_length(p_path) > 300) then
    raise exception 'That photo is not in your folder';
  end if;
  select photo_path into v_old from public.players where id = v_player;
  update public.players set photo_path = p_path where id = v_player;
  return v_old;
end;
$$;
grant execute on function public.set_my_photo(text) to authenticated;

create table public.league_photos (
  id           uuid primary key default gen_random_uuid(),
  uploader_id  uuid not null references public.profiles (id) on delete restrict default auth.uid(),
  match_id     uuid references public.matches (id) on delete set null,
  path         text not null unique check (char_length(path) <= 300),
  caption      text check (caption is null or char_length(caption) <= 200),
  created_at   timestamptz not null default now()
);

create index league_photos_recent_idx on public.league_photos (created_at desc);
create index league_photos_match_idx on public.league_photos (match_id);
create trigger league_photos_audit after insert or update or delete on public.league_photos for each row execute function public.write_audit_log();

alter table public.league_photos enable row level security;
grant select, insert, delete on public.league_photos to authenticated;
create policy "Members see league photos" on public.league_photos for select to authenticated using ((select public.is_member()));
create policy "Members share photos as themselves" on public.league_photos for insert to authenticated
  with check ((select public.is_member()) and uploader_id = (select auth.uid()) and path like (select auth.uid())::text || '/%');
create policy "Uploaders and admins remove photos" on public.league_photos for delete to authenticated
  using (uploader_id = (select auth.uid()) or (select public.is_admin()));

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('league-photos', 'league-photos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;

    execute $p$
      create policy "Members view league photos" on storage.objects
        for select to authenticated
        using (bucket_id = 'league-photos' and (select public.is_member()))
    $p$;
    execute $p$
      create policy "Members upload league photos to their folder" on storage.objects
        for insert to authenticated
        with check (bucket_id = 'league-photos' and (select public.is_member()) and (storage.foldername(name))[1] = (select auth.uid())::text)
    $p$;
    execute $p$
      create policy "Uploaders and admins delete league photos" on storage.objects
        for delete to authenticated
        using (bucket_id = 'league-photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())))
    $p$;
    execute $p$
      create policy "Players upload their own profile photo" on storage.objects
        for insert to authenticated
        with check (bucket_id = 'player-photos' and (storage.foldername(name))[1] = (select public.current_player_id())::text)
    $p$;
    execute $p$
      create policy "Players delete their own profile photo" on storage.objects
        for delete to authenticated
        using (bucket_id = 'player-photos' and (storage.foldername(name))[1] = (select public.current_player_id())::text)
    $p$;
  end if;
end;
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications, public.match_comments, public.announcements;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Health
-- ---------------------------------------------------------------------------

create or replace function public.app_health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'schema_version', '20261208050000',
    'server_time', now(),
    'tables', (
      select count(*) from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    )
  );
$$;
