"""Round 2 of a Meshy re-rig: repair a dog's round-1 scene and carry its current motions across.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/rig_round2.py -- <dog-id>
      --plan assets-source/meshy/<dog-id>/round2-plan.json --work <scratch dir>
      [--from-blend <work>/round2-<phase>.blend] [--stop-after rig|carry|author|contact|export] [--only-clips a,b]

Everything dog-specific comes from the plan JSON (and the dog's dogs.json entry, read only). Phases, each
saving <work>/round2-<phase>.blend so a later phase can start from it with --from-blend:
  rig      open the round-1 scene (plan.base), import the approved source GLB beside it (its rig and clips are
           the reference), graft plan.graft bones (the source rig's rest transforms, parented to Meshy bones),
           repair weights (plan.weights, see repair_weights): mode source gives a mesh the approved source skin
           renamed onto the new bones (a list target spreads it in the round-1 proportions); mode region only
           where either rig calls a vertex part of a leg, feathered into the round-1 weights. The rest pose must
           not move (checked).
  carry    every plan.carry clip becomes retarget_<clip> with retarget.py's skin fit, the plan.follow bones
           copying their source bone's motion exactly (rest-corrected); round-1 retargets are replaced.
  author   plan.authored clips (authored_<name>): posed on the source skeleton by a generator (rear-up: FK with
           analytic two-bone leg IK, hind paws planted), keyed there and carried like the current clips.
  contact  floor contact on every kept clip: paws meant to be down are lifted or lowered onto the floor by IK
           over their contact frames, baked back to FK keys (see floor_contact).
  export   Blender export, graft-glb.mjs, compare-glb.mjs and a replay check of every action, then the plan's
           output files.
Nothing in this file names a dog.
"""

import datetime
import math
import os
import shutil
import subprocess
import sys
import tempfile

import bpy

sys.dont_write_bytecode = True
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import meshy_common as mc  # noqa: E402
import retarget as rt  # noqa: E402

FPS = 30
PHASES = ("rig", "carry", "author", "contact", "export")
LEGACY_TAG = "r2_legacy_clip"


def log(msg):
    print(f"[round2] {msg}", flush=True)


def transfer_lib():
    """transfer.py's helpers without running its main (it is a script)."""
    path = os.path.join(HERE, "transfer.py")
    with open(path, "r", encoding="utf-8") as fh:
        src = fh.read()
    cut = src.rfind("\nmain()")
    ns = {"__file__": path, "__name__": "transfer_lib"}
    exec(compile(src[:cut], path, "exec"), ns)
    return ns


T = transfer_lib()


# --- Scene state ---------------------------------------------------------------------------------

class State:
    """The working scene: the new armature and meshes, the source rig and meshes beside them."""

    def __init__(self, dog, tcfg, plan):
        self.dog, self.tcfg, self.plan = dog, tcfg, plan
        self.arm = bpy.data.objects[tcfg["armatureName"]]
        self.legacy_arm = bpy.data.objects["legacy_rig"]
        self.final = {}
        for ob in bpy.data.objects:
            if ob.type == "MESH" and ob.get("r2_node"):
                node = ob["r2_node"]
                self.final.setdefault(node, {})["legacy"] = ob
            elif ob.type == "MESH" and ob.parent == self.arm:
                self.final.setdefault(ob.name, {})["object"] = ob
        for node, m in self.final.items():
            if "object" not in m or "legacy" not in m:
                raise SystemExit(f"mesh {node}: new or source copy missing")
            m["mesh"] = m["object"].data.name
        self.legacy_actions = [a for a in bpy.data.actions if a.get(LEGACY_TAG)]
        self.key_idents = {n: m["legacy"].get("r2_key_ident") for n, m in self.final.items()
                           if m["legacy"].get("r2_key_ident")}
        self.body = tcfg["alignmentMeshes"][0]


def load_base(base_blend, source_path, gltf, tcfg):
    bpy.ops.wm.open_mainfile(filepath=base_blend)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1.0
    legacy_arm, src_meshes, legacy_actions, key_idents = T["import_source"](source_path, gltf)
    legacy_arm.name = "legacy_rig"
    legacy_arm.data.pose_position = "REST"
    for node, m in src_meshes.items():
        ob = m["object"]
        ob.name = "legacy_" + node
        ob.data.name = "legacy_" + m["mesh"]
        ob["r2_node"] = node
        if key_idents.get(node):
            ob["r2_key_ident"] = key_idents[node]
    for a in legacy_actions:
        a[LEGACY_TAG] = True
        a.use_fake_user = True
    arm = bpy.data.objects[tcfg["armatureName"]]
    if arm.animation_data:
        arm.animation_data.action = None
    mc.clear_pose(arm)
    bpy.context.view_layer.update()


def rest_check(st):
    """Every new mesh at the rest pose (no action, morphs at zero) against its approved basis, mm."""
    for owner in [st.arm] + [m["object"].data.shape_keys for m in st.final.values()]:
        if owner is not None and owner.animation_data:
            owner.animation_data.action = None
    mc.clear_pose(st.arm)
    for m in st.final.values():
        keys = m["object"].data.shape_keys
        if keys is not None:
            for kb in keys.key_blocks[1:]:
                kb.value = 0.0
    bpy.context.view_layer.update()
    return {m["mesh"]: round(float(np.linalg.norm(T["world_coords"](m["object"]) - T["basis_coords"](m["legacy"]), axis=1).max()) * 1000, 6)
            for m in st.final.values()}


# --- Phase rig: graft bones ------------------------------------------------------------------------

def graft_bones(arm, legacy_arm, grafts):
    """New bones with the source rig's rest transforms (head, tail, roll), each parented (not connected) to a
    Meshy bone. Returns the largest change of any existing bone's rest matrix (must stay ~0)."""
    before = {b.name: np.array(b.matrix_local) for b in arm.data.bones}
    A_inv = arm.matrix_world.inverted()
    L = legacy_arm.matrix_world
    for o in bpy.context.view_layer.objects:
        o.select_set(o == arm)
    bpy.context.view_layer.objects.active = arm
    with bpy.context.temp_override(active_object=arm, object=arm, selected_objects=[arm]):
        bpy.ops.object.mode_set(mode="EDIT")
        ebs = arm.data.edit_bones
        for g in grafts:
            name = g.get("name", g["legacy"])
            if name in ebs:
                raise SystemExit(f"graft {name}: the rig already has that bone")
            lb = legacy_arm.data.bones[g["legacy"]]
            M = A_inv @ L @ lb.matrix_local
            eb = ebs.new(name)
            eb.head = (0.0, 0.0, 0.0)
            eb.tail = (0.0, lb.length, 0.0)
            eb.matrix = M
            eb.parent = ebs[g["parent"]]
            eb.use_connect = False
            eb.use_deform = True
            eb.inherit_scale = "FULL"
        bpy.ops.object.mode_set(mode="OBJECT")
    after = {b.name: np.array(b.matrix_local) for b in arm.data.bones}
    moved = max(float(np.abs(after[n] - before[n]).max()) for n in before)
    placed = {}
    for g in grafts:
        name = g.get("name", g["legacy"])
        want = np.array(A_inv @ L @ legacy_arm.data.bones[g["legacy"]].matrix_local)
        placed[name] = float(np.abs(after[name] - want).max())
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return moved, placed


