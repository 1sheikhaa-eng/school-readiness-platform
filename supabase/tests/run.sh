#!/usr/bin/env bash
# يشغل اختبارات قاعدة البيانات على Postgres محلي (يتطلب psql وصلاحية createdb)
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
DB="${SRP_TEST_DB:-srp_test}"
PSQL="${PSQL:-psql}"
dropdb --if-exists "$DB" >/dev/null 2>&1 || true
createdb "$DB"
cat "$DIR/tests/00_supabase_shim.sql" "$DIR"/migrations/*.sql "$DIR/tests/10_governance_test.sql" \
  | $PSQL -v ON_ERROR_STOP=1 -q -d "$DB" -f -
