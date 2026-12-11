-- Clubhouse feed
--
-- * A post can be a photo with a caption, or a text-only highlight
--   ("Drew chipped in on 7 to win it"). Captions grow to 500 characters.
-- * Members can like posts, once each, and take the like back.

alter table public.league_photos alter column path drop not null;

alter table public.league_photos drop constraint if exists league_photos_caption_check;
alter table public.league_photos
  add constraint league_photos_caption_check check (caption is null or char_length(caption) <= 500);
alter table public.league_photos
  add constraint league_photos_has_content check (path is not null or (caption is not null and char_length(btrim(caption)) > 0));

drop policy if exists "Members share photos as themselves" on public.league_photos;
create policy "Members share posts as themselves" on public.league_photos for insert to authenticated
  with check (
    (select public.is_member())
    and uploader_id = (select auth.uid())
    and (path is null or path like (select auth.uid())::text || '/%')
  );

create table public.clubhouse_likes (
  photo_id    uuid not null references public.league_photos (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  created_at  timestamptz not null default now(),
  primary key (photo_id, user_id)
);

create index clubhouse_likes_user_idx on public.clubhouse_likes (user_id);

alter table public.clubhouse_likes enable row level security;
grant select, insert, delete on public.clubhouse_likes to authenticated;
create policy "Members see likes" on public.clubhouse_likes for select to authenticated
  using ((select public.is_member()));
create policy "Members like as themselves" on public.clubhouse_likes for insert to authenticated
  with check ((select public.is_member()) and user_id = (select auth.uid()));
create policy "Members take back their own likes" on public.clubhouse_likes for delete to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.app_health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'schema_version', '20261211000000',
    'server_time', now(),
    'tables', (select count(*) from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')
  );
$$;
