"""Pose and key helpers for finishing a combined rig in Blender (used by refine_combined.py).

Floor contact: each paw's lowest coat point is measured on every key of a clip; paws meant to be on the
floor are brought into a small band above it by a smoothed root lift plus leg IK pinning, baked back to FK
rotation keys (nothing else in the clip changes).
Authored motion: key poses (root move and turn, bends about world axes, paw targets for every leg) are
interpolated per frame and solved analytically (two-bone leg plus a metatarsus and a foot), then keyed.
Nothing here names a dog: bones, poses and thresholds come from the caller's JSON.
"""

import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

UP = Vector((0.0, 0.0, 1.0))


def update():
    bpy.context.view_layer.update()


def coords(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    ev.to_mesh_clear()
    m = np.array(ev.matrix_world)
    return co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]


class Frame:
    """World axes of the model: forward, up and right (forward x up)."""

    def __init__(self, forward):
        self.fwd = Vector(forward).normalized()
        self.up = UP.copy()
        self.right = self.fwd.cross(self.up).normalized()

    def rot(self, pitch=0.0, roll=0.0, yaw=0.0):
        """World rotation: pitch about right (nose up positive), roll about forward, yaw about up."""
        return (Matrix.Rotation(math.radians(yaw), 3, self.up) @ Matrix.Rotation(math.radians(roll), 3, self.fwd)
                @ Matrix.Rotation(math.radians(pitch), 3, self.right))

    def vec(self, out_fwd_up, side):
        """[out, forward, up] to world, out mirrored by side (+1 right, -1 left)."""
        o, f, u = out_fwd_up
        return self.right * (o * side) + self.fwd * f + self.up * u


# --- Paw sets and measurement ---------------------------------------------------------------------

def paw_sets(rest_pts, frame, band_m):
    """Vertices of each paw: the lowest band of the rest coat, split into quarters by forward and side."""
    fwd, right = np.array(frame.fwd), np.array(frame.right)
    z = rest_pts[:, 2]
    low = z < z.min() + band_m
    f, s = rest_pts @ fwd, rest_pts @ right
    f_mid = 0.5 * (f[low].min() + f[low].max())
    s_mid = np.median(s[low])
    return {"foreLeft": np.nonzero(low & (f >= f_mid) & (s < s_mid))[0],
            "foreRight": np.nonzero(low & (f >= f_mid) & (s >= s_mid))[0],
            "hindLeft": np.nonzero(low & (f < f_mid) & (s < s_mid))[0],
            "hindRight": np.nonzero(low & (f < f_mid) & (s >= s_mid))[0]}


def key_times(act):
    ts = set()
    for fc in channelbag(act).fcurves:
        for kp in fc.keyframe_points:
            ts.add(round(kp.co.x, 4))
    return sorted(ts)


def channelbag(act):
    from bpy_extras import anim_utils
    slot = next((s for s in act.slots if s.target_id_type == "OBJECT"), None)
    if slot is None:
        slot = act.slots.new(id_type="OBJECT", name="Armature")
    return anim_utils.action_ensure_channelbag_for_slot(act, slot)


def frame_set(t):
    f = int(math.floor(t + 1e-6))
    bpy.context.scene.frame_set(f, subframe=max(0.0, t - f))


def measure(coat, sets, times):
    """Per key time: each paw's lowest point and the whole coat's lowest point, metres."""
    paws = {k: [] for k in sets}
    body = []
    for t in times:
        frame_set(t)
        p = coords(coat)
        body.append(float(p[:, 2].min()))
        for k, idx in sets.items():
            paws[k].append(float(p[idx, 2].min()))
    return {k: np.array(v) for k, v in paws.items()}, np.array(body)


def contact_mask(h, band_m, abs_max_m):
    """Frames a paw is meant to be on the floor: near its own lowest point in the clip and low overall."""
    return (h <= h.min() + band_m) & (h <= abs_max_m)


def spread(times, values, mask, loop):
    """Values known on masked frames, linearly interpolated (wrapping for a loop) elsewhere; 0 if none known."""
    t = np.array(times)
    if not mask.any():
        return np.zeros(len(t))
    kt, kv = t[mask], values[mask]
    if loop and len(kt) > 0:
        span = t[-1] - t[0]
        kt = np.concatenate([kt - span, kt, kt + span])
        kv = np.concatenate([kv, kv, kv])
    return np.interp(t, kt, kv)


