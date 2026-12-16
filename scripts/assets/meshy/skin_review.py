"""Frame-by-frame checks on the authoring rig. Use with the pack's skin-review recipe.

Skin patches follow fixed vertex indices on the coat. Assign each vertex by its
largest joint weight at bind time so a folding leg cannot stand in for a paw.
For a shared pelvis and plume, split off the long drape before measuring the rump.
Positive distances are above the floor. Capture and check the optimized file too,
since baking, simplification and interpolation can affect contact.
"""

import math

import bpy
import numpy as np

import meshy_common as mc
import motion_tools as mt


def skin_patches(arm, coat, spec):
    groups = [g.name for g in coat.vertex_groups]
    regions = spec["regions"]
    bones = arm.pose.bones
    tail = [bones[spec["tailRoot"]], *bones[spec["tailRoot"]].children_recursive]
    tail_names = [b.name for b in tail]
    # Include any additional control joints even if the recipe predates them.
    base = set(regions["tail"])
    new = set(tail_names) - base
    weights = np.zeros((len(coat.data.vertices), len(groups)), dtype=np.float32)
    for v in coat.data.vertices:
        for w in v.groups:
            weights[v.index, w.group] = w.weight
    dominant = np.asarray(groups)[weights.argmax(axis=1)]
    patches = {k: np.isin(dominant, names) for k, names in regions.items()}
    if "plume" in spec:
        # Armature +Y points to the rear. Use the undeformed surface once for all clips.
        p = spec["plume"]
        inv = np.asarray(arm.matrix_world.inverted())
        xyz = (mt.coords(coat) @ inv[:3, :3].T + inv[:3, 3]) * 1000
        plume = (xyz[:, 1] > p["rearMm"]) & (xyz[:, 2] > p["aboveMm"])
        plume |= weights[:, np.isin(groups, list(base))].sum(axis=1) > p["tailWeight"]
        plume |= weights[:, np.isin(groups, list(new))].sum(axis=1) > 0
        patches["rump"] &= ~plume
        patches["tail"] |= plume
    if not all(mask.any() for mask in patches.values()):
        raise ValueError("Review the skin patches on the selected coat")
    return {k: np.flatnonzero(m) for k, m in patches.items()}, tail_names


def turns(quats, names, tail, frames):
    """Shortest local angle per joint, invariant to quaternion sign and small norm drift."""
    q = np.asarray(quats, dtype=np.float64)
    q /= np.linalg.norm(q, axis=2, keepdims=True)
    cos = np.abs((q[1:] * q[:-1]).sum(axis=2))
    deg = np.degrees(2 * np.arccos(np.minimum(cos, 1)))
    if not np.isfinite(deg).all():
        raise ValueError("Review the joint samples")

    def peak(indices):
        if not deg.size:
            return None
        section = deg[:, indices]
        i, j = np.unravel_index(section.argmax(), section.shape)
        return {"deg": round(float(section[i, j]), 3), "bone": names[indices[j]], "frame": frames[i + 1]}

    return {
        "localPeak": peak(range(len(names))),
        "tailPeak": peak([names.index(n) for n in tail]),
        "largestLocalStepByFrame": [[f, names[j], round(float(row[j]), 3)]
                                    for f, row, j in zip(frames[1:], deg, deg.argmax(axis=1))],
        "localPeakDegByBone": dict(zip(names, deg.max(axis=0, initial=0).round(3).tolist())),
    }


def sample(arm, coat, action, patches, tail):
    mt.reset_basis(arm)
    mc.assign_action(arm, action)
    mc.play_on_meshes(action, [coat])
    start, end = (round(float(f), 4) for f in action.frame_range)
    frames = sorted(set(range(math.ceil(start), math.floor(end) + 1)) | {start, end})
    minima = {k: [] for k in patches}
    minima["coat"] = []
    names = [b.name for b in arm.pose.bones]
    quats = []
    xyz = np.empty((len(coat.data.vertices), 3), dtype=np.float32)
    graph = bpy.context.evaluated_depsgraph_get()
    for f in frames:
        mt.frame_set(f)
        ev = coat.evaluated_get(graph)
        ev.data.vertices.foreach_get("co", xyz.ravel())
        z = ev.matrix_world[2]
        height = (xyz[:, 0] * z[0] + xyz[:, 1] * z[1] + xyz[:, 2] * z[2] + z[3]) * 1000
        if not np.isfinite(height).all():
            raise ValueError("Review the coat samples")
        for k, indices in patches.items():
            minima[k].append(round(float(height[indices].min()), 3))
        minima["coat"].append(round(float(height.min()), 3))
        quats.append([tuple(b.matrix_basis.to_quaternion()) for b in arm.pose.bones])
    return {
        "frames": frames,
        "skinVertices": {k: len(indices) for k, indices in patches.items()},
        "skinMinMm": minima,
        **turns(quats, names, tail, frames),
    }


def review(arm, coat, names, spec):
    """Run before export with NLA muted. Return to the bind pose with no active action."""
    def clear():
        mc.assign_action(arm, None)
        mc.play_on_meshes(None, [coat])
        mt.reset_basis(arm)
        mt.frame_set(0)

    clear()
    patches, tail = skin_patches(arm, coat, spec)
    try:
        return {n: sample(arm, coat, bpy.data.actions[n], patches, tail) for n in names}
    finally:
        clear()
