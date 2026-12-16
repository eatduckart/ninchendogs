# G5 round 4 · Run

## Choice for the review page

Which run feels more like Remy? **Use the smoother tail swing** (recommended) keeps a small sideways sweep in time with his stride. **Keep today’s run** keeps the quieter tail in the game. **Another look** leaves room to adjust the swing. This choice covers the run only. Please record round 3 separately first and carry this motion forward only if it fits the chosen rig.

## Screening on 2026-12-16

The author and an independent reviewer each checked all 104 frames of each of the four silent videos in [the index](remy/index.json). Both used local `/watch` with speech fallback off, explicit timestamps at every frame and a cap of 104. Each row of the review sheets was one 13-frame stride. Both checked the join back to frame zero. Only the revised captures are included. The first framing gave a rear paw too little room and the outline appeared partway through the first stride.

| View | Today | Proposed run |
|---|---|---|
| Side | Keep. The diagonal steps alternate evenly. | Keep. The lifted tail follows the stride through push-off at 0.30–0.40 s and the next landing. The quick right hind step at frame 10 follows the bend without a reversal. |
| Three-quarter | Keep. The face stays attentive and the ears move with the run. | Keep. The small sway stays clear of the body. The eyes reopen promptly after the blink at 0.83 s. |

Against the portrayal checklist in section 8, both reviews found an even gait, a clear face and coat, continuous shadow, room around the full stride and no visible floor clipping or abrupt turn in the submitted frames (8.2–4, 8.9–10). Both profiles have about 46 px behind the rear paw at its widest reach. The fine outline is visible from frame zero. The comparisons show one dog by design, on the same floor, without props, sound, player text or other interactions (8.1, 8.5–8, 8.12). The names, review wording and files were checked for 8.6–7 and 8.11. This is an optional motion review only (8.13). No rig, pack, save or app setting changes.

## Evidence

**Automated.** [Measurements](../../assets-source/meshy/remy/run-r4.report.json) include each paw, the rump, the tail and joint turns. The Blender base-to-tip direction changes by at most 8.40° per 30 fps frame, down from 31.50° in round 3. Independently, in the optimized model the angle to the tip of the coat peaks at 8.62° instead of 31.37°. The 60 Hz peaks are 4.42° and 15.69° respectively. The two video columns compare today and round 4. Round 3 is a numerical baseline only.

The original mesh data, materials, textures, morphs and skin remain intact. The only differing GLB bytes from round 3 belong to three rotation outputs of `carried_run`. All 39 actions replayed at the start, middle and end with at most 0.0193 mm of vertex deviation from the scene. Typecheck, lint, 799 tests, the 85 pack checks, 74 rules checks and 18 Playwright smoke tests on the built app completed locally.

**Emulated.** Chrome with game lighting and balanced quality, 720 × 720 at 30 fps. The viewer also loaded all three shipped packs. The candidate uses production optimization for capture and still includes all authoring clips. Its 5,826,548 bytes exceed the 3 MB runtime target. Selection and budgeting belong to an approved pack switch.

**Contact detail for a future switch.** Across 27 samples of a stride at 60 Hz, paw, rump and coat minima in Babylon matched round 3 to 0.0001 mm. At the 30 fps review times, planted paw skin was within 0.95 mm of the floor and the rump stayed 193.8–208.2 mm above it. Between frames 9 and 10 at 19/60 s, the existing interpolation puts the lowest paw point 3.30 mm and the coat edge 3.86 mm below the floor. Check that interval again before in-game use. This tail-only change leaves the leg keys intact.

**Real device.** No Fold6 or iPhone check. The home scene with this candidate, a live 60 Hz visual check, the owner's motion choice and the round 3 decisions are still open.

## Reproduction

From the repository root, use Blender 5.3.1 and a new scratch directory. Compare the resulting GLB with `combined-run-r4.glb` by SHA-256. The capture job reads the committed copy and writes to the ignored capture cache. Re-screen any new encodes before including them in a gate.

```bash
D=assets-source/meshy/remy
work=$(mktemp -d)
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup \
  --python-exit-code 1 --python scripts/assets/meshy/run_tail.py -- remy --steps "$D/run-r4.json" --work "$work"
sha256sum "$work/combined.glb" "$D/combined-run-r4.glb"
node scripts/assets/capture/capture.mjs "$D/capture-run-r4.json" --port 5374
```
