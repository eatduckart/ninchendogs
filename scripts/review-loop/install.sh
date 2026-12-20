#!/usr/bin/env bash
# install.sh: build or refresh the reviewer home for review-loop.sh (Git Bash). See README.md.
# Creates the folders, makes the mirror clone if it is absent (LFS pointers only, no checkout),
# fetches origin main, and copies scripts/review-loop/ from origin/main of the mirror, or with
# --from <checkout> from a local checkout. Idempotent; never removes state or logs.
set -u
set -o pipefail

ROOT="${REVIEW_ROOT:-$HOME/review-loop}"
FROM=""
while [ $# -gt 0 ]; do
  case "$1" in
    --from) shift; FROM="${1:-}"; [ -n "$FROM" ] || { echo "--from needs a checkout path" >&2; exit 2; } ;;
    -h|--help)
      echo "Usage: [REVIEW_ROOT=<dir>] [REVIEW_REPO=owner/name] install.sh [--from <checkout>]"
      exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export GIT_LFS_SKIP_SMUDGE=1 GIT_TERMINAL_PROMPT=0 GH_PROMPT_DISABLED=1

for t in git node gh; do
  command -v "$t" >/dev/null 2>&1 || { echo "missing tool: $t" >&2; exit 2; }
done

# The repository: REVIEW_REPO, else the origin remote of the checkout this is run from.
REPO="${REVIEW_REPO:-}"
if [ -z "$REPO" ]; then
  src="${FROM:-$HERE}"
  url=$(git -C "$ROOT/repo" remote get-url origin 2>/dev/null || git -C "$src" remote get-url origin 2>/dev/null || git remote get-url origin 2>/dev/null || true)
  REPO=$(printf '%s\n' "$url" | sed -E 's#^.*github\.com[:/]+##; s#\.git$##; s#/+$##')
fi
case "$REPO" in */*) ;; *) echo "could not tell the repository; set REVIEW_REPO=owner/name" >&2; exit 2 ;; esac

mkdir -p "$ROOT/config" "$ROOT/state" "$ROOT/logs" "$ROOT/wt"

if [ ! -d "$ROOT/repo/.git" ]; then
  echo "Making the mirror clone of $REPO in $ROOT/repo (no checkout, LFS pointers only)"
  git clone --quiet --no-checkout "https://github.com/$REPO.git" "$ROOT/repo" || { echo "the clone did not complete" >&2; exit 1; }
fi
git -C "$ROOT/repo" config core.autocrlf false
git -C "$ROOT/repo" config core.quotepath off
echo "Fetching origin main"
git -C "$ROOT/repo" fetch --quiet --no-tags origin "+refs/heads/main:refs/remotes/origin/main" || { echo "the fetch did not complete" >&2; exit 1; }

# Copy the scripts and config into a staging folder first, then into place.
stage="$ROOT/state/install-stage"
rm -rf "$stage"; mkdir -p "$stage"
if [ -n "$FROM" ]; then
  [ -f "$FROM/scripts/review-loop/review-loop.sh" ] || { echo "no scripts/review-loop/ in $FROM" >&2; exit 2; }
  cp -R "$FROM/scripts/review-loop/." "$stage/"
  echo "Copied scripts/review-loop/ from the checkout $FROM"
else
  if ! git -C "$ROOT/repo" cat-file -e "origin/main:scripts/review-loop/review-loop.sh" 2>/dev/null; then
    echo "origin/main has no scripts/review-loop/ yet; run again with --from <checkout>" >&2
    rm -rf "$stage"; exit 2
  fi
  git -C "$ROOT/repo" -c core.autocrlf=false archive --format=tar "origin/main" scripts/review-loop | tar -x -C "$stage" \
    || { echo "the copy did not complete" >&2; rm -rf "$stage"; exit 1; }
  mv "$stage/scripts/review-loop/"* "$stage/" || { echo "the copy did not complete" >&2; rm -rf "$stage"; exit 1; }
  rm -rf "$stage/scripts"
  echo "Copied scripts/review-loop/ from origin/main ($(git -C "$ROOT/repo" rev-parse --short=10 origin/main))"
fi
for f in "$stage"/*; do
  [ -f "$f" ] && cp "$f" "$ROOT/"
done
cp "$stage/config/"* "$ROOT/config/"
rm -rf "$stage"
touch "$ROOT/state/reviewed.tsv" "$ROOT/state/attempts.tsv"

cat <<EOF

The reviewer home is ready: $ROOT (repository $REPO).
Next, in Git Bash:
  bash "$ROOT/selftest.sh"                          # offline checks, nothing posted
  bash "$ROOT/review-loop.sh" --no-model            # plumbing, no model turn, nothing posted
  bash "$ROOT/review-loop.sh" --dry-run --pr <n>    # one real review printed (name a ready head)
  bash "$ROOT/review-loop.sh"                       # the loop, every 5 minutes (REVIEW_ROLE=second)
  REVIEW_ROLE=cover bash "$ROOT/review-loop.sh"     # also cover as primary reviewer
  touch "$ROOT/STOP"                                # stop; remove the file before the next start
EOF
