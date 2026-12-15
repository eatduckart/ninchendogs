# Research

A faithful distillation of the 16 research reports and 3 fact-checks run on 2026-12-15,
before the plan was approved, so that nothing depends on the planning session's journal.
Facts are as found on that date: versions, balances, prices and bug statuses move.

Decisions are not made here. They live in the approved plan and `docs/DECISIONS.md`; where a
report recommended something different, the decision is noted beside it. The binding
portrayal rules are in `docs/LOKI.md`; design rules in `docs/DESIGN.md`.

## How to read this

- **`old:`** means the earlier project at `~/g/remy-daycare-app` (read-only
  from here). Paths after it are relative to that repo's root, with line numbers as the
  reports cited them.
- **Confidence** labels are the reports' own: *verified* (read from a primary source or the
  file itself), *likely* (strong secondary evidence or inference), *unverified*.
- **URLs** are as the reports cited them, fetched 2026-12-15 unless another date is given.
- **Privacy.** Personal names, email addresses, private paths, private media file names and
  their dates were left out by rule. Where an old file name carries a personal name, the file
  is described instead of named.
- **Old repo vocabulary:** the earlier game is a daycare-themed Remy game; "BFF" is its code
  name for the Loki companion feature; "the host" is its human caretaker character.

## Map of reports

| Report (journal label) | Area | Section |
|---|---|---|
| `dog-glb-inventory` | The dog GLBs, rigs, clips and expression limits | 1.1 |
| `loki-bff` | Loki in the earlier game: model, behaviour, personality | 1.2 |
| `dog-likeness-provenance` | How both likenesses were made and approved | 1.3 |
| `gen-tools` | Generation services, balances, prices, capabilities | 2 |
| `voice-recognition` and `verify:voice-recognition` | Own-word voice tricks on phones | 3 |
| `pwa-3d-perf` and `verify:pwa-3d-perf` | Engine, budgets, asset pipeline, PWA facts | 4 |
| `firebase-auth-ci` and `verify:firebase-auth-ci` | Sign-in, Firestore, Hosting, CI | 5.1 |
| `process-ci` | How the earlier project worked, its CI and this PC | 5.2 |
| `design-system` | Tokens, type, components, artwork, rules | 6 |
| `mobbin-references` | UI references and patterns | 7 |
| `genre-mechanics` | Genre mechanics, personality, originality boundary | 8.1 to 8.5 |
| `gameplay-docs` | The earlier game's design record; lessons | 8.6, 9.4 |
| `runtime-code` | The earlier game's runtime: what lifts | 9.1 to 9.3 |
| `world-env` | World, props and cast | 9.5 |
| `ui-shell-audio-save` | Shell, audio and saves | 9.6 |
| `grief-aware-design` | Evidence behind the portrayal contract | 10 |
| `design-tree-critic` | A completeness check of the decision tree | 11 (still running at handover) |

## What the fact-checks changed

Three reports were fact-checked (36 claims): 22 confirmed, 14 partly right, none refuted.
The corrections folded into the plan:

1. **Auth initialisation:** pass `popupRedirectResolver` in `initializeAuth` (the lazy
   per-call pattern breaks `linkWithRedirect` and can lose Safari's user gesture), and never
   let boot wait on Auth (section 5.1).
2. **Installed-iPhone sign-in** is neither confirmed nor refuted by any primary source: a
   real-device gate, with phone sign-in as the later fallback (5.1).
3. **Toolchain:** firebase 13 and `@firebase/rules-unit-testing` 6 require Node 24.12 or
   later (this repo uses Node 26); firebase-tools 15.40 warns that Java below 25 will be
   dropped in version 16 (the portable JDK 21 works today); preview expiry accepts only m, h
   and d units (5.1).
4. **`firebase.json`** must name `"database": "(default)"` and the chosen `"location"`,
   because a deploy creates a missing database in `nam5`, permanently (5.1).
5. **Firestore stays on its memory cache**; the persistent cache has an open Safari hang
   after full-page navigations such as a redirect sign-in (5.1).
6. **Installed-mode detection** must also test `fullscreen` and `minimal-ui` if the
   manifest uses fullscreen; Hosting transfer is enforced monthly (5.1).
7. **Voice:** do not lock MFCC plus DTW before a recording spike; the embedding tier costs
   about 6 MB over the network, not 14 MB; `navigator.audioSession.state` is not shipped;
   switching to `play-and-record` is unproven; the CSP needs `manifest-src`, `worker-src`,
   Google script sources and `frame-src` (3).
8. **iOS speech recognition** now works inside installed apps but shipping iOS 27 has a
   first-session-only regression (fixed on WebKit main 2026-12-14, not yet released); the
   microphone re-prompt on every launch is confirmed (3, 4.6).
9. **Engine:** a three.js port would touch 39 files, not 135; WebGPU is not blocked by the
   cel shader (`forceGLSL`); desktop needs the BC7 transcoder; HEVC with alpha can now be
   encoded on Windows; small size corrections (4).

## 1. Dog models and rigs

Reports `dog-glb-inventory` (1.1), `loki-bff` (1.2) and `dog-likeness-provenance` (1.3).
The source files were copied, never edited, into `assets-source/dogs/<id>/source/` in this
repo (pipeline step 1). The plan's per-dog phone budget and the Meshy re-rig route are in
sections 2 and 4.

### 1.1 The dog GLBs

**Authoritative copies** (verified): all four old checkouts hold byte-identical dog GLBs; the
main checkout (branch `claude/record-pr42-live`, 55c980c, the same model blobs as the old
origin/main) is authoritative.

| File | Bytes | SHA-256 |
|---|---|---|
| `remy.glb` | 15,385,932 | 5beda561953685a93faa42592636a617e1b5b3e28b1ed337bb81362a69982bf6 |
| `loki-26.glb` | 19,005,624 | c8d21738623e24937a37819bf83aad715645010768123927cb005c94cdf3e175 |
| `loki-standard-sweater.glb` | 26,602,796 | b52052bd581e0d02a58bb6247dc0ac4d0cdc142482c87c86ddfad124e34a211d |
| `loki-elastic-sprint.glb` | 26,639,952 | 0f8a95a9fa8cce24ab09bda12d01388737cf52d1d758c248081b5d8494fa97aa |
| `pip.glb` (third-dog test model) | 5,772,084 | c727e865... |
| `terrier.glb` | 1,899,616 | 310ef523... |

Last commits touching them: `remy.glb` 0904716 (2026-10-16), the Loki files deecde3
(2026-10-14). The old main's `remy.glb` is the rebuilt model: 39 authored clips plus 6
sprint drafts (45), pinned by the old `runtime/remyAsset.ts` and its release receipt
(Blender 5.2.1 LTS, 100 channels per clip).

**Remy** (verified): glTF 2.0 binary from Khronos glTF Blender I/O v5.2.40; JSON chunk
769,504 bytes plus BIN 14,616,400; 36 nodes, 1 skin, 2 meshes, 45 animations, 2 materials,
1 texture. Metres, Y up, faces -Z, grounded at Y = 0; coat bounding box 0.287 wide x 0.500
tall x 0.567 long. No Draco, meshopt or quantisation.

- **Clips (45; 60 Hz samples on a 30 fps timebase; in place, the runtime owns travel):**
  idle 4.000; walk 1.000; trot 0.667; run 0.433; carry 1.000; sniff 3.000; sit_down 0.800;
  sit 4.000; rise_sit 0.500; lie_down 1.200; rest 4.000; rise 0.600; belly_up_wiggle 1.600;
  belly_up_nap 5.000; belly_up_rise 1.000; curl_down 1.600; curled_sleep 5.000; curl_rise
  0.900; lap_settle 1.000; lap_nap 5.000; lap_rise 0.700; side_settle 1.400; side_sleep
  5.000; side_rise 1.000; paws_up 1.200; play_bounce 0.800; jump_takeoff 0.250; jump_air
  0.600; jump_land 0.350; lip_lick 0.400; lick_person 0.900; eat 2.000; pickup 0.600; drop
  0.600; idle_look 3.000; idle_shake 1.200; idle_yawn 2.400; idle_ear 1.500; blink 0.333;
  sprint_a 0.333; sprint_b 0.333; sprint_c 0.367; sprint_d 0.333; sprint_e 0.600 (the
  default); sprint_f 0.300 (seconds). Nominal speeds: walk 0.32, trot 0.65, run 1.55, sprint
  2.3 m/s.
- **Skeleton (33 joints):** root, body, hind_upper/lower/hock/paw L and R, spine_01,
  spine_02, chest, fore_upper/lower/paw L and R, neck, head, CarrySocket, ear.L, ear_tip.L,
  ear.R, ear_tip.R, jaw, tongue, tongue_02, tongue_03, tail_01, tail_02, tail_03. Expression
  bones: jaw (7,123 coat vertices), a 3-bone tongue (drives the tongue mesh only),
  two-segment ears, a 3-bone tail, neck, head. No eyelid, brow, eye, lip, cheek or nose
  bones. Symmetric; 4 influences per vertex.
- **Meshes and morphs:** Remy_Coat 76,934 vertices / 45,906 triangles with 6 sparse morphs:
  Breath (10,330 vertices, 0.68 mm), EyeRetreat (moves nothing; kept for compatibility),
  Quarter, Half, ThreeQuarter, Blink (lid keys moving the same 5,843 vertices: the lids are
  part of the coat mesh); Remy_Tongue 288 vertices / 556 triangles. No eyeball, teeth or
  mouth interior.
- **Material and texture:** one 2048 RGB PNG albedo (6,754,542 bytes); tongue flat pink. No
  normal or roughness maps; no extensions.
- **Byte split:** texture 43.9%, geometry 29.7%, morph targets 16.4%, animation 5.0%, JSON
  5.0%. A lossless meshopt plus WebP pass measured 7,973,132 bytes on the pose GLB but was
  not adopted (needs runtime decoders).

**Loki** (verified): the three Loki files form an append-only chain: `loki-26.glb` is the
approved natural-coat actor (21 clips); `loki-standard-sweater.glb` keeps its binary prefix
and adds a fitted under-coat, the sweater mesh with a four-palette atlas and
`Loki_NaturalCoat` (an alias of the original coat accessors); `loki-elastic-sprint.glb`
appends one clip, `sprint`. Old tests assert each prefix equals its predecessor.

- **Clips (duration in seconds / channels):** idle 4.000/83; blink 0.333/83; attention
  2.400/83; walk 0.867/83; walk_regular 0.367/83; trot 0.300/83; sit_down 1.200/101; sit
  4.000/101; rise_sit 1.000/101; settle 1.500/101; rest 4.000/101; rise 1.000/101; sniff
  3.000/101; greet 2.000/101; pickup 0.600/101; drop 0.600/101; chew 1.200/101; eat
  2.000/101; bark 0.800/101; carry 0.267/101; run 0.250/101; plus sprint 0.300 in the
  sprint file. idle, blink, attention and walk are sampled at 30 Hz, the rest at 120 Hz.
  Nominal speeds: walk 0.14, walk_regular 0.42, trot 1.0, carry 1.2, run 1.8, sprint 1.8 m/s.
- **Skeleton (32 joints, `Loki20_Rig`):** root, body, chest, fore.upper/lower/paw L and R,
  neck, head, CarrySocket, ear.L, ear.R, jaw, LookTarget, hind.upper/lower/hock/paw L and R,
  tail.base, tail.tip, and six `fur.hind.*` helpers (the coat over the hind legs is skinned
  to the helpers and hind.paw; hind.upper/lower/hock carry no weight). Jaw: only 264 coat
  vertices, authored maximum 0.17 rad. No spine, ear-tip, tongue, eyelid, brow or eye
  bones. **Asymmetric** posed sculpture (torso yawed 30.7 degrees from -Z, face 6.7 degrees,
  eyes at different heights giving about 7 degrees of head tilt, a shorter left foreleg), so
  poses cannot be mirrored.
- **Meshes and morphs:** coat 30,161 vertices / 26,569 triangles with 8 morphs (Breath,
  EyeRetreat, and six coat and floor correctives: SitCoat3, RestCoat2, RestCoat3, RestCoat4,
  GroundCoat1, RestTransition); two lash meshes (105 vertices each) and two lid meshes (218
  each), skinned to the head, each with LidQuarter, LidHalf, LidThreeQuarter, Blink, collapsed
  under 0.5 mm at rest. Totals 30,807 vertices / 27,825 triangles, 24 morph targets on 5
  meshes; bounding box 0.344 x 0.375 x 0.454 m. The sweater files add the sweater (57,198
  vertices / 113,523 triangles, 8 morphs) and the natural-coat alias: 118,166 / 167,917
  total; 141,348 triangles visible with any palette, 27,825 with outfit "none".
- **Materials and textures:** BakedMaterial (albedo, normal and metallic-roughness),
  near-black lashes, pale lids (both `KHR_materials_specular` factor 0); images: normal 2048
  RGB (5,631,921 bytes), derived-eye-albedo 2048 RGBA (5,314,683), metallic-roughness 4096
  RGB (229,647); the sweater atlas is an 8192x256 RGBA PNG (55,154 bytes) with reference,
  winter, christmas and halloween tiles. **The runtime never uses the normal or
  metallic-roughness maps** (5,861,568 bytes on disk).
- **Byte split (`loki-26`):** texture 58.8%, morph targets 25.0% (six of eight coat targets
  stored dense), geometry 9.9%, animation 3.7%, JSON 2.0%.

**pip.glb** (verified; the dev-only third-dog test pack here): a different generated dog
(materials `tripo_material_*`); 22 clips with 88 channels (idle, sniff_greeting, walk,
trot, run, turn_left, turn_right, play_bow entry/hold/exit, retrieve, carry, drop, tug,
startle, recovery, sit entry/hold/exit, rest entry/hold/exit); 29 joints including jaw,
tongue, eyelid bones and a mouth socket; 14 meshes, 6,292 vertices / 8,776 triangles with a
mouth interior, teeth, gums and lashes; morphs blink.L, blink.R, rest.furRelax; one 1024 PNG.
Animation is 63.3% of its bytes. It is on a third, incompatible skeleton, which is what makes
it a good test that a new dog loads without engine changes. (`startle` is a review-list clip
for any shipped dog; the test pack is never shipped.)

**How the old runtimes drive them** (verified):

- Remy: clips derive from sim state; sit and lie chains with entry, loop and exit; after 20 s
  of lying, side_settle then side_sleep; nap by spot (bed curl, lap nap, otherwise belly-up);
  gestures paws_up or play_bounce; gait by speed with hysteresis (trot above 0.47, run from
  1.28, sprint from 1.70 m/s); exact-name binding with weights easing at 12 per second;
  seeks through `placeAt()`, which writes private Babylon 8.56.2 fields. Seven clips ship
  unwired and unreviewed in game (idle_look, idle_shake, idle_yawn, idle_ear, blink, pickup,
  drop).
- Remy's procedural layers: steering yaw on neck, head and ears; an expression layer (snub,
  stare, caught, lick) cross-faded at 10 per second; a lip-lick mouth overlay; stationary
  carry; a measured carry point; a squash-and-stretch spring; morph managers keep every
  target bound to avoid shader recompiles. No procedural blink, breathing, tail wag,
  look-at or ear emotion.
- Loki: 18 logical actions; walk binds walk_regular, run binds sprint; one-shots protected;
  missing clips fall back to the nearest measured gait, then idle, then bind pose, and are
  reported; 0.25 s cross-fades; pickup and drop seeked by the sim clock so mouth contact
  lands at 0.33 s. Procedural layers: a look layer (yaw up to 60 degrees, pitch +12 / -16,
  6 s in every 18), the visual yaw, the wardrobe atlas offset, the toy grip, a sprint
  foot-lock solver, bind and morph restore on every clip change, **reduced motion pauses
  idle** (forbidden here), synthetic cues.
- **Blink and breathing are baked and metronomic** on both dogs: one blink at the same phase
  of every 4 s idle, sit and rest loop, one breath per 4 s; both dogs blink in sync.
  Randomising means not binding those morph tracks and driving lids in code.
- **No tail wag** exists as a state on either dog (only baked inside a few clips; Loki's idle
  tail moves about 1 degree).

**What exists for the game's verbs** (verified; EXISTS, PARTIAL or MISSING):

| Verb | Remy | Loki |
|---|---|---|
| Eat from a bowl | exists (eat loop, mouth about 9.5 cm above the floor) | exists (eat loop with a contact marker, never triggered in the old game) |
| Drink | partial (eat pose plus the lip-lick overlay) | partial (eat pose; no tongue) |
| Bath, scrub, shake off | missing; idle_shake exists unwired | missing |
| Petted (head, back) | partial (lid squint, expression lift, lick_person) | partial (lid squint, look toward the hand, sit, rest) |
| Belly rub | partial (the only belly-up loop has the eyes closed) | missing (needs new coat correctives) |
| Sleep or nap | exists x4 (belly-up, curled, lap, side) | partial (rest keeps the eyes open; a closed-eye loop is new, sensitive content) |
| Yawn, stretch | yawn exists unwired; stretch missing | missing (jaw capped; no mouth interior) |
| Sit, lie, stay | exist | exist |
| Give paw, high five | missing (closest paws_up) | missing (closest greet) |
| Roll over, spin | partial | missing |
| Sit pretty | partial (paws_up) | partial (greet) |
| Speak or bark | missing (no bark clip) | exists (closed-mouth head toss) |
| Come | partial (no autonomous approach in the old game) | exists (follow behaviour) |
| Trot, run, sprint | exist | exist |
| Leap catch | partial (jump trio, no open-mouth snatch) | missing (no jumps at all) |
| Carry, drop, give | exist (drop unwired) | exist |
| Missed-catch recovery | missing | partial (behaviour only) |
| Agility (hurdle, tunnel, weave, ramp, table) | partial | mostly missing or partial (no jumps, no spine bones) |
| Tail wag, proud, shy, play bow, dig | wag missing; proud partial; shy missing; play bow partial; dig missing | wag missing; proud missing; shy behavioural only; play bow missing; dig missing |
| Curious head tilt | partial (idle_look, idle_ear unwired) | partial (attention unwired; look layer has no roll) |
| Greeting | partial (paws_up plus lick_person) | exists (paws-up greet) |
| Leash walk | partial (gaits; no leash, collar or attach node; Remy's model has a clean neck by owner ruling) | partial (the sweater covers neck and chest) |

**Expression feasibility** (verified):

- Remy helps: a jaw with real muzzle weights (the yawn opens 38 degrees), a 3-bone tongue,
  two-segment ears, a 3-bone tail, two spine bones, graded lid keys, a symmetric rig, 16
  approved key poses (`approved-poses.json`: belly_up_nap, belly_up_wiggle, curled_sleep,
  eat, jump_tuck, lap_nap, lick_person, lie, lip_lick, look_around, paws_up, play_bow,
  side_sleep, sit, sniff, stand) and a parametric clip library. Hard: no brow, cheek,
  lip-corner or nose controls; no mouth interior; painted eyes; every re-export must
  re-apply the lid-normal patch or the lids shade "as glass beads"; separate overlay meshes
  near the coat get hidden by the outline pass's depth write.
- Loki helps: separate lid and lash meshes, a calibrated look layer, well-weighted ears and
  plume tail, and an editable packed `.blend` in the old repo. Hard: the jaw and the missing
  mouth (pant, yawn, lick and an open-mouth bark need new geometry on the approved face);
  one bone per ear; no spine bones; the asymmetric sculpture; floor correctives that must
  exist identically on three meshes.
- **Eyes are painted, not modelled** on both dogs: no gaze direction, pupil size or moving
  highlights; all eye expression comes from lids, head, ears and body.
- **Atlas fragmentation:** Remy's albedo has 18,515 UV islands (about 2.5 triangles each;
  1.28 to 1.44 texels per mm; a 27 mm eye opening is about 35 texels); Loki's has 3,416
  (2.1 to 2.3 texels per mm). Painting, AI upscaling or image-model edits in atlas space
  smear across unrelated islands; texture changes must be projected or baked from 3D views,
  and a regenerated texture means a new atlas. Fur is sculpted relief plus painted strands
  ("the fur's light and dark strands are paint, not lighting"); no hair cards.
- **Retargeting between the dogs:** names, topology, rest frames, proportions (fore leg
  0.218 vs 0.163 m; hind 0.258 vs 0.167 m; height 0.500 vs 0.375 m) and morph sets all
  differ. What is shared is the authoring code: Remy's builder is Loki's gait math adapted,
  so a parametric clip function can be re-run per dog. The plan's Meshy re-rig (D19) is meant
  to give both dogs one shared skeleton so clips become shareable through `src/dogs/_shared`.
- **Append-only GLB extension** is the established, likeness-safe pattern: export a
  temporary rig, discard its geometry, append only new sampler data to the frozen GLB, and
  test that the binary prefix and earlier JSON are unchanged.

**Authoring sources** (verified): Loki's editable sources are tracked in the old repo
(`game/assets-source/loki/actions-26/loki-rig.blend` 16.2 MB with `build_actions.py`,
`rig_math.py`, `gait_math.py`; `sprint-elastic/loki-sprint.blend`;
`standard-sweater/loki-standard-sweater.blend`). **Remy's approved rig `.blend` is not on
this machine** (the old `rebuild/build/` folder is gitignored and was on the owner's Mac);
the builders pin input hashes and ran on Blender 5.2.1 LTS on macOS. This machine has Blender
5.3 (byte-identical regeneration not guaranteed) and no system Python (Blender's bundled
Python can run the Blender-side builders). Options it gave: the owner copies the `.blend`
from the Mac; regenerate from the builders; or import `remy.glb` into Blender and splice
animation-only data back.

**Standing reference-media rule** (verified): the private references lived outside the old
repo on the owner's Mac; a recorded override (2026-10-01) said never open, list, copy,
commit or upload anything under the old repo's reference folders. Here D12 replaces it with
the hand-picked `references/` folder rule.

**Gaps, risks and decisions it recorded:** missing clips listed in the table above; missing
procedural layers (wag, randomised blink and lids, breathing-rate control, ear emotion, head
roll; a look-at for Remy); no props with contact data (bowls, bath, disc, leash attach,
agility); no wet or dirty coat variants; no optimised runtime assets; never-reviewed clips
may trigger new review rounds. Risks: 42 MB of unoptimised GLBs; about 110 MB of GPU memory
for Loki's unused maps; the sweater's weight; facial work is historically the most expensive
(Remy's closed eyelids took about ten owner review rounds and shipped with documented coat
crossings; Loki's likeness took versions 15 to 19); Loki cannot open his mouth, so a "speak"
shows a closed-mouth bark (design around it); generation tools cannot write to these rigs;
the old runtime leans on Babylon 8.56.2 private fields. Decisions: Babylon 8.56.2 with the
lifted runtime [adopted for Dec 25]; how missing animation is produced [report: procedural
layers first, then scripted Blender clips appended to the frozen GLBs; owner: Meshy re-rig
proven in parallel, D19 to D23]; Loki's face [frozen; a small tongue tip only if the owner
asks; G8]; jumping events for Loki [report: no; G11 plans a ground-level disc format for
him]; default coat [D20: seasonal default, sweater slimmed or on demand]; low care states for
Loki [only calm states and gentle asking; D18]; references [renders by default; D12 and D29];
Remy's editable rig [ask the owner for the `.blend` first]; the phone budget [optimised
derivatives with a mid-distance camera until a phone test; pipeline step 2].

### 1.2 Loki in the earlier game (the companion feature, code name BFF)

Report `loki-bff`. "BFF" is never expanded in the old repo; it is the code name of the Loki
companion feature (`old:game/src/bff`): a deterministic Loki simulation, a Babylon renderer,
the purple-chicken prop, a seasonal wardrobe, a companion panel, synthetic sounds and a
private memory mode. The owner approved the companion gameplay on 2026-09-29 and it is
merged to the old main; physical-device and final "living behaviour" acceptance were never
recorded. Memory is built but switched off.

**"26" is an iteration number, not a count** (verified). `actions-26`, `living-26` and
`loki-26.glb` name the 26th asset iteration (style-19 likeness, animated 20 to 22, gaze 23,
locomotion 24, rejected 25, actions 26). The shipping model carries 22 clips and the old
simulation uses 18 logical actions.

**Files** (verified; hashes recomputed and matching their pins):

| File | Bytes | Clips | Notes |
|---|---|---|---|
| `loki-26.glb` | 19,005,624 (sha256 c8d21738...) | 21 | natural coat only, 27,825 triangles |
| `loki-standard-sweater.glb` | 26,602,796 (b52052bd...) | 21 | adds the sweater and natural-coat meshes |
| `loki-elastic-sprint.glb` | 26,639,952 (0f8a95a9...) | 22 | adds `sprint`; the one the old runtime pins |

Payload: 11.2 MB of PNG (a 2048 albedo 5.31 MB; a 2048 normal map 5.63 MB and a 4096
metallic-roughness map that the cel shader never uses; an 8192x256 sweater palette atlas),
about 0.7 MB of animation, 167,917 triangles across all meshes (one coat variant renders at
a time). Sources: `old:game/src/bff/asset.ts:3-5`, `old:game/src/bff/README.md:77-79`.

**Rig and expressiveness** (verified). Skin `Loki20_Rig`, 32 joints: root, body, chest,
fore upper/lower/paw L and R, neck, head, CarrySocket, ear.L, ear.R, jaw, LookTarget, hind
upper/lower/hock/paw L and R, tail.base, tail.tip, and six `fur.hind.*` coat-support joints.
Morphs: each coat surface carries 8 (Breath, EyeRetreat, SitCoat3, RestCoat2, RestCoat3,
RestCoat4, GroundCoat1, RestTransition); lid and lash surfaces carry 4 (LidQuarter, LidHalf,
LidThreeQuarter, Blink). No brow, mouth-shape, smile, tongue or ear-tip controls. Open eyes
are painted into the albedo with baked catchlights. The jaw is a bounded lower-muzzle control
(max 0.17 rad) with no mouth interior or tongue, so chew and bark are closed-mouth. Sources:
`old:game/assets-source/loki/actions-26/README.md:7,13`, `old:BFF_STATE.md:83-89,273-275`.

**Size and axes** (verified). 0.375 m standing, exactly 75% of Remy's 0.50 m (the owner's
ruling, replacing about 90%); length 0.454 m, width 0.344 m; navigation radius 0.207 m.
Metres, Y-up, local -Z forward, paws at Y = 0. A fixed `visualYaw` of -0.5352737 rad aligns
the body axis because the approved sculpture's face and torso point in different directions.
Sources: `old:game/docs/BFF-DESIGN.md:11-13`, `old:game/src/bff/navigation.ts:6`,
`old:game/src/bff/asset.ts:5`.

**The 22 clips** (verified; the runtime owns travel): idle 4.0 s loop (fallback for any
missing action); blink 0.333 s; attention 2.4 s (a small look-up); walk 0.867 s (gentle
0.14 m/s, 121 mm stride); walk_regular 0.367 s (0.42 m/s, bound to logical walk); trot
0.3 s (1.0 m/s); sit_down 1.2 s; sit 4.0 s loop (hold with breathing and blink); rise_sit
1.0 s; settle 1.5 s (stand to sphinx with staggered forepaws); rest 4.0 s loop (sphinx, head
up); rise 1.0 s; sniff 3.0 s loop; greet 2.0 s (paws-up rear with paw paddle, tail wag, head
tilt); pickup 0.6 s (grip marker at 0.33 s); drop 0.6 s (release at 0.33 s); chew 1.2 s
loop; eat 2.0 s loop (head-down nibble, neck and head 0 to 6 degrees each, contact pose at
0.30 s); bark 0.8 s (head toss, ears swing, no mouth opening); carry 0.267 s loop (1.2 m/s
trot holding the toy); run 0.25 s (1.8 m/s); sprint 0.3 s (1.8 m/s, 0.54 m stride gallop,
bound to logical run). Sources: `old:game/assets-source/loki/actions-26/animation-manifest.json`,
`old:game/assets-source/loki/sprint-elastic/animation-manifest.json:11-33`.

**Clips never played** (verified): `eat` is authored, repaired twice and reviewed, but the
old simulation never poses it (a test asserts that noticing human food "does not invent
consumption"); blink and attention are unbound (blinks are baked into the sit and rest
holds; a procedural gaze layer replaced attention); the slow walk and the old run are
unbound. Remy's set for comparison: 45 clips, no bark and no chew; Loki has no sleep,
belly-up, jump, lick, yawn, shake or play-bounce clip.

