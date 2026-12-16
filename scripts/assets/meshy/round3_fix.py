"""Fix pass after a round-3 review: runs a round-3 steps file (round3_clips.py) on its scene, leaving out the base steps
the fix file names, then the fix file's own steps, then exports, grafts, decode-compares and round-trips exactly as
round3_clips.py does. Clips no step names are left as round 3 made them.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/round3_fix.py -- <dog-id>
      --steps assets-source/meshy/<dog-id>/<fix steps>.json --work <dir> [--config <dogs.json copy>]
      [--from-scene <blend>] [--no-export [--save-blend]]
  --from-scene starts from a scene the base steps already ran on (a quick iteration): only the fix steps run.

The fix steps JSON:
  base            the round-3 steps file (its plan, scene, padBones, heelBones, loops and authored file are used)
  authored        optional: another authored key-pose file for the base "author" step
  dropBaseSteps   {"<index>": "why"}: base steps left out (indices into the base file's steps)
  steps           run after the base steps; every round3_clips.py op, and:
    (an op that names no clip, such as reweight, takes a "name" label for the step log)
    plant     {"clip", "legs", "frames": [a, b], "bandMm", "easeFrames"}: paws held on the floor over a frame range (the
              hock or wrist joint moved up or down, the paw rigid, the bend plane kept), eased out either side
    untwist   {"clip", "bones", "frames"}: each bone's direction kept, its spin about its own length carried from frame
              to frame by the smallest turn, the leftover roll spread over the range (first and last frames unchanged)
    smooth    {"clip", "bones", "frames": [a, b], "sigmaFrames"}: those bones' keys smoothed inside the range
    splice    {"name", "parts": [{"clip", "from", "to"}], "blend"}: a clip made of frame ranges of others
    reweight  {"mesh", "from": [bones], "to": {bone: share} or {} (the vertex's other bones, less any "notTo" name
              prefixes, in proportion), "behind": {"bone", "fullMm", "noneMm"}}: skin weight moved
              from the "from" bones to the "to" bones on vertices that lie behind a bone's joint (rest pose, along the
              model's forward axis): all of it at fullMm behind the joint or more, none at noneMm or less, eased between.
              For coat over the shoulders that followed the head down when the neck reached for the floor.
    smoothWeights {"groups", "box": {"fwd", "up", "right": [minMm, maxMm]}, "factor", "repeat"}: skin weights of those
              groups smoothed along the coat's edges inside the box
    reach     {"clip", "ref", "regionBones", "bottomMm", "restClip", "neck": {bone: share}, "head", "headFollow",
              "unpivot": [bones], "dip": {...}}: per frame the lowest point of the head (coat vertices following
              regionBones) brought to a height on the ref clip's dip profile: rest height where the ref clip's head
              is at the rest clip's height, bottomMm at the ref clip's deepest frame. The neck bones turn about their
              own joints (any joint offset left by an earlier pass on the "unpivot" bones is cleared first), the head
              keeps its turn in the world and tips down by headFollow of the neck's turn. "dip": {"bones": {bone:
              share}, "maxDeg", "share"} also pitches those bones nose down by up to maxDeg at the deepest frame
              (share of the remaining reach), with the front legs re-planted (soft straight limit and cap as stance3).
    replant   {"clip", "ref", "legs", "frames": [a, b]}: each leg's hock (or wrist) joint and the bones below it put
              back where the ref clip has them, the two bones above re-solved in their present bend plane (smooth
              upper-leg turns from a declick, paw placement from the authored clip).
    match     {"clip", "start": {"clip", "frame", "frames"}, "end": {...}}: like seam, but the window ends on the
              other clip's frame exactly (no blend left at the seam frame), for a transition that must start or end
              on the held pose.
Writes <work>/combined.glb, combined.blend, combined.compare.json, combined.verify.json and round3.report.json.
Nothing in this file names a dog.
"""

import importlib.util
import json
import math
import os
import sys
import tempfile

import bpy

sys.dont_write_bytecode = True
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import meshy_common as mc  # noqa: E402
import motion_tools as mt  # noqa: E402
import motion_tools_r3 as m3  # noqa: E402

_spec = importlib.util.spec_from_file_location("round3_clips_lib", os.path.join(HERE, "round3_clips.py"))
R3 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(R3)


def log(msg):
    print(f"[round3-fix] {msg}", flush=True)


# --- Helpers -------------------------------------------------------------------------------------------

