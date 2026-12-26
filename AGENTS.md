# ninchendogs: start here

An original, gentle dog-care game starring two real dogs, Remy and Loki: a portrait-first
PWA at ninchendogs.com, also playable on desktop, shared by private link with family and
close friends (D2). The loop is Care, Train, Compete, Reinvest. The first build goes out on
**Dec 24** as a switch-gated train (D32): the Care core plus each of the 15 backlog items
(D36) that the owner has accepted on a phone by the freeze, guest-only (D33), built and
reviewed by the three-agent loop (D34) with the current 3D assets locked (D35). Training,
walks, contests and the rest follow in January. A second release follows by **Jan 3** (D37),
led by the shop, the wallet and the wider room.

The game is partly a way for the family to spend time with Loki, so **`docs/LOKI.md` is
binding and outranks every other goal**.

## Read before you work

| Read | When |
|---|---|
| `docs/LOKI.md` | Before touching anything a dog appears in: screens, clips, sounds, strings, generated media, logs, tests |
| `STATE.md` | At the start of every session; add an entry when a step lands |
| `docs/DECISIONS.md` | Before any design choice: what is decided (D1 to D40), which gates are open |
| `docs/BUILDER-BRIEF.md` | Builders: before each item (lanes, working order, definition of done) |
| `REVIEW.md` | Reviewers, and builders before marking a PR ready: what blocks a merge |
| `docs/REVIEW-LOOP.md` | Reviewers and the owner: loop setup, statuses, markers, the merge rule |
| `docs/DESIGN.md` | Before UI, CSS, icons, artwork or copy |
| `docs/RESEARCH.md` | Before researching anything again: facts, sources, versions and prices found on 2026-12-15 |
| `docs/DEVICE-CHECKLIST.md` | When a slice needs the owner's phone check |
| `docs/GENERATION-LEDGER.md` | Before any paid generation (append entries; never rewrite history) |

## Guardrails (the summary; `docs/LOKI.md` is the full contract)

- **Loki is healthy, loved and simply present.** No dedication and no mention of his passing,
  anywhere. Tired or bored is fine; he is never ill, hurt, in pain, scared, scolded,
  humiliated or limp. Every asset or change involving him passes the red-flag checklist and
  an owner gate (a small approved correction instead follows `docs/LOKI.md` section 11,
  step 3); drafts where he looks wrong or unwell are held back.
- **Gentle rules for every dog alike**, Remy and any dog added later: moods only from
  `MOOD_IDS`; wants rise only during active play and cap at `WANT_CAP`; time away changes
  nothing; earned things never go down; the game never reaches out (no notifications,
  streaks, guilt or decay framing).
- **Signs of life everywhere:** every still, paused, loading or reduced-motion view keeps
  breathing and blinking. Both dogs load, or a calm "getting things ready" retry shows; never
  one dog alone, never a broken or partly loaded dog.
- **Third-person narration only:** a neutral guide speaks; nothing is written or spoken as a
  dog (no first-person dog text, no speech or thought bubbles).
- **Dogs are data.** Systems read `DogPack` fields and personality numbers. No source file
  outside `src/dogs/` names a dog, comments included: the game, the scripts, the e2e and rules
  tests and the root config (`src/dogs/no-hardcoded-dogs.test.ts` enforces it); inside it, a
  dog is named only by its own folder `src/dogs/<id>/` and the roster `src/dogs/registry.ts`.
- **Gentle wording in everything the owner reads:** code, comments, logs, test names,
  commits, PR titles. Neutral words such as "comfort bounds" and "assets not ready"; a dog's
  name never sits next to a failure or harsh engineering word.
- **Original game:** genre mechanics only; our own names, UI, music, items and venues
  (`docs/RESEARCH.md` section 8.4).
- **Design house rules** (`docs/DESIGN.md`): no bones, paws or pet clip-art, no emoji, no
  all-caps, no coral or purple gradients, no glows, no backdrop blur; state never by colour
  alone; 44 px targets; visible focus; sentence-case, gentle copy.

## How work is done

- **The loop for both releases** (D34, D37 to D39, replacing D4 and D26 for now; they return to
  force after the Jan 3 release unless the owner rules otherwise). Codex builds every feature in
  three lanes (`docs/BUILDER-BRIEF.md`). Claude is the primary reviewer, pre-screens every
  capture and publishes the review pages; a second Claude model, which never sees the first
  verdict, gives the second opinion on risky PRs; Claude's stability lane (D38) builds tests, a
  robot player, CI and loop tooling, and small corrections that start with a test. The owner
  accepts features on a phone. Setup and the full protocol are in `docs/REVIEW-LOOP.md`, the
  shared checklist in `REVIEW.md`.