# --- Phase rig: weights ----------------------------------------------------------------------------

def edges_of(ob):
    e = np.empty(len(ob.data.edges) * 2, dtype=np.int64)
    ob.data.edges.foreach_get("vertices", e)
    return e.reshape(-1, 2)


def feather(ob, s, steps):
    """Spread a 0..1 field outward over the mesh: each step a vertex takes at least the mean of its neighbours
    (so the field falls off over about `steps` edge rings), then smooth twice."""
    e = edges_of(ob)
    n = len(s)
    cnt = np.zeros(n)
    np.add.at(cnt, e[:, 0], 1)
    np.add.at(cnt, e[:, 1], 1)
    cnt = np.maximum(cnt, 1)

    def mean_nb(x):
        acc = np.zeros(n)
        np.add.at(acc, e[:, 0], x[e[:, 1]])
        np.add.at(acc, e[:, 1], x[e[:, 0]])
        return acc / cnt
    for _ in range(steps):
        s = np.maximum(s, mean_nb(s))
    for _ in range(2):
        s = 0.5 * s + 0.5 * mean_nb(s)
    return np.clip(s, 0.0, 1.0)


def top4(W):
    W = np.clip(W, 0.0, None)
    if W.shape[1] > 4:
        order = np.argsort(-W, axis=1)
        mask = np.zeros_like(W, dtype=bool)
        np.put_along_axis(mask, order[:, :4], True, axis=1)
        W = np.where(mask, W, 0.0)
    s = W.sum(axis=1, keepdims=True)
    return W / np.maximum(s, 1e-12)


def write_skin(ob, W, names):
    """Replace a mesh's vertex groups with W (already normalised, at most 4 per vertex)."""
    for g in list(ob.vertex_groups):
        ob.vertex_groups.remove(g)
    for j, name in enumerate(names):
        g = ob.vertex_groups.new(name=name)
        idx = np.nonzero(W[:, j] > 1e-6)[0]
        if not len(idx):
            continue
        vals = W[idx, j]
        # Group equal weights so add() is called once per distinct value.
        order = np.argsort(vals)
        vals, idx = vals[order], idx[order]
        cuts = np.nonzero(np.diff(vals) > 0)[0] + 1
        for chunk_i, chunk_v in zip(np.split(idx, cuts), np.split(vals, cuts)):
            g.add([int(i) for i in chunk_i], float(chunk_v[0]), "REPLACE")


def mapped_skin(Wl, lnames, Wn, col, l2n):
    """Source skin renamed onto the new bones. A legacyToNew entry that is a list splits that source bone's
    weight over several new bones in the proportions the round-1 weights give them at that vertex (all to the
    first where the round-1 weights give none), so a bone chain that is longer on the new skeleton keeps a
    smooth spread for the new skeleton's own clips."""
    Wmap = np.zeros_like(Wn)
    for j, lb in enumerate(lnames):
        if lb not in l2n:
            continue
        targets = l2n[lb] if isinstance(l2n[lb], list) else [l2n[lb]]
        tc = [col[t] for t in targets]
        w = Wl[:, j]
        if len(tc) == 1:
            Wmap[:, tc[0]] += w
            continue
        P = Wn[:, tc]
        tot = P.sum(axis=1)
        P = np.where(tot[:, None] > 1e-6, P / np.maximum(tot, 1e-12)[:, None], 0.0)
        P[tot <= 1e-6, 0] = 1.0
        Wmap[:, tc] += w[:, None] * P
    return Wmap


def repair_weights(st):
    """Per plan.weights.meshes entry: mode 'source' gives the mesh the approved source skin renamed onto the new
    bones (mapped_skin) everywhere; mode 'region' does that only where either rig calls a vertex part of a leg
    (region block), feathered into the round-1 weights, with the shareBones' source shares everywhere. Every
    mesh not listed keeps its round-1 weights. At most 4 influences, normalised."""
    wcfg = st.plan["weights"]
    names = [b.name for b in st.arm.data.bones]
    col = {n: i for i, n in enumerate(names)}
    l2n = wcfg["legacyToNew"]
    missing = sorted({t for v in l2n.values() for t in (v if isinstance(v, list) else [v]) if t not in col})
    if missing:
        raise SystemExit(f"legacyToNew names bones the rig lacks: {missing}")
    report = {}
    for node, mcfg in wcfg["meshes"].items():
        m = st.final[node]
        ob, lob = m["object"], m["legacy"]
        lnames = [g.name for g in lob.vertex_groups]
        Wl = rt.skin_matrix(lob, lnames)
        used = [lnames[j] for j in range(len(lnames)) if Wl[:, j].max() > 0]
        unmapped = [b for b in used if b not in l2n]
        if unmapped:
            raise SystemExit(f"{node}: source bones with weight but no legacyToNew entry: {unmapped}")
        Wn = rt.skin_matrix(ob, names)
        before = Wn.copy()
        Wmap = mapped_skin(Wl, lnames, Wn, col, l2n)
        mode = mcfg.get("mode", "source")
        s = np.ones(len(Wn))
        e = np.zeros(len(Wn))
        if mode == "source":
            W = Wmap
        elif mode == "region":
            reg = wcfg["region"]
            share_cols_l = [lnames.index(b) for b in wcfg.get("shareBones", []) if b in lnames]
            e = Wl[:, share_cols_l].sum(axis=1) if share_cols_l else e
            W1 = Wn * (1.0 - e)[:, None]
            for b in wcfg.get("shareBones", []):
                if b in lnames:
                    W1[:, col[l2n[b]]] += Wl[:, lnames.index(b)]
            lshare = Wl[:, [lnames.index(b) for b in reg["legacyBones"] if b in lnames]].sum(axis=1)
            nshare = Wn[:, [col[b] for b in reg["newBones"] if b in col]].sum(axis=1)
            s0 = np.clip(np.maximum(lshare, nshare) / float(reg["fullAtShare"]), 0.0, 1.0)
            s = feather(ob, s0, int(reg.get("featherSteps", 6)))
            W = (1.0 - s)[:, None] * W1 + s[:, None] * Wmap
        else:
            raise SystemExit(f"{node}: unknown weight mode {mode!r}")
        W = top4(W)
        dropped = int(((Wmap > 0).sum(axis=1) > 4).sum())
        write_skin(ob, W, names)
        changed = np.abs(W - before).sum(axis=1) / 2.0
        per_bone = {names[j]: round(float(W[:, j].sum()), 2) for j in range(len(names)) if W[:, j].sum() > 0}
        report[m["mesh"]] = {
            "node": node, "mode": mode, "vertices": int(len(W)),
            "sourceSkinFull": int((s >= 0.999).sum()), "sourceSkinFeathered": int(((s > 0.001) & (s < 0.999)).sum()),
            "shareVertices": int((e > 1e-4).sum()),
            "verticesWithOver4AfterSplit": dropped,
            "verticesChanged": int((changed > 1e-4).sum()),
            "meanChangeWhereChanged": round(float(changed[changed > 1e-4].mean()), 4) if (changed > 1e-4).any() else 0.0,
            "maxInfluences": int((W > 0).sum(axis=1).max()),
            "weightMassPerBone": per_bone,
        }
        log(f"weights {node}: {mode}, changed {report[m['mesh']]['verticesChanged']} of {len(W)}, "
            f"over-4 after split {dropped}")
    return report


