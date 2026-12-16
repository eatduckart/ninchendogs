# G5 round 7 · Loki’s plume

## Request for its own page

Please show the [plume comparison](loki/index.json) separately from the [sit](../g5g/SCREENING.md). I recommend **Use this plume** with the higher greeting. Offer **Another look** and **Leave the plume as it is** too. Watch how the end hangs as he lifts his front paws, swings as he balances and settles when his feet come down. In the sit, follow the loose edge onto the floor and back up. Choosing the plume would include these controls and the higher paws-up in pack preparation once the movement set is approved. Leaving it keeps the original chain and lower greeting.

## Screening on 2026-12-16

Two independent reviewers cleared the seven silent game captures against [section 8](../../docs/LOKI.md#8-red-flag-checklist-run-on-every-screen-clip-sound-and-line). Local `/watch` covered all 1,095 frames at explicit timestamps. Both comparisons, the holds, entry, return and blends were included. The video hashes match the index. No earlier trial is included on this page.

**Sit.** The edge sweeps back, spreads along the floor and trails the hips as he rises. The haunch and rear paws stay in place during the hold. A small point in the coat above the hock is briefly visible mid-step. The plume and rump form a continuous white silhouette from the side. Three-quarter shows their separate movements and both eyes reopening after a blink.

**Paws-up.** In profile, watch the two soft swings while he balances. The end is lower and the swing gets smaller as he returns. The rear view shows a narrow shaded crease and a brief overlap with the far hock in projection. The hind feet remain distinct. His curled wrists, face, crown and feet stay in frame. The front angle shows his expression and relaxed blink. No abrupt turn, sustained hovering or visible floor clipping stood out.

## Evidence

**Automated.** The [response report](../../assets-source/meshy/loki/plume-response-r7.json) tracks the same 27 end vertices at 60 Hz in both scenes. The [integrity report](../../assets-source/meshy/loki/integrity-plume-r7.json) checks the four added controls, both coat skins, the original 43 joints, all 29 clips and the unchanged mesh, morphs, materials and images. The original skin weights reconstruct within 0.00000012 by returning the added weights to their source joints. Rebuilding produced the same GLB bytes. Across seven meshes and 1,770 poses the largest difference from the authoring scene was 0.011 mm. In the 25 actions outside the sit and high greeting, comparison to round 6 across 5,405 poses found at most 0.001 mm difference at keys and 0.107 mm between them.

| During the hold | Round 6 | Round 7 |
|---|---:|---:|
| Paws-up, vertical drop from crest to end | 118.6 mm | 161.7 mm |
| Paws-up, end travel front to back | 7.5 mm | 63.6 mm |
| Sit, end travel front to back | 0.7 mm | 13.1 mm |

A gravity-driven swing follows the base of the tail. The lower section responds later and a separate inner control lets the underside bend. The floor limits downward travel. With the spring motion muted, the end differs by 24.5 mm root mean square in the high hold. The seated change is mainly the drape and the way the end comes to rest. Entry, loop, rise and return meet at the authored joins.

**Emulated.** Babylon at 720 × 720 and 30 fps, with additional 60 Hz side checks. Paw and rump contacts agree with the separate sit on every sample. Rump coat extends 1.24 mm into the floor. The seated plume edge stays between 0.035 mm below and 0.723 mm above it. About 1,385 mm² of the plume lies within 3 mm of the floor, compared with 262 mm² on the original chain. In the greeting the plume clears the floor by at least 62.79 mm and the lower hind paw stays between −1.72 and +0.62 mm. Largest local joint change at 30 Hz was 11.75° in the sit and 10.79° in the greeting.

**Real device.** No Fold6 or iPhone check. Owner choice, pack integration, outfit checks in the game and in-game approval are open. This variant appears only in the review files.

## Reproduce

With dependencies installed, Git LFS sources present and Blender 5.3.1, run from the repository root. The capture job reads the saved candidate after the byte comparison. Screen new encodes before use.

```bash
B="C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"
M=scripts/assets/meshy
d=assets-source/meshy/loki
work=$(mktemp -d)
"$B" --background --factory-startup --python-exit-code 1 --python "$M/round5_clips.py" -- loki --steps "$d/plume7-steps.json" --work "$work"
node "$M/check-motion.mjs" "$d/plume7-steps.json" "$work/combined.glb"
cmp "$work/combined.glb" "$d/combined-plume-r7.glb"
"$B" --background --factory-startup --python-exit-code 1 --python "$M/plume_review.py" -- "$d/plume7-steps.json" "$d/combined-plume-r6.blend" "$d/combined-plume-r7.blend" "$work/measurements.json"
node scripts/assets/capture/capture.mjs "$d/capture-plume-r7.json" --port 5386
```
