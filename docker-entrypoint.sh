#!/bin/sh
# Mounted folders belong to whoever made them on the host, and files from earlier versions
# to root. Hand over the files this app writes, by name, then run without root. People keep
# other things in these folders too (a compose file, .env, another container's data), and
# those never change owner.
#
# Keep the lists under "What the app writes" in step with the app.
set -e
app_user=nodejs
uploads="${UPLOAD_DIR:-/app/uploads}"
avatars="${AVATAR_DIR:-/app/avatars}"

as_app() { su-exec "$app_user" "$@"; }
warn() { echo "WARNING: $*" >&2; }

# own_files DIR NAME...: root's regular files with these names, directly in DIR.
# Links are not followed, and a PostgreSQL folder is never entered.
own_files() {
  dir=$1; shift
  if [ -L "$dir" ] || [ ! -d "$dir" ] || [ -e "$dir/PG_VERSION" ]; then return 0; fi
  for pattern; do
    find "$dir" -xdev -mindepth 1 -maxdepth 1 -type f -user 0 -name "$pattern" \
      -exec chown -h "$app_user:$app_user" {} + 2>/dev/null || true
  done
}
# own_folder DIR NAME...: a subfolder the app itself made, and its files.
own_folder() {
  if [ -L "$1" ] || [ ! -d "$1" ] || [ -e "$1/PG_VERSION" ]; then return 0; fi
  find "$1" -xdev -maxdepth 0 -user 0 -exec chown -h "$app_user:$app_user" {} + 2>/dev/null || true
  own_files "$@"
}
# unreadable DIR PATTERN...: says one of these files that the app could not open.
unreadable() {
  in=$1; shift
  for pattern; do
    find "$in" -xdev -mindepth 1 -maxdepth 1 -type f ! -user "$app_user" -name "$pattern" \
      -exec su-exec "$app_user" sh -c 'for f; do [ -r "$f" ] || { echo "$f"; exit; }; done' sh {} + 2>/dev/null || true
  done | head -n 1
}
# A test file is the only sure check: a read-only disk still looks writable to root.
can_write() {
  as_app sh -c 'f=$(mktemp "$1/.write-XXXXXX") && rm -f "$f"' sh "$1" 2>/dev/null
}

[ "$(id -u)" = 0 ] || exec "$@"

mkdir -p "$uploads" "$avatars"
uploads=$(readlink -f "$uploads") # A folder itself may be a link.
avatars=$(readlink -f "$avatars")

# Asked before anything changes owner: under cap_drop ALL, root needs to keep the files.
if ! as_app true 2>/dev/null; then
  warn "this container may not change user, so the app keeps running as root. Allow CHOWN, DAC_OVERRIDE, SETGID and SETUID, or set user: \"1001:1001\" and give it $uploads and $avatars."
  exec "$@"
fi

# --- What the app writes ---
for dir in "$uploads" "$avatars"; do
  can_write "$dir" || chown -h "$app_user:$app_user" "$dir" 2>/dev/null || true
done
uuid='????????-????-????-????-????????????'
own_files "$uploads" "$uuid*"
own_files "$avatars" "avatar-$uuid*"
own_folder "$uploads/database-backups" 'before-*.dump' 'before-*.partial' unfinished-upgrade
# ---------------------------

for dir in "$uploads" "$avatars"; do
  if ! can_write "$dir"; then
    warn "user $app_user cannot write to $dir, so the app keeps running as root. Give that folder and the app's files in it to user 1001."
    exec "$@"
  fi
done
closed=$(unreadable "$uploads" "$uuid*"; unreadable "$avatars" "avatar-$uuid*")
if [ -n "$closed" ]; then
  warn "user $app_user cannot read $closed, so the app keeps running as root. Give the app's files to user 1001."
  exec "$@"
fi
exec su-exec "$app_user" "$@"
