"""Keep a run's tail counter-swing in phase. Start from the undelayed keys on the same rig.

blender --background --factory-startup --python-exit-code 1 --python scripts/assets/meshy/run_tail.py \
    -- <id> --steps assets-source/meshy/<id>/run-r4.json --work <fresh scratch directory>
"""

import math
import os
import sys

import bpy
import numpy as np
from mathutils import Quaternion

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc
import motion_tools as mt
import motion_tools_r3 as m3
import round3_clips as pipeline


def smooth_cycle(quats, scale, sigma):
    # The closing key repeats frame zero. Give it no extra weight at the seam.
    if m3.qangle(quats[0], quats[-1]) > 0.1:
        raise ValueError("Expected a closed stride")
    cycle = m3.damp(quats[:-1], scale, lag=0)
    radius = math.ceil(3 * sigma)
    offsets = np.arange(-radius, radius + 1)
    weights = np.exp(-0.5 * (offsets / sigma) ** 2)
    out = []
    for i, centre in enumerate(cycle):
        window = [cycle[(i + j) % len(cycle)].copy() for j in offsets]
        for q in window:
            q.make_compatible(centre)
        out.append(Quaternion(np.average(np.asarray(window), axis=0, weights=weights)).normalized())
    return m3.continuous(out + [out[0]])


def apply_swing(arm, action, frames, spec):
    # Borrow only the action. Keep every other curve, slot and key in the working scene.
    with bpy.data.libraries.load(mc.repo_path(spec["swing"])) as (_, library):
        library.actions = [action.name]
    source = library.actions[0]
    if not source or mt.key_times(source) != frames:
        raise ValueError("The original stride needs the same sample times")
    samples = m3.sample_basis(arm, source, frames)
    mc.assign_action(arm, action)
    bpy.data.actions.remove(source)
    curves = mt.channelbag(action).fcurves
    for name in spec["chain"]:
        turns = [mat.to_quaternion() for mat in samples[name]]
        keys = smooth_cycle(turns, spec["scale"], spec["sigmaFrames"])
        path = arm.pose.bones[name].path_from_id("rotation_quaternion")
        for component in range(4):
            curve = curves.find(path, index=component)
            if not curve or [p.co.x for p in curve.keyframe_points] != frames:
                raise ValueError("Expected a quaternion key on each frame")
            for point, q in zip(curve.keyframe_points, keys):
                point.co.y = q[component]
            curve.update()
    arm.update_tag()


def measure(ctx, action, frames):
    arm, coat, spec = ctx["arm"], ctx["coat"], ctx["spec"]
    mc.assign_action(arm, action)
    sets = {**ctx["pads"], **pipeline.FC["skin_sets"](coat, {"rump": spec["rumpBones"]})}
    low, body = mt.measure(coat, sets, frames)
    chain = spec["chain"]
    directions, rotations = [], []
    for frame in frames:
        mt.frame_set(frame)
        bones = arm.pose.bones
        directions.append((bones[chain[-1]].tail - bones[chain[0]].head).normalized())
        rotations.append({b.name: b.matrix_basis.to_quaternion() for b in bones})
    steps = [{n: m3.qangle(a[n], b[n]) for n in a} for a, b in zip(rotations, rotations[1:])]
    peak = [max(row, key=row.get) for row in steps]
    return {
        "skinVertices": {k: len(v) for k, v in sets.items()},
        "skinMinMm": {k: (v * 1000).round(3).tolist() for k, v in low.items()},
        "coatMinMm": round(float(body.min()) * 1000, 3),
        "tipStepDeg": [round(math.degrees(a.angle(b)), 3) for a, b in zip(directions, directions[1:])],
        "localPeakDegByBone": {n: round(max(row[n] for row in steps), 3) for n in rotations[0]},
        "largestLocalStepByFrame": [[n, round(row[n], 3)] for n, row in zip(peak, steps)],
    }


def main():
    args = mc.parse_args(["dog"], {"steps": None, "work": None})
    spec = mc.read_json(mc.repo_path(args.steps))
    for key in ("scene", "swing"):
        if mc.sha256_file(mc.repo_path(spec[key])) != spec[key + "Sha256"]:
            raise ValueError("Check the source scene revision")
    work = os.path.abspath(args.work)
    os.makedirs(work, exist_ok=True)
    if os.listdir(work):
        raise ValueError("Choose an empty scratch folder for the export")
    ctx = pipeline.setup(args.dog, args.steps, mc.DEFAULT_CONFIG)
    arm = ctx["arm"]
    action = bpy.data.actions[spec["clip"]]
    frames = m3.all_frames(action)
    bones = arm.pose.bones
    chain = spec["chain"]
    if any(bones[b].parent != bones[a] for a, b in zip(chain, chain[1:])) or bones[chain[-1]].children:
        raise ValueError("Check the tail chain against the rig")
    before = measure(ctx, action, frames)
    apply_swing(arm, action, frames, spec)
    after = measure(ctx, action, frames)
    if before["skinMinMm"] != after["skinMinMm"] or max(after["tipStepDeg"]) > spec["maxTipStepDeg"]:
        raise ValueError("Review stride contacts and tail timing before export")
    ctx["report"]["clips"][action.name] = {"before": before, "after": after}
    mc.assign_action(arm, None)
    mt.reset_basis(arm)
    mt.frame_set(0)
    # Blender stores these in fixed-size buffers. Fill them before shortening to a relative path
    # so bytes beyond the string terminator don't carry earlier working folders into the copy.
    for scene in bpy.data.scenes:
        scene.render.filepath = "/" * 1023
        scene.render.filepath = "//"
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type == "FILE_BROWSER" and space.params:
                    space.params.directory = b"/" * 1023
                    space.params.directory = b"//"
    pipeline.export(ctx, args.dog, mc.DEFAULT_CONFIG, work)
    report = ctx["report"]
    replay = report["roundTrip"]
    if (report["decodeCompare"]["fails"] or replay["actionsChecked"] != len(bpy.data.actions)
            or not all(math.isfinite(replay[k]) for k in ("worstMm", "restMaxMm"))):
        raise ValueError("Review the model comparison and replay")
    mc.write_json(os.path.join(work, "run.report.json"), report)


if __name__ == "__main__":
    main()
