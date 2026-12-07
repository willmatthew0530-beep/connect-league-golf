#!/usr/bin/env bash
# Combines all migrations into one file that can be pasted into the Supabase
# SQL Editor. It also records each migration in Supabase's migration history,
# so `supabase db push` will not try to apply them again later.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/supabase/dist/apply-all-migrations.sql"
mkdir -p "$(dirname "$OUT")"
{
  echo "-- Connect League Golf: all migrations, generated $(date -u +%Y-%m-%dT%H:%MZ)"
  echo "-- Paste into Supabase Dashboard > SQL Editor and click Run. Runs as one transaction."
  echo "begin;"
  for f in "$ROOT"/supabase/migrations/*.sql; do
    echo; echo "-- ===== $(basename "$f") ====="; cat "$f"
  done
  echo
  echo "create schema if not exists supabase_migrations;"
  echo "create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);"
  for f in "$ROOT"/supabase/migrations/*.sql; do
    b="$(basename "$f" .sql)"; v="${b%%_*}"; n="${b#*_}"
    echo "insert into supabase_migrations.schema_migrations (version, name) values ('$v', '$n') on conflict do nothing;"
  done
  echo "commit;"
} > "$OUT"
echo "Wrote $OUT"
