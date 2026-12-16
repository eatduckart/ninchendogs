# G5 round 5 · Movement

## Request for the review page

Please give the owner a separate choice for each set of movements. **Use this set** is the recommendation for each dog, with **Another round first** and **Keep today’s rig** alongside it. For [Remy](remy/index.json), compare his two rest profiles, the greeting and his reaches. For [Loki](loki/index.json), look at the lower sit and rest and the way the front of his body follows his nose. The run already has its own answer. The [plume](../g5e-plume/SCREENING.md) needs its own page and decision. Neither choice here adopts it. A choice carries the movements into pack preparation. Nothing changes at home on this branch.

Only publish the listed rows. A blank comparison is intentional. Keep the angles together and let each sequence play at its own speed. The toy rows show the motion without an object. Today's lying comparison is a short hold filmed at three quarters to show the eyes, chest height and paws. Compare it with the settled part of the longer movement.

## Screening on 2026-12-16

Two reviewers checked each included shot against the portrayal checklist in section 8. Local `/watch` ran with speech off and explicit timestamps for every frame including transitions. The final 23 silent clips have 2,883 reviewed frames at 30 fps. Checks covered 1,227 frames for the first set and 1,656 for the second. When an export changed, the new views were reviewed or every extracted frame was matched byte for byte with its screened counterpart. Every included clip has a recorded blink. The small changes in the chest are easiest to see during the holds.

| Motion | What the two reviews found |
| --- | --- |
| Rest from either side | Both hocks fold outside the flank. The forepaws reach forward with the haunches supporting the body, then the elbows and rear feet settle into the shadow. The rounded toe tips curl slightly clear of it. Watch the steps at 1.07–1.27 s and 6.10–6.23 s. |
| Greeting | Both soles turn toward the viewer from about 0.8 to 2.15 s. The chest lifts and shifts a little over two steady hind feet. The existing coat gives the soles a soft shaded surface without individual pad markings. The head remains inside the frame. |
| Reaches on the curly coat | The shoulders keep a continuous outline in profile and at three quarters. A small fold above the ear follows the sweep. The front paws clear the bowl, the nose reaches the food and there is a smooth return to standing. |
| Lower sit | Two hind steps lead into a supported seat. The near hock forms a visible angle through the step and unfolds continuously. The original plume stays a little above the floor here. |
| Lower rest | The head settles close to today's height. Both wrists taper into the front paws at rest. The brief flexion on the steps resolves smoothly. The eyes close and reopen around frames 73 and 215. |
| Forward reaches on the long coat | The chest follows the muzzle. Rear legs stay tall. An ear briefly covers the eye on the sweep and clears on the lift. Both reaches in the toy sequence complete without a sudden head turn. |

**Held back.** The earlier wrist contour had a 17 px notch in a 512 px profile. With the last pivot adjustment the difference measures about 3–6 px, comparable to today's 5 px. Both final angles passed fresh review of all 612 frames. The current resting profile hid an eye under the fringe, so only the clearer three-quarter hold is included. This also omits quick hind turns in the current entry and rise. For the curly coat, today's meal comparison put a front paw at the bowl or the muzzle at its rim. Today's rest also has appreciable coat depth below the boards. Both comparisons are omitted. Do not fill absent rows from past gates.

Section 8.2–4 and 8.9–10 checks covered expressions, smooth joints, breath, blinks, continuous shadows, framing and complete coats. Reviewers saw no visible floor clipping or abrupt reversals in the selected takes. The captures use the game's cel shading, home light and floor. Each shot is a single motion study with no UI, dialogue, music, captions, scores or interactions (8.1, 8.5–8, 8.12). File names and the copy above were reviewed for 8.6–7 and 8.11. Approval remains with the owner (8.13).

## Evidence and limits

