"""Gravity and follow-through for the separate plume study.

Keep the original coat split and the counter-rotations in all other clips.
The crown flexes with the pose. Two damped springs follow the moving end of
the existing tail, with a longer delay and more sag at the free edge.
"""
import math
from types import SimpleNamespace

import bpy
import numpy as np
from mathutils import Matrix, Vector

import meshy_common as mc
import motion_tools as mt
from motion_tools_r3 import sample_mono, smoothstep
import plume_controls as pc


def trails(points, fps, spec, fade):
    """Follow a moving point with a damped oscillator, bounded at the coat attachment."""
    rate = 2 * math.pi * spec["hertz"]
    resistance = 2 * spec["damping"] * rate
    step = 1. / (fps * 8)
    limit = spec["maxLagMm"] * .001
    result = np.zeros_like(points)
    position = points[0].copy()
    velocity = np.zeros(3)
    for i in range(1, len(points)):
        delta = points[i] - points[i - 1]
        for j in range(8):
            target = points[i - 1] + delta * ((j + 1) / 8)
            velocity += step * ((target - position) * rate ** 2 - velocity * resistance)
            position += step * velocity
        # Return to the same tangent and position on both sides of a clip join.
        envelope = smoothstep(min(i, len(points) - 1 - i) / fade)
        result[i] = envelope * limit * np.tanh((position - points[i]) * spec["follow"] / limit)
    return result


def flex(arm, action, frames, cfg):
    """Bend the crest before measuring the motion that drives the two longer sections."""
    bone = arm.pose.bones[cfg["root"]]
    rest = bone.bone.matrix_local
    keys = [{"t": t, "pose": {"pitch": pitch}} for t, pitch in cfg["crestPitchDeg"][action.name]]
    rotations = []
    for f in frames:
        mt.frame_set(f)
        pitch = sample_mono(keys, f, False)["pitch"]
        upper = pc.turn(pc.skin(arm, bone.name), rest.translation, pitch)
        parent = pc.skin(arm, bone.parent.name)
        local = rest.inverted() @ parent.inverted() @ upper @ rest
        rotations.append(local.to_quaternion())
    mt.write_rotations(arm, action, {bone.name: rotations}, frames)


def rows(mesh, arm, cfg):
    shares, _ = pc.weights(mesh, cfg["joints"])
    ids = np.flatnonzero(shares.sum(1))
    xyz = np.empty(len(shares) * 3, np.float32)
    mesh.data.vertices.foreach_get("co", xyz)
    m = np.asarray(arm.matrix_world.inverted() @ mesh.matrix_world)
    local = xyz.reshape(-1, 3)[ids] @ m[:3, :3].T + m[:3, 3]
    shapes = []
    if mesh.data.shape_keys:
        for key in mesh.data.shape_keys.key_blocks[1:]:
            posed = np.empty_like(xyz)
            key.data.foreach_get("co", posed)
            delta = (posed - xyz).reshape(-1, 3)[ids] @ m[:3, :3].T
            if np.abs(delta).max() > 1e-7:
                shapes.append((key, delta))
    return SimpleNamespace(mesh=mesh, coords=local, ids=ids, shares=shares[ids], shapes=shapes)


