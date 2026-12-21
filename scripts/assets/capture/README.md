# Motion capture (game look)

Renders a dog model's animation clips exactly as the game draws them, to H.264 MP4 videos and PNG
stills, for motion review in the shipped look. The page (`page/capture.ts`) builds every dog with
the game's own `createDogActor` (soft cel, outline, pose sampler, clip mixer, mood layer, breathing
and blinking), the home room's materials and `createHomeLighting`, and the game's `createEngine`
options, in installed Chrome driven by Playwright. Every frame is stepped at an exact time (no wall
clock), read back from the canvas and encoded with Blender's FFmpeg (`encode_mp4.py`, the round-1
encoder settings from `scripts/assets/meshy/dogs.json` `g5Studio.encoder`). Nothing here names a
dog; dogs come from the job file and the pack registry.

```
npm run assets:capture -- <job.json> [--port 5361] [--only shotA,shotB] [--keep-frames] [--no-video] [--software] [--headed]
node scripts/assets/capture/capture.mjs <job.json> ...      (same thing)
```

- `--port` 5320 to 5399 (default 5361). The tool starts and stops its own Vite server there and its
  own Chrome, so two runs on different ports can work at once.
- `--only` renders the named shots only. `--keep-frames` also keeps each video's PNG frames in
  `<outDir>/<shot>.frames/`. `--no-video` skips encoding and keeps the frames there.
- `--software` draws with SwiftShader instead of the GPU; `--headed` shows the browser.
- Needs Blender 5.3 at its default path (or `BLENDER_EXE`) for MP4s.

## Job file

Relative paths resolve from the repo root.

```json
{
  "outDir": "C:/.../scratchpad/g5b/<label>/renders",
  "fps": 30, "size": 720, "quality": "balanced", "transition": "blend", "wallDistanceM": 1.5,
  "models": {
    "<model name>": {
      "glb": "assets-source/meshy/<id>/combined-r2.glb",
      "prepare": { "recipe": "assets-source/dogs/<id>/recipe.json" },
      "pack": "<id>",
      "bones": { "root": "root", "neck": "neck_01", "head": "head", "tail": ["tail1", "tail4"] },
      "blink": ["Blink"], "lids": ["LidQuarter", "LidHalf", "LidThreeQuarter"],
      "breath": "Breath", "breathBone": "chest",
      "idleClip": "meshy_idle01", "blinkClip": null,
      "visualYaw": 0, "heightM": 0.4, "coatGrade": false,
      "outfit": "none", "showOnly": ["..."], "hide": ["..."],
      "seed": "<id>", "frameFrom": "<other model name>"
    }
  },
  "shots": [
    { "name": "walk__r2", "model": "<model name>", "camera": "side",
      "clips": [{ "clip": "meshy_walk", "repeat": 6 }], "floorSpeed": "walk" },
    { "name": "idle-to-walk__r2", "model": "<model name>", "camera": "three-quarter",
      "clips": [{ "clip": "meshy_idle01" }, { "clip": "meshy_walk", "repeat": 3 }], "window": [1.5, 4.5] },
    { "name": "sit__r2", "model": "<model name>", "posture": "sit",
      "clips": [{ "clip": "meshy_sit_down" }, { "clip": "meshy_sit", "loop": true }] },
    { "name": "portrait__r2", "model": "<model name>", "camera": "portrait",
      "still": { "clip": "meshy_idle01", "atSeconds": 2.5 } }
  ]
}
```

