# G5 round 7 · Remy’s pack preparation

**Draft for integration review.** The owner chose the round 6 set. This is a phone build of that set. Hold for the two shared changes below, green CI and a phone preview. Both motion sets have now passed G5. Each pack has a separate draft.

## Model and actions

The [source record](../../assets-source/dogs/SOURCES.json) traces the untouched GLB to commit `168ea7c`. The [recipe](../../assets-source/dogs/remy/recipe.json) keeps 23 of 39 clips, including the round 4 run, round 5 greeting and lie, and round 6 reaches. There are 17 direct actions and eight fallbacks. The optional belly-up sequence settles flat on one side, so section 8 screening held all three of those clips back. Its existing fallback uses the alert lie. The curled nap stays. Save keys, outfits, traits, moods and travel speeds are unchanged.

The phone build is 2,968,852 bytes and 24,983 triangles, down from 4,510,200 bytes and 46,462 triangles. No budget allowance. The coat uses source UV patches with protected blink and paw vertices, an existing 2048-pixel map encoded as WebP at quality 80, and 8-bit normals. Fine coat detail can soften close up. The new preparation options are opt-in per recipe.

## Checks and limits

**Run.** [665 samples](../../assets-source/meshy/remy/run-support-r7.json) cover the stride at 1,200 Hz and a denser 12,000 Hz window around 19/60 s. At that instant the lowest coat moved from −3.856 to +0.210 mm. The right rear paw clears by 0.770 mm. The minimum across the whole sample set is +0.055 mm. Only the four lower-leg translation tracks take offsets, at most 4.066 mm. Tail rotations, phase and duration match the approved run.

**Nap and lie.** The [turn check](../../assets-source/meshy/remy/nap-contact-r7.json) includes 5,104 samples. Vertical root adjustments keep the turning steps within 1 mm of the floor. The hold rests 0.09 mm above it. The curled animation drives the existing small breath shape from 0.5 to 7, giving 4.23 mm of torso travel with the eyes closed. Two tiny triangles turn sharply inside the chest fold at peak inhale. Neither was visible in ray checks or the renders. Check breathing on a small screen, especially on Low. The separate lie retains a brief 6.55 mm coat overlap at entry and 3.87 mm in the hold. No conspicuous clipping in the game captures.

**Grip.** A 36° correction at the socket keeps the toy level at the low pose without moving the muzzle. In the [centred check](../../assets-source/meshy/remy/grip.json) the ball, chicken, rope and macaron clear the floor by 0.09, 1.00, 13.33 and 3.32 mm. All four follow the grip throughout carry. The reach shot shows the gesture without a toy. In the two-dog game the transfer still happens after the lift, moving the toy 277–297 mm in one tick.

## Shared change requests for Claude

1. In `src/dogs/types.ts`, add `readonly contactSeconds?: number` to the once branch of `ActionBinding`. Default to clip end for existing bindings. Use 23/30 s for pick-up and drop, inside the 20–26 frame low hold. In the simulation transfer `holding` and `heldBy` once at the cue and keep playing the gesture to the end. Align the approach with the grip 0.239 m forward, turn to face the toy and ease the remaining distance at contact. Timing alone leaves a gap of several centimetres. Allow for floor height and head tilt, which can take the chicken 0.53 mm below the boards. Recheck all four toys in the game. No registry change is needed.
2. The test-only `PAW_NAME` in `src/engine/backPaws.test.ts` expects the former names. Include both conventions with `/^(?:hind[._]paw|rearToe)[._][LR]$/`. The actor already locates both rear toes by measurement. The test and contracts are untouched here.

## Evidence on 2026-12-16

**Automated.** Repeated builds matched byte for byte. Typecheck, lint, 85 pack checks, 74 rules-emulator tests and 18 Chrome smoke tests passed. The ordinary suite passed 789 of 791. Both outstanding assertions use the old paw matcher. With just the proposed matcher supplied in memory all 791 passed. That experiment is separate from CI.

**Emulated.** The asset viewer loaded all three packs. The [private capture record](measurements.json) covers all 23 clips in 18 shots and 2,420 frames. Local `/watch` used every frame, with independent section 8 review, joint deltas and skinned contact checks. The two stride angles run at 60 Hz. The other shots run at 30 Hz. The largest 30 Hz step was 43.44° on the quick return from the curl, continuous at 60 Hz. The neck stays rounded through the reaches and the paws support the turns. The wider nap view keeps his face in frame. Breathing is subtle in the small view.

Chrome Dog lab covered 25 action choices, 13 moods, the paused and reduced-motion poses, and awake blinks. Phone layouts included 344 × 882, 884 × 1104 and 390 × 844. Checked the retry and paired load, legacy save import and export, outfit choices and seasonal months. Remy has no wearable outfit. This branch keeps the other pack on its current rig and wardrobe. Two existing dev displays count mutually exclusive coats together and repeat the plain choice. The optional follow camera can overlap a caption in the narrow view. The default camera stayed clear.

**Real device.** Fold6 and iPhone checks, the hosted preview, toy handoff acceptance and in-game approval are still open.

## Recheck after the round 7 decision

Rebuilt against main at `a7d88b8` using the common pack tools. The GLB, manifest, grip report and run report reproduced byte for byte. The model hash still starts with `fa5817e7`, so the original motion review covers the delivered frames. Both drafts carry the same shared asset tooling and work independently.

The independent actor check sampled the 665 stride times in each of 13 moods. The floor clearance at 19/60 s was 0.210 mm during active motion. All 8,645 samples stayed above the floor. All 32 gameplay transfers sampled were late. The held toy stayed on the socket while carrying. Head tilt can require up to 3.5 mm of extra floor clearance in other moods. Keep the handoff and matcher requests open. Pack checks and the three-pack viewer passed again. The same two shared assertions still need the matcher update.

## Reproduce locally

Run from the repository root with LFS inputs and dependencies installed. The captures are local review material and need screening before sharing.

```bash
npm run assets:dogs -- remy
npm run check:packs
npm run assets:view -- --port 5374
node scripts/assets/meshy/check-run-support.mjs remy
node scripts/assets/meshy/check-grip.mjs remy
for part in stride motion posture toys; do
  node scripts/assets/capture/capture.mjs "assets-source/meshy/remy/pack-check-$part.json" --port 5355
done
npm run check
```