def _weights(ob, bones):
    """Summed skin weight of the named bones per vertex."""
    names = [g.name for g in ob.vertex_groups]
    w = np.zeros(len(ob.data.vertices))
    for v in ob.data.vertices:
        for g in v.groups:
            if names[g.group] in bones:
                w[v.index] += g.weight
    return w


class HeadRegion:
    """Coat vertices skinned to the head bones (their summed weight at least min_w), posed by linear blend skinning over
    those bones alone: a fast lowest point of the head while a solver searches."""

    def __init__(self, arm, coat, bones, min_w=0.9):
        names = [g.name for g in coat.vertex_groups]
        gi = {names.index(b): b for b in bones if b in names}
        mt.reset_basis(arm)
        mt.update()
        rest = mt.coords(coat)
        rows = []
        for v in coat.data.vertices:
            ws = {gi[g.group]: g.weight for g in v.groups if g.group in gi and g.weight > 0}
            tot = sum(ws.values())
            if tot >= min_w:
                rows.append((v.index, {b: w / tot for b, w in ws.items()}))
        self.idx = np.array([r[0] for r in rows])
        self.bones = [b for b in bones if b in names]
        self.w = np.array([[r[1].get(b, 0.0) for b in self.bones] for r in rows])
        P = np.c_[rest[self.idx], np.ones(len(self.idx))]
        self.local = {b: P @ np.array((arm.matrix_world @ arm.pose.bones[b].matrix).inverted()).T for b in self.bones}
        self.arm = arm

    def lowest(self):
        z = np.zeros(len(self.idx))
        for j, b in enumerate(self.bones):
            M = np.array(self.arm.matrix_world @ self.arm.pose.bones[b].matrix)
            z += self.w[:, j] * (self.local[b] @ M[2])
        return float(z.min())


def _pose(arm, order, mats, i):
    for n in order:
        arm.pose.bones[n].matrix_basis = mats[n][i]
    mt.update()


# --- Steps ---------------------------------------------------------------------------------------------

def step_reweight(ctx, s):
    arm, fr = ctx["arm"], ctx["fr"]
    ob = bpy.data.objects[s["mesh"]] if s.get("mesh") else ctx["coat"]
    names = [g.name for g in ob.vertex_groups]
    for b in list(s["to"]):
        if b not in names:
            ob.vertex_groups.new(name=b)
    names = [g.name for g in ob.vertex_groups]
    src = {names.index(b) for b in s["from"] if b in names}
    to = {names.index(b): w for b, w in s["to"].items()}
    tot = sum(to.values()) or 1.0
    skip = {i for i, n in enumerate(names) if s.get("notTo") and n.startswith(tuple(s["notTo"]))}
    bh = s["behind"]
    joint = (arm.matrix_world @ arm.data.bones[bh["bone"]].head_local)
    full, none = bh["fullMm"] / 1000.0, bh["noneMm"] / 1000.0
    mw = ob.matrix_world
    moved_v, moved_w = 0, 0.0
    for v in ob.data.vertices:
        p = mw @ v.co
        behind = (joint - p).dot(fr.fwd)
        if behind <= none:
            continue
        k = m3.smoothstep((behind - none) / max(full - none, 1e-6))
        if k <= 0:
            continue
        have = {g.group: g for g in v.groups}
        rest_w = {gi: g for gi, g in have.items() if gi not in src and g.weight > 0 and gi not in skip}
        rt = sum(g.weight for g in rest_w.values())
        if not to and rt <= 1e-6:
            continue        # nothing else to carry it: left as it is
        take = 0.0
        for g in v.groups:
            if g.group in src and g.weight > 0:
                d = g.weight * k
                g.weight -= d
                take += d
        if take <= 0:
            continue
        if not to:
            # no target bones: the weight goes to the vertex's other bones in proportion (they keep their balance)
            for g in rest_w.values():
                g.weight += take * g.weight / rt
            moved_v += 1
            moved_w += take
            continue
        for gi, share in to.items():
            add = take * share / tot
            if gi in have:
                have[gi].weight += add
            else:
                ob.vertex_groups[gi].add([v.index], add, "ADD")
        moved_v += 1
        moved_w += take
    ctx["report"].setdefault("reweight", []).append({k: v for k, v in s.items() if k != "op"} |
                                                    {"verticesChanged": moved_v, "weightMoved": round(moved_w, 2)})
    log(f"reweight {ob.name}: {moved_v} vertices, {moved_w:.1f} weight moved from {s['from']} to {s['to']}")


