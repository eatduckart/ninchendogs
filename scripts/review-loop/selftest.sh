#!/usr/bin/env bash
# selftest.sh: offline checks of the pure parts of the review loop, with small fixtures in a
# temp folder: path matching, comment rendering, the wording screen, the rounds counter, the
# carry-forward decision and the patch id. No network, no model, nothing posted.
# The wording screen uses made-up names from REVIEW_SELFTEST_NAMES (comma separated); never put
# a real roster name there.
set -u
set -o pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
export REVIEW_ROOT="$TMP/home"
# shellcheck source=review-loop.sh
. "$HERE/review-loop.sh"
mkdir -p "$STATEDIR" "$LOGDIR"
LISTS="$HERE/config"

PASSES=0; MISMATCHES=0
check() { # name expected actual
  if [ "$2" = "$3" ]; then PASSES=$((PASSES + 1)); printf 'ok        %s\n' "$1"
  else MISMATCHES=$((MISMATCHES + 1)); printf 'mismatch  %s: expected [%s], got [%s]\n' "$1" "$2" "$3"; fi
}
yes_no() { if "$@"; then echo yes; else echo no; fi; }
one_path() { printf '%s\n' "$1" > "$TMP/paths.txt"; echo "$TMP/paths.txt"; }

# --- 1. Path matching against the two lists ---------------------------------------------------
for c in \
  "risky src/sim/world.ts yes" "risky src/save/store.ts yes" "risky src/ui/types.ts yes" \
  "risky src/types.ts yes" "risky src/engine/types.ts yes" "risky src/ui/App.tsx no" \
  "risky .github/workflows/pr.yml yes" "risky scripts/review-loop/review-loop.sh yes" \
  "risky firestore.rules yes" "risky firestore.rules.bak no" "risky docs/DESIGN.md no" \
  "risky REVIEW.md yes" "risky docs/REVIEW.md no" "risky src/scenes/home/layout.ts yes" \
  "risky src/scenes/home/props.ts no" "risky types.ts no" \
  "xhigh src/save/store.ts yes" "xhigh src/engine/loaders.ts yes" "xhigh src/dogs/types.ts no" \
  "xhigh src/pwa/update.ts yes" "xhigh src/ui/types.ts no"; do
  set -- $c
  if [ "$1" = risky ]; then list="$LISTS/risky-paths.txt"; else list="$LISTS/xhigh-paths.txt"; fi
  check "path $1 $2" "$3" "$(yes_no paths_match "$list" "$(one_path "$2")")"
done
printf 'docs/a.md\nsrc/ui/b.ts\n' > "$TMP/many.txt"
check "path list with no risky entry" no "$(yes_no paths_match "$LISTS/risky-paths.txt" "$TMP/many.txt")"
printf 'docs/a.md\nsrc/sim/b.ts\n' > "$TMP/many.txt"
check "path list with one risky entry" yes "$(yes_no paths_match "$LISTS/risky-paths.txt" "$TMP/many.txt")"
check "path unreadable list leans to review" yes "$(yes_no paths_match "$TMP/no-such-list.txt" "$TMP/many.txt")"
printf '# comment\nsrc/a/*.ts   # one folder\nlib/**\n' > "$TMP/globs.txt"
check "glob star stays in one folder" no "$(yes_no paths_match "$TMP/globs.txt" "$(one_path src/a/b/c.ts)")"
check "glob star in its folder" yes "$(yes_no paths_match "$TMP/globs.txt" "$(one_path src/a/c.ts)")"
check "glob double star" yes "$(yes_no paths_match "$TMP/globs.txt" "$(one_path lib/x/y/z.txt)")"

