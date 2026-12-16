# G5 round 5 · Tail plume

## Request for a separate page

Please publish this [plume study](loki/index.json) on its own page before using these controls in anything else. For Loki, **Use the two tail controls** is the recommendation. They let the curl brush the floor shadow in a sit and lift clear of his back legs in the high greeting. **Keep the current plume** preserves the familiar curve with the lower greeting. **Another look** leaves room to soften the more pointed outline in the high pose. This choice covers the plume and its two demonstrations only. Keep the [movement page](../g5e/SCREENING.md) independent.

## Screening on 2026-12-16

Two independent readings of all 741 frames in five silent videos used local `/watch` with speech off, explicit 30 fps timestamps and full-size checks at the transitions. Both passed the selected frames for owner review against section 8 of the portrayal checklist.

| View | What to look for |
| --- | --- |
| Seated profile, 246 new and 201 current frames | The hind feet step into place and the curl hangs beside the rump through the 2–6 s hold. The low edge brushes the shadow. The fuller part of the curl looks just above the boards. It lifts with the body through 6–7.73 s. The near hock makes a distinct continuous fold. |
| Greeting in profile, 108 new and 78 current frames | The back feet carry the weight and stay in frame. The plume rises clear of both. Its outline becomes compact and pointed, with a small outward wisp around frames 23–68. Both reviewers noted this detail for the owner. The motion into and out of that shape stays continuous. |
| Greeting at three quarters, 108 new frames | Both front paws rise into view, the head tilts and the eyes reopen after a blink around 2.37 s. The full crown remains in frame. |

The current column shows the shipped movement. The greeting height changes too, so judge the shape and clearance of the plume in each pose. The two sets of eyes, clear coat, support, breathing, shadow and framing were checked for 8.2–4 and 8.9–10. No visible clipping or abrupt change in the selected views. This page uses individual motion studies without game UI, speech, sound, captions or interactions (8.1, 8.5–8, 8.12). Wording and files were checked for 8.6–7 and 8.11. This is an optional owner review (8.13).

## Evidence and limits

**Automated.** The [isolated model](../../assets-source/meshy/loki/plume5-steps.json) starts at round 3, applies the new sit and high greeting, and adds `plume.arc` and `plume.tip` below `tail4`. The [integrity check](../../assets-source/meshy/loki/integrity-plume-r5.json) found all 43 original joints intact and 3,034 reweighted vertices per coat. Folding the weights back to their donors matches the original to 0.000000096. The five other skins, including the sweater, are unchanged. Geometry, textures, materials and morphs match the approved source.

[Frame measurements](../../assets-source/meshy/loki/review-plume-r5.json) cover all 29 actions. Active motion changes are confined to the three sit actions and the higher greeting. For the 25 others, the new controls follow the former skin motion. The largest measured difference was under 0.001 mm at the sampled keys and 0.106 mm between keys. An early export shortened one control track by a sample. Preserving the exact fractional end restored it. The final Blender-to-GLB replay covered 1,770 frame samples on seven meshes with a maximum difference of 0.0157 mm.

The lowest plume edge sits 0.20 mm above the floor and the rump skin reaches 0.54 mm below it. In the greeting the free edge lifts to about 122 mm from 73 mm. The largest local step in the greeting is 10.79° per frame. Existing fast steps in unused or unchanged actions are outside the choices here. Only the indexed clips were visually screened.

**Emulated.** Game renderer in Chrome at 720 × 720 and 30 fps, balanced shading. The optimized study is 2,990,160 bytes before final selection of clips. The resting poses and reaches on the movement page use the original plume. No home, outfit or real-time device check used these two new controls.

**Real device.** Neither phone has been checked. Owner choice is open.

## Reproduction

```bash
d=assets-source/meshy/loki
M=scripts/assets/meshy
work=$(mktemp -d)
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python-exit-code 1 --python "$M/round5_clips.py" -- loki --steps "$d/plume5-steps.json" --work "$work"
node "$M/check-motion.mjs" "$d/plume5-steps.json" "$work/combined.glb"
sha256sum "$work/combined.glb" "$d/combined-plume-r5.glb"
node scripts/assets/capture/capture.mjs "$d/capture-plume-r5.json" --port 5374
```
