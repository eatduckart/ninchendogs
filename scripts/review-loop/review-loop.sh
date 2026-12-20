#!/usr/bin/env bash
# review-loop.sh: the Gemini Neon review loop (Git Bash on Windows 11). See README.md.
# Reviews each ready head commit that needs it once, read-only, in a scratch worktree of a
# separate mirror clone; posts one comment and sets one commit status. It never enters the
# main checkout, never runs pull request code, and never writes to GitHub in --dry-run or
# --no-model. Sourcing this file (as selftest.sh does) defines the functions and runs nothing.
set -u
set -o pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The home: REVIEW_ROOT, else the folder this script sits in when it holds a mirror clone
# (an installed copy), else ~/review-loop.
if [ -n "${REVIEW_ROOT:-}" ]; then ROOT="$REVIEW_ROOT"
elif [ -d "$HERE/repo/.git" ]; then ROOT="$HERE"
else ROOT="$HOME/review-loop"; fi
REPO="${REVIEW_REPO:-}"
ROLE="${REVIEW_ROLE:-second}"
PREFIXES="${REVIEW_PREFIXES:-codex/ claude/}"
MODEL="${REVIEW_MODEL:-gemini-4-neon-high}"
MODEL_RISKY="${REVIEW_MODEL_RISKY:-gemini-4-neon-xhigh}"
AGENT_MODE="${REVIEW_AGENT_MODE:-plan}"
INTERVAL_MIN="${REVIEW_INTERVAL_MIN:-5}"
PRINT_TIMEOUT="${REVIEW_PRINT_TIMEOUT:-25m}"
HARD_TIMEOUT_S="${REVIEW_HARD_TIMEOUT_S:-1800}"
MAX_ATTEMPTS="${REVIEW_MAX_ATTEMPTS:-3}"
MAX_ROUNDS="${REVIEW_MAX_ROUNDS:-3}"
MIN_5H="${REVIEW_MIN_5H:-0.10}"
MIN_WEEK="${REVIEW_MIN_WEEK:-0.05}"
MAX_DIFF_BYTES="${REVIEW_MAX_DIFF_BYTES:-600000}"
BINDING_DOCS="${REVIEW_BINDING_DOCS:-}"   # empty: read config/binding-docs.txt
AGY="${AGY:-agy}"
ASK="Read the file _review_input/PROMPT.md in this workspace and follow it exactly."

DRY=0; ONCE=0; DRAFTS=0; NOMODEL=0; AGAIN=""; ONLY_PR=""; AGAIN_MOVED=0
RESULT=""; LAST_CTX="review/second"; BASE_REF="main"

set_paths() {
  LIB="$HERE/review-lib.mjs"
  MIRROR="$ROOT/repo"; WT="$ROOT/wt"; STATEDIR="$ROOT/state"; LOGDIR="$ROOT/logs"; CFG="$ROOT/config"
  LOCK="$ROOT/lock.d"; STOP="$ROOT/STOP"
  STATE="$STATEDIR/reviewed.tsv"; ATTEMPTS="$STATEDIR/attempts.tsv"
  STALE_MIN=$(( HARD_TIMEOUT_S / 60 + INTERVAL_MIN + 15 ))
}
set_paths
export GIT_LFS_SKIP_SMUDGE=1 GIT_TERMINAL_PROMPT=0 GH_PROMPT_DISABLED=1 NO_COLOR=1