def drape(arm, action, cfg, coats, primary):
    mc.assign_action(arm, action)
    mc.play_on_meshes(action, [row.mesh for row in coats])
    frames = mt.key_times(action)
    flex(arm, action, frames, cfg)
    seat, hello, spring = cfg["seat"], cfg["hello"], cfg["spring"]
    seated = action.name in seat["actions"]
    shape = seat if seated else hello
    arc, tip = cfg["joints"]
    rest = {name: arm.data.bones[name].matrix_local for name in (arc, tip)}
    tracks = {arc: [], tip: []}
    points = []
    for f in frames:
        mt.frame_set(f)
        points.append(arm.pose.bones[cfg["parent"]].head.copy())
    scene = bpy.context.scene
    fps = scene.render.fps / scene.render.fps_base
    drift = {k: trails(np.asarray(points), fps, spring[k], spring["easeFrames"]) for k in ("arc", "tip")}
    depth = primary.shares @ np.array([1., seat["tipRatio"]])
    for i, f in enumerate(frames):
        mt.frame_set(f)
        if seated:
            bounds = seat["actions"][action.name]
            t = smoothstep((f - bounds[0]) / (bounds[1] - bounds[0])) if bounds else 1.
        else:
            a, b, c, d = hello["frames"]
            t = smoothstep((f - a) / (b - a)) * smoothstep((d - f) / (d - c))
        parent = pc.skin(arm, cfg["parent"])
        desired = []
        for name, source, section in ((arc, parent, "arc"), (tip, pc.skin(arm, cfg["pelvis"]), "tip")):
            offset = Vector(drift[section][i])
            if seated:
                # Fan the long section across the floor as the coat compresses.
                offset.x += shape[section + "SideMm"] * t * .001
            else:
                # The lifted tail carries the plume. Turn
                # about each section's attachment to keep the sweep rounded.
                lifted = pc.skin(arm, cfg["root"])
                pivot = rest[name].translation
                share = shape[section + "Follow"] * t
                at = (source @ pivot).lerp(lifted @ pivot, share)
                source = source.lerp(lifted, share)
                source.translation = at - source.to_3x3() @ pivot
            offset.y += shape[section + "BackMm"] * t * .001
            tilt = shape[section + "Deg"] * t
            desired.append(Matrix.Translation(offset) @ pc.turn(source, rest[name].translation, tilt))
        if seated:
            # Project the whole moving arc onto its first skin contact. The lower
            # edge slides across the floor while the crown finishes settling.
            z = mt.coords(primary.mesh)[primary.ids, 2]
            coords = primary.coords.copy()
            for key, delta in primary.shapes:
                coords += key.value * delta
            for j, name in enumerate((arc, tip)):
                diff = np.array(desired[j]) - np.array(pc.skin(arm, name))
                z += (coords @ diff[2, :3] + diff[2, 3]) * primary.shares[:, j]
            travel = min(t * seat["arcDropMm"] * .001, float(np.min((z - seat["contactMm"] * .001) / depth)))
            desired[0].translation.z -= travel
            desired[1].translation.z -= travel * seat["tipRatio"]
        for name, source, target in ((arc, parent, desired[0]), (tip, desired[0], desired[1])):
            local = rest[name].inverted() @ source.inverted() @ target @ rest[name]
            tracks[name].append(local.decompose())
    pc.write_keys(SimpleNamespace(arm=arm), action, frames, tracks)
    peak = 0.
    clearance = []
    for f in frames:
        mt.frame_set(f)
        for row in coats:
            delta = pc.displacement(arm, cfg, row)
            peak = max(peak, float(np.linalg.norm(delta, axis=1).max() * 1000))
        clearance.append(float(mt.coords(primary.mesh)[primary.ids, 2].min() * 1000))
    return {"samples": len(frames), "maxSkinDeltaMm": round(peak, 6),
            "dynamicLagMaxMm": {k: round(float(np.linalg.norm(d, axis=1).max() * 1000), 3) for k, d in drift.items()},
            "minClearanceMm": round(min(clearance), 3)}


def lower(arm, coat, spec):
    # Start with exact counter-motion in every clip, including the four to be authored here.
    neutral = dict(spec, seat=dict(spec["seat"], actions={}), hello={"action": None})
    report = pc.apply(arm, coat, neutral)
    coats = [rows(bpy.data.objects[n], arm, spec) for n in spec["coats"]]
    primary = next(row for row in coats if row.mesh == coat)
    for name in spec["crestPitchDeg"]:
        report["actions"][name] = drape(arm, bpy.data.actions[name], spec, coats, primary)
    mc.assign_action(arm, None)
    mc.play_on_meshes(None, [row.mesh for row in coats])
    mt.reset_basis(arm)
    return report


