"""Settle between the front paws, with both hocks folded beside the hips.

Apply once on a round-three scene with NLA muted. Work in the original clips
so keys outside the sit-to-rest movement and all action slots are preserved.
"""

import math

import bpy
import numpy as np

import meshy_common as mc
import motion_tools as mt
import motion_tools_r3 as m3
from round3_clips import FC


def _rest(arm, plan, pose):
    """Measure lengths in bind pose, then solve both sides in the same frame."""
    arm.animation_data.action = None
    mt.reset_basis(arm)
    mt.update()
    rigs = {k: m3.LegRig3(arm, leg, leg["side"]) for k, leg in plan["authorLegs"].items()}
    order = sorted(pose["bend"], key=lambda n: mt.depth(arm.pose.bones[n]))
    targets = m3.fill_pose3(pose, plan["authorDefaults"], order, sorted(rigs))
    m3.apply_pose3(arm, mt.Frame(plan["forward"]), rigs, targets, plan["rootBone"], order)
    return {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}


def _write(arm, act, frames, mats):
    """Keep quaternion signs continuous, including across the seated key."""
    mc.assign_action(arm, act)
    bag = mt.channelbag(act)
    for name, values in mats.items():
        quats = m3.continuous([m.to_quaternion() for m in values])
        path = f'pose.bones["{name}"].rotation_quaternion'
        anchor = -1 if frames[0] == 0 else 0
        prev = [mt.fcurve(bag, path, j).evaluate(frames[anchor]) for j in range(4)]
        sign = -1 if np.dot(prev, quats[anchor]) < 0 else 1
        for j in range(4):
            mt.set_keys(bag, path, j, frames, [sign * q[j] for q in quats])
        mt.write_locations(act, name, frames, [m.to_translation() for m in values])


def _reach(arm, coat, act, frames, phase, legs, pads, swing):
    """Give the two sides a slight lead and follow as the paws reach.

    Measure the skinned pads, then translate each wrist or hock by the
    remaining height, retaining paw orientation and solving the two bones
    above. The arc vanishes with zero speed before both end poses.
    """
    u = np.array([m3.smoothstep(t) for t in phase])
    for _ in range(3):
        heights, _ = mt.measure(coat, pads, frames)
        delta = {}
        for name, h in heights.items():
            centre = 0.5 + legs[name]["side"] * swing["offset"]
            t = np.clip((phase - centre) / swing["span"] + 0.5, 0, 1)
            lift = swing[name[:4]] * np.sin(math.pi * t) ** 2
            target = h[phase.argmin()] * (1 - u) + h[phase.argmax()] * u + lift
            delta[name] = target - h
        if max(abs(v).max() for v in delta.values()) < 0.0001:
            break
        mt.pin_legs(arm, act, legs, frames, delta)


def apply(arm, coat, spec):
    """Replace the held body pose and the matching parts of both transitions."""
    plan = mc.read_json(mc.repo_path(spec["plan"]))
    legs = plan["authorLegs"]
    pads = FC["skin_sets"](coat, {k: [v["foot"], v["toe"]] for k, v in legs.items()})
    rest = _rest(arm, plan, spec["pose"])
    act = bpy.data.actions["authored_rest"]
    frames = m3.all_frames(act)
    old = m3.sample_basis(arm, act, frames)
    # Retain the original little looks around relative to the new head pose.
    held = {n: [pose] * len(frames) for n, pose in rest.items()}
    for n in ("head", "neck1", "neck2"):
        offset = rest[n] @ old[n][0].inverted()
        held[n] = [offset @ m for m in old[n]]
    _write(arm, act, frames, held)

    for name in ("authored_lie_down", "authored_rise"):
        act = bpy.data.actions[name]
        sit = spec["sitFrames"][name]
        end = m3.clip_frames(act) if name == "authored_lie_down" else 0
        frames = list(range(min(sit, end), max(sit, end) + 1))
        phase = (np.array(frames) - sit) / (end - sit)
        seated = m3.sample_basis(arm, act, [sit])
        mats = {n: [m3.mat_lerp(seated[n][0], pose, m3.smoothstep(t)) for t in phase]
                for n, pose in rest.items()}
        _write(arm, act, frames, mats)
        _reach(arm, coat, act, frames, phase, legs, pads, spec["swing"])
    arm.animation_data.action = None
    mt.reset_basis(arm)
    mt.update()