def _region_low(arm, region, act, frames):
    from meshy_common import assign_action
    assign_action(arm, act)
    out = []
    for f in frames:
        mt.frame_set(f)
        out.append(region.lowest())
    return out


def step_reach(ctx, s):
    arm, fr, plan = ctx["arm"], ctx["fr"], ctx["plan"]
    act = bpy.data.actions[s["clip"]]
    name = act.name
    frames = m3.all_frames(act)
    region = HeadRegion(arm, ctx["coat"], s["regionBones"], s.get("regionMinW", 0.9))
    rest_low = _region_low(arm, region, bpy.data.actions[s["restClip"]], [s.get("restFrame", 0)])[0]
    ref = bpy.data.actions[s["ref"]]
    ref_frames = [min(f, m3.clip_frames(ref)) for f in frames]
    ref_low = _region_low(arm, region, ref, ref_frames)
    ref_min = min(ref_low)
    bottom = s["bottomMm"] / 1000.0
    prof = [min(1.0, max(0.0, (rest_low - l) / max(rest_low - ref_min, 1e-6))) for l in ref_low]
    if s.get("profileEase"):
        prof = [m3.smoothstep(p) for p in prof]
    target = [rest_low + (bottom - rest_low) * p for p in prof]
    src = m3.sample_basis(arm, act, frames)
    mt.reset_basis(arm)
    mt.update()
    order = sorted([pb.name for pb in arm.pose.bones], key=lambda n: mt.depth(arm.pose.bones[n]))
    neck = s["neck"]
    head = s.get("head", "head")
    follow = s.get("headFollow", 0.0)
    unpivot = s.get("unpivot", [])
    dip = s.get("dip")
    rigs = {k: m3.LegRig3(arm, v, v["side"]) for k, v in plan["authorLegs"].items() if k.startswith("fore")}
    root = plan["rootBone"]
    mats = {pb.name: [] for pb in arm.pose.bones}
    rec = {"targetMm": [], "reachedMm": [], "neckDeg": [], "dipDeg": []}
    for i, _f in enumerate(frames):
        for n in unpivot:
            m = src[n][i]
            src[n][i] = m.to_quaternion().to_matrix().to_4x4()
        _pose(arm, order, src, i)
        dip_deg = 0.0
        if dip and prof[i] > 0:
            dip_deg = dip["maxDeg"] * prof[i]
            for b, share in dip["bones"].items():
                mt.rotate_about(arm, arm.pose.bones[b], fr.rot(-dip_deg * share, 0, 0), mt.head_w(arm, b))
            if rigs:
                p = dict(plan["authorDefaults"]["fore"])
                p.setdefault("rel", 0.0)
                p.setdefault("toe", 0.0)
                p["soft"] = dip.get("soft", 0.985)
                p["cap"] = dip.get("cap", 0.9965)
                for _r in range(3):
                    for rig in rigs.values():
                        rig.solve(arm, fr, p)
        base = {n: arm.pose.bones[n].matrix_basis.copy() for n in list(neck) + [head]}
        R0 = (arm.matrix_world @ arm.pose.bones[head].matrix).to_3x3().normalized()

        def low(a):
            for n, m in base.items():
                arm.pose.bones[n].matrix_basis = m
            mt.update()
            for n in sorted(neck, key=lambda x: mt.depth(arm.pose.bones[x])):
                mt.rotate_about(arm, arm.pose.bones[n], fr.rot(-a * neck[n], 0, 0), mt.head_w(arm, n))
            hb = arm.pose.bones[head]
            Rn = (arm.matrix_world @ hb.matrix).to_3x3().normalized()
            mt.rotate_about(arm, hb, R0 @ Rn.inverted(), mt.head_w(arm, head))
            if follow:
                mt.rotate_about(arm, hb, fr.rot(-a * follow, 0, 0), mt.head_w(arm, head))
            return region.lowest()

        lo_a, hi_a = s.get("minDeg", -60.0), s.get("maxDeg", 110.0)
        for _ in range(32):
            mid = 0.5 * (lo_a + hi_a)
            if low(mid) > target[i]:
                lo_a = mid
            else:
                hi_a = mid
        a = 0.5 * (lo_a + hi_a)
        z = low(a)
        rec["targetMm"].append(target[i] * 1000)
        rec["reachedMm"].append(z * 1000)
        rec["neckDeg"].append(a)
        rec["dipDeg"].append(dip_deg)
        for pb in arm.pose.bones:
            mats[pb.name].append(pb.matrix_basis.copy())
    mt.reset_basis(arm)
    m3.bake(arm, name, mats, frames)
    summ = {k: [round(float(min(v)), 1), round(float(max(v)), 1)] for k, v in rec.items()}
    summ["restMm"] = round(rest_low * 1000, 1)
    ctx["clip"](name)["reach"] = {"settings": {k: v for k, v in s.items() if k != "op"}, "ranges": summ}
    log(f"reach {name}: {summ}")