# --- 2. Verdict comment rendering ---------------------------------------------------------------
SHA=0123456789abcdef0123456789abcdef01234567
envelope() { # file status verdict blocking-count screening-result
  node -e '
    const [, file, status, verdict, n, scr] = process.argv;
    const blocking = Array.from({ length: Number(n) }, (_, i) => ({ file: "src/a.ts", line: i + 1, title: "Needs attention", detail: "Ask @someone. Detail " + i }));
    const v = { verdict, summary: "A short summary.", blocking, screening: { applies: scr !== "not_applicable", result: scr, items: scr === "not_applicable" ? [] : [{ section: "8.1", result: scr, note: "A note" }] }, tests_to_add: [], not_verified: ["Device behaviour"] };
    require("fs").writeFileSync(file, JSON.stringify({ status, structured_output: v }));
  ' "$1" "$2" "$3" "$4" "$5"
}
envelope "$TMP/e1.json" SUCCESS pass 0 not_applicable
check "render pass" "done:pass:0" "$(node "$LIB" render "$TMP/e1.json" "$TMP/c1.md" "$SHA" "REVIEW second" "Second opinion" gemini-4-neon-high)"
check "render pass first line" "REVIEW second head=$SHA verdict=pass" "$(head -n 1 "$TMP/c1.md")"
envelope "$TMP/e2.json" SUCCESS pass 2 pass
check "render blocking makes changes" "done:changes:2" "$(node "$LIB" render "$TMP/e2.json" "$TMP/c2.md" "$SHA" "REVIEW primary|by=gemini" "Primary review (covering)" gemini-4-neon-xhigh)"
check "render cover first line" "REVIEW primary head=$SHA verdict=changes by=gemini" "$(head -n 1 "$TMP/c2.md")"
check "render neutralises at signs" 0 "$(grep -c '@' "$TMP/c2.md")"
check "render lists the blocking items" 2 "$(grep -c '^- `src/a.ts:' "$TMP/c2.md")"
envelope "$TMP/e3.json" SUCCESS pass 0 flag
check "render screening flag makes changes" "done:changes:0" "$(node "$LIB" render "$TMP/e3.json" "$TMP/c3.md" "$SHA" "REVIEW second" "Second opinion" m)"
envelope "$TMP/e4.json" WAITING pass 0 pass
check "render waiting is a try" "attempt:status-WAITING" "$(node "$LIB" render "$TMP/e4.json" "$TMP/c4.md" "$SHA" "REVIEW second" "Second opinion" m)"
printf 'not json' > "$TMP/e5.json"
check "render unparsed is a try" "attempt:unparsed" "$(node "$LIB" render "$TMP/e5.json" "$TMP/c5.md" "$SHA" "REVIEW second" "Second opinion" m)"
node -e 'require("fs").writeFileSync(process.argv[1], JSON.stringify({ status: "SUCCESS", structured_output: { verdict: "maybe" } }))' "$TMP/e6.json"
check "render unexpected verdict is a try" "attempt:unexpected-verdict" "$(node "$LIB" render "$TMP/e6.json" "$TMP/c6.md" "$SHA" "REVIEW second" "Second opinion" m)"