def smooth(values, sigma, loop):
    if sigma <= 0 or len(values) < 3:
        return values
    r = int(math.ceil(3 * sigma))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    if loop:
        core = values[:-1] if len(values) > 2 else values
        ext = np.concatenate([core[-r:], core, core[:r]])
        out = np.convolve(ext, k, mode="valid")
        return np.append(out, out[0]) if len(values) > 2 else out
    ext = np.concatenate([np.full(r, values[0]), values, np.full(r, values[-1])])
    return np.convolve(ext, k, mode="valid")


# --- Key writing -----------------------------------------------------------------------------------

def fcurve(bag, path, index):
    fc = bag.fcurves.find(path, index=index)
    if fc is None:
        fc = bag.fcurves.new(path, index=index, group_name=path.split('"')[1] if '"' in path else None)
    return fc


def set_keys(bag, path, index, times, values):
    """Put values on the key at each time (adding keys where missing), then refresh handles."""
    fc = fcurve(bag, path, index)
    have = {round(kp.co.x, 4): kp for kp in fc.keyframe_points}
    for t, v in zip(times, values):
        kp = have.get(round(t, 4))
        if kp is None:
            kp = fc.keyframe_points.insert(t, v, options={"FAST"})
        kp.co.y = v
        kp.handle_left.y = v
        kp.handle_right.y = v
    fc.update()


def write_rotations(arm, act, per_bone, times):
    """per_bone: {bone: [Quaternion per time]}; sign kept continuous with the key it replaces."""
    bag = channelbag(act)
    for name, quats in per_bone.items():
        path = f'pose.bones["{name}"].rotation_quaternion'
        old = [fcurve(bag, path, i) for i in range(4)]
        vals = [[], [], [], []]
        prev = None
        for t, q in zip(times, quats):
            ref = np.array([c.evaluate(t) for c in old])
            qa = np.array([q.w, q.x, q.y, q.z])
            qa /= np.linalg.norm(qa)
            if np.dot(qa, ref if np.linalg.norm(ref) > 0.5 else (prev if prev is not None else qa)) < 0:
                qa = -qa
            prev = qa
            for i in range(4):
                vals[i].append(float(qa[i]))
        for i in range(4):
            set_keys(bag, path, i, times, vals[i])


def write_locations(act, name, times, locs):
    bag = channelbag(act)
    path = f'pose.bones["{name}"].location'
    for i in range(3):
        set_keys(bag, path, i, times, [float(v[i]) for v in locs])


# --- Floor contact ---------------------------------------------------------------------------------

