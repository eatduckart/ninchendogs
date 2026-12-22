# Handoff: 3D modeling, rigging and animation

Written 2026-12-16 for the agent that takes over all remaining 3D work (Codex, "astra 6.3").
Claude keeps everything that is not 3D: the sim, UI, saves, CI, gate pages and the owner conversation.
`AGENTS.md` and `docs/LOKI.md` are binding and are not repeated here; read them first.

> **Note, 2026-12-20 (Dec 24 push, D34 and D35 in `docs/DECISIONS.md`):** for this push
> `docs/BUILDER-BRIEF.md` and `AGENTS.md` set who owns which paths: one builder (Codex, in three
> lanes) owns all code, contracts included, and merges by rule; Claude is the primary reviewer
> (`review/primary`) and publishes the review pages; Gemini Neon gives a second opinion on risky
> pull requests (`review/second`). Where section 5 below says otherwise, those files win. The
> current 3D assets are locked byte-for-byte through the release (queue item F5). This file
> remains the 3D reference; the post-release list is in section 7.

## 1. Read, in this order

1. `docs/LOKI.md` in full. It outranks every other goal. Sections 8 (red flags) and 9 (denylist) apply to every clip you make.
2. `AGENTS.md`, then `STATE.md` (newest entry on top), then `docs/DECISIONS.md` (the G5 round 1 and round 2 entries hold the owner's own words about motion).
3. `scripts/assets/meshy/README.md` (the pipeline and the round 2 and 3 run order) and `scripts/assets/capture/README.md` (the in-engine renderer).
4. `docs/GENERATION-LEDGER.md` before any paid call.
5. Memory notes the owner has given as rules (they are in this file's section 4).

## 2. Where the 3D work stands (2026-12-16)

Everything below is merged to `main` (PRs 2 to 5). The game still ships the original rigs; nothing 3D has been switched in.

| Item | State |
|---|---|
| Meshy quadruped rigs | Both dogs rigged on copies (`assets-source/meshy/<id>/rig/`), mesh, textures, materials and eyelid morphs byte-identical to the approved models (`graft-glb.mjs`, `compare-glb.mjs` prove it). Remy 56 joints. Loki 34 joints plus his own ear and jaw bones grafted on (43). |
| Round 3 files | `assets-source/meshy/{remy,loki}/combined-r3.glb` and `.blend`, `round3.json` (every clip with source, seconds, contact numbers, suggested pack binding map), `authored-r3.json` (key poses). Older rounds stay as history; never overwrite them. |
| Owner decision | **Waiting.** G5 round 3 page: https://claude.ai/artifact/ENkQ1MmDB2R7hTLgof1fQr (slug `6c502a77-cf97-41df-8e7e-8b56be6d191f`, decision key `decisions/g5`). Cards: Remy (switch / another round / keep), Loki (switch / keep / another round), and "Loki's tail plume" (add two tail bones / leave). Claude reads the answer and logs it; you act on what is logged in `docs/DECISIONS.md`. |
| Capture tool | `node scripts/assets/capture/capture.mjs <job.json> --port <5320-5399>` draws any dog GLB through the game's engine, cel shading and room light, with bowl and ledge props. **Every review render comes from it**, never from Blender (the owner said Blender PBR renders made Loki look "too realistic"). |

### Open 3D tasks, in the order I would do them

1. **Act on the owner's G5 round 3 answer.** If a dog is "another round", the Feedback text is the brief. If "switch", do task 2 for that dog. If "keep", leave the shipped rig and only author new motions for it on its own rig (Blender, hand-authored, Meshy clips as reference).
2. **Switch a dog to its Meshy rig (only after the owner approves it). Codex owns this end to end**, including `src/dogs/<id>/`. Steps: new source in `assets-source/dogs/<id>/` with `recipe.json` and an entry in `SOURCES.json`; `npm run assets:dogs -- <id>` (writes `public/dogs/<id>/model.glb` and `model.generated.json`); update `pack.ts` (`rig: 'meshy-quadruped-v1'`, clip bindings from `round3.json`'s binding map, tags honest, no banned tag, `morphs.blink` and breath named, a `MoodPose` per mood); then `npm run check:packs`, `npm run assets:view`, the Dog lab (signs of life: breathing and blinking in every binding, still and paused), a PR preview, and the full `npm run check`. Budget: at most 3 MB and 25k triangles on screen (`PHONE_BUDGET`; Loki's sweater currently needs a `budgetAllowance`; lower it as the model shrinks). Save compatibility: ids and outfit ids never change; saves must still load. Open the PR yourself and walk its preview at phone size; Claude reviews the diff and merges once CI is green. If the switch seems to need a change outside `src/dogs/<id>/` or a contract type, send Claude a change request with the exact field and why; do not edit contracts yourself. Real-device checks (Fold6 and iPhone) are the owner's, via `docs/DEVICE-CHECKLIST.md`.
3. **Loki's tail plume (only if the owner says "add tail bones").** The plume has only `tail1` and `tail4`, and about 68 percent of its lower drape is weighted to the pelvis, so it cannot rest on the floor in the sit and hangs behind the legs in a higher paws-up. Add two or more tail bones through the plume as children of the existing tail chain (never rename or remove a bone), re-skin the plume to them, and re-check **every** clip: the earlier attempts (`scripts/assets/meshy/tail_drape.py`, notes in `assets-source/meshy/loki/round2.json` `fixPass2`) either creased the rump coat or changed other clips. Then re-author his higher paws-up (round 2's `authored_paws_up` reached 79 degrees and passed joints and contact; only the plume held it back). Own gate before it ships.
4. **Remy's eat, sniff and pick-up.** Held: the coat over his withers is skinned to the topknot bone `head_02` as far back as the shoulders, so any reach down fans it into a tuft. The fix is re-weighting the neck and topknot coat curl by curl from the body skin under it, then redoing the reach and re-checking every clip. Today's eat, sniff and pick-up stay as they are until then.
5. **Remy's run tail.** The round 3 damp step lags only `tail1` by a frame, which undoes the counter-swing and flicks the tail each stride (tail-tip steps up to 31 degrees per frame; round 2 was at most 12). Lag the whole chain together or damp it as a whole. Not shown to the owner yet.
6. **Loki's Meshy library extras** (`petted_stand`, `wag_tail`, `idle03`): the near hind leg is held bent (knee 127 to 140 degrees against about 177 standing). Re-solve both hind legs to the idle stance. Optional extras, not bound by any action.
7. **Game-side companions of the 3D work that stay with Claude (outside `src/dogs/`):** Loki's straight-legged eat stops 0.07 m short of the bowl because `src/sim/navigation.ts` `standOff` is 0.357 m; it should be about 0.26 m (or a per-dog reach field on `DogPack`). Raise it with Claude when you switch him.

### Later, after Dec 25 (not started; each one is a numbered gate in `docs/DECISIONS.md`)

G8 expressions (the jaw and mouth interior, tongue, a yawn that does not stretch the snout, eyelids at close range); G17 texture refinement (Meshy retexture on copies only); walk, disc and agility animation sets; outfits, props and interiors. Do not start any of them without the owner's gate.

## 3. Tools on this PC

- Windows, Git Bash with forward-slash paths. Node 26 on PATH. **No Python on PATH**: Blender's bundled Python runs the scripts, via `"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python <script> -- <args>`. The old project's `.blend` files are Blender 5.2 format; save new work under new names.
- **Blender MCP / Codex Blender plugin:** use it for interactive work in a live Blender session: inspecting a rig, posing and scrubbing a clip, measuring bone angles and paw contact, trying a fix before you script it. Its viewport renders are self-checks only; anything the owner sees still comes from `scripts/assets/capture`. Anything that ships must be reproducible: put the final steps in a script under `scripts/assets/meshy/` (or a steps JSON) that runs headless with `blender.exe --background --factory-startup --python`, and save results under new file names in `assets-source/meshy/<id>/`. Never leave the only copy of a result in an unsaved live session; save the `.blend` and re-export the GLB with the repo's graft and compare scripts. Round 1 and 2 files stay untouched.
- ffmpeg and yt-dlp were installed with winget; they are not on the Git Bash PATH until a restart. Prepend `$LOCALAPPDATA/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin`.
- Meshy: the owner has set Meshy up for Codex. Claude used the Meshy MCP; the Meshy CLI 0.4.0 (`npm exec --yes --package=meshy-cli@0.4.0 -- meshy ...`) is the same service. Rigging and animation calls cost credits (a rig 5, an animation 3, texture 20): ledger entry first, every time.
- Ports: dev 5310, preview 5311, e2e 5340, your own servers 5320 to 5399. Do not touch 5000, 5001, 5173 to 5190, 5234, 5244, 8080, 9099, 9199. Stop servers you start, by PID.
- The pipeline scripts are driven by `scripts/assets/meshy/dogs.json` and name no dog (`src/dogs/no-hardcoded-dogs.test.ts` scans scripts, including `.py`, comments and all). Dog-specific numbers go in JSON under `assets-source/meshy/<id>/`.

## 4. Rules the owner has set, and what they cost when missed

- **Render in the game's look.** The capture tool, not Blender, for anything the owner sees.
- **Audit every clip frame by frame before showing it.** The owner finds anatomy faults in minutes, including in clips he did not ask about. Side view every frame through transitions, per-frame bone rotation deltas to catch flips, contact measured on the paw and rump skin (not a lowest-band shortcut). Things he has flagged: a sit whose rump is off the floor reads as a crouch; hindquarters flipping backward; hind legs floating in a rest; a sudden joint-angle shift in a transition; bent legs while eating or sniffing (legs stay straight, the neck reaches down); paws-up with the front paws too low (high under the chin, wrists curled down); paws floating in a sit; a snout that elongates in a yawn.
- **Study his references.** `references/<id>/` holds his private photos and videos (`images/`, `videos/`, `previews/`). Open them only to study poses, on this computer. Never copy them into the repo, never upload them anywhere, never describe the people in them. Your own frames and sheets go in a scratch folder. `${S}/refs/<id>/NOTES.md` from round 3 (scratch, may be gone) listed the best clips: Loki lying down `VID_20190526_131747` 4 to 7 s, sit `VID_20191022_153559`, sniff `VID_20190706_094813`, paws-up `VID_20190929_131018`; Remy is mostly photos (sit 005, 033, 034; lie 023, 042; paws-up 059 to 061).
- **Audit tool.** The owner has the `/watch` skill set up for Codex as well; use it for every motion audit. Local engine only for his private reference videos (nothing is uploaded). It samples at most 2 frames a second, so for transitions pass dense `--timestamps` (every 0.1 s, or every frame) with `--detail transcript`. On this PC there is no system Python: `watch.py` runs with Blender's bundled Python (`C:/Program Files/Blender Foundation/Blender 5.3/5.3/python/bin/python.exe`), with the winget ffmpeg and yt-dlp folders on PATH. Keep `--out-dir` in a scratch folder.
- **Loki.** Healthy, loved, simply present. Never ill, hurt, in pain, scared, scolded, humiliated or limp; tired or bored is fine. A draft where he looks wrong is held back, not shown, and described in words. No "play dead", cower, howl or attack actions (denylist in `docs/LOKI.md` section 9). Gentle wording in everything the owner reads: code comments, logs, commit messages, report text. A dog's name never sits next to a failure word ("assets not ready", "held back").
- **Gate order** for anything showing a dog: likeness, then key poses, then motion, then in-game. A Meshy rig changes how he moves, which is itself a sensitive change: nothing ships without the owner's gate.
- **Approved meshes stay the source of truth.** Mesh shape, textures, materials, eyelid morphs and sweaters are byte-identical across every rig version unless the owner approves a change (the plume re-skin changes skin weights only, and has its own gate).
- **Generation rules** (`AGENTS.md`): a ledger entry in `docs/GENERATION-LEDGER.md` first (tool, model, input SHA-256s, quote, balance before), then submit once, no automatic retries; existing balances only, never buy credits; download outputs at once (Meshy deletes them after about three days) into `assets-source/` with receipts; photos never go to a service except dogs-only frames the owner hand-picked (D12), each logged. Last recorded balances: Meshy 4,907, Krea about 98,920, Higgsfield 2,865, Magnific 547,560, Runway 1,238 (check with each tool's balance call).
- **Original game.** Genre mechanics only; our own names, art and animation.

## 5. How you and Claude share the repo

- One `claude/` or `codex/<topic>` branch per PR, merge commits only, `main` protected: PRs and a passing `verify` check. Claude opens, checks and merges PRs (D4); if you open one, say so in the PR body and Claude will walk the preview. End commits with your own attribution line.
- Keep to the paths you own: `assets-source/meshy/**`, `assets-source/dogs/**`, `scripts/assets/**`, `artifacts/g5*/**` and new `artifacts/<gate>/**`, `public/dogs/<id>/**` and `src/dogs/<id>/**`. Claude owns `src/` outside `src/dogs/`, `gates/`, `docs/DECISIONS.md` and `STATE.md` entries about gates, and CI. Codex also owns `src/dogs/<id>/**` (packs, habits data, tests under `src/dogs/`), but not `src/dogs/types.ts` or `registry.ts` (contracts: change request to Claude). Run `git status --short` before you commit.
- Large binaries go through Git LFS (`assets-source/**`, `gates/**` and `artifacts/**` images and mp4). Runtime assets in `public/` are plain blobs.
- Shared types are contracts (`src/dogs/types.ts`, `src/sim/types.ts`, `src/save/types.ts`, `src/engine/types.ts`, `src/ui/types.ts`, `src/scenes/home/layout.ts`, `src/game/ids.ts`, `src/config/*`). If a pack seems to need a new field, send Claude a change request instead of editing it.
- **Owner review gates are Claude's job**: Claude holds the artifact tools. For each gate you produce (a) renders in `artifacts/<gate>/<dog>/`, (b) an `index.json` per dog in the same shape as `artifacts/g5c/<dog>/index.json` (motion, camera, today and new file with sha256, clip sequence, a plain `lookFor` sentence), (c) an independent screening note against `docs/LOKI.md` section 8 (a second pass by a different agent where you can), and (d) a short request: what the owner is choosing between. Claude builds the page with `gates/kit/` and reads the owner's answer. Do not ask the owner for approval in chat for design or motion; a gate is the only path.
- **The ping.** Nothing wakes Claude automatically, so when a gate package is ready you commit it, push your `codex/<topic>` branch, and print one message for the owner to paste into a Claude session, in exactly this form (fill the brackets):

  > Codex finished gate <id> round <n> on branch `codex/<topic>` (commit <short sha>). Evidence: `artifacts/<gate>/<dog>/index.json` for <dogs>. Screening note: <path>. Owner is choosing between: <one line>. Please publish the gate page, check the changed rows with /watch, and tell me the link. Not verified: <one line>.

  Then stop and wait; do not continue past the gate. The owner's answer reaches you only through `docs/DECISIONS.md` on `main`; if it is not there yet, ask Claude rather than guessing.
- Report results in three classes, and say what was not verified: automated, emulated (the capture tool, a browser at phone size), real device (only the owner's phone checks count).

## 6. Known pitfalls

- Meshy clips sink paws 7 to 33 mm and never blink on their own; both are fixed by contact passes and the engine's vitals.
- Some round 3 clips carry quick limb steps (up to about 35 degrees per frame); judged as steps, not flips, by the screeners. Check any clip you change the same way.
- Skin-fit retargets (`transfer.py`) worked; constraint retargets did not.
- Loki's long coat hides joints in references: treat joint angles from his photos as plus or minus 15 degrees.
- A Windows path in a Python script run through Blender needs forward slashes or raw strings.
- The `viewer` (`npm run assets:view`) loads every pack in a real browser; run it after any model change.

## 7. Post-release list (recorded 2026-12-20)

Recorded with the Dec 24 plan (D35, D36 and gates G8 round 3, G20, G24 to G28 in
`docs/DECISIONS.md`). Nothing here starts before the release, and each item still goes
through its own gate in order (likeness, key poses, motion, in-game), pre-screened against
`docs/LOKI.md` section 8, with a ledger entry before any paid generation.

### High-fidelity 3D pass (the owner asked to have these flagged)

| Item | Why it waits |
|---|---|
| Mouth interior with jaw and tongue, for an open happy mouth | The rigs have no mouth interior; the Dec 24 close-up keeps mouths closed (G8 round 3) |
| Lower-lid and brow shapes | New morph shapes would change the locked models (D35); the close-up uses existing controls only |
| Eyes that close fully at close range | The lids stay within today's approved amount for Dec 24 (G8 round 3) |
| An eye-direction control | Needs new rig or shape work on the locked models; the head follows the hand instead |
| A lapping clip for drinking | Neither pack binds a drink clip today (both use the fallback); a new clip needs its own motion gate, so the water bowl (G23) keeps today's motion |
| A sleep clip for the pack without one | Needs a new clip, gated for likeness and motion before it ships |
| A knitted garment and a fitted under-coat for the second dog | A wearable piece follows the options page (G27); fitting a knit needs new 3D work |

### Placeholders to refine

Each family is code-built for Dec 24 (D35). A refined or low-poly Meshy model can replace it
later under the same item id without touching saves. The patterns below are proposals; the
builder fixes the exact ids, append-only, in `src/game/ids.ts` when each item lands.

| Family | Built now as | Item-id pattern | From |
|---|---|---|---|
| Food shapes in the bowl | Code-built pellets, pieces, shreds and discs in `src/scenes/home/foodPieces.ts`, one merged mesh per existing `FoodId` | `kibble`, `salmon`, `chicken`, `biscuit` (the stable food ids); the visual look is `care.foodLook` | G25, C2 A |
| Pour containers | A plain paper bag, small prep bowls and a tin, code-built in `src/scenes/home/servePour.ts` | The four existing `FoodId` values and the `care.pour` visual choice | G25, C2 B |
| Shop pieces | Five code-built pieces in `src/scenes/home/furniture.ts`, with footprints and provisional prices in `src/game/items.ts` | `linen-box`, `book-stack`, `low-shelf`, `striped-runner`, `round-weave` | G14, G15, A8, D1, D2 |
| Lamps | Two ceramic shades beside the arch and a matching pair on the side walls, with brass mounts in `src/scenes/home/sideLamps.ts` | `lamp-wall` | G26, C4b |
| Garden pieces | Low-poly code-built trees, flowerbeds, paths, stonework and far buildings in `src/scenes/home/outsideRecipes.ts` | `garden-<look>-<part>` from each recipe's stable part ids (for example `garden-pocket-park-front-tree-west-trunk`) | G26, C3 |
| The bird | One plain brown garden bird, code-built in `src/scenes/home/gardenBird.ts` | `bird-garden`; the common perch is the existing exterior sill | G26, C5 |

### Set aside, from the throwing item and elsewhere

| Item | Where it came from |
|---|---|
| The ball's bounce and roll | Throwing (G24): after the release |
| Flick-speed throws | Throwing (G24): after the release |
| A third fetch ending | Fetch (G24): not chosen; both endings stay |
| The butterfly by the window | Outside the window (G26): after the release |
| Drag placement for arranging | Arranging (G15): tap a piece, then a floor square, for now |
| A movable sofa | Arranging (G15): the bowls, window, sunbeam and sofa stay fixed |
| The optional prep step | G28, January |
