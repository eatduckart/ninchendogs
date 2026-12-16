"""Seat the coat on the folded haunches, easing the long fringe into the tuck."""

import bpy

from author_round3_fix import NS, mc, ps
from low_sit import apply as author_sit


def tuck_fringe(rig, action, shifts, weights):
    """Convert the seated coat offsets in dog-space mm to helper-local keys.

    These six secondary coat controls are leaves. No shoulder, limb or spine
    joint changes length. The offsets fade with the coat's seated shape.
    """
    offsets = {
        f"fur.hind.{part}.{side}": rig.from_dog((sign * x, f, h)) / 1000
        for part, (x, f, h) in shifts.items()
        for side, sign in (("L", 1), ("R", -1))
    }
    frames = range(len(weights))
    tracks = {name: [] for name in offsets}
    mc.assign_action(rig.arm, action)
    for frame in frames:
        NS["set_frame"](frame)
        for name, delta in offsets.items():
            bone = rig.arm.pose.bones[name]
            parent = bone.parent
            basis = rig.A @ parent.matrix @ parent.bone.matrix_local.inverted() @ bone.bone.matrix_local
            tracks[name].append((basis.to_3x3().inverted() @ delta) * weights[frame])
    mc.assign_action(rig.arm, None)
    slot = next(s for s in action.slots if s.target_id_type == "OBJECT")
    bag = mc.channelbag(action, slot)
    for name, values in tracks.items():
        path = f'pose.bones["{name}"].location'
        for axis in range(3):
            curve = bag.fcurves.find(path, index=axis)
            bag.fcurves.remove(curve)
            NS["add_curve"](bag, path, axis, name, frames, [v[axis] for v in values])


def apply(arm, coat, spec):
    summary = author_sit(arm, coat, spec)
    recipe = mc.read_json(mc.repo_path(spec["baseRecipe"]))
    rig = ps.Rig(arm, recipe["rig"]["forwardLocal"])
    # The original coat, its alternate and the sweater share this compression
    # channel. Ease them in together for the final part of the descent.
    path = 'key_blocks["SitCoat3"].value'
    for name, info in summary.items():
        action = bpy.data.actions[name]
        frames = range(info["frames"])
        keys = spec["compression"][name]
        values = [v["SitCoat3"] for v in NS["morph_frames"]({"morphs": keys}, len(frames))]
        weights = [v / spec["fullCompression"] for v in values]
        tuck_fringe(rig, action, spec["coatShift"], weights)
        for slot in action.slots:
            if slot.target_id_type != "KEY":
                continue
            bag = mc.channelbag(action, slot)
            if not bag:
                continue
            curve = bag.fcurves.find(path)
            if curve:
                group = curve.group.name if curve.group else None
                bag.fcurves.remove(curve)
                NS["add_curve"](bag, path, 0, group, frames, values)
    mc.clear_pose(arm)
    return summary
