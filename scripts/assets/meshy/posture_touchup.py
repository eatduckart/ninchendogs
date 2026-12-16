"""Posture touch-up for kept clips of a round-2 scene: stand a clip taller, towards a reference stance.

Usage (from the repo root), between rig_round2.py's contact and export phases:
  blender --background --factory-startup --python scripts/assets/meshy/posture_touchup.py -- <dog-id>
      --plan assets-source/meshy/<dog-id>/round2-plan.json --work <scratch dir>

It opens <work>/round2-contact.blend, changes the clips listed in plan.posture.clips, measures their floor contact
again with rig_round2.py's own rule, writes <work>/round2-contact.blend back and adds a "posture" section (and the new
contact records) to <work>/round2-report.json. Then rig_round2.py --from-blend <work>/round2-contact.blend exports.

Per key frame of a listed clip (world space, on the new skeleton):
  1. the whole body rises so the shoulder joints reach the reference clip's mean shoulder height (keepVariation of the
     clip's own rise and fall around its mean is kept);
  2. the torso turns about the shoulder midpoint, nose down, until the hip joints reach the reference clip's mean
     hip height the same way (the back stays as it was: the torso turns as one piece);
  3. the neck base takes back that turn, so the neck and head keep their own world orientation (the head tip and
     the look stay as they were, a few mm higher);
  4. each paw may move across the floor by pawShare of the way to its mean spot in the reference clip (one constant
     shift per paw, so a planted paw stays planted and on the floor); a hind paw keeps its world orientation and
     the bone above it turns about the paw joint towards the reference direction (hockShare), so the hock opens;
  5. each leg is solved again as a two-bone chain from its moved hip or shoulder to that end joint;
  6. with tailFromReference, the tail bones take the reference clip's mean pose relative to their parents, plus the
     clip's own motion around its mean.
The rise in 1 and 2 is scaled down on any frame where a leg would need more than reachMargin of its full length,
then that scale is smoothed over smoothFrames neighbours (a moving minimum, then a moving mean), so no leg locks
straight and the motion stays smooth.
Nothing in this file names a dog; bone roles and clips come from the plan.
"""

import math
import os
import sys

import bpy

sys.dont_write_bytecode = True
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import meshy_common as mc  # noqa: E402


def round2_lib():
    """rig_round2.py's helpers without running its main (it is a script)."""
    path = os.path.join(HERE, "rig_round2.py")
    with open(path, "r", encoding="utf-8") as fh:
        src = fh.read()
    cut = src.rfind("\nmain()")
    ns = {"__file__": path, "__name__": "round2_lib"}
    exec(compile(src[:cut], path, "exec"), ns)
    return ns


R = round2_lib()


def log(msg):
    print(f"[posture] {msg}", flush=True)


def mid(P, names):
    return sum((P[n].to_translation() for n in names), Vector()) / len(names)


def descendants(arm, name):
    out, stack = [], [arm.data.bones[name]]
    while stack:
        b = stack.pop()
        for c in b.children:
            out.append(c.name)
            stack.append(c)
    return out


def sample(arm, act):
    mc.assign_action(arm, act)
    frames = R["action_frames"](act)
    Ps = []
    for f in frames:
        R["set_frame"](f)
        Ps.append(R["posed_world"](arm))
    return frames, Ps


def local_rot(P, arm, b):
    p = arm.data.bones[b].parent.name
    return (P[p].to_quaternion().inverted() @ P[b].to_quaternion()).normalized()


def mean_quat(qs):
    """Mean of unit quaternions (sign-aligned average, normalised): fine for the small spreads of a clip."""
    q0 = qs[0]
    acc = np.zeros(4)
    for q in qs:
        v = np.array([q.w, q.x, q.y, q.z])
        if np.dot(v, [q0.w, q0.x, q0.y, q0.z]) < 0:
            v = -v
        acc += v
    acc /= np.linalg.norm(acc)
    return Quaternion(acc)


