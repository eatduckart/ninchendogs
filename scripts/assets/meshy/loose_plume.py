"""Bake a hanging, two-link plume onto a separate copy of the coat."""

import math
from types import SimpleNamespace

import bpy
from mathutils import Matrix, Vector
import numpy as np

import gravity_plume as gp
import meshy_common as mc
import motion_tools as mt
from motion_tools_r3 import smoothstep
import plume_controls as pc


def carry(frames, f):
    a, b, c, d = frames
    return smoothstep((f - a) / (b - a)) * smoothstep((d - f) / (d - c))


def axis(angle):
    return np.array([0., math.sin(angle), -math.cos(angle)])


def pendulum(anchors, fps, bias, length, spring):
    """Integrate the component of gravity and pivot acceleration along the swing."""
    angles = [bias[0]]
    angle, omega = bias[0], 0.
    step = 1 / (8 * fps)
    rate = math.sqrt(9.81 / length)
    acceleration = np.gradient(np.gradient(anchors, axis=0), axis=0) * fps ** 2
    for i in range(1, len(anchors)):
        _, ay, az = acceleration[i]
        for j in range(8):
            reference = bias[i - 1] + (bias[i] - bias[i - 1]) * ((j + 1) / 8)
            response = (-ay * math.cos(angle) - az * math.sin(angle)) * spring["inertia"]
            omega += ((response - 9.81 * math.sin(angle - reference)) / length
                      - 2 * rate * spring["damping"] * omega) * step
            angle += omega * step
        angles.append(angle)
    return np.array(angles)


def trajectory(points, source, flex, layer, profile, fps, envelope, anchor):
    """Carry one pivot by the skin, the other by the previous moving link."""
    joint = np.asarray([np.array(m @ points[1]) for m in source])
    rest = np.asarray([np.array(m @ points[0]) for m in source])
    direction = joint - rest
    neutral = np.arctan2(direction[:, 1], -direction[:, 2])
    angle = np.radians(profile["biasDeg"] + flex * profile["lift"])
    length = profile["lengthMm"] / 1000
    fade = envelope[:, None]
    drive = neutral * (1 - envelope) + angle * envelope
    swing = pendulum(anchor, fps, drive, length, layer)
    limit = np.radians(layer["limitDeg"])
    # Ease the inertial offset out at clip joins. The underlying angle and
    # floor projection agree across sit-down, hold, loop and stand-up.
    join = [smoothstep(min(k, len(drive) - 1 - k) / 6) for k in range(len(drive))]
    angle = drive + limit * np.tanh((swing - drive) / limit) * envelope * join if limit else drive
    target = anchor + np.asarray([axis(a) for a in angle]) * length
    target[:, 0] += direction[:, 0] * profile["side"]
    target = joint + (target - joint) * fade
    # Swing the bend in place and place its end on the hanging chain.
    result = []
    for i, m in enumerate(source):
        bend = (angle[i] - neutral[i]) * profile["bend"] + envelope[i] * math.radians(profile.get("curl", 0))
        out = Matrix.Rotation(bend, 4, "X") @ m
        out.translation += Vector(target[i]) - out @ points[1]
        result.append(out)
    return target, result, round(float(np.max(np.abs(angle - drive)) * 180 / math.pi), 2)


def project(arm, cfg, primary, sections, seat, drive):
    # Stagger the turns so the edge of the feathering brushes along the floor.
    z = mt.coords(primary.mesh)[primary.ids, 2]
    coords = primary.coords.copy()
    for key, delta in primary.shapes:
        coords += key.value * delta
    for j, name in enumerate(cfg["joints"]):
        diff = np.array(sections[j]) - np.array(pc.skin(arm, name))
        z += (coords @ diff[2, :3] + diff[2, 3]) * primary.shares[:, j]
    depth = primary.shares @ np.array([1., seat["tipRatio"], 0.])
    active = depth > 0
    distance = (z[active] - seat["contactMm"] * .001) / depth[active]
    travel = min(drive * seat["arcDropMm"] * .001, float(distance.min()))
    sections[0].translation.z -= travel
    sections[1].translation.z -= travel * seat["tipRatio"]


def drape(arm, action, cfg, coats, primary):
    mc.assign_action(arm, action)
    mc.play_on_meshes(action, [row.mesh for row in coats])
    frames = mt.key_times(action)
    gp.flex(arm, action, frames, cfg)
    seat, hello = cfg["seat"], cfg["hello"]
    seated = action.name in seat["actions"]
    profile = seat if seated else hello
    rest = {name: arm.data.bones[name].matrix_local for name in cfg["joints"]}
    tracks = {k: [] for k in cfg["joints"]}
    upper, pelvis, distal, blend, lift = [], [], [], [], []
    pitch = [{"t": t, "pose": {"x": v}} for t, v in cfg["crestPitchDeg"][action.name]]
    for f in frames:
        mt.frame_set(f)
        upper.append(pc.skin(arm, cfg["root"]))
        pelvis.append(pc.skin(arm, cfg["pelvis"]))
        distal.append(pc.skin(arm, cfg["parent"]))
        lift.append(gp.sample_mono(pitch, f, False)["x"])
        if seated:
            window = profile["actions"][action.name]
            t = smoothstep((f - window[0]) / (window[1] - window[0])) if window else 1.
        else:
            t = carry(hello["frames"], f)
        blend.append(t)
    points = [Vector(p) * .001 for p in cfg["swingMm"]]
    scene = bpy.context.scene
    fps = scene.render.fps / scene.render.fps_base
    blend, lift = np.asarray(blend), np.asarray(lift)
    anchors = np.asarray([np.asarray(m @ points[0]) for m in upper])
    anchors[:, 1] += blend * profile["backMm"] * .001
    swings, turns = {}, []
    for j, key in enumerate(("arc", "tip")):
        anchors, turns_j, swings[key] = trajectory(
            points[j:j + 2], upper, lift, cfg["spring"][key], profile[key], fps, blend, anchors)
        turns.append(turns_j)
    for i, f in enumerate(frames):
        mt.frame_set(f)
        t = blend[i]
        sections = [distal[i].lerp(turns[0][i], t), pelvis[i].lerp(turns[1][i], t),
                    pelvis[i].lerp(upper[i], t * profile["carry"])]
        if seated:
            project(arm, cfg, primary, sections, seat, t)
        else:
            for j, key in enumerate(("arc", "tip")):
                back, rise = hello[key]["offsetMm"]
                sections[j].translation += Vector((0., back, rise)) * (.001 * t)
        parent = distal[i]
        for name, target in zip(cfg["joints"], sections):
            local = rest[name].inverted() @ parent.inverted() @ target @ rest[name]
            tracks[name].append(local.decompose())
            parent = target
    pc.write_keys(SimpleNamespace(arm=arm), action, frames, tracks)
    clearance = []
    for f in frames:
        mt.frame_set(f)
        z = mt.coords(primary.mesh)[primary.ids, 2]
        clearance.append(float(z.min() * 1000))
    return {"samples": len(frames), "swingDeg": swings, "minClearanceMm": round(min(clearance), 3)}


