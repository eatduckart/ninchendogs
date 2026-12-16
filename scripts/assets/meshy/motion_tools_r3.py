"""Round 3 pose and key helpers (Blender library), built on motion_tools.py without changing it.

Authoring: the same key-pose model as motion_tools.author (root move and turn, bends about world axes, a paw target
per leg solved as a two-bone leg plus metatarsus or metacarpus and foot), with:
  - meta [pitch, out, yaw]: the metatarsus or metacarpus direction, the yaw (about up, mirrored per side) added so a
    folded leg can lie along the floor pointing in toward the body or out to one side;
  - foot [pitch]: as before; toe [pitch]: an extra turn of the toe bone, so the toes can curl down;
  - soft (0 to 1): a soft straight-leg limit. Past that share of the leg's full reach the knee or elbow keeps a
    little bend instead of locking at the solver's straight limit, so a leg that straightens eases in;
  - base: key poses built on a clip frame instead of the rest pose (bones no key bends keep that frame's turn).
Clip repair (every one baked to keys on whole frames, quaternions kept sign-continuous):
  - declick: a bone's local turn that jumps more than a cap in one frame (a flipped key) is re-interpolated across
    the jump by the shortest path, widening the window until every frame is under the cap;
  - damp: a bone's motion scaled about its mean and optionally delayed by a frame or two (tail and ear swing);
  - seam: the first or last frames blended from or into another clip's frame (an enter that starts from the idle,
    an exit that ends on it), or replaced by an eased move from that frame (a lead-in);
  - retime: a piecewise-linear time map (slowing part of a clip);
  - steps: a paw that slides along the floor while it bears weight is held where it was set down and moved in
    short lifted steps instead;
  - body floor: the root lifted where the coat dips under the floor;
  - stand tall: front legs straightened under the shoulders with the back levelled, the neck reaching the head
    back to where the clip had it (eating and sniffing).
Nothing here names a dog: bones, poses and thresholds come from the caller's JSON.
"""

import math

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

import motion_tools as mt

UP = mt.UP


# --- Small helpers ---------------------------------------------------------------------------------

def smoothstep(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3.0 - 2.0 * u)


def qangle(a, b):
    return math.degrees(2.0 * math.acos(min(1.0, abs(a.dot(b)))))


def continuous(quats):
    out, prev = [], None
    for q in quats:
        q = q.copy()
        if prev is not None and q.dot(prev) < 0:
            q.negate()
        out.append(q)
        prev = q
    return out


def mat_lerp(a, b, w):
    """Blend two basis matrices: rotation by slerp, location by lerp."""
    qa, qb = a.to_quaternion(), b.to_quaternion()
    if qa.dot(qb) < 0:
        qb.negate()
    q = qa.slerp(qb, w)
    t = a.to_translation().lerp(b.to_translation(), w)
    return Matrix.Translation(t) @ q.to_matrix().to_4x4()


def sample_basis(arm, act, times):
    """{bone: [matrix_basis per time]} for the action played at those (possibly fractional) frame times."""
    from meshy_common import assign_action
    assign_action(arm, act)
    out = {pb.name: [] for pb in arm.pose.bones}
    for t in times:
        mt.frame_set(t)
        for n in out:
            out[n].append(arm.pose.bones[n].matrix_basis.copy())
    return out


def bake(arm, name, mats, frames=None):
    """A new action keyed on every whole frame from {bone: [matrix_basis]} (rotation, location, scale; linear).
    Replaces an action of that name."""
    n = len(next(iter(mats.values())))
    frames = list(range(n)) if frames is None else frames
    if name in bpy.data.actions:
        bpy.data.actions.remove(bpy.data.actions[name])
    act = bpy.data.actions.new(name)
    act.slots.new(id_type="OBJECT", name=arm.name)
    bag = mt.channelbag(act)
    for bone, ms in mats.items():
        quats = continuous([m.to_quaternion() for m in ms])
        channels = {"rotation_quaternion": [(q.w, q.x, q.y, q.z) for q in quats],
                    "location": [tuple(m.to_translation()) for m in ms],
                    "scale": [(1.0, 1.0, 1.0)] * len(ms)}
        for prop, vals in channels.items():
            for i in range(len(vals[0])):
                fc = bag.fcurves.new(f'pose.bones["{bone}"].{prop}', index=i, group_name=bone)
                fc.keyframe_points.add(len(frames))
                fc.keyframe_points.foreach_set("co", [c for f, v in zip(frames, vals) for c in (f, v[i])])
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
                fc.update()
    act.use_fake_user = True
    return act


