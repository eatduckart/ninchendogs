"""Round 3 authoring library: poses a quadruped rig from a few body numbers, rotation only.

Imported by author_round3.py (Blender's Python). Nothing in this file names a dog: the rig's bones, chains
and axes come from the recipe JSON the runner reads.

How a pose is built. Every bone gets a world rotation G (relative to its own rest orientation) and its head
is carried by its parent exactly as at rest, so no bone changes length or leaves its parent; only the root
moves. A pose is a handful of numbers in the dog's own frame (forward F, right R, up U):

  hip       [f, u]: where the midpoint of the hip joints goes (the root follows), or rootMove [r, f, u] from
            the stand
  pitch, yaw, roll        the whole body
  pelvisPitch, pelvisYaw, pelvisRoll   the pelvis on top of the body (tail and hind legs ride on it)
  spine [..], spineYaw [..]            per spine bone, added down the chain (the first undoes nothing: the
                                       spine hangs from the body, not from the tilted pelvis)
  neck [..], neckYaw [..], neckRoll [..]   per neck bone down to the head
  earL, earR [pitch, yaw, roll], jaw (pitch)
  tail [[pitch, yaw, roll], ..]        per tail bone, added down the chain from the pelvis (a tail pointing
                                       back drops with positive pitch)
  <leg name> {paw [r, f, u], lowPitch, pawPitch, pawFollow, hingeYaw, hingeRoll, scapula [p, y, r]}

Legs are solved analytically: a two-bone chain whose bend direction is built from the hinge axis (never
from the previous frame), so a stifle or an elbow can never change sides. A hind leg's lowest segment (the
metatarsus) leans by lowPitch from its stand lean (90 lays it flat, hock behind the paw); a fore leg's paw
joint goes where `paw` says and the forearm follows. Clips are key poses whose numbers are interpolated per
frame (monotone cubic), then solved, so planted paws stay planted and every joint moves smoothly.

Angles in degrees, lengths in metres. Pitch is nose-up positive (about R), yaw turns left positive (about U),
roll lowers the right side positive (about F).
"""

import math

import bpy
from mathutils import Matrix, Quaternion, Vector

UP = Vector((0.0, 0.0, 1.0))


def qaxis(axis, deg):
    return Quaternion(Vector(axis).normalized(), math.radians(deg))


def frame_from(seg, hinge):
    """Orthonormal 3x3 frame: x along seg, y along the hinge made square to seg, z completes it."""
    x = Vector(seg).normalized()
    h = Vector(hinge) - x * Vector(hinge).dot(x)
    if h.length < 1e-9:
        h = Vector((0.0, 0.0, 1.0)).cross(x)
    h.normalize()
    z = x.cross(h).normalized()
    return Matrix((x, h, z)).transposed()


def align(seg_rest, hinge_rest, seg_new, hinge_new):
    """The rotation that carries (seg_rest, hinge_rest) onto (seg_new, hinge_new)."""
    return (frame_from(seg_new, hinge_new) @ frame_from(seg_rest, hinge_rest).transposed()).to_quaternion()