# --- Phase carry ---------------------------------------------------------------------------------------

def follow_fit_class(follow):
    class FollowFit(rt.SkinFit):
        name = "skin-fit+follow"

        def __init__(self, arm, legacy_arm, coat, legacy_coat, rcfg, rest_pts):
            super().__init__(arm, legacy_arm, coat, legacy_coat, rcfg, rest_pts)
            for b, lb in follow.items():
                if b not in self.parent:
                    raise SystemExit(f"follow names bone {b}, which the rig lacks")
                self.fits.pop(b, None)
                self.rigid[b] = lb
            self.with_parent = [b for b in self.with_parent if b not in follow]
            self.legacy_rest_inv = {lb: np.linalg.inv(np.array(legacy_arm.matrix_world @ legacy_arm.data.bones[lb].matrix_local))
                                    for lb in set(self.rigid.values())}

        def summary(self):
            out = super().summary()
            out["method"] = ("skin-fit with followers: " + out["method"] + "; the plan's follow bones copy their source "
                             "bone's rest-corrected world motion exactly")
            out["followers"] = dict(sorted(follow.items()))
            return out
    return FollowFit


def carry_clips(st, dog_cfg, clips):
    tcfg = dict(st.tcfg)
    tcfg["retarget"] = dict(tcfg["retarget"], clips=clips, method="skin-fit")
    for c in clips:
        old = bpy.data.actions.get(f"retarget_{c}")
        if old is not None:
            bpy.data.actions.remove(old)
    original = rt.SkinFit
    rt.SkinFit = follow_fit_class(st.plan["follow"]["bones"])
    try:
        out = rt.run(dog_cfg, tcfg, None, st.arm, st.legacy_arm, st.final, st.legacy_actions, FPS, st.key_idents)
    finally:
        rt.SkinFit = original
    for info in out["actions"]:
        bpy.data.actions[info["name"]]["r2_kind"] = "carried"
    return out


# --- Phase author: a rear-up greeting posed on the source skeleton ------------------------------------

def smooth(x):
    x = min(1.0, max(0.0, x))
    return x * x * x * (x * (6.0 * x - 15.0) + 10.0)


def curve(keys, f):
    """Piecewise smooth interpolation of [[frame, value], ...] (eased between keys, held outside)."""
    if f <= keys[0][0]:
        return keys[0][1]
    for (f0, v0), (f1, v1) in zip(keys, keys[1:]):
        if f <= f1:
            return v0 + (v1 - v0) * smooth((f - f0) / max(f1 - f0, 1e-9))
    return keys[-1][1]


def rot(axis, deg):
    return Matrix.Rotation(math.radians(deg), 3, Vector(axis).normalized())


class SourceFK:
    """World-space forward kinematics on the source armature. Each bone takes an absolute world rotation G
    (applied to its rest frame) about a pivot that its parent carries; a bone with no G turns with its parent.
    A pivot can also be moved to a given point (the body's hip pivot)."""

    def __init__(self, arm):
        self.arm = arm
        self.rest = {b.name: arm.matrix_world @ b.matrix_local for b in arm.data.bones}
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in arm.data.bones}
        self.order = rt.bone_order(arm)

    def head(self, b):
        return self.rest[b].to_translation()

    def solve(self, G, pivots=None, moves=None):
        pivots, moves = pivots or {}, moves or {}
        P, Gf = {}, {}
        for b in self.order:
            p = self.parent[b]
            g = G.get(b, Gf[p] if p else Matrix.Identity(3))
            Gf[b] = g
            c = pivots.get(b, self.head(b))
            if b in moves:
                c2 = moves[b]
            elif p:
                c2 = P[p] @ self.rest[p].inverted() @ c
            else:
                c2 = c
            P[b] = Matrix.Translation(c2) @ g.to_4x4() @ Matrix.Translation(-c) @ self.rest[b]
        return P, Gf

    def basis(self, P):
        A_inv = self.arm.matrix_world.inverted()
        out = {}
        for b in self.order:
            p = self.parent[b]
            Mb = A_inv @ P[b]
            rest_b = self.arm.data.bones[b].matrix_local
            if p is None:
                out[b] = rest_b.inverted() @ Mb
            else:
                rest_p = self.arm.data.bones[p].matrix_local
                out[b] = (rest_p.inverted() @ rest_b).inverted() @ (A_inv @ P[p]).inverted() @ Mb
        return out


def two_bone(H, T, l1, l2, pole, slack=0.9999):
    """Middle joint of a two-bone chain from H reaching T, bending towards `pole`; also whether T was in reach."""
    d = T - H
    dist = d.length
    reach = (l1 + l2) * slack
    ok = dist <= reach
    dist = min(max(dist, abs(l1 - l2) + 1e-6), reach)
    dn = d.normalized()
    c = (l1 * l1 + dist * dist - l2 * l2) / (2.0 * l1 * dist)
    a = math.acos(max(-1.0, min(1.0, c)))
    pn = pole - dn * pole.dot(dn)
    pn.normalize()
    return H + dn * (l1 * math.cos(a)) + pn * (l1 * math.sin(a)), ok