# --- 3. Wording screen with made-up names --------------------------------------------------------
NAMES="${REVIEW_SELFTEST_NAMES:-Zephyr,Quillon}"
printf '%s\n' "$NAMES" | tr ',' '\n' | sed '/^$/d' > "$TMP/names.txt"
N1=$(sed -n 1p "$TMP/names.txt"); N2=$(sed -n 2p "$TMP/names.txt"); N2="${N2:-$N1}"
W="$LISTS/wording-watchlist.txt"
screen_of() { printf '%b' "$1" > "$TMP/s-in.md"; node "$LIB" screen "$TMP/s-in.md" "$TMP/names.txt" "$W" "$TMP/s-out.md"; }
check "screen clear when apart" clear "$(screen_of "REVIEW second head=$SHA verdict=pass\n\n$N1 naps on the rug. The old test was removed.\n")"
check "screen name and word in one sentence" "screened:1" "$(screen_of "REVIEW second head=$SHA verdict=changes\n\n$N2 is left near the bowl. Fine otherwise.\n")"
check "screen keeps only the marker line" "REVIEW second head=$SHA verdict=changes" "$(head -n 1 "$TMP/s-out.md")"
check "screen posts no name" 0 "$(grep -c -i -w -F "$N2" "$TMP/s-out.md")"
check "screen table cells are apart" clear "$(screen_of "| 8.1 | pass | $N1 breathes while paused |\n")"
check "screen identifiers count" "screened:1" "$(screen_of "Calls ${N1,,}Pack.reset() on load.\n")"
check "screen phrases" "screened:1" "$(screen_of "$N1 went to sleep on the rug.\n")"
check "screen whole words only" clear "$(screen_of "$N1 passes outdoors? No: $N1 outputs.\n")"
check "screen ignores case" "screened:1" "$(screen_of "${N1^^} FAILED here.\n")"
check "screen pack folder in a path is a location" clear "$(screen_of "\`src/dogs/${N1,,}/pack.ts:12\` leaves out a test.\n")"
check "screen name outside the path still counts" "screened:1" "$(screen_of "\`src/dogs/x/pack.ts\`: $N1 is left out.\n")"
fails=0; while IFS= read -r nm; do grep -q -i -w -F "$nm" "$W" && fails=1; done < "$TMP/names.txt"
check "watchlist holds no placeholder name" 0 "$fails"
# When run from a checkout, also check the watchlist against the roster there (names read at run
# time, never written here).
if [ -d "$HERE/../../src/dogs" ]; then
  sed -n -E "s/^  name: *['\"]([^'\"]+)['\"].*/\\1/p" "$HERE"/../../src/dogs/*/pack.ts > "$TMP/roster.txt" 2>/dev/null
  fails=0; while IFS= read -r nm; do [ -n "$nm" ] && grep -q -i -w -F "$nm" "$W" && fails=1; done < "$TMP/roster.txt"
  check "watchlist holds no roster name" 0 "$fails"
  fails=0; while IFS= read -r nm; do [ -n "$nm" ] && grep -q -i -w -F "$nm" "$LISTS/PROMPT.md" && fails=1; done < "$TMP/roster.txt"
  check "prompt holds no roster name" 0 "$fails"
fi

# --- 4. Rounds counter -----------------------------------------------------------------------------
: > "$STATE"
record 7 aaaa review/second changes u1
record 7 bbbb review/second changes u2
record 7 bbbb review/second changes u2b
record 7 cccc review/primary changes u3
record 8 dddd review/second changes u4
record 7 eeee review/second pass u5
check "rounds counts distinct heads plus this one" 3 "$(rounds 7 review/second ffff)"
check "rounds does not count the same head twice" 2 "$(rounds 7 review/second aaaa)"
check "rounds per status" 2 "$(rounds 7 review/primary ffff)"
check "rounds per pull request" 1 "$(rounds 9 review/second ffff)"
check "rounds third reaches the limit" yes "$(yes_no [ "$(rounds 7 review/second ffff)" -ge "$MAX_ROUNDS" ])"

# --- 5. Carry-forward decision ---------------------------------------------------------------------
: > "$STATE"
record 7 p1p1 review/second pass u1 PIDX
record 7 p2p2 review/second changes u2 PIDY
record 7 p3p3 review/primary pass u3 PIDZ
record 8 p4p4 review/second pass u4 PIDW
check "carry from an earlier pass" p1p1 "$(carry_from 7 review/second PIDX)"
check "carry not from changes" "" "$(carry_from 7 review/second PIDY)"
check "carry not across statuses" "" "$(carry_from 7 review/second PIDZ)"
check "carry not across pull requests" "" "$(carry_from 7 review/second PIDW)"
check "carry not without a patch id" "" "$(carry_from 7 review/second -)"
record 7 p5p5 review/second pass u5 PIDX
check "carry from the newest pass" p5p5 "$(carry_from 7 review/second PIDX)"

# --- 6. Patch id: merging main keeps it, a new change does not --------------------------------------
G="$TMP/git"; mkdir -p "$G"
g() { git -C "$G" -c user.name=selftest -c user.email=selftest@localhost -c commit.gpgsign=false -c core.autocrlf=false "$@" >/dev/null 2>&1; }
g init -q -b main
printf 'one\n' > "$G/a.txt"; printf 'x\n' > "$G/b.txt"; g add -A; g commit -q -m base
g checkout -q -b feature; printf 'one\ntwo\n' > "$G/a.txt"; g commit -q -am change
H1=$(git -C "$G" rev-parse HEAD)
g checkout -q main; printf 'y\n' > "$G/b.txt"; g commit -q -am main-moves
g checkout -q feature; g merge -q --no-edit main
H2=$(git -C "$G" rev-parse HEAD)
printf 'one\ntwo\nthree\n' > "$G/a.txt"; g commit -q -am more
H3=$(git -C "$G" rev-parse HEAD)
P1=$(patch_id "$G" main "$H1"); P2=$(patch_id "$G" main "$H2"); P3=$(patch_id "$G" main "$H3")
check "patch id is computed" yes "$(yes_no [ "$P1" != "-" ])"
check "patch id same after merging main" "$P1" "$P2"
check "patch id differs after a new change" yes "$(yes_no [ "$P1" != "$P3" ])"

# --- 7. Posting with a stand-in gh (a shell function; nothing leaves this PC) -------------------
REPO=example/repo; DRY=0; AGAIN=""
GH_CALLS="$TMP/gh-calls.txt"; GH_STATUS_RC=0
gh() {
  printf '%s\n' "$*" >> "$GH_CALLS"
  case "$1 $2" in
    "pr view") echo "https://example.invalid/old-comment" ;;
    "pr comment") echo "https://example.invalid/new-comment" ;;
    "api -X") return "$GH_STATUS_RC" ;;
  esac
}
printf 'body\n' > "$TMP/post.md"
: > "$GH_CALLS"
check "post reuses an earlier comment with the same first line" "https://example.invalid/old-comment" "$(post_comment 7 "$TMP/post.md" "REVIEW second head=$SHA" "$SHA")"
AGAIN="$SHA"; : > "$GH_CALLS"
check "post under --again always posts a new comment" "https://example.invalid/new-comment" "$(post_comment 7 "$TMP/post.md" "REVIEW second head=$SHA" "$SHA")"
check "post under --again does not look up old comments" 0 "$(grep -c '^pr view' "$GH_CALLS")"
AGAIN=""
RUN="$TMP/run"; mkdir -p "$RUN"; MIRROR="$TMP/no-mirror"
printf 'REVIEW second head=%s verdict=pass\n\nAll clear.\n' "$SHA" > "$RUN/comment.full.md"
: > "$STATE"; GH_STATUS_RC=1
finish 7 "$SHA" review/second "REVIEW second" pass 0 "$RUN" PIDQ "-" > /dev/null
check "status call not through: try again next cycle" "retry:status" "$RESULT"
check "status call not through: head not recorded" no "$(yes_no reviewed 7 "$SHA")"
GH_STATUS_RC=0
finish 7 "$SHA" review/second "REVIEW second" pass 0 "$RUN" PIDQ "-" > /dev/null
check "status call through: done" "done:pass" "$RESULT"
check "status call through: head recorded" yes "$(yes_no reviewed 7 "$SHA")"
unset -f gh

echo
echo "selftest: $PASSES ok, $MISMATCHES mismatched"
[ "$MISMATCHES" = 0 ]
