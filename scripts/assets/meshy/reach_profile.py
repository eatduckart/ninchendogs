"""Compare top outlines in profile at every reach key, in millimetres.

Run with Blender from the repo root. Supply the profile recipe and a scratch
output file. A valley is the height of the lower of two flanking peaks above
the coat between them. Measure at shared fractions of standing height to
compare the paths on rigs of different sizes. This supplements visual review.
"""

import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc
import motion_tools as mt


def inspect_scene(row):
    path = mc.repo_path(row["scene"])
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(path))
    arm, coat = [bpy.data.objects[row[k]] for k in ("armature", "coat")]
    mc.silence_animation([arm, coat.data.shape_keys])
    mt.reset_basis(arm)
    mt.frame_set(0)
    forward = arm.matrix_world.to_3x3() @ Vector(row["forward"])
    forward.z = 0
    axis = np.asarray(forward.normalized())
    height = row["heightMm"]
    # A window one twentieth of standing height smooths out individual curls.
    stations = np.arange(6, 53) / 100
    centres = stations * height
    result = {}
    for key, name in row["actions"].items():
        mt.reset_basis(arm)
        act = bpy.data.actions[name]
        mc.assign_action(arm, act)
        mc.play_on_meshes(act, [coat])
        samples = []
        for f in range(math.ceil(act.frame_range[0]), math.floor(act.frame_range[1]) + 1):
            mt.frame_set(f)
            points = mt.coords(coat) * 1000
            y = points @ axis
            z = points[:, 2]
            # Project the upper surface onto regularly spaced forward bins.
            pos = np.rint(y / height * 100).astype(int)
            mask = (pos >= 4) & (pos <= 54)
            bins = np.full(51, -np.inf)
            np.maximum.at(bins, pos[mask] - 4, z[mask])
            line = np.lib.stride_tricks.sliding_window_view(bins, 5).max(axis=1)
            if not np.isfinite(line).all():
                raise ValueError(f"Review the profile window at frame {f}")
            # Valley centres between 18% and 41% forward. Search up to 18% either way.
            depths = [min(max(line[max(0, i-18):i+1]), max(line[i:i+19])) - line[i]
                      for i in range(12, 36)]
            jaw = arm.matrix_world @ arm.pose.bones[row["jaw"]].head
            samples.append((f, 1000 * jaw.z, max(depths), line))
        lowest = min(samples, key=lambda v: v[1])
        result[key] = {
            "clip": name, "lowestJawFrame": lowest[0],
            "outlineAtLowestJawMm": lowest[3].round(2).tolist(),
            "valleyAtLowestJawMm": round(float(lowest[2]), 2),
            "maxValleyMm": round(float(max(v[2] for v in samples)), 2),
            "valleyMmByFrame": [round(float(v[2]), 2) for v in samples],
        }
    return {"scene": row["scene"], "forwardMm": centres.round(2).tolist(), "motions": result}


if __name__ == "__main__":
    args = mc.parse_args([], {"steps": None, "out": None})
    spec = mc.read_json(mc.repo_path(args.steps))
    mc.write_json(args.out, {k: inspect_scene(v) for k, v in spec.items()})