class Rig:
    """Rest data of an armature and forward kinematics from world rotations."""

    def __init__(self, arm, forward_local):
        self.arm = arm
        self.A = arm.matrix_world.copy()
        self.A_inv = self.A.inverted()
        bones = arm.data.bones
        order = []

        def walk(b):
            order.append(b.name)
            for c in b.children:
                walk(c)
        for b in bones:
            if b.parent is None:
                walk(b)
        self.order = order
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in bones}
        self.Rw = {b.name: self.A @ b.matrix_local for b in bones}
        self.head = {n: M.to_translation() for n, M in self.Rw.items()}
        self.rest_q = {n: M.to_quaternion() for n, M in self.Rw.items()}
        F = self.A.to_3x3() @ Vector(forward_local)
        F.z = 0.0
        self.F = F.normalized()
        self.U = UP.copy()
        self.R = self.F.cross(self.U).normalized()

    def to_dog(self, p):
        p = Vector(p)
        return Vector((p.dot(self.R), p.dot(self.F), p.dot(self.U)))

    def from_dog(self, d):
        return self.R * d[0] + self.F * d[1] + self.U * d[2]

    def qdog(self, pitch=0.0, yaw=0.0, roll=0.0):
        """A rotation about the rest dog axes: roll first, then pitch, then yaw."""
        return qaxis(self.U, yaw) @ qaxis(self.R, pitch) @ qaxis(self.F, roll)

    def fk(self, G, root_head):
        """World matrices from world rotations G (a bone without one takes its parent's)."""
        W, Gw = {}, {}
        for b in self.order:
            p = self.parent[b]
            if p is None:
                h = Vector(root_head)
            else:
                h = (W[p] @ self.Rw[p].inverted()) @ self.head[b]
            g = G.get(b)
            if g is None:
                g = Gw[p] if p is not None else Quaternion()
            Gw[b] = g
            W[b] = Matrix.Translation(h) @ (g @ self.rest_q[b]).to_matrix().to_4x4()
        return W

    def basis(self, W):
        """Pose-bone basis (location, quaternion) per bone from world matrices."""
        out = {}
        bones = self.arm.data.bones
        for b in self.order:
            bone = bones[b]
            if bone.parent is None:
                M = bone.matrix_local.inverted() @ self.A_inv @ W[b]
            else:
                rel = bone.parent.matrix_local.inverted() @ bone.matrix_local
                M = rel.inverted() @ (self.A_inv @ W[bone.parent.name]).inverted() @ (self.A_inv @ W[b])
            loc, rot, _sc = M.decompose()
            out[b] = (loc, rot)
        return out

    def apply(self, W):
        for b, (loc, rot) in self.basis(W).items():
            pb = self.arm.pose.bones[b]
            pb.rotation_mode = "QUATERNION"
            pb.location = loc
            pb.rotation_quaternion = rot
            pb.scale = (1.0, 1.0, 1.0)
        bpy.context.view_layer.update()

    def current_world(self):
        return {pb.name: self.A @ pb.matrix for pb in self.arm.pose.bones}


def two_bone(H, J, l1, l2, hinge, bend_sign):
    """Middle joint of a two-bone chain from H to J, on the side bend_sign * (hinge x HJ): +1 for a stifle
    (forward of the hip-hock line), -1 for an elbow (behind the shoulder-paw line). Returns (K, reach) with
    reach = |HJ| / (l1 + l2); the chain is clamped straight when out of reach."""
    v = J - H
    d = v.length
    reach = d / (l1 + l2)
    dd = min(max(d, abs(l1 - l2) + 1e-6), l1 + l2 - 1e-7)
    u = v.normalized()
    n = Vector(hinge).cross(u) * bend_sign
    n = n - u * n.dot(u)
    n.normalize()
    ca = max(-1.0, min(1.0, (l1 * l1 + dd * dd - l2 * l2) / (2.0 * l1 * dd)))
    sa = math.sqrt(max(0.0, 1.0 - ca * ca))
    return H + (u * ca + n * sa) * l1, reach


