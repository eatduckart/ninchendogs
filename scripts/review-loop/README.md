# Review loop (Gemini Neon second opinion)

**Resting since D39 (2026-12-21).** Claude's saved task `review-second` gives the second opinion now.
Once it has done one real review, a file `~/review-loop/STOP` keeps this loop at rest; never run
both. AI credits stay off. In use today from this folder: `claude-ready.mjs`, `review-lib.mjs` and
the path lists in `config/`. What follows describes the resting loop.

A polling loop on the owner's PC that asks Gemini Neon, through the Antigravity CLI (`agy -p`),
for one read-only review of each ready head commit that needs it, then posts the verdict as one
pull request comment and one commit status. It is the second opinion on risky pull requests and
on every `claude/` pull request; its cover role (`REVIEW_ROLE=cover`, first reviews too) is no longer
used. The protocol, the merge rule and the setup order are in
`docs/REVIEW-LOOP.md`; the shared checklist and the risky-path list are in `REVIEW.md`.

Everything here runs in Git Bash. There is one implementation of the loop (`review-loop.sh`);
`review-loop.ps1` only finds Git Bash and hands its arguments over.

## Files

| File | What it is |
|---|---|
| `review-loop.sh` | The loop. Lists open pull requests, picks the heads it should review, builds a scratch worktree per head in the mirror clone, runs one `agy -p` turn, screens the wording, posts one comment and sets one status |
| `review-loop.ps1` | Thin Windows PowerShell 5.1 launcher: finds Git Bash and forwards every argument to `review-loop.sh` |
| `review-lib.mjs` | Node helpers the loop and the self-test share: path matching, comment rendering, the wording screen, the allowance check |
| `claude-ready.mjs` | The no-model readiness check for Claude's scheduled tasks: one command that prints, as JSON, the heads each review task takes, the merge audit, the deploy run, the heads that need a second opinion, the packages to pre-screen, the inbox's open work and any saved prompt that differs from its printed copy. Its `watch` mode looks once a minute until a waiting task has work to do. It only reads, apart from the watch mode's own small memory file. Its pure parts are tested in `claude-ready.test.mjs` (Vitest) |
| `install.sh` | Builds or refreshes the reviewer home (`~/review-loop`): folders, the mirror clone, the scripts and config. Idempotent; never removes state or logs |
| `selftest.sh` | Offline checks of the pure parts with small fixtures in a temp folder. No network, no model, nothing posted |
| `config/PROMPT.md` | The fixed review prompt. The command line only tells the model to read it |
| `config/verdict.schema.json` | The JSON schema passed with `--json-schema`; the loop re-checks the verdict itself |
| `config/review-settings.plan.json` | Per-session `--settings` for plan mode: deny rules `command(*)`, `mcp(*)`, `read_url(*)`, `execute_url(*)`; AI credits off |
| `config/review-settings.default.json` | The same deny rules with `agentMode` pinned to default mode (the fallback) |
| `config/risky-paths.txt` | The risky-path list (the single source `REVIEW.md` points to) |
| `config/primary-high-paths.txt` | Looks and binding docs: paths that take Claude's higher-effort primary review, with no second opinion added. This loop does not read it |
| `config/xhigh-paths.txt` | The subset that gets the higher-effort model |
| `config/log-paths.txt` | The shared logs: a `claude/` pull request that changes nothing else needs no second opinion. This loop does not read it |
| `config/wording-watchlist.txt` | The copy word watchlist of `docs/LOKI.md` section 8.6, without any dog name |
| `config/binding-docs.txt` | The rule files copied from the base branch into every review (`AGENTS.md`, `docs/LOKI.md`, `REVIEW.md`) |

`binding-docs.txt` stays a config file so that no script holds the contract file's name.

Path lists hold one entry per line; `#` starts a comment. An entry ending in `/` matches every
path under it, an entry with `*` is a glob (`*` stays inside one folder, `**/` spans folders,
so `src/**/types.ts` matches every `types.ts` under `src/`), and anything else is an exact path.
Renames count on both sides. The loop reads `risky-paths.txt`, `xhigh-paths.txt` and
`wording-watchlist.txt` from the base branch of each pull request when they are there (so a
pull request cannot change its own classification), and from the reviewer home otherwise.

## What the loop does with each open pull request

1. Skips drafts (unless `--include-drafts`), forks, and branches outside `REVIEW_PREFIXES`.
2. Skips a head already in `state/reviewed.tsv`, or one that ran out of tries.
3. Fetches the base branch and the head into the mirror and lists the changed paths.
4. Chooses the status it would set. A head that touches `risky-paths.txt`, or any `claude/`
   branch, gets `review/second` with the marker `REVIEW second head=<sha> verdict=<pass|changes>`.
   With `REVIEW_ROLE=cover`, every other head that has no `review/primary` status yet gets
   `review/primary` with the marker `REVIEW primary head=<sha> verdict=<pass|changes> by=gemini`.
   With `REVIEW_ROLE=second` those other heads are not for this loop.
