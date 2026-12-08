#!/usr/bin/env bash
# Regression test for the local-only guard in scripts/supabase-cli.sh.
# The guard runs before the CLI starts, so refused commands never call npx.
# Only refusals are tested; allowed commands would start the real CLI.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WRAPPER="${REPO_ROOT}/scripts/supabase-cli.sh"
fail=0
expect_refused() {
  local status=0
  bash "${WRAPPER}" "$@" >/dev/null 2>&1 || status=$?
  if [[ "${status}" -eq 2 ]]; then echo "PASS: refused: $*"; else echo "FAIL: not refused (exit ${status}): $*" >&2; fail=1; fi
}
expect_refused db reset --linked
expect_refused db reset --db-url postgresql://user@db.example.invalid:5432/postgres
expect_refused test db --linked
expect_refused test db --db-url=postgresql://user@db.example.invalid:5432/postgres
expect_refused db reset --linked --no-seed
[[ "${fail}" -eq 0 ]] || { echo "supabase-cli.sh local-only guard test FAILED" >&2; exit 1; }
echo "supabase-cli.sh local-only guard test passed."