def rest_pole(a, b, c):
    """Unit direction from the line a-c to the middle joint b at rest (so a rest chain solves to its rest pose)."""
    d = (c - a).normalized()
    off = (b - a) - d * (b - a).dot(d)
    return off.normalized()


def aim(G_parent_rest_dir, new_dir):
    return G_parent_rest_dir.rotation_difference(new_dir).to_matrix()


def angle_deg(a, b):
    return math.degrees(a.angle(b)) if a.length > 1e-9 and b.length > 1e-9 else 0.0


def rear_up_frames(fk, spec):
    """Per-frame source poses (bone -> world matrix) for a rear-up greeting, plus per-frame measurements.

    Roles come from spec.roles (source bone names). The torso turns nose-up about the midpoint of the hip
    joints by spec curves (degrees), the hip pivot moving to hipBack metres behind and hipHeight metres above the
    midpoint of the hocks; the chest, neck and head take their own world pitch; each hind paw and hock stay at
    rest (planted, flat) while thigh and shin solve as a two-bone chain bending the stifle forward; each fore paw
    goes from its rest spot to a rest point in front of the chest (paw pitched), the elbow bending back and down;
    fur helpers turn back a share of their leg bone's bend so the long coat hangs; tail and ears take small keys."""
    R, cur, n = spec["roles"], spec["curves"], int(round(spec["seconds"] * FPS))
    up = Vector((0.0, 0.0, 1.0))
    hips = [fk.head(leg["thigh"]) for leg in R["hindLegs"]]
    fores = [fk.head(leg["upper"]) for leg in R["foreLegs"]]
    hip_mid = sum(hips, Vector()) / len(hips)
    fore_mid = sum(fores, Vector()) / len(fores)
    fwd = fore_mid - hip_mid
    fwd.z = 0.0
    fwd.normalize()
    lat = fwd.cross(up).normalized()        # pitch axis: + raises the front
    side = up.cross(fwd).normalized()       # towards the dog's left
    hock_mid = sum((fk.head(leg["hock"]) for leg in R["hindLegs"]), Vector()) / len(R["hindLegs"])
    frames, meas = [], []
    for f in range(n + 1):
        u = curve(cur["rise"], f)
        k = {name: curve(keys, f) for name, keys in cur.items() if name != "rise"}
        G = {}
        body_deg = u * k.get("bodyPitch", 0.0)
        G_body = rot(lat, body_deg)
        G[R["body"]] = G_body
        hip_target = hip_mid.lerp(hock_mid - fwd * k.get("hipBack", 0.0) + up * k.get("hipHeight", 0.0), u)
        hip_target = hip_target + up * k.get("dip", 0.0)
        pivots = {R["body"]: hip_mid}
        moves = {R["body"]: hip_target}
        G[R["chest"]] = rot(lat, u * k.get("chestPitch", 0.0))
        G[R["neck"]] = rot(lat, u * k.get("neckPitch", 0.0) + k.get("neckNod", 0.0))
        G_head = rot(lat, u * k.get("headPitch", 0.0) + k.get("headNod", 0.0))
        head_dir = G_head @ fwd
        G_head = rot(head_dir, k.get("headTilt", 0.0)) @ rot(up, k.get("headTurn", 0.0)) @ G_head
        G[R["head"]] = G_head
        for ear, sign in zip(R.get("ears", []), (1.0, -1.0)):
            G[ear] = G_head @ rot(lat, k.get("earSwing", 0.0)) @ rot(fwd, sign * k.get("earSpread", 0.0))
        if R.get("tail"):
            dorsal = G_body @ up
            G_tail = rot(dorsal, k.get("tailSway", 0.0) + u * k.get("tailSide", 0.0)) @ G_body @ rot(lat, -u * k.get("tailLift", 0.0))
            G[R["tail"][0]] = G_tail
            for t in R["tail"][1:]:
                G[t] = G_tail @ rot(lat, -u * k.get("tailCurl", 0.0))
        # First pass: torso, neck, head (legs at their parents' rotation) to place hip and shoulder joints.
        P, Gf = fk.solve(G, pivots, moves)
        reach = {}
        # Hind legs: paw and hock stay where they stand.
        for leg in R["hindLegs"]:
            th, sh, hk, pw = leg["thigh"], leg["shin"], leg["hock"], leg["paw"]
            Hh = P[th].to_translation()
            Jr, Kr = fk.head(hk), fk.head(sh)
            l1, l2 = (Kr - fk.head(th)).length, (Jr - Kr).length
            K, ok = two_bone(Hh, Jr, l1, l2, rest_pole(fk.head(th), Kr, Jr).lerp(fwd + up * 0.2, u))
            reach[th] = ok
            G[th] = aim(Kr - fk.head(th), K - Hh)
            G[sh] = aim(Jr - Kr, Jr - K)
            G[hk] = Matrix.Identity(3)
            G[pw] = Matrix.Identity(3)
        # Fore legs: from the floor to the rest point, then the paw pitched.
        P, Gf = fk.solve(G, pivots, moves)
        for leg in R["foreLegs"]:
            upr, lwr, pw = leg["upper"], leg["lower"], leg["paw"]
            S = P[upr].to_translation()
            Er, Wr = fk.head(lwr), fk.head(pw)
            l1, l2 = (Er - fk.head(upr)).length, (Wr - Er).length
            sh_rest = fk.head(upr)
            # The rest point: a fixed spot in front of the hocks, at the paw's own side, ledgeHeight up.
            ledge = Wr + fwd * (k.get("ledgeForward", 0.0) - (Wr - hock_mid).dot(fwd))
            ledge.z = k.get("ledgeHeight", Wr.z)
            lift = k.get("pawLift", 0.0)
            W = Wr.lerp(ledge, smooth(u)) + up * (lift + math.sin(math.pi * u) * k.get("pawArc", 0.0))
            W.z = max(W.z, Wr.z)
            if (W - S).length > (l1 + l2) * 0.995:
                W = S + (W - S).normalized() * (l1 + l2) * 0.995
                W.z = max(W.z, Wr.z)
            E, ok = two_bone(S, W, l1, l2, rest_pole(sh_rest, Er, Wr).lerp(-fwd - up * 0.6, u))
            reach[upr] = ok
            G[upr] = aim(Er - sh_rest, E - S)
            G[lwr] = aim(Wr - Er, W - E)
            G[pw] = rot(lat, -u * k.get("pawPitch", 0.0))
        # Fur helpers turn back a share of their leg bone's bend relative to its parent.
        for leg in R["hindLegs"]:
            for fur, share in leg.get("fur", {}).items():
                bone = fk.parent[fur]
                par = fk.parent[bone]
                g_par = G.get(par, Gf.get(par, Matrix.Identity(3)))
                rel = (g_par.inverted() @ G[bone]).to_quaternion()
                back = Quaternion().slerp(rel.inverted(), share)
                G[fur] = (G[bone].to_quaternion() @ back).to_matrix()
        P, Gf = fk.solve(G, pivots, moves)
        frames.append(P)
        # Measurements on the source joints (the new rig's weights bend at these).
        m = {"frame": f, "u": round(u, 3)}
        hip_now = sum((P[leg["thigh"]].to_translation() for leg in R["hindLegs"]), Vector()) / len(R["hindLegs"])
        sh_now = sum((P[leg["upper"]].to_translation() for leg in R["foreLegs"]), Vector()) / len(R["foreLegs"])
        sp = sh_now - hip_now
        m["spineFromHorizontalDeg"] = round(math.degrees(math.atan2(sp.z, Vector((sp.x, sp.y)).length)), 1)
        m["chestVsBodyDeg"] = round(k.get("chestPitch", 0.0) * u - body_deg, 1)
        legs = {}
        for leg in R["hindLegs"]:
            Hh = P[leg["thigh"]].to_translation()
            K = P[leg["shin"]].to_translation()
            J = P[leg["hock"]].to_translation()
            F = P[leg["paw"]].to_translation()
            stifle_fwd = (K - Hh).dot(fwd) - (J - Hh).dot(fwd) * ((K - Hh).dot(J - Hh) / max((J - Hh).length_squared, 1e-12))
            legs[leg["thigh"]] = {
                "stifleDeg": round(180.0 - angle_deg(K - Hh, J - K), 1),
                "hockDeg": round(180.0 - angle_deg(J - K, F - J), 1),
                "metatarsusFromVerticalDeg": round(angle_deg(J - F, up), 1),
                "stifleAheadOfHipHockLineMm": round(stifle_fwd * 1000, 1),
                "kneeForwardOfHipMm": round((K - Hh).dot(fwd) * 1000, 1),
                "inReach": reach[leg["thigh"]]}
        for leg in R["foreLegs"]:
            S = P[leg["upper"]].to_translation()
            E = P[leg["lower"]].to_translation()
            W = P[leg["paw"]].to_translation()
            legs[leg["upper"]] = {"elbowDeg": round(180.0 - angle_deg(E - S, W - E), 1),
                                  "pawHeightMm": round(W.z * 1000, 1), "inReach": reach[leg["upper"]]}
        m["legs"] = legs
        meas.append(m)
    return frames, meas, {"fwd": list(fwd), "lat": list(lat), "side": list(side)}