class Poser:
    """Turns a parameter dict into world matrices, as the recipe's `rig` block describes the skeleton."""

    def __init__(self, rig, spec, stand_W):
        self.rig, self.spec = rig, spec
        self.stand_W = stand_W
        # The stand's world rotation of every bone (relative to rest) and its root head.
        self.sG = {b: (stand_W[b].to_quaternion() @ rig.rest_q[b].inverted()) for b in rig.order}
        self.s_root = stand_W[rig.order[0]].to_translation()
        t = spec["trunk"]
        self.root, self.hips = t["root"], t["hips"]
        self.legs_stand = {}

    def stand_point(self, b):
        return self.stand_W[b].to_translation()

    def solve(self, p):
        """World matrices and per-leg notes for one parameter set."""
        r, t = self.rig, self.spec["trunk"]
        G = {}
        added = {}
        q_body = r.qdog(p.get("pitch", 0.0), p.get("yaw", 0.0), p.get("roll", 0.0))
        added[self.root] = q_body
        q_pelvis = q_body @ r.qdog(p.get("pelvisPitch", 0.0), p.get("pelvisYaw", 0.0), p.get("pelvisRoll", 0.0))
        added[self.hips] = q_pelvis
        acc = q_body
        for key_p, key_y, bones in (("spine", "spineYaw", t["spine"]),):
            pv, yv = p.get(key_p, []), p.get(key_y, [])
            for i, b in enumerate(bones):
                acc = acc @ r.qdog(pv[i] if i < len(pv) else 0.0, yv[i] if i < len(yv) else 0.0, 0.0)
                added[b] = acc
        pv, yv, rv = p.get("neck", []), p.get("neckYaw", []), p.get("neckRoll", [])
        for i, b in enumerate(t["neck"]):
            acc = acc @ r.qdog(pv[i] if i < len(pv) else 0.0, yv[i] if i < len(yv) else 0.0,
                               rv[i] if i < len(rv) else 0.0)
            added[b] = acc
        q_head = acc
        for key in ("earL", "earR"):
            b = t.get(key)
            if b:
                e = p.get(key, [0.0, 0.0, 0.0])
                added[b] = q_head @ r.qdog(e[0], e[1], e[2])
        if t.get("jaw"):
            added[t["jaw"]] = q_head @ r.qdog(p.get("jaw", 0.0), 0.0, 0.0)
        acc_t = q_pelvis
        tl = p.get("tail", [])
        for i, b in enumerate(t["tail"]):
            v = list(tl[i]) if i < len(tl) else []
            v = v + [0.0] * (3 - len(v))
            acc_t = acc_t @ r.qdog(v[0], v[1], v[2])
            added[b] = acc_t
        for b, q in added.items():
            G[b] = q @ self.sG[b]
        root_head = self.s_root + r.from_dog(p.get("rootMove", [0.0, 0.0, 0.0]))
        if "hip" in p:
            # Shift the whole body so the midpoint of the hip joints lands at [f, u] (r stays the stand's).
            W = r.fk(G, root_head)
            mid = sum((W[b].to_translation() for b in self.spec["hipJoints"]), Vector()) / len(self.spec["hipJoints"])
            md = r.to_dog(mid)
            root_head = root_head + r.from_dog((0.0, p["hip"][0] - md[1], p["hip"][1] - md[2]))
        W = r.fk(G, root_head)
        notes = {}
        for leg in self.spec["legs"]:
            notes[leg["name"]] = self.solve_leg(leg, p.get(leg["name"], {}), G, W, q_body, added)
            W = r.fk(G, root_head)
        return W, notes

    def leg_frame(self, leg):
        """The leg's own bend plane at the stand: its hinge (the plane's normal, on the dog's right side) and the
        stand's joint positions, so the stand pose solves back to itself exactly."""
        key = leg["name"]
        if key in self.legs_stand:
            return self.legs_stand[key]
        r, b = self.rig, leg["bones"]
        names = (b[1], b[2], b[3]) if leg["kind"] == "fore" else (b[0], b[1], b[2], b[3])
        P = [self.stand_point(x) for x in names]
        H, K, J = P[0], P[1], P[2]
        u = (J - H).normalized()
        off = (K - H) - u * (K - H).dot(u)
        h = r.R.copy()
        if off.length > 0.005:   # a nearly straight leg (a stand hind leg) has no plane of its own: keep R
            n = off.normalized()
            h = (u.cross(n) if leg["kind"] == "hind" else n.cross(u)).normalized()
            if h.dot(r.R) < 0.9:
                h = r.R.copy()
        # A hind leg near full stretch keeps the stand's own small knee offset from the two-bone solution, fading
        # out as the leg folds (reach 0.98 down to 0.9), so the stand solves back to itself.
        corr = None
        if leg["kind"] == "hind":
            l1, l2 = (K - H).length, (J - K).length
            K2, _ = two_bone(H, J, l1, l2, h, 1.0)
            n2 = h.cross(u)
            n2 = (n2 - u * n2.dot(u)).normalized()
            d = K - K2
            corr = (d.dot(u), d.dot(n2), d.dot(h))
        self.legs_stand[key] = (h, P, corr)
        return self.legs_stand[key]

    def solve_leg(self, leg, lp, G, W, q_body, added):
        r = self.rig
        bones = leg["bones"]
        yaw_only = r.qdog(0.0, p_yaw(q_body, r), 0.0)
        h_s, P, corr = self.leg_frame(leg)
        turn = q_body @ r.qdog(0.0, lp.get("hingeYaw", 0.0), lp.get("hingeRoll", 0.0))
        hinge = turn @ h_s
        if leg["kind"] == "fore":
            scap = bones[0]
            sp = lp.get("scapula", [0.0, 0.0, 0.0])
            par = r.parent[scap]
            G[scap] = added[par] @ r.qdog(sp[0], sp[1], sp[2]) @ self.sG[scap]
            W = r.fk(G, W[self.root].to_translation())
            up_b, lo_b, paw_bones = bones[1], bones[2], bones[3:]
            H = W[up_b].to_translation()
            sH, sK, sJ = P
            l1, l2 = (sK - sH).length, (sJ - sK).length
            J = r.from_dog(lp["paw"]) if "paw" in lp else sJ
            K, reach = two_bone(H, J, l1, l2, hinge, -1.0)
            G[up_b] = align(sK - sH, h_s, K - H, hinge) @ self.sG[up_b]
            G[lo_b] = align(sJ - sK, h_s, J - K, hinge) @ self.sG[lo_b]
            g_low = G[lo_b]
        else:
            up_b, lo_b, low_b, paw_bones = bones[0], bones[1], bones[2], bones[3:]
            H = W[up_b].to_translation()
            sH, sK, sJ, sT = P
            l1, l2 = (sK - sH).length, (sJ - sK).length
            T = r.from_dog(lp["paw"]) if "paw" in lp else sT
            # The stand's metatarsus in its leg plane (up e1, forward e2 about the hinge), its sideways part
            # kept; lowPitch turns it about the hinge (90 lays it flat, hock behind the paw).
            def plane(hg):
                e1 = r.U - hg * r.U.dot(hg)
                e1.normalize()
                return e1, e1.cross(hg).normalized()
            s_e1, s_e2 = plane(h_s)
            low = sT - sJ
            lat = low.dot(h_s)
            lean = math.atan2(low.dot(s_e2), -low.dot(s_e1)) + math.radians(lp.get("lowPitch", 0.0))
            sag_len = math.hypot(low.dot(s_e2), low.dot(s_e1))
            w_e1, w_e2 = plane(hinge)
            J = T - hinge * lat - (w_e2 * math.sin(lean) - w_e1 * math.cos(lean)) * sag_len
            K, reach = two_bone(H, J, l1, l2, hinge, 1.0)
            w = max(0.0, min(1.0, (reach - 0.9) / 0.08))
            if corr and w > 0.0:
                u = (J - H).normalized()
                n2 = hinge.cross(u)
                n2 = (n2 - u * n2.dot(u)).normalized()
                K = K + (u * corr[0] + n2 * corr[1] + hinge * corr[2]) * w
            G[up_b] = align(sK - sH, h_s, K - H, hinge) @ self.sG[up_b]
            G[lo_b] = align(sJ - sK, h_s, J - K, hinge) @ self.sG[lo_b]
            G[low_b] = align(sT - sJ, h_s, T - J, hinge) @ self.sG[low_b]
            g_low = G[low_b] @ self.sG[low_b].inverted()
        # The paw: pawFollow 1 rides on the segment above it, 0 keeps its stand orientation flat on the floor
        # (turned with the body's yaw); slerped between, then pawPitch on top.
        follow = lp.get("pawFollow", 1.0 if leg["kind"] == "hind" else 0.0)
        if leg["kind"] == "fore":
            g_low = G[lo_b] @ self.sG[lo_b].inverted()
        # g_low: the lowest segment's turn from the stand; paws keep their stand offset to it.
        g_flat = yaw_only
        g_turn = g_flat.slerp(g_low, max(0.0, min(1.0, follow))) if follow < 1.0 else g_low
        g_turn = g_turn @ r.qdog(lp.get("pawPitch", 0.0), 0.0, 0.0)
        for b in paw_bones:
            G[b] = g_turn @ self.sG[b]
        return {"reach": round(reach, 4)}