def step_replant(ctx, s):
    arm, plan = ctx["arm"], ctx["plan"]
    act = bpy.data.actions[s["clip"]]
    name = act.name
    frames = m3.all_frames(act)
    ref = bpy.data.actions[s["ref"]]
    a, b = s.get("frames", [frames[0], frames[-1]])
    legs = {k: plan["authorLegs"][k] for k in s["legs"]}
    below = {}
    for k, L in legs.items():
        pb = arm.pose.bones[L["meta"]]
        below[k] = [pb.name] + [c.name for c in pb.children_recursive]
    src = m3.sample_basis(arm, act, frames)
    rmats = m3.sample_basis(arm, ref, [min(f, m3.clip_frames(ref)) for f in frames])
    order = sorted([pb.name for pb in arm.pose.bones], key=lambda n: mt.depth(arm.pose.bones[n]))
    mats = {pb.name: [] for pb in arm.pose.bones}
    worst = {k: 0.0 for k in legs}
    for i, f in enumerate(frames):
        if a <= f <= b:
            # where the ref clip has the meta joint and the bones below it, in the world
            _pose(arm, order, rmats, i)
            want = {k: (mt.head_w(arm, L["meta"]).copy(),
                        (arm.matrix_world @ arm.pose.bones[L["meta"]].matrix).to_3x3().normalized())
                    for k, L in legs.items()}
            _pose(arm, order, src, i)
            for k, L in legs.items():
                K, R = want[k]
                short = mt.shift_meta(arm, L, K - mt.head_w(arm, L["meta"]))
                pm = arm.pose.bones[L["meta"]]
                pm.matrix = arm.matrix_world.inverted() @ (Matrix.Translation(mt.head_w(arm, L["meta"])) @ R.to_4x4())
                mt.update()
                for n in below[k][1:]:
                    arm.pose.bones[n].matrix_basis = rmats[n][i]
                mt.update()
                worst[k] = max(worst[k], short)
        else:
            _pose(arm, order, src, i)
        for pb in arm.pose.bones:
            mats[pb.name].append(pb.matrix_basis.copy())
    mt.reset_basis(arm)
    m3.bake(arm, name, mats, frames)
    ctx["clip"](name).setdefault("replant", []).append({"ref": s["ref"], "legs": s["legs"], "frames": [a, b],
                                                         "shortMm": {k: round(v * 1000, 2) for k, v in worst.items()}})
    log(f"replant {name} from {s['ref']}: frames {a}..{b}, short {worst}")


def step_match(ctx, s):
    arm = ctx["arm"]
    act = bpy.data.actions[s["clip"]]
    name = act.name
    frames = m3.all_frames(act)
    mats = m3.sample_basis(arm, act, frames)
    last = frames[-1]
    rec = {}
    for which in ("start", "end"):
        o = s.get(which)
        if not o:
            continue
        ref_act = bpy.data.actions[o["clip"]]
        rf = o.get("frame", 0)
        if rf == "end":
            rf = m3.clip_frames(ref_act)
        ref = {n: v[0] for n, v in m3.sample_basis(arm, ref_act, [rf]).items()}
        k = int(o["frames"])
        start_delta = {}
        for n in mats:
            f0 = 0 if which == "start" else last
            # the difference at the seam frame, faded out over the window (the clip's own motion kept)
            start_delta[n] = (ref[n], mats[n][f0])
        for i in range(k + 1):
            f = i if which == "start" else last - i
            w = m3.smoothstep(i / k)
            for n in mats:
                r, c0 = start_delta[n]
                cur = mats[n][f]
                # cur moved by (r relative to c0), faded: at the seam the ref exactly, at the window edge the clip
                off = r @ c0.inverted()
                moved = off @ cur
                mats[n][f] = m3.mat_lerp(moved, cur, w)
        rec[which] = {"clip": ref_act.name, "frame": rf, "frames": k}
    m3.bake(arm, name, mats, frames)
    ctx["clip"](name).setdefault("match", []).append(rec)
    log(f"match {name}: {rec}")