def key_source_action(fk, frames, name):
    """A source-rig action from per-frame world matrices (30 fps keys on whole frames, linear)."""
    act = bpy.data.actions.new(name)
    slot = act.slots.new(id_type="OBJECT", name=fk.arm.name)
    bag = mc.channelbag(act, slot, create=True)
    tracks = {b: [] for b in fk.order}
    for P in frames:
        for b, M in fk.basis(P).items():
            loc, q, s = M.decompose()
            tracks[b].append((loc, q, s))
    nf = len(frames)
    for b, seq in tracks.items():
        q = np.array([[r.w, r.x, r.y, r.z] for _l, r, _s in seq])
        for i in range(1, nf):
            if np.dot(q[i], q[i - 1]) < 0:
                q[i] = -q[i]
        for prop, vals in (("location", np.array([list(l) for l, _r, _s in seq])), ("rotation_quaternion", q),
                           ("scale", np.array([list(s) for _l, _r, s in seq]))):
            for i in range(vals.shape[1]):
                fc = bag.fcurves.new(f'pose.bones["{b}"].{prop}', index=i, group_name=b)
                fc.keyframe_points.add(nf)
                co = np.empty(nf * 2)
                co[0::2] = np.arange(nf, dtype=float)
                co[1::2] = vals[:, i]
                fc.keyframe_points.foreach_set("co", co)
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
                fc.update()
    act.use_fake_user = True
    act.use_frame_range = True
    act.frame_start, act.frame_end = 0, nf - 1
    act[LEGACY_TAG] = True
    return act


def author_clips(st, dog_cfg, only=None):
    """plan.authored: each spec is posed on the source skeleton (generator 'rear-up'), keyed as a source action
    and carried onto the new skeleton like the current clips; the result is renamed authored_<name>."""
    fk = SourceFK(st.legacy_arm)
    out = {}
    for spec in st.plan.get("authored", []):
        if only and spec["name"] not in only:
            continue
        if spec.get("generator") != "rear-up":
            raise SystemExit(f"authored {spec['name']}: unknown generator {spec.get('generator')!r}")
        src_name = f"src_{spec['name']}"
        for nm in (src_name, f"retarget_{src_name}", f"authored_{spec['name']}"):
            if bpy.data.actions.get(nm) is not None:
                bpy.data.actions.remove(bpy.data.actions[nm])
        frames, meas, axes = rear_up_frames(fk, spec)
        key_source_action(fk, frames, src_name)
        st.legacy_actions = [a for a in bpy.data.actions if a.get(LEGACY_TAG)]
        res = carry_clips(st, dog_cfg, [src_name])
        act = bpy.data.actions[f"retarget_{src_name}"]
        act.name = f"authored_{spec['name']}"
        act["r2_kind"] = "authored"
        info = res["actions"][0]
        info["name"] = act.name
        out[act.name] = {"spec": spec, "axes": axes, "measurements": meas, "carry": info}
        log(f"authored {act.name}: {spec['seconds']} s, carried with mesh vs source pose max "
            f"{info['checks']['meshDeviationFromLegacyMm']['max']} mm")
    return out


# --- Phase contact: paws onto the floor -------------------------------------------------------------

def action_frames(act):
    """Every key time of an action inside its frame range (30 fps whole frames, plus a fractional end)."""
    f0, f1 = act.frame_range
    times = {float(f0), float(f1)}  # exact key times, no rounding
    for slot in act.slots:
        if slot.target_id_type != "OBJECT":
            continue
        bag = mc.channelbag(act, slot)
        for fc in bag.fcurves:
            for kp in fc.keyframe_points:
                t = float(kp.co[0])
                if f0 - 1e-6 <= t <= f1 + 1e-6:
                    times.add(t)
    out = []
    for t in sorted(times | {float(f) for f in range(int(math.ceil(f0)), int(math.floor(f1)) + 1)}):
        if not out or t - out[-1] > 1e-3:
            out.append(t)
        elif abs(t - f1) < 1e-3:
            out[-1] = float(f1)   # the exact end key wins over a whole frame a hair away from it
    return out