def solve_chain(P, arm, chain, end_world, margin=0.9999):
    """Two-bone chain (upper, lower, end): the upper bone's head stays where P has it; the end bone takes end_world
    exactly; the middle joint bends in the plane the chain had in P. Returns whether the end was in reach."""
    up_b, lo_b, end_b = chain
    H = P[up_b].to_translation()
    K = P[lo_b].to_translation()
    J = P[end_b].to_translation()
    Jt = end_world.to_translation()
    l1 = (arm.data.bones[lo_b].head_local - arm.data.bones[up_b].head_local).length
    l2 = (arm.data.bones[end_b].head_local - arm.data.bones[lo_b].head_local).length
    pole = R["rest_pole"](H, K, J)
    K2, ok = R["two_bone"](H, Jt, l1, l2, pole, margin)
    R1 = (K - H).rotation_difference(K2 - H).to_matrix().to_4x4()
    D1 = Matrix.Translation(H) @ R1 @ Matrix.Translation(-H)
    J1 = D1 @ J
    R2 = (J1 - K2).rotation_difference(Jt - K2).to_matrix().to_4x4()
    D2 = Matrix.Translation(K2) @ R2 @ Matrix.Translation(-K2)
    P[up_b] = D1 @ P[up_b]
    P[lo_b] = D2 @ D1 @ P[lo_b]
    P[end_b] = end_world.copy()
    return ok


def joint_angles(P, chain_a):
    """Inner angles (degrees, 180 = straight) at the middle and end joints of a chain (upper, lower, end, after)."""
    pts = [P[b].to_translation() for b in chain_a]
    out = []
    for i in range(1, len(pts) - 1):
        out.append(round(180.0 - math.degrees((pts[i] - pts[i - 1]).angle(pts[i + 1] - pts[i])), 1))
    return out