**The old brain** (verified). `old:game/src/bff/system.ts` steps one immutable Loki record
with a pure `stepLoki(before, environment, intents)` at 120 Hz. Only host observations
(tick, Remy's pose, zone and speed, walk maps, people, sunbeams, portals, alerts) and
explicit intents enter it; no dates or wall clocks; the renderer never feeds a pose back.

- Intents (9): follow, release, memory-start, memory-end, reassure, greet, throw-chicken,
  take-chicken, drop-chicken.
- Routine selection when not following: one seeded draw per expired hold. Below 0.18 with
  a free mouth, fetch and chew the chicken; below 0.32 when a person has food out, stand
  0.65 m beside them (never eats); below 0.56 with a familiar human present, settle by
  their feet; below 0.70 with a stranger present, observe from 1.8 m; otherwise walk to a
  window sunbeam and settle into a 14 s rest. Sunbeams are the three real window light
  patches and are absent in the evening.
- **Posture machine with protected one-shots.** Postures chain through authored
  transitions only (stand, sit_down, sit, rise_sit; settle, rest, rise). One-shots are
  protected: new intents wait, and a greet or bark requested while he is down is queued and
  plays after the rise. Greet turns at 2.4 rad/s and bark at 4.5 rad/s instead of snapping.
  This rule came out of the living-26 reviews.
- Following: beyond 1.15 m or a blocked line he heads for a point 0.85 m behind Remy at
  max(0.28, min(1.7, Remy's speed)), or 1.7 to 2.7 m/s when more than 3 m behind; within
  range he sniffs, then sits after 4 s; one visit only, not saved.
- **Crowding:** if Remy stays within 0.42 m for 2 s, Loki picks a reachable point about
  1.2 m away, drops the chicken first, and walks off at his ordinary pace for up to 6 s; if
  no space is reachable he simply sits and observes.
- Familiarity: the host is familiar from the start; anyone else after 90 s of calm presence
  within 2.5 m; saved and never decays. One paws-up greeting per visit for a familiar person
  within 1.25 m; Remy gets one on his first nose within 1.6 m. Strangers are only observed.
- Protective bark: the only trigger is a real toy bounce at speed 2.5 or more within 2.6 m;
  one 0.8 s bark, then a 30 s cooldown; a nose from Remy cancels it with "reassure".
- Fetch: a seeded draw; 52% he trots back at 1.45 m/s and drops it within 0.8 m of Remy,
  48% he chews it alone for 6 s. Both are intended.
- Home and pace: an uninvited Loki chooses home; ordinary stroll 0.28 m/s against Remy's
  0.32 m/s; play and follow reach 1.7 to 2.7 m/s.
- Gaze: a procedural neck and head layer (60 degrees yaw, 12 up, 16 down, shared 35/25
  with the neck) looks along travel; when still he looks at the person he is beside, or at
  Remy when 0.42 to 2.2 m away, for 6 s out of every 18 s ("long quiet breaks preserve the
  shy older-brother character; no continuous scanning"); suppressed during rest, sniff,
  eat, chew, greet, bark and transitions.
- The player was Remy in the old game. Nosing Loki opened a small panel ("Come with me",
  "Make yourself comfy", "Back", and an outfit selector). There was no petting, feeding,
  washing, calling or command system.
- Navigation: bounded A* on a 0.35 m grid (max 10,000 cells, 4,096 expansions) with
  swept-circle line checks; waits beside unreachable perches instead of warping.
- Renderer: an abortable timed load (8 s), PBR converted to the cel shader with a warm
  outline (#62584C, width 0.0018), preallocated morph slots, 0.25 s clip blends, playback
  rate matched to measured clip speeds, contact clips seeked by sim time. On a failed load
  the base game continued without Loki (the hazard ninchendogs forbids).
- Persistence: its own localStorage key with outfit, familiar ids and the chicken's resting
  place; a newer version's save is never overwritten.

Sources: `old:game/src/bff/system.ts`, `navigation.ts`, `attention.ts`, `view/index.ts`,
`view/animation.ts`, `view/look.ts`, `store.ts`, `runtime.ts`, `companionPanel.ts`,
`living.test.ts`, `bff.test.ts`, `contacts.test.ts`.

**Reviews on file** (verified; sampled stills from automated reviewers, never owner or
device acceptance; "ready for integration QA" is the strongest status any Loki animation
holds): sit and rest passed (a real sit, unlike the rejected iteration-25 crouch); settle
and rise forepaws glided about 11 cm in sync and were fixed by staggering; chew, bark, run
(a constant 9 to 21 mm crouch) and greet (a frozen hold) needed repair; eat read as frozen
from the game camera until the nibble was driven from neck plus head (about 12 to 15 degrees
total, never below the contact pose); final model c8d21738 "ready for integration QA" with
known limits (closed-mouth chew and bark, sub-millimetre floor residuals, eat readability
modest at game distance). Sources: `old:game/qa/bff/actions-26/*.md`,
`old:game/qa/bff/living-26/*.md`.

**The owner's recorded visual rulings** (verified): candidates 13 and 15 rejected; a
generated concept judged spot on; style 17 an improvement, with a request for softer,
friendlier, livelier eyes and subtle coat volume; style 18 much better, about 95% there;
style 19 approved. Motion: the walk read stiff with legs constantly bent as if crouching
(fixed in 22); the head must swivel naturally (gaze 23); the iteration-25 sit was rejected as
a crouch. Wardrobe: the standard fit preferred, then an option for no outfit.

**Sweater** (verified): "standard fit", chosen 2026-10-01; one continuous knitted torso,
chest and neck shell with two sleeveless front-leg openings, skinned to the same rig and
mirroring the coat's morphs; one 8192x256 atlas holds four striped palettes (everyday,
winter, Christmas, Halloween) switched by texture offset. Outfits none, everyday, halloween,
christmas, winter; a fresh device follows the local calendar (October Halloween, December
Christmas, January and February winter, otherwise everyday); a manual choice persists. The
garment alone is 113,523 triangles (141,348 dressed against 27,825 bare) and grows the file
from 19.0 to 26.6 MB; small fur and seam flecks show at high magnification. In ninchendogs
D20 keeps the seasonal default with manual choice winning, and the sweater is slimmed or
loaded on demand to meet the phone budget.

**Personality as documented** (verified). Loki: a smaller white Maltese, catlike, shy until
he knows someone, protective, food-loving, fond of home, sunbeams and familiar feet, slower
stroll but keeps up in play, paws-up greeting for loved ones, walks away gently when crowded,
returns the chicken only sometimes. Remy (from the old gameplay spec): an apricot toy or
miniature poodle; belly-up naps; inspects everything; nose licks; expects VIP treatment;
friendly with anyone, standing paws-up to invite a stranger to play; wiggles belly-up into
rugs to claim the spot; a picky eater whose favourite is salmon; sneaks human food with
"bougie taste"; insists on a lap; "supervises" like a micromanaging manager. The brief's
"easily distracted" (Remy) and "slower to learn but focused" (Loki) appear nowhere in the
old files; the closest are Remy "inspects everything" and Loki's long quiet attention. The
documented nuance the brief omits: **Remy is the picky eater, Loki is the food lover.**
Loki's look from the reference review: dark round eyes, black nose with faint tan staining,
ears that hang and blend into the head fur, a compact body with a plumed tail curled over
his back; grooming varied over the years. His toy: a small purple rubber chicken with an
orange beak, red comb and coloured dots, carried by the neck across his mouth; the old game's
chicken is procedural geometry (about 21 cm) and not an approved final asset.

**Reuse it named:** the brain as a generic `DogBrain` parameterised by personality
(routine weights, gaze duty cycle, stroll speed, fetch odds, familiarity time); navigation
with a per-dog radius; the gaze chooser with personality-driven on and off times (Loki's
long quiet breaks; Remy's near-continuous attention that hops between targets); the GLB
actor view as a per-dog view, keeping "a failed load never shows a substitute dog"; the clip
controller with a per-dog binding table and its missing-action report (a ready dev readout);
the look profile (measure a second one for Remy's rig); the wardrobe; the chicken as a
shared toy model; the pinned asset manifest as one manifest per dog checked in CI; the
editable Blender rig `old:game/assets-source/loki/actions-26/loki-rig.blend` with
`build_actions.py` for new clips (its commands assume macOS paths); the synthetic cues; the
versioned local store; the behaviour tests as the first DogBrain suite.

**Gaps it recorded:** no autonomous Remy brain; no dog-to-dog play (three activity stubs
exist: chicken-hunt, gentle-chase, hide-and-seek); no needs model; no petting, feeding,
watering, washing or calling; no voice code; missing Loki clips for the new loop (drink,
lick, yawn, shake-off, bath and brush reactions, petting reactions, sleep, play bow, jump
and disc catch, agility, leash walk, tired and bored idles, tricks beyond sit and down); no
facial expressions (lids and blink only); Remy has no bark or chew; no close-range or
portrait evidence of Loki; the owner's answers to the reference review's questions are not
on file; no recorded ages, favourite foods beyond the two above, known commands or real
tricks.

**Risks it recorded:** regenerating or re-texturing Loki for expressiveness is likely to
lose the approved face (seven candidate rounds; painted eyes), so expression work extends the
existing rig rather than regenerating the model; a close camera exposes the static face;
asset weight on phones (26.6 MB dressed plus 15.4 MB Remy; about 5.9 MB of Loki's file is
textures the shader ignores); the sweater multiplies triangles five-fold; lifting code is not
copy-paste (zones, portals and Remy-as-player are hard-coded); privacy of the old docs (family
names, emails, reference filenames).

**Decisions it raised, and where they landed:** keep the portrayal contract unchanged (D17);
soft-floor wants for both dogs (D18); Loki's part in walks and contests (G10 to G13); his
sound stays synthetic and sparing (D31); default dress (D20, seasonal default); freeze the
approved look and extend the rig for expression (D22, G8); no memory feature in the first
release; combine the brief with the documented habits into a one-page sheet per dog for the
owner to correct (G1).

### 1.3 Likeness and provenance

Report `dog-likeness-provenance`. No real photograph or video of either dog is in the old
repository or on this machine; everything that looks photographic there is a render. In
ninchendogs, references are hand-picked by the owner into `references/` (D12), which is
gitignored and never opened by agents except as the owner directs.

**Remy's look** (verified): an apricot toy or miniature poodle in his 2025 teddy clip: a
round pompom head about as wide as the shoulders, a clean neck (no harness or collar, by
owner ruling), long drop ears with curly fringe to the jaw. Square body (length about equal
to withers height), straight fairly long legs, deep chest, visible waist, head carried up.
Approved static model: 0.500 m tall, 0.567 m long, 0.287 m wide; eyes 0.383 m high and about
0.068 m apart. Muzzle about a third of head length, narrow and blunt; round dark brown eyes
painted with irises (no eyeball geometry); large black nose, black lips and pads; a long
pink spoon-shaped tongue. Ears flat at rest, lifting and swinging forward on alert. A short
pom tail carried up (the owner had it scaled to 0.62). One solid colour with no white
markings: palest cream face and muzzle, warmest apricot ears, light apricot head and body,
sparse cream belly, faint tan staining at the stop and mouth corners. Sampled albedo
colours (not tokens): #D6A978, #E4B988, #C79A6A, lights #ECC494, darks #B68A5A; outline
#765B42. The web brand coat #8B5A2B is a brand token, not the game coat.

**Three Remys exist in the old project** (verified): the rebuilt realistic teddy-clip model
(the approved game likeness, used here); the film-sculpt cartoon Remy (big head, chunky
curls, glossy eyes; it "still governs the film only"); and the flat 2D identity mark (navy
outline, fill #E3AB7C) for icons. Several old files that look like references show the film
look and must never be used as likeness anchors.

**Remy's approval record in the old project** (verified): owner decisions of 2026-09-29: one
cast, Remy matching Loki's stylisation, proportions, shading and motion quality; Loki frozen;
regenerate Remy the way Loki was made (photo-led concept, Meshy geometry, local refinement, a
new rig, scripted clips); a sleep rule (own bed is circle and curl; a lap is a curled nap;
soft surfaces are belly-up; after about 20 s more lying still, side-lying sleep); a lick rule
(a boop on the host gives two or three licks; no friend-greeting lick). Gates: concept D
chosen; static model approved with "no coat grade" and a smaller, stubbier tail; after four
pose rounds and about seven closed-eye rounds, the closed eyes "larger C" approved
(2026-10-01), with the lid geometry criterion later closed as not repaired (Blink ships with
recorded coat crossings); motion review waived; the Fold6 check still open. **Rejected:** the
old chunky-curl look for the game; concept candidates A, B and C; the production coat grade
on Remy; a large spherical tail; belly-up poses "too stiff and symmetrical", then
"contorted"; a curl that should be "a comfortable little ball"; closed lids "too prominent",
"too circular", fur-covered studies, a recessed crease, closure "shut too tight", wanting "a
more visible black closed eye"; run and sprint drafts with near-synchronised legs; legs
cycling "far too fast".

**Measured real-dog timings for Remy** (verified, from the old photo-free reference doc):
stand to sit about 0.7 s, hindquarters first; licks about 0.3 s each in bursts of 2 to 4;
a lip lick about 0.3 s; a yawn opens over about 1.2 s, holds 0.3 to 0.4 s with eyes squeezed,
closes in 0.3 s, head tipping back 10 to 15 degrees; a paws-up hold re-places a forepaw every
0.8 to 1.2 s; a rug wiggle alternates sides at about 1 Hz; when walking the neck reaches
forward over a level back and attention moves the head before the feet. No legible tail wag
was found in the footage. Source: `old:game/docs/REMY-REBUILD-REFERENCE.md`.

**Loki's look** (verified): a white silky coat in broad soft volumes (not curls); a rounded
head with a central parted fringe gently opened over the eyes; long cream drop ears to jaw
level; large dark brown eyes with darkened rims and two small warm painted catchlights; a
black nose; a short muzzle with a small closed mouth line; a plumed tail curled over the
back; short legs. Standing 0.375 m, length 0.454 m, width 0.344 m. The bind sculpture sits
about 30.7 degrees (body) and 6.7 degrees (face) off model forward, so his head rests in a
slight three-quarter turn. Sampled colours: albedo #E5DCD4 and #E9E2D9, ears #DACBB8 to
#E1D1BE; in the game shader lit crown #F4EEE8, eyes #23201C, nose #2A2622; lid caps about
#EFEDEA, lashes #222233; outline #62584C.

**What "Loki's stylisation" means** (verified): the shared target of the one-cast decision:
a photo-led generated concept turned into a Meshy sculpt with real small-dog proportions (not
a big-head cartoon); a 2048 painted albedo with fine fur strokes; natural dark eyes with
irises and small painted catchlights instead of glossy modelled eyeballs; broad softly shaded
coat forms from smoothed normals; about 26.6k body triangles; matte three-band cel shading
with a thin warm outline; Loki's own coat grade (pow 0.62) and emissive 0.32.

**Loki's approval chain** (verified): a generated concept called "spot on" and made the
likeness anchor; style 17 "an improvement"; style 18 "much better", "95% there"; style 19
"approved" on 2026-09-28 (static GLB ce664e0b...); then the walk accepted (animated 22), the
head swivel approved (gaze 23), the companion gameplay approved (2026-09-29), the sweater fit
"much better, I like the standard fit" (2026-10-01), the integrated runtime approved, then
the No-outfit option he asked for. The sprint clip (2026-10-14) still needs human creative
review. **Rejected:** candidates 13 and 15 derived from Remy's topology ("rejected for
likeness"); the first 3D model from the concept for not sharing the cast's style; the 90%
size; style 17's eyes (wanted "softer, friendlier, more lively"); style 18 at game distance
(wanted more liveliness); separate dark eye domes; the animated-20 blink (faceted caps,
detached wedges, lash flecks); the animated-21 walk ("a little stiff ... as if he's almost
crouching"); a head "locked in a 3/4 view"; the candidate-25 sit that read as a crouch; a
Meshy smart-topology variant with card-like coat flaps. His approved concept image and Meshy
receipts are not in the old repository (50 credits recorded only in the old state file).

**Sweater palettes** (likely): one 8192x256 atlas, four 1024 px tiles with 512 px gutters,
switched by `KHR_texture_transform` (uScale 0.125; uOffset 0.0625 everyday, 0.3125 winter,
0.5625 christmas, 0.8125 halloween). Authored colours: everyday base #565A42 with stripes
#D4CFAD, #C96229, #A73B38, #939C3A; winter #537E89 with #D8D3BF and #799DAB; christmas
#AD5451 with #DFD6B6 and #597B67; halloween #BC7143 with #754D62 and #EDD6AE. **In the
approved render the everyday sweater is far darker** (chest about #101209; stripes about
#7C1A04 and #8C8457), probably from a missing gamma re-encode. The owner approved the
render, so a new renderer must match the renders, not the atlas.

**His purple chicken** (verified): procedural, about 21 cm long and 4 cm girth; body
#754A81, accents #322638, orange beak #CC8A3A, red comb and wattle #A43D3E, dots #639184 and
#BBAD4D; gripped crosswise at the neck from the CarrySocket. A signature toy to rebuild as a
proper toy asset.

**The approved shading recipe** (verified): Babylon StandardMaterial with a cel plugin:
specular black; emissive = diffuse x 0.32; light response quantised to `floor(luma x 5 +
0.5) / 5` and mixed in at 23%. Lights: hemispheric #FFFCF6 at 0.66 with ground #9AA799; sun
#FFF3DF at 0.52; shadow darkness 0.22; ambient about (0.09, 0.09, 0.085). Outline 1.8 mm:
#765B42 on Remy, #62584C on Loki. The optional coat grade `pow(rgb, 0.62)` masked by
`smoothstep(0.16, 0.38, mean)` is on for Loki and off for Remy. No normal maps or specular on
characters. Source: `old:game/src/runtime/world.ts:78-114,127-137`.

**How the models were made** (verified):

- Remy: a reference catalogue from private photos and videos (kept on the owner's Mac);
  a concept batch on Meshy image-to-image (two nano-banana-pro at 9 credits, two gpt-image-2
  at 12; inputs three Remy-only crops and two Loki renders; concept D chosen); three
  single-image meshes from a three-quarter concept failed (the head baked 60 to 90 degrees
  off the body axis); the fix was a front, back and side turnaround fed to multi-image-to-3D
  (meshy-7); then Blender 5.2.1 scripts: normalise (PCA yaw, 0.50 m, grounded, facing -Z),
  refine (weld Meshy's split vertices, donate normals from a smoothed copy, shrink the tail),
  landmarks, rig (weights from a watertight voxel copy, ear weights held off the face, lids as
  morph keys inside the coat, an underside repaint because Meshy only saw three views), and
  fully procedural clips (pure functions of time mixing the 16 approved key poses, analytic
  IK paw plants, 60 Hz samples, byte-identical repeat builds, one promote step). Cost: 216
  Meshy credits.
- Loki: a concept from an unnamed built-in generator; one Meshy image-to-3D run plus a remesh
  (26,639 triangles); local refinement through styles 17 to 19 (crown lowered, cheeks
  widened, coat volume restored, eye rims darkened, catchlights baked and widened, fringe
  lifted); a 26-joint rig, then lid caps and lashes; the walk; the look layer; locomotion
  clips appended to the byte-preserved GLB; then the actions builder adding six fur helpers
  and six coat correctives; the sprint appended. The sweater was authored in TypeScript on a
  local page and patched directly into the GLB by a Node script; Blender is an editing source
  only for it. Cost: 50 Meshy credits.
- Pip (the park dog, the dev-only test pack here): made through the Magnific MCP (reference
  options conditioned on Remy and Loki screenshots, image-to-3D 1,035 credits, auto-rig 580),
  then Blender scripts; the only dog in the project with a mouth interior, teeth, gums,
  tongue, lid bones and blink morphs. Its facial-geometry script is the template if the owner
  ever approves mouth interiors.

**What worked and what failed** (verified): worked: turnaround views into multi-image-to-3D;
welding split vertices and donating normals; voxel-proxy weight transfer; lids as morph keys
in the coat; dropping the coat grade per material for Remy; procedural clips with repeat
builds; appending animation to a byte-preserved GLB; a lossless meshopt plus exact WebP path
(7,973,132 bytes for Remy's pose GLB, pixel-identical, not applied). Failed: single-image
image-to-3D from a three-quarter concept; about a third of Meshy faces flat-shaded from split
vertices; automatic heat weights putting about 78% ear weight next to the eyes; separate lid
meshes hidden by Babylon's outline depth pass; borrowing a face UV patch from Meshy's
fragmented atlas; closed-eye work (about ten rounds, ended "not repaired"); deriving Loki from
Remy's topology; Meshy smart topology (card-like flaps); a trot-to-walk paw slide of 26 to 48
mm left unfixed; sit and lie poses needing coat correctives or about 2 cm of fur sink.

**The quadruped animation standard** (verified, `old:game/docs/QUADRUPED-LOCOMOTION.md`, the
owner-requested acceptance checklist for every clip, retargeted or generated): start from
footage or primary research for the animal and pace, recording what was observed versus
authored; preserve likeness, dimensions, outfit and sockets; declare each paw's touchdown,
release, support window and limb chain, and verify on rendered feet; leading and trailing
legs do different jobs (never one sine wave for both sides); plant the support path at the
authored travel speed (stride = speed x cycle; slowing playback alone causes sliding); open
loaded limbs within reach, with brief compression and no persistent crouch; phase pelvis,
spine, chest, head, ears and tail by function; record every reach correction. Runtime and
validation: clocks pause with the sim; a contact-solver error never ends the render loop;
hash-pin every promoted model; before delivery show the old motion failing a meaningful
guard, measure skinned sole clouds (2 mm floor, 5 mm full-contact drift, 0.2 mm loop seams;
never widened), test real clocks at authored and actual speeds, decode-compare the unchanged
core, export twice and compare, and review side, front and quarter views at full and half
speed in the real renderer. Software passes are not creative or device acceptance.

**Reference images ranked for conditioning** (verified; all renders in the old repo, which is
read-only): Remy: the approved concept D (`game/assets-source/remy/rebuild/concept/remy-concept-d.png`,
1024x1024; its tail pom is the pre-ruling size), the turnaround views (`static/views/`), the
shipped model in the game shader (`game/review/sprint/media/e.jpg`), gait evidence sheets.
Loki: the face close-up in the game shader
(`game/qa/bff/actions-26/proof-c8d21738/neutral-face.png`, 1440x900; the best identity
anchor), the full-body side view beside it, the no-outfit and sweater evidence shots in
`game/qa/loki-standard-sweater/evidence/` (crop the viewer chrome), pose proofs, and the three
384px portraits (skip the "settled" one, whose closed lids read as flat off-white ovals). Every
tracked render of both dogs is neutral in expression. Source photographs are referenced only
by the owner's own hand-picked set (D12); their file names and dates are not copied here.

**Blender sources** (verified): Loki's editable rigs are tracked in the old repo:
`actions-26/loki-rig.blend` (16,247,276 bytes; the canonical animation source),
`sprint-elastic/loki-sprint.blend` (the newest, with sprint), `standard-sweater/loki-standard-sweater.blend`
(editing source only), `locomotion-24/loki-rig.blend` (frozen predecessor). The canonical
runtime binary is the GLB produced by the appenders, not a Blender re-export. Remy's shipped
rig has no tracked `.blend`: it regenerates from tracked inputs and pins a content
fingerprint (d547882c...); the 12 tracked Remy `.blend` files belong to the superseded film
Remy. Every tracked `.blend` is Blender 5.2 format; build scripts hard-code macOS paths and
Homebrew tools; whether 5.3 reproduces the pinned bytes is untested, and files saved in 5.3
will not open in 5.2.1.

**Privacy of provenance files** (verified): the shipped GLBs contain no user-path strings, but
several tracked receipts in the old repo record absolute macOS paths that include the owner's
user name. Never copy receipts verbatim; write new provenance notes with paths scrubbed.

**Gaps, risks and decisions it recorded:** no editable rig for the shipped Remy on this
machine; no Loki concept image; no face close-up of the rebuilt Remy in the shader; no
expression references; no facial morphs beyond lids and breath; missing care, trick and catch
clips; no leash, harness or collar asset; Loki's only low-energy states are sit and a prone
rest; no retargeting map; no optimised variants; untracked prompts. Risks: a close camera
exposes compromises accepted at the far game camera (Remy's lid crossings, painted eyes, no
mouth interiors, sweater flecks); **Loki's closed eyes are flat off-white caps that can read
as blank eyes in close-up, and stillness with closed eyes can read as death**, so every Loki
output is screened; the care loop's tension with his contract; likeness drift; privacy and
ownership terms; the Blender toolchain; 42 MB of models; Loki's off-axis sculpture (a naive
import shows him facing sideways); foot-contact guarantees proven only on Babylon 8.56.2;
wrong-anchor images; the sweater colour mismatch; cost creep. Decisions: which Remy [the
rebuilt one, with the flat mark for icons only; adopted]; may tools change the approved
bodies [freeze; D22]; how expressions and motion are gained [report: extend the rigs in
Blender plus generated references; owner: Meshy re-rig with weights transferred onto the
originals, D19 to D23]; a mouth interior for Loki [try on Remy first, then show Loki's beside
his current face; G8]; reference inputs [renders by default; D12 and D29]; how Loki rests and
which tricks are off limits [awake rest only for launch; no "play dead" or limp pose for
either dog; guardrails]; Loki's needs [wants only; D18 for both dogs]; default outfit [D20];
leash on walks [ask the owner; G10]; which Blender [5.3 is what is installed here; keep new
outputs under new names and pin new hashes]; compression [lossless first; pipeline step 2];
what gets copied [only GLBs, manifests, needed builders and new scrubbed provenance notes].

## 2. Generation tools and balances

Report `gen-tools`: read-only info calls, the Magnific and Higgsfield cost simulators and two
public Meshy doc pages; nothing was generated. Every spend is logged first in
`docs/GENERATION-LEDGER.md` (D24: no caps, existing balances only, never buy credits); the
gate order for anything showing a dog is likeness, then key poses, then motion, then
in-game; `docs/LOKI.md` section 10 governs what reaches the owner.

### 2.1 Balances on 2026-12-15 (verified)

| Service | Plan | Balance |
|---|---|---|
| Meshy | premium; unlimited downloads; texture models meshy-7 (2k/4k/8k) and meshy-n1 (2k) | 5,040 credits |
| Krea | Individual Max (yearly) | 99,562 of 100,000 monthly compute units (all plan units) |
| Magnific | Plus | 547,885 credits (unlimited/relax mode does **not** apply over MCP; every call spends) |
| Higgsfield | Ultra | 2,875 credits |
| Runway | personal workspace | 1,238 credits (625 plan, 613 purchased), not unlimited |

Blender MCP was not connected (Blender must be open with the add-on server); Blender 5.3 is
installed locally.

### 2.2 What the services can and cannot do (verified)

- **No connected tool makes clips, blendshapes or face bones for an existing custom rig.**
  Meshy and Magnific animate only rigs they created; Higgsfield rigging is humanoid (apart
  from a Hyper3D low-poly rebuild with a skeleton and no clips); Krea and Runway have no rig
  or animation tools. Text-to-motion (Meshy, Magnific, Higgsfield Hunyuan Motion) is humanoid
  only. Every motion-control video model outputs pixels, not skeletal data, so video is
  timing and pose reference for keying, never shipped motion of the dogs.
- **Meshy can re-rig a textured static copy with its own quadruped skeleton:** `rig_model`
  with `animation_type` quadruped, 5 credits, up to 300,000 faces over MCP (REST docs say
  380,000 triangles); the model must be textured and face +Z; basic walk and run URLs can come
  back empty for quadrupeds while the task succeeds; `check_rigging` (1 credit) says whether a
  model is riggable; the quadruped skeleton's bone names and count are undocumented. Over MCP,
  `create_upload` (up to 100 MB) feeds only `texture_model`, so rigging an existing GLB needs
  the chain upload, `texture_model`, `check_rigging`, `rig_model` (whether accepted was
  unverified at research time); the REST endpoint accepts `model_url` with quadruped directly
  (the Meshy CLI's `rigging create --model-url`). https://docs.meshy.ai/en/api/rigging-and-animation
- **The quadruped library: 127 actions,** of which only 10 are dog actions (1095 petted while
  sitting, 1096 eat, 1097 idle 01, 1098 petted while standing, 1099 idle 02, 1104 idle 03,
  1105 idle 04, 1106 run, 1107 walk, 1108 wag tail); the rest are cat, cattle, deer, fawn,
  fox, horse, leopard, rabbit, sea turtle and wolf sets (full list in the report; the denylist
  and review list are in `docs/LOKI.md` section 9). No trick, disc, agility, bath or drinking
  clips. The biped library has 677 actions. `animate_model` applies 1 to 10 library ids per
  clip at 3 credits each. Whether other species' actions play acceptably on a dog rig is
  unverified.
- **Retexture keeping UVs:** Meshy REST retexture (`enable_original_uv`), Higgsfield
  `meshy_v7_retexture` and `meshy_n1_retexture` (original UV default true) and Magnific
  `models3d_retexture` (`enableOriginalUv`, default false). The Meshy MCP `texture_model` has
  no such switch. *Here: D22 keeps the approved meshes, textures, painted eyes and sweaters
  untouched; texture refinement is a separate January gate on copies (G17).*
- **Meshy retention and terms** (likely, from the old ledger, read 2026-09-27): API output for
  non-enterprise customers is deleted three days after generation, so download at once;
  non-enterprise inputs and outputs may be used to train; paid-plan customers own their
  output; AI identifiers must not be removed. The old project's dog tasks are no longer
  listed in Meshy; local copies are the only source.

### 2.3 Prices (verified, 2026-12-15)

- **Meshy (credits):** geometry 20 (meshy-7, 7.1, 7.5, latest), t3-preview 10, t2.5 and t2 5;
  Ultra resolution +5; image-to-3D 30 (untextured 20); text-to-3D preview 20, refine 10;
  texture meshy-7 10 (8k 15), meshy-n1 10; rig 5; animate 3 per action; check_rigging 1;
  remesh 5; resize 1; text-to-motion 10 or 3; text-to-image 9 by default; image-to-image 12.
  A full re-rig proof per dog is under 50 credits (texture 10, check 1, rig 5, ten dog clips
  30); the plan budgets about 60 to 70 credits per dog.
- **Krea:** per-generation prices are not reported; quotes come only from `preflight: true`
  on the generation tools (no charge).
- **Runway (credits):** images from 1 to 81 by model (for example nano-banana-3 4/6/12/35 at
  1K/2K/4K/8K); video per second, for example seedance-2.5 30 at 720p (a 5 s clip is 150, so
  the balance covers about 8), kling-4 15.7 at 720p, gen-4-turbo 5, veo-3.1 20 silent or 40
  with audio; kling-3-motion-control 85 per video; act-two 5 per second of driving video;
  video background removal (sam3) 1 per second; 3D Tripo H3.1 only, 20 to 60.
- **Magnific (credits, simulator):** images at 2K Nano Banana 3 65, Seedream 5.5 40, GPT 2.6
  135; character sheet 145; video 5 s 9:16 Seedance 2.5 720p 2,200 (draft 1,000), Kling 3.0
  350, Kling 2.5 140; 3D meshy-7.1 1,160, Tripo quadruped rig 580, Meshy rig 120, Meshy
  catalog animation 120, retexture with original UVs 360.
- **Higgsfield (credits):** Seedance 2.5 5 s 720p 35; Kling 3.0 5 s 10; Nano Banana 3 2K 0.75;
  Seedream 5.5 2K 1.5; GPT Image 2.6 1.25. The cheapest variants.

### 2.4 Model inventories (verified, abbreviated)

- **Krea:** 47 image models (including google/nano-banana-3 with references, masks,
  transparent backgrounds and layered SVG up to 8K; openai/gpt-image-2.6-flare with up to 10
  references, transparency and looping GIFs; bytedance/seedream-5-5 with up to 10 style images;
  krea/krea-3 with up to 8 references and exact regional edits; layer splitters
  nano-banana-3/layers and seedream-5-5-layerize); 50 video models (seedance-2-5 with start
  and end frames and up to 30 references, kling-4, veo-3.1 16:9 or 9:16, wan-3.0; none has a
  loop flag, pose input or alpha output); 16 enhancers (Topaz, Magnific, SeedVR); 14 3D
  generators (generation only, no rigging); 10 audio models; LoRA training (`create_style`:
  Style, Object or Character; none trained); background removal; `swap_video`.
- **Runway:** 45 image models, 38 video models, motion transfer (kling-3-motion-control,
  act-two), alpha cut-outs as WebM or ProRes 4444, upscalers, frame-rate enhancement.
- **Magnific:** 56 image slugs (all take references except flux-realism; transparent
  backgrounds on gpt-2, gpt-2-mini, gpt-2-6, nano-banana-3, seedream-5-5; up to 12 references
  and 8 variants per call); 56 video slugs (many with start and end keyframes; video-driven
  motion models); 13 3D engines; upscalers (precision mode most faithful; never chain
  upscales); character sheets (video, turnaround and expressions formats), variation grids,
  free grid splitting, reusable library characters (animals included), licensed stock
  search, VP9 WebM cut-outs.
- **Higgsfield:** 59 image models, 71 video models (start and end frames on Seedance, Kling,
  Wan and others; Genjutsu motion transfer), 42 3D models (rigging humanoid only), Soul
  identities (people) and Elements (instant references for characters, environments and
  props).

### 2.5 Where generation genuinely helps (and the plan's roles)

Useful: expression and pose reference sheets from renders of the approved models;
motion-reference clips (image-to-video from a side-view render with start and end frames,
static camera, plain background, 5 s); licensed stock dog footage as motion reference; 2D
emotes, item and UI icons, portraits and stills with transparent backgrounds; background art
split into layers; new props, toys, bowls, discs, agility gear and furniture; accessory
textures; upscaling 2D art; short opaque cutscenes. Not helped: anything that must run on
the dogs' skeletons.

**Plan generation roles (pipeline step 4):** Krea is the main tool (expression and pose
reference sheets from renders and approved photos, motion-reference video, 2D marks, emotes,
icons, portrait backgrounds in the cover-art ink-and-wash style); Higgsfield and Magnific
make variants for key generations and do upscaling; Runway is used sparingly (1,238
credits); Meshy does rigs, props and accessories.

**Pipelines it proposed:** expressions first as pose layers from existing controls (ears,
tail, head and neck, jaw, lids, breath) plus readable 2D emote bubbles, then small Blender
additions (brow, mouth-corner or pant controls, a tongue and mouth interior for Loki), with
generated images as sculpting references only; poses as a Blender pose library per rig
(target poses: sit pretty, shake, roll over, spin, play bow, down with chin on paws, disc
catch, hurdle, weave lean, bath shake-off, drinking), with multi-view pose sheets as
references; motion as scripted or hand-keyed Blender clips driven by reference, plus a Meshy
donor-rig spike with a Blender retarget. Never use fear, pain, cower or tucked-tail
references for Loki.

**Plan decisions that differ from its recommendations:** it recommended keeping the custom
rigs and running a Meshy spike later; the owner chose to **re-rig both dogs with Meshy's
quadruped skeleton** (D19), proven in parallel with the Dec 25 build on the current rigs until
a Meshy rig is approved (D21, cut-off about Dec 20), Meshy rigs only with new skin weights
transferred onto the original meshes so approved textures, eyelid morphs and sweaters survive
(D22), and missing motion filled from other library clips, then retargeting, then Blender
authoring on the shared skeleton (D23). It recommended per-service caps; the owner chose no
caps with existing balances only and a ledger (D24). It recommended renders only as uploads;
the owner allowed both dog models to Meshy for rigging (D29) and dogs-only frames from
hand-picked references (D12).

### 2.6 Deprecations (verified)

Krea's meshy/meshy-7 is removed upstream on 2026-12-31 and sunsets on Krea 2027-01-31
(requests already run on meshy-7.5); Runway's gpt-image-2 sunsets 2027-02-10; Magnific lists
meshy-7 as deprecated and several image models as replaced (nano-banana and nano-banana-2-1
by nano-banana-3; seedream 4 to 5-pro by seedream-5-5; gpt-2-mini by gpt-2-6).

### 2.7 Gaps and risks

- **Gaps:** every new clip must be authored (once per dog while the skeletons differ; the
  Meshy re-rig is meant to fix that); no brow, eye-direction or mouth-corner controls; Krea
  prices unknown until preflight; Meshy's quadruped skeleton layout and auto-rig quality on
  these meshes untested; no identity assets saved on any service; upload terms read only for
  Meshy; no tested transparent-video path on iPhone.
- **Risks:** likeness drift (image and video models redraw the dogs each time; an off-model
  or sad-looking Loki is worse than none); the library contains death and cower actions;
  re-rigging replaces approved work (coat correctives, lid normals, sockets) unless weights
  are transferred onto the original meshes; Meshy's 3-day deletion and training terms;
  Runway's small pool; Krea's invisible costs; GLB weight; model churn; Blender scripts last
  documented on macOS paths and exported from Blender 5.2; generated props can carry
  unwanted extras (an old sofa came with a fused puppy), so inspect each.

### 2.8 The likeness and provenance record

See section 1.3 for how the approved looks were reached, which inputs were used, and the
rules carried forward.

## 3. Voice recognition

Report `voice-recognition` and its fact-check `verify:voice-recognition` (7 of 12 claims
confirmed, 5 partly; none refuted). Voice tricks are January work (gate G9). Owner decision
D14: tricks respond to each player's **own words**, in any language, and tap controls always
work. The plan chooses the matcher by a measured spike, MFCC plus DTW against a small
speech-embedding model, because fact-checking found no proof the simpler one is accurate
enough.

**Summary.** Do not build tricks on the Web Speech API. Build a "teach your own word"
recogniser that runs entirely on the device: `getUserMedia`, an AudioWorklet resampling to
16 kHz, an energy endpointer, features, and dynamic time warping (DTW) against three
recordings of the player's own voice per trick. Fallback ladder: the voice matcher; then
hand signals and touch gestures on the same trick command bus with equal rewards; later, a
heavier on-device matcher if the spike's accuracy gates fail. Nothing in the old project
touches the microphone: the whole voice path is new.

### 3.1 Why not the Web Speech API (verified unless marked)

- **Support:** `webkitSpeechRecognition` since Chrome 33 (unprefixed 139); Safari 14.1 and iOS
  Safari prefixed only; Firefox desktop 160; Firefox for Android none. caniuse marks every
  supporting browser "partial"; iOS needs Siri enabled and excludes SafariViewController.
  https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/SpeechRecognition.json
- **Audio leaves the device:** on some browsers recognition uses a server engine by default
  and fails offline; Apple says audio "may be sent to Apple"; a page cannot tell whether a
  session ran on the device. https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition
- **iOS 27 regression:** WebKit bug 321436 (NEW, P2, InRadar, last modified 2026-12-03, no
  Apple engineer reply). Its original iOS 26.6 report is the narrower "no results after an
  audio or video element plays"; on iOS and iPadOS 27.0 to 27.3 beta, sessions after the
  first are deaf (start and audiostart fire, then nothing), in Safari tabs, Chrome on iOS and
  Home Screen apps. Safari 27.0 to 27.3 release notes list no fix. A related bug, 326069
  (only once per tab), was fixed on WebKit main on 2026-12-14 and is not yet released
  (section 4.6). Speech recognition is exposed in Home Screen apps on iOS 26 and 27 and is
  hit by the same bug (the 2021 "not available in Home Screen apps" statement, bug 225298, is
  outdated).
- **Tap requirement** (likely): on iOS 27.2 `start()` from a touch `pointerdown` fails with
  not-allowed; starting from `click` works.
- **Android Chrome** wraps `android.speech.SpeechRecognizer` bound to Google's recogniser
  (`com.google.android.tts` on Android 12+, else the Google app) and never asks for
  on-device recognition. A start beep is reported by developers but not by any primary
  source (a flag-gated in-process path exists; unverified on stable).
  https://chromium.googlesource.com/chromium/src/+/main/content/public/android/java/src/org/chromium/content/browser/SpeechRecognitionImpl.java
- **On-device mode** (`processLocally`, `available()`, `install()`) exists only on desktop
  Chrome 139+ (about 60 MB per language pack) and desktop Firefox 160 (40 languages);
  "Android and ChromeOS currently do not support on-device Web Speech" (Chrome engineer, May
  2026). Edge has the local model only in Canary and Dev behind a flag, and stable Edge had
  network errors in 2026 (likely).
- **Words:** dictionary words in one declared language; no made-up words; no published
  latency figures.

### 3.2 Microphone facts that shape the design

- **Chrome desktop** (verified): since 116 the prompt offers "Allow this time", "Allow on
  every visit", "Don't allow"; a one-time grant ends on close, after 16 hours, or after 5
  minutes in the background. https://developer.chrome.com/blog/one-time-permissions
- **Android installed app** (likely): WebAPK permissions are managed through Chrome, so a
  grant in the tab carries over.
- **iOS Safari tab** (likely, 2021 statements): "If capture is not ongoing, prompt should
  happen again after 1 minute of inactivity"; a persistent grant is possible from Safari's UI.
  Keep the stream open for the whole scene.
- **iOS Home Screen app** (verified as user-reported): asks again on every cold launch, no
  persistent Allow (WebKit bug 327237, filed 2026-10-12, one unreplicated report corroborated
  by older comments on bug 215884); loses capture when backgrounded or locked (bug 239602).
  The fact-check notes "cannot be changed" is too absolute (a blanket Safari setting was
  once a workaround, untested now). Since iOS 26 every Home Screen site opens as a web app,
  so this is the normal case for players who install.
- **iOS changes game audio while the mic is open** (verified): volume drops or moves to the
  earpiece (bug 218012, reports iOS 13.5 to 18.6); playback degrades to a lower rate and mono
  (bug 311451, still on iOS 27 betas); crackling on iOS 27.0.x with echo cancellation on
  (bug 326286; a retest says fixed on 27.2). Pause or strongly duck music while listening.
- **`navigator.audioSession`** (fact-check): only `type` ships (Safari 16.4); `state` and the
  `statechange` event are behind a disabled WebKit flag, so interruptions must be detected
  with MediaStreamTrack mute, unmute and ended, AudioContext `statechange` and
  `visibilitychange`/`pagehide`. Switching to `play-and-record` while listening is unproven
  (one success in 2023, later failures; on iOS 18.6 it routed audio to the earpiece): a
  dev-panel toggle, not a default.
- **Sample rate** (likely): do not request a 16 kHz AudioContext on iOS (bug 251350 delivered
  about 12,032 samples per second for 16,000); read `ctx.sampleRate` and resample in the
  worklet.
- **AudioWorklet** has regressed on iOS before (bug 274507, iPadOS 17.5). **Fact-check:**
  Safari 27.3 fixed a processor torn down early after `process()` returns false and
  `currentFrame` reading 0 when created while suspended, so always return true and create the
  worklet after `resume()`; Safari 27.2 fixed a permanent `NotAllowedError` after an audio
  service reset and a first-tap activation bug, so test 27.0 and 27.1 separately.
- **Permissions API** for the microphone: Chrome 64+, Firefox 132+, Safari 16+.
- **Secure context** (verified): `getUserMedia` exists only on secure origins, so phone tests
  need a preview channel, the live site or HTTPS; Android can also reach a dev server through
  Chrome DevTools USB port forwarding at `localhost`. Each origin (every preview, web.app,
  firebaseapp.com, the custom domain) has its own grants and storage.
- **Storage** (verified): voice templates in IndexedDB vanish for tab-only Safari players
  after seven days of Safari use without interaction; `storage.persist()` is not shown to
  protect tab players from that rule. Keep a quick re-teach flow.

### 3.3 The options compared

| Option | Reach | Offline | Audio stays on device | Words | Download | Verdict |
|---|---|---|---|---|---|---|
| Web Speech, default engine | desktop Chrome; Android via Google; iOS unreliable on 27.x | no | no | dictionary, one language | 0 | reject |
| Web Speech, on-device | desktop Chrome 139+ and Firefox 160+ only | yes | yes | as above | about 60 MB per language | unusable on phones |
| MFCC plus DTW in TypeScript | everywhere with `getUserMedia` and AudioWorklet | yes | yes | any word or sound, tied to the voices that recorded it | a few KB of code | spike candidate A |
| Speech embedding plus DTW (ONNX Runtime Web) | same, if WASM loads | yes | yes | any, from 3 to 4 clips | about 3.2 MB runtime (Brotli) plus 1.3 to 2.4 MB model | spike candidate B |
| TensorFlow.js speech-commands | needs WebGL and a 44.1 kHz context (breaks at 48 kHz) | yes | yes | custom via many examples | about 1 MB | reject (last release 2021) |
| sherpa-onnx keyword spotting (WASM) | WASM browsers; iOS untested | yes | yes | English or Chinese text, speaker-independent | about 5 MB model plus runtime | only if preset words are wanted |
| Vosk-browser | WASM plus Worker | yes | yes | full ASR | 40 MB model plus 5.8 MB | reject (size, stale) |
| Whisper tiny or Moonshine tiny | WASM, WebGPU optional | after download | yes | real words only | 28 to 41 MB plus runtime | reject for v1 |
| Commercial wake-word engines | varies | varies | varies | varies | varies | reject (Porcupine's free tier reportedly ended 2026-06-30; openWakeWord models are CC BY-NC-SA) |
| Hand signals and gestures | every device | yes | nothing captured | not applicable | 0 | required fallback and accessibility path |

**Accuracy evidence** (fact-check): MFCC plus DTW rests on thin evidence: Davis and
Mermelstein (1980; 96.5% and 95.0% for two speakers in clean speech, from the abstract only)
and Rhasspy Raven's sample test (one wake word; 14 true positives, 7 false negatives, recall
0.667; archived 2025-10-06). local-wake's benchmark (Qualcomm Keyword Speech Dataset, 3
reference clips, default embedding method) gives positive / negative accuracy of 98.6% /
99.7% clean same-speaker, 94.0% / 98.6% with noise, 81.9% / 93.2% clean cross-speaker and
72.6% / 89.7% noisy cross-speaker; its README calls classical MFCC plus DTW "strongly
speaker-dependent" and "highly sensitive to background noise". **So the spike runs both
matchers before choosing**, and every family member who wants voice should add their own
takes. Sources: https://github.com/rhasspy/rhasspy-wake-raven ,
https://raw.githubusercontent.com/st-matskevich/local-wake/main/benchmark/README.md

**The genre reference** (likely): in the genre's best-known game, tricks have no preset names;
the player gets the dog into the pose by touch, then names it by voice about three times;
reviews note confusion between similar words. This repo builds the trick model from real
dog-training practice instead (plan guardrail 5).

### 3.4 Recommended architecture (for G9)

- **Teach:** the player guides the dog into the pose, taps "name it", says the word three
  times; the game checks the takes agree with each other and are not too close to an
  already-taught word. Suggested default words may be shown as hints.
- **Command:** inside a training or obedience-contest scene the mic listens; each utterance
  becomes features compared with every known trick's templates; output is `{trickId,
  confidence, margin}` or "unsure".
- **Signal path:** tap, resume the shared AudioContext, `getUserMedia`,
  `MediaStreamAudioSourceNode`, AudioWorklet (mono, resample to 16 kHz, 20 ms frames),
  endpointer, features, DTW (in a Worker where the CSP allows).
- **Fallback ladder:** capability check; voice; hand signals (every trick also gets a
  hand-signal button and a touch gesture taught in the same lesson, all through one trick
  command bus so rules never ask where a command came from). Drop to hand signals
  automatically on denied permission, no mic, a muted or ended track, a noise floor too high
  at calibration, or three "unsure" results in a row, with a one-line reason and a retry.
  Web Speech is not in the ladder.
- **Mic session policy:** an in-game explainer with "Enable microphone" before the native
  prompt; never prompt at launch; open only from a tap (`click` or `pointerup`) inside
  training and obedience scenes; keep it open for the scene; close on scene exit, hidden,
  `pagehide`, track ended or 60 s without speech; pause or duck music while open; a
  persistent listening indicator; after a refusal, show where to re-enable it.
- **Personality and care hooks:** recognition is separate from obedience. The matcher
  reports what it heard; the dog's personality and care decide speed and precision, never
  acknowledgment. Remy learns faster and may break focus; Loki needs more repetitions and,
  once started, finishes the trick; a shown treat speeds him up. "Unsure" shows as a head
  tilt, ear perk or tail wag, never fear, flinching or sadness. The guide owns the miss ("I
  didn't catch that"), never the dog or the player (`docs/LOKI.md` must 6).
- **Modules it outlined:** capabilities, mic session, capture worklet, endpointer, features,
  DTW, matcher, IndexedDB store (PCM16 clips, features, thresholds), trick command bus, dev
  voice panel, unit tests with a recorded WAV corpus (pure functions over Float32Array).
- **Starting parameters (untested):** 16 kHz mono; 25 ms Hann window, 10 ms hop, 512-point
  FFT; 26 mel filters from about 100 Hz to 7 kHz; 13 MFCC plus deltas; per-utterance
  mean-variance normalisation; utterances 0.25 to 2.0 s with 200 ms pre-roll and 300 ms
  hangover; 3 templates per trick (cap 6); DTW band 15 to 20%; accept under a per-trick
  threshold when the runner-up is at least about 1.2 times worse.
- **Dev voice panel:** input level and endpointer state; AudioContext state, `sampleRate`,
  `baseLatency`; `track.getSettings()`; permission state; display mode; the last utterance's
  waveform and features; the distance table with thresholds and margin; an event log with
  copy; threshold sliders and constraint toggles; inject a fake command; export the last
  utterance as WAV; wipe templates. Needed because a Windows machine cannot attach Safari's
  Web Inspector to an iPhone.
- **CSP** (fact-check): the old game's strict policy (`worker-src 'none'`, `default-src
  'none'`) was dev-middleware only and would break the PWA itself. A policy for this game
  needs at least `worker-src 'self'` and `manifest-src 'self'`; `script-src` entries for
  `apis.google.com` and the reCAPTCHA paths on `www.google.com` and `www.gstatic.com`;
  `frame-src` for the auth domain and reCAPTCHA; `'wasm-unsafe-eval'` only if an ONNX tier is
  adopted. Multi-threaded WASM needs cross-origin isolation, which breaks popup sign-in
  (COOP severs the popup handle), so any ONNX tier runs single-threaded.

### 3.5 Test strategy it proposed

- **Device matrix:** an iPhone on current iOS 27.x (Safari tab and Home Screen app), Android
  Chrome tab and installed app, Samsung Internet, Firefox for Android, desktop browsers. Per
  device: prompts per launch and after a minute idle; behaviour after "Don't Allow";
  `sampleRate` and track settings; music loudness, routing and crackle with the mic open;
  recovery after lock, app switch, a call, Siri, Control Center; headsets; word-to-reaction
  time; whether templates survive eight days and re-adding the Home Screen icon.
- **Acoustic gates (proposed):** at least 3 speakers, 8 to 12 tricks, 3 teaching takes plus
  10 command repetitions each, in quiet, with TV or music, and outdoors, plus 5 minutes of
  non-command talk per condition; pass at 90% correct in quiet and 80% with noise for the
  enrolled speaker, at most 3% wrong trick, at most 1 false trigger per 5 minutes of
  background talk; include confusable sets (sit, spin, speak, stay) and the same word taught
  by two family members.
- **Automation:** unit tests for resampler, filterbank, DTW and matcher on the WAV corpus;
  a browser test with Chromium's fake media flags (`--use-fake-ui-for-media-stream`,
  `--use-fake-device-for-media-stream`, `--use-file-for-fake-audio-capture=<wav>`); denied and
  no-mic paths by stubbing `getUserMedia`. https://webrtc.org/getting-started/testing

### 3.6 Gaps, risks and decisions

- **Gaps:** no capture, matching or voice storage code; no hand-signal UI, mic explainer or
  denied-state help; no trick registry linking trick ids to clips, templates and signals; no
  voice corpus; no microphone wording for the privacy note.
- **Risks:** iOS audio changes while listening; per-launch prompts; unproven accuracy on
  short similar words, children, other family members and noise; false triggers if listening
  stays open; templates per device and per origin (the dog would appear to forget words
  without a quick re-teach); adopting Web Speech later would bring back every problem above;
  heavier matchers add WASM and memory risk; copying the old CSP or its fixed audio session
  type; no Web Inspector for iPhones from Windows; family voice recordings are personal data,
  so audio stays on the device; hearing a recording of someone calling Loki can hurt, so saved
  clips are never replayed without a deliberate family choice; WebKit regressions between
  point releases.
- **Decisions it raised, and where they landed:** how commands work [teach your own word with
  suggested hints; D14]; mic required [no: hand signals earn the same rewards; D14 and
  `docs/LOKI.md` must 6]; when it listens [only in training and obedience scenes, with an
  indicator; G9]; where recordings live [on the device only, re-teach on a new device;
  guardrail 7 "voice audio never leaves the device"]; several voices [one shared set per
  trick, up to 6 takes; G9]; playback of saved clips [none in v1; dev mode only]; a heavier
  recogniser [decided by the spike; G9]; which phones first [the owner's iPhone and Fold6,
  D9].

## 4. Mobile 3D and PWA budgets

Report `pwa-3d-perf` and its fact-check `verify:pwa-3d-perf` (8 of 12 claims confirmed, 4
partly wrong, none reversing a decision). No phone performance has ever been measured for
the current dog models; every budget below is a recommendation derived from guidance and
local measurement.

**Summary.** Stay on Babylon.js and render with WebGL2. Assets are the real problem: the
dogs ship uncompressed, keyed at 60 and 120 fps, with textures the cel shader never samples
and body-wide morph targets. Re-export at 30 fps, strip unused textures, confine morphs to a
small head mesh, then run explicit glTF-Transform steps and meshopt, self-host the decoders,
and enforce a per-dog budget in CI. On iOS: no orientation lock, no install prompt, no
vibration, the microphone is asked for on each launch of an installed app, and memory-heavy
pages can reload in a loop. Use vite-plugin-pwa with a small precache and runtime-cached,
content-hashed asset packs.

**What the plan took:** Babylon 8.56.2 for the Dec 25 build (the exact version the lifted
runtime is proven on), then a pinned 9.x in January behind tests; WebGL2 only; a per-dog
budget of at most 3 MB and 25k triangles enforced by `check-pack.mjs`; explicit glTF-Transform
steps, never the `optimize` preset; WebP at most 2048 (KTX2 needs KTX-Software, which is not
on this machine); self-hosted decoders; a small precached shell with hashed packs cached at
runtime; an "update ready" prompt; a gentle rotate-back overlay on phones; a centred portrait
stage on desktop and the unfolded Fold.

### 4.1 Engine

- **Versions** (verified): the old game runs `@babylonjs/core` and `loaders` 8.56.2 with
  41 deep-imported modules; npm latest on 2026-12-15 is 9.40.0; three r187; vite-plugin-pwa
  2.0.0; `@gltf-transform/cli` 4.5.1.
- **Babylon 9** (verified) shipped 2026-03-26 (clustered lighting, frame graph, animation
  retargeting between skeletons, OpenPBR alpha). Documented 8-to-9 breaks are minor (9.15.0
  TC39 decorators and ES2015 UMD bundles; 8.10.1 right-handed camera rotation; 8.2.0 PBR
  translucency). **The real upgrade risk:** the old `game/src/runtime/character.ts:91-104`
  writes private animation fields (`_localDelayOffset`, `_pausedDelay`, `_manualJumpDelay`,
  `_frameToSyncFromJump`, `_goToFrame`, `_absoluteFrameOffset`, `_previousAbsoluteFrame`,
  `_previousElapsedTime`). https://doc.babylonjs.com/breaking-changes
- **Bundle** (verified): the old built game is 984 KB gzip of JS and CSS (entry chunk 583 KB
  gzip including game code; Firebase chunk 148 KB gzip; shader chunks lazy). three r187 is
  185.7 KB gzip. **Fact-check:** a three.js port would rewrite only the 39 of 135 non-test
  files that reference Babylon (493 KB of 1,197 KB), not the whole codebase, because the
  simulation is engine-agnostic by test-enforced design; Babylon still wins on reuse.
- **Babylon Lite** (verified): WebGPU-exclusive, "no WebGL fallback by design", young API;
  skinning and morph support unstated. Not suitable.
- **Tree shaking** (verified): deep per-module imports plus side-effect imports; 9.8.0 added a
  `@babylonjs/core/pure` barrel (users report savings, and runtime errors from missed
  registrations).
- **glTF extensions** (verified): Babylon 9.40 registers 45, including
  `EXT_meshopt_compression`, `KHR_mesh_quantization`, `KHR_texture_basisu`, `EXT_texture_webp`;
  **not** `KHR_meshopt_compression`. The old build imports only the glTF file loader and
  2.0 loader, so compressed GLBs need explicit imports of the extension modules (and the
  KTX2 loader for KTX2).
- **Blending** (verified): `AnimationGroup` has weight, blending, additive mode, masks and
  clip merging; weight 0 means paused.
- **WebGPU** (verified): iOS Safari 26.0+; Chrome on Android 121+ on Android 12+ with Qualcomm
  or ARM GPUs; not Firefox Android; caniuse 86.74%; Web3D Survey working adapters iOS 86.49%,
  Android 75.36%; Apple measured iOS 26 on 79% of iPhones (2026-06-07). Mobile WebGPU in
  Babylon is uneven (a Device Lost report since 9.5.0). **Fact-check:** the GLSL cel plugin
  can run on WebGPU through `forceGLSL` (at about 2.7 MB of transpiler downloads) and a WGSL
  port is about ten lines, so coverage, not the shader, keeps WebGPU a dev-mode toggle.
- **WebGL2** (verified): 97.26% of browsers; iOS Safari since 15.0.
- **Mobile GPU caps** (verified): ASTC on 99.77% of Android and 99.82% of iOS reports, ETC2 on
  99.87% and 99.85%; `MAX_TEXTURE_SIZE` at least 4096 everywhere but at least 8192 on only
  78% of Android, so the 8192-wide sweater atlas fails on about a fifth of Android phones.
  Desktop needs the BC7 transcoder too (ASTC on only 3.35% of Windows browsers).

### 4.2 The dog assets today (verified by re-parsing the files)

| | remy.glb | loki-26.glb | Loki with sweater |
|---|---|---|---|
| Bytes | 15,385,932 | 19,005,624 | 26,602,796 / 26,639,952 |
| Triangles / vertices | 46,462 / 77,222 | 27,825 / 30,807 | 167,917 / 118,166 |
| Joints | 33 | 32 | 32 |
| Morph targets | 6 on the whole 76,934-vertex coat | 8 body plus 4 lid | adds 8 on the sweater |
| Clips and key rate | 45 at 60 fps (3,765 of 4,500 samplers constant) | 21: 17 at 120 fps, 4 at 30 fps | 21 or 22 |
| Textures | one 2048 PNG albedo (6.75 MB) | 2048 normal, 2048 eye-albedo, 4096 metal-rough | adds an 8192x256 atlas |
| Compression | none | none (KHR_materials_specular only) | none |

- Byte split: Remy image 46%, base geometry 31%, morph data 2.46 MB, animation 0.76 MB;
  Loki images 60%, morph data 4.63 MB, geometry 1.84 MB, animation 0.68 MB.
- **Unused textures** (calculated): the old views copy only the albedo into a
  StandardMaterial and never dispose the replaced PBR material, so Loki's normal and
  metal-rough maps are still decoded and uploaded: about 107 MiB with mipmaps, plus 5.7 MB
  of download.
- **GPU memory** (calculated): Remy 21.3 MiB of texture, Loki 128 MiB; morph textures Remy
  14.8 MB, Loki 7.7 MB (the sweater adds 22 MB); roughly 170 MiB for two dogs before the
  room.
- **Draw calls** (likely): about 16 for the two dogs (main, shadow and outline passes) and
  about 222k submitted triangles per frame.
- **The rigs differ** (verified): Remy has spine, ear-tip, tongue and three tail joints; Loki
  has single ear joints, two tail joints, a LookTarget and six fur helpers. Clips are not
  shareable without retargeting. Neither rig has brow, lip-corner or cheek bones.
- All 15 old GLBs total 113,581,460 bytes uncompressed (pip 5.77 MB with 22 clips is the
  dev-only third-dog test model here).
- The old game is landscape-only on touch (a rotate overlay blocks portrait).

### 4.3 Budget table (recommended; mid tier first, low tier second)

Reference devices: iPhone 12/13 class or Galaxy A54/A55 and Pixel 6a/7a class (mid); iPhone
XR/11 and Mali-G52/G57 Android (low).

| Item | Budget |
|---|---|
| Frame rate | 60 fps mid with automatic fallback to 30 when frame time stays above about 20 ms; 30 on low tier, when idle, or on battery saver |
| Backing resolution | CSS size x min(devicePixelRatio, 2) mid (about 1.3 MP on a 390x844 phone); x1 to x1.5 low |
| Triangles per dog | at most 25,000 mid, 12,000 low (LOD); vertices at most 20,000; whole scene at most 120,000 mid, 60,000 low |
| Draw calls per frame | at most 60 mid, 40 low, including shadow and outline passes; per dog at most 3 materials and 4 primitives; low tier uses a blob shadow and drops the outline |
| Skeleton | at most 40 joints per dog (room for about 8 face, ear and tail bones), 4 influences, at most 2 blended clips plus 1 additive layer |
| Morph targets | at most 8 per dog, only on a head primitive of at most 5,000 vertices (about 1.3 MB of float texture); low tier at most 4 |
| Textures | per dog one 2048 albedo plus at most one 1024 extra, at most 8 MB GPU; whole scene at most 64 MB mid, 32 MB low; never above 2048 in practice, never 8192 |
| Download | at most 3 MB per dog GLB (mesh, rig, core clips); extra animation packs at most 300 KB; initial JS at most 900 KB gzip; first playable scene at most 12 MB; everything cached at most 60 MB |
| Memory | steady-state process at most 400 MB (the iPhone WebContent soft limit is about 1.5 GB, lower on small-RAM phones) |

Sources: PlayCanvas mobile guidance (100 to 200 draw calls is a rough low-end target;
https://developer.playcanvas.com/user-manual/optimization/guidelines/), Khronos 3D Commerce
publishing targets (3 MB, 150k triangles, under 20 draw calls for a single mobile item), the
Babylon team's 15k to 25k triangle hero range
(https://forum.babylonjs.com/t/how-to-plan-an-art-performance-budget-for-web-games/50588),
the Khronos KTX guides (a 2048 texture is 21.3 MiB as RGBA8 with mips and 5.3 MiB as ASTC
4x4), MDN WebGL best practices, and WebKit bug 277848 (the 1.5 GB soft limit).

### 4.4 Pipeline (verified tool facts)

1. Blender stays the source of truth: reduce each dog to the triangle budget, split a small
   head primitive that alone carries morphs, add face, ear and tail bones for expression,
   export at 30 fps without constant scale tracks, PNG textures at most 2048.
2. glTF-Transform with explicit steps (dedup, prune keeping leaves and extras, remove unused
   texture slots, resample, weld, join lash and lid primitives by material, quantize, sparse,
   reorder plus meshopt, resize, then KTX2 or WebP). **Never the `optimize` preset:** its
   defaults simplify, palette, join, flatten and instance, which can change vertex counts,
   materials, node names (CarrySocket, jaw, LookTarget) and morph names that code and
   approvals depend on.
3. `meshopt()` writes `EXT_meshopt_compression` and covers geometry, morph targets and
   animation; Draco covers triangles only and its decoder is heavier (meshopt decoder 25,486
   bytes against Draco 58,569 plus 192,420). gltfpack's `-cz` or `-ce khr` writes the KHR
   variant, which Babylon 9.40 does not load.
4. `resample()` only removes duplicate keys; lowering 60 or 120 fps to 30 must happen at
   export. `quantize()` needs `KHR_mesh_quantization`.
5. KTX2: glTF-Transform's `uastc` and `etc1s` spawn `ktx create` and need KTX-Software 4.4.0+
   on PATH (not installed here). UASTC for detailed colour and normals, ETC1S for flat
   colour.
6. Emit content-hashed GLBs plus a manifest (bytes, triangles, vertices, joints, clips,
   texture sizes) and fail CI on budget overage. Split clips into a base GLB and on-demand
   animation packs per activity.
7. Runtime: import the loader extensions explicitly; self-host the decoders. Babylon fetches
   them from `https://cdn.babylonjs.com` by default; `Tools.ScriptBaseUrl` rewrites that
   prefix by string replacement, so the self-hosted copy keeps the CDN's relative paths
   (`meshopt_decoder.js`, `babylon.ktx2Decoder.js` and `zstddec.wasm` at the root,
   transcoders under `ktx2Transcoders/1/`). Phone case for UASTC plus zstd plus meshopt is
   about 93 KB; desktop adds `uastc_bc7.wasm` (14,650 bytes); ETC1S adds about 519 KB.
8. Expected result (unmeasured estimate): about 2 to 3 MB per dog.

Tools on this machine (verified): no ktx, toktx, gltf-transform CLI, gltfpack or ffmpeg on
PATH; Blender 5.3 installed but not on PATH. glTF-Transform and meshoptimizer are dev
dependencies of this repo.

### 4.5 Faces and fur

- Morph targets cost targets x vertices of the whole primitive (why Remy's six cost 2.5 MB of
  file and about 15 MB of texture); bone-driven faces cost a few joints and compress well;
  texture-swap eyes are cheap but have no in-between poses. Recommended: bones for ears,
  brows, jaw and tail plus up to 8 head-only morphs, optional eye-texture swaps (G8).
- What exists: Remy has a post-animation neck and head expression layer (snub, stare,
  caught, lick) plus lid and breath morphs; Loki has a gaze layer and lid morphs. No emotion
  shapes on either dog.
- Coat: the cel plugin (five luminance bands blended at 23%, specular off, emissive 0.32 x
  diffuse, a 0.0018 outline on meshes over 1,000 vertices) is about the cheapest lit shading
  on a phone. Shell fur is high-tier only (ears and tail, 6 to 8 shells); cheaper soft looks
  in order: a fresnel rim plus baked strokes, sheen or fuzz PBR, fur cards, shells.

### 4.6 PWA facts (verified unless marked)

- **iOS manifest support** (firt.dev, updated 2026-10-13): no `orientation`; `display`
  browser and standalone only (fullscreen falls back to standalone); no `background_color`,
  maskable icons, shortcuts or `display_override`; splash screens only through
  `apple-touch-startup-image`; the black-translucent status bar meta is the only way under
  the status bar; Fullscreen API is iPad only; since iOS 26 any site added to the Home Screen
  opens as a web app.
- **Portrait lock:** Chrome Android honours manifest `orientation` and
  `ScreenOrientation.lock()`; Safari and iOS do neither. Handle landscape in the page (the
  rotate-back overlay).
- **Viewport:** `dvh`/`svh` units at 96% support; Chrome Android 135+ draws edge to edge with
  `viewport-fit=cover`; use `env(safe-area-inset-bottom)` on the bottom offset of fixed
  elements.
- **Storage:** an origin may use up to 60% of disk in Safari 17+ and Chrome; eviction is
  least-recently-used and removes all of an origin's data at once; Safari tabs lose all
  script-writable storage after seven days of use without interaction, Home Screen apps do
  not. https://webkit.org/blog/14403/updates-to-storage-policy/
- **vite-plugin-pwa:** precaches js, css and html by default; other types need
  `globPatterns`; `maximumFileSizeToCacheInBytes` is 2 MiB and the build throws on overage
  since 0.20.2; `autoUpdate` reloads open pages (use `prompt`); serve the manifest as
  `application/manifest+json`; never cache `/`, `/index.html`, `/sw.js` or the manifest as
  immutable. https://vite-pwa-org.netlify.app/guide/service-worker-precache
- **Workbox split:** precache the shell (HTML, JS, CSS, fonts, icons, decoder wasm, small UI
  art); serve hashed GLB, texture and audio packs through a CacheFirst runtime route with
  expiration and warm the next pack after first paint. "Err on the side of precaching less."
  https://developer.chrome.com/docs/workbox/precaching-dos-and-donts
- **Media and range requests:** runtime caching does not work for media elements (206
  partial content); WebKit probes with `bytes=0-1`. Decoding audio through Web Audio
  (`fetch` plus `decodeAudioData`) avoids range handling entirely.
  https://developer.chrome.com/docs/workbox/serving-cached-audio-and-video
- **Install prompts:** `beforeinstallprompt` does not exist on iOS; installation is Share,
  then Add to Home Screen, so the game needs its own help sheet there.
- **Wake lock:** Safari 16.4+, but inside installed iOS apps only from 18.4.
- **Haptics:** `navigator.vibrate` on Chrome Android and Samsung Internet only (likely:
  treat as an Android-only enhancement).
- **Audio** (likely): create or resume the AudioContext inside a gesture; iOS treats Web
  Audio as ambient and the ringer switch silences it unless `navigator.audioSession.type =
  'playback'` (Safari 16.4+); resume on `visibilitychange`.
- **Background** (likely): iOS suspends web processes soon after backgrounding, so save on
  every change, not on exit; pause rendering when hidden; handle `webglcontextlost` and
  `pageshow`.
- **Memory** (verified): iPhone WebContent soft limit about 1.5 GB (WebKit bug 277848); WebKit
  bug 300782 (open) describes texture-heavy WebGL pages killed and reloaded in a loop with no
  JavaScript signal (the reporter's description; Apple has not documented it).
- **Microphone and speech in installed iOS apps:** confirmed re-prompt on every launch
  (WebKit bug 327237, filed 2026-10-12, new). **Fact-check:** speech recognition now returns
  results inside Home Screen apps (iOS 26.6 to 27.2 reports; caniuse dropped the Home Screen
  restriction on 2026-11-24), but shipping iOS 27 has a regression where only the first
  recognition session per tab works (bug 326069, fixed on WebKit main 2026-12-14, not yet
  released); bugs 321436 and 331739 report later sessions going deaf. Tap alternatives are
  mandatory; see section 3.
- **Firebase Hosting** (likely): default 1 hour browser cache; gzip or Brotli applied
  automatically; whether `.glb` responses are compressed and how Range requests behave was
  not confirmed.

### 4.7 Alternatives to real-time 3D

- Alpha video: HEVC with alpha plays in Safari; VP9 alpha in Chrome and Firefox; Safari still
  lacks VP9 alpha in any release (the WebKit fix landed on main 2026-11-10). **Fact-check:**
  HEVC with alpha is no longer macOS-only (x265 4.0+ and FFmpeg 8.0+ encode it; Apple playback
  of that output is user-reported only). Stacked-alpha video works everywhere through a shader.
- Sprite sheets: a 4096 atlas is 64 MiB as RGBA8; tens of atlases per dog; iOS caps canvas
  size and memory.
- Pre-rendered clips cannot blend, follow a finger, look at the player, react to petting
  position, change outfits or show both dogs interacting. Generated video is useful as
  animation reference and for opaque cutscenes only (D-level decision: real-time 3D for every
  interactive scene).

### 4.8 Dev-mode readouts it recommended

Safari Web Inspector needs a Mac, so iPhone debugging from this Windows machine depends on an
in-page console and HUD: fps and frame time, draw calls and active meshes (Babylon
`SceneInstrumentation`/`EngineInstrumentation`), triangles, engine caps (max texture size,
ASTC/ETC2, float textures), estimated texture and morph memory from the asset manifest,
`navigator.storage.estimate`, cache and service-worker state with a clear-caches button,
quality tier and resolution overrides, a context-loss counter with a simulate button
(`WEBGL_lose_context`), a backend toggle. GPU timer queries are not available on iOS. These
map to `ViewStats` in `src/engine/types.ts`.

### 4.9 Gaps, risks and decisions

- **Gaps:** no compression pipeline or budget check (being built in M0); no LODs, tiers, DPR
  cap or adaptive frame rate; no emotion vocabulary; two different skeletons; no service
  worker caching, install UI or update flow in the source; no portrait framing; no phone
  measurements; no context-loss handling; decoders on a third-party CDN; the sweater has no
  budget-compliant version; no audio payload plan.
- **Risks:** iOS reload loops under memory pressure; unknown mid-range performance; optimising
  can silently break approved work (node and morph names, private Babylon fields); a failed or
  partial decode could show a distorted Loki (every load, context-loss and fallback path needs
  the calm placeholder); portrait cannot be locked on iOS; CDN decoders break offline;
  precache size limits and `autoUpdate`; Safari tab eviction; WebGPU coverage; generated
  assets (Meshy textures up to 8K, new skeletons) can blow the budget, so the CI gate comes
  first; sustained 60 fps heats phones; no haptics on iPhones.
- **Decisions it raised, and where they landed:** engine [Babylon; the plan pins 8.56.2 for
  Dec 25 and a 9.x in January]; backend [WebGL2 only, WebGPU dev toggle]; presentation
  [real-time 3D for interactive scenes, opaque video for cutscenes only]; expression [bones
  plus up to 8 head morphs; G8]; coat [soft-cel with rim and baked detail]; offline [small
  shell plus packs on demand]; landscape [gentle rotate-back overlay on phones, centred
  portrait stage elsewhere]; target phones [D9: Fold6 and a recent iPhone]; texture format
  [report: KTX2 UASTC; plan for Dec 25: WebP at most 2048]; frame rate [adaptive 60/30];
  sweater [plan: slimmed or loaded on demand, D20 keeps the seasonal default]; voice on iOS
  [tap alternative always; G9].

## 5. Firebase auth, saves and CI

Reports `firebase-auth-ci` and its fact-check `verify:firebase-auth-ci` (5.1), plus
`process-ci` (5.2); the earlier game's save code is in section 9.6. Nothing was created or
changed by these reports; their YAML and rules are untested outlines. Where the plan decided
differently, the decision is noted.

### 5.1 Google sign-in, phone sign-in, saves, Hosting and CI

**Summary.** Make `ninchendogs.com` (apex) canonical, set `authDomain` to the serving host
(Option 1 of Firebase's redirect guide), add `https://ninchendogs.com/__/auth/handler` to
the Google OAuth client and the domain to Auth's authorized domains. Hosting serves
`/__/auth` itself, so no proxy is needed, but the service worker must never answer `/__/`
URLs. Popup in browser tabs, previews and localhost; redirect in installed apps; installed-
iPhone sign-in needs a real-device gate. Phone sign-in needs Blaze. Device-first saves with
sign-in to sync. `FirebaseExtended/action-hosting-deploy@v0` for previews and live, plus a
separate rules-and-indexes deploy. Expected running cost at family scale is about $0;
Hosting transfer is the first limit because of model weight.

**Google sign-in** (verified unless marked):

- Redirect sign-in depends on a cross-origin iframe to the authDomain, which fails where
  third-party storage is blocked or partitioned: Chrome 115+ (from 24 June 2024), Firefox
  109+, Safari 16.1+. Apps served from `<project>.firebaseapp.com` are unaffected.
  https://firebase.google.com/docs/auth/web/redirect-best-practices
- Five documented options: (1) authDomain = the serving domain (Firebase Hosting custom
  domains or web.app only); (2) popup; (3) a transparent reverse proxy of `/__/auth/`; (4)
  self-hosted helper files; (5) the provider's own SDK then `signInWithCredential`. Option 1
  steps: set authDomain only; add `https://<host>/__/auth/handler` (the suffix matters) to
  the OAuth client; keep the host in authorized domains; redeploy so
  `/__/firebase/init.json` is current; the custom domain must be on the same project.
- Hosting answers reserved `/__/*` before redirects, static files and rewrites, so a `**`
  rewrite cannot shadow the handler. "You must disable any fallbacks for the /__ namespace."
  https://firebase.google.com/docs/hosting/reserved-urls
- Service worker: set Workbox `navigateFallbackDenylist: [/^\/__\//]` and register no runtime
  route for `/__/` (vite-plugin-pwa sets `navigateFallback: 'index.html'` by default, so
  without the denylist it **will** answer `/__/auth/handler`). This repo's
  `pwa.config.ts` already carries the denylist.
- Firebase's own guidance: "The redirect method is preferred on mobile devices"; popups can
  be blocked and must open directly from the tap.
- **Installed iOS app, popup path:** when `navigator.standalone` is true the SDK dispatches a
  synthetic anchor click and returns a popup with a null window
  (`packages/auth/src/platform_browser/util/popup.ts:96-99`); the close poll can never fire
  (`strategies/popup.ts:323`), so a dismissed sheet never rejects. The app needs its own
  cancel or timeout. Whether a successful sign-in resolves in that mode is unverified.
- Community fixes (Sept to Nov 2026) all detect standalone first and call redirect; none
  records a device test. Open SDK issue #10428 (redirect "missing initial state" after
  12.8 to 12.19) is about a page inside a native iOS app, not a Home Screen web app, so
  installed-iPhone redirect is **neither confirmed nor refuted**: a real-device check.
- Recent SDK fixes: 12.18.0 and 12.19.0 fixed "Database is closing" popups on iOS Safari;
  13.2.0 fixed unhandled errors on cancelled popups and an uncatchable rejection in
  `signInWithPhoneNumber`; 13.5.1 (14 Dec 2026) fixed popup sign-in rejecting with
  `auth/popup-closed-by-user` after a slow success.
- **Resolver at init (corrected by the fact-check).** The report proposed initialising Auth
  without the popup/redirect resolver and passing it per call. SDK source shows
  `linkWithRedirect` and `reauthenticateWithRedirect` then throw `auth/argument-error`, and a
  lazy resolver makes the first popup open only after an iframe load, which Safari and iOS
  may block as a lost user gesture (WebKit bug 225559). **Pass `popupRedirectResolver` in
  `initializeAuth` and never make boot wait on Auth** (on mobile, Safari and iOS, Auth init
  awaits the iframe; open issues #10576 and #10383). The plan adopts this.
- Recommended flow: pick authDomain at runtime (`authDomainFor()` in
  `src/config/firebase.ts` returns the serving host for `ninchendogs.com` and
  `ninchendogs.web.app`, otherwise `ninchendogs.firebaseapp.com`); redirect only when
  authDomain equals the page host; installed app on a first-party host uses redirect after
  saving game state; tabs, previews and localhost use popup called synchronously in the tap;
  on `auth/popup-blocked`, `auth/operation-not-supported-in-this-environment` or
  `auth/web-storage-unsupported` fall back to redirect only on a first-party host; a visible
  "still waiting, try again" after about 60 s; at boot check redirect results only if the
  app set its own "redirect pending" flag; dev mode can force either flow.
- Installed-mode detection: `(display-mode: standalone)` or `navigator.standalone`; if the
  manifest uses `fullscreen`, also test `fullscreen` and `minimal-ui`.
- Do not add `Cross-Origin-Opener-Policy: same-origin` (reported to break popup sign-in;
  `same-origin-allow-popups` if one is ever needed), nor blanket `X-Frame-Options`, strict
  CSP or Trusted Types without testing sign-in (likely).
- Authorized domains: projects created after 28 April 2025 no longer authorise `localhost`
  by default; phone auth never allows localhost. Use the Auth and Firestore emulators
  locally.
- `ninchendogs.web.app` and `ninchendogs.firebaseapp.com` stay live beside the custom domain;
  each origin has its own storage, service worker, guest save and session (likely: add a
  small client-side redirect to the canonical host for those two, never for preview hosts).
- Google and phone create separate accounts unless linked; offer "add a second sign-in
  method" (likely).
- `firebase.json` can enable providers as code (`auth.providers`, applied with `firebase
  deploy --only auth`, added February 2026); phone is not in that schema; whether
  `authorizedRedirectUris` replaces or appends is unverified.

**Phone sign-in** (verified; January, D11 and G19):

- Needs Blaze (a Cloud Billing account since September 2024). The first ten SMS per day are
  free, then per SMS sent: US and Canada $0.01, UK $0.05, Germany $0.10, all other regions
  $0.43, highest $0.46 (249 regions). https://cloud.google.com/identity-platform/pricing
- Quotas: 3,000 SMS per day and 900 per minute per project; per IP 50 per minute, 500 per
  hour, 150 verification requests per hour; 5 SMS per number per 4 hours.
  https://firebase.google.com/docs/auth/limits
- Web needs a `RecaptchaVerifier` (reCAPTCHA v2, keys managed by Firebase); "For new
  projects, the default policy allows no regions", so the owner sets an allow list; up to
  10 fictional test numbers with fixed codes (real ID tokens, keep them private); phone-only
  auth is "less secure" because numbers change hands; phone numbers are sent to Google for
  abuse prevention, so the consent wording must say so.
- SMS pumping is the main abuse risk: worst case under the daily cap about $30 per day with
  only US and Canada allowed, about $1,290 per day with all regions; budget alerts do not cap
  spend (likely). reCAPTCHA SMS defense (Preview, Premium and Enterprise tiers) is optional.

**Anonymous auth and linking** (verified): `signInAnonymously` then link keeps the same uid;
linking fails if the credential already belongs to another user, and the documented recovery
reads both saves and merges them; anonymous sessions live in browser storage, so eviction
orphans them. The old game already had a complete guest-then-link path (never enabled live;
built on Identity Platform multi-tenancy). The report recommended no anonymous accounts:
device-only guest saves, then sign in to sync (the plan adopts this; D11).

**Storage eviction** (verified): Safari deletes all script-writable storage "after seven days
of Safari use without user interaction on the site"; Home Screen web apps have their own
counter and are not expected to lose first-party data; `navigator.storage.persist()` is
granted by heuristics such as being a Home Screen app. A guest save in a Safari tab is the
fragile case; installing or signing in protects it.
https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/ ,
https://webkit.org/blog/14403/updates-to-storage-policy/

**Save architecture.** The report recommended a device save as the source of truth, a rev
guard in rules, one rolling backup, a separate preview slot, `navigator.storage.persist()`
after first meaningful play, and an explicit "which save wins" screen when device and cloud
differ (never auto-merging an economy). **The plan decided differently:** device and cloud
saves are combined with a generous join (union of tricks and items, highest value of every
counter, wallet included), so signing in or switching device never overwrites or loses
anything and no "which save?" prompt exists (guardrail 8; `mergeSaves` in
`src/save/types.ts`). Cloud path `users/{uid}/saves/main` with `rev`, `updatedAt`, `device`,
`build`, `householdId` and state; previews write `saves/preview`.

**Firestore facts** (verified):

- Offline persistence: `persistentLocalCache` with `persistentMultipleTabManager()`; the
  default is a memory cache; 40 MB default cache size; `enableIndexedDbPersistence` is
  deprecated. **Fact-check:** keep Firestore on the default memory cache and rely on the
  game's own device save, because the persistent cache has an open Safari hang (#10469: the
  first `getDoc()` after a full-page navigation never resolves when Safari sends a desktop
  UA, which iPadOS does by default) and redirect sign-in is exactly such a navigation; also
  Firestore waits for Auth's first token callback even for cache reads (#10576).
- Offline: writes queue and sync on reconnect; several writes to one document are
  last-write-wins; transactions fail offline; batched writes work offline; a queued write
  that rules later reject is dropped.
- Limits: document 1 MiB; field name 1,500 bytes; nesting depth 20; 10 MiB per transaction;
  270 s transaction limit. Rules: 1,000 expressions per request; 10 `exists`/`get` calls (20
  for batches); call depth 20; no recursion; ruleset 256 KB. The old game hit the expression
  limit with nested maps, so validation stays shallow.
- Rules outline it proposed: owner-only `users/{uid}`; `saves/{slot}` with slots `main`,
  `backup`, `preview`; shallow `validSave` (top-level keys, types, sizes, `updatedAt ==
  request.time`); updates only with a strictly larger `rev`; default deny last. Cover with
  `@firebase/rules-unit-testing` in the emulator.
- Write cadence: write the device save on every change; push to Firestore when dirty on a
  20 to 30 s debounce, immediately after purchases and unlocks, and best-effort on
  `visibilitychange` to hidden (about 120 to 180 writes per player-hour against 20,000 free
  writes per day). Free tier per day: 50,000 reads, 20,000 writes, 20,000 deletes; 1 GiB
  stored. Ten players a day cost $0.
- Edition: Standard, Native mode. Location is permanent (`us-central1`, D30).
- **Fact-check hazard:** `firebase deploy --only firestore` looks up the database and on a
  404 **creates** it, in `firestore.location` from `firebase.json` or else `nam5`. Put
  `"database": "(default)"` and the chosen `"location"` in `firebase.json` and create the
  database in the console first (owner step).

**Preview channels** (verified): "your web app interacts with your real backend for all
project resources"; preview URLs are public to anyone who has them; channel id
`pr<number>-<first 20 characters of the branch>`; URL
`PROJECT_ID--CHANNEL_ID-RANDOM_HASH.web.app` (`isPreviewHost()` in `src/config/firebase.ts`
matches it); default expiry 7 days, maximum 30; firebase-tools 15.40.0 accepts only m, h and
d units (the docs still list w); a redeploy near expiry extends it. `hosting:channel:deploy`
adds each preview host to Auth's authorized domains and removes stale ones when the service
account has Firebase Authentication Admin, so popup sign-in works on previews. Redirect,
installed-app sign-in, App Check and reCAPTCHA Enterprise keys do not. A stable second
Hosting site (up to 36 per project) would be the only place to test redirect before live
(an option, not planned).

**App Check** (verified): reCAPTCHA Enterprise score-based web key, 10,000 free assessments
per month, enforcement per product, "prevents some, but not all, abuse vectors"; preview
hosts and localhost need debug tokens once enforced. The report recommended register and
run unenforced; not planned for Dec 25.

**The web config is not secret** (verified): "API keys for Firebase services are OK to
include in code or checked-in config files." It is committed in `src/config/firebase.ts`;
only the CI service account is a secret. https://firebase.google.com/docs/projects/api-keys

**Analytics** (verified): `getAnalytics` starts collection at once and consent defaults to
granted. Not used (D13).

**Custom domain** (verified): Hosting, Add custom domain; the wizard can redirect www to the
apex; verify with a TXT record (`hosting-site=<SITE_ID>`, keep it), then add the A records
and remove other A, AAAA and CNAME records; certificates can take up to 24 hours. Live DNS
on 2026-12-15: Squarespace nameservers, no A records, no www record; `ninchendogs.web.app`
and `ninchendogs.firebaseapp.com` return "Site Not Found" (no release).
https://firebase.google.com/docs/hosting/custom-domain

**Hosting cache and quotas** (verified): CDN cache clears on deploy; default browser cache
1 hour; header rules match the original path before rewrites; 404s are CDN-cached 10 minutes.
Free tier 10 GB storage and 10 GB transfer per month (the pricing page says 360 MB per day;
billing and the Spark cut-off are monthly), so 35 to 45 MB per cold load of the old dogs is
about 220 to 285 cold loads a month; Blaze $0.026 per GB stored and $0.15 per GB beyond.
Every retained release counts toward storage. Workbox skips precaching files over 2 MiB
silently, so models and audio need runtime caching. Recommended headers: `no-cache` on `/`,
`index.html`, the service worker, `registerSW.js` and the manifest; `immutable` on hashed
`/assets/**` and `workbox-*.js`.

**Service worker updates** (verified): a worker is "updated" when its script bytes change;
never change its URL; Workbox defaults `skipWaiting` and `clientsClaim` to false; for a game,
`registerType: 'prompt'` and apply updates between sessions (vite-plugin-pwa already
defaults to prompt; `autoUpdate` forces skipWaiting). Installed clients keep running old
code, so rules and schema changes must stay backward compatible.

**CI** (verified): `FirebaseExtended/action-hosting-deploy@v0` resolves to v0.11.0 (commit
500ac625ca2dd40cbd15f7659af953801858032a, Node 24 runtime), "Status: Experimental" and "not a
supported Firebase product"; it requires a service-account JSON input and a file named
`firebase.json`; live mode runs only `deploy --only hosting`, so rules and indexes need
their own step; with a token it creates a check run named "Deploy Preview" before deploying,
so `checks: write` must be granted; the PR comment updates in place. The new repo's default
token permission is read-only: workflows must declare `permissions`. Forks and Dependabot get
no secrets: gate the preview on `head.repo.full_name == github.repository`. `firebase init
hosting:github` creates a service account with roles/firebaseauth.admin,
serviceusage.serviceUsageConsumer, serviceusage.apiKeysViewer, firebasehosting.admin,
run.viewer and cloudfunctions.developer and uploads its key as
`FIREBASE_SERVICE_ACCOUNT_NINCHENDOGS`; rules and index deploys also need
roles/firebaserules.admin and roles/datastore.indexAdmin (add datastore.viewer if a run
reports a missing permission). Workload Identity Federation is the keyless alternative but
the hosting action needs a JSON key. Deploy rules before Hosting, keep them compatible with
the previous client, and use a `deploy-live` concurrency group.

**Current versions** (verified, 2026-12-15): firebase 13.5.1; firebase-tools 15.40.0; vite
8.4.4; vite-plugin-pwa 2.0.0; workbox-build 7.4.1; `@firebase/rules-unit-testing` 6.0.0;
Node LTS lines 22.24.0, 24.24.0 and 26.15.0; action majors checkout v7, setup-node v7, cache
v6, setup-java v6, google-github-actions/auth v3. **Fact-check corrections:** since firebase
13.0.0 the SDK packages and rules-unit-testing 6.0.0 declare `node >=24.12.0`, so Node 22 is
out of range (this repo uses Node 26; `engines` is `>=24.12`); firebase-tools 15.40.0 throws
below Java 21 and warns that Java below 25 will be dropped in firebase-tools 16 (the portable
JDK 21 works today; move to JDK 25 before upgrading firebase-tools).

**Dev-mode hooks it suggested:** origin and authDomain in use, display mode, chosen sign-in
flow with a force switch, uid and providers, save rev and last sync result with the raw error
code, service-worker state with "check for update" and "unregister and clear caches", build
sha and channel, export and import of the save. Microphone and service workers need a
secure context, so phone testing uses preview URLs, not a LAN address.

**Risks it recorded:** installed-iPhone sign-in unproven; a worker answering `/__/auth`
breaks redirect silently; redirect reloads the page (save first); two accounts from two
methods; reassigned phone numbers; SMS pumping; Spark disables the site when transfer runs
out; previews on the production backend; old installed clients; Safari tab eviction; four
origins with four saves unless canonicalised; an experimental action on `firebase-tools@latest`
(pin it); a long-lived key; the gh token's missing `workflow` scope; App Check breaking
previews; blanket security headers breaking sign-in; the 1,000-expression limit; permanent
location; heavy models.

**Decisions it raised, and where they landed:** guests [device-only save, then sign in;
adopted]; sign-in flow [hybrid popup and redirect; adopted]; canonical host [`ninchendogs.com`
with www redirecting; adopted]; phone at launch [plan: January, D11]; Blaze [January, with a
budget alert]; CI auth [the generated JSON key; adopted]; pre-production target [previews
only for now]; device and cloud differ [plan: the additive join, no prompt]; App Check [not
for Dec 25]; Analytics [none, D13]; location [`us-central1`, D30]; protect main [D27].

### 5.2 How the earlier project worked, and its CI

Report `process-ci`: a strictly read-only pass over the old repository, its sibling
`transit-tracker`, and read-only git and gh queries (2026-12-15). Where the plan changed a
convention, the change is noted; `AGENTS.md` holds the conventions that apply here.

**Conventions found** (verified):

- **One shared agent guide.** `AGENTS.md` is the single instruction file; no `CLAUDE.md`
  (the owner's ruling of 2026-09-23). `.claude/` tracks only a short skill pointer; local
  settings and worktrees are gitignored. Sources: `old:AGENTS.md:3-5`, `old:.gitignore:14-15`.
- **A go for every push, preview, merge, deploy, secret, config write and paid batch** in
  the old project; merges with `gh pr merge <n> --merge`; a step is live when the merge
  workflow for that commit succeeds; backing out is a revert PR; pushes are fast-forward,
  never force. *Changed here by D4: Claude merges once CI is green and it has checked the
  preview; main is protected (D27).* Source: `old:AGENTS.md:411,430-433`.
- **Paid generation is its own gate**, never implied by other approvals; existing credits
  only; illustrations approved one at a time; only derived files plus a receipt committed.
  *Here: D24 (no spending caps, existing balances only, every spend logged, never buy
  credits).* Sources: `old:game/AGENTS.md:16-18,52-60,86-88`.
- **Ledger format:** newest first; a reservation entry before submission (authorising words
  and date, provider and model, per-call credits, balance before, uploads by SHA-256) and a
  completion entry (submitted once, no retries, exact credits, balance after, task id per
  item, where outputs live); one submission per request; downloads reuse the accepted task
  id; record provider terms (ownership by plan; API outputs deleted after 3 days, so
  download on completion; AI identifiers must not be stripped; training use); strip
  signed-URL query strings from receipts; record bytes, SHA-256 and triangle counts; keep
  originals byte-identical; rejected candidates stay local with hashes in the ledger.
  Source: `old:game/docs/GENERATION-LEDGER.md`. This repo's ledger is
  `docs/GENERATION-LEDGER.md`.
- **Historical caps and prices** (2026-09): Meshy text-to-3D preview 20 credits, refine 10
  (15 at 8K), rig 5, animation 3 per clip, remesh 5, convert 1, image-to-3D textured 30,
  image-to-image 9 to 12; Magnific music 160 per 120 s track; Runway sound effects 1 credit
  per second. Last recorded balances then: Meshy 2,663, Runway 1,616, Magnific 556,045. No
  Krea or Higgsfield entry existed. Current balances are in section 2.
- **Cross-tool review before every commit** (Codex CLI reviewing Claude's diff). *Does not
  apply here (D26): CI plus an independent review agent per PR.*
- **State record:** one live dated state file (newest entries first: what changed, checks
  run, what was not checked, next action), then standing sections Goal, Approvals on record
  (the owner's words quoted with dates and scope), Implementation decisions, Done, queue,
  Waiting on the owner, Blockers, Next action, Resume. Check results and preview URLs go in
  the PR body, not a follow-up commit. History is kept, not deleted. This repo's equivalent
  is `STATE.md`.
- **Concurrent sessions:** explicit file ownership or isolated worktrees; never switch
  another session's branch or include its uncommitted changes; run `git status --short`
  first and preserve what you did not write; stop the servers you start.
- **Design decisions by decision-card artifact:** one card per recommendation with options,
  one marked recommended, choices stored in the artifact and copied into the state file by
  card id; open intent goes to the owner as two or three pointed questions; a recorded
  ruling beats a later prompt. The kit is `old:explorations/polish-review/` (`cards.mjs`,
  `kit.css`, `patterns.html`, `brief.md`), the model for this repo's gate kit.
- **Honesty about devices:** "no claim of physical-device verification until the owner tests
  it"; reports name what a fixture cannot prove (devices, screen readers, real push, cloud
  saves, phone performance). Source: `old:AGENTS.md:309,374-396`.
- **Git habits:** `claude/<topic>` (or `codex/<topic>`) branches, one per PR; merge commits;
  plain-sentence subjects (about 56 characters); bodies explain cause, fix, reviews and
  checks; a Co-Authored-By trailer; no tags, no hooks.
- **Credentials and installs:** no `.env` in the worktree; credentials never in commits,
  logs, screenshots or chat; portable tools in `~/tools`, checked by SHA-256,
  installed on the owner's go; the owner completes interactive sign-ins himself.
- **Old port map** (so this repo avoids it): Vite 5173, fixture preview 5174, game dev 5182,
  game QA 5180, source-game sessions 5178, 5180 and 5190, QA scripts 5234 and 5244;
  emulators auth 9099, functions 5001, firestore 8080, storage 9199, hosting 5000 (5010).
  This repo's ports are in `AGENTS.md`.

**This PC** (verified, 2026-12-15): Node 26.15.0 and npm 11.21.3 on the default PATH, git
2.56.1, git-lfs 3.8.1, gh 2.105.0 (scopes gist, read:org, repo; no workflow scope; pushes go
through Git Credential Manager); not on PATH: java, firebase, gcloud, codex, python, ffmpeg,
blender. Portable tools in `~/tools`: node-v22.23.5-win-x64, jdk-21.0.13.1+2
(Temurin), gcloud-594.0.1. `core.autocrlf` is true, so the LF rule must be in the first
commit (it is).

**The old CI** (verified): two workflows on Node 22 with npm cache. Pull request (`pull_request`,
explicit `permissions`, same-repo only): head-SHA checkout, env validation, `npm ci`, tests,
build, then `FirebaseExtended/action-hosting-deploy@v0` (a channel per PR, 7-day default
expiry, URL commented on the PR); a no-secrets job ran Functions checks, Temurin 21 and the
emulator rules tests with exact TAP count assertions (`# pass 11`, `# skipped 0`, so a
skipped test fails CI). Push to main: the same checks, the service-account JSON written to
`$RUNNER_TEMP` with umask 077, `firebase deploy --only firestore:rules` plus functions,
credentials removed in an `always()` step, then Hosting live. No concurrency group. Runs
took 5.8 to 11.5 minutes (PR) and 12.5 to 16.6 minutes (merge). Previews used the production
backend and are public to anyone with the URL; the action adds the channel domain to Auth's
authorized domains and needs a file literally named `firebase.json`. The old main had no
protection. Sources: `old:.github/workflows/firebase-hosting-pull-request.yml`,
`old:.github/workflows/firebase-hosting-merge.yml`,
https://firebase.google.com/docs/hosting/test-preview-deploy ,
https://raw.githubusercontent.com/FirebaseExtended/action-hosting-deploy/main/action.yml

**The old Firebase setup** (verified): one Hosting site serving `dist` with an SPA rewrite
and a no-cache header on HTML entry routes only (no immutable caching for hashed assets, no
CSP, no Permissions-Policy; a missing asset falls back to `index.html` with status 200);
Firestore `us-central1`; owner-only rules with default deny; Google-only auth behind
allowlist blocking functions; the game's cloud save was built and emulator-tested but never
enabled live; no phone auth, no offline service worker, no dev mode that survives a
production build (every debug hook sat behind `import.meta.env.DEV`). The one build-time
precedent reaching phones was a preview-only build flag set only in the PR workflow.

**Binaries** (verified): no Git LFS; 69 tracked GLBs total 305.2 MB as plain blobs plus 37
`.blend` files (150 MB); the pack reached 815.78 MiB after four months (GitHub warns at
50 MiB per file, blocks at 100 MiB, and suggests under 1 GB per repo). Promoted models are
hash-pinned in one TypeScript module each with exact clip names, durations and speeds,
re-hashed by tests, and loaded with `?v=<sha256>`. The dog GLBs use no Draco, meshopt or
KTX2. *Here: LFS for `assets-source/**` from the first commit; runtime assets under
`public/` stay plain blobs so CI needs no LFS.*

**Tooling** (verified): no root ESLint or formatter in the old repo; strict `tsc`; `node
--test` and `tsx --test`. *Here: ESLint 10 flat config, Vitest, strict TypeScript.*

**External facts it checked** (verified): verification SMS is Blaze-only, 3,000 SMS per day
per project, 5 per 4 hours per number, new projects allow no SMS regions, localhost is not
allowed for phone auth, up to 10 fictional test numbers (https://firebase.google.com/docs/auth/limits ,
https://firebase.google.com/docs/auth/web/phone-auth); redirect sign-in breaks on browsers
that block third-party storage unless the app is served from the authDomain
(https://firebase.google.com/docs/auth/web/redirect-best-practices); Hosting's no-cost tier
is 10 GB storage and 10 GB transfer per month (about 240 cold loads of today's 42 MB pair),
Blaze $0.026 per GB stored and $0.15 per GB beyond; Git LFS on the Team plan includes 250 GiB
storage and bandwidth, and Actions checkouts count as bandwidth
(https://docs.github.com/en/billing/concepts/product-billing/git-lfs); `getUserMedia` needs
a secure context, so phone voice tests need a preview, the live site or an HTTPS tunnel
(https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia); `firebase
init hosting:github` writes both workflows, creates a service account with Hosting, Auth,
service-usage and Run viewer roles and uploads its key as `FIREBASE_SERVICE_ACCOUNT_NINCHENDOGS`.

**Risks it recorded:** previews touching live saves (answered by the separate preview save
slot); billed SMS from previews; redirect sign-in on phones; 42 MB of models on phones; repo
growth without LFS; CI deploying LFS pointer files if a checkout forgets LFS (answered by
keeping runtime assets out of LFS and hash-pin tests); Node and line-ending drift on this
PC; a read-only default `GITHUB_TOKEN` (workflows need an explicit `permissions` block); no
`workflow` scope on gh; an unprotected auto-deploying main; two live deploys at once without
a concurrency group; a long-lived deploy key; microphone tests needing HTTPS.

**Decisions it raised, and where they landed:** which actions need a go (D4: Claude merges
on green CI plus a checked preview); cross-tool review (D26: not applied); sub-agent model
rule (D26: not applied); binaries (LFS for sources only); preview save isolation (the
`saves/preview` slot); phone sign-in (D11: January, needs Blaze); Cloud Functions (none;
rules and indexes only); Firestore location (D30: `us-central1`, permanent); auth domain (the
serving host on the two live hosts, popup in tabs and previews, redirect in installed apps);
dev mode (D8: every build, hidden toggle); protect main (D27); generation budget (D24);
Analytics (D13: none).

## 6. Design system

Report `design-system`. The rules this repo adopts are in `docs/DESIGN.md`; this section
keeps the inventory and reasoning behind them.

**Summary.** The reusable design system is a pinned, receipt-verified snapshot
(`old:design-system/`, 50 files, about 4.9 MB, lifecycle "candidate", id
`remy-design-system-snapshot-2026-09-09`, the design lab's PROMOTION-004 output) plus one
app-owned amendment, "Little Retreat" (`little-retreat-1`, owner decision r24 choice B,
approved 2026-11-21). It compiles to one framework-free file, `old:src/styles/tokens.css`:
31 semantic colours with light and dark values and 8 type roles. Everything else is app CSS
in `old:src/index.css` and `old:src/styles/path-c.css`. Spacing, radius, elevation, z-index
and motion are not tokens; motion is officially "experimental". Icons are Lucide (ISC);
fonts are OFL-1.1. The old game package consumes none of it: its HUD hard-codes a drifted
palette and is landscape-only (portrait pauses with a "turn your phone sideways" overlay).
Sources: `old:design-system/README.md:9-22,67-76`, `old:design-system/SOURCE_RECEIPTS.json`,
`old:design-system/amendments/little-retreat.tokens.json:3-25`, `old:DESIGN.md` (455 lines,
approved 2026-09-27).

**Sync rules in the source** (verified): `old:scripts/sync-design-system.mjs` verifies all
50 receipts and the amendment hash, merges the amendment, and writes only `tokens.css` plus 7
assets and a receipts file. Generated CSS and synced artwork are never hand-edited; the
snapshot changes only with the owner's authorisation; candidate artwork is never cropped,
recoloured, re-encoded, traced or optimised in place (changed bytes are a different asset
with a new path and receipt).

**Semantic colours, light / dark** (verified, `old:src/styles/tokens.css:5-36,71-175`):
background #FBF5EA / #181824; foreground #222233 / #FFF8ED; card and popover #FFFDF8 /
#252536 (their foregrounds #222233 / #FFF8ED); primary #8B5A2B / #C8956A ("coat"; primary
action fill, active-tab bar) with primary-foreground #FFF8ED / #181824; secondary #BBCCCC /
#91B5B8 ("mineral"); muted #EFE3D2 / #353345; muted-foreground #5D586C / #C8C2D6; accent
#FFDDAA / #91B5B8 ("biscuit", selected fill); border and input #716B80 / #8E879E; ring
#8B5A2B / #C8956A; destructive #9B2C2C / #FFB4AB; warning #222233 / #FFF8ED (warning text is
never amber); warning-subtle #FFF0C2 / #463913; warning-border #855600 / #FFD180;
danger-subtle #FDE5E3 / #4B2328; three calendar roles; status-pending #F6D9B0 / #4A3424
(apricot stamp); status-confirmed #DCE6E4 / #24393A (mineral stamp); rule #D8C8B0 /
#4D4A5E (hairlines only); spot-ground #FFF8ED in both themes. Emitted for `:root`, the dark
media query, and `:root[data-theme=light|dark]`.

**Foundation colours** (verified): 26 in the snapshot (paper #FFF8ED, biscuit #FFDDAA, ink
#222233, mineral #BBCCCC, coat #8B5A2B, coatLift #C8956A and the dark set) plus 9 from the
amendment (retreatPaper #FBF5EA, retreatLetterhead #FFFDF8, retreatApricot #F6D9B0,
retreatMineral #DCE6E4, retreatRule #D8C8B0 and dark counterparts). Fixed non-token colours:
app-icon field #ABC7C9 (never recoloured to mineral); retired ochre #A65F19; coral excluded.
Coat #8B5A2B is the brand anchor and is named as Remy's coat colour.

**App-owned values that are not tokens** (verified, `old:src/index.css:49-102,107-186`):
`--font-display` Fraunces Variable, `--font-sans` Geist Variable, `--radius` 0.5rem,
`--radius-control` 6px, `--radius-card` 8px, `--radius-stamp` 3px, `--lift-edge` #E9DCC8
(dark #10101A), `--shade` rgba(34,34,51,0.45) (dark rgba(0,0,0,0.6)), `--lift`, `--hatch`,
`--focus-ring`, eight type utilities and the focus and field rules. Layout in path-c.css:
app width 36rem (72rem desktop), tabs height calc(4rem + safe-area bottom), desktop bar 4rem,
desktop gutter 2rem.

**Typography** (verified): display Fraunces Variable (axes opsz, wght, SOFT, WONK; the home
greeting uses SOFT 80 WONK 1; titles SOFT 60 WONK 1); text Geist Variable; both
self-hosted through `@fontsource-variable`. Roles (size / weight / line-height / tracking):
display-home-header 46 / 600 / 1.15 / -1px (36px at 280px and narrower); page-title 28 / 600
/ 1.25 / -0.4px; section-title 24 / 650 / 1.25 / -0.2px; body 16 / 450 / 1.5 / 0;
compact-label 13 / 650 / 1.25 / 0.1px; calendar-numeral 16 / 650 tabular; calendar-count 12
/ 600; status-helper 14 / 500 / 1.4. Buttons 16 / 600 / 1.25; tab label 12 / 650. Mixed
case only; no all-caps system; the handwriting face is dropped.

**Spacing and layout** (verified): no spacing tokens exist. App values: 4px unit; scale 4 /
8 / 12 / 16 / 24 / 32 (4 between lines in a card, 8 icon to text, 12 between blocks, 16 card
and sheet padding and the phone gutter, 24 between sections, 32 desktop gutter); hit targets
at least 44px; phone content capped at 36rem and centred; one breakpoint at 1024px; bottom
tabs 4rem plus the safe area, four equal columns; top bar at least 3.5rem with the safe-area
top inset; `scroll-padding-bottom` keeps focused controls above the fixed tabs. Verification
widths: 390, 320 and a 195px proxy, then 1024 and wider.

**Radii** (verified): control 6px (buttons, fields, chips, switches); card 8px (cards, sheet
top corners, panels); stamp 3px; sheet grab handle 2.25rem by 0.25rem. The old game HUD used
its own (13, 24, 9, 7, 16px, 50% touch buttons).

**Shadows, elevation, surfaces** (verified): flat tonal surfaces; hierarchy from type,
grouping and visible borders; overlays are a flat scrim with no backdrop blur; nothing glows;
no decorative texture or gradients. The one depth effect is the paper lift: `0 1px 0
var(--lift-edge), 0 12px 20px -16px var(--shade)`. Focus ring: `0 0 0 2px var(--card), 0 0 0
5px var(--ring)` over a transparent 2px outline; over artwork a 3px ring plus scrim and ink
halos. Allowed gradients: the home hero scrim (ink at 56%) and its top-bar tint.

**Motion** (verified): no motion tokens exist; the guideline keeps motion experimental
(clarify state, hierarchy or continuity; never decorate; warnings never pulse; every state
understandable with animation off). Shipped values include 150ms tab transitions, a 1px
press shift, a 100ms dialog fade, a 900ms spinner (static under reduced motion). The approved
polish plan defines but never shipped four tokens: quick 120ms, move 240ms, enter 280ms, exit
200ms; sheets rise in 280ms with cubic-bezier(.2,.8,.2,1) and fall in 200ms ease-in; scrim
fades 280 / 200ms; a moved card arrives over 240ms with a 12px rise; a result line fades in
160ms; none loop; a still end state under reduced motion. Source:
`old:explorations/polish-review/PLAN.md:652-654`, `frag/f28.html`.

**Layering** (verified): no z-index scale; values are ad hoc in both the website and the old
game.

**Theme and PWA values** (verified): an inline bootstrap script sets `html[data-theme]` and
the theme-color metas before first paint (a fresh device defaults to light); the old manifest
has display standalone, theme #8B5A2B, background #FBF5EA, four icons, no orientation; artwork
is never recoloured, inverted, clipped or filtered for dark mode. Source: `old:index.html:5-71`.

**Contrast** (verified, declared pairs, not rendered): paper on coat 5.54:1 (primary
button); ink on retreat-paper 14.39, muted-ink 6.29, coat 5.38; border on retreat-paper
4.70. **Forbidden:** ink on coat (2.67:1), dark-ink on coat-lift (2.50:1). Warning amber and
coat differ by only 1.08:1, so shape and label must carry the difference. Targets 4.5:1 text
and 3:1 non-text and focus. Over the 3D scene a single coat ring reaches at most 2.99:1, so
the old game draws a two-tone ring (3px ink, 3px paper). Sources: `old:DESIGN.md:158-160,302-312,446`,
`old:design-system/source/design-lab/artifacts/design-system/DESIGN-SYSTEM-002/contrast-report.json`.

**Icons** (verified): Lucide, inline SVG, `currentColor`, 2px stroke, round caps,
`aria-hidden` beside a text label; an icon never replaces useful state text. Sizes: 24px in
tabs, 16px in buttons, 14px in stamps, 20px in result lines. The installed set already has
neutral game-verb glyphs (utensils, droplets, shower-head, bath, hand-heart, mic,
audio-lines, disc-3, trophy, medal, ribbon, shopping-bag, store, backpack, coins, gift, map,
route, settings, bug, timer, smile) and also bone, paw-print and dog, which the brand rules
ban. The old game used two more icon systems (five hand-drawn 1.7px icons and a mock sprite).

**Components** (verified): nine shadcn primitives on Radix and Tailwind v4 in
`old:src/components/ui` (button with busy and blocked states that stay focusable; badge with
four stamps; card; dialog; input; textarea; label; select; calendar) and a status banner.
Plain-CSS app patterns: bottom tab bar with a 3px active bar, docked bottom sheet with grab
handle, modal bottom sheet (centred 28rem dialog above 1024px), the reservation-slip card
with a 72px key tag and notched dashed rule, an inline result line (the closest thing to a
toast), loading and failure views over dimmed artwork. A framework-free mock kit of the whole
vocabulary lives in `old:explorations/polish-review/` (`kit.css` about 190 lines,
`patterns.html`, `sprite.html`, `brief.md`, `cards.mjs`, 44 fragment mock-ups; the approved
Little Retreat look is in the style blocks of `frag/f25b.html` and `frag/f39b.html`). No
toast, tooltip, popover, tabs, switch, slider, progress or skeleton component exists.

**Warning banner contract** (verified): every warning shows all cues together: a
warning-subtle field, a 2px warning-border edge, an 8px inline-start rail, a 36px tile with a
20px TriangleAlert at 2.5px stroke, the visible label "Warning", then the affected fact
first. Text is ink; amber only on rail, edge and tile; never pulses; `role=status` when newly
inserted, `role=alert` only for an immediate interruption. Danger: failure first, then
recovery.

**Old game HUD** (verified): DOM over the canvas; a visually hidden polite live region; a
54px SVG stamina ring (role progressbar, hidden when full and idle, announces changes once);
hint pills with once-per-device timing (appear 3 s after Begin, stay 4 s, timers stop while
paused); a 44px round menu button; a native modal settings dialog (Sound, Music, Lighter
graphics, Touch controls, Reduced motion, save status and recovery); a rotate overlay; a
fatal overlay with Try again. Logic modules `staminaMeter.ts`, `jumpHint.ts`, `noseHint.ts`,
`live.ts`, `lines.ts`.

**Artwork** (verified): Remy's identity marks are all one flat cut-paper bust (tan coat,
navy outline, head tilt, face forward), receipt-bound in `old:public/img/`; five launcher
icons show Remy alone on a full-bleed #ABC7C9 field. **The one true background** is
`old:game/public/img/retreat-cover.png`: 1376x768, 1,773,519 bytes, sha256 60b8b039..., an
ink-and-wash storybook interior (cream plaster, honey oak, a large arched window onto a
sunlit pocket park, a tan curly poodle seen from behind on a dusty-blue rug), generated
2026-09-25 with Magnific text-to-image in mode "imagen-nano-banana-2-flash" (Nano Banana 2
Flash), 1k, 16:9, receipt LwA6CEmswO, 75 credits; the full prompt is stored in
`old:game/docs/generation-receipts.json` (`requests.concept`). Also three soft-3D film
stills and a hero music video (the posters show a stylised likeness of a real person; never
reuse), and three 384px Loki renders (`old:public/img/bff-guide/welcome.webp`,
`attentive.webp`, `settled.webp`: local renders of the approved model, no receipt; the
"settled" one has the eyes closed and needs the owner's review before any reuse). Nothing is
portrait. Four illustration languages: the flat mark, soft 3D, the cover's ink and wash, and
an approved but unbuilt "brush ink" spot style (a few navy strokes and one apricot wash on a
fixed light paper disc).

**Brand voice** (verified): mixed case, sentence rhythm, first-name warmth, literal action
verbs on controls, useful state text; failure or blocked meaning in the first five words,
then the recovery; never babyish, noisy, corporate or generic; never show enum values, raw
error codes or internal nouns; a dismiss button says what it keeps ("Not now"); after every
action, a busy label then a result line. The old game used a dry VIP-hotel register for Remy
("Jump. Naturally.", "Nose. Quality control.") and plainer warm lines for Loki.

**Design-language rules** (verified, `old:DESIGN.md:348-356,362-369,448-455`): keep brown,
biscuit, mineral and ink; one focus ring, one field, one card surface, one status stamp;
state never by colour alone (word plus icon plus outline). Banned imagery: bones, paws,
hydrants, generic pet clip-art, the R motif, realistic or pencil-sketch rendering, inverted
black fills, substitute dogs. Banned styling: coral, purple gradients, all-caps systems,
emoji bullets, centred filler, decorative texture, glows, backdrop blur, ornamental borders.
Banned product ideas (written for the booking app): invented guests, inventory, commerce,
multi-dog capacity. Never borrow third-party compositions, characters, colours, artwork or
wording.

**Accessibility carried** (verified): visible logical keyboard focus; dialogs trap and
restore focus with an obvious close; persistent labels; errors tied to fields; text scaling
and 200% zoom reflow; reduced-motion, reduced-transparency and forced-colours paths; busy or
blocked buttons stay focusable with `aria-disabled`; warning glyphs `aria-hidden` because the
label carries the name. Declared contrast pairs are not rendered accessibility; screen
readers and phones remain unverified.

**Licences** (verified): Geist and Fraunces SIL OFL 1.1 (keep the licence text with the
font files); Lucide ISC; shadcn, Radix, Tailwind, react-day-picker MIT. No licence or plan
tier is recorded for the AI-generated assets, and the artwork claims no trademark clearance.

**Build pitfalls** (verified): lightningcss drops a `translate` declaration from any rule
that also sets `transform` (once drew a bottom sheet half off screen; guarded by
`old:scripts/check-built-css.mjs`); Tailwind emits utilities for class-like words in any
tracked file unless sources are restricted; color-mix, `:has`, svh and dvh, text-wrap and
scroll-driven animation are unverified on physical iOS and Android.

**Gaps it recorded:** no portrait HUD, thumb-zone map or safe-area plan; one ring meter only;
no Loki identity (mark, avatar, colour role; a white dog on cream paper has almost no
separation); no ninchendogs wordmark, icons or splash; no economy UI, toast or reward
pattern, onboarding, microphone UI, gesture affordances, contest UI, phone sign-in fields,
switch, slider, progress or tooltip; no spacing, z-index, motion or over-scene tokens; no dev
panel styling; no portrait or dark-theme artwork; no item, toy or snack icons.

**Risks it recorded:** the daycare brand bans collide with a shop, inventory and two dogs
(settled: keep the visual bans, lift the product bans); any red, warning or "failing"
presentation near Loki would hurt; Loki's legibility on cream; Remy's tan mark versus the
light-apricot 3D Remy may read as two different dogs; a copy of the tokens will drift unless
its source commit and hash are recorded; every existing image is 16:9, so portrait backdrops
must be regenerated; HUD-over-scene contrast needs measured tokens; no motion contract;
Fraunces is 121 KB (normal) and 150 KB (italic); the hero video shows a real person's
likeness; some old scripts assume macOS paths.

**Decisions it raised** (recommendation in brackets; status in ninchendogs): visual base
[hybrid: Little Retreat tokens plus a small named over-scene layer; gate G3]; token
consumption [copy `tokens.css` with a receipt plus a game-owned extension file; done in the
design module]; brand bans [keep the visual bans, lift the product bans; plan guardrail 6];
needs for Loki [gentle, floor at tired or bored, never warning colours; D18 and `docs/LOKI.md`];
mark and icon [a matching Loki bust and a two-dog icon; gate G6]; art language [ink-and-wash
backdrops regenerated in portrait plus brush-ink spots; plan generation role 4 and G2];
Fraunces plus Geist [both installed]; light only at launch, dark-ready [the shell ships
light]; a motion contract with chrome tokens and a named game-feel layer [`docs/DESIGN.md`];
component approach [the plan chose Preact with signals and plain CSS custom properties].

## 7. UI references

Report `mobbin-references`: 36 read-only Mobbin calls on 2026-12-15 (31 screen searches, 4
flow searches, 1 collection listing; iOS only; nothing saved). Mobbin carries no true games
and no dog-training apps; the closest analogs are companion and self-care pet apps (Finch,
BitePal, Abode's pet widget, Tolan), with Duolingo, Headspace, Fi and fitness apps supplying
single patterns. **Borrow structure only**: every visual comes from `docs/DESIGN.md`, and
these apps' art and characters are distinctive (look-alike risk).

**Corrections against the guardrails.** Several recommended patterns had the pet speak
(a "dog-voiced" save prompt, a pet asking questions in a speech bubble, personality shown
in state text). Here nothing is written or spoken as a dog: the same moments use the neutral
guide's voice and the dogs' body language. Sub-status lines such as "Ate 2 h ago" are
"last fed" stamps and are not used (`docs/LOKI.md` section 8.1). Hearts, health bars and
"lives" are never copied.

### 7.1 The 25 references

Links are `https://mobbin.com/screens/<id>` or `https://mobbin.com/flows/<id>` (screen links
persist; preview images expire after 30 days). Several flows were only partly previewed.

| Ref | Area | App and screen | Pattern to borrow | Link id |
|---|---|---|---|---|
| R01 | Care home | Abode, pet screen | Full-bleed scene, pet centred, a picture thought-bubble of what the pet wants, three large care buttons in the thumb zone (do not copy the heart bar) | screens/df4dc946-060d-45cd-b5da-9c35cfbdee68 (night: d450f05c-bebb-4852-a443-c8f62468ff03) |
| R02 | Care home, tabs | Finch, home | Pet in the top third, one bar naming the day's goal, goal rows showing their payoff, icon plus label tabs (six is too many) | screens/d563b351-d8db-46b1-8221-2ac1e552f2c0 |
| R03 | Care home | BitePal, home | Character always visible in portrait, one obvious primary action (hearts-as-health and unlabelled pill nav not copied) | screens/46a02ecf-d18a-4847-bb3c-6ba18e1b52bc |
| R04 | Need rows, pet picker | Fi, Behaviors | One row per need: icon tile, word, bar, plain sub-status; two-row pet picker sheet (41b2078a-75b7-47ba-a2b0-6c81449778f0); Spotify Kids "Who's listening?" (9257724d-3204-434b-923f-d4b699fad386) | screens/cda34d5e-ab30-4739-a3ad-2bf959660a27 |
| R05 | Status ring | Google Health (Fitbit), Today | One headline ring, three labelled mini-meters, a plain verdict label ("Ready to go") | screens/59bc2882-bb6b-4964-aaa7-00defb0b42a4 |
| R06 | Contest round HUD | Snapchat archery | "Round 1/3" pill, attempt score tiles, a wind indicator, whose turn | screens/a352c2cf-32dd-4ccb-b2a8-6d6e51a7a986 |
| R07 | Shop | Tolan, purchasing flow | Live preview on top, balance chip plus one state-aware button, category strip and grid, owned badge after buying | flows/1eecb342-caa2-4384-ae7c-634f8603e4e3 |
| R08 | Shop, inventory | Finch, shop and outfits | A visible labelled Sell entry, locked categories shown rather than hidden, a friendly empty state | screens/10e48a44-fe32-41af-8822-720cf70fe20b (inventory f57cef95-c72d-4c24-862f-753e5f21adc5) |
| R09 | Daily limits | BitePal, challenges | "Daily 4/4, 12h left" headers answer how many are left and when more come, with no streak | screens/f01519d1-74f7-425f-b693-a26b5033f2a4 |
| R10 | Limit reached | Lex, "That's it for today" | Blame-free end-of-day wording (the upsell card beside it is not copied) | screens/041aec93-c628-44da-8f52-80456d921236 |
| R11 | Contest entry | Lloyds, challenge detail | Prize in the headline, rule in one sentence, a reward card, one sticky button, fine print in expanders | screens/db6510d3-2067-4b54-bf2a-2a7b0d06cd41 |
| R12 | Onboarding | Finch, 21 screens | One question per screen, every ask has a "later" (far too long; borrow tone and order only) | flows/80ef83ef-f872-4825-b18d-6b193d60a9aa |
| R13 | Coach marks | Headspace, "Need to pause?" | Dim plus spotlight on one control, one sentence, "1 of 3", Next and close; Amazon's drawn-hand gesture demo (930014f6-f299-404b-a950-2057c8c3a692) for petting and throwing | screens/ac582969-f8bf-4e48-b0f2-1004ab899907 |
| R14 | Rules card | Vocabulary, "Rush" | Four icon-plus-one-line rules and Start, read right before playing | screens/c9662770-5bee-4842-a722-e3bfb8d46e0a |
| R15 | Mic priming | Headspace, "Talk it out" | A sample phrase, why the mic is needed, a truthful privacy line, and a non-voice button so declining is not a dead end | screens/9b7777dc-ac02-4cdd-bfec-a6d7410f3b62 |
| R16 | Listening | Todoist, "Try saying" | A large example phrase, "Listening", a live waveform, the heard words, Stop | screens/61757b22-a4ea-4cc0-a656-1df18d726b4c |
| R17 | Voice loop | Duolingo, speaking lesson | Explicit turn-taking: the mic button is disabled while the character acts | flows/eeed3ac8-ec59-44f8-9758-a08ada0a1063 |
| R18 | Deferred save | Duolingo, "Don't lose your progress" | Ask only after play, with Later always present | screens/7cfdef0b-d4ba-4e0a-add7-44bbfc2b7c51 |
| R19 | Sign-in sheet | Reddit, "Create an account" | A bottom sheet over the current screen with equal full-width provider buttons | screens/df8584af-18ba-4a05-8368-ffa6206e4a18 |
| R20 | Result | Duolingo, "Match complete!" | Three stat tiles at most, one button, the character's reaction carries the emotion | screens/cdc6c47f-f54a-4ac8-838f-cd25e99b2988 |
| R21 | Result | Greenlight, "Challenge Complete" | Stars and two reward rows, one Continue | screens/2b0ba3b6-c40d-4f63-bd84-8ff8910d7479 |
| R22 | Developer page | Phantom, Developer Settings | Each toggle with one line saying exactly what it does | screens/d11f263b-552c-4763-a5be-e76f6ce7d604 |
| R23 | Settings | Brilliant, Settings | About ten rows on one screen, inline toggles, a faint version line at the bottom (the natural hidden tap target) | screens/81350243-ef4c-4d4c-aab3-fb272d5f5e83 |
| R24 | Hub navigation | Tolan, planet home | Maximum scene, minimum chrome; the drawer hides destinations (costs discoverability) | screens/0e41571c-e5a9-49f6-a8f1-7e502cb85e1d |
| R25 | Map navigation | Duolingo, home path | The next thing is always highlighted; tap-to-explain stat chips (a path implies linear progress; icon-only tabs) | screens/755e4280-a36a-4b17-899b-0e8f5a644074 |

### 7.2 Recommended patterns (the report's synthesis)

1. **Pet-first home:** the dogs fill about the top 60% of a full-bleed portrait scene; wants
   show first as picture bubbles; one compact status chip per dog expands to labelled rows
   (icon, word, bar); 3 to 4 large labelled care buttons in the thumb zone; nothing shows a
   failing dog. This is the G3 provisional option.
2. **Four labelled tabs mapped to the loop** (Home, Walk, Contests, Shop), the home scene as
   the hub, a map only inside Walk with one large Start button.
3. **Preview-over-sheet shop:** live preview, balance chip plus one state-aware button
   (when cash is short it points to earning, never to buying currency), category grid,
   owned badge, a labelled Sell entry for walk presents, locked categories visible.
4. **A fixed contest sequence:** entry card ("1 of 3 today" and the reset time, one Enter
   button), a four-line rules card, a round HUD ("Round 1/3", attempt tiles, wind for
   disc; "tries", never "lives"), a result with the dog's reaction and three tiles (place,
   cash, points) and one Collect button, and after the third contest a calm "that's it for
   today" with no upsell.
5. **Teach in small doses:** a first run of five screens or fewer, then just-in-time coach
   marks on one control at a time, three steps at most, closable and replayable from Help.
6. **Voice loop:** a priming card at the first voice trick (sample phrase, a truthful
   privacy line, "Use buttons instead"), a listening screen with "Try saying", a waveform
   and the heard words; the mic is disabled while the dog acts; tap commands everywhere.
7. **Guest-first saving:** play starts with no account; after the first milestone a
   neutral card offers to save progress, with Later; the sign-in sheet has full-width
   buttons (Google for Dec 25; phone in January, with a designed too-many-requests state).
8. **One-screen settings** with a version line at the bottom; seven taps reveal a Developer
   page of toggles that each say what they do, a "for testing only" banner, diagnostics,
   log export, reset actions behind a confirm, and a visible badge while on.

### 7.3 Avoid

Streaks and login calendars (they make absence feel like loss); hearts, lives or any meter
that can show a dog failing (floor at sleepy or bored); coin packs and pay-to-continue
upsells; jackpot or sweepstakes mechanics; icon-only or six-item tab bars; sign-in walls and
long provider lists; stranger leaderboards and promotion zones; 20-screen onboarding;
voice-only tricks or an unprimed mic prompt. Examples: Sweatcoin and Gojek daily-reward
grids (screens/c720f140-6378-4843-a631-b76aad31eea1, 69636218-21de-476d-94c2-34cf28b68889),
Duolingo leagues (3ca570fe-9e97-4e65-85eb-3e544a7eacab), Yubo coin packs
(7a5f8633-ca27-40f3-a091-b77819c180b0).

### 7.4 Gaps, risks and decisions

- **Gaps:** no game-specific interaction references (petting, washing, throwing, agility,
  3D camera); none shows two pets with separate needs on one screen; no trick library; no
  hidden developer unlock (ours to define); no judged-contest UI; little on home decorating
  or walk presents; no PWA, Android or desktop evidence (all references are native iOS).
- **Risks:** pet-sim conventions conflict with the comfort floor; counters and timers can
  read as pressure, so keep wording neutral; native iOS patterns do not transfer one to one
  to a PWA; privacy copy must match the real speech technology; guest-only browser storage
  can be cleared or evicted; phone sign-in adds failure states; over-teaching; tab creep
  past four or five; a developer reset reachable by family testers without a confirm.
- **Decisions it raised** (recommendation, then status): navigation [labelled tabs with the
  home as hub; G3]; needs display [want bubbles plus one chip per dog; G3]; both dogs on
  screen [both at home, pick one only when an activity needs one; D5/D6 and G2]; contest
  limits [plain counter with the reset time, no streaks; guardrail 2 and G13]; when to ask
  for sign-in [after the first session, with Later; G6]; when to ask for the microphone
  [in context at the first voice trick; G9]; dev mode entry [seven taps on the version, plus
  `?dev=1`; D8]; shop layout [preview for toys and interiors, a simple list for consumables;
  G14]; saving the references to a Mobbin collection [only with the owner's explicit OK;
  not done].

## 8. Genre mechanics and the originality boundary

Reports `genre-mechanics` (8.1 to 8.5) and `gameplay-docs` (8.6). The binding rules are plan
guardrails 2, 3 and 5 and `docs/LOKI.md`; this section keeps the research behind the January
gates (G7 to G18). Nothing here is legal advice.

### 8.1 What the earlier game already decided (verified)

- Its pillar P5: "No timers, scores, fail states, soft fails, chores, decay or content locked
  behind the clock"; meals have "no hunger meter and no need to eat"; a catch gets "No
  streaks, no score". Care wants, a daily contest cap, cash and points each reverse one of
  these, so each is a new owner decision, not an inherited default (now D18, G13, G14).
- **The perspective flips** from avatar to caretaker: in the old game the player is Remy and
  the human host is a mute NPC; here the player is the unseen caretaker and both dogs are
  autonomous. Loki's AI transfers directly; an autonomous Remy needs a behaviour layer (the
  plan's one `DogBrain` parameterised by personality).
- The old input is landscape and stick-driven, with no direct touch on a dog; portrait-first
  play needs new adapters, camera and HUD (only the intent buffer and the pointer discipline
  carry over).
- No microphone code exists. QA hooks exist only in development builds.
- The old design system bans bones, paws, hydrants, generic pet clip-art, substitute dogs,
  invented guests, inventory, commerce and multi-dog capacity; the shop, inventory and two
  resident dogs needed game-scoped exceptions (plan guardrail 6 lifts exactly those three).
- Decoration precedent: the old game deleted its decor menu and replaced it with emergent
  decoration ("The retreat fills up with his finds over time"); six claimable soft spots.

### 8.2 The genre reference, as researched (facts about another game, for contrast only)

- **Needs and clock** (verified): named tiers per need (hunger, thirst, coat) that sink with
  real elapsed time; the dogs "remain as puppies and cannot age, die, or reproduce"; up to
  three at home and five at a hotel. https://en.wikipedia.org/wiki/Nintendogs
- **Neglect and guilt** (likely): reviews describe a dog left for days as starving and
  filthy; neglect can make a dog run off. A 2011 essay by someone who recreated his late
  childhood dog in the 3DS sequel reports a pang of guilt at seeing the pet labelled famished
  after one skipped day, followed by two weeks of dutiful care. **This is the closest
  published account of this project's situation, and the guilt mechanism it describes is the
  one designed out here.** https://www.killscreen.com/resurrecting-teddy/
- **Trick teaching** (likely, search summaries): the dog performs an action, the player taps
  an icon and speaks, repetition teaches the command; new tricks per day are capped; distinct
  feedback marks for "not understood" and "confused with another command".
- **Walks** (likely): marked spots with dogs or presents; a park for disc and a gym for agility
  practice; route drawn on a map, range growing with stamina, rest between walks.
- **Contests** (verified): disc, agility and obedience, five classes each; third or higher
  promotes, missing the top three demotes; contests are "the player's main method of earning
  money and trainer points"; two named commentators. Fan-sourced scoring and the three entries
  per day are unconfirmed and irrelevant, since this game sets its own numbers.
- **Points and cash** (verified): cash from placings and a second-hand shop; a cumulative
  points total unlocks stock; in the 3DS sequel points "can lose points if you neglect it, or
  are mean to it". https://www.thonky.com/nintendogs-plus-cats/owner-points

### 8.3 Design analysis that shaped the gentle rules (verified or likely)

- Real-time care is not inherently exploitative; decide why each timed mechanic exists, make
  waiting enjoyable or remove it, and never use timers to hide thin content; absence
  penalties compound (knowing a return will be punished makes players stay away longer).
  https://www.gamedeveloper.com/design/tamagotchi-farmville-and-quot-fun-pain-quot-
- **Neko Atsume** inverts absence: visitors arrive while the app is closed, the reward is
  found on return, and missing them costs nothing; the clearest shipped model of a real-clock
  pet game with no neglect.
- **Real dog training supplies an original vocabulary** (verified): luring, shaping and
  capturing; a marker (a click or a word) pinpoints the right moment; proofing with the three
  Ds: "Duration is the length of time your dog maintains a behavior", "Distance is how far
  away you are from your dog", "Distraction involves whatever else is going on around your
  dog"; "only work on one D at a time, leaving distraction for last".
  https://www.akc.org/expert-advice/training/dog-training-duration-distance-distraction/
  The plan builds the trick model on exactly this (guardrail 5), with cue words recorded in a
  separate word-book step.

### 8.4 The originality boundary

- **Copyright** (verified): "The idea for a game is not protected by copyright." "The name or
  title given to the game and the methods for playing it are not protected by copyright."
  Protectable: literary or pictorial expression (rules text, art). https://www.copyright.gov/register/tx-games.html
- **Look and feel can infringe** (likely): *Tetris Holding v. Xio Interactive* (D.N.J. 2012)
  separated unprotectable rules from protectable expression and found the clone liable for
  copying the visual expression. Mechanics may match a genre; screens, layouts, shapes,
  colours and presentation must be visibly one's own.
- **Trademark** (verified): NINTENDOGS is a live US word mark (registration 7854370,
  registered 2025-07-08, class 9, including mobile game software). The project name swaps one
  letter for two in the same genre. The plan accepts the name for a private family game and
  revisits it before any public release. Mitigations from the report: give the game its own
  title lockup, never refer to the other brand in metadata or posts, stay non-commercial and
  low-profile, and keep the name out of art, audio and save keys so a rename stays cheap.
- **Patent** (verified): US 7,571,103 B2 (Nintendo; priority 2005-02-23; listed active until
  2027-03-11) claims binding an arbitrary voice command to a touch-instructed action with a
  rising "degree of relation". The plan's teaching flow (lure, mark, then name the trick in a
  separate word-book step) is structurally different. https://patents.google.com/patent/US7571103B2/en
- **Enforcement pattern** (verified): cease-and-desist letters and takedowns against fan
  projects that reuse names, characters or content, free projects included. An original game
  sharing only a genre is a different case; the name is the exposed element.
  https://en.wikipedia.org/wiki/Nintendo_and_fan_games
- **Generic, free to use:** caring for virtual dogs; need values with tiers; a real-time clock
  and dayparts; petting, washing and brushing by touch; calling a dog and teaching tricks by
  repetition with spoken cues; a daily learning limit; walks with a route, stamina, finds,
  encounters and practice places; disc, agility and obedience as real dog sports with their
  real obstacles; tiered classes; daily entry caps; a spendable currency plus a cumulative
  reputation; shops, sell-back, wearables and room decoration; several pets; everyday words
  (sit, down, stay).
- **Distinctive, never copied:** names and marks (the title and anything confusingly close,
  logos, edition naming, mode names, the points terms "Trainer Points" and "Owner Points",
  contest titles and class names as a set, shop and interior names); characters
  (commentators, shopkeepers, named neighbour dogs and their lines); the interface look
  (two-screen layout, icon set, the light-bulb teaching icon, coloured question-mark
  feedback, status screens and their label sets, map style, menus, fonts, palette, UI
  animation); audio (music, jingles, effects, dog voice samples, announcer lines); specific
  content (item names, toy lists, price, unlock and scoring tables, course layouts, venues,
  rooms, walk maps); manual and tutorial wording; models, textures, animations; and, while in
  force, the patented touch-then-speak binding flow.
- **Originality checklist** (run at every gate): (1) title, wordmark, page metadata and social
  text carry no third-party mark and do not describe the game by reference to one; (2) every
  system name is ours (currencies, contests, tiers, shops, items, trick labels, modes); (3)
  art direction comes from `docs/DESIGN.md`, and no screen is composed from a reference
  screenshot; (4) teaching and feedback icons and need labels are ours; (5) no announcer
  pair; (6) every number is tuned by us, nothing transcribed from wikis; (7) courses, venues,
  rooms and the walk map come from the brothers' own home and neighbourhood; (8) music and
  effects are owned or licensed, and prompts never name another game, composer or "in the
  style of"; (9) no third-party screenshots, audio or models go to a generator; (10) the
  teaching flow differs structurally from touch-then-speak binding; (11) each key screen gets
  a side-by-side check against the reference before approval, recorded with the decision;
  (12) copy is written fresh. "Trainer Points" is a working name only until G14.

### 8.5 Mechanics map for the January gates (patterns, sub-decisions, phone pitfalls)

- **Needs (D18 decided: wants with a comfort floor, same for both dogs).** Consequence styles
  from harshest to gentlest: loss state, lockout, scaling, bonus-only, cosmetic; this game is
  bonus-only (`attentive`). Activity-driven wants feel caused and cost nothing during absence.
  Ten meters for two dogs is too many for a portrait HUD: one summary chip per dog that
  expands. Colour-only status fails accessibility. Compute from timestamps, never accumulated
  ticks; but here nothing accrues while away at all.
- **Clock and absence (decided: nothing negative accrues).** The report's hybrid: the
  calendar drives only positive or neutral things (daily entries, daypart light, shop
  rotation, a welcome-back greeting); each new day both dogs start "ready for breakfast"; an
  absence never reduces mastery, bond or reputation. Pitfalls: re-evaluate "today" on
  `visibilitychange` and `pageshow`; key daily counters to a server day (device-date changes
  restored entries in the reference); two devices double-spend without a transaction; store
  the intended day with offline writes; daylight saving and travel move local midnight; no
  Background Sync on iOS.
- **Touch care (G4).** Stroke over body zones with per-dog likes, slow strokes calm; short
  tool interactions; tap a dog to focus, then a tool tray. Sub-decisions: a close petting
  camera or the free scene; zone map and preferences (only the family can say where Loki
  liked to be touched); gesture vocabulary (no multi-finger); what petting yields; reaction
  vocabulary (clips versus procedural layers); what the other dog does meanwhile; bath depth;
  a non-gesture alternative. Pitfalls: the fingertip hides the spot (zoom, hit zones larger
  than the mesh, feedback above the finger); browser gestures steal strokes (harden the
  surface with `touch-action: none`, `user-select: none`, `-webkit-touch-callout: none`;
  Pointer Events with capture; end cleanly on `pointercancel`); edge swipes trigger back and
  forward, and the bottom safe area belongs to the home indicator; measure strokes by path
  length and time; first pointer wins; use bone-attached proxy shapes for hit tests; no hover,
  so first-use hints; sound needs an unlock from `click` or `pointerup` (a touch `pointerdown`
  does not count); keep strokes in the lower two-thirds for one-handed reach.
- **Voice tricks (G9).** The generic loop: elicit, bind a cue, reinforce with diminishing
  returns under a daily cap, recall depending on mastery, attention and recognition
  confidence; optional forgetting (reads as loss: not here); confusion between similar cues;
  proofing with the three Ds and chains. Pitfalls: ask for the mic at the first lesson, from a
  tap; capture on iOS lowers other audio; game sound leaks into the mic; resample to a fixed
  rate; play an immediate ear perk or look on voice onset because a second of delay reads as
  an unresponsive dog; never disguise recogniser failure as disobedience; people will not
  speak aloud on a commute. See section 3.
- **Walks (G10).** Route models: freehand drawing (imprecise on phones), tap-to-chain stops
  (recommended), auto-walk with choices, free roam (costly). Layers: stamina that grows,
  found items, encounters, leash moments, practice places, rest between walks. Pitfalls:
  freehand drawing fights map panning; a 3D walk with both dogs heats phones; reload-to-reroll
  (derive finds from the account, the server day and the stop index); persist at every stop;
  new neighbour dogs collide with the no-substitute-dogs rule (Pip is the one approved
  neighbour).
- **Contests (G11 to G13).** Disc (throw input, chase, catch judged by position or timing),
  agility (timed course with faults; real obstacle families), obedience (latency, correctness,
  difficulty, hold, presentation). Axes: skill minigame versus simulation from trained stats;
  thresholds versus seeded entries; promotion-only ratchet (recommended) versus relegation
  (excluded here); cards, crowd or commentary. Pitfalls: normalise flick speed by the last
  100 ms and physical size; horizontal flicks collide with edge navigation; run contests on a
  fixed timestep with generous snap windows (the old game catches within 0.28 m at 120 Hz);
  duck audio in listening windows and score tap cues equally; backgrounding mid-run must
  pause or void without burning an entry; fix the seed before the run.
- **Daily limits.** Recommended: three rewarded entries a day in total across both dogs plus
  unlimited unrewarded practice, the day turning over in the early morning by server time, no
  streak bonuses, no countdown display, an entry consumed only when a result is recorded. A
  visible countdown is itself a pressure device.
- **Currencies (G14).** A spendable soft currency plus a cumulative reputation that only
  rises (never falling with neglect, unlike the reference's sequel). Original names chosen at
  G14. Avoid real currency symbols. Offline earning needs increment-style writes with bounded
  deltas; give each result a unique id so multi-tab play cannot duplicate rewards.
- **Shop and sinks (G14).** Basics free and unlimited (plain food, water, standard shampoo, a
  default toy); money buys favourites, training treats, toys, wearables and interiors (plan:
  "basic supplies never run out"). Preference-based differences (which dog likes what) beat
  one best item. Loki's purple chicken is his own and is never bought or replaced. Category
  tabs and large cards in portrait; confirm big purchases, undo small ones.
- **Home decoration (G15).** Recommended: themes plus six to eight fixed slots, some creating
  behaviour spots (a sunny seat for Loki, a soft claimable spot for Remy), found keepsakes on
  display. Free placement is the hardest touch interaction in the genre and produces save
  conflicts. Compose rooms vertically for portrait.
- **Multi-pet.** Both dogs on screen is the emotional point; jealousy and squabbles do not fit
  a dog who must never look distressed; two small overlapping dogs are hard to tap, so add
  explicit selection chips; stage depth (one near, one far); an extroverted dog absorbs
  attention by design, so time with the quiet dog must be an equal, first-class action.

**Personality as data (the report's proposal, untested; the pack's `Personality` holds the
numbers):** Remy learns fast, is bored after four or five repetitions, is highly distractible
by people, dogs, wildlife and toys, has low and picky food drive, high novelty drive, a
positive crowd effect, seeks touch, holds poorly, ranges confidently, moves fast. Loki learns
slowly (about three times the repetitions) but permanently, is never bored while treats last,
is distracted only by food, has very high food drive, low novelty drive, needs calm before a
crowd, holds superbly, ranges less, moves slower. Balance rule: different strengths, **equal
expected rewards**; each weakness plays as comedy or tenderness, never as failure.

- Care: Remy is picky (the old meal ladder: plain snubbed, garnished snubbed, favourite
  eaten), squirms in the bath and ends with a shake; Loki eats with total focus, stands
  patiently, and brushing his long coat is his main grooming verb; calm, slow petting raises
  his comfort and he leans in, while fast input makes him step away for a few seconds, never
  fearfully.
- Train: Remy learns in about three rewarded repetitions and may guess early; Loki needs eight
  to ten, looks first, then performs deliberately; Remy is strong at distance, Loki at
  duration; a treat held too openly makes Loki stare at it instead of working.
- Walks: Remy pulls toward everything and finds more (including junk); Loki keeps a steady
  pace, observes strangers, heads for food smells, likes sun stops, and is glad to turn for
  home.
- Compete: Remy makes long airborne catches with variance in the return; Loki gets a
  ground-level accuracy format with his own toy (G11), and "trots off to chew it contentedly"
  is a smiling non-failure; obedience is Loki's discipline; results show each dog's own best
  moment at every placement.
- **Loki-safe state table** (feeds `docs/LOKI.md`): hunger shows only as "ready for a snack"
  behaviour (sits by the bowl, looks at the handler); thirst and dirt are never states, only
  optional care offers; low energy is sleepy; low stimulation is bored (sunbeam, watching);
  discomfort is wanting space (a gentle walk away). The old bark-at-threat branch is not
  carried over unchanged.

**Decisions it raised, and where they landed:** needs [bonus-only wants, same for both; D18];
calendar and absence [hybrid, nothing negative; guardrail 2]; voice [on-device own words;
D14, G9]; teaching [lure, mark, name; guardrail 5]; the name [kept for a private family game,
revisit before public release]; relegation [none; G13]; daily contests [three per local day,
silent reset; G13]; Loki competing [where his strengths fit; G11 to G13]; walk form
[tap-to-chain stops; G10]; one or both dogs on walks [player's choice; G10]; currency names
[original, reputation only rises; G14]; basics free [yes; G14]; decoration depth [themes plus
slots; G15]; design-system bans [lift shop, inventory and two dogs only; guardrail 6]; tricks
[existing clips first, more later; never "play dead" or "bang"; G9].

### 8.6 The earlier game's design record and where the brief collides with it

Report `gameplay-docs`: the old game is governed by its gameplay spec (owner-approved
2026-09-26) plus Loki's companion contract (2026-09-28).

- **Premise and pillars** (verified): Remy as "a goofy little king" on a stay at his host's
  home, played as a boutique hotel run for him alone; "There are no prompts, no progress
  bars, no counters and no way to fail." Pillars: P1 the VIP is always right; P2 friendly
  with anyone and anything; P3 inspects everything; P4 comfort is territory; P5 cozy pacing
  ("No timers, scores, fail states, soft fails, chores, decay or content locked behind the
  clock"). Every mechanic names its pillar and the real-dog behaviour it comes from ("The
  game rewards knowing the real dog"). Source: `old:game/docs/GAMEPLAY-SPEC.md:21-65`.
- **Why "no scores, countdowns or daily chores"** (verified): it came from the original
  "comfy" contract for a family audience playing 5 to 10 minute drop-in sessions; an audit
  found counters, a percent readout that "works like a countdown" and an "earned" nap
  breaking the promise, so they were deleted ("keep the promise and make it true"); pacing
  became at most one affinity step per friend per session.
- **The one meter** (verified): the owner himself asked for a circular stamina meter
  (2026-10-13), with the rule that it "budgets optional rapid travel; it does not model a
  dog's total ability to move"; exhaustion falls back to ordinary running; it is session
  state, excluded from the save, hidden when full; it never blocks play. This is the
  precedent for a visible resource that never punishes.
- **The 21 recorded rules the brief collides with** (verified), each now ruled by the plan:
  needs versus P5 (D18); feeding as upkeep versus "no hunger meter" (D18; basics free at
  G14); Loki and negative states (D17, D18); contests and scores (G13, no losing framing);
  a daily cadence (silent reset); shop, inventory and interiors versus the design system's
  ban (guardrail 6); other dogs versus "substitute dogs" and "invented guests" (only the
  family's dogs and Pip); pet iconography (`docs/DESIGN.md` bans); HUD density versus
  essentials-only (G3); portrait versus landscape-only (D9); the player as caretaker versus
  the player as Remy (G2 "unseen hand"); saves and sign-in versus device-only (D10, D11);
  voice in versus mute people and no words for Loki (D14; nothing written as a dog); world
  size versus "no new zones" (G10); found gifts kept versus sold (G10, G14); frozen
  likenesses versus refinement (D22); private reference media versus generators (D12);
  Loki "less smart" (steady and determined, never the joke); dev mode in production (D8);
  audio tone (D31, G16); borrowed formats and names (guardrail 5).
- **House copy voice** (verified): the old game's dry "VIP comedy" for Remy ("The VIP has
  arrived", "Excellent company. Questionable manners.", "Remy claims the sofa. All of it.",
  "Jump. Naturally."), mixed case including world signs, short deadpan two-beat sentences,
  no developer or Firebase jargon, failure facts in the first five words; around Loki only
  plain invitations ("Come with me", "Make yourself comfy", "Back"), never VIP comedy, never
  words or thoughts attributed to him. Save strings worth keeping: "Saved on this device",
  "Progress not yet saved", "Try saving again", "Online saving is not available here.
  Progress is kept on this device." The final copy voice is gate G6.
- **Onboarding precedent** (verified): the first jump within ten seconds of Begin; two hints
  shown at most once per device (stored outside the save), countdowns frozen while paused,
  blocked storage degrading to once per page load; stillness taught by the dog sitting by
  himself; finding things through the world (positional sound, pigeons leading, the host
  glancing) instead of guide rings; forgiving input (coyote time 0.12 s, jump buffer 0.15
  s, landing assist 0.35 m, catch snap 0.28 m); **no redundant splash** (owner ruling: one
  explicit Play tap, then straight into play), which G6's recommended first run follows.
- **Friends, gifts and claims** (verified): session comfort 0 to 1 and saved affinity 0 to
  3 that never falls; at most one step per friend per session; six friend ladders with
  gifts; items stay exactly where dropped across reloads; six claimable soft spots; the
  "comfort floor" idea for bond comes from here.
- **Fetch numbers** (verified): an offer within 0.8 m; the first throw per session a lob
  (apex about 1.1 m, landing 3 to 5 m); ball gravity 6.0 ("floaty on purpose so first-timers
  can read it") against Remy's 12; a catch within 0.28 m of the measured mouth point; a
  catch earns a cheer, no streaks.
- **Save v3 shape** (verified): `{version: 3, friends, claims, items, zone, updatedAt}`;
  merge = maximum affinity, union of claims, last writer per item, the later zone; settings,
  hints, routines, food and stamina outside the save. This is the ancestor of this repo's
  additive `mergeSaves`.
- **Performance targets then** (verified): sustained 30 fps over a ten-minute outing; sim
  at 1/120 s with at most 12 steps per frame; "Lighter graphics" meant no PCF, a 512 shadow
  map and hardware scaling 1.5; a companion model load budget of 8 s.
- **Approved music** (verified): "Home Again" chosen, with minimal morning, midday and
  evening companions (sparse piano, soft instruments and strings, less percussion; no vocals
  or humming); morning r1 "perfect", evening r3 "perfect no notes", midday r5 approved after
  rejections for density, somberness and a too-similar edit. D31 reuses these daypart tracks
  at quiet levels for Dec 25. Movement audio was quieted at the owner's request (footsteps
  silenced, takeoff and landing cut by about 18 dB, birds reduced).
- **People** (verified): an approved "soft figurine" language (about 1.65 m, dot eyes, cool
  palette, no fingers, mouths or textures), mute except a clap. The old host figure became a
  stylised likeness of a real person; it is never reused here (G2 recommends an unseen hand).
- **Process lessons** (verified): audit, owner question rounds, an adversarially reviewed
  spec, then gated milestones each ending with recorded commands and results, a state-file
  update, a short capture for the owner and a stop; three competing candidate designs per
  milestone, judged twice, with a defect ledger; reach and timing invariants asserted at
  module load; the owner decides fastest when each question arrives with a recommendation
  ("go with recs"), and decision cards already work for him; personal facts about the family
  come only from the owner or a cited source, never inference (a planning conversation once
  had the household arrangement backwards).
- **Open questions it listed** (now gates): point of view (G2), what a want is (D18, G4),
  Loki's allowed states (`docs/LOKI.md`), personalities as mechanics (G1, `Personality`),
  tricks and voice (G9), contests (G13), economy (G14), interiors (G15), walks and the old
  cast (G10), cloud merge rules for money and counters (the additive join; G14), pacing (no
  notifications or streaks), sound (G16), devices and install (D9, PWA), dev mode (D8),
  changes to approved models (D22).

## 9. The earlier game's code, world, shell, audio and saves

Reports `runtime-code` (9.1 to 9.3), `world-env` (9.5), `ui-shell-audio-save` (9.6) and the
lessons from `gameplay-docs` (9.4). The plan's reuse table names what is lifted; this
section records how the old code works and what does not transfer.

### 9.1 How the old runtime is built (verified)

- **Stack:** `game/` in the old repo (~20.2k source and ~26.5k test lines); Babylon.js 8.56.2
  on WebGL2 (package ranges `^8.0.0`, lockfile pins 8.56.2), Vite 6, strict TypeScript,
  firebase 12.19.0; `tsx --test` with node:test.
- **Four layers:** (1) `sim/`: the whole game state is one immutable, JSON-serialisable
  world; `step(world, input, extensions)` runs 12 systems in fixed order and returns a new
  world plus events; each system may replace only its own records (`SYSTEM_WRITES`, checked
  by reference identity in an ownership test); `sim/` is Babylon-free and DOM-free,
  enforced by an import-closure test. (2) `input/`: an intent buffer turns timestamped
  device events into one tick input per 120 Hz step. (3) `view/` and `runtime/`: Babylon
  nodes are written once per render frame by interpolating (prev, curr, alpha); one-shot
  effects come from events. (4) `main.ts`: DOM shell, settings, save store, audio, pause
  policy. At most 12 sim steps (0.1 s) per frame; extra time is dropped, never replayed.
  While paused nothing steps and the scene redraws only when dirty. This repo keeps the same
  shape: `src/sim` pure (`createWorld`, `stepWorld` at `SIM_HZ` 60), `GameView.render(prev,
  curr, alpha)`, intents in, events out.
- **Engine setup:** WebGL only (`new Engine(canvas, true, {stencil: true, antialias: true,
  adaptToDeviceRatio: false, powerPreference: 'high-performance'})`), so the backing store is
  CSS pixels, not device pixels; a right-handed scene; a FreeCamera with fov 0.8 rad
  (vertical); `ResizeObserver` calls `engine.resize`; no frame cap; deep ES-module imports;
  glTF loader extensions load as lazy chunks (hence the top-level-await deadlock lesson).
- **Lights and shadows:** clear colour (.77, .84, .85); linear fog 21 to 58 m; hemispheric
  0.66 (#FFFCF6 over #9AA799); directional sun (-.5, -1, .4) at 0.52, #FFF3DF; an evening
  point lamp; one 1024 px PCF shadow map (bias .002, normalBias .02, darkness .22); a blob
  contact-shadow disc under Remy; three daypart presets chosen once from the local hour.
- **Materials:** everything is StandardMaterial with specular black plus the cel plugin
  (priority 180); imported PBR materials are replaced at load (diffuse = albedo, emissive
  fill 0.32 for dogs, 0.20 for environment GLBs, 0.035 procedural); imported normal maps
  dropped; dog meshes over 1,000 vertices get the outline renderer; dog meshes are always
  active and keep every morph bound to avoid a shader change on first blink. **No
  post-processing** at all (no glow, highlight, SSAO or image processing).
- **World:** procedural code for a 12 x 10 m room with an arched window wall and a 22.4 x
  20.4 m park; four environment GLBs replace fallbacks when they load; static meshes merged
  per material and zone and frozen ("avoids hundreds of mobile draw calls"); every mesh
  non-pickable.
- **Loading order and caching:** environment loads with two workers; Remy loads with
  `?v=<sha256>` (on failure, a sphere "temporary movement model"); Loki loads **last**, after
  Remy and the environment, with an 8 s cap, and on any failure the game continues without
  him. Files live in `public/`, so the `?v=` query is the only cache key; no service worker,
  no Cache Storage, no manifest in the game. No byte or percentage progress; the welcome
  button reads "Preparing the royal welcome...".
- **Two dog controllers:** Remy's starts every one of 45 groups looping at load (about 4,500
  animatables; Babylon skips weight-0 ones), eases weights at 12 per second, runs gaits at
  `speed / nominal` (cap 2x), and seeks one-shots to an exact sim time through `placeAt()`,
  which pins private Babylon clock fields; per-bone sub-layers for a stationary carry and a
  lick overlay. Loki's starts groups on demand, blends with `enableBlending` over 0.25 s,
  restores bind values and morphs, falls back to measured gaits, seeks contact one-shots from
  the sim tick, and runs a weighted sprint handoff with a paw solver; reduced motion pauses
  his idle breathing (forbidden here). A third, manifest-driven controller drives Pip with
  hash checks, sampled clips, mouth sockets and a two-bone paw-planting corrector.
- **Look-at:** Loki has a real target look-at (critically damped, omega 9, max 2 rad/s,
  limits 60 degrees yaw, +12 / -16 pitch, neck share 35% / 25%, calibrated face direction,
  relaxes with no target, freezes on pause); Remy has none (his "stare" only pitches up).
- **Carrying:** `carryPoint()` casts a CPU-skinned ray from the socket to find where it
  leaves the muzzle; items never parent to bones but copy the socket's decomposed world pose
  each frame (avoids shear under squash).
- **Input:** timestamped pointer and keyboard events mapped to sim steps; a fixed virtual
  stick, Jump and Nose buttons on `pointerdown`; canvas drag orbits the camera; `clear()`
  only on a real rotation or fold (orientation type change or a side changing by more than
  30%); a companion panel can lock gameplay input without pausing the world. **No picking:**
  every mesh is non-pickable and no production code calls `scene.pick`.
- **Quality:** two tiers ("balanced" PCF 1024 at scaling 1; "low" unfiltered 512 at scaling
  1.5); no auto-detection, DPR use, dynamic resolution or frame cap. Reduced motion turned
  off camera air-follow, scaled squash to 0.3, shortened fades, and paused Loki's breathing
  and gaze (the breathing part is reversed here).
- **Device numbers:** none recorded; the only physical result is a Fold6 "visual accepted"
  note for older models; desktop headless Chrome on an Apple M3 ran at 59 fps.
- **Static load estimate (likely):** about 445k skinned triangles per frame for both dogs
  with outline and shadow passes, dominated by Loki's sweater (on by default); Loki's unused
  normal and 4096 metal-rough maps probably resident on the GPU.
- **Build output:** 154 MB (models 111.8 MB, audio 37.6 MB); JavaScript 3,904,165 bytes in
  114 chunks (main 2,195,612; Firebase 617,060); a session downloads at least 42.0 MB of dog
  models.
- **Tests:** 116 files, 1,229 tests: pure sim tests (including long acceptance and
  brute-force reachability runs), Babylon NullEngine tests loading the real GLBs and
  asserting on bone matrices, weights, seeks, sockets and morphs, architecture tests (import
  purity, write ownership), asset pin tests, save tests with Firestore rules under the
  emulator, and a dependency-free headless Chrome driver over the DevTools protocol (playthrough
  52/52, failing on any console error). No Playwright, Vitest or Jest.
- **Debug mode:** development builds only (`?qa`, seed, timescale, collider overlay, band,
  save stand-ins; `window.__remyQa` with a 600-world history ring and perf JSON). Nothing can
  be toggled on a phone running a deployed build, hence D8's hidden toggle in every build.

### 9.2 What lifts, what adapts, and what stays behind

- **Lift as-is (pure or nearly):** the fixed-step clock (`sim/clock.ts`; keep the 12-step cap
  and pause re-anchoring; never feed real elapsed hours through it); mulberry32 per-actor
  streams (`sim/rng.ts`; key per dog and per system so adding an actor never shifts another's
  draws); movement helpers (`runtime/movement.ts`); the cel plugin and the material cache
  (`runtime/world.ts:80-114,138-145`; extract them first: they define the look both dogs were
  approved under); daypart light presets (`view/lightPreset.ts`); steering secondary motion
  (works on both rigs; missing nodes are skipped); Loki's look-at (`bff/view/look.ts`; add a
  Remy profile; the largest expressiveness gain for no asset cost); the abortable,
  timeout-bounded loader (`bff/view/load.ts`, with the policy changed to required loads with a
  progress bar and retry); the purple chicken (`bff/view/chicken.ts`, modelled on real
  footage, unchanged); clip-pose sampling and carry-point helpers (`view/clipPose.ts`,
  load-time only); body pose and socket following (`view/bodyPose.ts`); throw solving
  (`sim/throw.ts`; a disc needs lift and drag beside it); geometry helpers (`sim/geometry.ts`);
  the import-purity and ownership tests; the live announcer (`ui/live.ts`).
- **Adapt:** gait hysteresis and phase utilities with a per-dog speed table; Remy's clip state
  machine (`view/remyClips.ts`) as the core of one data-driven `DogActor`, taking a per-dog
  manifest instead of a module-scope import; `createDog` parameterised by manifest and rig
  profile (node names, outline colour, coat grade, visual yaw, scale), starting groups on
  demand, keeping `placeAt` only with Babylon pinned to exactly 8.56.2 and its tests, and
  **never** a substitute sphere dog; the clip manifest shape (`remyAsset.ts`) as one JSON
  manifest per dog, hash-checked, plus trick and emotion tags; the expression layer with
  emotion presets (curious tilt, happy lift, sleepy droop, bored sigh) driven by a mood
  record; Loki's controller folded into the one actor (on-demand activation, elapsed-time
  blending, bind and morph restore, contact seeks, a missing-action report); Loki's brain
  (`bff/system.ts`) generalised into a per-dog brain with a personality table (Remy's as the
  contrast: short attention spans, random distraction targets, faster learning), replacing
  the "remy" observation with "other dog" and "player hand or voice" and removing follow,
  portal and memory branches; navigation with a radius parameter (Loki 0.207 m; Remy 0.23 m);
  attention with player-driven targets (finger, treat, toy, voice direction); the wardrobe
  with the sweater loaded separately; bowl, water and cushion feedback as pure functions of
  state; item views generalised to any holder; the reward sparkle (single glow under reduced
  motion); the loop skeleton (`game.ts`: clock, drain, step, react, persist on events,
  render with alpha, pause with dirty redraw, flush on `pagehide`, teardown order) loading
  both dogs in parallel as required assets; the debug API made available in production behind
  the dev toggle; the intent buffer with tap, drag (pet, scrub, pour), throw and voice intents;
  fold and rotation detection (keep), the narrow-aspect pause (drop: portrait no longer
  pauses); the stillness ladder (sit after 2 s, lie after 6 s) as idle behaviour for both
  dogs; item bodies with any dog as catcher; the jump model (Remy-only until clips exist);
  baseline, slice and delta persistence; the save merge algebra (currency needs care, or two
  devices double-spend; the plan's join takes the highest value); the audio owner and cue
  table (share the AudioContext with the microphone pipeline); once-per-device hints; the
  intent-only test pilot; the headless Chrome driver with a per-OS Chrome path and a portrait
  412 x 892 touch profile.
- **Do not reuse:** the iframe host bridge (this game is a standalone PWA); the seams that
  bolt Loki onto a Remy-avatar game (nose dispatch, camera capture, memory panel, shared
  mouth); the third-person roaming code (camera rig, door, dispatch, nose verb, claims,
  friends, park, NPC travel, level, layout, host, routines, foods, sprint, wayfinding,
  collider push-out); the disabled capsule tongue, sprint review variants, park and host
  presentation, and the old shell CSS. They remain useful as patterns and tuned numbers. The
  old people kit includes a likeness of a real person; it is not shipped.

### 9.3 Portrait framing geometry (likely; matters for G2)

With the old vertical fov of 0.8 rad, a 9:19.5 portrait screen (aspect 0.46) has a horizontal
half-angle tangent of 0.195, about 22 degrees of horizontal view. At the old narrow camera
distance of 2.8 m the visible width is only 1.09 m. Using the old code's conservative dog
bounds (Remy radius 0.45 m and 0.5 m tall; Loki radius 0.34 m and 0.375 m tall) and a 12%
margin, two dogs side by side (about 1.9 m) need about 5.5 m of distance and Remy then covers
about 11% of screen height, independent of fov, because width is the binding side; Remy alone
can reach about 23%. So the 12 m room cannot be shown whole in portrait at a useful dog size:
the set must be compact, with the dogs composed in depth rather than side by side. The
report recommended fixed camera stations per activity with a focus dog (the other composed
in depth; tap to switch) and a hybrid stage (painted backdrop planes from the design system
plus a small 3D foreground of floor, bowls, bed, bath and toys). The plan's G2 provisional
option is a fixed portrait diorama with the dogs in the top 60%, rebuilt on the cover-art
composition; `src/scenes/home/layout.ts` holds a provisional 2.7 m x 2.1 m floor plan.

### 9.4 Technical lessons the earlier game paid for (verified)

From `gameplay-docs` and `runtime-code`, so they are not paid for twice:

- **Release-only startup deadlock:** a top-level `await` in `main.ts` deadlocked the
  production bundle while the dev server worked; the game "had never loaded in a release
  build". Fix: an async `boot()` called with `void`. Always smoke-test the **built** bundle.
  (This repo's `src/main.ts` follows that shape; Playwright runs against the built bundle.)
- **A save error can freeze the game:** a throw inside the save path ran inside the render
  loop, Babylon's loop has no catch, and one exception stopped rendering for good.
  Persistence must never throw into the frame.
- **Firestore rules budget:** nested maps exhausted the 1,000-expression limit for a full
  save; the fix was scalar values keyed by closed enums, updates validating only changed
  entries, and a rules block generated from the TypeScript enums with a verbatim test.
- **Merge and equality traps:** a hand-kept field list once skipped cloud writes silently
  (use canonical serialisation for equality); whole-document saves re-stamped stale
  positions over newer ones (report deltas against a baseline); last-writer-wins by device
  clock can lose a real move.
- **localStorage is not atomic:** two tabs starting together overwrote each other; each
  runtime wrote its own durable writer record before the shared slot and every read joined
  them.
- **Save version surprises:** a clean-break version cost returning players progress; a
  storage key that embedded project and tenant made a config change (even the dev port) look
  like a fresh game; unreadable data is copied aside, never deleted.
- **Previews hit the real backend:** with no sign-in providers configured, anonymous sign-up
  returned HTTP 400 on every load; fixes were a terminal "refused" status with no automatic
  retry, one sign-in attempt per load, and play always reading the device copy first.
  "Previews are not backend sandboxes."
- **Audio unlock:** a touch `pointerdown` or `touchstart` is not a user gesture; unlock on a
  click and retry on `pointerup`, `touchend` or `keydown`; iOS ignores media element
  volume, so mix with Web Audio gain; a resolved unlock promise is not proof of audible
  playback.
- **Touch input:** mobile URL-bar show and hide fires resize, which used to clear held input
  (clear only on a real rotation or fold); buttons bound to click cannot be held (use
  `pointerdown` with capture); controls need `touch-action: none`; a second finger must not
  steal the camera pointer; touchscreen laptops defaulted to the touch layout.
- **Frame-rate independence:** per-frame physics changed arc shapes between 20 and 120 fps;
  the fix was a pure fixed-step sim with interpolated rendering (this repo's `SIM_HZ` 60
  with `render(prev, curr, alpha)`). Free wins found: a "Lighter graphics" toggle that picked
  the most expensive shadow filter, a paused game still rendering every frame, animation
  weights that never reached zero, backdrop blur over the live canvas.
- **Readability of small moments:** judge every expression at the gameplay camera, not in
  close-up (the ball vanished behind his head; a tongue read as a sliver).
- **Characters must not shove each other:** a walking host pushed a napping Remy off the
  seat; expressions never lock controls.
- **Generated assets arrive wrong:** a text-to-3D host in a thumbs-up pose; image-to-3D
  meshes with the head turned 60 to 90 degrees; a sofa with "an unwanted puppy fused into its
  cushions"; a tree with a stray animal. Inspect every output.
- **Generated music:** prompt-only composition, not audio-conditioned variations; returned
  durations ignore the request; loops need manual phrase cuts, seam blends and loudness
  normalisation; only listening proves voice-free content and seams.
- **Quadruped animation is the long pole:** ice-like sliding, sits that read as crouches,
  synchronised legs, persistent crouch, foot sliding from playback slowdowns, seeks that
  corrupt the next clip. "A successful export is not acceptance." (Standard in section 1.3.)
- **Cross-platform toolchain:** the old docs assume macOS; on Windows 11 tests failed from
  path separators, file-URL conversion, link privileges and npm shims, and CRLF conversion
  broke hash receipts until `.gitattributes` pinned LF; the emulator rejected an old Java on
  PATH.
- **Leaks hide in assets and receipts:** a shipped GLB once embedded local source paths in
  glTF extras; permanent signed provider URLs sat in task receipts; an API key was once
  printed into a conversation and had to be rotated. Strip `extras` on export (pipeline step
  2), strip signed URLs from receipts, never print keys.
- **Tests that lie:** a 90 s wall-clock reachability guard failed at 105 to 224 s on loaded
  machines with no code change; headless Chrome with software rendering is not a phone; a
  programmatic Begin does not prove trusted audio activation; sampled-frame video review
  misread poses, so numeric contact evidence stays separate.
- **Honest evidence classes:** automated checks, human creative acceptance, physical device
  acceptance and live service commissioning are reported separately; "a green check" is never
  release authorisation; QA drives only the public input layer, never injects saves or
  teleports, and keeps negative controls.
- **Paid calls must be idempotent:** an API outage killed a workflow mid-integration and
  resuming it "would have re-submitted" a paid batch; write the ledger entry first, one
  submission per item, no automatic retries.

### 9.5 World, props and cast

Report `world-env`. The content transfers; the framing does not.

- **Two locations, built in code** (verified): Babylon MeshBuilder primitives merged per
  material, plus three Tripo GLB hero props (sofa, fern, tree). The home room is 12 x 10 m:
  an oak floor, plaster walls 2.9 m high (back wall 3.2 m), **no ceiling** (the sky colour
  shows above the walls), one arched oak window about 5.9 m wide with mullions, curtains and
  a flat skyline behind the glass, an elliptical chambray rug 5.2 x 4.0 m, three translucent
  window-light patches on the floor; furniture spread across the room (sofa at x -3.9, desk
  at +3.1, bowls at +3.75 to +4.45 by the front wall, a bed just right of centre under the
  window, a toy basket, a TV, a lamp with a real point light). The park is a 22.4 x 20.4 m
  fenced lawn with paths (the 17.5 m main path is a ready-made throwing lane), five trees,
  two benches, a fountain and eight distant brownstone facades with no doors or ground
  floors. Both are built at startup 42 m apart and toggled; no per-location lazy loading.
- **Portrait fit** (likely, computed): the home's centre line already matches the cover
  art (arched window at the back, rug in the middle, bed under the window). With a
  horizontally fixed field near 45 degrees and the camera about 7 m from the back wall, the
  arch spans the screen width and a 2.5 m stage sits at dog distance; everything else is off
  that axis. A taller vertical field looks over the walls into flat sky (no ceiling). The
  report recommended one fixed portrait vignette on the cover-art composition with bowls,
  bed, basket and bath pulled into a lane about 3 m wide (the plan's G2 provisional option;
  `src/scenes/home/layout.ts` places food bowl, water bowl, rug, two numbered beds, sunbeam,
  window and toy basket inside a 2.7 x 2.1 m floor).
- **Lighting** (verified): three daypart presets chosen once from the local hour (morning
  06 to 11, afternoon 11 to 17, otherwise evening). Morning: clear (0.80, 0.87, 0.90), sky
  0.85 #F6FAFF, sun 0.66 #FFF6E6 low from the east. Afternoon: clear (0.77, 0.84, 0.85), fog
  #C4D5D6 21 to 58 m, sky 0.66 #FFFCF6 over ground #9AA799, sun 0.52 #FFF3DF. Evening: dusk
  violet (0.36, 0.33, 0.42), fog #4A4556, sky 0.32 #FFD9B0, sun 0.22 #FFB070, the lamp on at
  0.9 #FFC98A, window sun patches off. The report flagged the evening as dim and low in
  contrast on a phone and recommended a brighter golden-hour evening (a warm, gentle light).
- **Props, nearly all procedural** (verified): a terracotta ball (radius 0.029 m, the only
  catchable item), a rope toy, a cashmere sock, a silk scarf, a silver spoon; Loki's purple
  chicken (modelled on his real toy); a hollow white water bowl whose water rises from 0.06 to
  0.10 m over 0.8 s; a glazed food bowl with kibble, garnished and salmon fills and a silver
  cloche; a blue feeding mat; a linen dog bed with a bolster; a wicker toy basket;
  human-food snacks (croissant, cheese board, lox bagel; the old spec: "No bones anywhere");
  claim marks for favourite spots (a dent, fur tufts in Remy's tan only, a blanket, rising
  sparkles; one glow under reduced motion). There is exactly one bowl set and one bed, all
  Remy's; the plan's layout gives two numbered beds and shared bowls.
- **World palette as authored** (verified): plaster #F2E5CE, honey oak #BC9065, walnut
  #775640, chambray #829FA9, leaf sage #86A282, deep leaf #587969, iron #485B58, clay
  #BE8870, linen #FFF2D8, brass #C3A15D, window day #BED2CF, curtain #E7DDC5, sofa cushion
  #A3B6B7, bed fabric #D8C7A8, wicker #CFAB72, sun patch #F8DBA0; park grass #A7B394,
  sandstone path #DED2B5, brownstones #A97963 #BA967D #8D7361 #B78B71, hydrangea #547C63
  #86A37D #B5C9DB #EEE7CF; sky and fog #C4D5D6. In-game look: a toy-set diorama, plainer than
  the cover (smooth primitive furniture in flat colours with faint grain, painted atlases only
  on hero props and animals, soft banded shading).
- **The cover art as the target** (verified): a storybook illustration with warm brown ink
  outlines, flat fills with soft gradient shading, cream plaster, a huge arched oak window
  onto a garden path with brownstones, layered trees and blue, lilac and pink hydrangeas,
  Remy from behind on a dusty-blue rug, honey oak boards, late-afternoon golden haze; "it is
  not a screenshot of the playable game". Landscape only (see `docs/DESIGN.md` section 8).
- **Cast besides the dogs** (verified): Pip, the park neighbour terrier (22 clips; "never
  stays at the retreat"; races for the ball and always lets Remy win); a squirrel (12 clips);
  five pigeons from one container (14 clips); a static, off-style window cat (realistic PBR);
  three code-drawn figurine humans (about 1.3k triangles each, about 20 draws plus 20 shadow
  draws per person, mute). One of the figurines is a stylised likeness of a real person: it
  is not reused here. Six GLBs in the old `public/` are no longer loaded (48.7 MiB of dead
  models a blind copy would ship and precache).
- **Sizes** (verified): the old `game/public` is 148.8 MiB; the running game fetches 59.6 MiB
  of GLBs; textures are raw PNG; creature animation is baked at 120 Hz (60% of `pip.glb`).
  Derived triangle totals with both dogs: home about 217k, park about 319k before shadows
  (likely). A ten-person crowd of figurines would add about 400 draws.
- **Absent entirely** (verified): bath and grooming (tub, tap, shampoo, sponge, brush,
  towel, bubbles, wet coat, water sounds); a second bowl and bed set; dog treats and supplies;
  collar, harness, leash; shop; contest venue (ring, judges, podium, ribbons, crowd sound);
  agility obstacles; a disc and glide physics; a walkable street; presents; home interior
  variants; sky; on-demand location loading.
- **In-world text** (verified): signs drawn with "bold 42px Georgia" (Android ships no
  Georgia), Remy-only names, mirrored from behind. Here all text comes from `src/strings`
  and the bundled fonts.
- **Sounds tied to props** (verified): 39 effects (bowl, ding, lick, sniff, boop, inspect,
  fabric, huff, bark, growl, coo, flutter, chitter, meow, clap, catch, bounce, roll, TV and
  typing loops); human laugh, aww and whistle retired by the mute ruling; footsteps silenced;
  no water, splash, scrub, crunch, crowd, coin or disc sounds. The "growl" effect is on the
  red-flag list for any dog here.
- **Generated props arrive with surprises** (verified): a sofa with a puppy fused into its
  cushions (regenerated with an empty-furniture prompt), a tree with a stray dog component.
  Prompt for empty objects and inspect each.

**Decisions it raised, and where they landed:** presentation of the locations [hybrid: 3D
home and park, a short street strip, contests in a dressed park corner, the shop as a UI
screen with rendered item cards; G10, G13, G14]; home framing [one fixed portrait vignette on
the cover-art composition; G2 provisional]; the neighbourhood [keep the existing city park
kit first, add personal landmarks only if the family wants; G10]; people [no visible owner;
figurine neighbours, judge and shopkeeper only, mute; G2 "unseen hand"]; design-system bans
[keep for props and icons, allow the shop, Pip as the only other dog; guardrail 6]; the old
park cast [all six as walk encounters, the cat at a distance or restyled; G10]; missing props
[code-built simple shapes, generated models only for hero props, about 8k triangles and one
1024 texture each]; lighting [morning and afternoon plus a brighter golden-hour evening];
re-encoding approved models [with a side-by-side approval per asset; pipeline step 2].

### 9.6 Shell, audio and saves

Report `ui-shell-audio-save`.

**Shell** (verified):

- No UI framework: one 432-line `main.ts` writes the whole shell from one template; helpers
  in `ui/` (two hints, a live announcer, milestone lines, the stamina ring); one minified
  stylesheet; five inline icons (the declared `lucide` package is never imported).
- **Begin screen:** cover art under a paper gradient, a wordmark, one primary button that
  starts disabled ("Preparing the royal welcome...") while boot reads the device save
  synchronously, picks the music band, prepares audio, creates the game and binds input;
  the disabled button is the only loading indicator (the old spec banned percentages). Boot
  failure shows a fatal panel with "Try again". This repo replaces that with a calm "getting
  things ready" view and real progress (`HudModel.progress`, `Phase`).
- **Start sequence:** Begin's click unlocks audio synchronously inside the click; afterwards
  any trusted `keydown`, `pointerdown`, `pointerup` or `touchend` unlocks (a touch
  `pointerdown` alone is not a user activation).
- **Game menu:** a 44 px top-left button opening a native `<dialog>` with `showModal()`:
  close, status line, Resume, five settings rows with one-line helpers ("Everything you
  hear", "The tune under it all", "For a cooler, smoother phone", "A calmer camera and
  gentler fades"), a save section ("Start a new save", "Try saving again"), controls;
  Escape toggles it, a backdrop click closes it, Tab is trapped manually, focus returns to
  the canvas; opening it pauses the sim, effects and hints while music plays on.
- **Settings:** five booleans outside the save in one localStorage key; only fields the
  player changed are stored, so untouched ones keep following the device (touch from
  `pointer: coarse`, reduced motion from `prefers-reduced-motion`); blocked storage degrades
  to this visit only. This repo's `src/config/settings.ts` keeps the outside-the-save,
  never-throws pattern with a versioned key.
- **Accessibility then:** a polite live region from first paint; a focusable canvas with an
  aria-label naming the controls; a native modal with focus return; a 3 px focus outline and
  an ink-and-paper ring for the canvas; 44 px targets with `touch-action: none`; safe-area
  insets on every edge control; `100svh`/`100dvh`; forced-colours rules; a worded
  progressbar for the ring; save trouble shown as a dot plus an aria-label change; separate
  Sound and Music toggles. Still open then: physical screen-reader checks, 200% zoom,
  VoiceOver.
- **Identity-change guard:** when a different signed-in uid appears (for example sign-in
  changed in another tab), the page reloads after pausing and disposing the store, so one
  player's in-memory progress is never applied to another account.
- **Dev and QA:** compile-time only (`?qa` with seed, timescale, band, save stand-ins,
  colliders; `window.__remyQa*`); 51 QA and review pages exist only on the dev server or in
  preview builds; stand-in "refused" and "offline" save backends exist for tests. Nothing can
  be switched on against a deployed build (D8 changes that).

**Audio** (verified):

- One AudioContext wrapped by Babylon AudioV2 (`CreateAudioEngineAsync` with the default UI
  and Babylon's own resume disabled; the shell owns resume); `navigator.audioSession.type =
  'playback'` where supported; prepare is single-flight; unlock rejects if called before
  prepare rather than creating an engine outside a gesture; everything sits behind fake-able
  environment and backend interfaces (28 unit tests).
- Routing is per-sound gain (no buses): music 0.28, ambience 0.26, effects 0.32 (takeoff and
  landing 0.04), birds 0.18, the synthetic companion cues 0.7 / (1 + 0.6 x distance), silent
  beyond 8 m. Zone and band changes crossfade over 0.7 s.
- **iOS rules encoded:** unlock synchronously from a trusted click, change or `pointerup`
  with no await before it; prime every media element at zero gain inside the same gesture
  (even with Sound off) so later changes can resume authorised media; level through Web
  Audio gain because iOS ignores `HTMLMediaElement.volume`; one gesture-authorised element
  reused for a playlist by swapping `src`; swallow the AbortError from a pause interrupting a
  pending `play()`; surface failures ("Sound couldn't start. Turn Sound off and on to try
  again."); suspend on `visibilitychange` and `pagehide`, resume on `pageshow`; version
  counters drop stale callbacks. A strict CSP needs `media-src 'self' blob: data:` for
  AudioV2's silent unlock probe. **No physical iOS audio evidence exists.**
- **The approved "Home Again" daypart tracks** (verified): three MP3 loops, 48 kHz stereo,
  192 kbps, cut from full masters and normalised to -22 LUFS with a -3 dBTP ceiling: morning
  76.82 s (revision 1), midday 67.80 s (revision 5), evening 48.02 s (revision 3); Magnific,
  Google Lyria 3 Pro, 160 credits each, text-prompt compositions; all owner-approved. The
  band is chosen once per session (morning 06:00 to 10:59, afternoon 11:00 to 16:59, evening
  otherwise). D31 reuses them at quiet levels for Dec 25. Nine further park tracks were
  approved for the old park, but their generation record is not in the old repo.
- **Licence status** (verified): the old repo records generator, model, prompt, creation id,
  credits and hashes, but no licence, plan tier or terms snapshot for any generated asset
  ("The generated game assets have no license or plan record."). Reuse rights in a second
  public app depend on the Magnific and Runway plans in force on the generation dates and
  must be confirmed outside the repo. Local synthesis (the breeze bed, birds, the companion
  cues) and the OFL font carry no such question.
- **Effects** (verified): 39 Runway sound effects (one request per file, 61 credits) prepared
  to 48 kHz mono PCM at -30 dBFS RMS; bark and growl were prompted as a small terrier (the
  park NPC), not as either dog, so they never stand in for Remy or Loki. Loki's three cues
  (bark 0.32 s, snuffle 0.28 s, squeak 0.21 s) are synthesised at load from a seeded
  generator: "Original, quiet synthetic dog/toy cues; these are not recordings or a
  recreation of Loki's voice." One sound per action entry, never a catch-up burst. A
  receipted prebuild gate pinned the bytes of approved audio.
- **Payload:** 58 files, 38.4 MB in the old `public/audio` (25.3 MB of it the nine park
  tracks); 4.7 MB of WAV decoded before Begin.

**Saves** (verified):

- **Schema v3:** a strict, canonical, grow-only document (friends 0 to 3, claims, item
  places, zone, `updatedAt`) of closed append-only enums; no settings, hints, currency,
  timers or per-dog stats. Version history: v1 (decor with a conflict UI, deleted), v2 (a
  clean break), v3 (scalar friends because v2's nested maps exhausted the 1,000-expression
  limit); a device v2 slot imported once, strictly, only when no v3 exists.
- **Validation:** an all-or-nothing parser (plain objects, exact keys, closed enums, safe
  integer stamps) returning a canonical form; `canonical()` makes equality string equality;
  `applyDelta` never throws.
- **Merge algebra:** a join (max affinity, union of claims, the later item by stamp with a
  deterministic tie-break, `updatedAt = max`), commutative, associative and idempotent
  (property-tested over 3,000 seeded triples; every merge is accepted by the rules as an
  update over both inputs). Stamps are `max(clamped now, previous + 1)`, so a clock that
  jumps backwards still supersedes. **Nothing can decrease.** This is the ancestor of this
  repo's `mergeSaves`; the report warned that applying it to money, consumables or meters
  would duplicate currency or never let a value fall, and recommended modelling the economy
  as grow-only records (lifetime earned and spent, bought and used counts, owned-item sets,
  per-day counters). The plan chose the generous join with the wallet included at its highest
  value, so signing in or switching device never overwrites or loses anything and no "which
  save?" prompt exists (the cost is that a balance can be over-counted, never lost).
- **Write path:** the runtime reports only what it changed (deltas) through one hook; the
  store stamps the delta and writes localStorage synchronously, then debounces a cloud
  transaction by 2 s; the device copy is read before any network call, so play never waits.
  Coalesce petting strokes into events, or synchronous writes will drop frames.
- **Per-tab writer journal:** each runtime writes its own cumulative record before the shared
  slot, and every read joins all records, so a stale tab cannot erase another's progress;
  records are never pruned (localStorage could reach its quota in months of daily play; this
  repo uses IndexedDB with a last-good backup).
- **Corruption and denied-read recovery:** an undecodable slot is copied aside before a fresh
  one is written; a denied read blocks every write until it reads again; a quota failure keeps
  play in memory with "Progress not yet saved" and "Try saving again"; nothing in the save
  path ever deletes anything.
- **Status machine:** device-only, connecting, syncing, synced, offline, refused, error;
  offline and error retry on online, focus or visibility, never in a loop; refused never
  retries automatically; player messages contain no vendor words ("Saved online.",
  "Offline. Progress is kept on this device.", "Online saving hit a snag. Progress is kept
  on this device.").
- **Cloud transaction:** one Firestore transaction (3 attempts): read; refuse a document that
  does not parse (never overwrite it); merge; write only when missing or different. No
  realtime listener, no Firestore offline cache, no Cloud Function: the client owns the merge
  and the rules own validation. Firebase in its own lazily loaded chunk.
- **Identity flows that existed:** anonymous sign-in at boot, Google link by popup with
  `credential-already-in-use` recovery; no phone sign-in, no redirect, no signed-out but
  cloud-capable state, no account deletion. Cloud saving was never switched on (the old
  project shared a Firebase project with a private app and needed tenant isolation that was
  never configured); the old README asks that a redirect flow be implemented and tested
  deliberately, never as a silent fallback. Here: a dedicated project, no tenants, a
  device-only guest until the player signs in.
- **Rules pattern:** get only (no list), validated create, monotone update, no client access
  to config, catch-all deny; the validation block generated from the TypeScript enums with a
  drift test; maps keyed by closed enums unrolled per id; updates validate only changed
  entries; an environment that runs every check twice proves headroom; 11 emulator tests run
  in a no-secrets CI job with exact TAP counts.

**Gaps it recorded:** phone sign-in; a signed-out but cloud-capable state; redirect sign-in
for installed apps; account and cloud-save deletion and manual export or import; a runtime
dev mode; offline caching; a portrait layout; real loading progress; a tutorial beyond two
hints; a HUD for wants and points; microphone code; volume sliders and haptics; an economy
in the schema; server time; missing sounds (lapping water, crunch, bath and splash,
brushing, happy pant, tail thump, disc, agility, contest crowd, purchase, menu taps, a gentle
listening cue); licence records; device audio evidence; analytics consent (not used).

**Decisions it raised, and where they landed:** guest before sign-in [local-only until opt-in;
D11]; combining saves when values can go down [plan: the generous join, no prompt]; phone
sign-in [January; D11, G19]; popup or redirect [popup on desktop and tabs, redirect in
installed apps, authDomain on the serving host; adopted]; reuse music and effects [D31: the
approved Home Again tracks quietly, soft touch and bowl effects, synthetic dog cues sparingly;
licence check and listening review still owed]; what the dogs sound like [D31: nothing recorded
from either dog]; dev mode [every build, hidden toggle, unsynced sandbox save; D8]; keep
AudioV2 [yes, while Babylon stays]; offline audio [tiered: effects and one track up front];
voice and music sharing the phone's audio [G9]; deletion from the menu [plan: account and
cloud-save deletion, worded plainly, export offered first]; which clock decides the day
[device local day with the forward-only rule; nothing negative accrues anyway].

## 10. Grief-aware design

Report `grief-aware-design`. The guardrails it produced (13 must, 13 should, 8 avoid, the
mechanic map and the 13-part red-flag checklist) are carried into `docs/LOKI.md` and are not
repeated here. This section keeps the evidence and the local findings behind them, so the
reasoning survives without the journal.

**Summary.** The owner settled the core questions for the earlier game on 2026-09-28: Loki
is healthy, loved and present, with no dedication and no acknowledgment of his passing;
affection is unconditional, with no decay, chores, loss or streaks; nothing is said in his
voice; his sounds are synthetic. ninchendogs inherits this as its charter (D17). The
central conflict is the genre template itself (needs sinking to Famished, Parched and
Filthy, contest demotion, donating dogs), which must be re-authored as wants rather than
needs, for both dogs alike (D18). Research supports a playable companion within limits:
continuing bonds are normal and often comforting, but guilt is a core strand of pet grief;
healthy coping alternates between facing loss and respite, so light play is legitimate if
the player always initiates; abrupt change to a loved digital companion is felt as loss, and
lost data as a second loss.

### 10.1 Local findings (the earlier game)

- **Standing decisions** (verified): the no-acknowledgment rule, unconditional affection
  (code enforced it: the memory feature never grants a reward, and a spec review checked for
  no affection penalties), nothing in his voice (a review flagged the string "let Loki
  surprise you" as a breach because it handed a choice to him), no failure states, the
  approved traits, synthetic sounds. Sources: `old:game/docs/BFF-DESIGN.md:3-34`,
  `old:BFF_STATE.md:28-35`, `old:game/src/bff/activities.ts:15-24`,
  `old:game/src/bff/sound.ts:7,17-38`,
  `old:game/docs/bff-review/implementation-26/spec-claude-review.md:11,17`,
  `old:BFF_INTEGRATION_STATE.md:158-159`.
- **Approved copy tone** (verified): invitations, present tense, no urgency, a neutral
  guide. Examples: "Spend time with Loki", "A familiar face, right beside you.", "A little
  company, whenever you'd like.", "Come with me", "Make yourself comfy", "Take your time.
  Choose another memory whenever you like." Sources: `old:game/src/bff/companionPanel.ts:20-38`,
  `old:game/src/bff/memory/player.ts:23-24,174,211,233`.
- **A private memory feature exists but is off** (verified): allowlisted family members
  could watch owner-approved photos and videos on the in-game TV; each item is Everyday or
  Tender; Tender never enters Surprise and needs an explicit choice; the drafting prompt
  forbids inferring relationships, dates, health, grief or emotions and forbids speaking as
  Loki. Production flag hard-coded off; never commissioned. Not carried into ninchendogs.
  Sources: `old:game/docs/BFF-DESIGN.md:56-75`, `old:functions/src/memory/ai.ts:42`,
  `old:functions/src/memory/contracts.ts:8`.
- **Clip inventory** (verified): Loki's clips show no distress; his `rest` is an awake
  four-second sphinx hold with breathing and blink. He has no sleep, tired or bored clip,
  so any such clip is new sensitive content; Remy's `side_sleep` (flat on his side, eyes
  closed) is the riskiest pose to port. Source: GLB JSON chunks of
  `old:game/public/models/loki-26.glb`, `loki-elastic-sprint.glb`,
  `loki-standard-sweater.glb`, `remy.glb`.
- **Hazard: breathing stops under reduced motion and pause** (verified). The old renderer
  treats breathing as decorative and pauses the idle clip. A useful safeguard also exists:
  clip changes restore morph influences so an interrupted blink cannot leave half-closed
  eyes. Sources: `old:game/src/bff/view/animation.ts:258-260`,
  `old:game/src/bff/README.md:118-121,129-130`.
- **Hazard: Loki can silently be absent** (verified). The old integration bounds a Loki
  model-load failure at eight seconds and then continues with Remy only. Source:
  `old:BFF_INTEGRATION_STATE.md:103-104`. Hence the both-or-neither loading rule.
- **Fast toy bounces make him bark** (verified): a bounce at speed 2.5 or more near him
  raises a protective alert followed by a reassure intent; the code forbids inventing a
  threatening person. A disc must never be able to strike him. Sources:
  `old:game/src/bff/host.ts:22-33`, `old:game/src/bff/system.ts:184`.
- **No needs meters and no cloud save exist** (verified): no hunger, thirst, cleanliness or
  flea concept anywhere in the old game; the only meter is sprint stamina; saves are
  device-local. The care loop and cloud merge rules are new ground. Sources: grep of
  `old:game/src` (0 matches), `old:game/src/ui/staminaMeter.ts`, `old:PRODUCT.md:101-110`.
- **Approval gates and frozen likeness** (verified): likeness approval came before
  expanded animation; candidates 13, 15, 16, 17 and 18 were rejected or refined first, with
  feedback asking for softer, friendlier, livelier eyes; the approved style-19 asset is
  frozen and hash-bound. Sources: `old:BFF_STATE.md:40-81`,
  `old:game/assets-source/loki/style-19/approval.json`.
- **Dates.** The report deliberately did not look up any dates and advises never to guess
  them, never to schedule or word anything on a guess, and never to ask bluntly.
  Anniversaries and first holidays can be tender (10.2).

### 10.2 Evidence base

- **Continuing bonds after pet loss** (verified): a registered systematic narrative
  synthesis of 36 studies (1994 to 2020) found rituals, memorials, memories and dreams
  reported as helpful coping that lowered grief intensity; bonds focused on negative
  aspects can intensify grief. Peak grief at 2 to 6 months, possibly up to a year, with a
  second peak near one year; up to 20% still report symptoms at a year. Getting another pet
  was not a simple remedy. https://pmc.ncbi.nlm.nih.gov/articles/PMC11776356/ (Hughes and
  Lewis Harkin, OMEGA, 2022). Also cited: Packman et al. 2011, Habarth et al. 2017
  (abstracts not retrieved).
- **Inner bonds help more than illusions of presence** (likely): in 502 bereaved adults,
  bonds that use the deceased as an inner secure base were linked to growth; externalised
  bonds (illusions) were tied to feeling responsible. Design reading: support memory and
  shared stories; do not try to convince anyone he is really here. Field and Filanosky,
  Death Studies 34(1) 2010; Hewson et al. 2023 review
  https://research.aston.ac.uk/files/113426262/2023_Hewson_et_al_Impact_of_continuing_bonds_following_bereavement_A_systematic_review.pdf
- **Dual Process Model** (likely): healthy coping oscillates between loss-oriented and
  restoration-oriented coping; brief respite is part of restoration; family members cope
  differently. Light play is legitimate respite, and the player, not the game, chooses when
  to move between them. Stroebe and Schut 1999, 2010 https://pubmed.ncbi.nlm.nih.gov/21058610/,
  2015 DOI 10.1177/1745691615598517.
- **Avoidance and rumination keep grief stuck** (likely): 64 studies, 7,715 people. The game
  should stay one small, optional part of life, neither a way to avoid the loss
  indefinitely nor a loop through sad content. Eisma and Stroebe 2021
  https://www.pubmed.gov/33483120/
- **Joy during grief is healthy** (likely): positive expressions at six months predicted
  less grief through 25 months. Laughing and playing with him is not denial. Bonanno and
  Keltner 1997 https://greatergood.berkeley.edu/dacherkeltner/docs/bonanno.abnormal.1997.pdf
- **Rituals help through a sense of control** (likely): Norton and Gino 2014
  https://pubmed.ncbi.nlm.nih.gov/23398180/. Design reading: small, repeatable,
  self-chosen rituals and real agency.
- **Pet grief is as serious as human grief** (verified): in 975 UK adults, 7.5% of the
  pet-bereaved met ICD-11 prolonged grief criteria, close to losing a close friend (7.8%)
  or sibling (8.9%). https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0339213
  (Hyland, PLOS ONE, 2026).
- **Guilt is a core strand of pet bereavement** (likely): the Pet Bereavement
  Questionnaire's three factors are grief, anger and guilt. Any mechanic implying the
  player failed to look after him lands on the sorest spot. Hunt and Padilla 2006;
  https://pmc.ncbi.nlm.nih.gov/articles/PMC7558086;
  https://www.nemours.org/kidshealth/parents/articles/pet-death.html
- **Thanatosensitive design and ongoingness** (likely): HCI practice for designing with
  bereavement in mind; continuing bonds framed as active and changing, supported by new
  moments rather than a static archive. Massimi and Charise 2009 (DOI
  10.1145/1520340.1520349); Massimi and Baecker 2010 (DOI 10.1145/1753326.1753600); Wallace
  et al. CHI 2020 (DOI 10.1145/3313831.3376531).
- **Never surface the deceased unprompted** (verified): the 2014 "inadvertent algorithmic
  cruelty" account; fixes are not to pre-fill pictures until the user shows they want them,
  and to ask first and respect a "never". Google Photos now lets people hide chosen people
  and pets and switch off memory notifications.
  https://meyerweb.com/eric/thoughts/2014/12/24/inadvertent-algorithmic-cruelty/ ;
  https://support.google.com/photos/answer/9454489
- **Griefbot ethics** (verified): Cambridge researchers warn of "unwanted digital
  hauntings" (unsolicited notifications, daily contact becoming a weight); recommend
  opt-outs, dignified retirement, transparency and no advertising use.
  https://www.cam.ac.uk/research/news/call-for-safeguards-to-prevent-unwanted-hauntings-by-ai-chatbots-of-dead-loved-ones ;
  Hollanek and Nowaczyk-Basinska 2024 (DOI 10.1007/s13347-024-00744-w).
- **Representation, not reincarnation** (verified): a CHI 2025 design-space paper on AI
  afterlives includes pets; it separates systems that speak as the deceased (first person,
  present tense) from stand-ins. Risks: delayed accommodation, attachment that crowds out
  restoration, and a "second death" when a service closes or changes. Mitigations: no dark
  patterns, no push notifications, respond only to interactions the living start.
  https://arxiv.org/html/2402.01662v3 (Morris and Brubaker).
- **AI-mediated pet bereavement** (likely; preprints): three tensions (returnable
  connection versus obligation; recognisable likeness versus clarity; protection versus
  surveillance); proposes "legible restraint" and "designing for goodbye"; an audit of 93
  systems found objection routes thin in 82 and deletion or export thin in 77, and argues
  authority over an animal's portrayal is shared among the people who cared for him.
  https://arxiv.org/abs/2609.38729 ; https://arxiv.org/abs/2609.29544
- **Second loss and abrupt change** (verified): fear of losing digital remains (Bassett
  2021, DOI 10.1007/s12144-018-0006-5); after two companion-AI updates negative sentiment
  rose from 13% to 38% and from 20% to 33% (54,861 posts), described as relational loss;
  apps can hold users by hinting at guilt.
  https://news.harvard.edu/gazette/story/2026/09/chatbot-attachment-issues/ ; endings the
  user initiates bring more closure (https://arxiv.org/abs/2602.07193, preprint).
- **Games and grief** (verified): with twelve bereaved adults, the game with no time limits
  or penalties supported reflection; heavy care-task mechanics produced fewer links to
  memories; screenshot diaries and sharing with family helped.
  https://www.frontiersin.org/articles/10.3389/fpsyg.2023.1154976 ; LeFevre and Chung CHI
  2024 (DOI 10.1145/3613904.3641968) recommends agency and each person's own experience.
- **What the genre template does** (verified): in the genre's best-known game the dogs
  never age, but left alone their condition sinks through named levels (hunger to
  Famished, thirst to Parched, coat to Filthy); placing below third drops a class; dogs can
  be donated to a hotel. https://en.wikipedia.org/wiki/Nintendogs
- **Cozy design and appointment mechanics** (verified): coziness is safety, abundance and
  softness; responsibility, extrinsic rewards and time pressure undermine it
  (https://www.projecthorseshoe.com/reports/featured/ph17r3.htm, 2017). Daily-return
  requirements are a temporal dark pattern (Zagal, Bjork and Lewis 2013, via
  https://arxiv.org/pdf/2412.05039).
- **The uncanny valley applies to virtual animals** (likely): realistic-but-not-quite
  animals draw negative reactions; stay clearly stylized. Schwind et al. 2018 (DOI
  10.1016/j.ijhcs.2017.11.003);
  https://www.discovermagazine.com/virtual-animals-may-also-prowl-the-uncanny-valley-45816
- **Pain and stress signs as the animation test** (verified): Cornell's list of pain signs
  (https://www.vet.cornell.edu/departments-centers-and-institutes/riney-canine-health-center/canine-health-information/recognizing-pain-dogs,
  updated 2025-10-21) and Dogs Trust's list of stress signs
  (https://www.dogstrust.org.uk/help-advice/behaviour/signs-your-dog-may-be-stressed). Note
  how close ordinary "tired" and "bored" sit to several of them; `docs/LOKI.md` section 8.2
  turns both into the motion checklist.
- **Children** (verified): young children may not grasp irreversibility and may think they
  caused it; "gone to sleep" and similar euphemisms confuse and frighten; children grieve
  through play. Children aged 7 to 15 treated a robot dog as a social being (Melson et al.
  2009). Sources: https://www.cruse.org.uk/?p=975 ;
  https://www.healthychildren.org/English/healthy-living/emotional-wellness/Building-Resilience/Pages/when-a-pet-dies-how-to-help-your-child-cope.aspx ;
  https://sesameworkshop.org/resources/how-children-grieve-and-how-to-help/ ;
  https://www.bps.org.uk/research-digest/what-do-children-make-robot-dogs
- **Anniversaries and holidays** (likely): grief intensity can return on dates and holidays;
  planning ahead helps. https://newsnetwork.mayoclinic.org/discussion/grief-coping-with-reminders-after-a-loss/
- **The surviving dog** (likely): 86% of 426 households reported behaviour changes in a
  surviving dog after a companion died. The game never shows Remy searching for or missing
  Loki. Uccheddu et al. 2022 (DOI 10.1038/s41598-022-05669-y).
- **What not to say** (likely): avoid phrases that shrink the loss, silver linings and
  euphemisms (WSU Veterinary Teaching Hospital, Tufts).
- **Support exists; the game is not treatment** (likely): Cornell Pet Loss Support Hotline,
  APLB chat rooms, Lap of Love groups. No study tests a playable simulation of a specific
  pet, so all guidance here is extrapolated.
- **Voice input may leave the device** (likely): Chrome's Web Speech API uses a server
  engine by default (see section 3 for the decision that keeps audio on the device).
- **Unsafe foods** (verified): the ASPCA list (chocolate, grapes, raisins, onion, garlic,
  chives, xylitol, macadamia nuts, alcohol, caffeine, avocado, yeast dough, raw bones).
  https://www.aspca.org/pet-care/aspca-poison-control/people-foods-avoid-feeding-your-pets

### 10.3 Reuse it named

The approved ethos (`old:game/docs/BFF-DESIGN.md`, now `docs/LOKI.md`); the dated approvals
in `old:BFF_STATE.md:28-50`; the synthetic cue generator (`old:game/src/bff/sound.ts`, with
its own volume control); the approved copy in `old:game/src/bff/companionPanel.ts` as the
tone reference; the Everyday or Tender model (`old:src/features/memory/MemoryDetails.tsx`)
for any future family-media feature; the prompt guard at
`old:functions/src/memory/ai.ts:42` as standing policy text for every generation prompt; the
mood vocabulary joyful, gentle, playful, cozy, mischievous, together
(`old:functions/src/memory/contracts.ts`) for briefing expressions; the hash-bound approval
record (`old:game/assets-source/loki/style-19/approval.json`) as the freeze-and-approve
process; the morph-restore safeguard in `old:game/src/bff/view/animation.ts` (with the
breathing rule changed); the deterministic behaviours in `old:game/src/bff/system.ts`.

### 10.4 Gaps and risks it recorded

- No charter covered a care, training and contest game (now `docs/LOKI.md`); no approved
  mood, trick or contest-result list; no tired, bored or sleep clips for Loki; no copy
  style guide or string check; no comfort settings; no cloud save, add-only merge,
  both-or-neither loading or offline caching; no pre-screen step; unknowns deliberately not
  looked up (dates, whether children will play, other family members' wishes, whether real
  recordings exist). Two of the most relevant sources are 2026 preprints.
- Risks: copying the template faithfully would breach the owner's own contract; one
  unscreened generated candidate could be the most painful moment of the project;
  inherited technical behaviours become emotional failures (breathing paused, Remy alone,
  half-blink or T-pose); second loss through a wiped save, a model or sound update or a
  hosting lapse; a missed voice match can look like him not answering to his name; family
  members grieve at different speeds; engineering language near his name; over-protection
  (sanding away his mischief would make him less himself); asking too many sensitive
  questions at once.

### 10.5 Decisions it raised, and where they landed

| Question | Recommendation | Landed |
|---|---|---|
| How the game treats his passing | Not at all, as in September; other options dormant | D17: unchanged |
| Needs that run down, or wants | Gentle session-only wants for both, contented floor | D18 |
| Which moods he may show | The short allowlist | `MOOD_IDS`; G1 asks which were especially him |
| How a non-win or slower learning looks | Honest placings, warm ending, steady and determined | G13, G9 (January) |
| How real photos and videos are used | Reference only, never animated or altered | D12 |
| What he sounds like | The soft synthetic sounds, own volume | D31 |
| Voice tricks with his name | Both dogs, never required, per person | D14; G9 |
| Which tricks were his | No "play dead" or "bang" for either dog | Guardrail 3; G9 |
| Dates or seasons | No real dates; outfits by hand | D20 keeps the seasonal default; manual choice wins |
| Who may meet him | Anyone may play; personal things family-only; no leaderboards | D2 private link; guardrail 7 |
| Children | Assume a child might | D15: adults and teens; child-safe |
| One-dog days | A simple choice, no explanation | G1 "who's home today" |
| Keepsakes | Photo mode and a hand-built scrapbook | G18 |
| How lifelike | The approved stylized look | Guardrail; G8, G17 |
| Who approves, and holding back drafts | The owner; flawed drafts held back | `docs/LOKI.md` section 10 |
| A support link, marking an ending | Open-ended; link only with a dedication | No dedication, so no link |

## 11. What research left open

**The completeness critic.** A critic of the decision tree (`design-tree-critic`) was still
running when the plan was handed over; its result is not in the journal. The plan's rule:
anything it finds that would change a decision is reported to the owner before it is acted
on.

**Not verified by any report** (each is a device check, a spike or a gate):

- Frame time, memory, heat and battery for both dogs on a phone (no figure has ever been
  recorded for these models; the first reading is an M0 step).
- Installed-iPhone Google sign-in (popup or redirect) and the cross-device save path.
- Meshy's quadruped auto-rig quality on these two meshes, its skeleton layout, and whether
  library clips read as these dogs (G5).
- The size of the optimised dogs (about 2 to 3 MB each is an estimate).
- Own-word voice accuracy for short, similar words, other family members' voices and
  background noise (G9 spike).
- iOS microphone behaviour in the installed app beyond the user reports cited; Safari's
  speech regression fix reaching a release.
- Licence and plan terms for the earlier project's generated music and effects, and the
  generation record of its nine park tracks (D31 reuses the Home Again tracks).
- Krea's per-generation prices (preflight quotes are free).
- Whether Firebase Hosting compresses `.glb` and `.wasm`, how it answers Range requests, and
  whether custom headers reach `/__/` responses.
- Babylon Lite's support for skinning and morph targets; Safari shipping VP9 alpha.

**Facts only the family can supply** (asked gently at the gates, never all at once): the
traits, habits and moods that were especially each dog, and anything to correct or leave out
(G1); favourite foods, toys and petting spots; real tricks and cue words (G9); whether a leash
belongs on walks (G10); which phones the family uses beyond the two acceptance devices; any
dates to keep quiet (never asked directly; see `docs/LOKI.md` section 12).
