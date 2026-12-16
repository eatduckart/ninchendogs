"""author_round3.py with one more recipe step for a fix pass: `plant`, chosen paws of carried clips kept on one spot.

Usage (from the repo root), the same arguments as author_round3.py:
  blender --background --factory-startup --python scripts/assets/meshy/author_round3_fix.py -- <recipe.json>
      --work <scratch dir> [--export] [--check-all]

plant (optional): the recipe may carry
  "plant": [{"clip": "<action>", "legs": ["<leg name>", ...], "why": "..."}]
For every whole frame of each named action (a clip carried over from an earlier round, not authored from key
poses), each named hind leg is solved again with pose_solver.py's own leg solver: the paw joint goes to one fixed
spot on the floor (the mean of where the clip had it, across the floor, at the stand's paw height), its metatarsus
at the stand's lean and the paw flat as at the stand, the hip where the clip has it; so the paw stays planted while
the body moves above it. Only that leg's chain and paw bones are rekeyed; every other key of the clip, and every
other clip, stays as it was.

Then author_round3.py runs unchanged (author, check, export), and the plant record is added to
<work>/round3-report.json.
Nothing in this file names a dog.
"""

import json
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "author_round3.py")
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True

with open(SRC, "r", encoding="utf-8") as fh:
    _src = fh.read()
NS = {"__file__": SRC, "__name__": "author_round3_lib"}
exec(compile(_src[:_src.rfind("\nmain()")], SRC, "exec"), NS)
mc, ps = NS["mc"], NS["ps"]
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

PLANTED = []


def whole_frames(act):
    f0, f1 = act.frame_range
    frames = list(range(int(math.ceil(f0 - 1e-6)), int(math.floor(f1 + 1e-6)) + 1))
    if f1 - frames[-1] > 1e-3:
        frames.append(float(f1))
    return frames


def local_basis(arm, b, W):
    """Pose-bone basis that puts bone b at world matrix W[b] under its parent's world matrix W[parent]."""
    A_inv = arm.matrix_world.inverted()
    bone = arm.data.bones[b]
    if bone.parent is None:
        return bone.matrix_local.inverted() @ A_inv @ W[b]
    rel = bone.parent.matrix_local.inverted() @ bone.matrix_local
    return rel.inverted() @ (A_inv @ W[bone.parent.name]).inverted() @ (A_inv @ W[b])