def crest_weights(arm, obj, cfg):
    # The top of the curl also has a pelvis share. Ease that into the
    # moving crest so its outer profile stays rounded during the greeting.
    crest = cfg["crest"]
    donor = obj.vertex_groups[cfg["pelvis"]]
    helper = obj.vertex_groups.new(name=cfg["joints"][2])
    weights, count = pc.weights(obj, [cfg["pelvis"]])
    m = arm.matrix_world.inverted() @ obj.matrix_world
    controls = []
    for i in np.flatnonzero((weights[:, 0] > 0) & (count < 4)):
        p = m @ obj.data.vertices[int(i)].co
        fraction = smoothstep((p.y * 1000 - crest["minBackMm"]) / crest["fadeBackMm"])
        fraction *= smoothstep((p.z * 1000 - crest["minHeightMm"]) / crest["fadeHeightMm"])
        value = weights[i, 0] * fraction
        if value < 1e-4:
            continue
        left = weights[i, 0] - value
        if left < 1e-4:
            value = weights[i, 0]
            donor.remove([int(i)])
        else:
            donor.add([int(i)], left, "REPLACE")
        helper.add([int(i)], value, "REPLACE")
        controls.append([*p, value])
    after, counts = pc.weights(obj, [cfg["pelvis"], helper.name])
    error = float(abs(after.sum(1) - weights[:, 0]).max())
    if error > 1e-6 or counts.max() > 4:
        raise ValueError("Review the crest weights")
    return np.asarray(controls), error


def apply(arm, coat, spec):
    report = lower(arm, coat, dict(spec, joints=spec["joints"][:2]))
    crest = spec["crest"]
    _, tip, name = spec["joints"]
    delta = pc.extend(arm, {"parent": tip, "joints": [name], "pointsMm": crest["anchorMm"]})
    report["bindMaxChange"] = max(report["bindMaxChange"], delta)
    surfaces = []
    for obj in spec["coats"]:
        contacts, err = crest_weights(arm, bpy.data.objects[obj], spec)
        surfaces.append(contacts)
        report["coats"][obj].update(crest=len(contacts), crestTransferError=err)
    controls = np.vstack(surfaces)
    rest = arm.data.bones[name].matrix_local
    for action in bpy.data.actions:
        mc.assign_action(arm, action)
        # Use exact times of the existing plume channels, including fractional ends.
        curve = mt.channelbag(action).fcurves.find(f'pose.bones["{tip}"].location', index=0)
        times = [float(k.co.x) for k in curve.keyframe_points]
        seq = []
        for f in times:
            mt.frame_set(f)
            donor = pc.skin(arm, spec["pelvis"])
            target = donor
            if action.name == spec["hello"]["action"]:
                a, b, c, d = spec["hello"]["frames"]
                amt = crest["carry"] * smoothstep((f - a) / (b - a)) * smoothstep((d - f) / (d - c))
                target = donor.lerp(pc.skin(arm, spec["root"]), amt)
            local = rest.inverted() @ pc.skin(arm, tip).inverted() @ target @ rest
            seq.append(local.decompose())
        pc.write_keys(SimpleNamespace(arm=arm), action, times, {name: seq})
        peak = 0.
        for f in times:
            mt.frame_set(f)
            diff = np.asarray(pc.skin(arm, name)) - np.asarray(pc.skin(arm, spec["pelvis"]))
            delta = (controls[:, :3] @ diff[:3, :3].T + diff[:3, 3]) * controls[:, 3:]
            peak = max(peak, float(np.linalg.norm(delta, axis=1).max()) * 1000)
        if action.name != spec["hello"]["action"] and peak > .015:
            raise ValueError(f"Review the crest motion in {action.name}")
        stats = report["actions"][action.name]
        stats["crestMaxMm"] = round(peak, 6)
        stats["maxSkinDeltaMm"] = max(stats["maxSkinDeltaMm"], stats["crestMaxMm"])
    mc.assign_action(arm, None)
    mt.reset_basis(arm)
    return report