def touch_clip(st, spec, roles, fwd, lat):
    arm = st.arm
    act = bpy.data.actions[spec["name"]]
    ref = bpy.data.actions[spec["reference"]]
    hind = roles["hindChains"]
    fore = roles["foreChains"]
    hips_j = [c[0] for c in hind]
    shoulders = [c[0] for c in fore]
    _rf, Pref = sample(arm, ref)
    ref_sh = float(np.mean([mid(P, shoulders).z for P in Pref]))
    ref_hip = float(np.mean([mid(P, hips_j).z for P in Pref]))
    frames, Ps = sample(arm, act)
    sh = np.array([mid(P, shoulders).z for P in Ps])
    hp = np.array([mid(P, hips_j).z for P in Ps])
    keep = spec.get("keepVariation", 0.0)
    lift = spec.get("shoulderShare", 1.0) * ((ref_sh - sh.mean()) + (1.0 - keep) * (sh.mean() - sh))
    hip_target = hp + lift + spec.get("hipShare", 1.0) * ((ref_hip - (hp.mean() + lift.mean())) + (1.0 - keep) * (hp.mean() - hp))
    tail = roles.get("tail", []) if spec.get("tailFromReference") else []
    tail_ref = {b: mean_quat([local_rot(P, arm, b) for P in Pref]) for b in tail}
    tail_mean = {b: mean_quat([local_rot(P, arm, b) for P in Ps]) for b in tail}
    pelvis, neck_base = roles["pelvis"], roles["neckBase"]
    torso = [pelvis] + descendants(arm, pelvis)
    neck_set = set([neck_base] + descendants(arm, neck_base))
    meta_ref = []
    for k, c in enumerate(hind):
        v = sum(((P[roles["hindPaws"][k]].to_translation() - P[c[2]].to_translation()).normalized() for P in Pref), Vector())
        meta_ref.append(v.normalized())
    # Each paw (the hind paw bone, the fore chain end) moves across the floor by pawShare of the way from its mean spot
    # in the clip to its mean spot in the reference clip (a constant shift, so a planted paw stays planted).
    paw_off = []
    for k, c in enumerate(hind + fore):
        b = roles["hindPaws"][k] if k < len(hind) else c[2]
        d = (sum((P[b].to_translation() for P in Pref), Vector()) / len(Pref)
             - sum((P[b].to_translation() for P in Ps), Vector()) / len(Ps)) * spec.get("pawShare", 0.0)
        d.z = 0.0
        paw_off.append(d)
    reach_ok = True
    misses = []
    turns, before, after = [], [], []
    new_Ps = []

    def pose_frame(i, sc):
        """Frame i with the rise scaled by sc (0 = as it was, 1 = the full rise). Returns the pose, the torso turn
        and the chains whose end was out of reach."""
        P0 = Ps[i]
        P = {b: M.copy() for b, M in P0.items()}
        up = Matrix.Translation((0.0, 0.0, float(lift[i]) * sc))
        P = {b: up @ M for b, M in P.items()}
        S = mid(P, shoulders)
        H0 = mid(P, hips_j)
        short = []
        # Nose-down turn of the torso about the shoulder midpoint that brings the hip joints to their target height.
        lo_a, hi_a = -40.0, 40.0
        for _ in range(60):
            a = 0.5 * (lo_a + hi_a)
            z = (Matrix.Translation(S) @ R["rot"](lat, a).to_4x4() @ Matrix.Translation(-S) @ H0).z
            if z < hp[i] + sc * (hip_target[i] - hp[i]):
                hi_a = a
            else:
                lo_a = a
        ang = 0.5 * (lo_a + hi_a)
        G = Matrix.Translation(S) @ R["rot"](lat, ang).to_4x4() @ Matrix.Translation(-S)
        for b in torso:
            if b not in neck_set:
                P[b] = G @ P[b]
        # The neck base keeps its own world orientation (its head moves with the chest); its children follow it.
        nb_old = P[neck_base].copy()
        nb_new = Matrix.Translation(G @ nb_old.to_translation()) @ nb_old.to_3x3().to_4x4()
        for b in neck_set:
            P[b] = nb_new @ nb_old.inverted() @ P[b]
        # Tail: the reference pose relative to the parent, plus the clip's own motion around its mean.
        for b in tail:
            par = arm.data.bones[b].parent.name
            q_old = local_rot(P0, arm, b)
            q_new = tail_ref[b] @ tail_mean[b].inverted() @ q_old
            loc = P[b].to_translation()
            sub = [b] + descendants(arm, b)
            old_b = P[b].copy()
            new_b = Matrix.LocRotScale(loc, (P[par].to_quaternion() @ q_new).normalized(), Vector((1, 1, 1)))
            for d in sub:
                P[d] = new_b @ old_b.inverted() @ P[d]
        # Fore legs: the end joint (the paw) keeps its original world transform. Hind legs: the paw keeps its
        # original world transform and the bone above it (the metatarsus) turns about the paw joint towards the
        # reference clip's mean direction (hockShare), so the hock rises and opens; thigh and shin solve to it.
        for k, c in enumerate(hind + fore):
            off = Matrix.Translation(paw_off[k])
            end_world = off @ P0[c[2]]
            paw = roles["hindPaws"][k] if k < len(hind) else None
            if paw is not None:
                pivot = (off @ P0[paw]).to_translation()
                d_cur = pivot - P0[c[2]].to_translation()
                turn = Quaternion().slerp(d_cur.rotation_difference(meta_ref[k] * d_cur.length), spec.get("hockShare", 1.0))
                end_world = Matrix.Translation(pivot) @ turn.to_matrix().to_4x4() @ Matrix.Translation(-pivot) @ end_world
            sub_old = {d: P[d].copy() for d in descendants(arm, c[2])}
            end_cur = P[c[2]].copy()
            if not solve_chain(P, arm, c, end_world, margin):
                short.append(c[0])
            for d, M in sub_old.items():
                P[d] = P[c[2]] @ end_cur.inverted() @ M
            if paw is not None:
                for d in [paw] + descendants(arm, paw):
                    P[d] = off @ P0[d]
        return P, ang, short

    # The largest share of the rise (up to 1) that keeps every leg within reach on each frame, then smoothed over
    # neighbouring frames (a moving minimum, then a moving mean of the same radius, so no frame goes past its own).
    margin = spec.get("reachMargin", 0.995)
    best = []
    for i in range(len(Ps)):
        if not pose_frame(i, 1.0)[2]:
            best.append(1.0)
            continue
        lo_s, hi_s = 0.0, 1.0
        for _ in range(14):
            m = 0.5 * (lo_s + hi_s)
            if pose_frame(i, m)[2]:
                hi_s = m
            else:
                lo_s = m
        best.append(lo_s)
    best = np.array(best)
    rad = int(spec.get("smoothFrames", 6))
    n = len(best)
    cyc = R["is_cyclic"](act)

    def window(arr, j, fn):
        idx = [(j + d) % n if cyc else min(max(j + d, 0), n - 1) for d in range(-rad, rad + 1)]
        return fn(arr[idx])
    mins = np.array([window(best, j, np.min) for j in range(n)])
    scale = np.array([window(mins, j, np.mean) for j in range(n)])
    for i, P0 in enumerate(Ps):
        P, ang, short = pose_frame(i, float(scale[i]))
        turns.append(ang)
        reach_ok &= not short
        misses.extend({"frame": round(frames[i], 3), "chain": c} for c in short)
        before.append({"hipJointMm": round(float(hp[i]) * 1000, 1), "shoulderMm": round(float(sh[i]) * 1000, 1),
                       "hind": [joint_angles(P0, list(c) + [roles["hindPaws"][k]]) for k, c in enumerate(hind)]})
        after.append({"hipJointMm": round(mid(P, hips_j).z * 1000, 1), "shoulderMm": round(mid(P, shoulders).z * 1000, 1),
                      "hind": [joint_angles(P, list(c) + [roles["hindPaws"][k]]) for k, c in enumerate(hind)]})
        new_Ps.append(P)
    # Children of a chain's upper and lower bones that are not on the chain (helpers) keep their original local
    # transform relative to their parent.
    keep_local = set()
    for c in hind + fore:
        for parent_b in c[:2]:
            for ch in arm.data.bones[parent_b].children:
                if ch.name not in c:
                    keep_local.update([ch.name] + descendants(arm, ch.name))
    for P0, P in zip(Ps, new_Ps):
        for b in R["rt"].bone_order(arm):
            if b in keep_local:
                par = arm.data.bones[b].parent.name
                P[b] = P[par] @ P0[par].inverted() @ P0[b]
    # Keys are rewritten only for bones whose local transform changed; the rest keep their own keys (or none).
    tracks = {}
    for b in R["rt"].bone_order(arm):
        new = [R["local_basis"](arm, b, P) for P in new_Ps]
        old = [R["local_basis"](arm, b, P0) for P0 in Ps]
        if max(max(abs(x - y) for rn, ro in zip(n, o) for x, y in zip(rn, ro)) for n, o in zip(new, old)) > 1e-6:
            tracks[b] = [M.decompose() for M in new]
    R["write_keys"](act, arm, frames, tracks)
    ref_angles = [joint_angles(Pref[0], list(c) + [roles["hindPaws"][k]]) for k, c in enumerate(hind)]

    def stats(rows, key):
        v = np.array([r[key] for r in rows])
        return [round(float(v.min()), 1), round(float(v.max()), 1), round(float(v.mean()), 1)]

    def angle_stats(rows):
        out = []
        for k in range(len(hind)):
            arr = np.array([r["hind"][k] for r in rows])
            out.append({"stifleDeg": [round(float(arr[:, 0].min()), 1), round(float(arr[:, 0].max()), 1), round(float(arr[:, 0].mean()), 1)],
                        "hockDeg": [round(float(arr[:, 1].min()), 1), round(float(arr[:, 1].max()), 1), round(float(arr[:, 1].mean()), 1)]})
        return out
    rec = {"clip": spec["name"], "reference": spec["reference"], "spec": spec, "frames": len(frames),
           "referenceMm": {"hipJoint": round(ref_hip * 1000, 1), "shoulder": round(ref_sh * 1000, 1)},
           "referenceHindAnglesDeg": [{"stifleDeg": a[0], "hockDeg": a[1]} for a in ref_angles],
           "bodyLiftMm": [round(float(lift.min()) * 1000, 1), round(float(lift.max()) * 1000, 1)],
           "torsoTurnDeg": [round(min(turns), 2), round(max(turns), 2)],
           "before": {"hipJointMm": stats(before, "hipJointMm"), "shoulderMm": stats(before, "shoulderMm"), "hind": angle_stats(before)},
           "after": {"hipJointMm": stats(after, "hipJointMm"), "shoulderMm": stats(after, "shoulderMm"), "hind": angle_stats(after)},
           "riseShare": [round(float(scale.min()), 3), round(float(scale.max()), 3), round(float(scale.mean()), 3)], "pawShiftMm": [round(v.length * 1000, 1) for v in paw_off], "bonesRekeyed": sorted(tracks), "legsInReach": bool(reach_ok), "outOfReach": misses[:20], "outOfReachCount": len(misses)}
    log(f"{spec['name']}: hip joints {rec['before']['hipJointMm']} -> {rec['after']['hipJointMm']} mm "
        f"(reference {rec['referenceMm']['hipJoint']}), torso turn {rec['torsoTurnDeg']} deg, legs in reach {reach_ok}")
    return rec


