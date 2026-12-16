"""Compare the free hair in two authored plume scenes, using the skinned surfaces.

From the repo root, run Blender in background mode with this script and arguments
    -- <plume6-steps.json> <earlier.blend> <candidate.blend> <new-report.json>

The third scene is a control solve in memory with both follow factors at zero.
Nothing is saved to any of the three scenes. The two 30 fps takes are sampled at
60 Hz, before optimization, engine blending, breathing and material effects.
"""

import importlib
import json
import os
from pathlib import Path
import sys

import bpy
import numpy as np

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc
import motion_tools as mt
from round5_clips import reset


# The two takes share frame counts. Keep each join twice for the continuity
# measurement, then count the common instant once in the trajectory.
TAKES = {
    "sit": [("authored_sit_down", 60), ("authored_sit", 120), ("authored_rise_sit", 52)],
    "greet": [("authored_paws_up", 90)],
}


def norm(x):
    return np.linalg.norm(x, axis=-1)


def number(x):
    return round(float(x), 4)


def angle(v):
    return np.degrees(np.arctan2(v[:, 1], -v[:, 2]))


def contour(points, edges):
    """Intersect the side projection with horizontal lines 1 mm apart."""
    rear = points[:, 1] > 100
    candidates = edges[rear[edges[:, 0]] | rear[edges[:, 1]]]
    start, end = points[candidates, 1:].transpose(1, 0, 2)
    y, z = start.T
    dy, dz = (end - start).T
    lo = np.maximum(0, np.ceil(np.minimum(z, z + dz))).astype(int)
    hi = np.floor(np.maximum(z, z + dz)).astype(int)
    count = np.where(abs(dz) > 1e-8, np.maximum(hi - lo + 1, 0), 0)
    j = np.repeat(np.arange(len(count)), count)
    height = lo[j] + np.arange(len(j)) - np.repeat(count.cumsum() - count, count)
    back = y[j] + dy[j] * ((height - z[j]) / dz[j])
    outline = np.zeros(hi.max() + 16)
    np.maximum.at(outline, height, back)
    apex = int(outline.argmax())
    width = np.count_nonzero(outline >= outline[apex] - 10)
    adjacent = (outline[max(apex - 15, 0)] + outline[apex + 15]) / 2
    return width, outline[apex] - adjacent


def solve_control(plan, arm, meshes):
    """Keep the poses and contact constraint, changing only spring response."""
    for step in plan["steps"]:
        reset(arm, meshes)
        params = mc.read_json(mc.repo_path(step["params"]))
        if step["module"] == "gravity_plume":
            for section in ("arc", "tip"):
                params["spring"][section]["follow"] = 0.0
        importlib.import_module(step["module"]).apply(arm, bpy.data.objects[plan["coat"]], params)


def sample(plan, path=None):
    control = path is None
    if control:
        path = mc.repo_path(plan["scene"])
        if mc.sha256_file(path) != plan["sha256"]:
            raise ValueError("Check the scene for the control solve")
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(path))
    scene = bpy.context.scene
    arm = bpy.data.objects[plan["armature"]]
    coat = bpy.data.objects[plan["coat"]]
    meshes = [o for o in scene.objects if o.type == "MESH" and o.find_armature() == arm]
    if control:
        solve_control(plan, arm, meshes)
    reset(arm, meshes)
    mc.play_on_meshes(None, [coat])
    mt.frame_set(0)
    world = np.asarray(arm.matrix_world)
    axes = world[:3, :3]
    if not np.allclose(axes[:, 2], [0, 0, 1]) or not np.allclose(axes.T @ axes, np.eye(3), atol=1e-5):
        raise ValueError("Expected an upright rig in metres")
    if scene.render.fps / scene.render.fps_base != 30:
        raise ValueError("Expected the authored 30 fps timeline")

    # Select the actual hair once in armature space. Count each UV seam once
    # when averaging a patch, and use every vertex for clearances and steps.
    bind = (mt.coords(coat) - world[:3, 3]) @ axes * 1000
    _, rear, up = bind.T
    _, ids = np.unique(bind.round(4), axis=0, return_index=True)
    regions = {
        "crest": ids[(rear[ids] > 180) & (up[ids] > 275)],
        "middle": ids[(rear[ids] > 215) & (up[ids] > 180) & (up[ids] < 200)],
        "end": ids[(rear[ids] > 235) & (up[ids] < 165)],
    }
    hair = ((rear >= 182) & (up > 150)) | ((rear > 130) & (up > 265))
    if not all(map(len, regions.values())):
        raise ValueError("Review the bind-space plume landmarks")
    edges = np.empty((len(coat.data.edges), 2), dtype=np.int32)
    coat.data.edges.foreach_get("vertices", edges.ravel())
    graph = bpy.context.evaluated_depsgraph_get()
    xyz = np.empty(bind.shape, dtype=np.float32)

    def positions():
        ev = coat.evaluated_get(graph)
        ev.data.vertices.foreach_get("co", xyz.ravel())
        mat = np.asarray(ev.matrix_world)
        offset = mat[:3, 3] - world[:3, 3]
        offset[2] = mat[2, 3]
        return (xyz @ (axes.T @ mat[:3, :3]).T + axes.T @ offset) * 1000

    result = {}
    for take, actions in TAKES.items():
        frames = []
        previous = change = None
        maxima = dict(step=0., secondDifference=0., seam=0.)
        for name, end in actions:
            action = bpy.data.actions[name]
            if tuple(action.frame_range) != (0, end):
                raise ValueError("Check the action lengths against the comparison windows")
            mt.reset_basis(arm)
            mc.play_on_meshes(None, [coat])
            mc.assign_action(arm, action)
            mc.play_on_meshes(action, [coat])
            for i in range(2 * end + 1):
                mt.frame_set(i / 2)
                pts = positions()
                surface = pts[hair]
                if previous is None:
                    first = surface
                if i == 0:
                    begin = surface
                    if previous is not None:
                        maxima["seam"] = max(maxima["seam"], norm(previous - surface).max())
                        continue
                if name == "authored_sit" and i == 2 * end:
                    maxima["seatedLoop"] = norm(begin - surface).max()
                if previous is not None:
                    delta = surface - previous
                    maxima["step"] = max(maxima["step"], norm(delta).max())
                    if change is not None:
                        maxima["secondDifference"] = max(maxima["secondDifference"], norm(delta - change).max())
                    change = delta
                previous = surface
                row = {k: pts[idx].mean(0) for k, idx in regions.items()}
                row["anchor"] = np.asarray(arm.pose.bones["tail4"].head) * 1000
                row["clearance"] = surface[:, 2].min()
                if not control:
                    row["width"], row["prominence"] = contour(pts, edges)
                frames.append(row)
        maxima["returnToStart"] = norm(previous - first).max()
        result[take] = {k: np.asarray([row[k] for row in frames]) for k in frames[0]}
        result[take]["maximaMm"] = {k: number(v) for k, v in maxima.items()}
    return bind, regions, result


