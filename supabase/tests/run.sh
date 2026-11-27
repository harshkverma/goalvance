#!/usr/bin/env bash
# Runs the SQL integration tests against a throwaway database.
# Usage: PGHOST=/tmp PGPORT=5544 PGUSER=postgres ./supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
psql -q -c "drop database if exists goalvance_test" -c "create database goalvance_test"
psql -d goalvance_test -v ON_ERROR_STOP=1 -q -t \
  -f tests/supabase_stub.sql \
  $(ls migrations/*.sql | sort | sed 's/^/-f /') \
  $(ls tests/*_test.sql | sort | sed 's/^/-f /') 2>&1 | grep -E "ok |FAIL|ERROR|PASSED"
