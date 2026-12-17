#!/usr/bin/env bash
# Read-only post-merge check: did Vercel actually ship this main SHA?
#
# Fails loudly when
#   1. Vercel creates no successful GitHub `Production` deployment for SHA
#      within DEPLOY_TIMEOUT_SECONDS (default 600), or
#   2. the release changed build inputs (src/, public/, index.html, package
#      files, vite config) but https://shelterpawtners.com still serves the
#      previous release's assets/index-*.js, or a bundle other than the one
#      Vercel built for SHA.
#
# Background: R5.12.1 (741f1ee, 2026-12-16) never got a Production deployment
# while CI stayed green, so the live site served the R5.12 bundle unnoticed.
#
# Usage: scripts/check-production-deploy.sh <sha>
# Needs: gh (GH_TOKEN with deployments:read), curl, git history for the diff.
set -euo pipefail

SHA="${1:?usage: check-production-deploy.sh <sha>}"
REPO="${GITHUB_REPOSITORY:-shelterpawtners/LostPaws}"
SITE_URL="${SITE_URL:-https://shelterpawtners.com/}"
DEPLOY_TIMEOUT_SECONDS="${DEPLOY_TIMEOUT_SECONDS:-600}"
SITE_TIMEOUT_SECONDS="${SITE_TIMEOUT_SECONDS:-300}"
POLL_SECONDS="${POLL_SECONDS:-20}"
BUILD_INPUTS=(src public index.html package.json package-lock.json vite.config.ts vercel.json)

fail() { echo "::error title=Production deploy check::$*" >&2; exit 1; }
note() { echo "$*"; }

bundle_of() {
  # Prints the assets/index-*.js path served at $1, or nothing.
  curl -fsSL --retry 2 --retry-delay 3 -H 'Cache-Control: no-cache' \
    "$1?deploy-check=${SHA:0:12}-$(date +%s)" 2>/dev/null \
    | grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' | head -1 || true
}

# --- 1. Successful Production deployment for SHA ---------------------------
deadline=$(( $(date +%s) + DEPLOY_TIMEOUT_SECONDS ))
deploy_id=""; env_url=""; state=""
while :; do
  deploy_id="$(gh api "repos/${REPO}/deployments?sha=${SHA}&environment=Production&per_page=10" \
    --jq '.[0].id // empty')"
  if [[ -n "$deploy_id" ]]; then
    read -r state env_url < <(gh api "repos/${REPO}/deployments/${deploy_id}/statuses?per_page=1" \
      --jq '.[0] | "\(.state // "pending") \(.environment_url // .target_url // "")"' 2>/dev/null || echo "pending ")
    [[ "$state" == "success" ]] && break
    [[ "$state" == "failure" || "$state" == "error" ]] && \
      fail "Vercel Production deployment ${deploy_id} for ${SHA:0:7} ended in state '${state}'. The live site was NOT updated."
  fi
  if (( $(date +%s) >= deadline )); then
    if [[ -z "$deploy_id" ]]; then
      fail "No Vercel 'Production' GitHub deployment exists for ${SHA:0:7} after ${DEPLOY_TIMEOUT_SECONDS}s. The live site was NOT updated: redeploy from Vercel and check the Git integration."
    fi
    fail "Vercel Production deployment ${deploy_id} for ${SHA:0:7} is still '${state}' after ${DEPLOY_TIMEOUT_SECONDS}s."
  fi
  note "Waiting for Vercel Production deployment of ${SHA:0:7} (found: ${deploy_id:-none}, state: ${state:-n/a})..."
  sleep "$POLL_SECONDS"
done
note "OK: Vercel Production deployment ${deploy_id} for ${SHA:0:7} succeeded (${env_url:-no url})."

# --- 2. Did the release change what the site serves? ----------------------
# Previous release = newest Production deployment of a different SHA created
# before this SHA's first deployment (redeploys of one SHA are skipped).
first_created="$(gh api "repos/${REPO}/deployments?sha=${SHA}&environment=Production&per_page=100" \
  --jq 'map(.created_at) | min')"
read -r prev_sha prev_id < <(gh api "repos/${REPO}/deployments?environment=Production&per_page=100" \
  --jq "[.[] | select(.sha != \"${SHA}\" and .created_at < \"${first_created}\")][0] | \"\(.sha // \"\") \(.id // \"\")\"")
if [[ -z "$prev_sha" ]]; then
  note "No earlier Production deployment found; skipping the bundle comparison."
  exit 0
fi

git cat-file -e "${prev_sha}^{commit}" 2>/dev/null || git fetch -q --no-tags origin "$prev_sha" || true
if ! changed="$(git diff --name-only "$prev_sha" "$SHA" -- "${BUILD_INPUTS[@]}" 2>/dev/null)"; then
  fail "Cannot diff ${prev_sha:0:7}..${SHA:0:7}; fetch full history before running this check."
fi
if [[ -z "$changed" ]]; then
  note "No build inputs changed since ${prev_sha:0:7}; the served bundle may legitimately stay the same."
  exit 0
fi
note "Build inputs changed since previous release ${prev_sha:0:7}:"
printf '  %s\n' $changed | head -20

prev_url="$(gh api "repos/${REPO}/deployments/${prev_id}/statuses?per_page=1" \
  --jq '.[0] | .environment_url // .target_url // ""' 2>/dev/null || true)"
new_bundle=""; prev_bundle=""
[[ -n "$env_url" ]] && new_bundle="$(bundle_of "${env_url%/}/")"
[[ -n "$prev_url" ]] && prev_bundle="$(bundle_of "${prev_url%/}/")"
note "Bundle built for ${SHA:0:7}: ${new_bundle:-unreadable}"
note "Bundle of previous ${prev_sha:0:7}: ${prev_bundle:-unreadable}"
[[ -z "$new_bundle" && -z "$prev_bundle" ]] && \
  fail "Cannot read either Vercel deployment URL, so the served bundle cannot be verified."

deadline=$(( $(date +%s) + SITE_TIMEOUT_SECONDS ))
while :; do
  live="$(bundle_of "$SITE_URL")"
  ok=1
  [[ -z "$live" ]] && ok=0
  [[ -n "$new_bundle" && "$live" != "$new_bundle" ]] && ok=0
  [[ -n "$prev_bundle" && "$live" == "$prev_bundle" ]] && ok=0
  if (( ok )); then
    note "OK: ${SITE_URL} serves ${live}, the bundle built for ${SHA:0:7}."
    exit 0
  fi
  if (( $(date +%s) >= deadline )); then
    fail "${SITE_URL} serves '${live:-no bundle}' ${SITE_TIMEOUT_SECONDS}s after the Production deployment of ${SHA:0:7} (expected ${new_bundle:-a bundle other than ${prev_bundle}}). The release is NOT live."
  fi
  note "Live site serves ${live:-nothing}; waiting for ${new_bundle:-a new bundle}..."
  sleep "$POLL_SECONDS"
done