usage() {
  cat <<'EOF'
Usage: review-loop.sh [--no-model] [--dry-run] [--once] [--include-drafts] [--again <sha>] [--pr <n>]
  --no-model        plumbing only: no model turn, nothing posted, no state written (implies --once)
  --dry-run         real review turns, printed, nothing posted, no state written (implies --once)
  --once            one cycle, then exit
  --include-drafts  review draft pull requests too
  --again <sha>     review this head commit again (ignores its state lines and its status)
  --pr <n>          consider only pull request <n> (any state; useful with --no-model)
Environment: REVIEW_ROOT REVIEW_REPO REVIEW_ROLE (second|cover) REVIEW_PREFIXES REVIEW_MODEL
  REVIEW_MODEL_RISKY REVIEW_AGENT_MODE (plan|default) REVIEW_INTERVAL_MIN REVIEW_PRINT_TIMEOUT
  REVIEW_HARD_TIMEOUT_S REVIEW_MAX_ATTEMPTS REVIEW_MAX_ROUNDS REVIEW_MIN_5H REVIEW_MIN_WEEK
  REVIEW_MAX_DIFF_BYTES REVIEW_BINDING_DOCS AGY. Defaults are in README.md.
EOF
}

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
log() {
  if [ -d "$LOGDIR" ]; then printf '%s %s\n' "$(now)" "$*" | tee -a "$LOGDIR/loop.log"
  else printf '%s %s\n' "$(now)" "$*"; fi
}
heartbeat() { printf 'bash %s %s\n' "$$" "$(now)" > "$LOCK/heartbeat"; }

enter_lock() {
  if [ -d "$LOCK" ]; then
    local t hb age
    t=$(date +%s); hb=$(stat -c %Y "$LOCK/heartbeat" 2>/dev/null || echo 0)
    age=$(( (t - hb) / 60 ))
    if [ "$age" -lt "$STALE_MIN" ]; then return 1; fi
    rm -rf "$LOCK"
  fi
  mkdir "$LOCK" 2>/dev/null || return 1
  heartbeat
}

# owner/name from a GitHub remote URL (https or ssh).
repo_from_url() { printf '%s\n' "$1" | sed -E 's#^.*github\.com[:/]+##; s#\.git$##; s#/+$##'; }

# --- Path lists ------------------------------------------------------------------------------

# paths_match <list-file> <paths-file> [out-file]: true when a path matches. An unreadable list
# also counts as a match, so a hiccup leans towards more review, never less.
paths_match() {
  local out="${3:-/dev/null}" rc
  node "$LIB" match "$1" "$2" > "$out" 2>/dev/null
  rc=$?
  [ "$rc" = 0 ] || [ "$rc" -ge 2 ]
}

# config_file <name> <base> <run-dir>: the base branch copy of a config list when it exists
# (a pull request cannot change its own classification), else the reviewer home's copy.
config_file() {
  local name="$1" base="$2" dest="$3/base-config-$1"
  if git -C "$MIRROR" show "origin/$base:scripts/review-loop/config/$name" > "$dest" 2>/dev/null && [ -s "$dest" ]; then
    printf '%s\n' "$dest"
  else
    printf '%s\n' "$CFG/$name"
  fi
}

binding_docs() {
  if [ -n "$BINDING_DOCS" ]; then printf '%s\n' $BINDING_DOCS; return; fi
  sed -e 's/#.*$//' -e 's/[[:space:]]*$//' -e 's/^[[:space:]]*//' "$CFG/binding-docs.txt" 2>/dev/null | grep -v '^$'
}

# roster_names <ref> <out-file>: the name field of every pack on <ref>, one per line.
roster_names() {
  local ref="$1" out="$2" d
  : > "$out"
  for d in $(git -C "$MIRROR" ls-tree -d --name-only "$ref" src/dogs/ 2>/dev/null); do
    git -C "$MIRROR" show "$ref:$d/pack.ts" 2>/dev/null \
      | sed -n -E "s/^  name: *['\"]([^'\"]+)['\"].*/\\1/p" >> "$out"
  done
}

# --- State files -------------------------------------------------------------------------------
# reviewed.tsv: pr, sha, context, verdict, time, url, patch id, note
# attempts.tsv: pr, sha, time, reason