def clip_frames(act):
    return int(round(act.frame_range[1] - act.frame_range[0]))


def all_frames(act):
    """Whole frames from 0 to the clip's end (a fractional end rounds to the nearest frame)."""
    return list(range(clip_frames(act) + 1))


def bone_x(arm, name):
    """The bone's x axis in the world."""
    return (arm.matrix_world @ arm.pose.bones[name].matrix).to_3x3().normalized().col[0].copy()


def twist_to(arm, name, want_x):
    """Turn a bone about its own axis so its x axis comes as close as it can to want_x (its roll), nothing else."""
    M = (arm.matrix_world @ arm.pose.bones[name].matrix).to_3x3().normalized()
    y = M.col[1].normalized()
    x = M.col[0]
    w = want_x - y * want_x.dot(y)
    if w.length < 1e-6:
        return
    w.normalize()
    ang = math.atan2(x.cross(w).dot(y), x.dot(w))
    if abs(ang) > 1e-6:
        mt.rotate_about(arm, arm.pose.bones[name], Matrix.Rotation(ang, 3, y), mt.head_w(arm, name))


# --- Authoring ---------------------------------------------------------------------------------------

class LegRig3(mt.LegRig):
    def __init__(self, arm, spec, side):
        super().__init__(arm, spec, side)
        mt.reset_basis(arm)
        mt.update()
        self.rest_toe = (arm.matrix_world @ arm.pose.bones[spec["toe"]].tail - mt.head_w(arm, spec["toe"])).normalized()
        self.rest_x = {k: bone_x(arm, spec[k]) for k in ("meta", "foot", "toe")}

    def solve(self, arm, fr, p):
        n = self.spec
        off = fr.vec(p["paw"], self.side)
        rel = min(1.0, max(0.0, p.get("rel", 0.0)))
        paw = (self.rest_paw + off) * (1.0 - rel) + (mt.head_w(arm, n["upper"]) + off) * rel
        m = list(p["meta"]) + [0.0] * (3 - len(p["meta"]))
        pitch, out, yaw = m[0], m[1], m[2]
        meta = (Matrix.Rotation(math.radians(self.side * yaw), 3, fr.up)
                @ Matrix.Rotation(math.radians(-self.side * out), 3, fr.fwd)
                @ Matrix.Rotation(math.radians(pitch), 3, fr.right) @ self.rest_meta).normalized()
        foot = (Matrix.Rotation(math.radians(self.side * yaw), 3, fr.up)
                @ Matrix.Rotation(math.radians(p["foot"]), 3, fr.right) @ self.rest_foot).normalized()
        pole = fr.vec(p["pole"], self.side)
        H = mt.head_w(arm, n["upper"])
        K = paw - meta * self.Lm
        v = K - H
        d0 = v.length
        lmax = self.L1 + self.L2 - 1e-4
        d = d0
        soft = float(p.get("soft", 0.0) or 0.0)
        if soft >= 0.5:
            s0 = soft * lmax
            if d > s0:
                span = lmax - s0
                d = s0 + span * math.tanh((d - s0) / span)
        cap = float(p.get("cap", 0.0) or 0.0)
        if cap > 0.5:
            d = min(d, cap * (self.L1 + self.L2))   # a leg that may straighten only this far (its standing bend)
        d = min(d, lmax)
        reach = max(0.0, d0 - d)
        d = max(d, abs(self.L1 - self.L2) + 1e-4)
        e = v.normalized()
        a = (self.L1 ** 2 - self.L2 ** 2 + d ** 2) / (2 * d)
        hh = math.sqrt(max(self.L1 ** 2 - a ** 2, 0.0))
        pp = pole - e * pole.dot(e)
        pp.normalize()
        prev = getattr(self, "prev_knee", None)
        if prev is not None:
            # the knee or elbow direction turns at most max_swing degrees about the leg's line from one solve to the
            # next, so a pole that passes close to that line cannot flip the joint over in a single frame
            q = prev - e * prev.dot(e)
            if q.length > 1e-6:
                q.normalize()
                ang = math.atan2(q.cross(pp).dot(e), q.dot(pp))
                lim = math.radians(getattr(self, "max_swing", 8.0))
                if abs(ang) > lim:
                    pp = (Matrix.Rotation(math.copysign(lim, ang), 3, e) @ q).normalized()
        self.prev_knee = pp.copy()
        S = H + e * a + pp * hh
        K = H + e * d
        mt.aim(arm, n["upper"], n["lower"], S - H)
        mt.aim(arm, n["lower"], n["meta"], K - mt.head_w(arm, n["lower"]))
        R_meta = (Matrix.Rotation(math.radians(self.side * yaw), 3, fr.up)
                  @ Matrix.Rotation(math.radians(-self.side * out), 3, fr.fwd) @ Matrix.Rotation(math.radians(pitch), 3, fr.right))
        R_foot = (Matrix.Rotation(math.radians(self.side * yaw), 3, fr.up) @ Matrix.Rotation(math.radians(p["foot"]), 3, fr.right))
        mt.aim(arm, n["meta"], n["foot"], meta * self.Lm)
        if p.get("keepRoll", True):
            twist_to(arm, n["meta"], R_meta @ self.rest_x["meta"])
        mt.aim(arm, n["foot"], n["toe"], foot)
        if p.get("keepRoll", True):
            twist_to(arm, n["foot"], R_foot @ self.rest_x["foot"])
        fkw = min(1.0, max(0.0, float(p.get("fkw", 0.0) or 0.0)))
        if fkw > 1e-6:
            self.blend_fk(arm, fr, p["fk"], fkw)
        toe = float(p.get("toe", 0.0) or 0.0)
        if abs(toe) > 1e-6:
            mt.rotate_about(arm, arm.pose.bones[n["toe"]], Matrix.Rotation(math.radians(toe), 3, fr.right),
                            mt.head_w(arm, n["toe"]))
        return reach


    def blend_fk(self, arm, fr, fk, w):
        """Blend the solved leg toward a leg given by angles (a paw in the air): fk = [upper, lower, meta, foot] world
        pitch of each segment in degrees (0 points forward, -90 straight down, 90 straight up), in the leg's own
        side plane. Each joint goes to the blend of its solved and its angle-given place, so the change is smooth."""
        n = self.spec
        def d(a):
            a = math.radians(a)
            return fr.fwd * math.cos(a) + fr.up * math.sin(a)
        H = mt.head_w(arm, n["upper"])
        S_ik, K_ik, P_ik = (mt.head_w(arm, n[k]).copy() for k in ("lower", "meta", "foot"))
        T_ik = (mt.head_w(arm, n["toe"]) - P_ik).normalized()
        S_fk = H + d(fk[0]) * self.L1
        K_fk = S_fk + d(fk[1]) * self.L2
        P_fk = K_fk + d(fk[2]) * self.Lm
        side = Vector(fr.right * self.side)
        lat = (S_ik - H).dot(fr.right)       # keep the solved leg's own sideways offset
        S_fk += fr.right * lat
        K_fk += fr.right * (K_ik - H).dot(fr.right)
        P_fk += fr.right * (P_ik - H).dot(fr.right)
        S_b, K_b, P_b = S_ik.lerp(S_fk, w), K_ik.lerp(K_fk, w), P_ik.lerp(P_fk, w)
        T_b = T_ik.lerp(d(fk[3]), w).normalized()
        mt.aim(arm, n["upper"], n["lower"], S_b - H)
        mt.aim(arm, n["lower"], n["meta"], K_b - mt.head_w(arm, n["lower"]))
        mt.aim(arm, n["meta"], n["foot"], P_b - mt.head_w(arm, n["meta"]))
        mt.aim(arm, n["foot"], n["toe"], T_b)
        twist_to(arm, n["meta"], self.rest_x["meta"])
        twist_to(arm, n["foot"], self.rest_x["foot"])