5. Skips a head that already has a success or failure for that status (someone reviewed it).
6. Checks the allowance (`agy usage --json`). Under the floor it picks nothing up and sets
   nothing, and tries again next cycle. If the answer cannot be read (no answer, or a shape
   without the `gemini-5h` and `gemini-weekly` buckets), it keeps reviewing and logs
   "allowance could not be read" in `logs/loop.log` every cycle.
7. Carry forward: when the branch's own change (the diff from the merge base with the base
   branch to the head) has the same patch id as an earlier head of the same pull request whose
   verdict was pass, it posts a short comment whose first line ends in ` carried=<earlier sha>`
   and sets success, with no model turn. A head that differs only by merging main is carried.
8. A pull request that changes `.agents/`, `.gemini/`, `hooks.json`, `mcp_config.json`,
   `GEMINI.md` or `_review_input/` is held for the owner: verdict changes, no model turn.
9. Otherwise it sets the status to pending, builds a detached scratch worktree at the head,
   copies the prompt, the diff, the changed-path list, the pull request's title and description,
   and the binding rule files from the base branch into `_review_input/`, and runs one turn:
   `agy -p <ask> --model <model> --output-format json --json-schema config/verdict.schema.json
   --settings config/review-settings.<mode>.json --print-timeout <t>` (plus `--mode plan` in plan
   mode). It never passes `--effort`. The model is `REVIEW_MODEL`, or `REVIEW_MODEL_RISKY` when a
   changed path matches `xhigh-paths.txt`.
10. Renders the comment from the structured verdict. A blocking item or a screening flag makes
    the verdict changes.
11. Wording screen: the roster names are read at run time from the `name` fields of
    `src/dogs/*/pack.ts` on the base branch (no name is written in these files). If any sentence
    of the rendered comment holds a roster name and a watchlist word, the loop posts only the
    marker line and one neutral sentence, and keeps the full text in the local log.
12. Posts the comment, sets success (pass) or failure (changes), and records the head. If the
    status call does not go through, the head is not recorded and the next cycle tries again
    (the comment already posted is reused, not posted twice). On the
    third changes verdict for one pull request it still posts the review but sets the status to
    error with the description "Three rounds; waiting for the owner".

A review that does not complete (no structured verdict, a timeout, an unexpected answer) counts
as a try; after `REVIEW_MAX_ATTEMPTS` tries the status is set to error for the owner. A network
hiccup (fetch, `gh` listing, the head moving) is not a try; it simply runs again next cycle.

The loop never enters the owner's main checkout, never runs pull request code (the reviewer
cannot run commands; `verify` in CI is the only place the change's code runs), never prints a
token, and never posts or sets a status in `--dry-run` or `--no-model`.

## Flags

| Flag | Effect |
|---|---|
| `--no-model` | Plumbing check: lists pull requests, fetches, classifies, builds the inputs and logs what it would do. No model turn, nothing posted, no status, no state written. Implies `--once` |
| `--dry-run` | One real model turn per head it would review (name one with `--pr <n>`), printed with the status it would set. Nothing posted, no status, no state written. Fills the cache in `logs/`, so a later real run posts that same review without a second turn. Implies `--once` |
| `--once` | One cycle, then exit |
| `--include-drafts` | Review draft pull requests too |
| `--pr <n>` | Consider only pull request `<n>`, in any state (with `--no-model`, a plumbing check on a known pull request) |
| `--again <sha>` | Review this head commit again with a fresh model turn: ignore its line in the state files, its status on GitHub and its cached review, move its cached log folder aside (renamed, never deleted), post the new review as a new comment. Implies `--once` |
| `--help` | Print the usage and exit |

## Environment variables (`review-loop.sh`)

| Variable | Default | Meaning |
|---|---|---|
| `REVIEW_ROOT` | the script's folder when it holds `repo/`, else `~/review-loop` | The reviewer home |
| `REVIEW_REPO` | from the mirror's `origin` remote | `owner/name` on GitHub |
| `REVIEW_ROLE` | `second` | `second` or `cover` (see above) |
| `REVIEW_PREFIXES` | `codex/ claude/` | Branch prefixes to consider, space separated |
| `REVIEW_MODEL` | `gemini-4-neon-high` | Model slug for ordinary heads |
| `REVIEW_MODEL_RISKY` | `gemini-4-neon-xhigh` | Model slug when a changed path matches `xhigh-paths.txt` |
| `REVIEW_AGENT_MODE` | `plan` | `plan` (adds `--mode plan`, uses `review-settings.plan.json`) or `default` (no `--mode`, uses `review-settings.default.json`) |
| `REVIEW_INTERVAL_MIN` | `5` | Minutes between cycles |
| `REVIEW_PRINT_TIMEOUT` | `25m` | `agy --print-timeout` |
| `REVIEW_HARD_TIMEOUT_S` | `1800` | Outer limit in seconds around the `agy` process |
| `REVIEW_MAX_ATTEMPTS` | `3` | Incomplete tries on one head before status error |
| `REVIEW_MAX_ROUNDS` | `3` | Changes verdicts on one pull request before status error |
| `REVIEW_MIN_5H` | `0.10` | Allowance floor: remaining fraction of the five-hour window |
| `REVIEW_MIN_WEEK` | `0.05` | Allowance floor: remaining fraction of the week |
| `REVIEW_MAX_DIFF_BYTES` | `600000` | Diff size handed to the model; the rest is read from the tree |
| `REVIEW_BINDING_DOCS` | the lines of `config/binding-docs.txt` | Rule files copied from the base branch, space separated |
| `AGY` | `agy` | The Antigravity CLI command |

