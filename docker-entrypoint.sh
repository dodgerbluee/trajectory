#!/bin/sh
# Mounted folders belong to whoever created them on the host. Hand them to the app's
# user, then drop root.
set -e
mkdir -p /app/uploads /app/avatars
chown -R nodejs:nodejs /app/uploads /app/avatars
exec su-exec nodejs "$@"
