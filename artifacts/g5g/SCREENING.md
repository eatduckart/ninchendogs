# G5 round 7 · Loki’s sit

## Request for the review page

Please offer **Use this set**, **Another round first** and **Keep today’s rig** for [Loki](loki/index.json). I recommend the revised sit. Watch each hind paw come forward before the leg folds, then compare where the rump meets the floor with today’s sit. The other movements carry forward from round 5. Approval would take the set into pack preparation. Use the [separate page](../g5g-plume/SCREENING.md) for the plume and higher greeting. Remy’s approved set has its own pack PR and needs no new choice here.

## Screening on 2026-12-16

Two independent reviewers checked all four silent game captures against [section 8](../../docs/LOKI.md#8-red-flag-checklist-run-on-every-screen-clip-sound-and-line). Local `/watch` used explicit timestamps at every frame, including both transitions. Review covered expression, coat and joints, contact, blinks, breathing and framing. All 939 frames and four video hashes are accounted for. Both reviewers cleared the indexed shots. The earlier version with a sharp crease midway down was held back.

In profile the near paw now steps ahead before his weight settles. The other follows and each takes a shorter second step. The toes stay forward on the floor. The haunch rounds over the folded leg. The side of the coat still forms a small point near the hock at frames 19–25 and 207–211, most visible on the left three-quarter view. It moves with the step. Both eyes reopen naturally, the chest moves during the hold and he steps back up smoothly. Today’s quicker sit gives a floor reference.

## Comparing the fold

The [joint measurements](../../assets-source/meshy/loki/compare-sit-r7.report.json) use the joint centres on each rig, including the extra upper segment on the reference. The numbers are included angles in degrees, left and right.

| Seated pose | Knees | Hocks |
|---|---|---|
| Remy, approved round 3 | 22.1 / 21.1 | 65.8 / 60.3 |
| Loki, round 6 | 42.0 / 43.2 | 91.0 / 87.6 |
| Loki, round 7 | 26.5 / 25.3 | 65.4 / 60.9 |

The hocks now fold within 0.7° of the reference. The knees stay about four degrees more open so both paws show under the longer coat. Each first step covers 82% of the travel. The steps reverse on rising. The round 6 seated pelvis height stays in place.

## Evidence

**Automated.** The [integrity check](../../assets-source/meshy/loki/integrity-r7.json) found changes to 20 channels apiece in sit entry, hold and rise. The other 26 clips, the 43-joint skeleton, weights, mesh, materials, textures, sweater and morphs stay intact. Independent headless export matched byte for byte. Maximum replay difference from Blender was 0.011 mm. No runtime files changed.

**Emulated.** Babylon rendered the prepared model at 720 × 720 and 30 fps. The index pairs each video and sidecar with its model hash and per-frame skin and joint summary. A second side replay ran at 60 Hz. Peak local steps were 11.75° down and 9.99° up at 30 Hz, with no jumps at the joins. During the seated hold the lowest rump coat sits 1.24 mm into the floor. About 5,214 mm² of rear coat excluding the paws and plume lies within 3 mm of it. All four paw patches rest 0.014–0.036 mm above the floor. At least one hind paw stays within 0.12 mm above the floor through the steps.

**Real device.** No Fold6 or iPhone check. Motion approval, the pack switch and in-game review remain open. The game still uses today’s rig.

## Reproduce

With dependencies installed, Git LFS sources present and Blender 5.3.1, run from the repository root. The capture job reads the saved candidate after the byte comparison. Screen new encodes before use.

```bash
B="C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"
M=scripts/assets/meshy
d=assets-source/meshy/loki
work=$(mktemp -d)
"$B" --background --factory-startup --python-exit-code 1 --python "$M/round5_clips.py" -- loki --steps "$d/round7-steps.json" --work "$work"
node "$M/check-motion.mjs" "$d/round7-steps.json" "$work/combined.glb"
cmp "$work/combined.glb" "$d/combined-r7.glb"
"$B" --background --factory-startup --python-exit-code 1 --python "$M/compare_sit.py" -- "$d/compare-sit-r7.json" "$work/measurements.json"
node scripts/assets/capture/capture.mjs "$d/capture-r7.json" --port 5385
```
