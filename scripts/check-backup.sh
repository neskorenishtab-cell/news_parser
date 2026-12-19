set -euo pipefail
export BACKUP_DIR="$(mktemp -d)"
unset DATABASE_URL BACKUP_DATABASE_URL
export PGDATABASE=postgres
psql -v ON_ERROR_STOP=1 -c "CREATE TEMP TABLE connection_check (id int)"
createdb backup_fixture
createdb restore_fixture
export PGDATABASE=backup_fixture
psql -v ON_ERROR_STOP=1 -c "CREATE TABLE sample AS SELECT 42 AS id"
node scripts/backup.mjs
pg_restore --exit-on-error --dbname=restore_fixture "$BACKUP_DIR"/*.dump
test "$(psql -d restore_fixture -Atc 'SELECT id FROM sample')" = 42
