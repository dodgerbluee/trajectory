#!/usr/bin/env bash
# Installs Trajectory from deploy/ the way the README says, on an empty database, then
# signs up, saves a visit, restarts, and restores a backup.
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