def main():
    args = mc.parse_args(["dog"], {"plan": None, "work": None, "config": mc.DEFAULT_CONFIG})
    if not args.plan or not args.work:
        raise SystemExit("--plan and --work are required")
    plan = mc.read_json(mc.repo_path(args.plan) if not os.path.isabs(args.plan) else args.plan)
    cfg = mc.load_config(args.config)
    dog = mc.dog_entry(cfg, args.dog)
    work = os.path.abspath(args.work)
    blend = os.path.join(work, "round2-contact.blend")
    report_path = os.path.join(work, "round2-report.json")
    report = mc.read_json(report_path)
    bpy.ops.wm.open_mainfile(filepath=blend)
    st = R["State"](args.dog, dog["transfer"], plan)
    pcfg = plan["posture"]
    roles = pcfg["roles"]
    arm = st.arm
    A = arm.matrix_world
    hip_mid = sum((A @ arm.data.bones[c[0]].head_local for c in roles["hindChains"]), Vector()) / len(roles["hindChains"])
    fore_mid = sum((A @ arm.data.bones[c[0]].head_local for c in roles["foreChains"]), Vector()) / len(roles["foreChains"])
    fwd = fore_mid - hip_mid
    fwd.z = 0.0
    fwd.normalize()
    lat = fwd.cross(Vector((0.0, 0.0, 1.0))).normalized()
    recs = [touch_clip(st, spec, roles, fwd, lat) for spec in pcfg["clips"]]
    names = [spec["name"] for spec in pcfg["clips"]]
    earlier = {n: report.get("contact", {}).get("clips", {}).get(n) for n in names}
    contact = R["floor_contact"](st, names)
    report.setdefault("contact", {}).setdefault("clips", {}).update(contact["clips"])
    report["posture"] = {"rule": __doc__.split("Per key frame")[1].strip(), "clips": recs,
                         "contactBefore": earlier, "contactAfter": {n: contact["clips"][n] for n in names}}
    mc.write_json(report_path, report)
    for m in st.final.values():
        m["object"].hide_viewport = False
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True, copy=True)
    log(f"saved {blend}")


main()
