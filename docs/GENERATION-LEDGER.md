# Generation ledger

Every paid generation is recorded here **before** it is submitted. Rules (D24, D29, D12):
existing balances only, never buy credits, one submission per item, no automatic retries,
download results at once. Inputs are renders of the 3D models or dogs-only frames and crops
from `references/` (never people, never voices); each input is listed with its SHA-256.
Anything showing a dog is pre-screened against the red-flag list in `docs/LOKI.md` before
it appears in a review gate. Newest entries first.

## Entry format

```
### YYYY-MM-DD: <batch name> (<gate id>)
- Tool / model:
- Purpose:
- Inputs: <file> sha256:<hash> (one line each)
- Quote: <credits> (balance before: <n>)
- Submitted: <task ids>
- Result: <output paths with sha256>; balance after: <n>
- Notes:
```

## Balances at the start (2026-12-15)

Meshy 5,040 credits · Krea 99,562 of 100,000 monthly units · Magnific 547,885 credits ·
Higgsfield 2,875 credits · Runway 1,238 credits.

## Entries

### 2026-12-15: Loki re-rig, posed upload 3/3: Meshy library clips, 13 actions (G5)
- Tool / model: Meshy MCP `animate_model`, one call per action (3 credits each) on rigging task 01a27a9c-164c-70a4-a98f-4347ea603a33
- Purpose: library motion on Loki's Meshy quadruped skeleton for the G5 comparison (D19, D23): the dog set, fox sit and stretch, fawn jump. Not requested: 1060 Cat-Sleep, 1188 Leopard-Lie Down, 1183 Leopard-Get Up and 1057 Cat-Sniff (their Remy results looked wrong). Denylist checked by scripts/assets/meshy/pipeline.mjs (no death, cower, howl, roar, pounce or attack action); action ids requested: 1095, 1096, 1097, 1098, 1099, 1104, 1105, 1106, 1107, 1108, 1149, 1147, 1115
- Inputs: Meshy rigging task 01a27a9c-164c-70a4-a98f-4347ea603a33 (from assets-source/meshy/loki/upload-a-stance/static.glb sha256:8de01e80bdb73bf97465bb41445ca9c8b52ec5ad2ff6e89db01ab8d0ac33de76)
- Quote: 39 (13 x 3) (balance before: 4,946)
- Submitted:
  - 1095 Dog-Petted While Sitting: request_id 28918dc9-d82b-4cc0-9894-558dd8d62028
  - 1096 Dog-Eat: request_id a79687ec-dfa5-4899-bfb9-14143c61edd1
  - 1097 Dog-Idle01: request_id 5098e980-ab8d-4413-af10-faf6a826a84e
  - 1098 Dog-Petted While Standing: request_id 0e9cafb4-ab4e-449d-a528-5b4f15286911
  - 1099 Dog-Idle02: request_id 33dd9401-cfce-4f12-8cf4-79b8a9680cb1
  - 1104 Dog-Idle03: request_id b702aba8-b328-4efd-ada8-33a13047c3e3
  - 1105 Dog-Idle04: request_id aa1a3fa4-2bce-44e7-8532-1162cc12ca00
  - 1106 Dog-Run: request_id c1af8fbb-4a07-44d7-841f-fc4df5a1fe64
  - 1107 Dog-Walk: request_id 064e96c3-fce6-44e1-a0c3-508a91795636
  - 1108 Dog-Wag Tail: request_id dd6f5deb-3900-444b-b615-e57d00be8d07
  - 1149 Fox-Sit: request_id 67678bb4-e8b9-41df-858a-cbb5aae617af
  - 1147 Fox-Stretch: request_id 5f183a7a-8230-4efd-bd60-1b65c071508b
  - 1115 Fawn-Jump: request_id c025dcbb-fba6-4dc8-b458-ba3e2b9a0aaa
- Result: 13 of 13 SUCCEEDED and downloaded at once (each on the 34-joint skin and the 26,552-triangle mesh of the rig):
  - 1095 → task 01a27a9f-80cc-7206-8259-a872220f0e98: assets-source/meshy/loki/clips/1095-petted-while-sitting.glb sha256:11556633e57564847c58209adcca032c968c9259227f82e4a5912c4b19297988 (4,519,240 bytes)
  - 1096 → task 01a27a9f-8371-727a-8f8b-4ca0bb3805b8: assets-source/meshy/loki/clips/1096-eat.glb sha256:365ff53a6e839c071149eeba7221b3103cdaf3696226c416a1af52098280c4a5 (4,437,432 bytes)
  - 1097 → task 01a27a9f-855b-72ec-a5d6-e326cebf1d0a: assets-source/meshy/loki/clips/1097-idle01.glb sha256:e114add06872735490838133d342ca4092b3f57e7288462e31cf5e8cc8d38779 (4,399,128 bytes)
  - 1098 → task 01a27a9f-86ec-7668-a793-e6931fe2620d: assets-source/meshy/loki/clips/1098-petted-while-standing.glb sha256:5f9bcd8345d4d194cd4f90e3379b907c982cac17576545969a0f311eecdb69e7 (4,519,280 bytes)
  - 1099 → task 01a27a9f-88b5-75e0-bf30-27d5ff7fb54c: assets-source/meshy/loki/clips/1099-idle02.glb sha256:7531e7082af6fd635b7386047f124797ff97421fb5a1abce66eaea62f599c6b6 (4,508,420 bytes)
  - 1104 → task 01a27a9f-8a9b-768d-b2d8-6439eab5c166: assets-source/meshy/loki/clips/1104-idle03.glb sha256:c3b975b94e7154b6d1cc88246ac72edbee81611767603a253d5d4c1a9bead085 (4,352,768 bytes)
  - 1105 → task 01a27a9f-8c62-7192-be1e-e8ed2c3fe1d5: assets-source/meshy/loki/clips/1105-idle04.glb sha256:9f10be257706a9f3fc2c0e373b74eb57543e2dccbb7909e943bae650405a9b98 (4,530,152 bytes)
  - 1106 → task 01a27a9f-b27b-7356-9d97-ea15fe129c67: assets-source/meshy/loki/clips/1106-run.glb sha256:4739ad2bc7adbd4f5e681bec48fcbad21fa3253ac5c9661b972934fde905950f (4,313,088 bytes)
  - 1107 → task 01a27a9f-b463-76d6-8de3-4ae878af96f6: assets-source/meshy/loki/clips/1107-walk.glb sha256:c133f13275bffadcd817f263ce991dad358e9d6960457fe685a82e308d9e2960 (4,322,660 bytes) (binary chunk identical to rig/walking.glb, as for Remy)
  - 1108 → task 01a27a9f-b60e-701a-af43-9ee1e589b8fe: assets-source/meshy/loki/clips/1108-wag-tail.glb sha256:7c082bb94b14a8e0fdfcf85664cba95b0f99532de772aa7db4741d723957a60b (4,352,764 bytes)
  - 1149 → task 01a27a9f-b7ae-70ec-822a-0a2fc36d435e: assets-source/meshy/loki/clips/1149-fox-sit.glb sha256:c3d683dc16b1638740bf975f1bdd321ad5fc6edfbe1170ed9250511b527a9649 (4,355,376 bytes)
  - 1147 → task 01a27a9f-b941-72e0-97d9-a8659ff3a3cb: assets-source/meshy/loki/clips/1147-fox-stretch.glb sha256:09b285bd6df1ad2d26511c3b456e406570bf87d266735f264d33f67a7380276c (4,451,084 bytes)
  - 1115 → task 01a27a9f-bb16-7211-ba78-b890f3415a0b: assets-source/meshy/loki/clips/1115-fawn-jump.glb sha256:20e664ac8b1037df9749a11280164fd5a7d55859369e362a9bbf3d6d2a1e3287 (4,329,468 bytes)
  - not screened for review yet: a first look on Meshy's own throwaway mesh (grey, outside artifacts/g5) shows the A-stance carried into every clip, as expected until stage 2 moves the joints back; nothing from these clips is in artifacts/g5
  - balance after: 4,907 (39 spent on this batch; 55 in total for the posed route: texture 10, check 1, rig 5, clips 39)