def contact_fix(arm, coat, act, sets, legs, root_bone, cfg, loop, overrides=None):
    """Bring each paw meant to be on the floor into [lo, hi] mm over its contact frames.

    legs: {paw: {"upper", "lower", "meta": bone}} (see pin_legs). Returns a report (before and after, per paw)."""
    overrides = overrides or {}
    lo, hi = cfg["bandMm"][0] / 1000.0, cfg["bandMm"][1] / 1000.0
    times = key_times(act)
    for o in [coat]:
        o.hide_viewport = False
    arm.animation_data.action = act
    slot = next((s for s in act.slots if s.target_id_type == "OBJECT"), None)
    if slot is not None:
        arm.animation_data.action_slot = slot
    h0, body0 = measure(coat, sets, times)
    paws_on = overrides.get("paws", list(sets))
    band = overrides.get("contactBandMm", cfg["contactBandMm"]) / 1000.0
    masks = {}
    for k, h in h0.items():
        m = contact_mask(h, band, cfg["contactMaxMm"] / 1000.0)
        if k in overrides.get("alwaysDown", []):
            m = np.ones(len(h), dtype=bool)
        masks[k] = m if k in paws_on else np.zeros(len(h), dtype=bool)
    report = {"times": len(times), "contactFrames": {k: int(m.sum()) for k, m in masks.items()},
              "before": summary(h0, masks, body0), "settings": {k: v for k, v in overrides.items()}}
    pitch = overrides.get("pitchToReach")
    if pitch:
        report["pitchToReachMaxDeg"] = pitch_to_reach(arm, act, sets, h0, times, legs, pitch, root_bone, hi, loop,
                                                     cfg.get("liftSigmaFrames", 2.0))
        h0, body0 = measure(coat, sets, times)
    if not any(m.any() for m in masks.values()):
        report["after"] = report["before"]
        report["changed"] = False
        return report
    rounds = []
    h = h0
    for it in range(cfg.get("rounds", 3)):
        want = {}
        for k in sets:
            m = masks[k]
            d = np.where(m, np.clip(h[k], lo, hi) - h[k], 0.0)
            d = spread(times, d, m, loop)
            d = np.maximum(d, lo - h[k])          # nothing pushed below the band
            want[k] = d
        lift = np.zeros(len(times))
        if it == 0 and cfg.get("rootLift", True):
            on = np.array([[masks[k][i] for k in sets] for i in range(len(times))])
            dd = np.array([[want[k][i] for k in sets] for i in range(len(times))])
            for i in range(len(times)):
                if on[i].sum() >= 2:
                    lift[i] = max(0.0, float(dd[i][on[i]].min()))
            lift = spread(times, lift, on.sum(1) >= 2, loop)
            lift = np.maximum(smooth(lift, cfg.get("liftSigmaFrames", 2.0), loop), 0.0)
            for i in range(len(times)):          # a planted paw that needs no lift caps it (straight legs)
                if on[i].any():
                    lift[i] = min(lift[i], max(0.0, float(dd[i][on[i]].min())))
            if "bodyFloorMm" in overrides:    # the body (a back or a chest) kept out of the floor
                need = np.maximum(overrides["bodyFloorMm"] / 1000.0 - body0, 0.0)
                lift = np.maximum(lift, smooth(need, cfg.get("liftSigmaFrames", 2.0), loop))
            if lift.max() > 1e-5:
                lift_root(arm, act, root_bone, times, lift)
        resid = {k: want[k] - lift for k in sets}
        resid = {k: smooth(v, cfg.get("legSigmaFrames", 1.0), loop) for k, v in resid.items()}
        active = {k: legs[k] for k in sets if np.abs(resid[k]).max() > cfg.get("minMoveMm", 0.3) / 1000.0}
        short = pin_legs(arm, act, active, times, resid) if active else {}
        h, body = measure(coat, sets, times)
        rounds.append({"rootLiftMaxMm": round(float(lift.max()) * 1000, 2),
                       "legsMoved": sorted(active), "legCouldNotReachMm": short,
                       "worstOutsideMm": worst_outside(h, masks, lo, hi)})
        if worst_outside(h, masks, lo, hi) <= cfg.get("doneMm", 1.0):
            break
    report["rounds"] = rounds
    report["after"] = summary(h, masks, body)
    report["changed"] = True
    return report


def pitch_to_reach(arm, act, sets, h, times, legs, spec, root_bone, hi, loop, sigma):
    """Floating paws whose legs are already straight (a sit with the front paws off the floor): turn the whole
    body nose down about the midpoint of the pivot legs' upper joints, per frame, by the angle that brings the
    reach legs' upper joints down by how far their paws float. spec: {"reach": [paws], "pivot": [paws]}."""
    angles, pivots = [], []
    for i, t in enumerate(times):
        frame_set(t)
        drop = max(0.0, min(h[k][i] - hi for k in spec["reach"]))
        P = sum((head_w(arm, legs[k]["upper"]) for k in spec["pivot"]), Vector()) / len(spec["pivot"])
        S = sum((head_w(arm, legs[k]["upper"]) for k in spec["reach"]), Vector()) / len(spec["reach"])
        horiz = Vector((S.x - P.x, S.y - P.y, 0.0)).length
        angles.append(math.atan2(drop, max(horiz, 1e-3)))
        pivots.append(P)
    a = smooth(np.array(angles), sigma, loop)
    pb = arm.pose.bones[root_bone]
    rots, locs = [], []
    for i, t in enumerate(times):
        frame_set(t)
        S = sum((head_w(arm, legs[k]["upper"]) for k in spec["reach"]), Vector()) / len(spec["reach"])
        P = pivots[i]
        side = Vector((S.x - P.x, S.y - P.y, 0.0)).normalized().cross(UP)
        R = Matrix.Rotation(-float(a[i]), 4, side)      # nose down
        W = arm.matrix_world
        M = W.inverted() @ (Matrix.Translation(P) @ R @ Matrix.Translation(-P) @ W @ pb.matrix)
        L = arm.convert_space(pose_bone=pb, matrix=M, from_space="POSE", to_space="LOCAL")
        rots.append(L.to_quaternion())
        locs.append(L.to_translation())
    write_rotations(arm, act, {root_bone: rots}, times)
    write_locations(act, root_bone, times, locs)
    return round(math.degrees(float(np.max(a))), 2)