def step_plant(ctx, s):
    """Paws held on the floor over a frame range: each named leg's hock (or wrist) joint moved up or down, the paw below
    it kept rigid and the two bones above re-solved in their own bend plane, until the paw's lowest skin point is in
    the band; the correction eases out over "easeFrames" either side of the range."""
    arm, coat, plan = ctx["arm"], ctx["coat"], ctx["plan"]
    act = bpy.data.actions[s["clip"]]
    name = act.name
    times = mt.key_times(act)
    a, b = s.get("frames", [times[0], times[-1]])
    lo, hi = [x / 1000.0 for x in s.get("bandMm", [0.0, 2.0])]
    ease = float(s.get("easeFrames", 3))
    sets = {k: ctx["pads"][k] for k in s["legs"]}
    legs = {k: plan["authorLegs"][k] for k in s["legs"]}
    rec = {}
    for _round in range(int(s.get("rounds", 4))):
        mc.assign_action(arm, act)
        h, _body = mt.measure(coat, sets, times)
        resid = {}
        worst = 0.0
        for k in sets:
            d = np.zeros(len(times))
            for i, t in enumerate(times):
                if a <= t <= b:
                    d[i] = float(np.clip(h[k][i], lo, hi) - h[k][i])
            for i, t in enumerate(times):
                if t < a and a - t < ease:
                    j = times.index(a) if a in times else 0
                    d[i] = d[j] * m3.smoothstep(1.0 - (a - t) / ease)
                elif t > b and t - b < ease:
                    j = times.index(b) if b in times else len(times) - 1
                    d[i] = d[j] * m3.smoothstep(1.0 - (t - b) / ease)
            resid[k] = d
            worst = max(worst, float(np.abs(d).max()))
        if worst < 0.3e-3:
            break
        mt.pin_legs(arm, act, legs, times, resid)
    mc.assign_action(arm, act)
    h, _body = mt.measure(coat, sets, times)
    for k in sets:
        inside = [h[k][i] for i, t in enumerate(times) if a <= t <= b]
        rec[k] = [round(float(min(inside)) * 1000, 1), round(float(max(inside)) * 1000, 1)]
    ctx["clip"](name).setdefault("plant", []).append({"legs": s["legs"], "frames": [a, b], "bandMm": s.get("bandMm", [0, 2]),
                                                       "padLowestMm": rec})
    log(f"plant {name}: frames {a}..{b}, pad lowest {rec}")


def step_untwist(ctx, s):
    """Each named bone keeps its direction on every frame, but its roll about its own length is carried from frame to
    frame by the smallest turn (no spin of its own); whatever roll that leaves at the range's end against the clip is
    spread evenly over the range, so the first and last frames are unchanged. A bone aimed by a two-bone solve from
    the rest pose spins quickly when it points nearly opposite its rest direction; this takes that spin out. Bones
    below keep their place in the world."""
    arm = ctx["arm"]
    act = bpy.data.actions[s["clip"]]
    name = act.name
    frames = m3.all_frames(act)
    a, b = s.get("frames", [frames[0], frames[-1]])
    order = sorted([pb.name for pb in arm.pose.bones], key=lambda n: mt.depth(arm.pose.bones[n]))
    mats = m3.sample_basis(arm, act, frames)
    bones = sorted(s["bones"], key=lambda n: mt.depth(arm.pose.bones[n]))
    W = arm.matrix_world
    rec = {}
    for bn in bones:
        world = {}
        _pose(arm, order, mats, 0)
        kids = [c.name for c in arm.pose.bones[bn].children]
        for i in range(len(frames)):
            _pose(arm, order, mats, i)
            world[i] = {n: (W @ arm.pose.bones[n].matrix).copy() for n in [bn] + kids}
        R = [world[i][bn].to_3x3().normalized() for i in range(len(frames))]
        T = [None] * len(frames)
        ia, ib = frames.index(a), frames.index(b)
        T[ia] = R[ia].copy()
        for i in range(ia + 1, ib + 1):
            q = T[i - 1].col[1].rotation_difference(R[i].col[1])
            T[i] = (q.to_matrix() @ T[i - 1]).normalized()
        y = R[ib].col[1]
        x0, x1 = T[ib].col[0], R[ib].col[0]
        phi = math.atan2(x0.cross(x1).dot(y), x0.dot(x1))
        worst = 0.0
        for i in range(ia, ib + 1):
            u = (i - ia) / max(ib - ia, 1)
            Ti = (Matrix.Rotation(phi * u, 3, R[i].col[1]) @ T[i]).normalized()
            if i > ia:
                worst = max(worst, math.degrees((Ti @ Tprev.inverted()).to_quaternion().angle))
            Tprev = Ti
            _pose(arm, order, mats, i)
            pb = arm.pose.bones[bn]
            head = world[i][bn].to_translation()
            pb.matrix = W.inverted() @ (Matrix.Translation(head) @ Ti.to_4x4())
            mt.update()
            for k in kids:
                arm.pose.bones[k].matrix = W.inverted() @ world[i][k]
                mt.update()
            for n in [bn] + kids:
                mats[n][i] = arm.pose.bones[n].matrix_basis.copy()
        rec[bn] = {"spreadDeg": round(math.degrees(phi), 1), "largestTurnDeg": round(worst, 1)}
    mt.reset_basis(arm)
    m3.bake(arm, name, mats, frames)
    ctx["clip"](name).setdefault("untwist", []).append({"frames": [a, b], "bones": rec})
    log(f"untwist {name}: {rec}")


