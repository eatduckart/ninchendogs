"""PNG frame sequences to H.264 MP4 with Blender's own FFmpeg, as the round-1 comparison renders
were encoded (scripts/assets/meshy/render_g5.py encode_mp4: a sequencer-only scene, Standard view
transform, no colour change on the way, MPEG-4 container, H.264, the g5Studio encoder settings).

Usage (capture.mjs runs it):
  blender --background --factory-startup --python scripts/assets/capture/encode_mp4.py -- <list.json>

<list.json> is a JSON array of jobs:
  {"frames": [<png path>, ...], "out": <mp4 path>, "size": 720, "fps": 30,
   "crf": "MEDIUM", "preset": "GOOD", "gop": 30}
Every frame of one job sits in one folder. Prints one "[encode_mp4] wrote <path>" line per job.
"""
import json
import os
import shutil
import sys

import bpy


def encode(job):
    frames = job["frames"]
    folder = os.path.dirname(frames[0])
    for stale in os.listdir(folder):
        if stale.startswith("enc_") and stale.endswith(".mp4"):
            os.remove(os.path.join(folder, stale))
    enc = bpy.data.scenes.new("capture_encode")
    enc.render.resolution_x = job["size"]
    enc.render.resolution_y = job["size"]
    enc.render.resolution_percentage = 100
    enc.render.fps = job["fps"]
    enc.view_settings.view_transform = "Standard"
    enc.view_settings.look = "None"
    se = enc.sequence_editor_create()
    strip = se.strips.new_image(name="frames", filepath=frames[0], channel=1, frame_start=1)
    for p in frames[1:]:
        strip.elements.append(os.path.basename(p))
    enc.frame_start = 1
    enc.frame_end = len(frames)
    r = enc.render
    r.use_sequencer = True
    r.image_settings.media_type = "VIDEO"
    r.image_settings.file_format = "FFMPEG"
    ff = r.ffmpeg
    ff.format = "MPEG4"
    ff.codec = "H264"
    ff.constant_rate_factor = job["crf"]
    ff.ffmpeg_preset = job["preset"]
    ff.gopsize = job["gop"]
    ff.audio_codec = "NONE"
    r.filepath = os.path.join(folder, "enc_")
    with bpy.context.temp_override(scene=enc):
        bpy.ops.render.render(animation=True, scene=enc.name)
    produced = [f for f in os.listdir(folder) if f.startswith("enc_") and f.endswith(".mp4")]
    if len(produced) != 1:
        raise SystemExit(f"[encode_mp4] expected one video in {folder}, found {produced}")
    os.makedirs(os.path.dirname(os.path.abspath(job["out"])), exist_ok=True)
    if os.path.exists(job["out"]):
        os.remove(job["out"])
    shutil.move(os.path.join(folder, produced[0]), job["out"])
    bpy.data.scenes.remove(enc)
    print(f"[encode_mp4] wrote {job['out']}")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(argv) != 1:
        raise SystemExit("usage: blender --background --factory-startup --python encode_mp4.py -- <list.json>")
    with open(argv[0], encoding="utf-8") as fh:
        jobs = json.load(fh)
    for job in jobs:
        encode(job)


main()
