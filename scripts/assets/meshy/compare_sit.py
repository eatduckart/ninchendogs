"""Compare the same joint centres in the reference, previous and new sits.

Run in Blender from the repository root with -- <comparison.json> <new report>.
Measure the fold in 3D, separately from how the long coat contacts the floor.
"""

import json
import math
import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc
import motion_tools as mt
import skin_review as sr


def rounded(x):
    return round(float(x), 3)


def leg(arm, hip, side):
    def centre(joint):
        name = joint.format(side=side)
        return arm.matrix_world @ arm.pose.bones[name].head * 1000

    thigh = centre(hip)
    knee = centre("rearLwr.{side}")
    hock = centre("rearHorselink.{side}")
    paw = centre("rearFoot.{side}")
    forward = arm.matrix_world.to_3x3() @ Vector((0, -1, 0))
    forward.z = 0
    forward.normalize()
    return {
        "kneeDeg": rounded((thigh - knee).angle(hock - knee) * 180 / math.pi),
        "hockDeg": rounded((knee - hock).angle(paw - hock) * 180 / math.pi),
        "shinMm": rounded((knee - hock).length),
        "hockBehindKneeMm": rounded((knee - hock).dot(forward)),
        "pawAheadOfHockMm": rounded((paw - hock).dot(forward)),
        "hockHeightMm": rounded(hock.z),
    }


def measure(row):
    path = mc.repo_path(row["scene"])
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(path))
    arm, coat = (bpy.data.objects[row[k]] for k in ("armature", "coat"))
    mc.silence_animation([arm, coat.data.shape_keys])
    mt.reset_basis(arm)
    mt.frame_set(0)
    patches, _ = sr.skin_patches(arm, coat, mc.read_json(mc.repo_path(row["regions"])))
    act = bpy.data.actions["authored_sit"]
    mc.assign_action(arm, act)
    mc.play_on_meshes(act, [coat])
    frames = list(range(int(act.frame_range[0]), int(act.frame_range[1]) + 1))
    samples = []
    for f in frames:
        mt.frame_set(f)
        points = mt.coords(coat) * 1000
        values = {side: leg(arm, row["hip"], side) for side in ("L", "R")}
        values["skinMinMm"] = {
            k: rounded(points[patches[k], 2].min()) for k in ("hindLeft", "hindRight", "rump")
        }
        samples.append(values)
    ranges = {}
    for group in samples[0]:
        ranges[group] = {}
        for key in samples[0][group]:
            xs = [s[group][key] for s in samples]
            ranges[group][key] = [min(xs), max(xs)]
    return {
        "scene": row["scene"], "sha256": mc.sha256_file(path), "frames": len(samples),
        "hipJoint": row["hip"], "ranges": ranges,
    }


if __name__ == "__main__":
    job, output = mc.script_args()
    recipe = mc.read_json(job)
    results = {label: measure(row) for label, row in recipe.items()}
    with Path(output).open("x", encoding="utf8", newline="\n") as f:
        json.dump(results, f, indent=2, allow_nan=False)
        f.write("\n")