def worst_outside(h, masks, lo, hi):
    w = 0.0
    for k, m in masks.items():
        if m.any():
            v = h[k][m]
            w = max(w, float(np.maximum(lo - v, 0).max()), float(np.maximum(v - hi, 0).max()))
    return round(w * 1000, 2)


def summary(h, masks, body):
    out = {}
    for k, v in h.items():
        m = masks[k]
        out[k] = {"contactLowestMinMm": round(float(v[m].min()) * 1000, 2) if m.any() else None,
                  "contactLowestMaxMm": round(float(v[m].max()) * 1000, 2) if m.any() else None,
                  "clipLowestMm": round(float(v.min()) * 1000, 2)}
    out["bodyLowestMm"] = round(float(body.min()) * 1000, 2)
    return out


def lift_root(arm, act, root_bone, times, lift):
    pb = arm.pose.bones[root_bone]
    inv = arm.matrix_world.inverted().to_3x3()
    locs = []
    for t, r in zip(times, lift):
        frame_set(t)
        M = Matrix.Translation(inv @ Vector((0.0, 0.0, float(r)))) @ pb.matrix
        loc = arm.convert_space(pose_bone=pb, matrix=M, from_space="POSE", to_space="LOCAL").to_translation()
        locs.append(loc)
    write_locations(act, root_bone, times, locs)


def pin_legs(arm, act, legs, times, resid):
    """Move each leg's meta joint (hock or wrist) by resid up, keeping the meta bone's world rotation (so the
    paw below it moves rigidly by the same amount) and solving the two bones above it in their current bend
    plane. Baked to rotation keys of those three bones."""
    out = {n: [] for spec in legs.values() for n in (spec["upper"], spec["lower"], spec["meta"])}
    short = {k: 0.0 for k in legs}
    for i, t in enumerate(times):
        frame_set(t)
        for k, spec in legs.items():
            dz = float(resid[k][i])
            if abs(dz) > 1e-6:
                short[k] = max(short[k], shift_meta(arm, spec, UP * dz))
            for n in (spec["upper"], spec["lower"], spec["meta"]):
                out[n].append(arm.pose.bones[n].matrix_basis.to_quaternion())
    write_rotations(arm, act, out, times)
    return {k: round(v * 1000, 2) for k, v in short.items()}


def shift_meta(arm, spec, delta):
    """Two-bone solve in place: the meta joint to its current place plus delta, the meta bone's world rotation
    kept. Returns how far short it stays (metres) when the leg cannot reach."""
    H, S, K = head_w(arm, spec["upper"]), head_w(arm, spec["lower"]), head_w(arm, spec["meta"])
    pm = arm.pose.bones[spec["meta"]]
    rot_meta = (arm.matrix_world @ pm.matrix).to_3x3().normalized()
    L1, L2 = (S - H).length, (K - S).length
    e0 = (K - H).normalized()
    pole = (S - H) - e0 * (S - H).dot(e0)
    K2 = K + delta
    v = K2 - H
    d = v.length
    short = max(0.0, d - (L1 + L2 - 1e-5))
    d = min(max(d, abs(L1 - L2) + 1e-5), L1 + L2 - 1e-5)
    e = v.normalized()
    if pole.length < 1e-7:
        pole = Vector((0.0, 0.0, 1.0)).cross(e)
    pp = pole - e * pole.dot(e)
    pp.normalize()
    a = (L1 ** 2 - L2 ** 2 + d ** 2) / (2 * d)
    hh = math.sqrt(max(L1 ** 2 - a ** 2, 0.0))
    S2 = H + e * a + pp * hh
    K2 = H + e * d
    aim(arm, spec["upper"], spec["lower"], S2 - H)
    aim(arm, spec["lower"], spec["meta"], K2 - head_w(arm, spec["lower"]))
    head = head_w(arm, spec["meta"])
    pm.matrix = arm.matrix_world.inverted() @ (Matrix.Translation(head) @ rot_meta.to_4x4())
    update()
    return short


