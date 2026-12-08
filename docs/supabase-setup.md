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
   update public.profiles set role = 'admin' where lower(email) = lower('you@example.com');
   ```

After that, admins promote others from inside the app (`set_user_role`), and
the database refuses to remove the last admin.

## 4. Keys and environment variables

| Variable | Where it comes from | Where it goes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings > API | `.env.local`, Vercel |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project Settings > API Keys (`sb_publishable_…`) | `.env.local`, Vercel |
| `SUPABASE_SECRET_KEY` | Project Settings > API Keys (`sb_secret_…`) | Vercel only, type **Secret** (no `NEXT_PUBLIC_` prefix). Used only to send invitations. Never commit it or paste it in chat. |

The two `NEXT_PUBLIC_` values must be Vercel type **Config**, not Secret.

The publishable key is designed to be public: it can only do what row-level
security allows.

## 5. Verify the connection

Either:

- Open `/status` on the running app (local or Vercel). It should say
  **Connected to Supabase**, schema version `20261208020000`, 18 tables.
- Or run `select public.app_health();` in the SQL Editor.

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

## Permissions summary

- Signed-out visitors: nothing except the health check.
- Active members: read all league information; edit their own name and photo.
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
