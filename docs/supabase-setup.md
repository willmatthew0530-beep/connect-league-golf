# Supabase setup

How to configure the Supabase project for Connect League Golf, apply the
database, and confirm the app is connected.

Project: `ptumazmvqskcjkvbvcqb` (https://ptumazmvqskcjkvbvcqb.supabase.co)

## 1. Apply the database migrations

The schema lives in `supabase/migrations/` as ordered SQL files. Apply them in
one of two ways.

**Option A: SQL Editor (no tools needed)**

1. Run `pnpm db:bundle`, or use the copy of `apply-all-migrations.sql` that was shared with you.
2. In the Supabase dashboard, open **SQL Editor > New query**.
3. Paste the whole file and click **Run**. It runs as one transaction: either
   everything is created or nothing is.
4. You should see "Success. No rows returned."

The bundle also records each migration in Supabase's migration history, so
Option B will not re-apply them later.

**Option B: Supabase CLI**

```bash
pnpm exec supabase login
pnpm exec supabase link --project-ref ptumazmvqskcjkvbvcqb
pnpm exec supabase db push
```

## 2. Lock down sign-up (invite only)

In **Authentication > Sign In / Providers**:

- Turn **off** "Allow new users to sign up".
- Leave the **Email** provider enabled.

The database backs this up: even if sign-ups are left on by mistake, an
account whose email does not match a player on the roster starts turned off
and can read nothing.

In **Authentication > URL Configuration**, once the app is on Vercel:

- **Site URL**: the production URL, e.g. `https://connect-league-golf.vercel.app`
- **Redirect URLs**: add `http://localhost:3000/**` and `https://*.vercel.app/**`

### Invitations

Admins invite players from **Admin > Players > (player) > Invite**. The email
link lands on `/auth/confirm`, which signs the player in and sends them to
`/account/password` to choose a password. Their account links to their player
record automatically by email.

Invitations need `SUPABASE_SECRET_KEY` in Vercel (section 4) and the Site URL
and Redirect URLs above. Supabase's built-in email sender is rate limited
(a few emails an hour); for inviting all 16 players at once, set up custom
SMTP under **Authentication > Emails > SMTP Settings**, or send them in batches.

## 3. Create the first admin

1. **Authentication > Users > Add user > Create new user**. Enter your email
   and a password, and tick **Auto Confirm User**.
2. In **SQL Editor**, run (with your email):

   ```sql
   update public.profiles set role = 'admin', is_active = true where lower(email) = lower('you@example.com');
   ```

New accounts start turned off unless their email matches a player the
commissioner added (that is, they were invited), so the first admin has to be
switched on here. After that, admins promote others from inside the app (`set_user_role`), and
the database refuses to remove the last admin.

## 4. Keys and environment variables

| Variable | Where it comes from | Where it goes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings > API | `.env.local`, Vercel |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project Settings > API Keys (`sb_publishable_…`) | `.env.local`, Vercel |
| `SUPABASE_SECRET_KEY` | Project Settings > API Keys (`sb_secret_…`) | Vercel only, type **Secret** (no `NEXT_PUBLIC_` prefix). Used only to send invitations. Never commit it or paste it in chat. |

The two `NEXT_PUBLIC_` values must be Vercel type **Config**, not Secret.

### Optional: email notifications and match reminders

Notifications always appear in the app (the bell). Email copies and the daily
match reminders need these extra variables in Vercel. Until they are set, the
app works without them and members' email boxes are left as they are.

| Variable | Where it comes from | Vercel type |
| --- | --- | --- |
| `RESEND_API_KEY` | A free [Resend](https://resend.com) account > API Keys | **Secret** |
| `NOTIFY_FROM_EMAIL` | A sender on a domain you verified in Resend, e.g. `Connect League Golf <league@yourdomain.ca>` | Config |
| `CRON_SECRET` | Any long random string (Vercel sends it to the daily job) | **Secret** |
| `SITE_URL` | The app's address, e.g. `https://connect-league-golf.vercel.app` (optional; the production URL is used otherwise) | Config |

The daily job (`vercel.json`) runs at 13:00 UTC (8 or 9 AM in Toronto). It
queues reminders for tomorrow's matches and sends any pending emails. Other
emails go out within moments of the event that caused them.

The publishable key is designed to be public: it can only do what row-level
security allows.

## 5. Verify the connection

Either:

- Open `/status` on the running app (local or Vercel). It should say
  **Connected to Supabase**, schema version `20261211000000`, 31 tables.
- Or run `select public.app_health();` in the SQL Editor.

## 6. Check the live site from outside

From a computer with Node installed, in the repository folder:

```bash
node scripts/check-production.mjs https://your-app.vercel.app
```

It makes about 20 read-only checks: database connected and up to date,
signed-out visitors sent to sign in, no sample data, password reset page,
security headers, and the daily job refusing callers without the secret.

Inside the app, **Admin > Season setup** also shows a deployment check
(database, sample data off, production deployment, invitations, email and
reminders) next to the 13-step setup checklist.

## What the database contains

| Requested table | Table | Notes |
| --- | --- | --- |
| Users | `profiles` | One row per Supabase Auth account, created automatically on sign-up. Name, email, photo, role (`admin`/`player`), active flag, date joined. |
| Players | `players` | A golfer across seasons, linked to an account by email. Current and previous handicap index are filled from `handicaps`. Career totals: view `player_career_stats`. |
| Teams | `teams` + `team_rosters` | Two permanent players per team per season. `team_rosters` enforces one team per player per season. |
| Seasons | `seasons` | Dates, status, and a `config` JSON with that season's league rules. |
| Matches | `matches` | Teams A/B, course and nine, date, tee time, status, strokes received, and the final result with the rules used to produce it. |
| Scorecards | `scorecards` | One row per hole per match, created automatically. Players enter their team's gross score; net scores and hole winner are calculated by the database. |
| Handicaps | `handicaps` | Append-only history: index, effective date, source and reference. |
| Statistics | `player_statistics` | Per player per season. |
| Standings | `standings` | Per team per season, including rank and seed. |
| Playoffs | `playoffs` | Per team per round: seed, match, advancement. |
| (supporting) | `courses`, `tees`, `holes` | Entered from the official scorecard. Ratings stay empty until a source is recorded. |
| (supporting) | `audit_log` | Every change to league data, with who made it. Admins only. |
| (social) | `notifications`, `notification_preferences` | Each member's inbox and their per-type in-app and email choices. Created by the database when matches change, results are confirmed, playoffs are set and announcements are posted. |
| (social) | `announcements`, `match_comments`, `league_photos` | The Clubhouse board, comments on matches, and members-only photos (storage bucket `league-photos`). |

## Permissions summary

- Signed-out visitors: nothing except the health check.
- Active members: read all league information; edit their own name and photo.
  Members never see each other's email addresses: the database hides the
  email columns from everyone except admins.
- Members: comment on matches, share photos, edit their own team's
  description, and choose which notifications they get.
- Players in a match: enter their own team's gross scores until the match is
  final, and submit a completed card (`submit_scorecard`).
- Admins: manage seasons, players, handicaps, courses, teams, matches,
  standings, statistics and playoffs; change roles and deactivate accounts.
- Nobody can delete scores, handicaps or past seasons. Seasons, teams and
  matches can be deleted only while the season is a draft.

## Tests

`pnpm test:db` creates a throwaway Postgres, applies every migration and runs
`supabase/tests/*.sql` (47 checks covering integrity rules, scoring and
permissions). It needs PostgreSQL 15+ server binaries installed locally.
