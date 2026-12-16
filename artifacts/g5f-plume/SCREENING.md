# G5 round 6 · A softer plume

## Request for a separate page

Please ask the owner about [Loki’s plume](loki/index.json) on its own page. I recommend **Use the softer plume**, alongside **Keep the current plume** and **Another look**. Compare the curl as it meets the floor and as it follows the higher paws-up. The softer version needs extra rig controls and a little more space. The existing plume keeps the smaller rig. This choice is independent of the [movement page](../g5f/SCREENING.md). Both packs at home are unchanged.

## Screening on 2026-12-16

Two reviewers checked all seven silent game captures using local `/watch` with speech off and an explicit timestamp for every frame. Of the 1,095 frames at 30 fps, 693 show the seated sequence and 402 show the greeting. The side views include today’s movements for comparison. Keep the other angles with the matching sequence. Please play each at its recorded speed.

**Sit.** The side view shows the free edge easing onto the floor around 1.8 s. It spreads a little, stays quiet while he sits and follows the hips up around 6.2 s. The oblique view shows the short alternating steps as the paws return to standing. The heel fur rounds into the paw. The seat stays in the floor shadow. The earlier rear view hid the eye, so this angle looks more toward his face.

**Higher paws-up.** The lower fringe hangs behind his hips and swings a little as he balances. Watch the last sweep and settle at about 2.2–2.9 s. The motion is most visible in the transitions. The rear angle shows the weight of the plume, with a narrow shaded crease at about 1.17 and 1.83 s. Some hair surfaces overlap during the bend. The outside edge stays continuous. His cheek hides much of the eye from this angle. The front view shows both eyes and a quick blink during the return.

**Checklist.** Both passes cleared the selected takes under section 8.2–4 and 8.9–10. Each shot has breath and a recorded blink. The full coat and shadow stay in frame and the supports are steady. No visible floor crossing or abrupt reset. Sections 8.1, 8.5–8 and 8.12 were checked for applicability. There is no UI, audio, dialogue, scoring or interaction. File names and copy were reviewed for 8.6–7 and 8.11. Section 8.13 remains with the owner.

## Evidence and limits

**Automated.** [Integrity](../../assets-source/meshy/loki/integrity-plume-r6.json) and [replay](../../assets-source/meshy/loki/review-plume-r6.json) cover all 29 actions. This study starts at the round 5 movement scene. It adds three controls for the arc, free end and crest. It redistributes only plume weights on the two coat skins. Original bind transforms, materials, geometry, textures, morphs and sweater weights are unchanged. The main sit has no added controls. On the original skeleton only the first tail rotation differs from the new sit and round 5 high greeting.

- The crest flexes with the pose. The middle and tip follow at different rates with damping, an eased return at clip joins and a floor constraint. Motion is baked into the clips. The [response report](../../assets-source/meshy/loki/plume-response-r6.json) samples the natural coat at 60 Hz and repeats the solve with spring follow turned off.
- With the body motion held equal, the tip reaches halfway about 20 ms later on the sit and 81 ms later on the lift into the greeting. The tip settles within 1 mm of standing by frame 231 of 232 on the sit and 88 of 90 on the greeting. The seated loop and action joins match. The plume edge stays at least 0.19 mm above the plane in Blender. The seated coat reaches −1.35 mm, including −1.30 mm at the rump.
- A fresh build reproduced the GLB byte for byte. Replay across 1,770 frames on seven meshes differed by at most 0.011 mm from the scene. Comparing both exports over 5,405 samples on the other 25 actions gave a peak difference of 0.001 mm on keys and 0.107 mm between them. The added controls compensate for the transferred weights on those actions.

**Emulated.** Chrome, Babylon 8.56.2, WebGL 2, balanced quality at 720 × 720. The prepared model is 3,015,824 bytes. At 30 and 60 Hz in the engine the plume edge reaches −0.11 mm in the seat and clears the boards by over 104 mm in the greeting. The seated rump reaches −1.46 mm. Rear paw minima in the greeting range from −1.72 to +0.62 mm. Largest turns per frame at 30 Hz are 12.89° sitting and 10.79° greeting. The tip patch moves vertically through 4.16 mm in the seated hold and 24.45 mm in the high hold. In the earlier high hold that span was about 1.25 mm.

**Real device.** No Fold6 or iPhone checks. Owner approval, pack integration, outfits and use at home are open.

## Reproduce

Use the repository root with Blender 5.3.1, Git LFS inputs and dependencies installed. Re-screen any new encodes.

```bash
B="C:/Program Files/Blender Foundation/Blender 5.3/blender.exe"
M=scripts/assets/meshy
d=assets-source/meshy/loki
work=$(mktemp -d)
"$B" --background --factory-startup --python-exit-code 1 --python "$M/round5_clips.py" -- loki --steps "$d/plume6-steps.json" --work "$work"
node "$M/check-motion.mjs" "$d/plume6-steps.json" "$work/combined.glb"
cmp "$work/combined.glb" "$d/combined-plume-r6.glb"
"$B" --background --factory-startup --python-exit-code 1 --python "$M/plume_review.py" -- "$d/plume6-steps.json" "$d/combined-plume-r5.blend" "$d/combined-plume-r6.blend" "$work/response.json"
node scripts/assets/capture/capture.mjs "$d/capture-plume-r6.json" --port 5374
```
