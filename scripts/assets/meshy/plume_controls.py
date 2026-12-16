"""Isolated tail study. Run after the low sit and high greeting in the separate recipe.

The first control carries the existing distal turn. The second follows the pelvis
in skin space, even though its parent is the first control. This preserves the
original animation on the free lower edge outside the selected actions.
"""

import math
from types import SimpleNamespace

import bpy
import numpy as np
from mathutils import Matrix, Vector

from author_round3_fix import write_keys
import meshy_common as mc
import motion_tools as mt


def ease(x):
    x = np.clip(x, 0., 1.)
    return x * x * (3 - 2 * x)


def extend(arm, cfg):
    original = {b.name: np.array(b.matrix_local) for b in arm.data.bones}
    points = [Vector(p) * .001 for p in cfg["pointsMm"]]
    names = cfg["joints"]
    if set(names).intersection(original):
        raise ValueError("Begin this study on a copy with the original tail")
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    try:
        bones = arm.data.edit_bones
        parent = bones[cfg["parent"]]
        for name, head, end in zip(names, points, points[1:]):
            bone = bones.new(name)
            bone.head, bone.tail = head, end
            bone.parent = parent
            bone.use_deform = True
            parent = bone
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")
    mt.reset_basis(arm)
    bpy.context.view_layer.update()
    change = max(np.max(abs(original[n] - np.array(arm.data.bones[n].matrix_local))) for n in original)
    if change > 1e-5:
        raise ValueError("Check the existing bind transforms")
    return float(change)


def weights(obj, names):
    groups = {obj.vertex_groups[k].index: i for i, k in enumerate(names)}
    result = np.zeros((len(obj.data.vertices), len(names)))
    count = np.zeros(len(result), int)
    for v in obj.data.vertices:
        for g in v.groups:
            if g.weight > 0:
                count[v.index] += 1
                if g.group in groups:
                    result[v.index, groups[g.group]] = g.weight
    return result, count


def transfer(arm, obj, cfg):
    # Restrict the hand-off to the free fringe, well behind the broad rump coat.
    names = [cfg["parent"], cfg["pelvis"], cfg["root"]]
    before, count = weights(obj, names)
    xyz = np.empty(len(before) * 3, np.float32)
    obj.data.vertices.foreach_get("co", xyz)
    m = np.array(arm.matrix_world.inverted() @ obj.matrix_world)
    pos = xyz.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    _, back, height = pos.T * 1000
    arc, tip = cfg["arc"], cfg["tip"]
    distal, pelvis, base = before.T
    first = ((distal >= arc["minWeight"]) & (back >= arc["minBackMm"]) & (height >= arc["minHeightMm"]))
    start, end = tip["backMm"]
    a, b, c, d = tip["heightMm"]
    fraction = ease((back - start) / (end - start)) * ease((height - a) / (b - a)) * ease((d - height) / (d - c))
    # Keep all four original shares on dense vertices. Their hinge sits at
    # the midpoint of the fade, so no small leg or tail weight is folded away.
    fraction = np.where(count == 4, fraction > .5, fraction)
    fraction[distal + base <= tip["minTail"]] = 0.
    # Blender omits glTF shares below 1e-4 and then renormalizes the row.
    # Keep that small remainder with the same donor pair instead.
    fraction[pelvis * fraction < 1e-4] = 0.
    fraction[(fraction > 0) & (pelvis * (1 - fraction) < 1e-4)] = 1.
    for source, name, share in zip(names, cfg["joints"], (first, fraction)):
        donor = obj.vertex_groups[source]
        target = obj.vertex_groups.new(name=name)
        for i in np.flatnonzero(share):
            i = int(i)
            value = before[i, names.index(source)]
            if not value:
                continue
            target.add([i], value * share[i], "REPLACE")
            if share[i] == 1:
                donor.remove([i])
            else:
                donor.add([i], value * (1 - share[i]), "REPLACE")
    after, counts = weights(obj, names + cfg["joints"])
    shares = after[:, 3:]
    err = np.max(abs(after[:, :2] + shares - before[:, :2]))
    if counts.max() > 4 or err > 1e-6:
        raise ValueError("Review the skin hand-off")
    active = shares.sum(1) > 0
    return SimpleNamespace(mesh=obj, ids=np.flatnonzero(active), coords=pos[active], shares=shares[active],
                           stats={"arc": int(first.sum()), "tip": int((shares[:, 1] > 0).sum()),
                                  "maxInfluences": int(counts.max()), "maxTransferError": float(err)})


