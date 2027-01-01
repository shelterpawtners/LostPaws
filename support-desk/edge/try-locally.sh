#!/usr/bin/env bash
# Serves the helpdesk as a local Edge Function. Removes the copy on exit.
set -euo pipefail
cd "$(dirname "$0")/../.."
target=supabase/functions/helpdesk-proof
mkdir -p "$target"
trap 'rm -rf "$target"' EXIT
cp support-desk/edge/index.ts support-desk/edge/deno.json support-desk/server/{desk,identify,email,ai}.ts "$target"/
env_file=$(mktemp)
{
  echo "HELPDESK_DATABASE_URL=postgresql://helpdesk_app:${HELPDESK_APP_PASSWORD:?}@supabase_db_app:5432/postgres"
  echo "HELPDESK_INBOUND_SECRET=${HELPDESK_INBOUND_SECRET:?}"
  echo "HELPDESK_JOBS_SECRET=${HELPDESK_JOBS_SECRET:?}"
} > "$env_file"
npx supabase functions serve --no-verify-jwt --env-file "$env_file"
