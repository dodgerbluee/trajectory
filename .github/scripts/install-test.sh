#!/usr/bin/env bash
# Installs Trajectory from deploy/ the way the README says, on an empty database, then
# signs up, saves a visit, restarts, restores a backup, and undoes an update.
#
#   .github/scripts/install-test.sh <image tag already present on this machine>
set -euo pipefail

TAG=${1:?image tag}
DIR=$(mktemp -d)
export APP_PORT=${APP_PORT:-3917}
URL=http://127.0.0.1:$APP_PORT
cp "$(dirname "$0")"/../../deploy/{docker-compose.yml,.env.example} "$DIR"
cd "$DIR"
# Not the default names, so this can run next to a real install.
sed -i.bak '/container_name:/d; s/^name: .*/name: trajectory-install-test/' docker-compose.yml

cleanup() {
  code=$?
  [ $code -eq 0 ] || docker compose logs --tail 50
  docker compose down -v --timeout 2 >/dev/null 2>&1
  docker run --rm -v "$DIR:/d" postgres:16-alpine rm -rf /d/data
  rm -rf "$DIR"
}
trap cleanup EXIT

sed "s/^DB_PASSWORD=.*/DB_PASSWORD=$(openssl rand -hex 32)/
s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/
s/^JWT_REFRESH_SECRET=.*/JWT_REFRESH_SECRET=$(openssl rand -hex 32)/
s/^TRAJECTORY_VERSION=.*/TRAJECTORY_VERSION=$TAG/" .env.example > .env

up() { docker compose up -d --pull missing --wait --wait-timeout 60 >/dev/null 2>&1; }
api() { # method path token [json]
  curl -sS --fail-with-body -X "$1" "$URL$2" -H "Authorization: Bearer $3" -H 'Content-Type: application/json' ${4:+-d "$4"}
}
field() { node -pe "JSON.parse(require('fs').readFileSync(0)).data$1"; }

up
echo "ok   starts on an empty database"
code=$(docker compose logs trajectory | grep -oE '[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}' | head -1)
token=$(api POST /api/auth/register '' "{\"username\":\"sam\",\"password\":\"Install-test-1\",\"registrationCode\":\"$code\"}" | field .accessToken)
echo "ok   first account, with the code from the log"
person=$(api POST /api/people "$token" '{"name":"Ella","date_of_birth":"2020-03-01","gender":"female"}' | field .id)
visit=$(api POST /api/visits "$token" "{\"person_id\":$person,\"visit_date\":\"2024-05-01\",\"visit_type\":\"wellness\",\"notes\":\"kept\"}" | field .id)
curl -sSf "$URL/" | grep -q '<div id="root">'
echo "ok   web app and first visit"

docker compose restart >/dev/null 2>&1 && up
[ "$(api GET "/api/visits/$visit" "$token" | field .notes)" = kept ]
echo "ok   still there after a restart"

# The commands from "Back up" and "Restore" in the docs
docker compose exec -T trajectory-db pg_dump -U trajectory_user -Fc trajectory > trajectory.dump
api DELETE "/api/people/$person" "$token"
docker compose stop trajectory >/dev/null 2>&1
docker compose exec -T trajectory-db dropdb -U trajectory_user --if-exists --force trajectory
docker compose exec -T trajectory-db createdb -U trajectory_user trajectory
docker compose exec -T trajectory-db pg_restore -U trajectory_user -d trajectory --clean --if-exists < trajectory.dump
up
[ "$(api GET "/api/visits/$visit" "$token" | field .notes)" = kept ]
echo "ok   backup restored"

# Makes the newest migration pending, as an update would
sql() { docker compose exec -T trajectory-db psql -U trajectory_user -d "$1" -Atc "$2"; }
newest="(SELECT MAX(name) FROM migrations WHERE name <> 'schema.sql')"
sql trajectory "DELETE FROM migrations WHERE name = $newest" >/dev/null
docker compose restart trajectory >/dev/null 2>&1 && up
copy=$(docker compose exec -T trajectory ls /app/uploads/database-backups | grep '\.dump$')
api DELETE "/api/people/$person" "$token"
docker compose stop trajectory >/dev/null 2>&1
docker compose exec -T trajectory-db sh -c 'dropdb -U "$POSTGRES_USER" --force "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
docker compose run --rm -T trajectory sh -c "pg_restore --no-owner -d \"\$DATABASE_URL\" /app/uploads/database-backups/$copy" 2>restore.log || true
# PostgreSQL 16 does not know one setting of the newer pg_restore
[ "$(grep -c '^pg_restore: error' restore.log)" -le 1 ] || { cat restore.log; exit 1; }
up
[ "$(api GET "/api/visits/$visit" "$token" | field .notes)" = kept ]
echo "ok   copied before an update, and put back"

# No copy can be made: the update must not run
sql trajectory "DELETE FROM migrations WHERE name = $newest" >/dev/null
before=$(sql trajectory 'SELECT COUNT(*) FROM migrations')
docker compose stop trajectory >/dev/null 2>&1
refusal=$(docker compose run --rm -T -e BACKUP_DIR=/proc/none trajectory 2>&1) || true
grep -q 'The database was not updated' <<<"$refusal"
[ "$(sql trajectory 'SELECT COUNT(*) FROM migrations')" = "$before" ]
echo "ok   no update without a copy"
