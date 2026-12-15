# State

The one live record of where ninchendogs stands. Newest entry first. When a step lands, add
a dated entry: what changed, checks run (by evidence class: automated, emulated, real
device), what was not checked, and the next action. Earlier entries stay as history.

## Goal

A Care-core build playable on the owner's phone by **2026-12-25** (D3, D25): the home scene
with both dogs, petting, feeding and watering, want chips, Loki's wardrobe, hints, settings,
dev mode, a guest save with Google sync, installable and offline. Voice tricks, walks,
contests, the shop and interiors follow in January.

## Entries

### 2026-12-15: repository bootstrapped; M0 foundation under way

- **Repository:** created and pushed with the LF policy (`.gitattributes`), Git LFS for
  `assets-source/**` binaries, and `references/` gitignored (only its README is tracked).
  `main` is protected: pull requests only, with the `verify` check required (D27). Work
  continues on `claude/m0-foundation`.
- **Foundation contracts in place:** `src/dogs/types.ts` (dog packs), `src/sim/types.ts`
  (world, intents, events, `WANT_CAP`), `src/save/types.ts` (additive saves, slots),
  `src/engine/types.ts` (both-or-neither loading), `src/ui/types.ts` (HUD model and actions),
  `src/scenes/home/layout.ts` (provisional floor plan), `src/game/ids.ts`, `src/config/*`
  (build, Firebase, gate switches, settings).
- **M0 build under way** (multi-agent, on the branch, not yet merged): CI and deploy
  workflows, Firebase config and rules, design tokens copied with a receipt, strings and the
  strings lint, the UI shell, dev mode, the save layer, audio with the approved Home Again
  tracks, the PWA pieces, both dogs' packs and phone-size models plus the dev-only third-dog
  test pack, engine pieces, the gate kit with draft gate pages, Meshy proof stage 1 renders,
  and these agent docs (`AGENTS.md`, `docs/LOKI.md`, `docs/DESIGN.md`, `docs/DECISIONS.md`,
  `docs/DEVICE-CHECKLIST.md`, `docs/RESEARCH.md`).
- **Checks:** none recorded yet for the integrated build; each module reports its own.
- **Not checked:** anything on a phone (no preview exists until the CI secret is set).

## Gates

All six Dec 25 gates are **open** (cards and recommendations in `docs/DECISIONS.md`).

| Gate | Topic | State |
|---|---|---|
| G1 | Who they are | Open; artifact being prepared |
| G2 | Home | Open; provisional switch `home.camera` |
| G3 | HUD and navigation | Open; artifact being prepared; switches `hud.status`, `hud.care` |
| G4 | Care loop | Open; switch `care.boost` |
| G5 | Meshy re-rig | Open; proof stage 1 under way (D21: current rigs until a Meshy rig is approved, cut-off about Dec 20) |
| G6 | Brand and first run | Open; Loki mark candidates in preparation |

## Waiting on the owner

Run `bash scripts/setup/owner-setup.sh` (a guided wizard). The CI secret comes first:
previews and phone testing wait on it.

1. Firebase console: enable Google sign-in; create Firestore (Standard edition, Native mode,
   `us-central1`, which is permanent, D30); Hosting: add `ninchendogs.com` with a `www`
   redirect and set the DNS records at Squarespace.
2. Google Cloud console: add `https://ninchendogs.com/__/auth/handler` to the OAuth client.
3. `npx firebase-tools login`, then create the CI service account and the GitHub secret
   `FIREBASE_SERVICE_ACCOUNT_NINCHENDOGS`, with Firebase Rules Admin and Cloud Datastore Index
   Admin for rules and index deploys.
4. Only if the Meshy MCP route cannot rig an uploaded model: approve the Meshy CLI browser
   sign-in.
5. Any time: add hand-picked reference images and video to `references/remy/`,
   `references/loki/` and `references/together/`.
6. Answer the review gates as they are published; test on the Fold6 and an iPhone with
   `docs/DEVICE-CHECKLIST.md`.
7. Only if a push touching `.github/workflows` is rejected:
   `gh auth refresh -h github.com -s workflow`.
8. January: Blaze plan with a budget alert, the Phone provider, and the SMS region allow list.

## Next actions

1. Integrate the M0 modules into one shell (boot, both dogs on screen, dev mode), open PR #1,
   get `verify` green, check the preview, merge.
2. Publish G1 (who they are) and G3 (HUD and navigation) as fresh artifacts.
3. Continue the Meshy proof for both dogs (ledger first) toward G5.
4. Put both optimised dogs in the provisional home on a preview link and take the first
   phone performance reading from the dev overlay; then publish G2.
5. Dec 16 to 18: the home scene, the `DogBrain` with both personalities, petting, the care
   tray, feeding and watering, wants and status chips, the device save.

## Approvals on record

- **2026-12-15:** the plan approved, with decisions D1 to D31 (`docs/DECISIONS.md`).
- **2026-09-28 (earlier project):** the owner's portrayal rule for Loki, carried over
  unchanged by D17 (`docs/LOKI.md`).