def p_yaw(q, rig):
    f = q @ rig.F
    return math.degrees(math.atan2(-f.dot(rig.R), f.dot(rig.F)))


# --- parameters ------------------------------------------------------------------------------------------

def flatten(p, prefix=""):
    out = {}
    for k, v in p.items():
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(flatten(v, key + "/"))
        elif isinstance(v, (list, tuple)):
            for i, x in enumerate(v):
                if isinstance(x, (list, tuple)):
                    for j, y in enumerate(x):
                        out[f"{key}#{i}#{j}"] = float(y)
                else:
                    out[f"{key}#{i}"] = float(x)
        elif isinstance(v, bool):
            out[key] = 1.0 if v else 0.0
        else:
            out[key] = float(v)
    return out


def unflatten(flat, bool_keys=()):
    out = {}
    for key, v in flat.items():
        parts = key.split("/")
        d = out
        for part in parts[:-1]:
            d = d.setdefault(part, {})
        last = parts[-1].split("#")
        name = last[0]
        if len(last) == 1:
            d[name] = (v > 0.5) if name in bool_keys else v
            continue
        lst = d.setdefault(name, [])
        i = int(last[1])
        if len(last) == 2:
            while len(lst) <= i:
                lst.append(0.0)
            lst[i] = v
        else:
            j = int(last[2])
            while len(lst) <= i:
                lst.append([])
            while len(lst[i]) <= j:
                lst[i].append(0.0)
            lst[i][j] = v
    return out