- **Branches.** One branch per PR, merged with a merge commit: `codex/<topic>` for the
  builder lanes, `claude/<topic>` for Claude's docs and stability PRs. `main` is protected:
  PRs only, and the `verify` check must pass (D27).
- **PR flow.** Open as a draft; CI runs `verify` (typecheck, lint, Vitest, Firestore rules tests
  in the emulator, build, Playwright smoke on the built bundle) and then `preview` (a 7-day
  Hosting channel). Mark the PR ready only once `verify` is green and the preview has been walked
  at 390 x 844, 340 and 360 wide and desktop; drafts are not reviewed. A Claude session opens its
  own PR ready, not as a draft, once its local checks pass, with any `gate-ready` label and the
  full body set then: it cannot mark a PR ready or edit one later. On the head commit: the check
  run `verify` (CI; read with `gh pr checks`, not the status endpoint) and the commit statuses
  `review/primary` (Claude, every ready head) and `review/second` (the second reader, where the
  merge rule asks for one). Verdict comments begin with a marker line (`REVIEW.md`). A merge to
  `main` is checked and published to the fixed test address (`deploy.yml`); it never touches the family
  site, the Firestore rules or the indexes. `release.yml` puts one chosen commit of `main` on
  ninchendogs.com, rules and indexes first, and runs only when the owner has approved that release.
- **Merge rule.** On the same head commit:

  1. `verify` success and `review/primary` success.
  2. `review/second` success, when the pull request touches the risky-path list
     (`scripts/review-loop/config/risky-paths.txt`) or is a `claude/` one that changes anything
     beyond the shared logs (`scripts/review-loop/config/log-paths.txt`). An absent status then
     counts as pending, whatever the reason. On any other pull request it may be absent; when it
     is there, it must be success.
  3. The newest deploy run on `main` is green or still running. If it stopped, nothing merges
     until a fix lands.
  4. A correction that is on at merge and changes a dog's look, pose, motion, expression or sound,
     a line about a dog, or the camera's view of one also has
     `PRESCREEN pr=<n> head=<the same sha> result=pass` in the inbox; a head that differs from that
     one only by merging `main` keeps its line. One that changes none of these says so in its body.
     Work that is switched off does not wait for the line: a pre-screen holds its switch, not its
     merge.
  5. From noon on Dec 24 nothing merges to `main` except small fixes the owner asks for (until
     3 pm) and the deploy change itself. Other merges start again once the deploy change is on
     `main` and its first run has reached the test address.

  Then `gh pr merge <n> --merge --match-head-commit <sha>`. Any awake Codex lane may merge any
  pull request that meets the rule, `claude/` ones included. Merge one at a time and let each
  merge reach a deploy run before the next; when the newest deploy run is green, up to three
  ready pull requests that share no file may merge back to back. A correction merged after
  5:30 pm Eastern that no corrections note of that day names gets one from the lane that merges
  it: `OWNER id=corrections-<YYYY-MM-DD>-pr<n> kind=corrections due=none`, so that the owner hears
  of it the same day. Claude merges nothing and audits every merge.
- **Captures are held back.** Every capture goes to the ignored `artifacts/<item>/held-back/`;
  nothing showing a dog is committed, attached to a PR or linked until both the builder's
  screening and Claude's pre-screen pass. A flag is described in words, with neutral names.
- **Review pages and answers.** Claude pre-screens a package as soon as it is ready and
  publishes batched review pages twice a day (with the 8:30 am and 5:30 pm Eastern runs), or when
  one is asked for. Each answer goes with its decision-log entry to the pinned issue "Builder inbox:
  owner answers". The builder reads it before each item and after each merge; Lane A flips the
  matching `decided` lines in one small PR per batch.
- **When the owner is away** (D40): a question passed to the owner with no reply after 3 hours,
  counted 8 am to 11 pm Eastern, goes ahead with Claude's suggested option, only when the work is
  switched off and easy to undo. Never for how the dogs look or move, what the family sees,
  spending, or something the owner has on hold; and never to loosen a safeguard, bound, lock or
  ruling, or to merge outside the merge rule.
- **Previews** go when their PR is merged or closed. One that a review page or a phone run links
  to stays while the inbox holds a `KEEP-PREVIEW` line for it.
