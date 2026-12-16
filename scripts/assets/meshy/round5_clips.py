"""Author the selected actions on a copy. Run in Blender 5.3 from the repository root.

blender --background --factory-startup --python-exit-code 1 --python scripts/assets/meshy/round5_clips.py \
    -- <id> --steps <recipe> --work <new directory>
"""

import importlib
import math
import os
import sys

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc
import motion_tools as mt
import round3_clips as pipeline


def reset(arm, meshes):
    mc.silence_animation([arm] + [o.data.shape_keys for o in meshes])
    mt.reset_basis(arm)
    mt.frame_set(0)


def relative_paths():
    # Fill fixed-length fields before shortening them, including the bytes beyond the terminator.
    for scene in bpy.data.scenes:
        scene.render.filepath = "/" * 1023
        scene.render.filepath = "//"
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type == "FILE_BROWSER" and space.params:
                    space.params.directory = b"/" * 1023
                    space.params.directory = b"//"


def build():
    args = mc.parse_args(["dog"], {"steps": None, "work": None})
    work = os.path.abspath(args.work)
    os.makedirs(work, exist_ok=True)
    if os.listdir(work):
        raise ValueError("Use a fresh directory for this export")
    path = mc.repo_path(args.steps)
    spec = mc.read_json(path)
    source = mc.repo_path(spec["scene"])
    if mc.sha256_file(source) != spec["sha256"] or spec["dog"] != args.dog:
        raise ValueError("Check the source scene and pack")
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(source))
    bpy.context.scene.render.fps = 30
    arm = bpy.data.objects[spec["armature"]]
    coat = bpy.data.objects[spec["coat"]]
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.find_armature() == arm]
    assert coat in meshes
    names = sorted(bpy.data.actions.keys())
    report = {"steps": mc.repo_rel(path), "source": spec["sha256"], "actions": names}
    for step in spec["steps"]:
        reset(arm, meshes)
        params = mc.read_json(mc.repo_path(step["params"])) if "params" in step else {}
        evidence = importlib.import_module(step["module"]).apply(arm, coat, params)
        if "record" in step:
            report[step["record"]] = evidence
        if sorted(bpy.data.actions.keys()) != names:
            raise ValueError("Check action names after " + step["module"])
    reset(arm, meshes)
    import skin_review
    clips = names if spec["review"] == "all" else spec["review"]
    report["clips"] = skin_review.review(arm, coat, clips, mc.read_json(mc.repo_path(spec["regions"])))
    if set(report["clips"]) != set(clips):
        raise ValueError("Check the measurement set")
    reset(arm, meshes)
    relative_paths()
    ctx = {"arm": arm, "meshes": meshes, "report": report, "plan": spec}
    pipeline.export(ctx, args.dog, mc.DEFAULT_CONFIG, work)
    replay = report["roundTrip"]
    if (report["decodeCompare"]["fails"] or replay["actionsChecked"] != len(names)
            or not all(math.isfinite(replay[k]) and replay[k] < 0.05 for k in ("worstMm", "restMaxMm"))):
        raise ValueError("Review the mesh comparison and action replay")
    mc.write_json(os.path.join(work, "review.json"), report)


if __name__ == "__main__":
    build()