LEG_FIELDS = ("paw", "meta", "foot", "pole", "rel", "soft", "toe")


def fill_pose3(key, defaults, bend_bones, leg_names):
    out = {"root": {"move": list(key.get("root", {}).get("move", [0, 0, 0])),
                    "rot": list(key.get("root", {}).get("rot", [0, 0, 0]))},
           "bend": {b: list(key.get("bend", {}).get(b, [0, 0, 0])) for b in bend_bones},
           "legs": {}}
    for leg in leg_names:
        kind = "fore" if leg.startswith("fore") else "hind"
        p = {"rel": 0.0, "soft": 0.0, "toe": 0.0, "fkw": 0.0, "fk": [-90.0, -90.0, -90.0, -70.0]}
        p.update(defaults[kind])
        p.update(key.get(kind, {}))
        p.update(key.get(leg, {}))
        meta = list(p["meta"]) + [0.0] * (3 - len(p["meta"]))
        out["legs"][leg] = {"paw": list(p["paw"]), "meta": meta, "foot": [float(p["foot"])],
                            "pole": list(p["pole"]), "rel": [float(p["rel"])], "soft": [float(p["soft"])],
                            "toe": [float(p["toe"])], "fkw": [float(p["fkw"])], "fk": [float(x) for x in p["fk"]]}
    return out