def step_splice(ctx, s):
    """A clip made of frame ranges of other clips, one after another (a range from a later to an earlier frame plays
    backwards); at each join the outgoing part's last "blend" frames ease into the next part's first frame."""
    arm = ctx["arm"]
    parts = []
    for p in s["parts"]:
        src = bpy.data.actions[p["clip"]]
        a, b = int(p["from"]), int(p["to"])
        fr = list(range(a, b + 1)) if b >= a else list(range(a, b - 1, -1))
        parts.append((p, m3.sample_basis(arm, src, fr), len(fr)))
    k = int(s.get("blend", 4))
    names = list(parts[0][1])
    out = {n: list(parts[0][1][n]) for n in names}
    for p, m, n_ in parts[1:]:
        L = len(out[names[0]])
        for n in names:
            last, first = out[n][L - 1], m[n][0]
            D = first @ last.inverted()
            for i in range(1, k + 1):
                j = L - 1 - k + i
                if j < 0:
                    continue
                w = m3.smoothstep(i / k)
                out[n][j] = m3.mat_lerp(out[n][j], D @ out[n][j], w)
            out[n] = out[n][:L - 1] + list(m[n])
    m3.bake(arm, s["name"], out)
    ctx["clip"](s["name"])["splice"] = {"parts": s["parts"], "blend": k}
    log(f"splice {s['name']}: {len(out[names[0]])} frames from {[(p['clip'], p['from'], p['to']) for p in s['parts']]}")


def step_smooth(ctx, s):
    """The named bones' keys (turn and offset) smoothed over a frame range with a Gaussian of sigmaFrames, the range's
    first and last frames held (a one-frame dip where a leg's reach pulled the body down)."""
    arm = ctx["arm"]
    act = bpy.data.actions[s["clip"]]
    name = act.name
    frames = m3.all_frames(act)
    a, b = s["frames"]
    sig = float(s.get("sigmaFrames", 1.5))
    mats = m3.sample_basis(arm, act, frames)
    for n in s["bones"]:
        src = mats[n]
        qs = m3.continuous([m.to_quaternion() for m in src])
        ts = [m.to_translation() for m in src]
        out = list(src)
        for i in range(a + 1, b):
            acc_q = np.zeros(4)
            acc_t = Vector()
            tot = 0.0
            for j in range(max(a, i - int(3 * sig) - 1), min(b, i + int(3 * sig) + 1) + 1):
                w = math.exp(-0.5 * ((j - i) / sig) ** 2)
                acc_q += w * np.array(qs[j])
                acc_t += ts[j] * w
                tot += w
            q = Vector(acc_q / tot).normalized()
            out[i] = Matrix.Translation(acc_t / tot) @ Quaternion(q).to_matrix().to_4x4()
        mats[n] = out
    m3.bake(arm, name, mats, frames)
    ctx["clip"](name).setdefault("smooth", []).append({k: v for k, v in s.items() if k not in ("op", "clip")})
    log(f"smooth {name}: {s['bones']} frames {a}..{b}")