def set_frame(f):
    bpy.context.scene.frame_set(int(math.floor(f)), subframe=float(f) - math.floor(f))


def posed_world(arm):
    A = arm.matrix_world
    return {pb.name: A @ pb.matrix for pb in arm.pose.bones}


def local_basis(arm, b, P):
    """Pose-bone basis that puts bone b at world matrix P[b], given its parent's world matrix in P."""
    A_inv = arm.matrix_world.inverted()
    bone = arm.data.bones[b]
    if bone.parent is None:
        return bone.matrix_local.inverted() @ A_inv @ P[b]
    rel = bone.parent.matrix_local.inverted() @ bone.matrix_local
    return rel.inverted() @ (A_inv @ P[bone.parent.name]).inverted() @ (A_inv @ P[b])


def sole_heights(coat, soles):
    pts = T["world_coords"](coat)
    return {k: float(pts[idx, 2].min()) for k, idx in soles.items()}, float(pts[:, 2].min())


def is_cyclic(act):
    rot_deg, loc_mm = rt.loop_seam_bones(act)
    return rot_deg < 1.0 and loc_mm < 1.0


def spread(values, contact, cyclic):
    """Contact frames keep their value; the others take the value interpolated linearly (in frame order,
    wrapping round for a loop) between the nearest contact frames; none in contact: zeros."""
    n = len(values)
    idx = [i for i in range(n) if contact[i]]
    out = np.zeros(n)
    if not idx:
        return out
    for i in range(n):
        if contact[i]:
            out[i] = values[i]
            continue
        prev = [j for j in idx if j < i]
        nxt = [j for j in idx if j > i]
        if cyclic:
            a = prev[-1] if prev else idx[-1] - n
            b = nxt[0] if nxt else idx[0] + n
        else:
            a = prev[-1] if prev else None
            b = nxt[0] if nxt else None
            if a is None:
                out[i] = values[b]
                continue
            if b is None:
                out[i] = values[a]
                continue
        va, vb = values[a % n], values[b % n]
        t = (i - a) / float(b - a)
        out[i] = va + (vb - va) * t
    return out


def chain_ik(P, chain, delta):
    """Move the end joint of chain (upper, lower, end) by world vector delta, the end bone keeping its world
    orientation and the knee or elbow staying in the chain's current plane. Updates P for the three bones
    (descendants are left to their own keys, which ride on the end bone). Returns whether it was in reach."""
    up_b, lo_b, end_b = chain
    H = P[up_b].to_translation()
    K = P[lo_b].to_translation()
    J = P[end_b].to_translation()
    Jt = J + delta
    l1, l2 = (K - H).length, (J - K).length
    pole = rest_pole(H, K, J)
    K2, ok = two_bone(H, Jt, l1, l2, pole)
    R1 = (K - H).rotation_difference(K2 - H).to_matrix().to_4x4()
    D1 = Matrix.Translation(H) @ R1 @ Matrix.Translation(-H)
    J1 = D1 @ J
    R2 = (J1 - K2).rotation_difference(Jt - K2).to_matrix().to_4x4()
    D2 = Matrix.Translation(K2) @ R2 @ Matrix.Translation(-K2)
    P[up_b] = D1 @ P[up_b]
    P[lo_b] = D2 @ D1 @ P[lo_b]
    reached = D2 @ J1
    P[end_b] = Matrix.Translation(reached - J) @ P[end_b]
    return ok


def write_keys(act, arm, frames, tracks):
    """Replace the listed bones' transform channels of act's OBJECT slot with per-frame linear keys."""
    slot = next(s for s in act.slots if s.target_id_type == "OBJECT")
    bag = mc.channelbag(act, slot)
    for b in tracks:
        for fc in [fc for fc in bag.fcurves if fc.data_path.startswith(f'pose.bones["{b}"].')
                   and fc.data_path.split(".")[-1] in ("location", "rotation_quaternion", "rotation_euler", "scale")]:
            bag.fcurves.remove(fc)
    nf = len(frames)
    for b, seq in tracks.items():
        q = np.array([[r.w, r.x, r.y, r.z] for _l, r, _s in seq])
        for i in range(1, nf):
            if np.dot(q[i], q[i - 1]) < 0:
                q[i] = -q[i]
        for prop, vals in (("location", np.array([list(l) for l, _r, _s in seq])), ("rotation_quaternion", q),
                           ("scale", np.array([list(s) for _l, _r, s in seq]))):
            for i in range(vals.shape[1]):
                fc = bag.fcurves.new(f'pose.bones["{b}"].{prop}', index=i, group_name=b)
                fc.keyframe_points.add(nf)
                co = np.empty(nf * 2)
                co[0::2] = frames
                co[1::2] = vals[:, i]
                fc.keyframe_points.foreach_set("co", co)
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
                fc.update()
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"


