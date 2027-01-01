#!/usr/bin/env bash
# Local proof only: create the helpdesk schema with the package's migrations,
# then a login that can read and write that schema and nothing of ours.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ADMIN_DATABASE_URL:?}" "${HELPDESK_APP_PASSWORD:?}"
case "$ADMIN_DATABASE_URL" in
  *@127.0.0.1:* | *@localhost:*) ;;
  *) echo "local databases only" >&2; exit 1 ;;
esac
HELPDESK_DATABASE_URL="$ADMIN_DATABASE_URL" npx better-helpdesk-migrate
psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -v pw="$HELPDESK_APP_PASSWORD" -f db/role.sql