def plant(scn, spec):
    rig, poser = scn.rig, scn.poser
    act = bpy.data.actions[spec["clip"]]
    legs = [l for l in scn.spec["legs"] if l["name"] in spec["legs"]]
    if any(l["kind"] != "hind" for l in legs):
        raise SystemExit("plant: only hind legs (a fore leg's shoulder blade has no carried pose to keep)")
    root = scn.spec["trunk"]["root"]
    NS["play"](scn, act)
    frames = whole_frames(act)
    # Where each paw goes: the clip's mean spot across the floor, at the stand's paw height.
    spots, before = {}, {}
    for leg in legs:
        pts = []
        for f in frames:
            NS["set_frame"](f)
            pts.append(rig.to_dog(rig.current_world()[leg["bones"][3]].to_translation()))
        P = np.array([list(p) for p in pts])
        stand = rig.to_dog(scn.stand_W[leg["bones"][3]].to_translation())
        spots[leg["name"]] = [float(P[:, 0].mean()), float(P[:, 1].mean()), float(stand[2])]
        before[leg["name"]] = {"acrossMm": round(float(np.ptp(P[:, 1])) * 1000, 1),
                               "sideMm": round(float(np.ptp(P[:, 0])) * 1000, 1),
                               "heightMm": [round(float(P[:, 2].min()) * 1000, 1), round(float(P[:, 2].max()) * 1000, 1)]}
    tracks = {}
    reach = {l["name"]: 0.0 for l in legs}
    for f in frames:
        NS["set_frame"](f)
        W = rig.current_world()
        G = {b: W[b].to_quaternion() @ rig.rest_q[b].inverted() for b in rig.order}
        q_body = G[root] @ poser.sG[root].inverted()
        W_new = dict(W)
        for leg in legs:
            lp = {"paw": spots[leg["name"]], "lowPitch": 0.0, "pawFollow": 1.0}
            note = poser.solve_leg(leg, lp, G, W, q_body, {})
            reach[leg["name"]] = max(reach[leg["name"]], note["reach"])
            fk = rig.fk(G, W[root].to_translation())
            chain = [b for b in rig.order if b in leg["bones"]]
            shift = Matrix.Translation(W[leg["bones"][0]].to_translation() - fk[leg["bones"][0]].to_translation())
            for b in chain:
                W_new[b] = shift @ fk[b]
            for b in chain:
                tracks.setdefault(b, []).append(local_basis(scn.arm, b, W_new).decompose())
    write_keys(scn, act, frames, tracks)
    NS["play"](scn, act)
    after = {}
    for leg in legs:
        pts = []
        for f in frames:
            NS["set_frame"](f)
            pts.append(rig.to_dog(rig.current_world()[leg["bones"][3]].to_translation()))
        P = np.array([list(p) for p in pts])
        after[leg["name"]] = {"acrossMm": round(float(np.ptp(P[:, 1])) * 1000, 2),
                              "sideMm": round(float(np.ptp(P[:, 0])) * 1000, 2),
                              "heightMm": [round(float(P[:, 2].min()) * 1000, 2), round(float(P[:, 2].max()) * 1000, 2)]}
    rec = {"clip": spec["clip"], "legs": spec["legs"], "why": spec.get("why"), "frames": len(frames),
           "spotsMm": {k: [round(v * 1000, 1) for v in s] for k, s in spots.items()},
           "pawJointTravelBefore": before, "pawJointTravelAfter": after,
           "legReachMax": {k: round(v, 4) for k, v in reach.items()}, "bonesRekeyed": sorted(tracks)}
    PLANTED.append(rec)
    NS["log"](f"plant {spec['clip']}: {json.dumps(rec)}")
    scn.silence()


def write_keys(scn, act, frames, tracks):
    slot = next(s for s in act.slots if s.target_id_type == "OBJECT")
    bag = mc.channelbag(act, slot)
    for b in tracks:
        for fc in [fc for fc in bag.fcurves if fc.data_path.startswith(f'pose.bones["{b}"].')
                   and fc.data_path.split(".")[-1] in ("location", "rotation_quaternion", "rotation_euler", "scale")]:
            bag.fcurves.remove(fc)
    xs = np.array(frames, dtype=np.float64)
    n = len(frames)
    for b, seq in tracks.items():
        q = np.array([[r.w, r.x, r.y, r.z] for _l, r, _s in seq])
        for i in range(1, n):
            if np.dot(q[i], q[i - 1]) < 0:
                q[i] = -q[i]
        for prop, vals in (("location", np.array([list(l) for l, _r, _s in seq])), ("rotation_quaternion", q),
                           ("scale", np.array([list(s) for _l, _r, s in seq]))):
            for i in range(vals.shape[1]):
                NS["add_curve"](bag, f'pose.bones["{b}"].{prop}', i, b, xs, vals[:, i])
    for pb in scn.arm.pose.bones:
        pb.rotation_mode = "QUATERNION"


class PlantScene(NS["Scene"]):
    def __init__(self, recipe):
        super().__init__(recipe)
        for spec in recipe.get("plant", []):
            plant(self, spec)


NS["Scene"] = PlantScene
if __name__ == "__main__":
    NS["main"]()
    args = mc.parse_args(["recipe"], {"work": None})
    rep_path = os.path.join(os.path.abspath(args.work), "round3-report.json")
    if PLANTED and os.path.exists(rep_path):
        rep = mc.read_json(rep_path)
        rep["plant"] = PLANTED
        mc.write_json(rep_path, rep)
