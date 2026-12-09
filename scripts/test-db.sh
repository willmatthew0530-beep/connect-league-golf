#!/usr/bin/env bash
# Runs every migration and the database tests on a throwaway local Postgres.
# Usage: pnpm test:db   (needs PostgreSQL 15+ server binaries on this machine)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PG_BIN="${PG_BIN:-$(dirname "$(command -v postgres 2>/dev/null || ls -d /usr/lib/postgresql/*/bin/postgres | tail -1)")}"
DATA="$(mktemp -d)"
PORT="${PGTEST_PORT:-54329}"
SOCK="$DATA/sock"
mkdir -p "$SOCK"

cleanup() { "$PG_BIN/pg_ctl" -D "$DATA/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT

"$PG_BIN/initdb" -D "$DATA/db" -U postgres --auth=trust >/dev/null
"$PG_BIN/pg_ctl" -D "$DATA/db" -o "-p $PORT -k $SOCK -c listen_addresses=''" -l "$DATA/log" -w start >/dev/null

PSQL=(psql -X -q -o /dev/null -v ON_ERROR_STOP=1 -h "$SOCK" -p "$PORT" -U postgres -d postgres)

"${PSQL[@]}" -f "$ROOT/scripts/db-test/supabase-shim.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "migrate  $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done
# Optional arguments pick test files by name prefix, e.g. 006 009.
for f in "$ROOT"/supabase/tests/*.sql; do
  if [ $# -gt 0 ]; then
    keep=0; for want in "$@"; do case "$(basename "$f")" in "$want"*) keep=1;; esac; done
    [ $keep = 1 ] || continue
  fi
  echo "test     $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done
echo "All database tests passed."