def apply_pose3(arm, fr, rigs, pose, root_bone, order, base=None, settle=()):
    if base is None:
        mt.reset_basis(arm)
    else:
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"
            pb.matrix_basis = base[pb.name]
    mt.update()
    root = arm.pose.bones[root_bone]
    mv = fr.vec(pose["root"]["move"], 1)
    root.matrix = arm.matrix_world.inverted() @ (Matrix.Translation(mv) @ arm.matrix_world @ root.matrix)
    mt.update()
    rot = pose["root"]["rot"]
    if any(abs(x) > 1e-9 for x in rot):
        mt.rotate_about(arm, root, fr.rot(*rot), mt.head_w(arm, root_bone))
    for name in order:
        b = pose["bend"].get(name)
        if b and any(abs(x) > 1e-9 for x in b):
            mt.rotate_about(arm, arm.pose.bones[name], fr.rot(*b), mt.head_w(arm, name))
    specs = {leg: {k: (v[0] if k in ("foot", "rel", "soft", "toe", "fkw") else v) for k, v in pose["legs"][leg].items()}
             for leg in rigs}
    reach = {}
    for _round in range(5):
        for leg, rig in rigs.items():
            reach[leg] = rig.solve(arm, fr, specs[leg])
        # a paw raised more than 9 mm above its spot is stepping: its leg does not bring the body down
        short = max([reach[k] for k in settle if specs[k]["paw"][2] <= 0.009 and specs[k]["rel"] < 0.5] or [0.0])
        if short < 1e-3:
            break
        # a leg named in settle cannot reach its paw target: the whole body comes down by the shortfall
        inv = arm.matrix_world.inverted().to_3x3()
        root.matrix = Matrix.Translation(inv @ Vector((0.0, 0.0, -short))) @ root.matrix
        mt.update()
    return reach


def author3(arm, fr, rigs, spec, defaults, root_bone, fps, name, base_mats=None):
    """Build one action from spec {"seconds", "loop", "keys": [{"t", "pose", "stop"?}]}; every bone keyed."""
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = None
    bend_bones = sorted({b for k in spec["keys"] for b in k["pose"].get("bend", {})})
    leg_names = sorted(rigs)
    keys = [{"t": k["t"], "stop": k.get("stop", False), "pose": fill_pose3(k["pose"], defaults, bend_bones, leg_names)}
            for k in spec["keys"]]
    order = sorted([pb.name for pb in arm.pose.bones if pb.name in bend_bones], key=lambda n: mt.depth(arm.pose.bones[n]))
    n = int(round(spec["seconds"] * fps))
    for rig in rigs.values():
        rig.prev_knee = None
    mats = {pb.name: [] for pb in arm.pose.bones}
    reach_max = {leg: 0.0 for leg in rigs}
    for f in range(n + 1):
        pose = sample_mono(keys, f / fps, spec.get("loop", False))
        reach = apply_pose3(arm, fr, rigs, pose, root_bone, order, base_mats, spec.get("settle", ()))
        for leg, r in reach.items():
            reach_max[leg] = max(reach_max[leg], r)
        for pb in arm.pose.bones:
            mats[pb.name].append(pb.matrix_basis.copy())
    mt.reset_basis(arm)
    act = bake(arm, name, mats)
    return act, {leg: round(r * 1000, 2) for leg, r in reach_max.items()}


# --- Repairs -----------------------------------------------------------------------------------------

def declick(quats, cap_deg, max_pad=12):
    """Re-interpolate (shortest path, eased) every run of frames whose turn from the frame before exceeds the cap.
    Returns (new quaternions, list of windows changed)."""
    q = continuous(quats)
    n = len(q)
    windows = []
    for _round in range(6):
        d = [0.0] + [qangle(q[i - 1], q[i]) for i in range(1, n)]
        bad = [i for i in range(1, n) if d[i] > cap_deg]
        if not bad:
            break
        groups = []
        for i in bad:
            if groups and i - groups[-1][1] <= 2:
                groups[-1][1] = i
            else:
                groups.append([i, i])
        for a, b in groups:
            for pad in range(1, max_pad + 1):
                s, e = max(0, a - 1 - pad), min(n - 1, b + pad)
                total = qangle(q[s], q[e])
                if total / max(1, e - s) * 1.5 <= cap_deg or (s == 0 and e == n - 1):
                    break
            qs, qe = q[s], q[e].copy()
            if qs.dot(qe) < 0:
                qe.negate()
            for i in range(s + 1, e):
                q[i] = qs.slerp(qe, smoothstep((i - s) / (e - s)))
            windows.append([s, e])
        q = continuous(q)
    return q, windows


