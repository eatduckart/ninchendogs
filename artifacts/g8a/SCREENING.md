# G8 round 1 · A softer blink

**Ready for a likeness decision. Keep the pack in draft.** Use the two moving portraits in [the index](loki/index.json) at normal speed. Show only this version, with an open-eyed first frame. The earlier blink and the side-view checks stay out of the page under [the screening rule](../../docs/LOKI.md).

**Choice for the owner** — “Use the softer blink” or “Another look”. Does the coat colour and the soft line where the lids meet look like him, both at rest and as he carries his chicken? The approved actions and their timing stay as they are.

## Independent screening · 17 December 2026

Two independent screeners cleared both clips for this question against [section 8](../../docs/LOKI.md). Each reviewed all 318 frames from local `/watch`, with extra checks at original resolution through closure and reopening. Both matched the video hashes in the capture records. The game rendered the pack directly with its cel shading and outlines at 960 × 960, 60 fps. Frame numbers start at zero.

| Portrait | What the screeners saw |
| --- | --- |
| [Natural coat](loki/soft-blink.json) · 165 frames | Two brief blinks starting at frames 77 and 98 by the capture counter. The lids stay connected to the brow and meet in a warm curve. A small crease at the upper edge on frame 95 reads as a fold at portrait size. Reopening is clear at frames 89 and 111. Both catchlights return. |
| [In his sweater](loki/soft-blink-knit.json) · 153 frames | A blink at frame 80. The nearer lid follows the same arc as the farther one, with clear transitions at frames 76 and 92. Ears stay relaxed and the chicken sits steadily in his mouth. |

The longest closed interval in either clip is seven frames, about 0.12 s. Both eyes open together. His face stays relaxed and the lids read as fur throughout. The close framing shows his face and upper body. These silent portraits cover likeness only.

## Before release · shared change requested from Claude

At extreme side close-ups (70° and 86° on either side), a blink during a head stroke or a sleepy expression can push the lid forward. This is separate from the two screened portraits. The current `writeVitals` in `src/engine/dogActor.ts` takes the maximum for each shape separately. It can combine two complete closures on the same frame.

Please choose the most closed **whole pose** across the animated clip, expression and ambient blink, and apply its matching `EyeRetreat` value. Keep the timing. A local in-memory trial removed the projection. The shared code is untouched in this PR. Recheck both dogs in profile, during petting, in the sleepy mood and with overlapping blinks after integration. Keep the merge on hold for that check, the owner's likeness decision, green CI and the phone preview.

## Evidence

- **Automated.** On base `35dca33`, `npm run check` passed typecheck, lint and 1,164 tests, with all 107 pack tests also run separately. The Firestore emulator passed 87 tests. The production build and 18 Playwright smoke tests passed. `npm run assets:view` loaded every pack.
- **Automated model comparison.** [Decoded data](loki/model-check.json) matches the approved pack outside four lid and lash surfaces and their materials. All 20 clips, 938 channels and 16,523 keys match, including blink timing. The rig, coat meshes, eye retreat, sweater and both images are unchanged. The model is 2,257,592 bytes. The natural coat shows 24,939 triangles and the sweater shows 24,938.
- **Emulated.** Chrome rendered the portraits on `e07ff8e`. The capture tool, engine, dog packs and original model are unchanged on `35dca33`. At 390 × 844 both dogs loaded, with breathing and blinking visible in the room and behind Settings. Head strokes and wardrobe changes looked natural at room distance. All 156 paused checks retained breathing and blinking. The separate profile finding above remains open.
- **Real device.** Neither phone has been checked for this change. The owner's answer is pending.

## Rebuild

Run `node src/dogs/loki/build-lids.mjs` from the repository root with the source available through Git LFS. It runs the regular phone recipe, fits the lids to the approved head and samples the existing coat texture. A second build matched byte for byte. The general `assets:dogs` command alone restores the earlier lids, so run the pack command last. The new pack test checks the result.

To repeat the portraits use `node scripts/assets/capture/capture.mjs artifacts/g8a/loki/gate.json --port 5353 --keep-frames`. The job writes to the local capture cache. Keep any later gate round in its own directory.
