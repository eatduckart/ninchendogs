# G5 · Loki’s phone pack

The owner approved the sit and plume in round 7. This draft prepares that set for the in-game review. Hold for the shared changes below, green CI and phone review.

## What goes into the pack

The [source record](../../assets-source/dogs/SOURCES.json) pins the unmodified round 7 file to `98c039a`. The [recipe](../../assets-source/dogs/loki/recipe.json) keeps 20 clips. They cover 16 direct bindings, including the complete sit and lie, higher greeting, eat loop, sniff, pick-up, drop, carry and chew. Nine actions retain their existing fallbacks. The game blends into the eating loop. Unbound takes and alternate transitions stay in the source. Save ids, traits, speeds, visual yaw, palettes and outfit choices are unchanged.

The model is **2,271,364 bytes** with no allowance. The two coats are mutually exclusive. The 48,733 stored triangles break down as follows.

| Visible outfit | Coat | Sweater | Eyes and lids | On screen |
| --- | ---: | ---: | ---: | ---: |
| Natural | 23,739 | 0 | 1,256 | 24,995 |
| Everyday, Halloween, Christmas or winter | 18,739 | 4,999 | 1,256 | 24,994 |

The build protects the face, feet and plume during simplification and accounts for joint weights on the knit. A feathered change to 323 skin rows on the fitted coat helps it follow the collar and sleeve. The source mesh, knit design and colours are untouched. In three 512 px projections across 214 reach frames, the largest isolated upper-coat patch shrank from 210 to 12 pixels. In enlarged views a little white still shows near the cuff and briefly at the collar. The fitted source has a small opening under one eye that is easiest to see in extreme close-up. Check the fit on the phone.

## Motion and contact

- **Sit and plume.** The [measurements](measurements.json) match the approved lower lean at 38.065° above horizontal. Rear contact spans 121 mm on both coats. The four paws are within 0.04 mm of the floor. The seated rump fur overlaps by 1.238 mm as in review. The extra plume joints follow the approved motion. The neutral plume reaches −0.035 mm. The higher greeting settles gently.
- **Steps.** The largest tracked joint position difference from the optimized review model was under 0.001 mm. A brief 4.514 mm sprint overlap at the rear paw matches round 7. The rise through the lie reaches 4.199 mm of overlap on the natural coat and 3.972 mm in the sweater. No visible change to the supporting steps. A small angular tuft can show behind the foreleg in an enlarged side view.
- **Grip.** The [socket check](../../assets-source/meshy/loki/grip.json) covers both coats. Pick-up and drop adjust only the grip transform around frames 11–13. In the centred check the ball, chicken, rope and macaron clear by at least 1.68, 5.86, 6.36 and 4.65 mm respectively, rounded to 0.01 mm. All four stay with the muzzle during carry and chew. The ball and macaron hide some of the nose from certain angles. These shots cover carrying and chewing. The simulation still transfers the toys too late.

## Integration requests for Claude

1. **Paw check.** In `src/engine/backPaws.test.ts`, extend `PAW_NAME` to `/^(?:hind[._]paw|rearToe)[._][LR]$/`. The actor already locates both paws. The old test matcher recognizes only the earlier joint names.
2. **Toys.** Add `readonly contactSeconds?: number` to the once branch of `ActionBinding` in `src/dogs/types.ts`, defaulting to clip end. Set both gestures here to 12/30 s. Transfer holding and heldBy once at that cue and let the gesture finish. The current 0.8 s transfer moves the toy 203–218 mm in a tick. Align the approach with the grip 0.232 m forward, turn towards the toy and ease the remaining pose and floor difference. Preserve the toy’s heading on release. Timing alone leaves about 4 cm at pick-up.
3. **Meals.** Align the final pose facing the bowl **0.260 m from its centre** and ease out the additional look target while eating. The normal arrival tolerance can leave another 5 cm. With only distance corrected the head still missed the food. With both adjustments the simulation touched the shrinking food on 14 frames and cleared the rim throughout. The full-bowl capture shows 33 frames touching food and none touching the bowl on either coat.
4. **Seated movement.** The standing mood offsets can push the plume 14.18 mm through the floor in the excited sit. Smoothly reduce just the procedural tail height and wag as the sit settles. A trial at 5% strength limited overlap to 0.78 mm across 13 moods. Keep the authored plume and standing expression. If a per-pack opt-in is needed, propose `readonly seatedTailGain?: number` on `DogPack`, default 1.

No shared contract, engine, simulation, test or registry edits are included.

## Evidence on 2026-12-16

**Automated.** Two builds matched byte for byte. Typecheck, lint, 85 pack checks, 74 Firestore emulator tests, production build and 18 Chrome smoke tests passed. With the original source fixtures available, 797 of 799 unit tests passed. The two outstanding assertions use the old paw matcher. Changing just that expression in memory gave 799 of 799. This experiment is separate from CI.

**Emulated.** The asset viewer loaded all three packs. Independent section 8 screening covered all [29 captures](captures.json) in local `/watch`, 3,974 frames at 30 or 60 Hz, with matching video and model hashes. The long views show blinks reopening. Breathing is subtle under the knit, especially when standing. Check small details at the lower hem during the greeting and a tiny white fleck behind the front opening in the seated Christmas profile. The reach shots show the gesture without a toy. These are private checks, with no owner-facing footage attached.

Local Chrome covered the branch roster and both new builds together. Verified 344 × 882, 390 × 844 and 884 × 1104, rotation, touch, cards, retry with both dogs, outfit controls, reload and prior saves. The wardrobe matrix covered 1,440 combinations. The lab exercised all 25 actions, 13 moods and 66 paused checks per dog across normal and reduced motion, including breathing and full blinks. The dev display counts both coats and repeats the plain control. The dev follow view can overlap the Care tray at 344 px. The default camera stayed clear. An immediate reload under a second can restore the previous outfit. The choice persisted after 1.3 seconds.

**Real device.** Hosted phone preview, Fold6, iPhone and the owner’s in-game gate are pending. Recheck toys, bowl alignment, seated moods, outfit seams and breathing in that preview.

## Reproduce

Run from the repo root with LFS sources and dependencies present. Keep the local capture cache private.

```bash
npm run assets:dogs -- loki
npm run check:packs
npm run assets:view -- --port 5373
node scripts/assets/meshy/check-grip.mjs loki --seed 2
for part in coat knit stride-coat stride-knit wardrobe toys; do
  node scripts/assets/capture/capture.mjs "assets-source/meshy/loki/pack-check-$part.json" --port 5353
done
npm run check
```
