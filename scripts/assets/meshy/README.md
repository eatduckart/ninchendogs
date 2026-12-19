# Meshy re-rig pipeline (D19 to D24, D29)

Rigs a dog with Meshy's quadruped skeleton, pulls library clips, then carries that skeleton onto the
approved model. Work happens on copies only: approved meshes, painted textures, eyes, eyelid morphs and
outfits are never edited, and the final file proves it (decode comparison against the source).
Nothing in these scripts names a dog: every dog is one entry in `dogs.json`.

| File | Runs in | Does |
|---|---|---|
| `dogs.json` | data | Registry. Per dog: source GLB (repo path + SHA-256 + joint/clip counts), height, model forward, visual yaw, body meshes to upload, parts left out and why, body-axis joints, texture prompt, and a `transfer` block for stage 2. Shared: Meshy's quadruped skeleton facts and roles (`meshySkeleton`) and the library action list (readable action name, cycle type) |
| `denied-actions.json` | data | Single shared list of the 32 excluded Meshy quadruped action IDs and name patterns (portrayal contract, section 9), read by `denylist.mjs`, `pipeline.mjs`, `meshy_common.py`, `optimize-glb.mjs` and the pack contract |
| `denylist.mjs` | Node | Shared excluded-action guard for Meshy planning, file registration, receipts, recipes and pack clip bindings |
| `meshy_common.py` | Blender | Shared helpers: registry, paths, glTF JSON and axis conversion, slotted-action helpers |
| `inspect_glb.py` | Blender | Read-only JSON report of a GLB: meshes, morphs, materials, bones, clips |
| `bake_static.py` | Blender | Stage 1 upload: bind pose, morphs at zero, base colour only, rotated so the body faces +Z. `--pose <name>` first poses the dog's own legs with `uploadPoses.<name>` (folder `upload-<name>`) and records the pose, every moved bone's skinning matrix and its inverse in `bake-transform.json` |
| `render_check.py` | Blender | Contact sheet plus numeric summary: `static`, `clip` (frames of one clip) or `pose` (one frame of one action, e.g. the stage-2 stills); `--meshes` draws one outfit only, each mesh plays its own shape-key slot |
| `limb_sections.py` | Blender | Counts separate outlines in horizontal cuts, to show where legs join the coat (`limbs_not_separated`) |
| `silhouette_gaps.py` | Blender | Daylight between the legs in flat front, side and back silhouettes: how high and how wide, per 5 mm (what the rig check looks at) |
| `rig-transform.mjs` | Node | Writes `<dog>/rig/rig-transform.json` from the rig GLB and the upload it came from (`--pose <name>` for a posed upload): translation, residual, scale, skeleton, joints |
| `transfer.py` | Blender | Stage 2, one command per dog: lines the Meshy rig up with the approved model (a posed upload's rig is moved back to the approved stance first), transfers weights (registry modes per mesh, weight splits), makes the carry socket, imports the library clips, runs `retarget.py`, exports, grafts, decode-compares and round-trip-checks `<dog>/combined.glb` |
| `retarget.py` | Blender | Retargets legacy signature clips onto the Meshy skeleton (skin fit by default; the constraint method stays selectable) with paw-slide, sole, mesh-deviation and pass-through checks |
| `verify_combined.py` | Blender | Replays every action of `combined.glb` against `combined.blend`, every mesh vertex for vertex, each on its own shape-key slot |
| `render_retarget_compare.py` | Blender | Legacy-against-retarget sheets for review, from a partial run (`--meshes` for one outfit) |
| `graft-glb.mjs` | Node | Puts the approved mesh accessors (positions, normals, UVs, indices, morph targets) back byte for byte after Blender's export, with the new skin re-indexed onto them; also the approved materials, textures, samplers and images (original order, so a palette atlas, its per-axis wrap and KHR_texture_transform survive) and node extras |
| `compare-glb.mjs` | Node | Decode-compares the approved core of two GLBs (meshes, morphs, materials at every level with texture references resolved, each mesh's material, image bytes, node extras, extensionsUsed, a socket node) |
| `glb-stats.mjs` | Node | GLB summary without a 3D library: triangles, joints, clips and durations |
| `pipeline.mjs` | Node | Denylist guard, fixed request IDs for every paid call (`tasks.json`; `plan <dog> --pose <name>` for a posed upload's upload, texture and check), downloaded-file log, `RECEIPTS.json` |
| `render_g5.py` | Blender | Stage 3: Eevee comparison videos (720x720, 30 fps, H.264 MP4) and a face portrait per dog and rig, in the one studio of `g5Studio`; `--measure` prints a new dog's eye height and centre |
| `g5_sheet.py` | Blender | Decodes finished MP4s and lays frames out in rows, for screening the files themselves |
| `g5-index.mjs` | Node | `promote` copies only renders screened `keep` into `artifacts/g5/<dog>/`; `index` writes `artifacts/g5/INDEX.json` (hashes, sizes, one-sentence look-fors, pairs, held-back reasons) |
| `motion_tools.py` | Blender (library) | Round 2. Pose and key helpers that `refine_combined.py` and `finish_clips.py` import: floor contact (each paw's lowest coat point per key, a smoothed root lift plus leg IK pinning, baked back to FK rotation keys) and authored motion (key poses of root move and turn, bends and paw targets, solved analytically per frame as a two-bone leg plus metatarsus and foot, then keyed) |
| `refine_combined.py` | Blender | Round 2, route A, after `transfer.py`: from its `combined.blend`, keeps and renames the plan's clips (the rest go), authors new motions from the plan's authored JSON, puts paws on the floor, writes side-view check sheets (`--sheets`), exports, grafts, decode-compares and runs `verify_round_trip.py`. Writes `<work>/combined.glb`, `combined.blend`, `combined.verify.json` and `refine.report.json` |
| `finish_clips.py` | Blender | Round 2, route A, a fix pass on `refine_combined.py`'s scene: a steps JSON (`author`, `padsFlat`, `turnBones`, `overlay`, `stance`, `contact`, in order) rebuilds or adjusts the named clips and derives new ones; every clip no step names is left as it was. Then the same export, graft, decode-compare and round trip; writes `finish.report.json` |
| `verify_round_trip.py` | Blender | Round 2, route A: replays every action of `<dir>/combined.glb` (whatever its name; `--prefixes` to narrow) against `<dir>/combined.blend`, every mesh vertex for vertex on its own shape-key slot, plus the rest pose and the carry socket. `refine_combined.py` and `finish_clips.py` run it; `verify_combined.py` stays as it was for stage 2 |
| `rig_round2.py` | Blender | Round 2, route B: repairs a dog's round-1 scene and carries its current motions across, in phases that each save `<work>/round2-<phase>.blend` (`--from-blend` resumes, `--stop-after` stops): `rig` (graft the plan's bones from the approved source rig, repair weights; the rest pose must not move), `carry` (each plan clip becomes `retarget_<clip>` by `retarget.py`'s skin fit), `author` (generated key poses, e.g. a rear-up, carried like the rest), `contact` (paws onto the floor by IK, baked to FK), `export` (export, graft, decode-compare, `verify_glb_scene.py`, then the plan's output files) |
| `posture_touchup.py` | Blender | Round 2, route B, between `rig_round2.py`'s `contact` and `export`: stands the plan's `posture.clips` taller toward a reference clip's stance (shoulders and hips raised, neck taking back the torso turn so the head keeps its look, paws shifted a share toward the reference, legs re-solved, the rise eased wherever a leg would lock straight), measures floor contact again with `rig_round2.py`'s rule, and writes `round2-contact.blend` back with a `posture` section in `round2-report.json` |
| `verify_glb_scene.py` | Blender | Round 2, route B: the same replay check for any file names (`--blend`, `--glb`, `--out`, `--prefixes`); `rig_round2.py` `export` runs it |

Blender: `"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python <script> -- <args>`, run from the repo root.

## Stage 1 for one dog (paid calls)

1. `bake_static.py <dog>`, then `render_check.py assets-source/meshy/<dog>/upload/static.glb <png> --axes`; look at it.
2. `node pipeline.mjs check <action_id> [name]` checks an individual action before a request.
   `node pipeline.mjs plan <dog>` checks every configured action and the existing records.
   Passing an ID check still requires the review list, pre-screen and gate.
3. Ledger entry first (`docs/GENERATION-LEDGER.md`), then Meshy MCP: `create_upload` + `curl --fail -X PUT`,
   `texture_model` (meshy-7, 2k, no PBR, the registry prompt), `check_rigging`, and only if riggable
   `rig_model` (quadruped, registry height). One submission per item; a retry reuses its request ID.
4. Download every result at once (`curl -fL -o`), `node pipeline.mjs file ...`, `node rig-transform.mjs <dog>`,
   then `animate_model` one action per call, downloads, `render_check.py --mode clip`, screen by eye into a
   `SCREENING.json`.
5. For each clip, record the planned task ID with `node pipeline.mjs set <dog> clips.<id>.task_id <task_id>`.
   Register the exact planned file with `node pipeline.mjs file <dog> clip <path> <task_id> <id>`.
   Run `node pipeline.mjs receipts` before transfer, then record ledger results and balance.
   The transfer checks each clip against the receipt for this pack, action and file hash.

If the rig check refuses the bind pose with `limbs_not_separated` (a long coat hiding short legs), add an
`uploadPoses.<name>` block to the dog (leg top bones, the paw bone kept level, `abductDegrees`, `spreadDegrees`),
then `bake_static.py <dog> --pose <name>`, `limb_sections.py` and `silhouette_gaps.py` on the result, look at
`render_check.py`, `node pipeline.mjs plan <dog> --pose <name>`, and run step 3 on `upload-<name>/static.glb`.
Pass the posed upload's own height (`checks.heightMetres` in its `bake-transform.json`) as `height_meters`:
Meshy scales the model to it. `rig-transform.mjs <dog> --pose <name>` then points stage 2 at that upload.

When a library clip is renamed, record its original action ID and exact receipt path in the
pack's recipe. For example, `"clipSources": { "meal": { "kind": "meshy", "actionId": 1096,
"receipt": "assets-source/meshy/<id>/clips/1096-eat.glb" } }`. A clip kept under its library
name uses the same check with the ID from `libraryActions`. Locally authored or carried
motions keep their existing recipe names.

## Stage 2 for one dog (no paid calls)

`transfer.py <dog>` writes `assets-source/meshy/<dog>/combined.glb`, `combined.summary.json` (every number
below), `combined.blend` (editable, for authoring missing motion) and `combined.verify.json`. A dog without a
Meshy rig is skipped with a message. What it does, in order:

1. Undoes the stage-1 orientation on the Meshy rig (the upload `rig/rig-transform.json` names, its
   `bake-transform.json`). Blender's importer puts Meshy's rest pose one root-node offset (half the delivery
   height) too high; the script moves it to the glTF bind pose and moves that offset into the root keys of every
   clip. Reports nearest-vertex and landmark residuals in mm.
   **Posed upload** (`upload-<name>/`, a rig whose rest pose is the upload pose): the floor translation is undone
   too, the source armature is put in the recorded pose (`uploadPose.poseBonesLocal`) to line the meshes up, then
   the rig goes back to the approved stance (`rebase` in the summary): every Meshy joint is moved by inverse
   linear-blend skinning, the upload pose's legacy skinning matrices blended with the legacy weights of the
   approved surface around the joint (within its nearest distance + 15 mm, 1/d^2; a joint whose skin is under 20%
   posed bones, deep in the body, stays exactly), and every Meshy vertex goes onto the rest position of the
   approved vertex it sat on. Meshy joints keep their rest orientation (identity in the file), so the clips'
   rotation keys play from the approved stance and their translation keys (root only) stay deltas. The summary
   also proves the recorded skinning matrices match (`skinningMatchesRecordMax`) and that every approved mesh
   sits exactly on its basis at the new rest (`restPoseCheck`).
2. Weights, per approved mesh (`transfer.weights`, keyed by glTF mesh or node name): `transfer` (Data Transfer,
   nearest face interpolated, from the Meshy mesh), `{"transferFrom": <mesh>}` (from another approved mesh's new
   weights, e.g. eyelids from the coat), `{"copy": <mesh>}` (same topology, vertex for vertex), `legacy-map`
   (legacy weights renamed through `legacyToMeshy`, or to the Meshy bone that skins most of the same coat),
   `{"rigid": <bone>}`; any of them with `onlyBones` (a garment that should hang from the torso) and
   `garmentFrom` + `garmentReachMm` (a body worn under a garment takes the garment's weights where it lies
   under it, fading out). All normalised, at most 4 influences; an unweighted vertex stops the run. Before any
   transfer, `weightSplits` may move part of a Meshy bone's weight to a joint Meshy left unweighted, in the share
   the legacy skin gives a region (a paw skinned with the forearm). Shape keys stay as they are.
3. The carry socket becomes an empty on the registry's parent bone, with the approved socket's exact rest transform.
4. Every library clip the screening did not hold back becomes `meshy_<name>`: 30 fps keys on whole frames plus the
   exact end, open loops closed with their missing last key (`cycle` in the registry). Each clip is checked against
   the Meshy mesh as the clip file poses it (for a posed upload: on the vertices no moved joint touches, and every
   vertex against the Meshy mesh moved back to rest), for floor contact on every frame (lowest point, each paw's
   sole) and for how far each other mesh slides on what it is worn on (`wornOn`; a part that only shows in one
   shape key, `wornShapeKey`, is checked with it on). A missing screening file holds nothing back.
5. `retarget.py` makes `retarget_<clip>` for the registry's legacy clips. Default `skin-fit`: per frame, every Meshy
   bone takes the rigid motion that best carries the vertices it skins onto the approved mesh as the legacy rig
   deforms it, refined on the blended skin; every approved mesh's legacy morph channels come along on its own
   shape-key slot. No bone map is needed. Every other approved mesh gets its own deviation from its legacy copy
   and its slide on what it is worn on, legacy and new.
   `artifacts/g5/stage2/retarget-method-comparison.json` shows why the bone-to-bone rotation method was not kept.
6. Blender export, then `graft-glb.mjs` and `compare-glb.mjs` (positions, normals, UVs, indices, morph targets,
   texture bytes, materials with their samplers and texture transforms, node extras and the socket must decode
   identical to the source), then `verify_combined.py` (every mesh, every action).

Review images: `render_check.py <combined.glb> <png> --mode pose --action <name> --front-axis -Z [--meshes ...]`,
and for retargets `transfer.py <dog> --skip-library --out <tmp>` followed by `render_retarget_compare.py`.
Development: `--stop-after align|weights|clips|retarget`, `--only-retarget a,b`, `--only-library id,id`,
`--config <copy of dogs.json>` to try registry options without touching the registry.

## Stage 3 for one dog: G5 comparison renders (no paid calls)

1. `render_g5.py <dog> current --out <staging>/<dog>` and `render_g5.py <dog> meshy --out <staging>/<dog>`
   (stage outside `artifacts/g5`; about 0.2 s a frame). A rig whose model does not exist yet stops with a
   message. Each motion writes `<motion>__<rig>.mp4` and a sidecar JSON (clips played, seconds, the window
   when cut at `maxSeconds`, the lowest point of the visible meshes, eyelid closure per frame summarised as the
   peak and the longest stretch held a quarter or half closed, any prop and where it stood, camera, size,
   SHA-256); each rig also gets `portrait__<rig>.png`. A motion that uses a retarget the dog's screening file
   (`transfer.screening`) holds back, or a clip the model does not have, is skipped with a message, so
   `render_g5.py <dog> meshy` never renders a held-back clip for review.
2. `g5_sheet.py <sheet.png> <motion>__current.mp4 <motion>__meshy.mp4` and look at every sheet. Record a
   verdict per render in `artifacts/g5/screening.json` (`keep`, or `held` with the reason in words).
3. `node g5-index.mjs promote <staging>`, then `node g5-index.mjs index`.

What a dog needs in `dogs.json` for this: a `g5` block with the meshes to show (an outfit is just a different
list), `eyeShapeKeys` (the blink keys, which locate the eyes on any mesh), `eyeHeightMeters` and `centre`
from `--measure`, the model per rig, the portrait pose per rig, and `motions`: per motion a clip sequence per
rig (`{clip, repeat}` or `{group: [...], repeat}`, optional `startAtSeconds`, optional `framing`, optional
`props`) and a one-sentence `look`. A motion with only one rig is rendered for that rig alone. Studio, camera,
light and encoder settings are shared in `g5Studio`, so every dog is shot the same way and at its true size.
Optional `lidShapeKeys` (shape key to how far it closes the eye) lets the sidecar track partial lid keys; without
it the blink keys count as fully closed.

Props (`g5Studio.props`): shared shapes a motion can list under `props`, e.g. `"props": ["bowl"]` for eat. The bowl
(plain cream ceramic, 14 cm across, 4.5 cm tall) stands on the floor under the muzzle (the head's front-most
12 mm; the head is every vertex within `headRadiusHeights` x the dog's height of the eyes, which the blink keys
locate) at the frame the muzzle is lowest, and moves forward along the dog's facing only as far as needed to keep
every non-head vertex below its rim 4 mm outside it. Each rig gets its own placement from its own clip. Nothing
moves the dog. The sidecar records the centre, how far the muzzle dips, the body clearance and how many head
vertices (beard, ear fur) pass through the wall.

## Round 2 (G5 repair, no paid calls)

Round 2 repairs the round-1 file without any paid call: all of it is Blender and Node work on the
copies under `assets-source/meshy/<dog>/`, ending in `combined-r2.glb` and `combined-r2.blend`, with a
`round2.json` that records how every clip was made and checked. Two routes were used, one per dog; each
dog's `round2.json` names its route, plan and scripts. Both end with the approved meshes, morphs, materials and
images decode-identical to the source (`graft-glb.mjs`, `compare-glb.mjs`) and every action replayed against
the authoring scene.

**Route A: transfer again, then refine.**

1. `transfer.py <dog> --config <copy of dogs.json> --out <scratch>/run1`: stage 2 again with the round-2
   overrides (recorded in `<dog>/round2-transfer.json`).
2. `refine_combined.py <dog> --plan <dog>/round2-plan.json --blend <scratch>/run1/combined.blend --work <scratch>/final
   --config <same copy> [--sheets <dir> --sheet-views side,quarter,front]`: keeps, renames and authors clips
   (the authored key poses in `<dog>/authored-r2.json`, built with `motion_tools.py`), puts paws on the floor,
   exports, grafts, decode-compares and runs `verify_round_trip.py`. Copy `combined.glb` and `combined.blend` to
   `<dog>/combined-r2.*`.
3. After the pre-screen, `finish_clips.py <dog> --steps <dog>/round2-fix.json --work <dir>` changes only the clips
   its steps name (and adds derived ones), then exports and checks the same way; copy the results over
   `combined-r2.*` again.

**Route B: repair the round-1 scene in phases** (weights repaired, bones grafted from the approved rig).

1. `rig_round2.py <dog> --plan <dog>/round2-plan.json --work <scratch> --stop-after contact` (phases `rig`,
   `carry`, `author`, `contact`; resume any phase with `--from-blend <scratch>/round2-<phase>.blend`).
2. `posture_touchup.py <dog> --plan <dog>/round2-plan.json --work <scratch>` (only when the plan has a `posture`
   block): rewrites `<scratch>/round2-contact.blend`.
3. `rig_round2.py <dog> --plan <dog>/round2-plan.json --work <scratch> --from-blend <scratch>/round2-contact.blend`:
   the `export` phase writes the plan's `outputs` (`combined-r2.glb`, `.blend`, `.summary.json`,
   `.verify.json`) with `verify_glb_scene.py`'s report.

Review renders of the result come from the in-engine capture tool (`scripts/assets/capture/README.md`), not
from Blender; Blender sheets (`--sheets`) are working checks only.

## Adding a dog

1. Add an entry under `dogs` in `dogs.json` (copy an existing one): source path and SHA-256, the joint and clip
   counts, `heightMeters`, `modelForward` and `visualYawRadians` as the game pack uses them, the glTF mesh names
   of the body, the leg joints that define the body axis, and a texture prompt. Run stage 1. If the rig check
   reports `limbs_not_separated`, `limb_sections.py` shows how high the legs stay separate.
2. Add its `transfer` block: the armature name to keep, the screening file, the body mesh used for alignment,
   any mesh that needs `legacy-map` weights, the carry-socket node and its Meshy parent bone, and under
   `retarget` the legacy clips to carry over, the legacy bone the Meshy root follows, and the legacy bones that
   count as torso and lower limbs for the pass-through check. Loki's block is already prepared.
3. Run `transfer.py <dog>`. No script changes are needed. A brand-new dog with no legacy rig simply has no
   `retarget` block and gets the Meshy clips only.
4. Add its `g5` block (see stage 3; `render_g5.py <dog> current --measure` gives the numbers) and render.

## Findings so far (2026-12-15)

- Meshy keeps metres. `texture_model` re-centres the bounding box; the rig puts the feet back on y = 0.
  The net upload-to-rig offset is in `<dog>/rig/rig-transform.json`. `rig_model` scales the model to
  `height_meters` (the rig GLB records `meshy_delivery_scale`), so pass the upload's own height.
- Loki's bind-pose upload was refused (`limbs_not_separated`); the `a-stance` upload (legs 14° out and 10° fore
  or aft, paws level, 10.8 mm lower) passed: riggable, animatable, quadruped. Its silhouettes show wider daylight
  between the legs (13.8 cm at 2 cm height in front, against 6.2 cm at rest), not higher daylight (the chest coat
  still closes it at 6.8 cm). His rig has 34 joints of the same template, not Remy's 56: no jaw, no ear bones,
  tail1 and tail4 only, spine_03 and neck_01/neck_03 in place of spine2 and neck2, five bones per fore leg and
  six per hind leg (no frontLeg_04, frontFoot or rearLeg_02).
- A posed upload's rig keeps the pose as its rest (Meshy joints have identity rest rotations, so the stance is in
  the joint positions) and every library clip plays from it. `transfer.py` now moves it back (stage 2, step 1):
  for Loki 20 of 34 joints move (up to 48 mm, the paws), 14 stay exactly; the recorded skinning matrices match the
  ones rebuilt from the pose to 4e-9; the Meshy mesh lands on his approved rest coat within 0.1 mm; every approved
  mesh sits on its basis at the new rest within 0.00004 mm; the library clips then stand and walk in his own stance.
- Meshy skinned each of Loki's paws with the forearm or hock bone and left the paw joint (frontHorselink,
  rearFoot) almost empty, so a retargeted paw that curls (his greet, his rest) folded into a point; `weightSplits`
  gives the paw joint the legacy paw's share (soles then within 0.2 to 0.5 mm of the legacy clips).
- Loki's legacy rig moves his long hind-leg fur with `fur.hind.*` helper bones; Meshy's 34 joints cannot, so the
  retargeted sit crumples that fur under the rump and the lie shows a crease across the flank (mesh up to 58 mm
  off the legacy clips there, everything else within 12 to 34 mm). The sweater hides the flank crease.
- A garment hangs from the torso: the legacy sweater and the fitted coat under it follow only body, chest, neck and
  upper fore legs. With Meshy's weights the sweater followed the thighs and creased in the sit; `onlyBones` and
  `garmentFrom` fixed that (sweater slide on the fitted coat in the sit 28 mm against 64 mm in the legacy clip).
- A few of Loki's approved sweater normals have zero length; `compare-glb.mjs` counts identical values as 0 degrees.
- The rig's walking clip is library clip 1107 under another name.
- Meshy library clips come at 24, 25 or 30 fps; `run`, `idle03`, `wag tail`, `fox sit` and `leopard lie down`
  are open loops (their last key is one step before the first pose returns).
- A Blender 5.3 import/export round trip of the untouched approved Remy changes normals by up to 0.6 degrees and
  recomputes the eyelid morph normals; hence the graft step.
- Remy's Meshy and legacy skeletons put joints centimetres apart and skin different regions (Meshy `neck2` is
  88% legacy `head`), which is why bone-to-bone rotation copying fails there and the skin fit does not.
- Stage 3 (G5 renders): Eevee runs headless in Blender 5.3 at about 0.2 s a 720x720 frame; a 3 to 5 s H.264
  clip is 0.1 to 0.5 MB. Eevee suns light a diffuse floor by strength x sin(elevation) / pi, which is how
  `g5Studio` was calibrated. Raw Meshy clips sit 7 to 33 mm below the floor (and Cat-Sniff floats up to 32 mm
  above it), against 0 to 2 mm for the approved standing clips; the renders show this as it is. Meshy clips have
  no eyelid or blink animation. Paws-up poses need the `tall` framing to keep the head in frame.
- Stage 3 for Loki: his raw Meshy standing clips keep his paws 14 to 29 mm below the floor for the whole clip (Remy 7 to 14),
  so at full size his toe tufts are hidden and he stands visibly lower than in his current idle; the renders show it as it is.
  A constant lift per clip (from `combined.summary.json` sole heights) is the owner's call. The bowl prop fixes the read of his
  current eat (face to the floor without a bowl). Meshy idle01 at 1.5 s tips his head so the brow fur covers his eyes; his portrait
  uses 2.5 s. Meshy fox-stretch turns his front soles to the camera as flat toeless discs; Meshy idle02 ends in a squat-like crouch.
