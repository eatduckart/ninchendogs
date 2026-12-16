"""Drive a low reach from a fit to the curls, without changing other actions or skin.

The companion pose table uses the original rig's coordinates. For each sample,
welded shoulder curls were projected to a smoothed shoulder-to-crown surface.
An inverse fit of joint turns and shifts balances the point and edge residuals
against the original skin. The table holds those fitted controls, independent
of frame rate. Keep the face and the paw contacts together during the reach.
"""

from math import cos, floor, pi, radians, sin

import bpy
from mathutils import Matrix, Vector

import meshy_common as mc
import motion_tools_r3 as m3


def sample(keys, frame):
    """Frame, fraction of reach, side sweep and mouth opening."""
    for a, b in zip(keys, keys[1:]):
        if frame <= b[0]:
            t = (frame - a[0]) / (b[0] - a[0])
            u = 0.5 - 0.5 * cos(pi * t)
            return tuple(x + u * (y - x) for x, y in zip(a[1:], b[1:]))
    return keys[-1][1:]


def curve(table, u):
    """Cardinal interpolation on the turn toward the floor."""
    f = u * (len(table) - 1)
    i = min(floor(f), len(table) - 2)
    t = f - i
    p = table[max(i - 1, 0)]
    q, r = table[i], table[i + 1]
    s = table[min(i + 2, len(table) - 1)]
    for knot in zip(p, q, r, s):
        yield tuple(b + 0.5 * t * (c - a + t * (2*a - 5*b + 4*c - d +
                    t * (3*b - a - 3*c + d))) for a, b, c, d in zip(*knot))


def about(point, degrees, axis):
    return Matrix.Translation(point) @ Matrix.Rotation(radians(degrees), 4, axis) @ Matrix.Translation(-point)


def apply(arm, coat, spec):
    """Bake all four actions on the same planted stance, leaving all other keys as authored."""
    bones = arm.data.bones
    rest = {b.name: arm.matrix_world @ b.matrix_local for b in bones}
    inv = {n: m.inverted() for n, m in rest.items()}
    for name, motion in spec["clips"].items():
        assert bpy.data.actions.get(name) is not None
        mats = {n: [] for n in rest}
        frames = motion["keys"][-1][0]
        table = spec["poses"][motion["target"]]
        for frame in range(frames + 1):
            reach, sweep, opening = sample(motion["keys"], frame)
            delta = {n: Matrix.Identity(4) for n in rest}
            for n, (forward, up, pitch) in zip(spec["joints"], curve(table, reach), strict=True):
                shift = Vector((0, forward / 1000, up / 1000))
                delta[n] = Matrix.Translation(shift) @ about(rest[n].translation, pitch, 'X')
            head, jaw = spec["pitch"], spec["jaw"]
            yaw = about(Vector((0, 0.105, 0.269)), sweep, 'Z')
            for n in spec["headBranches"]:
                delta[n] = yaw @ delta[n]
            mouth = delta[head] @ about(rest[jaw].translation, -opening, 'X')
            for b in [bones[jaw], *bones[jaw].children_recursive]:
                delta[b.name] = mouth
            tail = spec["wag"]
            wag = about(rest[tail].translation, 6 * sin(4*pi*frame/frames) * reach, 'Z')
            for b in [bones[tail], *bones[tail].children_recursive]:
                delta[b.name] = wag
            for b in bones:
                n = b.name
                parent = delta[b.parent.name].inverted() if b.parent else Matrix.Translation((0, 0, 0.00035))
                mats[n].append(inv[n] @ parent @ delta[n] @ rest[n])
        # Keep neutral morph tracks on the retimed action. Vitals are added by the engine.
        neutral = []
        source = bpy.data.actions[name]
        for slot in source.slots:
            if slot.target_id_type != "KEY":
                continue
            curves = mc.channelbag(source, slot).fcurves
            if any(abs(key.co.y) > 1e-8 for fc in curves for key in fc.keyframe_points):
                raise ValueError("An animated morph needs its own timing.")
            neutral.append((slot.name_display, [(fc.data_path, fc.array_index) for fc in curves]))
        act = m3.bake(arm, name, mats)
        for label, channels in neutral:
            slot = act.slots.new(id_type="KEY", name=label)
            bag = mc.channelbag(act, slot, create=True)
            for path, index in channels:
                curve_keys = bag.fcurves.new(path, index=index).keyframe_points
                curve_keys.add(frames + 1)
                for i, key in enumerate(curve_keys):
                    key.co = (i, 0.0)
                    key.interpolation = "LINEAR"
