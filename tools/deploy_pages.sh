#!/usr/bin/env bash
# Publish a site build to gh-pages under <branch>/ (main -> repo root), or prune a preview.
# Usage: tools/deploy_pages.sh <branch> <build_dir>
#        tools/deploy_pages.sh --prune <branch>
# gh-pages is always ONE orphan commit, force-pushed (with lease) each run: no history growth.
# A preview that would push the site past 900 MB is skipped with a step-summary notice.
# Env: DEPLOY_REMOTE  remote name/URL override (local tests)
#      GH_TOKEN + GITHUB_REPOSITORY  push to GitHub over https (CI)
set -euo pipefail
prune=0
if [ "${1:-}" = "--prune" ]; then prune=1; shift; fi
branch="${1:?usage: deploy_pages.sh <branch> <build_dir> | --prune <branch>}"
build_dir=""
if [ $prune = 0 ]; then
  build_dir="$(cd "${2:?usage: deploy_pages.sh <branch> <build_dir>}" && pwd)"
  [ -f "$build_dir/index.html" ] || { echo "no index.html in $build_dir"; exit 1; }
fi
here="$(cd "$(dirname "$0")" && pwd)"

if [ -n "${DEPLOY_REMOTE:-}" ]; then
  remote="$DEPLOY_REMOTE"
elif [ -n "${GH_TOKEN:-}" ]; then
  remote="https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY:?}.git"
else
  remote="$(git remote get-url origin)"
fi
src_sha="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
folder="${branch//\//-}"
[ $prune = 0 ] || [ "$folder" != main ] || { echo "refusing to prune main" >&2; exit 1; }
verb=Deploy; [ $prune = 0 ] || verb=Prune
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Never let the token reach logs.
scrub() { if [ -n "${GH_TOKEN:-}" ]; then sed "s/${GH_TOKEN}/***/g"; else cat; fi; }
g() { git -C "$work" -c user.name="ci-deploy" -c user.email="ci-deploy@users.noreply.github.com" "$@"; }
json_field() { printf '%s' "$1" | node -pe "JSON.parse(require('fs').readFileSync(0)).$2"; }

# 0 = exists, 1 = missing (ls-remote exit 2); anything else is fatal.
remote_has_gh_pages() {
  local rc=0
  git ls-remote --exit-code -q "$remote" refs/heads/gh-pages >/dev/null 2>&1 || rc=$?
  case $rc in 0) return 0 ;; 2) return 1 ;; *) echo "ls-remote failed (exit $rc)" >&2; exit 1 ;; esac
}

copy_build() {
  if [ "$folder" = main ]; then
    # root: replace top-level files only, keep branch folders
    find "$work" -maxdepth 1 -type f ! -name .nojekyll -delete || return 1
    cp -a "$build_dir"/. "$work"/ || return 1
  else
    rm -rf "${work:?}/$folder" || return 1
    mkdir -p "$work/$folder" || return 1
    cp -a "$build_dir"/. "$work/$folder"/ || return 1
  fi
}

# Apply the change to $work. Returns 3 when the deploy is skipped (size guard).
apply_change() {
  if [ $prune = 1 ]; then
    rm -rf "${work:?}/$folder" || return 1
    return 0
  fi
  local decision notice
  decision="$(node "$here/pages_budget.mjs" "$work" "$folder" "$build_dir")" || return 1
  if [ "$(json_field "$decision" deploy)" != true ]; then
    notice="$(json_field "$decision" notice)"
    echo "$notice"
    [ -z "${GITHUB_STEP_SUMMARY:-}" ] || echo "### :warning: $notice" >> "$GITHUB_STEP_SUMMARY"
    return 3
  fi
  copy_build
}

# errexit is off when called left of ||, so every step returns explicitly.
attempt() {
  local has_remote=0 old_sha="" rc=0
  remote_has_gh_pages && has_remote=1
  rm -rf "$work"; mkdir -p "$work" || return 1
  git init -q "$work" || return 1
  g remote add target "$remote" || return 1
  if [ $has_remote = 1 ]; then
    g fetch -q --depth=1 target gh-pages || return 1
    old_sha="$(g rev-parse FETCH_HEAD)" || return 1
    g checkout -q --detach FETCH_HEAD || return 1
  fi
  apply_change || rc=$?
  [ $rc = 0 ] || { [ $rc = 3 ] && return 0; return 1; }
  touch "$work/.nojekyll" || return 1
  g checkout -q --orphan next || return 1  # keeps the tree, drops the history
  g add -A || return 1
  if [ -n "$old_sha" ] && g diff --cached --quiet "$old_sha"; then
    echo "gh-pages already up to date"; return 0
  fi
  g commit -q -m "$verb $branch ($src_sha)" || return 1
  if [ -n "$old_sha" ]; then
    g push -q --force-with-lease="gh-pages:$old_sha" target next:gh-pages || return 1
  else
    g push -q target next:gh-pages || return 1
  fi
}

for i in 1 2 3 4 5; do
  if out="$(attempt 2>&1)"; then
    printf '%s\n' "$out" | scrub
    echo "$verb done: $branch"; exit 0
  fi
  printf '%s\n' "$out" | scrub
  echo "attempt $i failed"
  [ "$i" -lt 5 ] && sleep $((3 + RANDOM % 8))
done
echo "$verb failed after 5 attempts"; exit 1
