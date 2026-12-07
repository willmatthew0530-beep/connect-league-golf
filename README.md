# Connect League Golf

Private league management app for a 16-player, 8-team 2v2 scramble match-play
league at Hidden Lake Golf Club, Burlington, Ontario.

Stack: Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 · Supabase
(Postgres, Auth, Realtime) · Vercel.

## Getting started

```bash
pnpm install
cp .env.example .env.local   # Supabase URL and publishable key
pnpm dev                     # http://localhost:3000, then open /status
```

Database setup and configuration: [docs/supabase-setup.md](docs/supabase-setup.md).

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Run the app locally |
| `pnpm build` | Production build |
| `pnpm typecheck` / `pnpm lint` | Type and lint checks |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:db` | Apply migrations to a throwaway Postgres and run database tests |
| `pnpm db:bundle` | Combine migrations into one file for the Supabase SQL Editor |

## Layout

```
src/app/            pages (App Router)
src/lib/supabase/   server, browser and proxy Supabase clients
src/proxy.ts        refreshes the auth session on each request
supabase/migrations schema, triggers, row-level security
supabase/tests      database tests
docs/               setup guides
```