- **Freeze:** noon Eastern on Dec 24 for every kind of change (last push about 11 am, last
  merge at noon); after it, only small fixes the owner asks for, until 3 pm. The live build
  label recorded after the Dec 23 evening pass is the fallback. From noon on Dec 24 nothing merges
  to `main` except small fixes the owner asks for (until 3 pm) and the deploy change itself. Other
  merges start again once the deploy change is on `main` and its first run has reached the test
  address. From then on `main` deploys to that fixed address, and the family site moves only by a
  release run the owner approves (D37). Work for Jan 3 then goes on under the same rules, with its
  own freeze at noon Eastern on Jan 3.
- **Review gates** (D1, D7, D28): every design or visual direction is a numbered gate in
  `docs/DECISIONS.md`. Each round is a **fresh artifact** built with `gates/kit/` (up to three
  cards; options side by side; the recommended one pre-selected; trade-offs; what happens
  next; Approve and Feedback). Feedback produces a new artifact, never an edit. When the
  owner says "done", read the choice, log it in `docs/DECISIONS.md`, then build it.
- **Provisional switches** (D7): while a gate waits, build the recommended option behind a
  switch in `src/config/gates.ts` and read it with `gateValue(key, devMode)`; the owner can
  flip it on a phone in dev mode. When the gate is decided, set `decided` and delete options
  that will not ship. Nothing is locked early, and no paid generation goes into an unapproved
  direction. For this push, `provisional` is always today's behaviour and `recommended` the
  new one; `decided` changes only after the owner's answer is recorded.
- **Contracts change deliberately:** the shared types listed in the code map are the seams
  every module codes against. Change one in its own small step, updating every implementer in
  the same PR. In this loop the builder owns them: each contract change is its own small PR
  ahead of the feature. Two contract PRs may be open at once, across all lanes, when they share
  no file; the second re-runs its checks after the first merges. `src/save/types.ts` always goes
  alone. Outside this loop, in a multi-agent run the orchestrator owns them and agents send a
  change request instead.
- **Several agents in one checkout:** work only in the paths you own, leave other agents'
  files untouched, and run `git status --short` before committing.

## Evidence classes

Report results in three separate classes, and say what was not verified:

1. **Automated:** unit, rules-emulator, Playwright and script checks.
2. **Emulated:** a desktop browser at phone size, Playwright device profiles, Claude's
   preview walk-through.
3. **Real device:** the owner on the Galaxy Z Fold6 and the iPhone with
   `docs/DEVICE-CHECKLIST.md`.

Only the owner's real-device results count as device-verified. A green check is never device
or creative acceptance.

## Generation rules

1. **Ledger entry first** in `docs/GENERATION-LEDGER.md` (tool, model, inputs by SHA-256,
   quote, balance before), then submit once; no automatic retries. Existing balances only;
   never buy credits (D24).
2. **Inputs** are renders of the 3D models (both models may go to Meshy for rigging, D29) or
   dogs-only frames and crops the owner hand-picked into `references/` (D12). Prompts carry
   no people, voices, family names, private facts, or other games' names and styles.
3. **Download at once** (Meshy deletes outputs after about three days) into
   `assets-source/`; strip signed-URL queries from receipts.
4. **Pre-screen** every draft against `docs/LOKI.md` section 8 before the owner sees it.
5. **Gate order** for anything showing a dog: likeness, then key poses, then motion, then
   in-game.
6. Meshy clips come only from the dog set and reviewed clips; the denylist is in
   `docs/LOKI.md` section 9. Generated images and video are references and 2D assets, never
   shipped footage of the dogs.

## Privacy

- `references/` holds the owner's private photos and video. It is gitignored; open it only
  when the owner directs, never commit or copy it, and upload only dogs-only frames per D12,
  each logged.
- Write "the owner" and "the family". Personal names, email addresses and private paths from
  the earlier project stay out of this repo and out of every outside service.
- Voice audio never leaves the device. The site is `noindex`; no leaderboards or share cards
  carry a dog's name or picture. No Analytics (D13).
- The one secret is `FIREBASE_SERVICE_ACCOUNT_NINCHENDOGS`. The Firebase web config is public
  by design and committed in `src/config/firebase.ts`. Never print a key.

## Code map

Data flows one way: input becomes `Intent`s, `stepWorld` advances the pure sim, the engine
draws `render(prev, curr, alpha)`, the UI renders a `HudModel` and calls `GameActions`, and
saves come from sim events.