def floor_contact(st, names):
    """Paws meant to be down sit on the floor. Per clip and paw, the paw's lowest sole vertex (natural coat) is
    measured on every key frame; a paw is down where it is within the clip kind's bandMm of its own lowest point in
    the clip (below maxDownMm, and moving less than stillMmPerFrame across the floor where the rule says so), or
    below the floor by more than toleranceMm. The offset that puts it on the floor (z = 0) on those frames is spread linearly over
    the frames between (round the loop for a cyclic clip). The median offset becomes a constant lift of the root
    when larger than rootLiftMinMm; each leg then takes its remaining offset by two-bone IK on its chain (the end
    bone keeps its world orientation), written back as FK keys on every key frame; twice, then measured again."""
    ccfg = st.plan["contact"]
    arm, coat = st.arm, st.final[st.body]["object"]
    yaw = mc.bake_yaw(mc.dog_entry(mc.load_config(), st.dog))
    for owner in [arm] + [m["object"].data.shape_keys for m in st.final.values()]:
        if owner is not None and owner.animation_data:
            owner.animation_data.action = None
    mc.clear_pose(arm)
    for m in st.final.values():
        m["object"].hide_viewport = m["object"] is not coat
        m["legacy"].hide_viewport = True
    bpy.context.view_layer.update()
    rest_pts = T["world_coords"](coat)
    soles = rt.sole_sets(rest_pts, yaw)
    # Each sole set belongs to the chain whose end joint is nearest its centroid at rest.
    ends = {tuple(c): (arm.matrix_world @ arm.data.bones[c[2]].head_local) for c in ccfg["chains"]}
    sole_chain = {k: list(min(ends, key=lambda c: (ends[c] - Vector(rest_pts[idx].mean(axis=0))).length))
                  for k, idx in soles.items()}
    out = {"rule": floor_contact.__doc__, "soleChains": sole_chain,
           "restSoleLowestMm": {k: round(float(rest_pts[idx, 2].min()) * 1000, 3) for k, idx in soles.items()},
           "clips": {}}
    for name in names:
        act = bpy.data.actions[name]
        mc.assign_action(arm, act)
        frames = action_frames(act)
        cyc = is_cyclic(act)
        z = {k: [] for k in soles}
        cent = {k: [] for k in soles}
        low_before = []
        for f in frames:
            set_frame(f)
            pts = T["world_coords"](coat)
            for k, idx in soles.items():
                z[k].append(float(pts[idx, 2].min()))
                cent[k].append(pts[idx].mean(axis=0))
            low_before.append(float(pts[:, 2].min()))
        kind = "library" if act.get("r2_kind") not in ("carried", "authored") else act["r2_kind"]
        rule = ccfg["rules"][kind]
        band = rule["bandMm"] / 1000.0
        contact = {}
        target = {}
        for k in soles:
            zk = np.array(z[k])
            down = zk < zk.min() + band
            if rule.get("maxDownMm") is not None:
                down &= zk < rule["maxDownMm"] / 1000.0
            if rule.get("stillMmPerFrame") is not None:
                c = np.array(cent[k])
                nxt = np.roll(c, -1, axis=0) if cyc else np.vstack([c[1:], c[-1:]])
                prv = np.roll(c, 1, axis=0) if cyc else np.vstack([c[:1], c[:-1]])
                speed = np.maximum(np.linalg.norm((nxt - c)[:, :2], axis=1), np.linalg.norm((c - prv)[:, :2], axis=1))
                down &= speed < rule["stillMmPerFrame"] / 1000.0
            down |= zk < -ccfg["toleranceMm"] / 1000.0
            contact[k] = down
            target[k] = spread(-zk, contact[k], cyc)
        all_d = np.concatenate([-np.array(z[k])[contact[k]] for k in soles]) if any(c.any() for c in contact.values()) else np.zeros(1)
        lift = float(np.median(all_d))
        if abs(lift) < ccfg["rootLiftMinMm"] / 1000.0:
            lift = 0.0
        first_lift = lift
        resid = {k: target[k] - lift for k in soles}
        moved = sorted({b for k in soles if np.abs(resid[k]).max() > ccfg["ikMinMm"] / 1000.0 for b in sole_chain[k]})
        if lift or moved:
            for _sweep in range(2):
                tracks = {b: [] for b in ([ccfg["root"]] if lift else []) + moved}
                reach_ok = True
                for i, f in enumerate(frames):
                    set_frame(f)
                    P = posed_world(arm)
                    if lift:
                        shift = Matrix.Translation((0.0, 0.0, lift))
                        P = {b: shift @ M for b, M in P.items()}
                    for k in soles:
                        if sole_chain[k][0] in moved and abs(resid[k][i]) > 1e-6:
                            reach_ok &= chain_ik(P, sole_chain[k], Vector((0.0, 0.0, resid[k][i])))
                    for b in tracks:
                        tracks[b].append(local_basis(arm, b, P).decompose())
                write_keys(act, arm, frames, tracks)
                mc.assign_action(arm, act)
                # Second sweep: only what is left (the sole does not move exactly with the joint).
                zz = {k: [] for k in soles}
                for f in frames:
                    set_frame(f)
                    h, _low = sole_heights(coat, soles)
                    for k in soles:
                        zz[k].append(h[k])
                lift = 0.0
                resid = {k: spread(-np.array(zz[k]), contact[k], cyc) for k in soles}
                moved = sorted({b for k in soles if np.abs(resid[k]).max() > ccfg["ikMinMm"] / 1000.0 for b in sole_chain[k]})
                if not moved:
                    break
        za = {k: [] for k in soles}
        low_after = []
        for f in frames:
            set_frame(f)
            h, low = sole_heights(coat, soles)
            for k in soles:
                za[k].append(h[k])
            low_after.append(low)
        rec = {"frames": len(frames), "cyclic": cyc, "kind": kind, "rule": rule, "rootLiftMm": round(first_lift * 1000, 2), "paws": {}}
        for k in soles:
            c = contact[k]
            b4, af = np.array(z[k]) * 1000, np.array(za[k]) * 1000
            rec["paws"][k] = {"downFrames": int(c.sum()),
                              "beforeMm": [round(float(b4[c].min()), 2), round(float(b4[c].max()), 2)] if c.any() else None,
                              "afterMm": [round(float(af[c].min()), 2), round(float(af[c].max()), 2)] if c.any() else None,
                              "lowestInAirAfterMm": round(float(af[~c].min()), 2) if (~c).any() else None}
        worst = max((max(abs(v["afterMm"][0]), abs(v["afterMm"][1])) for v in rec["paws"].values() if v["afterMm"]), default=0.0)
        rec["worstDownPawOffFloorMm"] = round(worst, 2)
        rec["lowestVertexMm"] = {"before": round(min(low_before) * 1000, 2), "after": round(min(low_after) * 1000, 2)}
        rec["withinTolerance"] = worst <= ccfg["toleranceMm"]
        out["clips"][name] = rec
        log(f"contact {name}: worst down paw {worst:.2f} mm, lowest vertex {rec['lowestVertexMm']}, "
            f"paws {[(k, v['beforeMm'], v['afterMm']) for k, v in rec['paws'].items()]}")
    for m in st.final.values():
        m["object"].hide_viewport = False
    return out


# --- Phase export ------------------------------------------------------------------------------------