Top level: `outDir` (required), `fps` (30), `size` (720 CSS pixels, square), `deviceScaleFactor`
(1 by default; the selected game tier caps the render pixel ratio), `quality` (`low`, `balanced`,
`high`: the game's tiers; `balanced` is what phones start on), `transition` (default for shots),
`wallDistanceM` (default for shots).

A model:
- `glb` (required): the file. `prepare.recipe`: first build it with the production steps of
  `optimize-glb.mjs` (`optimizeModel`: the recipe's triangle caps, base colour only as WebP,
  quantisation, meshopt) into `.cache/prepared/` (the recipe's own `source` is ignored), so a
  candidate looks exactly as it would ship. Shipped models (`public/dogs/<id>/model.glb`) need no
  `prepare`.
- `pack`: start from that registered pack: bones, blink, lids, breath, visual yaw, height, coat
  grade, idle and authored blink clip, outfits and the blink rhythm. Every field below overrides it.
- `bones`: `root`, `neck`, `head` must name nodes (defaults: the pack's, else nodes named `root`
  and `head`); `earL`, `earR`, `tail`, `jaw`, `carrySocket` are optional (absent ones are skipped).
- `blink` (required without a pack): morph name(s) that close the eyes. `lids`: graded lid morphs.
- Breathing (one or the other): `breath` names a breath morph; `"breath": null` turns it off. Without a breath morph
  the engine swells the neck's parent bone; `breathBone` names that bone and, unless `bones.neck`
  is given, picks the neck as its child on the way to the head (it must be the neck's parent).
- `idleClip`: the clip the dog is built and grounded in, and framed from (default the pack's idle,
  else the first clip with "idle" in its name). `blinkClip`: an authored blink every procedural
  blink replays (default the pack's, when the file has it).
- `outfit` (`none` by default; a pack outfit id; `seasonal` depends on today's month), `showOnly`
  and `hide` (node names) choose what is drawn.
- `seed`: what the blink and breath rhythm is seeded from (default the pack id, else the model
  name), so two models of one dog blink alike. `frameFrom`: frame with another model's bounds, so
  two models of one dog frame identically.

A shot:
- `name` (letters, digits, `-`, `_`, `.`), `model`.
- `camera`: `three-quarter` (round 1's: 35 degrees to the dog's right, 9 degrees down, 50 mm,
  fitted to the bounds), `side` (the dog's right side, 4 degrees down, 50 mm, whole body) or
  `portrait` (85 mm, 30 degrees right, 8 degrees up, 2.2 dog heights from a point just above the
  eyes; a still follows the eyes in its pose). `cameraOverrides`: `azimuthDeg`, `elevationDeg`,
  `lensMm`, `fill` (share of the half frame the bounds may reach), `distanceHeights`,
  `aimAboveEyesHeights`.
- Either `clips`: `[{ "clip", "repeat", "loop" }]` played in sequence (each clip from its start; a
  sequence change cross-fades over the engine's 0.25 s blend, or cuts with `"transition": "cut"`),
  with an optional `window: [startS, endS]` (the frames before it are still played, unseen, so
  breathing and blinking are as they would be); or `still: { "clip", "atSeconds", "loop" }`, one
  PNG at that clip time (played from the clip's start; if a blink lands on it, the dog rests a few
  frames first and it is played again, recorded as `prerollFrames`).
- How each clip plays (see "Clips in a sequence" below): `"loop": true` plays it as a loop,
  `"loop": false` as a one-shot that rests on its last frame. Leave it out to let the tool choose.
- `floorSpeed`: m/s the floor slides back under the dog (it stays in place), or a gait action of the
  model's pack (`walk`, `trot`, `run`, `carry`) for that binding's speed. Default 0.
- `posture` (`stand`, `sit`, `lie`, `nap`, `belly_up`: slows breathing as the game does), `mood`
  (a mood id: the pack's mood pose is layered on; default none, the clip as authored),
  `transition`, `wallDistanceM`.
- `props`: optional context for the shot, a list of the props below. A shot without `props` draws
  exactly as it did before props existed.
- `outfitPreview`: for standing stills only, a temporary code-built garment placed over the
  posed coat. Choose `piece` (`ear-bow` or `back-kerchief`) and `season` (`everyday`, `halloween`,
  `christmas`, `winter`). The ear bow reads the rig's right ear and the kerchief samples the
  upper back. These fitting studies do not enter the game or change the model. The sidecar
  records the piece and fabric swatches. Review a fitted wearable and its motion separately.

## Props

Props give a review something to judge contact against: whether the muzzle reaches the food, whether
raised paws rest on something. They are placed in the dog frame (`[right, up, forward]` metres; the
dog's root stands at the origin, the floor is `up` 0), so a prop keeps its place on the dog whatever
the camera. They cast and receive the room's shadows as its furniture does; framing ignores them,
so a shot with props frames exactly as the same shot without. The bowl and ledge stay in place throughout the shot.

Either give the place directly, or let the tool find it on the dog: `atBone` (a node of the model),
`clip` and `atSeconds` (a time in that clip, played from its start as a still is) name a moment, and
`point` says which point of that bone's part of the body is read there:
- `tip` (the bowl's default): of the vertices that follow the bone with a weight of at least one
  half, the one farthest from the bone's own position. On a jaw bone that is the chin, where the
  mouth meets the food; prefer the jaw to the head, since a full coat or top-knot on the head can
  reach farther from the head's pivot than the nose does.
- `lowest` (the ledge's default): the lowest vertex of the bone and every bone below it. On a front
  leg bone that is the underside of the paw. A toe bone with no vertices of its own reports so; name
  the bone above it.
- `pivot`: the bone's own position.

### Bowl

The home's food bowl and food, built by the game's own `buildProps` (`src/scenes/home/props.ts`)
and filled by its `setBowls`, so it looks as it does at home.

```json
{ "type": "bowl", "atBone": "<jaw bone>", "clip": "<eat clip>", "atSeconds": 1.0 }
{ "type": "bowl", "position": [0, 0, 0.42], "food": "salmon", "foodLeft": 0.5 }
```

- `position`: the bowl's centre (the base of the bowl; keep `up` at 0 for the floor), or
- `atBone`, `clip`, `atSeconds` (and `point`): the bowl stands on the floor with its centre right
  under that point, so the mouth is over the food at that moment. `offset` (`[right, up, forward]`,
  metres) nudges it from there.
- `food`: a food id (`kibble` by default, `salmon`, `chicken`, `biscuit`) or `null` for an empty
  bowl; `foodLeft`: 0 to 1 (default 1, a full heap).
- `foodLook`: `heap` (default) or `pieces` for the G25 individual shapes, using the same
  meshes and portion count as the room.

The bowl's rim is 0.085 m high; the food heap tops out a little under 0.07 m.

### Ledge

A soft block in one of the home's bed fabrics, square to the dog and centred on its midline, for a
paws-up greeting to rest on or against (as a small dog greets someone on a sofa: chest close to the
front, paws on the seat).

```json
{ "type": "ledge", "heightM": 0.3, "distanceM": 0.12 }
{ "type": "ledge", "atBone": "<front lower leg bone>", "clip": "<paws-up clip>", "atSeconds": 1.2 }
{ "type": "ledge", "atBone": "<front lower leg bone>", "clip": "<paws-up clip>", "atSeconds": 1.2, "clearOf": "clip", "material": "sage" }
```

- `heightM`: the top, above the floor. `distanceM`: the near face, ahead of the dog's root (it may be
  below zero: raised paws often come back over the root). Both are needed unless `atBone` is given.
- With `atBone`, `clip`, `atSeconds` (and `point`, default `lowest`): the top is at the paw's
  underside at that moment, and the near face `gapM` (default 0.01 m) in front of the farthest-forward
  part of the body that is lower than the top. `clearOf`: `moment` (default; the body at that moment
  only, so the paw lands on the top as the pose would rest there) or `clip` (the body at every frame
  of the clip from its start, so a video of the whole greeting never shows the dog passing into the
  ledge; the paws then reach it only if the pose really carries them forward). `heightM` or
  `distanceM` given as well win over the measured ones.
- `widthM` (across the dog, default 0.5), `depthM` (default 0.3), `material` (`linen` by default,
  `chambray`, `sage`, `sageDark`, `cushion`: the beds' fabrics).

From the side camera the ledge stands beside the dog in the picture and hides nothing of it; from the
three-quarter camera it hides what of the dog is lower than its top and behind it, so judge legs from
the side. With `clearOf` left at `moment`, frames of a video where the dog stands may show it inside
the ledge; use a still or a window at the resting moment, or `"clearOf": "clip"` for a whole video.
The paws-up framing comes from the standing idle, so a raised head may leave the top of the frame;
`cameraOverrides: { "fill": 0.6 }` widens it.

A shot with both:

```json
{ "name": "greet-side__r3", "model": "<model name>", "camera": "side", "cameraOverrides": { "fill": 0.6 },
  "clips": [{ "clip": "<idle clip>" }, { "clip": "<paws-up clip>" }], "window": [3.5, 7],
  "props": [{ "type": "ledge", "atBone": "<front lower leg bone>", "clip": "<paws-up clip>", "atSeconds": 1.2, "clearOf": "clip" }] }
```

The sidecar's `props` lists each prop as placed, and for a measured one where it came from: the
bone, clip, time and point, the point measured (`measured`), the bone's position, how many vertices
were read, how far forward the body reaches below the point (`bodyFrontBelowM`), and for a bowl
`pointAboveFloorM` (compare it with the rim and the food), for a ledge `pointOverLedgeM` (how far the
paw reaches over the near edge; below zero, it stops short of the ledge). The same lines are printed
as the run goes. Placing a prop plays the clip once (twice for `"clearOf": "clip"`) before the shot.

## Clips in a sequence

Each clip is played the way the game plays it (`src/engine/clipTiming.ts` `cueFor` and
`src/engine/clipMixer.ts` `stepMix`), so a hand-over looks as it will in the game:

- A **loop** (a loop or gait action, or a posture's hold) wraps round, and keeps moving while it
  fades out under the next clip.
- A **one-shot** (a `once` action, or a posture's enter or exit) is seeked to
  `min(elapsed, seconds)`: it rests on its last frame, and while the next clip blends in over the
  0.25 s fade it holds that pose. It never wraps back to its first frame, so a sit-down followed by
  the sit stays down through the blend instead of rising toward a stand for a few frames.

Without `"loop"`, the first rule that applies decides: a clip repeated more than once loops; the
last clip loops (nothing follows it, and within the shot it looks the same either way); the
model's idle clip loops; a clip the model's pack binds plays as that binding does (`once`, enter
and exit as one-shots; loops, gaits and holds as loops); any other clip followed by another plays
as a one-shot (it is taken as leading into the next, as enter clips do). A clip with `"loop": false`
and `repeat` above 1 plays once and then rests on its last frame for the rest of its time.

`"transition": "cut"` still works: the fade finishes within the hand-over frame. That frame also
moves breathing and blinking on by the 0.25 s fade rather than one frame, as before.

The sidecar records each clip's `playedAs` (`loop` or `once (rests on its last frame)`) and
`playedAsFrom` (`job`, `repeated`, `last in sequence`, `idle clip`, `pack binding` or
`followed by another clip`).

Before this, every clip was bound as a plain loop, so a one-shot followed by another clip wrapped to
its first frame during the blend; round-2 renders worked round it with `"transition": "cut"`.
`"loop": true` on every clip reproduces that older behaviour, for comparison.

## Output

Per shot `<outDir>/<shot>.mp4` or `<shot>.png`, and `<shot>.json`: the model (source path and
SHA-256, rendered file SHA-256 and size, recipe, pack, bones, blink, breath, outfit), the clips with
their seconds, start and end times and how each was played, fps, size, the window and frame count, eye closure (blinks
seen, longest closed stretch), camera (preset, lens, field of view, distance, positions), framing
bounds and eye centre, transition, floor speed, renderer (Babylon, GPU, browser, quality), props
(only when the shot has any), and the output's size and SHA-256.

Compare videos by their frames (`--keep-frames`). Blender's FFmpeg writes the encode date
into the MP4 to the second, so two encodes of the same frames can have different hashes.

Video capture waits for the outline shader again after posing frame zero. This includes
the morphs active in motion and keeps the clock still while the shader compiles. Older
captures may start without the fine coat outline for the first 12 or 13 frames.

## Differences from the home screen

The camera: a level studio view of one dog instead of the fixed high diorama camera, and the dog
turns to face the camera's azimuth (the camera always looks along -Z, so the room's sun and fill
light the dog from the same side of the picture as in the game). The background: the room's oak
floor and plaster wall with its baseboard, not the furnished room; the floor texture repeats here
(the room's painted textures clamp at their edge, so in the room the planks show over the first
2 m only). One render pixel per CSS pixel at 720 px by default. Setting a phone device ratio
uses the selected tier's game scaling; choose a rendered square with an even side for H.264.
No look-at target (the gaze rests), no petting, no other dog. Props are the home's food bowl and a
block in its bed fabric, placed against the dog rather than at the room's spots.

### Carrying a toy

Give a carry shot one prop such as `{"type":"carry","toy":"macaron"}`. The
actor needs a grip. Capture uses the same toy and attachment transform as
the room, following the grip throughout the shot. Check pickup and release
timing separately in the game, where the simulation decides who holds a toy.
