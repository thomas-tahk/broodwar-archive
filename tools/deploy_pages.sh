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
case "$folder" in ""|.|..|.git) echo "invalid branch name for a preview folder: '$branch'" >&2; exit 1 ;; esac
verb=Deploy; [ $prune = 0 ] || verb=Prune
work="$(mktemp -d)"
trap 'rm -rf "$work" "$work.fatal"' EXIT

# Never let the token reach logs.
scrub() { if [ -n "${GH_TOKEN:-}" ]; then sed "s/${GH_TOKEN}/***/g"; else cat; fi; }
g() { git -C "$work" -c user.name="ci-deploy" -c user.email="ci-deploy@users.noreply.github.com" "$@"; }
json_field() { printf '%s' "$1" | node -pe "JSON.parse(require('fs').readFileSync(0)).$2"; }

# Errors retrying cannot fix: mark and stop (attempt runs in a subshell).
fatal() { echo "$*" >&2; touch "$work.fatal"; return 1; }
# Live branch names, one per line. Failure (or none at all) must not look like "no branches".
live_branches() {
  local out
  out="$(git ls-remote --heads "$remote")" || return 1
  printf '%s\n' "$out" | sed -E 's#^[^[:space:]]+[[:space:]]+refs/heads/##' | grep -v '^$' || return 1
}
# main's top-level entries (list written by main's deploy, plus this build's own top level):
# a branch whose folder equals one would overwrite main's pages.
main_paths() {
  [ ! -f "$work/.main-paths" ] || cat "$work/.main-paths"
  [ -z "$build_dir" ] || ls -A "$build_dir"
}
guard_folder() { # $1 = live branches
  local b
  [ "$folder" != main ] || return 0
  if grep -qxF -- "$folder" <<< "$(main_paths)"; then
    fatal "refusing: branch '$branch' maps to folder '$folder', which is one of main's own top-level paths"; return 1
  fi
  while IFS= read -r b; do
    if [ "$b" != "$branch" ] && [ "${b//\//-}" = "$folder" ]; then
      fatal "refusing: branches '$branch' and '$b' both map to folder '$folder'"; return 1
    fi
  done <<< "$1"
}
# main's deploy: drop preview folders whose branch is gone (a missed prune heals itself).
heal_previews() { # $1 = live branches
  local d name keep b
  for d in "$work"/*/; do
    [ -d "$d" ] || continue
    name="$(basename "$d")"
    grep -qxF -- "$name" "$work/.main-paths" && continue
    keep=0
    while IFS= read -r b; do [ "${b//\//-}" = "$name" ] && keep=1; done <<< "$1"
    if [ $keep = 0 ]; then echo "removing orphan preview $name"; rm -rf "${d:?}"; fi
  done
}

# 0 = exists, 1 = missing (ls-remote exit 2); anything else is fatal.
remote_has_gh_pages() {
  local rc=0
  git ls-remote --exit-code -q "$remote" refs/heads/gh-pages >/dev/null 2>&1 || rc=$?
  case $rc in 0) return 0 ;; 2) return 1 ;; *) echo "ls-remote failed (exit $rc)" >&2; exit 1 ;; esac
}

# Names safe to rm -rf at the top of $work.
safe_names() { grep -v '^$' | grep -vxE '\.|\.\.|\.git|\.nojekyll|.*/.*' || true; }
copy_build() {
  if [ "$folder" = main ]; then
    # root: replace main's own entries wholesale (old list + incoming), keep branch folders.
    # cp -a alone would leave a same-named preview's or a dropped file inside main's folders.
    local name
    while IFS= read -r name; do rm -rf "${work:?}/$name" || return 1; done \
      < <( { [ ! -f "$work/.main-paths" ] || cat "$work/.main-paths"; ls -A "$build_dir"; } | safe_names )
    find "$work" -maxdepth 1 -type f ! -name .nojekyll -delete || return 1
    cp -a "$build_dir"/. "$work"/ || return 1
  else
    rm -rf "${work:?}/$folder" || return 1
    mkdir -p "$work/$folder" || return 1
    cp -a "$build_dir"/. "$work/$folder"/ || return 1
  fi
}

# Apply the change to $work. Returns 3 when the deploy is skipped (size guard).
apply_change() { # $1 = live branches
  if [ $prune = 1 ] && [ ! -f "$work/.main-paths" ]; then
    fatal "refusing to prune: gh-pages has no .main-paths yet (main has not deployed with the new script)"; return 1
  fi
  guard_folder "$1" || return 1
  if [ $prune = 1 ]; then
    [ -d "$work/$folder" ] || { echo "no preview for $folder"; return 0; }
    rm -rf "${work:?}/$folder" || return 1
    [ -z "${GITHUB_OUTPUT:-}" ] || echo "removed=true" >> "$GITHUB_OUTPUT"
    return 0
  fi
  local decision notice
  decision="$(node "$here/pages_budget.mjs" "$work" "$folder" "$build_dir")" || return 1
  if [ "$(json_field "$decision" deploy)" != true ]; then
    notice="$(json_field "$decision" notice) The previous copy of this preview, if any, stays live."
    echo "$notice"
    [ -z "${GITHUB_STEP_SUMMARY:-}" ] || echo "### :warning: $notice" >> "$GITHUB_STEP_SUMMARY"
    [ -z "${GITHUB_OUTPUT:-}" ] || echo "skipped=true" >> "$GITHUB_OUTPUT"
    return 3
  fi
  copy_build || return 1
  [ "$folder" = main ] || return 0
  ls -A "$build_dir" > "$work/.main-paths" || return 1
  heal_previews "$1"
}

# errexit is off when called left of ||, so every step returns explicitly.
attempt() {
  local has_remote=0 old_sha="" rc=0 live
  remote_has_gh_pages && has_remote=1
  if [ $prune = 1 ] && [ $has_remote = 0 ]; then echo "no gh-pages branch: nothing to prune"; return 0; fi
  rm -rf "$work"; mkdir -p "$work" || return 1
  git init -q "$work" || return 1
  g remote add target "$remote" || return 1
  if [ $has_remote = 1 ]; then
    g fetch -q --depth=1 target gh-pages || return 1
    old_sha="$(g rev-parse FETCH_HEAD)" || return 1
    g checkout -q --detach FETCH_HEAD || return 1
  fi
  live="$(live_branches)" || return 1
  apply_change "$live" || rc=$?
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
  [ ! -e "$work.fatal" ] || { echo "$verb failed (not retrying)"; exit 1; }
  echo "attempt $i failed"
  [ "$i" -lt 5 ] && sleep $((3 + RANDOM % 8))
done
echo "$verb failed after 5 attempts"; exit 1
