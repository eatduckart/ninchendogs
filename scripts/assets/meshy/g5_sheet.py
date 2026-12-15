"""Screening sheet for G5 videos: decodes MP4s (Blender's own FFmpeg, through the sequencer) and
lays evenly spaced frames out in rows, one row per video, so a pair can be judged side by side.
This checks the encoded files themselves, not the frames they were made from.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/g5_sheet.py -- <out.png>
      <a.mp4> [<b.mp4> ...] [--frames 6] [--tile 240] [--at 1,40,80 (exact frames, 1-based)]

Writes <out>.json: per video the decoded frame count, frame rate, size and the frames shown.
"""

import json
import os
import sys
import tempfile

import bpy

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402

GAP = 4


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {"frames": 6, "tile": 240, "at": None}
    pos = []
    i = 0
    while i < len(argv):
        if argv[i].startswith("--"):
            key = argv[i][2:]
            opts[key] = argv[i + 1] if key == "at" else int(argv[i + 1])
            i += 2
        else:
            pos.append(argv[i])
            i += 1
    if len(pos) < 2:
        raise SystemExit("usage: -- <out.png> <a.mp4> [<b.mp4> ...] [--frames 6] [--tile 240]")
    out_png, videos = os.path.abspath(pos[0]), [os.path.abspath(p) for p in pos[1:]]
    n, tile = opts["frames"], opts["tile"]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.render.use_sequencer = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    se = sc.sequence_editor_create()
    tmp = tempfile.mkdtemp(prefix="g5_sheet_")
    rows, report = [], []
    for r, video in enumerate(videos):
        for s in list(se.strips):
            se.strips.remove(s)
        strip = se.strips.new_movie(name=f"v{r}", filepath=video, channel=1, frame_start=1)
        total = strip.frame_final_duration
        w, h = strip.elements[0].orig_width, strip.elements[0].orig_height
        sc.render.resolution_x, sc.render.resolution_y = w, h
        sc.render.resolution_percentage = 100
        sc.render.fps = int(round(getattr(strip, "fps", 30) or 30))
        if opts["at"]:
            picks = [min(total, max(1, int(x))) for x in opts["at"].split(",")]
        else:
            picks = sorted({1 + round((total - 1) * k / (n - 1)) for k in range(n)}) if n > 1 else [1]
        tiles = []
        for f in picks:
            sc.frame_set(f)
            p = os.path.join(tmp, f"r{r}_f{f}.png")
            sc.render.filepath = p
            bpy.ops.render.render(write_still=True)
            img = bpy.data.images.load(p)
            img.scale(tile, tile)
            arr = np.empty(tile * tile * 4, dtype=np.float32)
            img.pixels.foreach_get(arr)
            bpy.data.images.remove(img)
            tiles.append(arr.reshape(tile, tile, 4))
        rows.append(tiles)
        report.append({"video": os.path.basename(video), "decodedFrames": total, "fps": getattr(strip, "fps", None),
                       "size": [w, h], "seconds": round(total / (getattr(strip, "fps", 30) or 30), 3),
                       "framesShown": picks, "bytes": os.path.getsize(video)})
    cols = max(len(t) for t in rows)
    W = cols * tile + (cols + 1) * GAP
    H = len(rows) * tile + (len(rows) + 1) * GAP
    sheet = np.full((H, W, 4), 0.18, dtype=np.float32)
    sheet[:, :, 3] = 1.0
    for r, tiles in enumerate(rows):
        y0 = GAP + (len(rows) - 1 - r) * (tile + GAP)  # Blender pixel rows run bottom to top
        for c, arr in enumerate(tiles):
            x0 = GAP + c * (tile + GAP)
            sheet[y0:y0 + tile, x0:x0 + tile, :] = arr
    img = bpy.data.images.new("sheet", W, H, alpha=True)
    img.pixels.foreach_set(sheet.ravel())
    img.filepath_raw = out_png
    img.file_format = "PNG"
    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    img.save()
    with open(out_png[:-4] + ".json", "w", encoding="utf-8", newline="\n") as fh:
        json.dump(report, fh, indent=1)
        fh.write("\n")
    print("[g5_sheet] " + json.dumps(report))


main()