def author(arm, coat, spec):
    # Preserve the original animated skin on every other action.
    neutral = dict(spec, crestPitchDeg={}, seat=dict(spec["seat"], actions={}), hello={"action": None})
    report = gp.apply(arm, coat, neutral)
    coats = [gp.rows(bpy.data.objects[n], arm, spec) for n in spec["coats"]]
    primary = next(row for row in coats if row.mesh == coat)
    for name in spec["crestPitchDeg"]:
        report["actions"][name] = drape(arm, bpy.data.actions[name], spec, coats, primary)
    mc.assign_action(arm, None)
    mc.play_on_meshes(None, [row.mesh for row in coats])
    mt.reset_basis(arm)
    return report


def inside(arm, coat, spec):
    # Keep the part of the feathering near the thigh distinct from the outer
    # tuft. Both trace back to the same original pelvis share.
    tip, name = spec["joints"][1], spec["joints"][-1]
    donor = coat.vertex_groups[tip]
    helper = coat.vertex_groups.new(name=name)
    groups, counts = pc.weights(coat, [tip])
    before = groups[:, 0]
    m = arm.matrix_world.inverted() @ coat.matrix_world
    hinge = spec["inner"]["pivotMm"][1]
    width = spec["inner"]["spanMm"]
    for i in map(int, np.flatnonzero(before)):
        y = (m @ coat.data.vertices[i].co).y * 1000
        share = smoothstep(.5 + (hinge - y) / width) if counts[i] < 4 else float(y <= hinge)
        amount = before[i] * share
        if amount < 1e-4:
            continue
        if before[i] - amount < 1e-4:
            amount = before[i]
            donor.remove([i])
        else:
            donor.add([i], before[i] - amount, "REPLACE")
        helper.add([i], amount, "REPLACE")
    weights, counts = pc.weights(coat, [tip, name])
    error = float(abs(weights.sum(1) - before).max())
    if error > 1e-6 or counts.max() > 4:
        raise ValueError("Review the inner fringe weights")
    return {"tip": int(np.count_nonzero(weights[:, 0])), "inner": int(np.count_nonzero(weights[:, 1])),
            "innerTransferError": error}


def apply(arm, coat, spec):
    report = author(arm, coat, dict(spec, joints=spec["joints"][:3]))
    _, tip, crest, name = spec["joints"]
    edge = spec["inner"]
    delta = pc.extend(arm, {"parent": crest, "joints": [name], "pointsMm": edge["anchorMm"]})
    report["bindMaxChange"] = max(report["bindMaxChange"], delta)
    for obj in spec["coats"]:
        report["coats"][obj].update(inside(arm, bpy.data.objects[obj], spec))
    rest = arm.data.bones[name].matrix_local
    pivot = Vector(edge["pivotMm"]) * .001
    offset = Vector(edge["offsetMm"]) * .001
    for action in bpy.data.actions:
        mc.assign_action(arm, action)
        curve = mt.channelbag(action).fcurves.find(f'pose.bones["{tip}"].location', index=0)
        frames = [float(k.co.x) for k in curve.keyframe_points]
        poses = []
        for f in frames:
            mt.frame_set(f)
            target = pc.skin(arm, tip)
            if action.name == spec["hello"]["action"]:
                t = carry(spec["hello"]["frames"], f)
                target = pc.turn(target, pivot, t * edge["curl"])
                target.translation += offset * t
            local = rest.inverted() @ pc.skin(arm, crest).inverted() @ target @ rest
            poses.append(local.decompose())
        pc.write_keys(SimpleNamespace(arm=arm), action, frames, {name: poses})
    # The last helper follows the outer tip exactly in all other actions.
    # Recheck clearance of the complete moving edge on the higher greeting.
    greeting = bpy.data.actions[spec["hello"]["action"]]
    mc.assign_action(arm, greeting)
    mc.play_on_meshes(greeting, [coat])
    ids = gp.rows(coat, arm, spec).ids
    heights = []
    for f in mt.key_times(greeting):
        mt.frame_set(f)
        heights.append(float(mt.coords(coat)[ids, 2].min() * 1000))
    report["actions"][greeting.name]["minClearanceMm"] = round(min(heights), 3)
    mc.assign_action(arm, None)
    mc.play_on_meshes(None, [coat])
    mt.reset_basis(arm)
    return report
