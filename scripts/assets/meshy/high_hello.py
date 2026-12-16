"""Reach forward and up in the high greeting on the separate plume study.

Work in armature space (forward is -Y) using the pivots of the approved skin.
The skin follows the source joints even where the newer rig's bone origins
differ. Keep the head, neck, tilt, trunk, tail and supporting paws intact.
"""

import math

import bpy
from mathutils import Matrix, Vector

import meshy_common as mc
import motion_tools as mt
from motion_tools_r3 import sample_mono, smoothstep


def _elevation(v):
    return math.degrees(math.atan2(v.z, -v.y))


def apply(arm, coat, spec):
    """Edit only the front legs of the higher, unbound greeting, with NLA muted."""
    clip = bpy.data.actions["authored_paws_up"]
    mc.assign_action(arm, clip)
    frames = mt.key_times(clip)
    keys = [{"t": f, "pose": {"angles": angles}} for f, *angles in spec["reach"]]
    channels = {}
    locations = {}
    bones = arm.pose.bones
    rest = {b.name: b.matrix_local for b in arm.data.bones}
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base

    for frame in frames:
        mt.frame_set(frame)
        t = (frame - frames[0]) * spec["fps"] / fps
        weight = smoothstep((t - keys[0]["t"]) / spec["fadeFrames"])
        weight *= smoothstep((keys[-1]["t"] - t) / spec["fadeFrames"])
        upper, lower, paw, pat = sample_mono(keys, t, False)["angles"]

        for side, pivots in spec["pivotsMm"].items():
            s, e, w = (Vector(p) * 0.001 for p in pivots)
            lead = pat if side == spec["lead"] else 0.0
            turns = [
                ("frontUpr", s, upper + lead * 0.5 - _elevation(e - s)),
                ("frontLwr", e, lower + lead - _elevation(w - e)),
                ("frontHorselink", w, paw + lead),
            ]
            # The chest carries the shoulder. Move each subsequent pivot
            # with the preceding segment, then turn about that moving point.
            skin = bones["chest"].matrix @ rest["chest"].inverted()
            for part, pivot, degrees in turns:
                name = f"{part}.{side}"
                pb = bones[name]
                parent = pb.parent.name
                prev = bones[parent].matrix if part == "frontUpr" else skin @ rest[parent]
                pitch = Matrix.Rotation(math.radians(-degrees), 4, 'X')
                skin = Matrix.Translation(skin @ pivot) @ pitch @ Matrix.Translation(-pivot)
                local = rest[name].inverted() @ rest[parent] @ prev.inverted() @ skin @ rest[name]
                rot = pb.rotation_quaternion.slerp(local.to_quaternion(), weight)
                loc = pb.location.lerp(local.translation, weight)
                channels.setdefault(name, []).append(rot)
                locations.setdefault(name, []).append(loc)

    mt.write_rotations(arm, clip, channels, frames)
    for name, locs in locations.items():
        mt.write_locations(clip, name, frames, locs)
    mt.frame_set(frames[0])
