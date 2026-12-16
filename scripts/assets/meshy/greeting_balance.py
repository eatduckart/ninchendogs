"""Lift the front paws into a greeting and settle over the planted hind paws.

Run on the round-three combined scene, with NLA muted. Only the greeting's
upper-body and front-leg rotation curves are rewritten. World axes are those
of the authoring scene (+Y forward, +Z up).
"""

import math

import bpy
from mathutils import Quaternion

from meshy_common import assign_action
import motion_tools as mt
from motion_tools_r3 import continuous, sample_mono, smoothstep


# Seconds, extra pitch and side-to-side weight transfer, in degrees. The
# second small adjustment trails the initial rise. The original root still
# carries the weight across the feet through the middle of the greeting.
BALANCE = [
    (0.41, 0, 0), (0.76, 3.2, -1.1), (0.94, 5.4, -2.4),
    (1.20, 3.6, 1.6), (1.43, 4.8, -0.7), (1.69, 4.1, -1.8),
    (1.96, 5.2, 2.3), (2.17, 3.7, -0.8), (2.57, 0, 0),
]

# Shoulder to elbow, elbow to wrist, wrist to paw, paw to toe. These are
# segment elevations from forward. The carpus unfolds a beat after the elbow.
REACH = [
    (0.30, -93, -84, -83, -27), (0.44, -82, -77, -87, -42),
    (0.58, -66, -44, -64, -27), (0.74, -47, 13, -20, 27),
    (0.91, -40, 44, 28, 88), (1.14, -42, 39, 24, 83),
    (1.40, -40, 43, 26, 86), (1.75, -43, 40, 24, 84),
    (2.05, -40, 43, 28, 88), (2.17, -42, 39, 23, 81),
    (2.34, -51, 0, -31, 17), (2.48, -66, -48, -68, -29),
    (2.62, -80, -83, -87, -46), (2.72, -94, -87, -83, -27),
]


def _sample(keys, t):
    return sample_mono([{"t": s, "pose": {"angles": v}} for s, *v in keys], t, False)["angles"]


def _pitch(deg):
    return Quaternion((1, 0, 0), math.radians(deg))


def _roll(deg):
    return Quaternion((0, 1, 0), math.radians(deg))


def apply(arm, coat, spec):
    """Keep contact, timing, action slots and the entrance/exit seam intact."""
    act = bpy.data.actions["authored_paws_up"]
    assign_action(arm, act)
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    start = act.frame_range[0]
    times = [f for f in mt.key_times(act) if 0.30 < (f - start) / fps < 2.70]
    bones = arm.pose.bones
    bind = {b.name: arm.matrix_world @ b.matrix_local for b in arm.data.bones}
    chains = {}
    for side in "LR":
        parts = [f"front{part}.{side}" for part in ("Upr", "Lwr", "Horselink", "Foot", "Toe")]
        chain = []
        for a, b in zip(parts, parts[1:]):
            d = bind[b].translation - bind[a].translation
            chain.append((a, math.degrees(math.atan2(d.z, d.y))))
        chains[side] = chain

    rotations = {}
    for frame in times:
        mt.frame_set(frame)
        t = (frame - start) / fps
        pitch, roll = _sample(BALANCE, t)
        reach = _sample(REACH, t)

        # Spread the correction over the spine. Keep the eyes on the person
        # as the shoulders move underneath, leaving a little head follow.
        for name, p, r in (("spine_02", 0.55, 0.6), ("spine2", 0.45, 0.4),
                           ("neck1", -0.55, -0.45), ("head", -0.25, -0.25)):
            pb = bones[name]
            world = (arm.matrix_world @ pb.matrix).to_quaternion()
            delta = _roll(roll * r) @ _pitch(pitch * p)
            q = pb.rotation_quaternion @ world.inverted() @ delta @ world
            rotations.setdefault(name, []).append(q)

        # Set absolute segment directions only while airborne. Convert back
        # to local joint turns so the lift follows the original body motion.
        w = smoothstep((t - 0.30) / 0.14) * smoothstep((2.70 - t) / 0.14)
        for side, chain in chains.items():
            sign = 1 if side == "R" else -1
            offset = sign * roll * 0.9
            prev = None
            for (name, rest), target, follow in zip(chain, reach, (0.4, 1, 0.8, 0.5)):
                pb = bones[name]
                parent = pb.parent.name
                parent_q = prev if prev is not None else (arm.matrix_world @ pb.parent.matrix).to_quaternion()
                goal = _pitch(target + offset * follow - rest) @ bind[name].to_quaternion()
                local = bind[name].to_quaternion().inverted() @ bind[parent].to_quaternion()
                q = local @ parent_q.inverted() @ goal
                rotations.setdefault(name, []).append(pb.rotation_quaternion.slerp(q, w))
                prev = goal
                if name.startswith("frontLwr"):
                    # The forearm has a second segment before the wrist.
                    mid = bones[f"frontLeg.{side}_04"]
                    prev = goal @ pb.matrix.to_quaternion().inverted() @ mid.matrix.to_quaternion()

    bag = mt.channelbag(act)
    for name, values in rotations.items():
        path = bones[name].path_from_id("rotation_quaternion")
        for i, channel in enumerate(zip(*continuous(values))):
            mt.set_keys(bag, path, i, times, channel)
    mt.frame_set(start)
