#!/usr/bin/env bash
# Starts the image on folders as people really have them, and checks who owns what afterwards.
#
#   .github/scripts/entrypoint-test.sh <image>
set -euo pipefail

IMAGE=${1:?image}
VOLUME=trajectory-entrypoint-test-$$
trap 'docker volume rm -f "$VOLUME" >/dev/null' EXIT

fail() { echo "FAIL $*"; exit 1; }
inside() { docker run --rm -v "$VOLUME:/v" --entrypoint sh "$IMAGE" -c "$1"; }
start() { # options...; prints the user the app runs as and whether it can write
  docker run --rm -v "$VOLUME:/v" -e UPLOAD_DIR=/v/uploads -e AVATAR_DIR=/v/avatars "$@" "$IMAGE" \
    sh -c 'touch "$UPLOAD_DIR/w" "$AVATAR_DIR/w" && rm "$UPLOAD_DIR/w" "$AVATAR_DIR/w" && id -u'
}
owner() { inside "stat -c %u:%a '/v/$1'"; }

ID=11111111-2222-3333-4444-555555555555
# A folder from an old version, which ran as root, with other people's things in it
inside "mkdir -p /v/uploads/postgres /v/uploads/database-backups /v/avatars /v/elsewhere
  echo x > /v/uploads/$ID.pdf; echo x > /v/avatars/avatar-$ID.png
  echo x > /v/uploads/database-backups/before-x.dump; chmod 600 /v/uploads/database-backups/before-x.dump
  echo x > /v/uploads/docker-compose.yml; chmod 600 /v/uploads/docker-compose.yml
  echo x > /v/uploads/postgres/$ID; touch /v/uploads/postgres/PG_VERSION
  chown -R 999:999 /v/uploads/postgres; chmod 700 /v/uploads/postgres
  echo x > /v/elsewhere/secret; chmod 600 /v/elsewhere/secret; ln -s /v/elsewhere/secret /v/uploads/$ID.txt"

[ "$(start)" = 1001 ] || fail "does not run without root"
for file in "uploads/$ID.pdf" "avatars/avatar-$ID.png" uploads/database-backups/before-x.dump uploads avatars; do
  [[ "$(owner "$file")" == 1001:* ]] || fail "$file was not handed over"
done
[ "$(owner uploads/docker-compose.yml)" = 0:600 ] || fail "took the compose file"
[ "$(owner uploads/postgres)" = 999:700 ] || fail "took the folder of another container"
[[ "$(owner "uploads/postgres/$ID")" == 999:* ]] || fail "went into the folder of another container"
[ "$(owner elsewhere/secret)" = 0:600 ] || fail "followed a link"
echo "ok   hands over its own files and nothing else"

inside 'chown 0:0 /v/uploads /v/avatars'
[ "$(start --cap-drop ALL 2>/dev/null)" = 0 ] || fail "does not start with cap_drop: ALL"
grep -q 'keeps running as root' < <(start --cap-drop ALL 2>&1 >/dev/null) || fail "no warning with cap_drop: ALL"
echo "ok   starts with cap_drop: ALL, and says so"

inside 'chown 1001:1001 /v/uploads /v/avatars'
[ "$(start --user 1001:1001 --cap-drop ALL)" = 1001 ] || fail "does not start with a user of its own"
echo "ok   starts with user: 1001:1001"

inside "echo x > /v/uploads/$ID.png; chown 1234:1234 /v/uploads/$ID.png; chmod 600 /v/uploads/$ID.png"
[ "$(start 2>/dev/null)" = 0 ] || fail "drops root though a file could not be read after that"
grep -q "cannot read .*$ID.png" < <(start 2>&1 >/dev/null) || fail "does not name the file it cannot read"
inside "chmod 644 /v/uploads/$ID.png"
[ "$(start)" = 1001 ] || fail "keeps root for a file that it can read"
echo "ok   keeps root while a file of its own is closed to it, and names the file"