def export_round2(st, dog_cfg, src_path, report):
    """Drop the source rig, its meshes and clips and every action not kept, export, graft the approved mesh data
    back (graft-glb.mjs), decode-compare against the source (compare-glb.mjs), save the blend and replay every
    action of the file against it (verify_glb_scene.py)."""
    plan, arm = st.plan, st.arm
    outs = {k: mc.repo_path(v) for k, v in plan["outputs"].items()}
    report["restBeforeExport"] = rest_check(st)
    keep = {a.name for a in bpy.data.actions
            if a.get("r2_kind") in ("carried", "authored") or a.name in plan["library"]["keep"]}
    dropped = sorted(a.name for a in bpy.data.actions if a.name not in keep and not a.get(LEGACY_TAG))
    for a in list(bpy.data.actions):
        if a.name not in keep:
            bpy.data.actions.remove(a)
    for m in st.final.values():
        bpy.data.objects.remove(m["legacy"], do_unlink=True)
        m["object"].hide_viewport = False
    bpy.data.objects.remove(st.legacy_arm, do_unlink=True)
    for a in bpy.data.actions:
        for slot in a.slots:
            if slot.target_id_type == "OBJECT":
                slot.name_display = arm.name
    socket = (st.tcfg.get("carrySocket") or {}).get("node")
    objs = [arm] + [m["object"] for m in st.final.values()] + ([bpy.data.objects[socket]] if socket else [])
    tmp = tempfile.mkdtemp(prefix="round2_export_")
    exported = os.path.join(tmp, "blender-export.glb")
    T["export_combined"](exported, objs, arm)
    report["graft"] = T["node_json"]("graft-glb.mjs", src_path, exported, outs["glb"])
    cmp_path = os.path.join(tmp, "compare.json")
    T["node_json"]("compare-glb.mjs", src_path, outs["glb"], "--node", socket or "", "--out", cmp_path, allow_fail=True)
    report["decodeCompare"] = mc.read_json(cmp_path)
    bpy.context.preferences.filepaths.save_version = 0   # no .blend1 beside the output
    bpy.ops.wm.save_as_mainfile(filepath=outs["blend"], compress=True, copy=True)
    res = subprocess.run([bpy.app.binary_path, "--background", "--factory-startup", "--python",
                          os.path.join(HERE, "verify_glb_scene.py"), "--", st.dog, "--blend", outs["blend"],
                          "--glb", outs["glb"], "--out", outs["verify"]], capture_output=True, text=True)
    if res.returncode != 0 or not os.path.exists(outs["verify"]):
        raise SystemExit(f"verify_glb_scene.py stopped: {res.stderr[-2000:]}")
    ver = mc.read_json(outs["verify"])
    report["roundTrip"] = {"report": mc.repo_rel(outs["verify"]), "restMaxMm": ver["restMaxMm"], "worstMm": ver["worstMm"],
                           "actionsChecked": len(ver["actions"])}
    report["bones"] = [{"name": b.name, "parent": b.parent.name if b.parent else None,
                        "headGltf": mc.rounded(mc.to_gltf(arm.matrix_world @ b.head_local), 6)} for b in arm.data.bones]
    report["actionsKept"] = sorted(keep)
    report["actionsDropped"] = dropped
    report["outputs"] = {k: {"path": mc.repo_rel(p), "bytes": os.path.getsize(p),
                             "sha256": mc.sha256_file(p) if k == "glb" else None}
                         for k, p in outs.items() if os.path.exists(p)}
    log(f"export: decode-compare differences {report['decodeCompare'].get('fails')}, round trip worst {ver['worstMm']} mm "
        f"over {len(ver['actions'])} actions")
    shutil.rmtree(tmp, ignore_errors=True)


# --- Main ------------------------------------------------------------------------------------------

def save(path):
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True, copy=True)
    log(f"saved {path}")


def main():
    args = mc.parse_args(["dog"], {"plan": None, "work": None, "from_blend": None, "stop_after": None,
                                   "only_clips": None, "config": mc.DEFAULT_CONFIG})
    if not args.plan or not args.work:
        raise SystemExit("--plan and --work are required")
    plan = mc.read_json(mc.repo_path(args.plan) if not os.path.isabs(args.plan) else args.plan)
    cfg = mc.load_config(args.config)
    dog = mc.dog_entry(cfg, args.dog)
    tcfg = dog["transfer"]
    work = os.path.abspath(args.work)
    os.makedirs(work, exist_ok=True)
    src = mc.repo_path(dog["source"]["path"]) if not os.path.isabs(dog["source"]["path"]) else dog["source"]["path"]
    if mc.sha256_file(src) != dog["source"]["sha256"]:
        raise SystemExit("source hash differs from dogs.json")
    report_path = os.path.join(work, "round2-report.json")
    report = mc.read_json(report_path) if (args.from_blend and os.path.exists(report_path)) else {
        "schemaVersion": 1, "dog": args.dog, "date": datetime.date.today().isoformat(),
        "blender": bpy.app.version_string, "fps": FPS}
    start = 0
    if args.from_blend:
        bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.from_blend))
        start = PHASES.index(os.path.basename(args.from_blend).split("round2-")[1].split(".")[0]) + 1
    stop = PHASES.index(args.stop_after) if args.stop_after else len(PHASES) - 1

    if start <= 0 <= stop:
        gltf = mc.read_glb_json(src)
        load_base(mc.repo_path(plan["base"]), src, gltf, tcfg)
        st = State(args.dog, tcfg, plan)
        report["restBefore"] = rest_check(st)
        moved, placed = graft_bones(st.arm, st.legacy_arm, plan["graft"]["bones"])
        report["boneGraft"] = {"bones": plan["graft"]["bones"], "existingBoneRestChangeMax": moved,
                           "placementErrorMax": placed}
        log(f"graft: existing rest change {moved:.2e}, placement {max(placed.values()):.2e}")
        report["weights"] = repair_weights(st)
        report["restAfterRig"] = rest_check(st)
        log(f"rest check after rig: {report['restAfterRig']}")
        save(os.path.join(work, "round2-rig.blend"))
        mc.write_json(report_path, report)
    st = State(args.dog, tcfg, plan)
    if start <= 1 <= stop:
        clips = args.only_clips.split(",") if args.only_clips else plan["carry"]["clips"]
        out = carry_clips(st, dog, clips)
        report.setdefault("carry", {})["summary"] = out["summary"]
        report["carry"].setdefault("actions", {}).update({a["name"]: a for a in out["actions"]})
        mc.write_json(report_path, report)
        save(os.path.join(work, "round2-carry.blend"))
    if start <= 2 <= stop:
        only = args.only_clips.split(",") if (args.only_clips and start == 2) else None
        report.setdefault("authored", {}).update(author_clips(st, dog, only))
        mc.write_json(report_path, report)
        save(os.path.join(work, "round2-author.blend"))
    if start <= 3 <= stop:
        lib = st.plan["library"]
        for name in lib.get("heldBack", {}):
            if bpy.data.actions.get(name) is not None:
                bpy.data.actions.remove(bpy.data.actions[name])
        names = sorted(a.name for a in bpy.data.actions
                       if a.get("r2_kind") in ("carried", "authored") or a.name in lib["keep"])
        if args.only_clips and start == 3:
            names = [n for n in names if n in args.only_clips.split(",")]
        report["contact"] = floor_contact(st, names)
        mc.write_json(report_path, report)
        save(os.path.join(work, "round2-contact.blend"))
    if start <= 4 <= stop:
        export_round2(st, dog, src, report)
        mc.write_json(report_path, report)
        mc.write_json(mc.repo_path(plan["outputs"]["summary"]), report)
    mc.write_json(report_path, report)


main()