def turn(skin, center, degrees):
    rot = Matrix.Rotation(math.radians(degrees), 4, "X")
    return Matrix.Translation(skin @ center) @ rot @ Matrix.Translation(-(skin @ center)) @ skin


def skin(arm, name):
    pb = arm.pose.bones[name]
    return pb.matrix @ pb.bone.matrix_local.inverted()


def tracks(arm, action, frames, cfg, primary):
    arc, tip = cfg["joints"]
    seat, hello = cfg["seat"], cfg["hello"]
    result = {arc: [], tip: []}
    depth = primary.shares @ np.array([1., seat["tipRatio"]])
    rest = {n: arm.data.bones[n].matrix_local for n in result}
    for f in frames:
        mt.frame_set(f)
        parent = skin(arm, cfg["parent"])
        a, b = parent, skin(arm, cfg["pelvis"])
        if action == hello["action"]:
            l, u, v, r = hello["frames"]
            t = float(ease((f - l) / (u - l)) * ease((r - f) / (r - v)))
            a = turn(a, rest[arc].translation, hello["arcDeg"] * t)
            b = turn(b, rest[tip].translation, hello["tipDeg"] * t)
        if action in seat["actions"]:
            window = seat["actions"][action]
            t = 1.
            if window:
                t = float(ease((f - window[0]) / (window[1] - window[0])))
            # The main skin currently follows the new (still neutral) controls.
            # Measure the unmodified action by undoing their relative offset.
            z = mt.coords(primary.mesh)[primary.ids, 2]
            z -= displacement(arm, cfg, primary)[:, 2]
            travel = min(t * seat["arcDropMm"] * .001, float(np.min((z - seat["contactMm"] * .001) / depth)))
            a = Matrix.Translation((0., 0., -travel)) @ a
            b = Matrix.Translation((0., 0., -travel * seat["tipRatio"])) @ b
        for name, source, target in ((arc, parent, a), (tip, a, b)):
            local = rest[name].inverted() @ source.inverted() @ target @ rest[name]
            result[name].append(local.decompose())
    return result


def displacement(arm, cfg, rows):
    # Every other donor and vertex is untouched, so this is the exact linear
    # skin difference caused by the two transfers for a given animated sample.
    delta = np.zeros_like(rows.coords)
    for name, donor, share in zip(cfg["joints"], (cfg["parent"], cfg["pelvis"]), rows.shares.T):
        m = np.array(skin(arm, name)) - np.array(skin(arm, donor))
        delta += (rows.coords @ m[:3, :3].T + m[:3, 3]) * share[:, None]
    return delta @ np.array(arm.matrix_world)[:3, :3].T


def apply(arm, coat, spec):
    report = {"bindMaxChange": extend(arm, spec), "actions": {}}
    coats = [transfer(arm, bpy.data.objects[name], spec) for name in spec["coats"]]
    primary = next(rows for rows in coats if rows.mesh == coat)
    report["coats"] = {rows.mesh.name: rows.stats for rows in coats}
    intended = set(spec["seat"]["actions"]) | {spec["hello"]["action"]}
    for action in bpy.data.actions:
        mc.assign_action(arm, None)
        mt.reset_basis(arm)
        mc.assign_action(arm, action)
        start, end = action.frame_range
        # Keep the exact floating end frame. A rounded-up key is silently
        # omitted by the glTF exporter if the action ends just shy of it.
        keys = sorted({start, end} | {f for f in mt.key_times(action) if start < f < end}
                      | set(range(math.ceil(start), math.floor(end) + 1)))
        # Sample the counter-turn more often on fast swings. Their rotations
        # and translations interpolate separately between the original keys.
        steps = spec["subdivisions"].get(action.name, 1)
        frames = [a + (b - a) * i / steps for a, b in zip(keys, keys[1:]) for i in range(steps)] + [end]
        motion = tracks(arm, action.name, frames, spec, primary)
        write_keys(SimpleNamespace(arm=arm), action, frames, motion)
        peak = 0.
        for f in frames:
            mt.frame_set(f)
            for rows in coats:
                change = np.linalg.norm(displacement(arm, spec, rows), axis=1)
                peak = max(peak, float(change.max() * 1000))
        if action.name not in intended and peak > .015:
            raise ValueError(f"Review tail tracking in {action.name} at {peak:.3f} mm")
        report["actions"][action.name] = {"samples": len(frames), "maxSkinDeltaMm": round(peak, 6)}
    mc.assign_action(arm, None)
    mt.reset_basis(arm)
    return report
