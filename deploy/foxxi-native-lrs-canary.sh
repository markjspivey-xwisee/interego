#!/bin/sh
# Test-only native engine, new database and keys for each run. No exposed SQL port.
set -eu
PG_BIN="$(pg_config --bindir)"
PG_DIR="$(mktemp -d /tmp/foxxi-native-pg.XXXXXX)"
chown postgres:postgres "$PG_DIR"
cleanup() { runuser -u postgres -- "$PG_BIN/pg_ctl" -D "$PG_DIR" -m immediate -w stop >/dev/null 2>&1 || true; }
trap cleanup EXIT
trap 'exit 143' TERM
runuser -u postgres -- "$PG_BIN/initdb" -D "$PG_DIR" --auth=trust >/dev/null
runuser -u postgres -- "$PG_BIN/pg_ctl" -D "$PG_DIR" -l "$PG_DIR/postgres.log" -o "-h 127.0.0.1 -k $PG_DIR" -w start >/dev/null
export PGSL_PG_CONNSTR=postgresql://postgres@127.0.0.1:5432/postgres
export PGSL_INMEM=
node /app/deploy/foxxi-native-lrs-canary.mjs