def merged(base, over):
    """Deep merge: over's values win; lists are replaced whole."""
    out = dict(base)
    for k, v in over.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = merged(out[k], v)
        else:
            out[k] = v
    return out


def tracks(keys):
    """Per-parameter key lists from key poses [(frame, flat dict)]: a parameter is keyed only where a key gives it,
    and the first key must give every parameter."""
    out = {}
    for f, flat in keys:
        for name, v in flat.items():
            out.setdefault(name, []).append((float(f), float(v)))
    for name in out:
        out[name].sort(key=lambda fv: fv[0])
        dedup = {}
        for f, v in out[name]:
            dedup[f] = v   # a later key at the same frame wins
        out[name] = sorted(dedup.items())
    missing = [n for n in out if out[n][0][0] != float(keys[0][0])]
    if missing:
        raise SystemExit(f"the first key must give every parameter; missing {missing[:5]}")
    return out


def sample(trk, frame):
    """Each parameter through its own keys: a monotone (Fritsch-Carlson) cubic, flat at its first and last key and
    wherever the value turns back, so nothing overshoots a key; held before the first and after the last."""
    out = {}
    for name, ks in trk.items():
        xs = [k[0] for k in ks]
        ys = [k[1] for k in ks]
        if frame <= xs[0] or len(xs) == 1:
            out[name] = ys[0]
            continue
        if frame >= xs[-1]:
            out[name] = ys[-1]
            continue
        i = max(j for j in range(len(xs)) if xs[j] <= frame)
        f0, f1 = xs[i], xs[i + 1]
        t = (frame - f0) / float(f1 - f0)
        t2, t3 = t * t, t * t * t
        h = f1 - f0
        m0, m1 = slopes(xs, ys, i)
        out[name] = ((2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * ys[i + 1]
                     + (t3 - t2) * h * m1)
    return out


def slopes(xs, ys, i):
    def slope(k):
        if k == 0 or k == len(xs) - 1:
            return 0.0
        d0 = (ys[k] - ys[k - 1]) / float(xs[k] - xs[k - 1])
        d1 = (ys[k + 1] - ys[k]) / float(xs[k + 1] - xs[k])
        if d0 * d1 <= 0:
            return 0.0
        w1 = 2 * (xs[k + 1] - xs[k]) + (xs[k] - xs[k - 1])
        w2 = (xs[k + 1] - xs[k]) + 2 * (xs[k] - xs[k - 1])
        return (w1 + w2) / (w1 / d0 + w2 / d1)
    return slope(i), slope(i + 1)


def waves(flat, frame, specs, fps):
    """Adds slow sine waves for life in a hold: each spec {param, amp, seconds, phase (0..1), from, to} adds
    amp * sin(2 pi (t / seconds + phase)) to a flat parameter, faded in and out over fade frames at from / to."""
    out = dict(flat)
    for w in specs:
        t = frame / float(fps)
        a = w["amp"] * math.sin(2 * math.pi * (t / w["seconds"] + w.get("phase", 0.0)))
        lo, hi, fade = w.get("from"), w.get("to"), w.get("fade", 0)
        if lo is not None and frame < lo:
            a = 0.0
        elif lo is not None and fade and frame < lo + fade:
            a *= smooth((frame - lo) / float(fade))
        if hi is not None and frame > hi:
            a = 0.0
        elif hi is not None and fade and frame > hi - fade:
            a *= smooth((hi - frame) / float(fade))
        out[w["param"]] = out.get(w["param"], 0.0) + a
    return out


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)
