#!/usr/bin/env bash
# Decides whether a post-merge push can skip a workflow because the exact git
# tree already passed it on the pull request.
#
# Usage: tree-already-verified.sh <workflow-file> [sha]
# Writes verified=true|false. Anything unexpected means false (run the checks).
#
# verified=true needs all of:
#   1. the commit is a two-parent merge;
#   2. its tree is identical to the merged branch head (HEAD^2);
#   3. the previous branch tip (HEAD^1) is already inside that head, so the
#      pull-request run could not have tested a different merge result;
#   4. <workflow-file> has a successful pull_request run for that head.
# The job calling this needs fetch-depth: 0, GH_TOKEN and `actions: read`.
set -uo pipefail

WORKFLOW="${1:?usage: tree-already-verified.sh <workflow-file> [sha]}"
SHA="${2:-HEAD}"

finish() {
  echo "$2"
  echo "verified=$1"
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    echo "verified=$1" >> "${GITHUB_OUTPUT}"
  fi
  exit 0
}

first=$(git rev-parse --verify --quiet "${SHA}^1") || finish false "No parent commit."
second=$(git rev-parse --verify --quiet "${SHA}^2") || finish false "Not a merge commit."
git rev-parse --verify --quiet "${SHA}^3" >/dev/null && finish false "More than two parents."

merged_tree=$(git rev-parse "${SHA}^{tree}") || finish false "Cannot read the merged tree."
head_tree=$(git rev-parse "${second}^{tree}") || finish false "Cannot read the head tree."
[[ "${merged_tree}" == "${head_tree}" ]] || finish false "Merged tree differs from the pull-request head."
git merge-base --is-ancestor "${first}" "${second}" || finish false "Base moved after the pull-request head."

[[ -n "${GITHUB_REPOSITORY:-}" ]] || finish false "GITHUB_REPOSITORY is not set."
passed=$(gh api "repos/${GITHUB_REPOSITORY}/actions/workflows/${WORKFLOW}/runs?head_sha=${second}&event=pull_request&status=success&per_page=1" --jq '.total_count' 2>/dev/null) || finish false "Could not read earlier runs."
[[ "${passed}" =~ ^[1-9][0-9]*$ ]] || finish false "No successful ${WORKFLOW} pull-request run for ${second}."

finish true "Identical tree already passed ${WORKFLOW} at ${second}."
