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

Top level: `outDir` (required), `fps` (30), `size` (720, square), `quality` (`low`, `balanced`,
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
bounds and eye centre, transition, floor speed, renderer (Babylon, GPU, browser, quality), and the
output's size and SHA-256. The same job on the same machine gives byte-identical frames and MP4s.

## Differences from the home screen

The camera: a level studio view of one dog instead of the fixed high diorama camera, and the dog
turns to face the camera's azimuth (the camera always looks along -Z, so the room's sun and fill
light the dog from the same side of the picture as in the game). The background: the room's oak
floor and plaster wall with its baseboard, not the furnished room; the floor texture repeats here
(the room's painted textures clamp at their edge, so in the room the planks show over the first
2 m only). One render pixel per CSS pixel at 720 px; a phone renders more pixels per dog.
No look-at target (the gaze rests), no petting, no other dog.
