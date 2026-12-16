# G5 round 6 · Reaches and sit

## Request for the review page

Please offer **Use this set**, **Another round first** and **Keep today’s rig** separately for [Remy](remy/index.json) and [Loki](loki/index.json). I recommend the revised movement for each. Watch the neck as the muzzle dips and lifts, then compare the seated contact and the fold of the hind legs with today. The unchanged movements come from round 5. Use only the indexed clips here and give the [plume](../g5f-plume/SCREENING.md) its own page. Approval would take the chosen movements into pack preparation. Neither pack has switched.

## Screening on 2026-12-16

Two reviewers screened the final game captures against section 8 of the portrayal checklist. Local `/watch` used explicit timestamps at every frame with speech off. The 12 silent clips have 1,635 frames, including entry, blends, holds and return. The [first index](remy/index.json) accounts for 696 frames and the [second](loki/index.json) for 939. Each shot has a recorded blink. Breathing is easiest to see in the seated hold.

**Reaches.** The shoulders, back of the neck and crown form one curve as he leans forward. A curl catches the light behind the ear. His brow briefly covers the eye when he looks down. The muzzle reaches the food while both front paws clear the bowl. Follow the sweep across the floor and the two distinct dips for pick-up and release. This pair shows movement without a toy. Today’s meal comparison is omitted because the bowl position does not fit the reach.

**Sit.** Two small steps per rear paw bring the feet forward as the hips descend. The side view shows a low, broad seat. Use both oblique views to see each paw ahead of its folded hock. The haunch briefly looks angular during the step at frames 22–35. A small hollow stays behind the rounded heel. The coat follows the leg continuously. The forepaws stay planted through the return. Both eyes reopen after blinks near frames 73 and 215.

**Checklist.** Sections 8.2–4 and 8.9–10 covered expression, coat, joint movement, floor contact, signs of life, framing and transitions. Both passes cleared the indexed views. Neither showed a visible floor crossing, slip or sudden turn. Earlier versions with a deeper neck fold, a narrower seat or a sharper notch at the heel stayed out of this package. Sections 8.1, 8.5–8 and 8.12 cover surfaces absent from these single-motion studies, including UI, dialogue, audio, rewards and interaction. File names and wording were checked under 8.6–7 and 8.11. Owner review is still open under 8.13.

## Evidence and limits

**Automated.** [Reach integrity](../../assets-source/meshy/remy/integrity-r6.json) and [sit integrity](../../assets-source/meshy/loki/integrity-r6.json) compare the original surfaces and round 5 exports. Geometry, textures, materials, morph targets, skin weights, sweaters and bind transforms are unchanged. The edits affect four reaches and three sit actions. Each fresh headless build reproduced its GLB byte for byte. Replaying the start, middle and end of all 39 and 29 clips against Blender gave maximum differences of 0.0193 and 0.011 mm. The [reach](../../assets-source/meshy/remy/review-r6.json) and [sit](../../assets-source/meshy/loki/review-r6.json) reports include per-frame joint turns and skin heights.

- The [upper outline](../../assets-source/meshy/remy/profile-r6.report.json) measures dips between nearby peaks after smoothing over individual curls. Loki’s matching movements provided a reference for the shoulder and ear transitions. The largest dips across the entire movement in mm are below.

| Movement | Round 5 | Round 6 | Matching reference |
| --- | ---: | ---: | ---: |
| Meal | 32.10 | 3.21 | 5.13 |
| Sniff | 31.25 | 5.34 | 5.98 |
| Pick-up and release | 30.42 | 6.44 | 4.93 |

- The seated pose uses the existing SitCoat3 shape at 0.91 on both coats and the sweater. Six existing fringe controls move up to 9.4 mm with compression. Leg lengths stay fixed. In Blender the seated coat reaches −1.35 mm and the rump patch −1.30 mm. Hip joints settle at 20.2 and 20.8 mm above the ground, compared with 16.1 and 21.3 mm today and 62.7 and 63.3 mm in round 5. Both knees fold forward of the hips and both rear paw joints come about 39 mm ahead of the hocks.
- Typecheck, lint, 799 unit tests, 85 pack checks, 74 rules tests and 18 built-app smoke tests passed locally. The game tests cover the shipped packs.

**Emulated.** Chrome, Babylon 8.56.2, WebGL 2, balanced quality, 720 × 720 at 30 fps. The viewer loaded all three shipped packs. Each sidecar identifies the source, optimized model and video by hash. The indexes report skinned minima and peak local turns for the capture sequences. Negative distances measure fur below the floor plane.

- During the new reaches the front paws stay 0.16–0.84 mm above the boards and rear paws 1.02–1.10 mm. The largest local turn is 10.97° in one frame. Today’s short comparison briefly reaches −5.79 mm.
- For the sit we projected skinned hindquarter triangles onto a 1 mm grid, excluding paws and plume. The area within 3 mm of the floor grew from 895 to 6,599 mm². Today’s area is 7,036 mm². In the hold, the rump reaches −1.46 mm and the four paw surfaces are within 0.04 mm. Maximum step is 12.89° at frame 37. A second pass at 60 Hz found no deeper contact.
- The full models prepare to 5,843,676 and 2,907,196 bytes. The first needs clip selection to meet the 3 MiB target. The approved run is unchanged and outside this choice. Before in-game use, revisit the [19/60 s contact interval](../g5e/remy/run-contact.json) and recheck the full stride at 60 fps with the approved tail.

**Real device.** No Fold6 or iPhone checks. Toy grip, movement with outfits, pack integration, in-game use and owner approval remain open.

## Reproduce

Run from the repo root with Git LFS inputs and dependencies installed. The recipes start at the round 5 scenes in the history of this branch. Re-screen any new encodes.

```bash
B="C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"
M=scripts/assets/meshy
for id in remy loki; do
  d=assets-source/meshy/$id
  work=$(mktemp -d)
  "$B" --background --factory-startup --python-exit-code 1 --python "$M/round5_clips.py" -- "$id" --steps "$d/round6-steps.json" --work "$work"
  node "$M/check-motion.mjs" "$d/round6-steps.json" "$work/combined.glb"
  cmp "$work/combined.glb" "$d/combined-r6.glb"
  node scripts/assets/capture/capture.mjs "$d/capture-r6.json" --port 5374
done
"$B" --background --factory-startup --python-exit-code 1 --python "$M/reach_profile.py" -- --steps assets-source/meshy/remy/profile-r6.json --out "$work/profile.json"
```
