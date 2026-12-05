#!/usr/bin/env bash
set -euo pipefail

# Central exact pin for the Supabase CLI used by local/CI automation.
# Keeping this in one wrapper avoids repeated version strings and avoids adding
# a large CLI dependency tree to the application lockfile.
SUPABASE_CLI_VERSION="${SUPABASE_CLI_VERSION:-2.117.0}"

# Test data and destructive resets stay local. `db reset`, `test db` and any
# seeding may only target the local stack, never a linked (hosted) project or
# an explicit database URL. Release-time commands such as `db push` and
# `migration list` are unaffected and stay separately owner-gated.
destructive=false
remote=false
prev=""
for arg in "$@"; do
  case "${prev} ${arg}" in
    "db reset"|"test db"|"seed "*|*" seed"|"seed buckets") destructive=true ;;
  esac
  case "${arg}" in
    --linked|--linked=*|--db-url|--db-url=*|--experimental-remote) remote=true ;;
  esac
  prev="${arg}"
done
if [[ "${destructive}" == "true" && "${remote}" == "true" ]]; then
  echo "Refused: reset, test and seed commands may only target the local database (no --linked or --db-url)." >&2
  exit 2
fi

exec npx --yes "supabase@${SUPABASE_CLI_VERSION}" "$@"