`install.sh` reads `REVIEW_ROOT` and `REVIEW_REPO` (default: the `origin` remote of the checkout
it is run from) and takes `--from <checkout>` to copy the scripts and config from a local
checkout instead of `origin/main` (for testing a branch). `selftest.sh` reads
`REVIEW_SELFTEST_NAMES` (comma separated made-up names, default `Zephyr,Quillon`); never put a
real roster name there.

## Reviewer home layout

```
~/review-loop/
  review-loop.sh  review-loop.ps1  review-lib.mjs  install.sh  selftest.sh  README.md
  config/            the files above, replaced on every install
  repo/              mirror clone (no checkout, LFS pointers only); never the main checkout
  wt/pr-<n>-<sha10>  scratch worktree for one head; removed after each review
  state/reviewed.tsv one line per finished head: pr, sha, context, verdict, time, url, patch id, note
  state/attempts.tsv one line per incomplete try: pr, sha, time, reason
  state/queued-*     marks a head whose pending status this loop set
  logs/loop.log      the loop's own log
  logs/pr-<n>-<sha10>/  inputs and outputs of one review: git.log, gh.log, pr.full.diff,
                     changed-files.txt, agy.out.json, agy.err.log, result.txt,
                     comment.full.md (always the full text), comment.md (what is posted),
                     screen.txt, scratch-changes.txt (only if the reviewer wrote in the tree)
  lock.d/            the lock (one loop per home), with a heartbeat
  STOP               create it to stop the loop
```

## Running

```bash
REVIEW_ROOT=~/review-loop bash scripts/review-loop/install.sh   # from a checkout of main
bash ~/review-loop/selftest.sh
bash ~/review-loop/review-loop.sh --no-model                     # plumbing, nothing posted
bash ~/review-loop/review-loop.sh --dry-run --pr <n>             # one real review printed (name a ready head)
bash ~/review-loop/review-loop.sh                                # the loop, every 5 minutes
REVIEW_ROLE=cover bash ~/review-loop/review-loop.sh              # also cover as primary reviewer
REVIEW_AGENT_MODE=default bash ~/review-loop/review-loop.sh --dry-run --pr <n>   # the fallback mode
```

From Windows PowerShell 5.1 (the execution policy here is unset, so pass one for the process):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\review-loop\review-loop.ps1" --no-model
```

Environment variables set in PowerShell (`$env:REVIEW_ROLE = 'cover'`) reach the loop.

## Stopping

Create `~/review-loop/STOP` (`touch ~/review-loop/STOP`). The loop notices within 15 seconds
between pull requests; a review under way completes first (30 minutes at most). Ctrl+C in its
window also stops it. Remove `STOP` before the next start. A lock from a closed window clears
itself after about 50 minutes, or remove `~/review-loop/lock.d` by hand when no loop is running.

## Reviewing one commit again

Run `bash ~/review-loop/review-loop.sh --again <sha>` (add `--dry-run` to only print). By hand
the same is: delete the head's lines from `state/reviewed.tsv` and `state/attempts.tsv`, move its
folder under `logs/` aside, and set its status on GitHub back to pending, because the loop skips
a head that already has a success or failure for its status.

## Not verified

- The shape of `agy usage --json` (the loop reads the `gemini-5h` and `gemini-weekly` buckets);
  the day-one dry run shows it. Until then an unreadable answer is logged every cycle and the
  loop keeps reviewing.
- Whether `agy -p --mode plan --json-schema <file>` returns status `SUCCESS` with
  `structured_output`, or ends `WAITING` with an implementation-plan answer. The required first
  `--dry-run` tells. If it ends without a verdict, use `REVIEW_AGENT_MODE=default`, move that
  head's log folder aside and run the dry run again.
- The status and exit code of a run that exhausts the allowance mid-turn, hits
  `--print-timeout`, or loses sign-in. The loop counts each as an incomplete try.
- Which JSON Schema keywords `--json-schema` enforces; the loop re-checks the verdict itself.
- How much allowance one review uses; measure it on the first reviews and adjust the floor.
- Whether `gh pr comment` prints the new comment's URL; if not, the status has no target URL.