def describe(rows, start, stop):
    hold = slice(start, stop + 1)
    tip, crest, middle = (rows[k] for k in ("end", "crest", "middle"))
    full = angle(tip - crest)
    return {
        "sampleCount": len(tip),
        "maximaMm": rows["maximaMm"],
        "peakEndStepMm": number(norm(np.diff(tip, axis=0)).max()),
        "minimumPlumeClearanceMm": number(rows["clearance"].min()),
        "holdFrames": [start / 2, stop / 2],
        "hold": {
            "endHeightMedianMm": number(np.median(tip[hold, 2])),
            "endHeightSpanMm": number(np.ptp(tip[hold, 2])),
            "crestToEndAbsoluteAngleMedianDeg": number(np.median(abs(full[hold]))),
            "middleToEndAbsoluteAngleMedianDeg": number(np.median(abs(angle(tip - middle)[hold]))),
            "arcSpreadDeg": number(np.ptp(full[hold])),
            "backEdgeSpan10MmMedian": number(np.median(rows["width"][hold])),
            "backEdgeProminenceMedianMm": number(np.median(rows["prominence"][hold])),
        },
    }


def delay(actual, control):
    chord = control[-1] - control[0]

    def crossing(points):
        progress = (points - control[0]) @ chord / (chord @ chord)
        k = int(np.flatnonzero(progress >= .5)[0])
        return k - 1 + (.5 - progress[k - 1]) / (progress[k] - progress[k - 1])

    return number((crossing(actual) - crossing(control)) * 1000 / 60)


def response(rows, control, arrival, departure):
    if norm(rows["anchor"] - control["anchor"]).max() > .001:
        raise ValueError("Check that the control used the same tail driver")
    tip, reference = rows["end"], control["end"]
    difference = tip - reference
    vertical = difference[:arrival + 1, 2]
    beyond = np.flatnonzero(norm(tip - tip[-1]) > 1)
    return {
        "halfTravelDelayEnterMs": delay(tip[:arrival + 1], reference[:arrival + 1]),
        "halfTravelDelayReturnMs": delay(tip[departure:], reference[departure:]),
        "maxMiddleDistanceMm": number(norm(rows["middle"] - control["middle"]).max()),
        "maxEndDistanceMm": number(norm(difference).max()),
        "verticalOvershootOnEntryMm": number(max(0, -vertical.min())),
        "overshootFrame": int(vertical.argmin()) / 2 if vertical.min() < 0 else None,
        "withinOneMmOfStandFromFrame": (int(beyond[-1]) + 1) / 2,
    }


def main():
    recipe, previous, candidate, output = mc.script_args()
    plan = mc.read_json(recipe)
    bind, patches, baseline = sample(plan, previous)
    inputs = {}
    for label, path in (("round6", candidate), ("control", None)):
        coords, ids, inputs[label] = sample(plan, path)
        if not np.allclose(bind, coords, rtol=0, atol=.001) or any(
                not np.array_equal(idx, ids[k]) for k, idx in patches.items()):
            raise ValueError("Check that the same skin patches were sampled")
    report = {
        "round5BlendSha256": mc.sha256_file(previous),
        "round6BlendSha256": mc.sha256_file(candidate),
        "patchVertexCounts": {k: len(v) for k, v in patches.items()},
        "method": [
            "The natural coat is sampled at 60 Hz in Blender. Frame numbers use the authored 30 fps timeline.",
            "The arc runs from crest to end in side profile. Angles are measured from downward. Spread is the range in the hold.",
            "Back edge span counts 1 mm height slices within 10 mm of the rear extreme. Prominence compares that extreme to the mean edge 15 mm above and below.",
            "The control repeats the solve with both spring follow factors at zero. Delay compares crossings of the control chord midpoint. Overshoot measures downward travel beyond the control.",
            "Entry uses frames 0 to 60 seated and 0 to 37 greeting. Return starts at the end of each hold.",
        ],
    }
    for name, (start, end, arrival) in {"sit": (60, 180, 60), "greet": (26, 62, 37)}.items():
        current = inputs["round6"][name]
        report[name] = {
            "round5": describe(baseline[name], 2 * start, 2 * end),
            "round6": describe(current, 2 * start, 2 * end),
            "followThrough": response(current, inputs["control"][name], 2 * arrival, 2 * end),
        }
    with Path(output).open("x", encoding="utf8", newline="\n") as file:
        json.dump(report, file, indent=2, allow_nan=False)
        file.write("\n")


if __name__ == "__main__":
    main()