def damp(quats, scale, lag):
    """Each turn scaled about the mean turn (scale < 1 calms a swing), then delayed by lag frames (loop-wrapped)."""
    q = continuous(quats)
    acc = np.zeros(4)
    for x in q:
        acc += np.array([x.w, x.x, x.y, x.z])
    mean = Quaternion(acc / np.linalg.norm(acc))
    out = []
    for x in q:
        dq = mean.inverted() @ x
        out.append(mean @ Quaternion().slerp(dq, scale))
    if lag:
        out = out[-lag - 1:-1] + out[:-lag] if len(out) > lag + 1 else out
    return continuous(out)


def body_floor_lift(arm, coat, act, root_bone, floor_m, sigma, loop, idx=None, clamp=False):
    """Root lifted per frame by how far the coat (or the given vertices) dips under floor_m, smoothed. With clamp
    the root also comes down where the whole body floats above floor_m (a clip that rolls on the floor but drifts off
    it), so the lowest point follows the floor."""
    times = all_frames(act)
    from meshy_common import assign_action
    assign_action(arm, act)
    low = []
    for t in times:
        mt.frame_set(t)
        p = mt.coords(coat)
        low.append(float((p if idx is None else p[idx])[:, 2].min()))
    low = np.array(low)
    if clamp:
        lift = mt.smooth(floor_m - low, sigma, loop)
        mt.lift_root(arm, act, root_bone, times, lift)
        down = float(lift.min())
        up, low2 = body_floor_lift(arm, coat, act, root_bone, floor_m, min(sigma, 1.0), loop, idx, False)
        return max(float(lift.max()), 0.0) + up, float(low.min()), down
    need = np.maximum(floor_m - low, 0.0)
    if need.max() < 1e-5:
        return 0.0, float(low.min())
    lift = need.copy()
    if sigma > 0:
        # a running max before smoothing keeps the smoothed lift at least as high as needed
        r = int(math.ceil(2 * sigma))
        lift = np.array([need[max(0, i - r):i + r + 1].max() for i in range(len(need))])
        lift = mt.smooth(lift, sigma, loop)
    mt.lift_root(arm, act, root_bone, times, lift)
    return float(lift.max()), float(low.min())


def sample_mono(keys, t, loop):
    """motion_tools.sample with shape-preserving tangents: a number that turns at a key (a peak, a dip or a hold)
    gets a flat tangent there, and the rest are limited (Fritsch-Carlson), so a paw set down on the floor does not
    dip under it and a hold does not overshoot."""
    ts = [k["t"] for k in keys]
    vecs = [np.array([v for _p, v in mt.flatten(k["pose"])]) for k in keys]
    paths = [p for p, _v in mt.flatten(keys[0]["pose"])]
    if t <= ts[0]:
        return mt.unflatten(zip(paths, vecs[0]))
    if t >= ts[-1]:
        return mt.unflatten(zip(paths, vecs[-1]))
    i = max(j for j in range(len(ts) - 1) if ts[j] <= t)
    n = len(keys)

    def slope(j):
        return (vecs[j + 1] - vecs[j]) / (ts[j + 1] - ts[j])

    def tangent(j):
        if keys[j].get("stop") or (not loop and j in (0, n - 1)):
            return np.zeros_like(vecs[j])
        if loop and j in (0, n - 1):
            s0, s1 = (vecs[-1] - vecs[-2]) / (ts[-1] - ts[-2]), (vecs[1] - vecs[0]) / (ts[1] - ts[0])
        else:
            s0, s1 = slope(j - 1), slope(j)
        m = 0.5 * (s0 + s1)
        m = np.where(s0 * s1 <= 0, 0.0, m)
        lim = 3.0 * np.minimum(np.abs(s0), np.abs(s1))
        return np.clip(m, -lim, lim)

    h = ts[i + 1] - ts[i]
    u = (t - ts[i]) / h
    h00, h10, h01, h11 = 2 * u ** 3 - 3 * u ** 2 + 1, u ** 3 - 2 * u ** 2 + u, -2 * u ** 3 + 3 * u ** 2, u ** 3 - u ** 2
    v = h00 * vecs[i] + h10 * h * tangent(i) + h01 * vecs[i + 1] + h11 * h * tangent(i + 1)
    return mt.unflatten(zip(paths, v))