| Path | What lives there |
|---|---|
| `src/main.ts` | `async boot()` (no top-level await): logger, settings, UI, service worker, save, audio, dev tools |
| `src/shell/` | The running game: fixed-step loop, loading and the calm retry, HUD model, game actions, dev hooks, sandbox save |
| `src/config/` | Build identity, Firebase web config and host helpers, gate switches, device settings |
| `src/game/ids.ts` | Shared append-only ids: foods, toys, spots, wants |
| `src/dogs/` | `types.ts` (the pack contract), `registry.ts` (the only roster), one folder per dog, `contract.test.ts` (every pack against its model and the gentle rules) |
| `src/sim/` | Pure, deterministic fixed-step world (`SIM_HZ` 60): clock, wants, care, personality, rng, the `DogBrain`; never imports Babylon or the DOM |
| `src/engine/` | The only Babylon code besides scenes: loading, cel shading, clip mixer, mood layer, look-at, vitals (breathing and blinking), wardrobe, quality tiers |
| `src/scenes/home/` | The home diorama: `layout.ts` (shared by sim and engine), props, camera, picking |
| `src/input/` | Gestures (tap, stroke, hold, drag) and viewport (fold, rotate) |
| `src/ui/` | Preact HUD, sheets, settings, hints, loading and retry views |
| `src/strings/` | Every player-facing string (`en.ts`), the strings lint, captions |
| `src/design/` | `tokens.css` (a byte-identical copy, see `RECEIPT.json`), `app.css`, fonts |
| `src/save/` | Schema, IndexedDB store with a last-good backup, additive merge, slots (`main`, `preview`, `sandbox`), export |
| `src/audio/` | Audio engine, daypart music, cues, mix, lifecycle |
| `src/pwa/` | Install help, platform detection, storage persistence, update prompt |
| `src/dev/` | Dev mode (a lazy chunk): build, perf, state, Dog lab, gate switches, save tools, log; cheats move the session to a `sandbox` save kept in memory only, so they never reach a real save |
| `public/` | Runtime assets: `dogs/<id>/model.glb`, audio, decoders, icons, manifest (plain blobs) |
| `assets-source/` | Source GLBs (copied, never edited), recipes, Meshy outputs (Git LFS) |
| `scripts/assets/` | `optimize-glb.mjs` (phone-size dogs), `viewer/` (browser proof of every pack), `meshy/` (re-rig pipeline and Blender scripts) |
| `scripts/setup/owner-setup.sh` | The owner's one-time setup wizard |
| `gates/` | Gate artifact sources and the gate kit |
| `artifacts/` | Proof renders and checks that gates cite |
| `e2e/`, `tests/rules/` | Playwright smoke on the built bundle; Firestore rules tests |
| `.github/` | `pr.yml` (`verify`, `preview`), `deploy.yml` (verify, then the test address `next`), `release.yml` (a chosen commit to the family site: rules and indexes, then Hosting live), `preview-cleanup.yml` |

**Contracts:** `src/dogs/types.ts`, `src/sim/types.ts`, `src/save/types.ts`,
`src/engine/types.ts`, `src/ui/types.ts`, `src/scenes/home/layout.ts`, `src/game/ids.ts`,
`src/config/*`.

## Adding a dog

A new dog is a new pack: no engine, sim, UI or save code changes. If a step seems to need
`if (id === ...)` or a dog's name in shared code, the pack is missing a field: propose a
`DogPack` field instead.

1. **Meet the dog with the owner first:** a "who they are" sheet (traits, foods, toys, habits,
   moods that were especially theirs, anything to leave out) and a likeness gate. Every dog is
   `gentle: true` and follows `docs/LOKI.md`.
2. **Choose the id:** lowercase and hyphenated, permanent (saves, asset paths and test ids key
   on it; never rename or remove one).
3. **Source the model:** copy the source GLB into `assets-source/dogs/<id>/source/`, list it
   in `assets-source/dogs/SOURCES.json`, and write `assets-source/dogs/<id>/recipe.json`
   (source path and per-mesh triangle caps). Prefer the Meshy quadruped skeleton
   (`rig: 'meshy-quadruped-v1'`) through `scripts/assets/meshy/`, so clips can later be
   shared across packs; ledger first. Any other skeleton is `rig: 'custom'`: the engine
   measures every bone axis from the bind pose, so no rig needs engine tuning.
4. **Build it:** `npm run assets:dogs -- <id>` writes `public/dogs/<id>/model.glb` and
   `src/dogs/<id>/model.generated.json` (url, hash, size, clips). Budget (`PHONE_BUDGET` in
   `src/dogs/types.ts`): at most 3 MB and 25k triangles on screen, and the pack contract fails
   above it. A model that cannot fit yet records a temporary `model.budgetAllowance` with its
   reason and the gate that slims it; the test holds it there and asks for it to be lowered as
   the model shrinks.
