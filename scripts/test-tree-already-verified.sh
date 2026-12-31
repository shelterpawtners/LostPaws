#!/usr/bin/env bash
# Regression test for scripts/tree-already-verified.sh, using a throwaway git
# repo and a stub `gh`.
set -euo pipefail

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/tree-already-verified.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT

mkdir -p "${TMP}/bin" "${TMP}/repo"
cat > "${TMP}/bin/gh" <<'STUB'
#!/usr/bin/env bash
[[ "${STUB_GH_FAIL:-}" == "1" ]] && exit 1
echo "${STUB_GH_COUNT:-0}"
STUB
chmod +x "${TMP}/bin/gh"
export PATH="${TMP}/bin:${PATH}"
export GITHUB_REPOSITORY="example/example"
unset GITHUB_OUTPUT

cd "${TMP}/repo"
git init --quiet -b main
git config user.email "test@example.invalid"
git config user.name "tree-already-verified test"
git config commit.gpgsign false

commit() {
  echo "$1" > "$1"
  git add "$1"
  git commit --quiet -m "$1"
}

fail=0
expect() {
  local label="$1" want="$2" got
  got=$(bash "${SCRIPT}" ci.yml | sed -n 's/^verified=//p')
  if [[ "${got}" == "${want}" ]]; then
    echo "PASS: ${label}"
  else
    echo "FAIL: ${label}: expected ${want}, got ${got}" >&2
    fail=1
  fi
}

commit base
STUB_GH_COUNT=1 expect "single-parent commit runs" false

git switch --quiet -c feature
commit feature
git switch --quiet main
git merge --quiet --no-ff feature -m merge
STUB_GH_COUNT=1 expect "identical tree with a passing run is skipped" true
STUB_GH_COUNT=0 expect "identical tree without a passing run runs" false
STUB_GH_FAIL=1 expect "unreadable run history runs" false

git switch --quiet -c second
commit second
git switch --quiet main
commit moved
git merge --quiet --no-ff second -m merge-after-move
STUB_GH_COUNT=1 expect "base moved after the head runs" false

exit "${fail}"