def step_smooth_weights(ctx, s):
    """Skin weights of the named bones smoothed across the coat's edges (Blender's vertex group smooth) on the vertices
    in a box (rest pose, millimetres along the model's axes: "fwd", "up" as [min, max]), so a change in which bone
    a stretch of coat follows comes gradually."""
    fr = ctx["fr"]
    ob = bpy.data.objects[s["mesh"]] if s.get("mesh") else ctx["coat"]
    box = s.get("box", {})
    mw = ob.matrix_world
    sel = 0
    for v in ob.data.vertices:
        p = mw @ v.co
        ok = True
        for axis, vec in (("fwd", fr.fwd), ("up", fr.up), ("right", fr.right)):
            if axis in box:
                d = p.dot(vec) * 1000.0
                ok = ok and box[axis][0] <= d <= box[axis][1]
        v.select = ok
        sel += ok
    for f in ob.data.polygons:
        f.select = False
    for e in ob.data.edges:
        e.select = False
    view = bpy.context.view_layer
    for o in view.objects:
        o.select_set(o == ob)
    view.objects.active = ob
    for g in s["groups"]:
        if g not in ob.vertex_groups:
            ob.vertex_groups.new(name=g)
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
        ob.data.use_paint_mask_vertex = True
        for g in s["groups"]:
            ob.vertex_groups.active_index = ob.vertex_groups[g].index
            bpy.ops.object.vertex_group_smooth(group_select_mode="ACTIVE", factor=s.get("factor", 0.5),
                                               repeat=int(s.get("repeat", 10)), expand=0.0)
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="BONE_DEFORM", lock_active=False)
        ob.data.use_paint_mask_vertex = False
        bpy.ops.object.mode_set(mode="OBJECT")
    ctx["report"].setdefault("smoothWeights", []).append({k: v for k, v in s.items() if k != "op"} | {"vertices": sel})
    log(f"smoothWeights {ob.name}: {sel} vertices, groups {s['groups']}")


R3.STEPS.update({"smoothWeights": step_smooth_weights, "reweight": step_reweight, "reach": step_reach, "replant": step_replant, "match": step_match,
                 "plant": step_plant, "untwist": step_untwist, "splice": step_splice, "smooth": step_smooth})


# --- Main ----------------------------------------------------------------------------------------------

def merged_steps(fix_path, from_scene=None):
    fix = mc.read_json(mc.repo_path(fix_path))
    base = mc.read_json(mc.repo_path(fix["base"]))
    merged = dict(base)
    drop = {int(k) for k in fix.get("dropBaseSteps", {})}
    if fix.get("authored"):
        merged["authored"] = fix["authored"]
    if from_scene:
        merged["scene"] = os.path.abspath(from_scene)
        merged["steps"] = list(fix["steps"])
    else:
        merged["steps"] = [st for i, st in enumerate(base["steps"]) if i not in drop] + list(fix["steps"])
    fd, path = tempfile.mkstemp(prefix="round3_fix_", suffix=".json")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(merged, fh)
    return fix, path


def main():
    args = mc.parse_args(["dog"], {"steps": None, "work": None, "config": mc.DEFAULT_CONFIG, "from_scene": None,
                                   "no_export": False, "save_blend": False})
    work = os.path.abspath(args.work)
    os.makedirs(work, exist_ok=True)
    fix, path = merged_steps(args.steps, args.from_scene)
    ctx = R3.setup(args.dog, path, args.config)
    ctx["report"]["fixSteps"] = mc.repo_rel(mc.repo_path(args.steps))
    ctx["report"]["baseSteps"] = fix["base"]
    ctx["report"]["baseStepsLeftOut"] = fix.get("dropBaseSteps", {})
    if args.from_scene:
        ctx["report"]["fromScene"] = os.path.basename(args.from_scene)
    R3.run_steps(ctx, None)
    mc.write_json(os.path.join(work, "round3.report.json"), ctx["report"])
    if args.no_export:
        if args.save_blend:
            for act in bpy.data.actions:
                act.use_fake_user = True
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(work, "combined.blend"), compress=True, copy=True)
        return
    R3.export(ctx, args.dog, args.config, work)
    mc.write_json(os.path.join(work, "round3.report.json"), ctx["report"])


if __name__ == "__main__":
    main()