# --- Authored motion ---------------------------------------------------------------------------------

def reset_basis(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def head_w(arm, name):
    return arm.matrix_world @ arm.pose.bones[name].head


def rotate_about(arm, pb, R3, pivot):
    M = arm.matrix_world @ pb.matrix
    T = Matrix.Translation(pivot) @ R3.to_4x4() @ Matrix.Translation(-pivot)
    pb.matrix = arm.matrix_world.inverted() @ (T @ M)
    update()


def aim(arm, name, end_name, direction):
    h, e = head_w(arm, name), head_w(arm, end_name)
    q = (e - h).rotation_difference(direction)
    rotate_about(arm, arm.pose.bones[name], q.to_matrix(), h)


def depth(pb):
    d = 0
    while pb.parent:
        d += 1
        pb = pb.parent
    return d


class LegRig:
    """One leg: upper (head = hip or shoulder), lower (knee or elbow), meta (hock or wrist), foot (paw point),
    toe. Lengths, rest paw point and rest directions measured once at rest. The paw target is the rest paw point
    plus an offset; with rel 1 it is the upper joint's current head plus the offset (a paw lifted off the floor),
    and values between blend the two."""

    def __init__(self, arm, spec, side):
        self.spec, self.side = spec, side
        n = spec
        reset_basis(arm)
        update()
        hu, hl, hm, hf, ht = (head_w(arm, n[k]) for k in ("upper", "lower", "meta", "foot", "toe"))
        self.L1, self.L2, self.Lm = (hl - hu).length, (hm - hl).length, (hf - hm).length
        self.rest_paw = hf.copy()
        self.rest_meta = (hf - hm).normalized()
        self.rest_foot = (ht - hf).normalized()

    def solve(self, arm, fr, p):
        n = self.spec
        off = fr.vec(p["paw"], self.side)
        rel = min(1.0, max(0.0, p.get("rel", 0.0)))
        paw = (self.rest_paw + off) * (1.0 - rel) + (head_w(arm, n["upper"]) + off) * rel
        pitch, out = p["meta"]
        meta = (Matrix.Rotation(math.radians(-self.side * out), 3, fr.fwd)
                @ Matrix.Rotation(math.radians(pitch), 3, fr.right) @ self.rest_meta).normalized()
        foot = (Matrix.Rotation(math.radians(p["foot"]), 3, fr.right) @ self.rest_foot).normalized()
        pole = fr.vec(p["pole"], self.side)
        H = head_w(arm, n["upper"])
        K = paw - meta * self.Lm
        v = K - H
        d = v.length
        reach = 0.0
        if d > self.L1 + self.L2 - 1e-4:
            reach = d - (self.L1 + self.L2 - 1e-4)
            d = self.L1 + self.L2 - 1e-4
        d = max(d, abs(self.L1 - self.L2) + 1e-4)
        e = v.normalized()
        a = (self.L1 ** 2 - self.L2 ** 2 + d ** 2) / (2 * d)
        hh = math.sqrt(max(self.L1 ** 2 - a ** 2, 0.0))
        pp = pole - e * pole.dot(e)
        pp.normalize()
        S = H + e * a + pp * hh
        K = H + e * d
        aim(arm, n["upper"], n["lower"], S - H)
        aim(arm, n["lower"], n["meta"], K - head_w(arm, n["lower"]))
        aim(arm, n["meta"], n["foot"], paw - head_w(arm, n["meta"]))
        aim(arm, n["foot"], n["toe"], foot)
        return reach


def flatten(d, prefix=()):
    if isinstance(d, dict):
        out = []
        for k in sorted(d):
            out.extend(flatten(d[k], prefix + (k,)))
        return out
    if isinstance(d, (list, tuple)):
        return [(prefix + (i,), float(v)) for i, v in enumerate(d)]
    return [(prefix, float(d))]


def unflatten(pairs):
    root = {}
    for path, v in pairs:
        cur = root
        for k in path[:-1]:
            cur = cur.setdefault(k, {})
        cur[path[-1]] = v
    return _lists(root)


def _lists(d):
    if isinstance(d, dict):
        if d and all(isinstance(k, int) for k in d):
            return [_lists(d[i]) for i in sorted(d)]
        return {k: _lists(v) for k, v in d.items()}
    return d


def fill_pose(key, defaults, bend_bones, leg_names):
    """A key pose with every field present: root, bends for every bone any key bends, every leg."""
    out = {"root": {"move": list(key.get("root", {}).get("move", [0, 0, 0])),
                    "rot": list(key.get("root", {}).get("rot", [0, 0, 0]))},
           "bend": {b: list(key.get("bend", {}).get(b, [0, 0, 0])) for b in bend_bones},
           "legs": {}}
    for leg in leg_names:
        kind = "fore" if leg.startswith("fore") else "hind"
        p = dict(defaults[kind])
        p.update(key.get(kind, {}))
        p.update(key.get(leg, {}))
        out["legs"][leg] = {"paw": list(p["paw"]), "meta": list(p["meta"]), "foot": [float(p["foot"])],
                            "pole": list(p["pole"]), "rel": [float(p.get("rel", 0.0))]}
    return out


def sample(keys, t, loop):
    """Cubic Hermite through the key poses (Catmull-Rom tangents; zero at 'stop' keys and at the ends of a
    one-shot), per flattened number."""
    ts = [k["t"] for k in keys]
    vecs = [np.array([v for _p, v in flatten(k["pose"])]) for k in keys]
    paths = [p for p, _v in flatten(keys[0]["pose"])]
    if t <= ts[0]:
        return unflatten(zip(paths, vecs[0]))
    if t >= ts[-1]:
        return unflatten(zip(paths, vecs[-1]))
    i = max(j for j in range(len(ts) - 1) if ts[j] <= t)

    def tangent(j):
        if keys[j].get("stop") or (not loop and j in (0, len(keys) - 1)):
            return np.zeros_like(vecs[j])
        if loop and j in (0, len(keys) - 1):
            a, b = vecs[-2], vecs[1]
            dt = (ts[-1] - ts[-2]) + (ts[1] - ts[0])
            return (b - a) / dt
        return (vecs[j + 1] - vecs[j - 1]) / (ts[j + 1] - ts[j - 1])

    h = ts[i + 1] - ts[i]
    u = (t - ts[i]) / h
    h00, h10, h01, h11 = 2 * u ** 3 - 3 * u ** 2 + 1, u ** 3 - 2 * u ** 2 + u, -2 * u ** 3 + 3 * u ** 2, u ** 3 - u ** 2
    v = h00 * vecs[i] + h10 * h * tangent(i) + h01 * vecs[i + 1] + h11 * h * tangent(i + 1)
    return unflatten(zip(paths, v))


def apply_pose(arm, fr, rigs, pose, root_bone, order):
    """Pose the armature from one filled pose. order: bones sorted parent first."""
    reset_basis(arm)
    update()
    root = arm.pose.bones[root_bone]
    mv = fr.vec(pose["root"]["move"], 1)
    root.matrix = arm.matrix_world.inverted() @ (Matrix.Translation(mv) @ arm.matrix_world @ root.matrix)
    update()
    rot = pose["root"]["rot"]
    if any(abs(x) > 1e-9 for x in rot):
        rotate_about(arm, root, fr.rot(*rot), head_w(arm, root_bone))
    for name in order:
        b = pose["bend"].get(name)
        if b and any(abs(x) > 1e-9 for x in b):
            rotate_about(arm, arm.pose.bones[name], fr.rot(*b), head_w(arm, name))
    reach = {}
    for leg, rig in rigs.items():
        reach[leg] = rig.solve(arm, fr, {k: (v[0] if k in ("foot", "rel") else v) for k, v in pose["legs"][leg].items()})
    return reach


def author(arm, fr, rigs, spec, defaults, root_bone, fps, name):
    """Build one action from spec {"seconds", "loop", "keys": [{"t", "pose": key, "stop"?}]}."""
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = None
    bend_bones = sorted({b for k in spec["keys"] for b in k["pose"].get("bend", {})})
    leg_names = sorted(rigs)
    keys = [{"t": k["t"], "stop": k.get("stop", False), "pose": fill_pose(k["pose"], defaults, bend_bones, leg_names)}
            for k in spec["keys"]]
    order = sorted([pb.name for pb in arm.pose.bones if pb.name in bend_bones], key=lambda n: depth(arm.pose.bones[n]))
    n = int(round(spec["seconds"] * fps))
    times = list(range(n + 1))
    mats = {pb.name: [] for pb in arm.pose.bones}
    reach_max = {leg: 0.0 for leg in rigs}
    for f in times:
        pose = sample(keys, f / fps, spec.get("loop", False))
        reach = apply_pose(arm, fr, rigs, pose, root_bone, order)
        for leg, r in reach.items():
            reach_max[leg] = max(reach_max[leg], r)
        for pb in arm.pose.bones:
            mats[pb.name].append(pb.matrix_basis.copy())
    act = bpy.data.actions.new(name)
    act.slots.new(id_type="OBJECT", name=arm.name)
    bag = channelbag(act)
    for name_b, ms in mats.items():
        quats = []
        prev = None
        for m in ms:
            q = m.to_quaternion()
            if prev is not None and q.dot(prev) < 0:
                q.negate()
            quats.append(q)
            prev = q
        # Every bone keyed (rotation, location, scale), so a clip that follows another leaves nothing behind.
        channels = {"rotation_quaternion": [(q.w, q.x, q.y, q.z) for q in quats],
                    "location": [tuple(m.to_translation()) for m in ms],
                    "scale": [(1.0, 1.0, 1.0)] * len(ms)}
        for prop, vals in channels.items():
            for i in range(len(vals[0])):
                fc = bag.fcurves.new(f'pose.bones["{name_b}"].{prop}', index=i, group_name=name_b)
                fc.keyframe_points.add(len(times))
                fc.keyframe_points.foreach_set("co", [c for f, v in zip(times, vals) for c in (f, v[i])])
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
                fc.update()
    reset_basis(arm)
    return act, {leg: round(r * 1000, 2) for leg, r in reach_max.items()}


# --- Joint angles ------------------------------------------------------------------------------------

def angle_at(a, b, c):
    """Interior angle at b, degrees."""
    u, v = (a - b).normalized(), (c - b).normalized()
    return math.degrees(math.acos(max(-1.0, min(1.0, u.dot(v)))))


def side_of(p, a, b, fr):
    """Signed distance (mm) of p from the line a-b in the sagittal plane, positive toward forward/up of the line
    normal that points forward."""
    def flat(x):
        return Vector((x.dot(fr.fwd), x.dot(fr.up)))
    pa, pb_, pp = flat(a), flat(b), flat(p)
    d = (pb_ - pa).normalized()
    n = Vector((d.y, -d.x))      # normal; choose the one with positive forward component
    if n.x < 0 or (abs(n.x) < 1e-9 and n.y < 0):
        n = -n
    return (pp - pa).dot(n) * 1000.0


def leg_angles(arm, fr, spec):
    hu, hl, hm, hf, ht = (head_w(arm, spec[k]) for k in ("upper", "lower", "meta", "foot", "toe"))
    return {"upper": hu, "lower": hl, "meta": hm, "foot": hf,
            "kneeDeg": round(angle_at(hu, hl, hm), 1), "metaJointDeg": round(angle_at(hl, hm, hf), 1),
            "pawJointDeg": round(angle_at(hm, hf, ht), 1),
            "kneeForwardMm": round(side_of(hl, hu, hm, fr), 1), "metaJointForwardMm": round(side_of(hm, hl, hf, fr), 1),
            "metaFromVerticalDeg": round(math.degrees(math.acos(max(-1, min(1, (hm - hf).normalized().dot(fr.up))))), 1)}