5. **Write the pack:** `src/dogs/<id>/pack.ts` exporting `pack: DogPack`, starting from
   `src/dogs/test-pip/pack.ts` (a dog on a different rig with its own clip names). Bind the
   `REQUIRED_ACTIONS` directly; the rest fall back through `ACTION_FALLBACKS`. Tag every
   binding honestly; a clip that would need a banned tag stays unbound, with a comment saying
   why. Signs of life: name the model's blink shape (one, or one per eye) in `morphs.blink`
   (required), and its breath shape in `morphs.breath` when it has one; without one, the bone
   the neck hangs from (the chest) breathes instead. Give a `MoodPose` for every mood, then
   outfits, personality (the nine 0 to 1 traits), want rates, preferences, synthetic sound cues,
   walk speed and radius. For the lively water bowl, an optional `drink` fit gives the drink
   want per active minute (at most `WANT_CAP / 5`), the shortest and longest visit in seconds
   (1 to 8, allowing a full drink loop) and the fraction of the bowl per second of sipping
   (at most a third per visit). Omit it to keep the ordinary pace. Field meanings are in
   `src/dogs/types.ts`.
6. **Words:** the dog's name is `pack.name`; outfit labels and any captions go in
   `src/strings/en.ts` and pass the strings lint.
7. **Register it:** import the pack in `src/dogs/registry.ts` and add it to `DOG_PACKS` (or the
   dev-only list while it is in progress).
8. **Check it:** `npm run check:packs` (the pack contract: model hash, clips and their
   durations, required actions, honest tags, moods, bones, morphs, signs of life, outfits, save
   ids and outfit labels, traits, phone budget; every pack built through the engine from its
   shipped model in a NullEngine, breathing and blinking while paused, dressing in every outfit
   and petted; and no dog name in shared code), then `npm run assets:view` (every pack loaded
   in a real browser). While it is dev-only, turn on the test-pack switch in the Dog lab and
   reload to see it at home with the others; play every action, mood and outfit there, and
   read its signs-of-life and phone-budget checks.
9. **Gate its look and motion** in order (likeness, key poses, motion, in-game), pre-screened.

Done when the pack tests and budgets pass, the Dog lab shows every binding breathing and
blinking, all dogs load together, and the owner has approved likeness and motion. Saves,
"who's home today" and the HUD pick the dog up from the roster by themselves. A home with
more dogs than beds needs new spot ids in `src/game/ids.ts` (append only).

## Commands and ports

`package.json` is the source of truth for scripts.

| Command | What | Port |
|---|---|---|
| `npm run dev` | Vite dev server | 5310 |
| `npm run build` | Typecheck, then the production build into `dist/` | |
| `npm run preview` | Serve `dist/` | 5311 |
| `npm test` | Vitest (node; DOM tests start with `// @vitest-environment happy-dom`) | |
| `npm run test:rules` | Firestore rules tests in the emulator (needs Java) | Firestore 8085 |
| `npm run e2e` | Playwright smoke on the built bundle (builds first unless `NINCHENDOGS_E2E_PREBUILT=1`) | 5340 |
| `npm run check` | Typecheck, lint, tests, pack budgets | |
| `npm run assets:dogs -- <id>` | Phone-size dog models | |

The Auth emulator uses 9105. Start any other local server on 5320 to 5399 and stop it when
done. Leave the earlier project's ports alone: 5000, 5001, 5173 to 5190, 5234, 5244, 8080,
9099, 9199. Phones need HTTPS for the microphone and service workers, so test on a PR
preview, not the LAN dev server.

## Windows notes

- Use Git Bash with forward-slash absolute paths.
- Node 26 is on PATH (`.node-version`; firebase 13 needs Node 24.12 or later). The earlier
  project's portable Node 22 is too old for this repo.
- Rules tests need the portable JDK:
  `export PATH="$HOME/tools/jdk-21.0.13.1+2/bin:$PATH"`, then `npm run test:rules`
  (firebase-tools 15.40 accepts Java 21 and warns that version 16 will need 25).
- Blender 5.3 is at `C:/Program Files/Blender Foundation/Blender 5.3/blender.exe`, not on
  PATH. Run asset scripts headless with `--background --factory-startup --python <script> --
  <args>`; Blender's bundled Python runs them (there is no system Python). The earlier
  project's `.blend` files are Blender 5.2 format: save new work under new names.
- `.gitattributes` pins LF and this PC has `core.autocrlf` on; hashes and receipts depend on
  LF bytes.
- The local `gh` token has the `workflow` scope (checked 2026-12-20), so pushes that touch
  `.github/workflows` go through. If one is ever rejected, the owner runs
  `gh auth refresh -h github.com -s workflow`.
- Safari's Web Inspector needs a Mac: debug iPhones through dev mode's log and perf panels.