- Notes: each clip is downloaded at once to assets-source/meshy/loki/clips/<actionId>-<slug>.glb

### 2026-12-15: Loki re-rig, posed upload 2/3: rig check + quadruped rig (G5)
- Tool / model: Meshy MCP `check_rigging` (request_id 225dff9d-5f87-40f6-bb55-e0ff8c1b2670), then, only if it reports a riggable quadruped, `rig_model` with animation_type quadruped (request_id 5d47e45b-ecf3-47aa-94bd-b80795a749f4, planned for Loki's rig earlier and never submitted). height_meters 0.364226: the A-stance upload stands 0.364226 m tall (the angled legs reach 10.8 mm less high than at rest), so this keeps Meshy at the upload's own scale, as with Remy; his standing height of 0.375 m would scale the rig 2.96% up if Meshy fits the model to the given height
- Purpose: fit Meshy's quadruped skeleton and skin weights to Loki's A-stance shape (D19, D22); rig_model also returns walking and running clips
- Inputs: Meshy retexture task 01a27a9a-bb44-74c6-9cdb-0eb263e64df6 (made from assets-source/meshy/loki/upload-a-stance/static.glb sha256:8de01e80bdb73bf97465bb41445ca9c8b52ec5ad2ff6e89db01ab8d0ac33de76)
- Quote: 6 (check 1 + rig 5) (balance before: 4,952)
- Submitted: rig-check task 01a27a9b-cdeb-70b4-be84-c44714c9c432 (riggable, animatable, quadruped); rigging task 01a27a9c-164c-70a4-a98f-4347ea603a33
- Result: rig check SUCCEEDED (riggable true, animatable true, animation_type quadruped, no reasons): the A-stance cleared the limbs_not_separated refusal. Rig SUCCEEDED: Meshy quadruped skeleton 'smartrig_v1_raw' (species creature_gou) but with 34 joints, not Remy's 56: no jaw, no ear bones (head_01 to head_14), tail1 and tail4 only, neck1/neck_01/neck_03, spine_02/spine_03/spine_04, five bones per fore leg and six per hind leg. Same 26,552-triangle mesh, feet at y 0, meshy_delivery_scale 0.99999953 (Meshy fits the model to height_meters: 0.375 would have scaled him up 2.96%), shifted [-0.010326, 0, +0.001170] m in glTF against the upload. Downloaded:
  - assets-source/meshy/loki/rig/rigged-character.glb sha256:6108fafea6895a81cf7d32119e19cd97125c0a4f2836ea7fe12e0c019e38610a (4,264,748 bytes)
  - assets-source/meshy/loki/rig/walking.glb sha256:30d20deabc02a4710c65e23ac242528a34d24c63dfb2e3b367ffdcc0e1f5469e (4,322,660 bytes)
  - running: the GLB link failed three times with "the Meshy service is temporarily unavailable" (as for Remy); the FBX of the same result was saved instead: assets-source/meshy/loki/rig/running-fbx.zip sha256:df94db6c24f5800f61e770c427bc80777bd168dc4c47432d6c55f8bddf3ddeb4 (9,254,247 bytes) (FBX + PNG texture)
  - balance after: 4,946 (spent 6, as quoted; 16 so far for the posed route)
- Notes: the character, walking and running GLBs are downloaded at once to assets-source/meshy/loki/rig/

### 2026-12-15: Loki re-rig, posed upload 1/3: A-stance upload + throwaway texture (G5)
- Tool / model: Meshy MCP `create_upload` (model, glb; free), then `texture_model` (ai_model meshy-7, texture_resolution 2k, enable_pbr false), request_id 454f2dbe-3f51-4f79-be7a-fc3355b0abcb
- Purpose: second route to Meshy's quadruped rig for Loki after the rig check refused the bind-pose upload (limbs_not_separated, task 01a27a2e-c4e9-7359-b2f9-a0bfe982ea9f). His own rig is posed in a gentle A-stance (each leg turned 14° outward and 10° fore or aft about its top joint, paws kept flat; head, body and tail at rest) so his long coat no longer hides the legs from the front and back. The texture is throwaway: only the skeleton, weights and clips are kept. The approved mesh, painted fur and eyes, eyelid morphs and sweater stay untouched; the pose and its inverse are recorded for stage 2.
- Inputs: assets-source/meshy/loki/upload-a-stance/static.glb sha256:8de01e80bdb73bf97465bb41445ca9c8b52ec5ad2ff6e89db01ab8d0ac33de76 (6,445,092 bytes; natural coat only, no sweater, no lids, no armature, no morphs), baked by scripts/assets/meshy/bake_static.py --pose a-stance from loki-elastic-sprint.glb sha256:0f8a95a9fa8cce24ab09bda12d01388737cf52d1d758c248081b5d8494fa97aa, rotated 149.3311° about +Y so the body faces +Z, lowered 10.77 mm so the paws stand on y = 0; pose, skinning matrices and transform in assets-source/meshy/loki/upload-a-stance/bake-transform.json. Uploaded as upload_id 01a27a9a591773a799bc9f97faefe1dc.glb
- Quote: 10 (balance before: 4,962)
- Submitted: retexture task 01a27a9a-bb44-74c6-9cdb-0eb263e64df6 (upload_id 01a27a9a591773a799bc9f97faefe1dc.glb)
- Result: SUCCEEDED (get_task: riggable true). 26,552 triangles / 21,903 vertices (the same counts as Meshy made of the bind-pose upload: seam vertices welded, 17 faces dropped). Meshy re-centred the bounding box on the origin, offset +[-0.010326, -0.182113, 0.001170] m in glTF, scale kept (0.2665 x 0.3642 x 0.4830 m). Downloaded assets-source/meshy/loki/textured/retexture-01a27a9a-bb44.glb sha256:c24d56df4d40db2bd76e97cbc44aa5a2369b9907947b5273636d0f6577b1b526 (3,732,132 bytes); balance after: 4,952 (spent 10, as quoted)
- Notes: texture prompt "A small white Maltese dog standing on all four legs: soft fluffy white fur over the whole body, round dark eyes, black nose, natural colours." No photos uploaded.

### 2026-12-15: Loki mark refine, local cleanup (G6b, no cost)
- Tool / model: none (sharp, local)
- Purpose: the two Higgsfield refinements were held back by the pre-screen only for grey haze in
  their transparent backgrounds. Pixels with alpha below 100 were cleared so the owner can compare
  them in G6b. No generation, no upload.
- Inputs: `gates/g6-brand/refine/held-back/refine-higgsfield-1.png`, `refine-higgsfield-2.png`
- Result: `gates/g6-brand/refine/refine-higgsfield-1-clean.png`, `refine-higgsfield-2-clean.png`;
  a faint grey blur above the outline of the first remains and is removed in the final file if chosen.

### 2026-12-15: Loki mark refine, Krea batch R2 (G6)
- Tool / model: Krea `google/nano-banana-3` (1:1, 2K, background opaque, thinking high), masked
  edit with the same mask as batch R x2
- Purpose: corrected resubmission of Krea batch R, which the provider rejected unbilled because
  masked edits refuse an RGBA base. The base is now the chosen mark flattened onto flat chroma green
  (#00B140, RGB, no alpha); the prompt is the batch R prompt with "the transparent background"
  replaced by "the plain flat green background, which also fills any area the ears no longer
  cover". Transparency is recovered locally afterwards with sharp (no cost, green-difference key,
  `gates/g6-brand/refine/key-green.mjs`), raw service output kept beside it. refine-krea-1 gentle ear change,
  refine-krea-2 stronger ear change. Outputs `gates/g6-brand/refine/refine-krea-1..2.png`
- Inputs:
  - `gates/g6-brand/refine/inputs/krea-edit-base-on-green.png` sha256:6df63df090597af24437d902a3438ae4de90302108d4452c1c8a8e86b9bc54b2
    (image to edit: `gates/g6-brand/candidates/loki-mark-krea-3.png` sha256:c6dcd7ff086e70d1da2aaca2393fc88d0c7c08d69b7003b56e778c8aba6e375e
    flattened on #00B140 with sharp)
  - `gates/g6-brand/refine/inputs/krea-edit-mask.png` sha256:3e90f35056f8fea8f1215b409235b810176d2f038b993ddcebc6b3631eacba53
- Quote: 74.67 compute units (37.33 each, exact preflight) (balance before: 99,048.91)
- Submitted: refine-krea-1 10fdc647-69cb-4430-858f-d193a7bc2c47 (gentle ears);
  refine-krea-2 6d7ad306-6e84-462f-a86a-e2374e77a54b (stronger ears)
- Result: both completed, 2048x2048 RGB on green, downloaded at once:
  `refine/raw/refine-krea-1-raw-on-green.png` sha256:28329d7d5eed43bbecb5ce4878bbeaf7354175b52a8f8302d7cbf2804f77481c;
  `refine/raw/refine-krea-2-raw-on-green.png` sha256:466c66974fe3f359c8f4eee5f4f5a7d3074884e30f7f778ac585eb6fc5662858.
  Keyed to RGBA: `refine/refine-krea-1.png` sha256:4b6f5cd178cddbaf8164aada95d16613f8d36f336feda738c4cffb639cd35035;
  `refine/refine-krea-2.png` sha256:f54f13be9bbd5eade9fac654c4c4cf4119d9793da5be88698a8206a0165ecd89
  (key check: the same key run on the green base gives back the original alpha within 0.75/255 on
  average). The mask held: outside it the result differs from the edit base by 0.24/255 on average.
  Balance after: 98,920.69 (spent 128.22 against the 74.67 quote, about 64.11 each; the "exact"
  preflight did not cover the full cost of a masked edit with thinking high). Pre-screen
  (LOKI.md 8.3, 8.10): both pass
- Notes: no names in the prompts.

### 2026-12-15: Loki mark refine, Magnific batch R (G6)
- Tool / model: Magnific `images_generate`, mode `imagen-nano-banana-3` (Magnific's top-ranked
  edit and reference model; 1:1, 2k, transparentBackground, thinkingLevel high), unmasked edit
  with the chosen mark as the only reference x2
- Purpose: owner-requested correction of the chosen mark `loki-mark-krea-3.png`: symmetrical
  muzzle and nose; ears slightly longer, narrower, less round and flatter against the head like
  Maltese drop ears; nothing else changed. refine-magnific-1 gentle ear change, refine-magnific-2
  stronger ear change. Outputs `gates/g6-brand/refine/refine-magnific-1..2.png`
- Inputs (Magnific creation vQVko07a47, uploaded hidden from the library as `mark-base.png`):
  - `gates/g6-brand/candidates/loki-mark-krea-3.png` sha256:c6dcd7ff086e70d1da2aaca2393fc88d0c7c08d69b7003b56e778c8aba6e375e
- Quote: 130 credits (65 each, exact, `simulate_cost`) (balance before: 547,690)
- Submitted: refine-magnific-1 creation JNKAU2EOq4 (gentle ears); refine-magnific-2 creation
  SyH3sZGUb8 (stronger ears)
- Result: both completed, 2048x2048 RGBA (downloads registered with `creations_register_download`):
  `refine/refine-magnific-1.png` sha256:4d6113db2709575a10da08b32bce94be525b57b8cd7c790069a52c90b069371f;
  `refine/refine-magnific-2.png` sha256:b0ad5d516cc7caa15c89eeabe18531513bb905f6f790a5bee2f2307a7447d2c0;
  balance after: 547,560 (spent 130, as quoted). Pre-screen (LOKI.md 8.3, 8.10): both pass
- Notes: prompts in `gates/g6-brand/refine/RAW-INDEX.json`; no names in the prompts. Relax mode
  does not apply through the MCP; every call spends credits.

### 2026-12-15: Loki mark refine, Higgsfield batch R (G6)
- Tool / model: Higgsfield `gpt_image_2_6` (the model family that drew the chosen mark; 1:1, 2k,
  quality high, background transparent, credits not unlim), unmasked edit with the chosen mark as
  the only image reference x2
- Purpose: same correction as Magnific batch R. refine-higgsfield-1 gentle ear change,
  refine-higgsfield-2 stronger ear change. Outputs `gates/g6-brand/refine/refine-higgsfield-1..2.png`
- Inputs (media id b0dbbbad-96bc-4692-a083-619c8e4362b5, uploaded as `mark-base.png`):
  - `gates/g6-brand/candidates/loki-mark-krea-3.png` sha256:c6dcd7ff086e70d1da2aaca2393fc88d0c7c08d69b7003b56e778c8aba6e375e
- Quote: 4 credits (2 each, exact; quote refs quote:ICui2ii60lorEeBGKJ6k0A,
  quote:lKrKjSop5l1W51mtrLdzhA) (balance before: 2,869)
- Submitted: refine-higgsfield-1 811c0c70-a18f-4743-a24c-352ede5b4493 (gentle ears);
  refine-higgsfield-2 0d7c2d5b-5690-41f1-beab-cc1a8c23910c (stronger ears)
- Result: both completed, 2048x2048 RGBA:
  `refine/refine-higgsfield-1.png` sha256:e36f8961db7d79e5eda95e6fcfe80a4700ca397adfc001c990daae694ebf0981;
  `refine/refine-higgsfield-2.png` sha256:6bfbfe221bbc1476e156c2eba4ed67a63e3590953d4bf92a70d1dd9d75a428de;
  balance after: 2,865 (spent 4, as quoted). Pre-screen (LOKI.md 8.3, 8.10): both pass with a note:
  faint alpha haze off the subject (mean alpha 4.7 and 3.1 out of 255, against 0.06 on the base)
  shows as grey smudges round the outline on light grounds and a faint ring in higgsfield-2; clamp
  low alpha before any use
- Notes: no names in the prompts.

### 2026-12-15: Loki mark refine, Krea batch R (G6)
- Tool / model: Krea `google/nano-banana-3` (1:1, 2K, background transparent, thinking high),
  masked edit: only the white area of the mask (muzzle ellipse along the face tilt, both ears and
  the background just outside and below them) may change; eyes, fringe, crown and chest are outside
  the mask x2
- Purpose: same correction as Magnific batch R. refine-krea-1 gentle ear change, refine-krea-2
  stronger ear change. Outputs `gates/g6-brand/refine/refine-krea-1..2.png`
- Inputs:
  - `gates/g6-brand/candidates/loki-mark-krea-3.png` sha256:c6dcd7ff086e70d1da2aaca2393fc88d0c7c08d69b7003b56e778c8aba6e375e
    (image to edit)
  - `gates/g6-brand/refine/inputs/krea-edit-mask.png` sha256:3e90f35056f8fea8f1215b409235b810176d2f038b993ddcebc6b3631eacba53
    (2048 px black-and-white mask drawn with sharp, white = may change)
- Quote: 74.67 compute units (37.33 each, exact preflight) (balance before: 99,048.91)
- Submitted: refine-krea-1 811516ea-a09c-4ebf-8664-98cd354de5e1 (gentle ears);
  refine-krea-2 a0b24409-96e2-4fb5-9cd1-64bb130f2088 (stronger ears)
- Result: both rejected by the provider within 10 s, no image: "Transparent (RGBA) base images are
  not supported for masked editing." Not charged: balance after 99,048.91 (unchanged). Replaced by
  Krea batch R2 (one corrected submission per item, see above), not an automatic retry
- Notes: no names in the prompts.

### 2026-12-15: Paired app icon, Magnific batch B (G6)
- Tool / model: Magnific `images_generate`, mode `imagen-nano-banana-3` (1:1, 2k, opaque,
  thinkingLevel high) x1
- Purpose: G6 app-icon candidate, same prompt as Krea batch B. Output
  `gates/g6-brand/candidates/pair-icon-magnific-1.png`
- Inputs (Magnific creations rgaOHF4xtc and 9ZjW3nyNYZ, hidden from the library):
  - `gates/g6-brand/inputs/style-ref-mark-on-mineral.png` sha256:223c175f562e4011c05358fc7189b1564b86c86b7a85d27fc025e290626d6803
  - `gates/g6-brand/inputs/loki-mark-ref-krea-1-on-mineral.png` sha256:534b5e0517e41122fb00ed9adf994b54157ec2861c8cd4c2b38b03ce142855a1
- Quote: 65 credits (exact, `simulate_cost`) (balance before: 547,755)
- Submitted: pair-icon-magnific-1 creation SyH3O26Ub8
- Result: completed, 2048x2048 JPEG (no PNG original offered; download registered):
  `pair-icon-magnific-1.jpg` sha256:708922cf999d8da20508fd70b7224e803feb5b6cb2bbea0472a780ab0c258991
  (original bytes) and lossless PNG re-encode `pair-icon-magnific-1.png`
  sha256:301017ba531c0ca3c5312d481e228a28a29d4347c4b3e6ca2e590b6ce374af4b; balance after: 547,690
  (spent 65, as quoted). Pre-screen: pass
- Notes: no names in the prompt.

### 2026-12-15: Paired app icon, Higgsfield batch B (G6)
- Tool / model: Higgsfield `gpt_image_2_6` (1:1, 2k, quality high, background opaque, credits) x1
- Purpose: G6 app-icon candidate, same prompt as Krea batch B. Output
  `gates/g6-brand/candidates/pair-icon-higgsfield-1.png`
- Inputs (media ids a28e97d4-73f2-4deb-b3f6-e8ca933191cf, bde14f6f-295b-4eaf-9a59-92dcaae6d39e):
  - `gates/g6-brand/inputs/style-ref-mark-on-mineral.png` sha256:223c175f562e4011c05358fc7189b1564b86c86b7a85d27fc025e290626d6803
  - `gates/g6-brand/inputs/loki-mark-ref-krea-1-on-mineral.png` sha256:534b5e0517e41122fb00ed9adf994b54157ec2861c8cd4c2b38b03ce142855a1
- Quote: 2 credits (exact; quote ref quote:Xi5fb3oHp9SIIXkb5nYjPA) (balance before: 2,871)
- Submitted: pair-icon-higgsfield-1 a2662920-83b0-4cf9-aef1-04697c105f66
- Result: completed, 2048x2048 opaque: `pair-icon-higgsfield-1.png`
  sha256:6a2dfdc1c1374ec346c654dab1daff6f22220e7a8de55a820d2997fc9f048be7; balance after: 2,869
  (spent 2, as quoted). Pre-screen: pass
- Notes: no names in the prompt.

### 2026-12-15: Paired app icon, Krea batch B (G6)
- Tool / model: Krea; `google/nano-banana-3` (1:1, 2K, background opaque, thinking high) x1;
  `openai/gpt-image-2.6-flare` (1:1, 2K, quality high, background opaque) x1
- Purpose: G6 app-icon candidates: both busts in the flat mark style, the poodle slightly taller
  on the left, the white dog on the right, on a full-bleed #BBCCCC square, readable at 48 px, no
  text. Outputs `gates/g6-brand/candidates/pair-icon-krea-1..2.png`
- Inputs:
  - `gates/g6-brand/inputs/style-ref-mark-on-mineral.png` sha256:223c175f562e4011c05358fc7189b1564b86c86b7a85d27fc025e290626d6803
    (Remy's approved mark, as in batch A)
  - `gates/g6-brand/inputs/loki-mark-ref-krea-1-on-mineral.png` sha256:534b5e0517e41122fb00ed9adf994b54157ec2861c8cd4c2b38b03ce142855a1
    (best Loki-mark candidate `loki-mark-krea-1.png` sha256:0ba76661fbe11517544cf56d5d5d152ae470ac8948ad28684c91456d3737ab75
    flattened on #BBCCCC, 1024 px)
- Quote: 164.56 compute units (nano-banana-3 37.33, exact; gpt-image-2.6-flare 127.22, estimated)
  (balance before: 99,207.06)
- Submitted: pair-icon-krea-1 1e321d7a-0dff-48a9-b219-cd04a311cba9 (nano-banana-3);
  pair-icon-krea-2 2edcbbb5-5e32-4e4b-a88c-2ae0ea4f14db (gpt-image-2.6-flare)
- Result: both completed, 2048x2048 opaque:
  `pair-icon-krea-1.png` sha256:9813eea5603a6db37e284e708160a08a24908d1ed7eb5cd6d60d83812de761c4;
  `pair-icon-krea-2.png` sha256:7e4e8a38f127fd4c5e06ffe11d0bb5db03ffc02586a5f54d3eb26f3d7e2c949d;
  balance after: 99,048.91 (batch spent 158.15; gpt-image ran about 120.8 against the 127.22 estimate).
  Pre-screen (LOKI.md 8.3, 8.10, 8.12): both pass
- Notes: prompt in `gates/g6-brand/candidates/RAW-INDEX.json`; no names in the prompt.

### 2026-12-15: Loki identity mark, Magnific batch A (G6)
- Tool / model: Magnific `images_generate`, mode `imagen-nano-banana-3` (Magnific's top-ranked
  reference-guided model; 1:1, 2k, transparentBackground, thinkingLevel high) x2
- Purpose: G6 identity-mark candidates, same prompts as Krea batch A (closed smile; soft open
  smile). Outputs `gates/g6-brand/candidates/loki-mark-magnific-1..2.png`
- Inputs: the same four files as Krea batch A, uploaded through `creations_request_upload` +
  `creations_finalize_upload` (hidden from the library):
  - `gates/g6-brand/inputs/style-ref-mark-on-mineral.png` sha256:223c175f562e4011c05358fc7189b1564b86c86b7a85d27fc025e290626d6803
  - `gates/g6-brand/inputs/likeness-ref-face.png` sha256:d3c917a5d5038c25373a6157e964ef1eb9fe849f6efdef1722eeeb0e82a861b3
  - `gates/g6-brand/inputs/likeness-ref-front.png` sha256:40f28272772b75ba76c1d55ee27a185d21c32fb1155f3e3552c777c325d85667
  - `gates/g6-brand/inputs/likeness-ref-standing.png` sha256:b52736626d46fff30857468fd401b10091920d9e9cff81459b89df7365b92fca
- Quote: 130 credits (65 each, exact, `simulate_cost`) (balance before: 547,885)
- Submitted: magnific-1 creation bxISuiA5Y2 (closed smile); magnific-2 creation jUCPKWjLD0 (open smile)
- Result: both completed, 2048x2048 RGBA (downloads registered with `creations_register_download`):
  `loki-mark-magnific-1.png` sha256:950d26ae4b9e9be726136f351353b99247e20c7d745ea837483e82793a3e2be1;
  `loki-mark-magnific-2.png` sha256:79e81f17fa7ac0ef36efccf1957a6f676ea6aa85c79710799fc124077c9bdf25;
  balance after: 547,755 (spent 130, as quoted). Pre-screen (LOKI.md 8.3, 8.10): both pass;
  magnific-2 is the only mark of the eight with the mirrored tilt (turned toward the left)
- Notes: renders only, no owner photos. Relax mode does not apply through the MCP; every call spends credits.

### 2026-12-15: Loki identity mark, Higgsfield batch A (G6)
- Tool / model: Higgsfield `gpt_image_2_6` (1:1, 2k, quality high, background transparent, credits
  not unlim) x2
- Purpose: G6 identity-mark candidates, same prompts as Krea batch A (closed smile; soft open
  smile). Outputs `gates/g6-brand/candidates/loki-mark-higgsfield-1..2.png`
- Inputs: the same four files as Krea batch A, uploaded through `media_upload` (media ids
  a28e97d4-73f2-4deb-b3f6-e8ca933191cf, f64e7d4b-ca9d-486e-91ae-ea6a408c76ba,
  78b6dece-acc5-4f57-8136-3af2ba5a4bbb, 0792ad48-a2f5-4809-9b2b-651b1134a412):
  - `gates/g6-brand/inputs/style-ref-mark-on-mineral.png` sha256:223c175f562e4011c05358fc7189b1564b86c86b7a85d27fc025e290626d6803
  - `gates/g6-brand/inputs/likeness-ref-face.png` sha256:d3c917a5d5038c25373a6157e964ef1eb9fe849f6efdef1722eeeb0e82a861b3
  - `gates/g6-brand/inputs/likeness-ref-front.png` sha256:40f28272772b75ba76c1d55ee27a185d21c32fb1155f3e3552c777c325d85667
  - `gates/g6-brand/inputs/likeness-ref-standing.png` sha256:b52736626d46fff30857468fd401b10091920d9e9cff81459b89df7365b92fca
- Quote: 4 credits (2 each, exact; quote refs quote:WzudnKJlY8j327BPECXjYA, quote:hqYpg9SX8FpILpe5lpzE7w)
  (balance before: 2,875)
- Submitted: higgsfield-1 1990857a-ea25-45f4-88b6-e727ef771096 (closed smile);
  higgsfield-2 6b4150bd-792f-4908-8a1b-136b23b99b8e (open smile)
- Result: both completed, 2048x2048 RGBA:
  `loki-mark-higgsfield-1.png` sha256:5aa267ca0208be55604eacd984ff52739c7b8b64c2044c5233852c6bd3aba695;
  `loki-mark-higgsfield-2.png` sha256:8b398a548f9577f149262d85711db73712708c513a2118813eb5707ce4af4c73;
  balance after: 2,871 (spent 4, as quoted)
- Notes: renders only, no owner photos. Pre-screen (LOKI.md 8.3, 8.10): both pass. Subject alpha
  tops out at 254 (visually opaque; clamp if adopted).

### 2026-12-15: Remy Meshy library clips, 17 actions (G5)
- Tool / model: Meshy MCP `animate_model`, one call per action (3 credits each) on rigging task 01a27a2f-8d02-72ed-8bdf-7d5833d456cb
- Purpose: library motion on the Meshy quadruped skeleton for the G5 comparison (D19, D23): the dog set first, then fox sit and stretch, cat sleep, leopard lie down and get up, fawn jump, cat sniff. Denylist checked by scripts/assets/meshy/pipeline.mjs (no death, cower, howl, roar, pounce or attack action)
- Inputs: Meshy rigging task 01a27a2f-8d02-72ed-8bdf-7d5833d456cb (from assets-source/meshy/remy/upload/static.glb sha256:2b1cb91ab00a2a156876f261f621744543e6b63a836efea153d8f24c8cabf1dc)
- Quote: 51 (17 x 3) (balance before: 5,013)
- Submitted:
  - 1095 Dog-Petted While Sitting: request_id 97400da8-2ca1-456a-95e9-f12063f039a5 → task 01a27a31-204e-74d6-92ac-125f07bd8dfd
  - 1096 Dog-Eat: request_id 5fc2faaa-4467-4f40-973c-c8a08e6642cc → task 01a27a31-2379-7177-9b54-0327434c4a0d
  - 1097 Dog-Idle01: request_id 5ff7d988-7723-468c-b656-e657c31e7411 → task 01a27a31-258c-76b1-9be9-dffbb746b060
  - 1098 Dog-Petted While Standing: request_id 6ffb6c83-346c-452a-beee-50f1de2df95b → task 01a27a31-27ab-7029-ba84-9b05faf4565a
  - 1099 Dog-Idle02: request_id 6e90b120-22fb-492b-abf2-0bdbda8cbc95 → task 01a27a31-2962-711d-89af-b294c019d809
  - 1104 Dog-Idle03: request_id a1aafdd6-9fe6-4977-b59f-b27d887f70bb → task 01a27a31-2b57-7409-8c2a-14d3312fe904
  - 1105 Dog-Idle04: request_id 8c008255-0dcc-4c22-b0c5-565a062c85e9 → task 01a27a31-2de6-72a3-b802-cf30d52d3e21
  - 1106 Dog-Run: request_id fc99c6a9-74bf-4b00-bc9c-ed84eb1675ea → task 01a27a31-2fca-74bd-917e-24493ba09484
  - 1107 Dog-Walk: request_id 3f7d0a6d-8d1b-44de-b780-576da9c97fce → task 01a27a31-3188-77a6-9e3b-eac7263f6fc3
  - 1108 Dog-Wag Tail: request_id 622b01df-b300-459b-92bb-d01095d5dc50 → task 01a27a31-741f-77b5-88f9-7c818aed0162
  - 1149 Fox-Sit: request_id 8a93bfec-d2d7-4e8b-bd63-d84372b308ad → task 01a27a31-7609-711e-ab18-1d3ca827016e
  - 1147 Fox-Stretch: request_id a94a5d02-a61c-4c7b-b110-14835f02ab00 → task 01a27a31-77c3-71c3-92da-d3ef96aaa17b
  - 1060 Cat-Sleep: request_id c4264953-65e5-4b68-86ec-173fdb3eee1b → task 01a27a31-79a4-7489-94c5-128b4f033e04
  - 1188 Leopard-Lie Down: request_id 63b4566f-eab0-4299-993e-6b5d87f9d1ee → task 01a27a31-7bc0-75d2-9bf2-9f6be243b9a9
  - 1183 Leopard-Get Up from Lying Down: request_id ece1fddc-81ef-4c9d-b564-57492ab33a0e → task 01a27a31-7d80-728e-bed4-26f6e2a65714
  - 1115 Fawn-Jump: request_id acbb2828-23ad-44cd-b67f-5ae93d6e0c5a → task 01a27a31-7f30-743a-b299-715dc2b848a7
  - 1057 Cat-Sniff with Head Down: request_id f0567cb8-8e74-42d9-8a5c-58e32a5eccf7 → task 01a27a31-8107-71f5-9aab-d3831b48edab
- Result: 17 of 17 SUCCEEDED and downloaded at once:
  - assets-source/meshy/remy/clips/1095-petted-while-sitting.glb sha256:431c85321c7e2ce339dc7878ab28981a9d969b3486c42aaf6fb578ef9add49f3 (8,701,152 bytes)
  - assets-source/meshy/remy/clips/1096-eat.glb sha256:5ded1bf8fb460af823b3fc05424a2f803475fd265940e0cc306fdb83ca2f6cac (8,566,596 bytes)
  - assets-source/meshy/remy/clips/1097-idle01.glb sha256:6ed960f3ac66cc63b5b2908a6e3c2ce297e7a4b1d57f095e28489a9aea5803d1 (8,503,500 bytes)
  - assets-source/meshy/remy/clips/1098-petted-while-standing.glb sha256:ef0222e3e9220cfd87675a64ac128b27b326aabe6c8ef6230a86f11587347800 (8,701,220 bytes)
  - assets-source/meshy/remy/clips/1099-idle02.glb sha256:6e0888b9e87b4f30e5c44fd1e06a53ac16ff8cb91e826f67c0896ac8a7de7b02 (8,683,276 bytes)
  - assets-source/meshy/remy/clips/1104-idle03.glb sha256:4e99595ce39b47982a107bb8607628ff5733a46b0089cbc50d9c5dc1f1e3dc0b (8,427,124 bytes)
  - assets-source/meshy/remy/clips/1105-idle04.glb sha256:d69730a2d6f34e9ddab3783ed9f155a02c2d671f5846d7a81ffe5939426c497a (8,719,128 bytes)
  - assets-source/meshy/remy/clips/1106-run.glb sha256:baf5e2610d37e245923f9f3e9f7181465858d7871c6e99cebe11833d01dbcbe4 (8,361,996 bytes)
  - assets-source/meshy/remy/clips/1107-walk.glb sha256:c40e8c1c534036778566ca8588bc28593830d74ec1fabee99e25482f82cdfb68 (8,377,796 bytes)
  - assets-source/meshy/remy/clips/1108-wag-tail.glb sha256:c60480a2414e2a3844c7971807c3ec5e7e8319265dd48ecc955829ba78aaf1cc (8,427,172 bytes)
  - assets-source/meshy/remy/clips/1149-fox-sit.glb sha256:6bb9364d5589675048af7584db9668e232e03d06fcf25fcc6c8c5921a18c28a0 (8,431,560 bytes)
  - assets-source/meshy/remy/clips/1147-fox-stretch.glb sha256:f1c92cecc9d68e7d8f831f5273e0d574a261fa77a3b640aa485216ababe07faa (8,589,000 bytes)
  - assets-source/meshy/remy/clips/1060-cat-sleep.glb sha256:de2a0087b5507c187f14a1532fc46333020bcaba96cd0043b2f3d42d5dec1b1c (8,449,488 bytes)
  - assets-source/meshy/remy/clips/1188-leopard-lie-down.glb sha256:cbbd913afac36267ec8089e2608c72a29b4652c1ade322a15706063292e523fb (8,548,432 bytes)
  - assets-source/meshy/remy/clips/1183-leopard-get-up.glb sha256:1bc0da86ee8eff0c75b6a2f6f5e19e65a90532241a624cf4336d7b2c827a34e8 (8,977,044 bytes)
  - assets-source/meshy/remy/clips/1115-fawn-jump.glb sha256:20926ff56d8e521766e03a8cf451270957b1f0ffdbe9013f87f50bb3a51d278e (8,389,004 bytes)
  - assets-source/meshy/remy/clips/1057-cat-sniff-head-down.glb sha256:48fd9c766d2046faca0160df6df0ad75fb154b620ae8dae3ccf7d800e472186e (8,620,408 bytes)
  - screening (artifacts/g5/stage1/remy-clips/SCREENING.json): 14 look right and are in the review folder; 3 are held back and appear there only as words: 1060 Cat-Sleep (lumpy collapsed curl, stiff legs, floats about 6 cm), 1188 Leopard-Lie Down (chest and shoulders crumple from the side, floats about 6 cm), 1183 Leopard-Get Up (head turns about 180 degrees to look back, which is unnatural for a dog)
  - balance after: 4,962 (51 spent on this batch; 78 in total for the Remy and Loki proof)
- Notes: each clip is downloaded at once to assets-source/meshy/remy/clips/<actionId>-<slug>.glb

### 2026-12-15: Loki identity mark, Krea batch A (G6)
- Tool / model: Krea; `google/nano-banana-3` (1:1, 2K, background transparent, thinking high) x2;
  `openai/gpt-image-2.6-flare` (1:1, 2K, quality high, background transparent) x2
- Purpose: G6 identity-mark candidates: a flat bust of the white dog in the style of the approved
  apricot mark, mirrored head tilt, two mouth variants (closed smile; soft open smile, no tongue).
  Outputs `gates/g6-brand/candidates/loki-mark-krea-1..4.png`
- Inputs (renders only, no owner photos; prompts carry no names, dates or private facts):
  - `gates/g6-brand/inputs/style-ref-mark-on-mineral.png` sha256:223c175f562e4011c05358fc7189b1564b86c86b7a85d27fc025e290626d6803
    (Remy's master mark `remy-identity.png` sha256:0e918400719a3280243fa2eb104357a3223080e82dd476f8bd40e5540ccd14c4 flattened on #BBCCCC, 1024 px)
  - `gates/g6-brand/inputs/likeness-ref-face.png` sha256:d3c917a5d5038c25373a6157e964ef1eb9fe849f6efdef1722eeeb0e82a861b3
    (head crop of render `neutral-face.png` sha256:656fa88d13da50b6efd078698658e77cb49a780b051e20c41e8f2ce837bed438)
  - `gates/g6-brand/inputs/likeness-ref-front.png` sha256:40f28272772b75ba76c1d55ee27a185d21c32fb1155f3e3552c777c325d85667
    (dog-only crop of render `no-outfit-front.png` sha256:b8804f8472b19f1787513b029e63837fd86c17cbe48b0e1ce618560424b9cb97, UI text cropped out)
  - `gates/g6-brand/inputs/likeness-ref-standing.png` sha256:b52736626d46fff30857468fd401b10091920d9e9cff81459b89df7365b92fca
    (render `bff-guide/welcome.webp` sha256:fbf61c2368270b46335b9534bcf10be2a43b6b0310a87cf1e64a8e6f1ae5049b flattened on #BBCCCC)
- Quote: 329.11 compute units (nano-banana-3 37.33 each, exact; gpt-image-2.6-flare 127.22 each,
  estimated) (balance before: 99,561.80)
- Submitted: krea-1 d33e1bc0-010b-42a1-adb1-6a4873c4ba12 (nano-banana-3, closed smile);
  krea-2 2196a5c9-153c-47e1-a631-98cfa122548f (nano-banana-3, open smile);
  krea-3 816187b9-8155-4645-8764-1975dc50382d (gpt-image-2.6-flare, closed smile);
  krea-4 d7897a3a-fbb3-4d56-97b3-fe807ce38bae (gpt-image-2.6-flare, open smile)
- Result: all four completed, 2048x2048 RGBA:
  `loki-mark-krea-1.png` sha256:0ba76661fbe11517544cf56d5d5d152ae470ac8948ad28684c91456d3737ab75;
  `loki-mark-krea-2.png` sha256:ee32a2d469182c2624a52914a1b546e4ee7ed8bbfa9d1ee7f7bee7583799be9b;
  `loki-mark-krea-3.png` sha256:c6dcd7ff086e70d1da2aaca2393fc88d0c7c08d69b7003b56e778c8aba6e375e;
  `loki-mark-krea-4.png` sha256:0128f49d5a2579b7c6ffa2eafc0918dce43a4299495ce738c7589db8307aa5bd;
  balance after: 99,207.06 (batch spent 354.74; gpt-image ran about 140 each against the 127.22 estimate)
- Notes: prompts in `gates/g6-brand/candidates/RAW-INDEX.json`. Pre-screen (LOKI.md 8.3, 8.10): all
  four pass. Neither model mirrored the tilt; all four turn the same way as the apricot mark. The
  gpt-image pair's subject alpha is 252-254, not 255 (visually opaque; clamp if adopted).

### 2026-12-15: Loki re-rig proof 2/3, rig check + quadruped rig (G5)
- Tool / model: Meshy MCP `check_rigging` (request_id 2deb8637-62fd-47a2-aa48-767d8f209121), then, only if it reports a riggable quadruped, `rig_model` with animation_type quadruped, height_meters 0.375 (request_id 5d47e45b-ecf3-47aa-94bd-b80795a749f4)
- Purpose: fit Meshy's quadruped skeleton and skin weights to Loki's bind-pose shape (D19, D22); rig_model also returns walking and running clips
- Inputs: Meshy retexture task 01a27a2c-dec3-72e8-9885-8e5b5182d834 (made from assets-source/meshy/loki/upload/static.glb sha256:41ea154285e891ab7dd7027c3a10419e4eb0e42369fcf883273a484ed1de3c6a)
- Quote: 6 (check 1 + rig 5) (balance before: 5,020)
- Submitted: rig-check task 01a27a2e-c4e9-7359-b2f9-a0bfe982ea9f. rig_model NOT submitted: the check found Loki not riggable
- Result: rig check SUCCEEDED with riggable false, animatable false, animation_type quadruped, reason code limbs_not_separated: "The arms or legs touch the body or each other. Generate it in a T-pose or A-pose with the limbs clear of the body." Spent 1 (not 6). Spending for Loki stopped here, as the brief requires; no other paid workaround tried. Balance after: see the Remy 2/3 entry
- Notes: the character, walking and running GLBs are downloaded at once to assets-source/meshy/loki/rig/

### 2026-12-15: Remy re-rig proof 2/3, rig check + quadruped rig (G5)
- Tool / model: Meshy MCP `check_rigging` (request_id 07411de7-c165-415b-9bbf-dd1510cea859), then, only if it reports a riggable quadruped, `rig_model` with animation_type quadruped, height_meters 0.50 (request_id bd943741-19cd-4e2a-8fa5-a466af711a5f)
- Purpose: fit Meshy's quadruped skeleton and skin weights to Remy's bind-pose shape (D19, D22); rig_model also returns walking and running clips
- Inputs: Meshy retexture task 01a27a2c-d329-7595-9ad2-678cbc6af3e9 (made from assets-source/meshy/remy/upload/static.glb sha256:2b1cb91ab00a2a156876f261f621744543e6b63a836efea153d8f24c8cabf1dc)
- Quote: 6 (check 1 + rig 5) (balance before: 5,020)
- Submitted: rig-check task 01a27a2e-c38c-775b-8df9-a30034e29450 (riggable, animatable, quadruped); rigging task 01a27a2f-8d02-72ed-8bdf-7d5833d456cb
- Result: rig check SUCCEEDED (riggable, animatable, quadruped, no reasons). Rig SUCCEEDED: Meshy quadruped skeleton, 56 joints (root, hips, spine, chest, neck, head, jaw, tail1-4, four leg chains, head_01-14), same 45,904-triangle mesh, feet at y 0, shifted -0.006168 m in z against the upload. Downloaded:
  - assets-source/meshy/remy/rig/rigged-character.glb sha256:77082687c40ac9af321a790a9d7ef62e56fd75888dec09bfc8a11e7678eca714 (8,282,412 bytes)
  - assets-source/meshy/remy/rig/walking.glb sha256:4762c556e16c6926f1c1c94c30a093125d692b54d567f35b23e6db4b678858bc (8,377,796 bytes) (its binary payload is byte-identical to library clip 1107 Dog-Walk; only the clip name differs)
  - running: the GLB link failed six times with "the Meshy service is temporarily unavailable"; the FBX of the same result was saved instead: assets-source/meshy/remy/rig/running-fbx.zip sha256:3ae4ad1df148adde5bbde8af1ee482556d5eb4f2f94a224f117b384352a6bf41 (12,408,978 bytes) (FBX + PNG texture). By analogy with walking it is most likely library clip 1106 Dog-Run
  - balance after: 5,013 (texture 20 + checks 2 + rig 5 = 27 spent so far)
- Notes: the character, walking and running GLBs are downloaded at once to assets-source/meshy/remy/rig/

### 2026-12-15: Loki re-rig proof 1/3, upload + throwaway texture (G5)
- Tool / model: Meshy MCP `create_upload` (model, glb; free), then `texture_model` (ai_model meshy-7, texture_resolution 2k, enable_pbr false), request_id a37f9b2e-dd96-4998-92dc-eee214cf2e55
- Purpose: put the static bind-pose bake on Meshy as a model so it can take the quadruped rig (D19, D29). The texture is throwaway: only the skeleton, weights and clips are kept. The approved mesh, painted fur and eyes, eyelid morphs and sweater stay untouched.
- Inputs: assets-source/meshy/loki/upload/static.glb sha256:41ea154285e891ab7dd7027c3a10419e4eb0e42369fcf883273a484ed1de3c6a (6,443,160 bytes; natural coat only, no sweater, no lids), baked by scripts/assets/meshy/bake_static.py from loki-elastic-sprint.glb sha256:0f8a95a9fa8cce24ab09bda12d01388737cf52d1d758c248081b5d8494fa97aa, rotated 149.3311° about +Y (pi + visualYaw) so the body faces +Z; transform in assets-source/meshy/loki/upload/bake-transform.json
- Quote: 10 (balance before: 5,040)
- Submitted: retexture task 01a27a2c-dec3-72e8-9885-8e5b5182d834 (upload_id 01a27a2c5d2c73329f64348bcf95899a.glb)
- Result: SUCCEEDED (get_task flagged it riggable, but the rig check in 2/3 then said not riggable). 26,552 triangles / 21,903 vertices (the upload had 26,569 / 30,238: Meshy welded seam vertices and dropped 17 faces). Meshy re-centred the bounding box on the origin, offset +[0.006928, -0.1875, 0.001170] m in glTF, scale kept (0.229 x 0.375 x 0.483 m). Downloaded assets-source/meshy/loki/textured/retexture-01a27a2c-dec3.glb sha256:51aae5698620d80d851cf72197362bc8ae7df2f21b3ceafaa9bf7910b8abc97b (3,850,680 bytes); balance after both texture calls: 5,020
- Notes: texture prompt "A small white Maltese dog standing on all four legs: soft fluffy white fur over the whole body, round dark eyes, black nose, natural colours." No photos uploaded.

### 2026-12-15: Remy re-rig proof 1/3, upload + throwaway texture (G5)
- Tool / model: Meshy MCP `create_upload` (model, glb; free), then `texture_model` (ai_model meshy-7, texture_resolution 2k, enable_pbr false), request_id a45e37ea-d314-4daf-be00-2d30a2394aaf
- Purpose: put the static bind-pose bake on Meshy as a model so it can take the quadruped rig (D19, D29). The texture is throwaway: only the skeleton, weights and clips are kept. The approved mesh, painted fur and eyes and eyelid morphs stay untouched.
- Inputs: assets-source/meshy/remy/upload/static.glb sha256:2b1cb91ab00a2a156876f261f621744543e6b63a836efea153d8f24c8cabf1dc (9,769,528 bytes; coat only, no tongue), baked by scripts/assets/meshy/bake_static.py from remy.glb sha256:5beda561953685a93faa42592636a617e1b5b3e28b1ed337bb81362a69982bf6, rotated 180° about +Y so the body faces +Z; transform in assets-source/meshy/remy/upload/bake-transform.json
- Quote: 10 (balance before: 5,040)
- Submitted: retexture task 01a27a2c-d329-7595-9ad2-678cbc6af3e9 (upload_id 01a27a2c5cbe72cb993c802300b50c19.glb)
- Result: SUCCEEDED, riggable. 45,904 triangles / 76,955 vertices (the upload had 45,906 / 76,959). Meshy re-centred the bounding box on the origin, offset +[0, -0.25, -0.006168] m in glTF, scale kept (0.287 x 0.500 x 0.567 m). Downloaded assets-source/meshy/remy/textured/retexture-01a27a2c-d329.glb sha256:98dce61f1cbe7b1cd986edf5ffda081846f9cd3902f472abafaf6de352eea087 (6,424,708 bytes); balance after both texture calls: 5,020
- Notes: texture prompt "A small apricot toy poodle dog standing on all four legs: soft curly apricot fur over the whole body, round dark brown eyes, black nose, natural colours." No photos uploaded.