**Automated.** [First motion report](../../assets-source/meshy/remy/review-r5.json) and [second motion report](../../assets-source/meshy/loki/review-r5.json) give frame-by-frame joint turns and distances in mm for fixed regions of the skinned coat. The rump excludes trailing plume fur. Negative distances are below the boards. [First integrity report](../../assets-source/meshy/remy/integrity-r5.json) and [second integrity report](../../assets-source/meshy/loki/integrity-r5.json) compare the approved surface, geometry, materials, images, morphs, weights and original skeleton. Eight actions changed in the first set and eleven in the second. All 39 and 29 actions replayed at start, midpoint and end within 0.0193 and 0.011 mm of their Blender scenes.

- In the first rest the four paw surfaces are within 0.6 mm of the floor and the rear paws are 217 mm apart. The lowest hock fur reaches −6.20 mm on the way down. The inherited quick stepping keys peak at 31.85° per frame entering and 29.42° rising. The new greeting raises the chest about 4.4° and tips the soles 14–31° above horizontal. The front-leg reach follows fitted curl positions using the existing joint transforms. It preserves skin weights across all actions. The retimed meal includes the dip and lift. The toy pair is played directly from pick-up into release.
- In the lower seat the rump is at −0.54 mm with paw minima within 0.04 mm. The old plume on this model has 9.46 mm clearance. At rest the crown measures 249.46 mm versus 249.25 mm today and 293.93 mm last round. The chest fur reaches 1.16 mm above the floor. The trunk stays a little higher than today's where the old coat goes through the floor. The moving forearm and wrist pivots shorten elbow-to-paw joint spacing by about 31–32 mm during the hold. The bone scales, bind pose and weights are unchanged. Lowest fur on the rise reaches −3.45 mm. All new front-body reaches keep the hind joints within 0.03 mm of standing.
- The approved run is preserved from round 4. [Run contact check](remy/run-contact.json) compares all 76,934 coat vertices with paw and rump patches on the two optimized exports. The minima agree over 665 samples. At 19/60 s the right hind paw reaches −3.296 mm and the coat −3.856 mm. Before in-game use, refine the support between frames 9 and 10 on a copy, preserve the approved tail, then recheck the entire stride and screen at 60 fps. The run is outside this vote.
- Today's comparison rows include Babylon skin and joint summaries in the indexes. The two short toy comparisons have brief lows of −5.79 and −7.54 mm with no visible crossing in the reviewed views. Object grip, a carry between reaches and toy release against a prop are unverified.
- Local checks passed for typecheck, lint, 799 unit tests, 85 pack checks, 74 rules checks and 18 built-app browser smoke tests. These exercise the existing packs.

**Emulated.** Installed Chrome, Babylon 8.56.2, WebGL 2 and balanced quality at 720 × 720. Every video sidecar names its input, optimized model and output hashes. The viewer loaded all three shipped packs. The authoring sets still contain all clips and prepare to 5,807,856 and 2,900,244 bytes. The first exceeds the 3 MB target. Clip selection, budget, home interaction, outfits in motion, pausing, save compatibility and the phone preview belong to a later approved switch.

**Real device.** No Fold6 or iPhone verification. Owner approval remains open.

## Reproducing the files

Use the repository root, Blender 5.3.1, Git LFS and the installed dependencies. The first recipe starts at the approved round 4 files from PR #8. The second and the isolated plume start at round 3. The numbered gate rows are immutable. Capture jobs write to the ignored capture cache. Re-screen any newly encoded files before use.

```bash
B="C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"
M=scripts/assets/meshy
for id in remy loki; do
  d=assets-source/meshy/$id
  work=$(mktemp -d)
  "$B" --background --factory-startup --python-exit-code 1 --python "$M/round5_clips.py" -- "$id" --steps "$d/round5-steps.json" --work "$work"
  node "$M/check-motion.mjs" "$d/round5-steps.json" "$work/combined.glb"
  sha256sum "$work/combined.glb" "$d/combined-r5.glb"
  node scripts/assets/capture/capture.mjs "$d/capture-r5.json" --port 5374
done
```