reviewed() { awk -F'\t' -v n="$1" -v s="$2" '$1==n && $2==s {f=1} END{exit f?0:1}' "$STATE"; }
attempts() { awk -F'\t' -v n="$1" -v s="$2" '$1==n && $2==s {c++} END{print c+0}' "$ATTEMPTS"; }
add_attempt() { printf '%s\t%s\t%s\t%s\n' "$1" "$2" "$(now)" "$3" >> "$ATTEMPTS"; }
record() { printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$4" "$(now)" "${5:--}" "${6:--}" "${7:--}" >> "$STATE"; }

# rounds <pr> <context> <sha>: changes verdicts on this pull request, counting <sha> as one more.
rounds() {
  awk -F'\t' -v n="$1" -v c="$2" -v s="$3" '
    $1==n && $3==c && $4=="changes" && $2!=s && !seen[$2]++ {k++}
    END {print k+1}' "$STATE"
}

# carry_from <pr> <context> <patch-id>: the newest earlier head of this pull request whose
# verdict was pass and whose own change has the same patch id; empty when there is none.
carry_from() {
  [ -n "$3" ] && [ "$3" != "-" ] || return 0
  awk -F'\t' -v n="$1" -v c="$2" -v p="$3" '$1==n && $3==c && $4=="pass" && $7==p {s=$2} END{if (s) print s}' "$STATE"
}

# patch_id <git-dir> <base-ref> <sha>: patch id of the diff from the merge base to <sha>.
patch_id() {
  local id
  id=$(git -C "$1" diff --no-color --no-ext-diff --no-textconv "$2...$3" 2>/dev/null | git -C "$1" patch-id --stable 2>/dev/null | awk '{print $1; exit}')
  printf '%s\n' "${id:--}"
}

# --- GitHub (every write goes through these two and stops in --dry-run and --no-model) -------

status_of() { # sha context -> the current state of that context, empty when it has none
  # pipefail makes a gh hiccup a non-zero return, so the caller tries again next cycle.
  gh api "repos/$REPO/commits/$1/status" --jq ".statuses[] | select(.context==\"$2\") | .state" 2>/dev/null | head -n 1
}

set_status() { # sha context state description [url]
  if [ "$DRY" = 1 ]; then log "dry-run: would set $2 to $3 ($4) on ${1:0:10}"; return 0; fi
  local args=(-X POST "repos/$REPO/statuses/$1" -f state="$3" -f context="$2" -f description="$4")
  if [ -n "${5:-}" ]; then args+=(-f target_url="$5"); fi
  gh api "${args[@]}" >/dev/null 2>&1 || { log "the status call on ${1:0:10} did not go through"; return 1; }
}

post_comment() { # pr comment-file first-line sha -> prints the comment URL
  if [ "$DRY" = 1 ]; then return 0; fi
  local url=""
  # A head reviewed again with --again always gets its new comment; otherwise an earlier comment
  # with the same first line (a post whose status call did not go through) is reused.
  [ -n "$AGAIN" ] && [ "$4" = "$AGAIN" ] || url=$(gh pr view "$1" -R "$REPO" --json comments --jq ".comments[] | select(.body | startswith(\"$3\")) | .url" 2>/dev/null | head -n 1)
  if [ -z "$url" ]; then
    url=$(gh pr comment "$1" -R "$REPO" --body-file "$2" 2>/dev/null | tail -n 1) || return 1
  fi
  printf '%s\n' "$url"
}

quota_ok() {
  local f="$STATEDIR/usage.json" rc
  if ! "$AGY" usage --json > "$f" 2>/dev/null < /dev/null; then log "allowance could not be read (agy usage did not answer); going on"; return 0; fi
  node "$LIB" quota "$f" "$MIN_5H" "$MIN_WEEK" > "$f.txt" 2>/dev/null
  rc=$?
  if [ "$rc" = 1 ]; then log "allowance under the floor ($(cat "$f.txt")); picking nothing up"; return 1; fi
  if [ "$rc" -ge 2 ]; then log "allowance could not be read (the usage answer has an unrecognised shape, see $f); going on"; fi
  return 0
}

# --- One head commit -----------------------------------------------------------------------------

cleanup_wt() { # pr sha
  local wt="$WT/pr-$1-${2:0:10}"
  if [ -d "$wt" ]; then git -C "$MIRROR" worktree remove --force "$wt" >/dev/null 2>&1 || rm -rf "$wt"; fi
  git -C "$MIRROR" worktree prune >/dev/null 2>&1
}

# finish <pr> <sha> <context> <marker> <verdict> <blocking> <run> <patch-id> <note>
# Wording screen, then the comment, the status and the state line.
finish() {
  local n="$1" sha="$2" ctx="$3" marker="$4" verdict="$5" count="$6" run="$7" pid="$8" note="$9"
  local short="${sha:0:10}" label state desc r screen first url
  if [ "$ctx" = review/second ]; then label="Second opinion"; else label="Primary review (covering)"; fi
  if [ "$verdict" = pass ]; then
    state=success; desc="$label: pass"
    if [ -n "$note" ] && [ "$note" != "-" ]; then desc="$label: pass, carried from ${note#carried=}"; desc="${desc:0:120}"; fi
  else
    state=failure; desc="$label: changes requested ($count blocking)"
    r=$(rounds "$n" "$ctx" "$sha")
    if [ "$r" -ge "$MAX_ROUNDS" ]; then state=error; desc="Three rounds; waiting for the owner"; fi
  fi
  roster_names "origin/$BASE_REF" "$run/roster.txt"
  if [ ! -s "$run/roster.txt" ]; then
    # No roster could be read: post the short form so nothing unscreened goes out.
    first=$(head -n 1 "$run/comment.full.md")
    printf '%s\n\nThe full text of this review is kept in the local log on the reviewer'"'"'s PC, where the owner can read it.\n' "$first" > "$run/comment.md"
    screen="no-roster"
  else
    screen=$(node "$LIB" screen "$run/comment.full.md" "$run/roster.txt" "$(config_file wording-watchlist.txt "$BASE_REF" "$run")" "$run/comment.md" 2>/dev/null) \
      || { cp "$run/comment.full.md" "$run/comment.md.unscreened"; first=$(head -n 1 "$run/comment.full.md"); printf '%s\n\nThe full text of this review is kept in the local log on the reviewer'"'"'s PC, where the owner can read it.\n' "$first" > "$run/comment.md"; screen="screen-unavailable"; }
  fi
  printf '%s\n' "$screen" > "$run/screen.txt"
  rm -f "$run/roster.txt"
  first=$(head -n 1 "$run/comment.md")
  if [ "$DRY" = 1 ]; then
    log "dry-run: PR $n at $short would get $ctx $state ($desc); wording screen: $screen; comment:"
    cat "$run/comment.md"
    RESULT="dry:$verdict"; return
  fi
  url=$(post_comment "$n" "$run/comment.md" "$first" "$sha") || { RESULT="retry:comment"; return; }
  set_status "$sha" "$ctx" "$state" "$desc" "$url" || { RESULT="retry:status"; return; }
  record "$n" "$sha" "$ctx" "$verdict" "$url" "$pid" "$note"
  rm -f "$STATEDIR/queued-${ctx//\//-}-$n-$short"
  log "PR $n at $short: $ctx $state, $verdict (screen: $screen) ${url:-}"
  RESULT="done:$verdict"
}

review_head() { # pr sha branch base
  local n="$1" sha="$2" branch="$3" base="$4"
  local short="${sha:0:10}" wt run in rc out verdict count ctx marker model pid earlier size d st queued risky=0 xhigh=0
  BASE_REF="$base"
  wt="$WT/pr-$n-$short"; in="$wt/_review_input"; run="$LOGDIR/pr-$n-$short"
  if [ "$sha" = "$AGAIN" ] && [ "$AGAIN_MOVED" = 0 ] && [ -d "$run" ] && [ "$DRY" = 0 ]; then
    mv "$run" "$run.again-$(date -u +%Y%m%dT%H%M%SZ)"; AGAIN_MOVED=1
  fi
  mkdir -p "$run"
  git -C "$MIRROR" fetch --quiet --no-tags origin "+refs/heads/$base:refs/remotes/origin/$base" "+refs/pull/$n/head:refs/review/pr-$n" >>"$run/git.log" 2>&1 || { RESULT="retry:fetch"; return; }
  if [ "$(git -C "$MIRROR" rev-parse "refs/review/pr-$n" 2>/dev/null)" != "$sha" ]; then RESULT="retry:head-moved"; return; fi
  git -C "$MIRROR" -c core.quotepath=off diff --name-only --no-renames "origin/$base...$sha" > "$run/changed-files.txt" 2>>"$run/git.log" || { RESULT="retry:diff"; return; }
  if paths_match "$(config_file risky-paths.txt "$base" "$run")" "$run/changed-files.txt" "$run/risky-files.txt"; then risky=1; fi
  if paths_match "$(config_file xhigh-paths.txt "$base" "$run")" "$run/changed-files.txt"; then xhigh=1; fi

  case "$branch" in claude/*) d=1 ;; *) d=0 ;; esac
  if [ "$risky" = 1 ] || [ "$d" = 1 ]; then
    ctx="review/second"; marker="REVIEW second"
  elif [ "$ROLE" = cover ]; then
    ctx="review/primary"; marker="REVIEW primary|by=gemini"
  else
    RESULT="skip:not-for-the-second-opinion"; return
  fi
  queued="$STATEDIR/queued-${ctx//\//-}-$n-$short"
  LAST_CTX="$ctx"
  st=$(status_of "$sha" "$ctx") || { RESULT="retry:status-read"; return; }
  if [ "$sha" != "$AGAIN" ]; then
    case "$st" in
      success|failure)
        log "PR $n at $short: $ctx is already $st; nothing to add"
        if [ "$DRY" = 0 ]; then record "$n" "$sha" "$ctx" "elsewhere-$st"; fi
        RESULT="skip:reviewed"; return ;;
    esac
    if [ "$ctx" = review/primary ] && [ -n "$st" ] && [ ! -e "$queued" ]; then
      RESULT="skip:primary-under-way"; return
    fi
  fi
  if [ "$xhigh" = 1 ]; then model="$MODEL_RISKY"; else model="$MODEL"; fi
  pid=$(patch_id "$MIRROR" "origin/$base" "$sha")
  log "PR $n at $short ($branch): $ctx, risky=$risky, model $model, $(wc -l < "$run/changed-files.txt" | tr -d ' ') changed paths"

  earlier=$(carry_from "$n" "$ctx" "$pid")
  if [ -n "$earlier" ] && [ "$sha" != "$AGAIN" ] && [ "$earlier" != "$sha" ]; then
    local first="${marker%%|*} head=$sha verdict=pass"
    case "$marker" in *"|"*) first="$first ${marker#*|}" ;; esac
    first="$first carried=$earlier"
    printf '%s\n\nThe change on this branch at `%s` is the same as at `%s` (the same patch id from the merge base), which passed, so that verdict is carried forward without a new review.\n' "$first" "$short" "${earlier:0:10}" > "$run/comment.full.md"
    finish "$n" "$sha" "$ctx" "$marker" pass 0 "$run" "$pid" "carried=${earlier:0:10}"
    return
  fi

  if grep -E -q '(^|/)\.(agents|gemini)/|(^|/)(hooks|mcp_config)\.json$|(^|/)GEMINI\.md$|^_review_input/' "$run/changed-files.txt"; then
    # Agent configuration in the tree could run on this PC: hold it for the owner, no model run.
    { printf '%s head=%s verdict=changes' "${marker%%|*}" "$sha"; case "$marker" in *"|"*) printf ' %s' "${marker#*|}" ;; esac
      printf '\n\nHeld for the owner: this change touches agent configuration files (`.agents/`, `.gemini/`, `hooks.json`, `mcp_config.json`, `GEMINI.md` or `_review_input/`), which the unattended reviewer does not open.\n'; } > "$run/comment.full.md"
    if [ "$DRY" = 0 ] && [ ! -e "$queued" ]; then set_status "$sha" "$ctx" pending "Held for the owner"; : > "$queued"; fi
    finish "$n" "$sha" "$ctx" "$marker" changes 1 "$run" "$pid" "held"
    return
  fi

  if [ "$sha" != "$AGAIN" ] && [ -s "$run/result.txt" ] && [ -s "$run/comment.full.md" ]; then
    out=$(cat "$run/result.txt")   # an earlier run finished this review; only posting is left
    log "PR $n at $short: using the finished review in $run"
  else
    cleanup_wt "$n" "$sha"
    git -C "$MIRROR" worktree add --quiet --detach "$wt" "$sha" >>"$run/git.log" 2>&1 || { RESULT="retry:worktree"; return; }
    rm -rf "$in"; mkdir -p "$in/base"
    cp "$CFG/PROMPT.md" "$in/PROMPT.md"
    cp "$run/changed-files.txt" "$in/changed-files.txt"
    cp "$run/risky-files.txt" "$in/risky-files.txt" 2>/dev/null || : > "$in/risky-files.txt"
    git -C "$MIRROR" -c core.quotepath=off diff --no-color --no-ext-diff --no-textconv "origin/$base...$sha" > "$run/pr.full.diff" 2>>"$run/git.log" || { RESULT="retry:diff"; return; }
    head -c "$MAX_DIFF_BYTES" "$run/pr.full.diff" > "$in/pr.diff"
    size=$(stat -c %s "$run/pr.full.diff")
    if [ "$size" -gt "$MAX_DIFF_BYTES" ]; then printf '\n[diff cut at %s of %s bytes: read the rest of the changed files in the workspace]\n' "$MAX_DIFF_BYTES" "$size" >> "$in/pr.diff"; fi
    gh pr view "$n" -R "$REPO" --json number,title,body,headRefName,headRefOid,baseRefName,additions,deletions,changedFiles > "$in/pr.json" 2>>"$run/gh.log" || { RESULT="retry:pr-view"; return; }
    {
      if [ "$ctx" = review/second ]; then echo "Job: second opinion. This verdict sets the status review/second."
      else echo "Job: covering as the primary reviewer. This verdict sets the status review/primary."; fi
      echo "Model: $model"
      echo "Binding rule files in base/ (copied from origin/$base):"
    } > "$in/role.md"
    for d in $(binding_docs); do
      if git -C "$MIRROR" show "origin/$base:$d" > "$in/base/${d//\//_}" 2>>"$run/git.log"; then
        echo "- base/${d//\//_} (from $d)" >> "$in/role.md"
      else
        rm -f "$in/base/${d//\//_}"; log "PR $n: $d is not on $base yet"
      fi
    done

    if [ "$NOMODEL" = 1 ]; then
      log "no-model: inputs ready in the scratch tree ($size diff bytes); would run one turn with $model in $AGENT_MODE mode"
      RESULT="dry:no-model"; return
    fi
    if ! quota_ok; then RESULT="retry:quota"; return; fi
    if [ "$DRY" = 0 ] && [ ! -e "$queued" ]; then
      if [ "$ctx" = review/second ]; then set_status "$sha" "$ctx" pending "Second opinion under way"
      else set_status "$sha" "$ctx" pending "Primary review (covering) under way"; fi
      : > "$queued"
    fi
    heartbeat
    local args=(-p "$ASK" --model "$model" --output-format json --json-schema "$CFG/verdict.schema.json" --settings "$CFG/review-settings.$AGENT_MODE.json" --print-timeout "$PRINT_TIMEOUT")
    if [ "$AGENT_MODE" = plan ]; then args+=(--mode plan); fi
    ( cd "$wt" && timeout -k 30 "$HARD_TIMEOUT_S" "$AGY" "${args[@]}" > "$run/agy.out.json" 2> "$run/agy.err.log" < /dev/null )
    rc=$?
    heartbeat
    if git -C "$wt" status --porcelain --untracked-files=all 2>/dev/null | grep -v '^?? _review_input/' | grep -q .; then
      log "PR $n: files in the scratch tree changed during the review; they are discarded (see $run)"
      git -C "$wt" status --porcelain --untracked-files=all > "$run/scratch-changes.txt" 2>/dev/null
    fi
    if [ "$rc" = 124 ] || [ "$rc" = 137 ]; then RESULT="attempt:timeout"; return; fi
    out=$(node "$LIB" render "$run/agy.out.json" "$run/comment.full.md" "$sha" "$marker" \
      "$([ "$ctx" = review/second ] && echo 'Second opinion' || echo 'Primary review (covering)')" "$model" 2>>"$run/gh.log") || out="attempt:render"
    case "$out" in
      done:*) printf '%s' "$out" > "$run/result.txt" ;;
      *) log "PR $n: agy exit $rc, $out"; RESULT="$out"; return ;;
    esac
  fi
  verdict=$(printf '%s' "$out" | cut -d: -f2); count=$(printf '%s' "$out" | cut -d: -f3)
  finish "$n" "$sha" "$ctx" "$marker" "$verdict" "$count" "$run" "$pid" "-"
}

review_pr() { RESULT="retry:unknown"; review_head "$@"; cleanup_wt "$1" "$2"; }

list_prs() {
  local q='[.number, .headRefOid, .headRefName, .baseRefName, .isDraft, .isCrossRepository] | @tsv'
  if [ -n "$ONLY_PR" ]; then
    gh pr view "$ONLY_PR" -R "$REPO" --json number,headRefName,headRefOid,baseRefName,isDraft,isCrossRepository --jq "$q"
  else
    gh pr list -R "$REPO" --state open --limit 100 --json number,headRefName,headRefOid,baseRefName,isDraft,isCrossRepository --jq ".[] | $q"
  fi
}

cycle() {
  local list n sha branch base draft fork short tries p ok total
  list=$(list_prs) || { log "the pull request list did not come back; next cycle"; return; }
  total=$(printf '%s' "$list" | grep -c . || true)
  log "cycle: $total pull request(s) listed, role $ROLE"
  if [ "$total" = 0 ]; then return; fi
  if [ "$NOMODEL" = 0 ] && ! quota_ok; then return; fi
  while IFS=$'\t' read -r -u 3 n sha branch base draft fork; do
    fork="${fork%$'\r'}"
    [ -n "$n" ] || continue
    ok=0; for p in $PREFIXES; do case "$branch" in "$p"*) ok=1 ;; esac; done
    if [ "$ok" = 0 ]; then continue; fi
    if [ "$fork" = true ]; then log "PR $n: from a fork; not reviewed"; continue; fi
    if [ "$draft" = true ] && [ "$DRAFTS" = 0 ]; then log "PR $n: draft; waits until ready"; continue; fi
    if [ "$sha" != "$AGAIN" ]; then
      if reviewed "$n" "$sha"; then continue; fi
      if [ "$(attempts "$n" "$sha")" -ge "$MAX_ATTEMPTS" ]; then continue; fi
    fi
    if [ -e "$STOP" ]; then return; fi
    short="${sha:0:10}"
    review_pr "$n" "$sha" "$branch" "$base"
    case "$RESULT" in
      done:*|dry:*) ;;
      skip:*) [ "$NOMODEL" = 1 ] && log "PR $n at $short: ${RESULT#skip:}" ;;
      retry:quota) log "allowance under the floor; the rest waits for the next cycle"; return ;;
      retry:*) log "PR $n at $short: will try again next cycle (${RESULT#retry:})" ;;
      *)
        if [ "$DRY" = 0 ]; then
          add_attempt "$n" "$sha" "$RESULT"
          tries=$(attempts "$n" "$sha")
          log "PR $n at $short: the review did not complete ($RESULT), try $tries of $MAX_ATTEMPTS"
          if [ "$tries" -ge "$MAX_ATTEMPTS" ]; then
            set_status "$sha" "$LAST_CTX" error "Review could not complete; waiting for the owner"
          fi
        fi ;;
    esac
  done 3<<< "$list"
}

main() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --dry-run) DRY=1; ONCE=1 ;;
      --no-model) NOMODEL=1; DRY=1; ONCE=1 ;;
      --once) ONCE=1 ;;
      --include-drafts) DRAFTS=1 ;;
      --again) shift; AGAIN="${1:-}"; ONCE=1; [ -n "$AGAIN" ] || { echo "--again needs a commit sha" >&2; exit 2; } ;;
      --pr) shift; ONLY_PR="${1:-}"; [ -n "$ONLY_PR" ] || { echo "--pr needs a number" >&2; exit 2; } ;;
      -h|--help) usage; exit 0 ;;
      *) echo "unknown option: $1" >&2; usage >&2; exit 2 ;;
    esac
    shift
  done
  case "$ROLE" in second|cover) ;; *) echo "REVIEW_ROLE must be second or cover" >&2; exit 2 ;; esac
  case "$AGENT_MODE" in plan|default) ;; *) echo "REVIEW_AGENT_MODE must be plan or default" >&2; exit 2 ;; esac
  [ -d "$MIRROR/.git" ] || { echo "no mirror clone at $MIRROR; run install.sh first" >&2; exit 2; }
  for f in "$CFG/PROMPT.md" "$CFG/verdict.schema.json" "$CFG/review-settings.$AGENT_MODE.json" "$CFG/risky-paths.txt" "$CFG/xhigh-paths.txt" "$CFG/wording-watchlist.txt" "$LIB"; do
    [ -f "$f" ] || { echo "missing $f; run install.sh" >&2; exit 2; }
  done
  if [ -z "$BINDING_DOCS" ] && [ ! -f "$CFG/binding-docs.txt" ]; then echo "missing $CFG/binding-docs.txt; run install.sh" >&2; exit 2; fi
  for t in gh git node timeout awk sed "$AGY"; do
    command -v "$t" >/dev/null 2>&1 || { echo "missing tool: $t" >&2; exit 2; }
  done
  if [ -z "$REPO" ]; then REPO=$(repo_from_url "$(git -C "$MIRROR" remote get-url origin 2>/dev/null)"); fi
  case "$REPO" in */*) ;; *) echo "set REVIEW_REPO=owner/name" >&2; exit 2 ;; esac
  if [ -n "$AGAIN" ] && [ "${#AGAIN}" -lt 40 ]; then echo "--again needs the full 40-character sha" >&2; exit 2; fi
  mkdir -p "$WT" "$STATEDIR" "$LOGDIR"
  touch "$STATE" "$ATTEMPTS"
  enter_lock || { echo "another review loop holds $LOCK" >&2; exit 3; }
  trap 'rm -rf "$LOCK"' EXIT
  trap 'exit 130' INT TERM
  for d in "$WT"/pr-*; do   # scratch trees from an interrupted run
    if [ -d "$d" ]; then git -C "$MIRROR" worktree remove --force "$d" >/dev/null 2>&1 || rm -rf "$d"; fi
  done
  git -C "$MIRROR" worktree prune >/dev/null 2>&1
  log "review loop started (repo=$REPO role=$ROLE prefixes=[$PREFIXES] model=$MODEL risky-model=$MODEL_RISKY mode=$AGENT_MODE dry=$DRY no-model=$NOMODEL once=$ONCE)"
  while :; do
    if [ -e "$STOP" ]; then log "STOP file found; leaving"; break; fi
    heartbeat
    cycle
    if [ "$ONCE" = 1 ]; then break; fi
    slept=0
    while [ "$slept" -lt $(( INTERVAL_MIN * 60 )) ]; do
      if [ -e "$STOP" ]; then break; fi
      sleep 15; slept=$(( slept + 15 ))
    done
  done
  log "review loop ended"
  return 0
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then main "$@"; fi
