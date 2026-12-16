"""Round 3 pass on a finished combined Meshy-rig scene: author motions with motion_tools_r3 (soft straight limits,
metatarsus yaw, toe curl, a clip frame as the base), repair carried clips (flipped keys, sliding paws, seams with
the idle, retiming, the coat under the floor, front legs straightened for eating and sniffing), then export, graft,
decode-compare and round-trip exactly as finish_clips.py does. Clips no step names are left as they were.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/round3_clips.py -- <dog-id>
      --steps assets-source/meshy/<dog-id>/<steps>.json --work <dir> [--config <dogs.json copy>]
      [--only <step index list, e.g. 0,1,4>] [--no-export [--save-blend]]

The steps JSON: plan, scene, padBones, heelBones, loops as for finish_clips.py, plus
  authored    the authored key poses (motion_tools_r3.author3 reads "motions" from it)
  steps       in order, each {"op": ...}; finish_clips.py's padsFlat, turnBones, overlay, stance and contact, and:
    author      {"clips": [names]}: author3 from the authored JSON (a motion may name "base": {"clip", "frame"})
    copy        {"name", "from"}: a new clip, an exact copy of another
    drop        {"clips": [names], "why": "..."}: remove clips that round 3 replaces
    declick     {"clip", "bones": [names] | "all", "exclude": [prefixes], "capDeg"}: flipped or snapping keys
                re-interpolated by the shortest path until no frame turns more than capDeg (local)
    damp        {"clip", "bones": {bone: {"scale", "lag"}}}: a swing calmed about its mean and delayed
    seam        {"clip", "start": {"from", "frame", "frames", "replace"}, "end": {"to", "frame", "frames", "replace"}}:
                the first (last) frames blended from (into) another clip's frame; with replace the clip's own
                motion there is dropped for an eased move between that frame and the clip's frame at the window edge
    bridge      {"clip", "from", "to", "bones" | "all", "exclude"}: the frames between two frames replaced by an eased
                shortest-path move from the one to the other (a run of tangled keys)
    retime      {"clip", "map": [[newFrame, oldFrame], ...]}: piecewise-linear time map from frame 0 to the end
    steps       {"clip", "legs", "range", "contactMm", "slideMm", "stepFrames", "liftMm", "leadFrames"}: a paw that slides
                while on the floor is held where it was set down and moved in short lifted steps
    bodyFloor   {"clip", "floorMm", "sigmaFrames", "clamp"}: the root lifted where the coat dips under the floor; with
                clamp also lowered where the whole body floats (a roll on the floor), so the lowest point follows the floor
    standTall   {"clip", "backPitchMinDeg", "soft", "cap", "neck": {bone: share}, "head", "jaw"}: per frame, the body turned nose up
                about the hips until the back tips no more than backPitchMinDeg, legs solved to their standing spots
                (soft straight limit, the root settled by any shortfall), and the neck turned so the jaw comes back to
                its height in the clip, the head keeping its own turn in the world
                "legs": false leaves the body and legs as they are and only turns the neck ("replantLegs" puts the paws back
                on their standing spots afterwards, for a neck share that includes the chest; "headFollow" tips the head
                down by that share of the neck's turn as well); "jawFrom" reads the jaw
                height to reach from another clip (the clip before a stance3 pass stood its body up)
    stance3     finish_clips.py's stance with soft straight limits ("soft") and a front-leg extension cap ("cap", share of
                full reach: 0.9965 keeps the elbow at its standing bend of about 170 degrees), for a stance whose front legs snap
    (standTall takes the same "cap"; the root settles by whatever the cap holds back, so the paws stay planted)
Writes <work>/combined.glb, combined.blend, combined.compare.json, combined.verify.json and round3.report.json.
Nothing in this file names a dog.
"""

import json
import math
import os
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
import motion_tools as mt  # noqa: E402
import motion_tools_r3 as m3  # noqa: E402

FPS = 30


def log(msg):
    print(f"[round3] {msg}", flush=True)


def module_without_main(name):
    path = os.path.join(HERE, name)
    with open(path, "r", encoding="utf-8") as fh:
        src = fh.read()
    src = src[:src.rfind("\nmain()")]
    ns = {"__name__": name.replace(".py", "_helpers"), "__file__": path}
    exec(compile(src, path, "exec"), ns)
    return ns


FC = module_without_main("finish_clips.py")


# --- Steps -----------------------------------------------------------------------------------------

def step_author(ctx, s):
    spec_all = mc.read_json(mc.repo_path(s.get("authored") or ctx["spec"]["authored"]))
    arm = ctx["arm"]
    mt.reset_basis(arm)
    rigs = {k: m3.LegRig3(arm, v, v["side"]) for k, v in ctx["plan"]["authorLegs"].items()}
    for name in s["clips"]:
        motion = spec_all["motions"][name]
        base = None
        if motion.get("base"):
            b = motion["base"]
            base = {n: v[0] for n, v in m3.sample_basis(arm, bpy.data.actions[b["clip"]], [b.get("frame", 0)]).items()}
        act, reach = m3.author3(arm, ctx["fr"], rigs, motion, ctx["plan"]["authorDefaults"], ctx["plan"]["rootBone"],
                                FPS, name, base)
        ctx["clip"](name)["authored"] = {"from": s.get("authored") or ctx["spec"]["authored"], "pawTargetShortMm": reach,
                                         "base": motion.get("base")}
        log(f"authored {name} ({motion['seconds']} s), paw targets short by {reach}")
    mt.reset_basis(arm)


def step_copy(ctx, s):
    src = bpy.data.actions[s["from"]]
    act = src.copy()
    if s["name"] in bpy.data.actions:
        bpy.data.actions.remove(bpy.data.actions[s["name"]])
    act.name = s["name"]
    act.use_fake_user = True
    ctx["clip"](s["name"])["derived"] = {"op": "copy", "from": s["from"]}


def step_drop(ctx, s):
    for n in s["clips"]:
        if n in bpy.data.actions:
            bpy.data.actions.remove(bpy.data.actions[n])
        ctx["dropped"][n] = s.get("why", "")
        ctx["report"]["clips"].pop(n, None)
        log(f"dropped {n}")


def _bones(ctx, s):
    arm = ctx["arm"]
    names = [pb.name for pb in arm.pose.bones] if s.get("bones", "all") == "all" else list(s["bones"])
    ex = tuple(s.get("exclude", []))
    return [n for n in names if not (ex and n.startswith(ex))]


def step_declick(ctx, s):
    arm = ctx["arm"]
    act = bpy.data.actions[s["clip"]]
    name = act.name
    frames = m3.all_frames(act)
    mats = m3.sample_basis(arm, act, frames)
    changed = {}
    for n in _bones(ctx, s):
        q, wins = m3.declick([m.to_quaternion() for m in mats[n]], s.get("capDeg", 12.0), s.get("maxPad", 12))
        if wins:
            changed[n] = wins
            mats[n] = [Matrix.Translation(m.to_translation()) @ qq.to_matrix().to_4x4() for m, qq in zip(mats[n], q)]
    m3.bake(arm, name, mats, frames)
    ctx["clip"](name).setdefault("declick", []).append({"capDeg": s.get("capDeg", 12.0), "windows": changed})
    log(f"declick {name}: {len(changed)} bones re-interpolated")


def step_damp(ctx, s):
    arm = ctx["arm"]
    act = bpy.data.actions[s["clip"]]
    name = act.name
    frames = m3.all_frames(act)
    mats = m3.sample_basis(arm, act, frames)
    for n, o in s["bones"].items():
        q = m3.damp([m.to_quaternion() for m in mats[n]], o.get("scale", 1.0), int(o.get("lag", 0)))
        mats[n] = [Matrix.Translation(m.to_translation()) @ qq.to_matrix().to_4x4() for m, qq in zip(mats[n], q)]
    m3.bake(arm, name, mats, frames)
    ctx["clip"](name).setdefault("damp", []).append(s["bones"])
    log(f"damp {name}: {sorted(s['bones'])}")


def step_seam(ctx, s):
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
        ref_act = bpy.data.actions[o.get("from") or o.get("to")]
        rf = o.get("frame", 0)
        if rf == "end":
            rf = m3.clip_frames(ref_act)
        ref = {n: v[0] for n, v in m3.sample_basis(arm, ref_act, [rf]).items()}
        k = int(o["frames"])
        for i in range(k + 1):
            f = i if which == "start" else last - i
            w = m3.smoothstep(i / k)          # 0 at the seam (the reference), 1 at the window edge (the clip)
            edge = k if which == "start" else last - k
            for n in mats:
                target = mats[n][edge] if o.get("replace") else mats[n][f]
                mats[n][f] = m3.mat_lerp(ref[n], target, w)
        rec[which] = {"clip": ref_act.name, "frame": rf, "frames": k, "replace": bool(o.get("replace"))}
    m3.bake(arm, name, mats, frames)
    ctx["clip"](name).setdefault("seam", []).append(rec)
    log(f"seam {name}: {rec}")


def step_bridge(ctx, s):
    """Frames strictly between two frames replaced by an eased shortest-path move from one to the other (a run of
    flipped or tangled keys), for the named bones (default all but the excluded ones)."""
    arm = ctx["arm"]
    act = bpy.data.actions[s["clip"]]
    name = act.name
    frames = m3.all_frames(act)
    mats = m3.sample_basis(arm, act, frames)
    a, b = int(s["from"]), int(s["to"])
    bones = _bones(ctx, s)
    for n in bones:
        for f in range(a + 1, b):
            mats[n][f] = m3.mat_lerp(mats[n][a], mats[n][b], m3.smoothstep((f - a) / (b - a)))
    m3.bake(arm, name, mats, frames)
    ctx["clip"](name).setdefault("bridge", []).append({"from": a, "to": b, "bones": len(bones)})
    log(f"bridge {name}: frames {a}..{b}, {len(bones)} bones")


def step_retime(ctx, s):
    arm = ctx["arm"]
    act = bpy.data.actions[s["clip"]]
    name = act.name
    mp = np.array(s["map"], dtype=float)
    new_len = int(round(mp[-1, 0]))
    old = [float(np.interp(f, mp[:, 0], mp[:, 1])) for f in range(new_len + 1)]
    before = round(m3.clip_frames(act) / FPS, 3)
    mats = m3.sample_basis(arm, act, old)
    m3.bake(arm, name, mats)
    ctx["clip"](name)["retime"] = {"map": s["map"], "secondsBefore": before}
    log(f"retime {name}: {len(old)} frames")


def step_body_floor(ctx, s):
    act = bpy.data.actions[s["clip"]]
    res = m3.body_floor_lift(ctx["arm"], ctx["coat"], act, ctx["plan"]["rootBone"], s.get("floorMm", 0.0) / 1000.0,
                             s.get("sigmaFrames", 1.5), act.name in ctx["loops"], clamp=s.get("clamp", False))
    lift, low = res[0], res[1]
    ctx["clip"](act.name)["bodyFloor"] = {"floorMm": s.get("floorMm", 0.0), "lowestBeforeMm": round(low * 1000, 1),
                                          "rootLiftMaxMm": round(lift * 1000, 1)}
    log(f"bodyFloor {act.name}: lowest {low * 1000:.1f} mm, root lifted up to {lift * 1000:.1f} mm")


def _meta_pos(arm, legs, k):
    return mt.head_w(arm, legs[k]["meta"]).copy()


def step_steps(ctx, s):
    """Hold a weight-bearing paw where it was set down; move it in short lifted steps when the body has moved on."""
    arm, coat = ctx["arm"], ctx["coat"]
    legs = ctx["plan"]["authorLegs"]
    act = bpy.data.actions[s["clip"]]
    frames = m3.all_frames(act)
    a, b = s.get("range", [frames[0], frames[-1]])
    contact = s.get("contactMm", 8.0) / 1000.0
    slide = s.get("slideMm", 30.0) / 1000.0
    k = int(s.get("stepFrames", 5))
    lift = s.get("liftMm", 18.0) / 1000.0
    lead = int(s.get("leadFrames", 3))
    mc.assign_action(arm, act)
    M = {leg: [] for leg in s["legs"]}
    H = {leg: [] for leg in s["legs"]}
    for f in frames:
        mt.frame_set(f)
        p = mt.coords(coat)
        for leg in s["legs"]:
            M[leg].append(_meta_pos(arm, legs, leg))
            H[leg].append(float(p[ctx["pads"][leg], 2].min()))
    want = {leg: [None] * len(frames) for leg in s["legs"]}
    plan_rec = {}
    for leg in s["legs"]:
        anchor = None
        f = a
        steps = []
        while f <= b:
            on = H[leg][f] <= contact
            if not on:
                anchor = None
                f += 1
                continue
            if anchor is None:
                anchor = M[leg][f].copy()
            dxy = Vector((M[leg][f].x - anchor.x, M[leg][f].y - anchor.y, 0.0))
            if dxy.length > slide and f + k <= b:
                tgt_f = min(b, f + k + lead)
                tgt = M[leg][tgt_f].copy()
                for i in range(k + 1):
                    u = i / k
                    w = m3.smoothstep(u)
                    p = anchor.lerp(tgt, w)
                    p.z = M[leg][f + i].z + lift * math.sin(math.pi * u)
                    want[leg][f + i] = p
                steps.append([f, f + k])
                anchor = tgt.copy()
                f += k + 1
                continue
            p = anchor.copy()
            p.z = M[leg][f].z
            want[leg][f] = p
            f += 1
        plan_rec[leg] = steps
    out = {n: [] for leg in s["legs"] for n in (legs[leg]["upper"], legs[leg]["lower"], legs[leg]["meta"])}
    short = {leg: 0.0 for leg in s["legs"]}
    for i, f in enumerate(frames):
        mt.frame_set(f)
        for leg in s["legs"]:
            w = want[leg][i]
            if w is not None:
                short[leg] = max(short[leg], mt.shift_meta(arm, legs[leg], w - _meta_pos(arm, legs, leg)))
            for n in (legs[leg]["upper"], legs[leg]["lower"], legs[leg]["meta"]):
                out[n].append(arm.pose.bones[n].matrix_basis.to_quaternion())
    mt.write_rotations(arm, act, out, frames)
    ctx["clip"](act.name).setdefault("steps", []).append({"legs": plan_rec, "shortMm": {k_: round(v * 1000, 1) for k_, v in short.items()},
                                                           "settings": {k_: v for k_, v in s.items() if k_ != "op"}})
    log(f"steps {act.name}: {plan_rec}, short {short}")


def _pitch(fr, v):
    return math.degrees(math.atan2(v.dot(fr.up), v.dot(fr.fwd)))


def _solve_legs(arm, fr, rigs, defaults, soft, root, settle=True, cap=0.0):
    pb = arm.pose.bones[root]
    total = 0.0
    for _round in range(5):
        short = 0.0
        for leg, rig in rigs.items():
            kind = "fore" if leg.startswith("fore") else "hind"
            p = dict(defaults[kind])
            p.setdefault("rel", 0.0)
            p.setdefault("toe", 0.0)
            p["soft"] = soft
            p["cap"] = cap if kind == "fore" else 0.0
            short = max(short, rig.solve(arm, fr, p))
        if short < 2e-4 or not settle:
            break
        inv = arm.matrix_world.inverted().to_3x3()
        pb.matrix = Matrix.Translation(inv @ Vector((0.0, 0.0, -short))) @ pb.matrix
        mt.update()
        total += short
    return total


def step_stand_tall(ctx, s):
    arm, fr, plan = ctx["arm"], ctx["fr"], ctx["plan"]
    act = bpy.data.actions[s["clip"]]
    frames = m3.all_frames(act)
    src = m3.sample_basis(arm, act, frames)
    mt.reset_basis(arm)
    mt.update()
    rigs = {k: m3.LegRig3(arm, v, v["side"]) for k, v in plan["authorLegs"].items()}
    root = plan["rootBone"]
    neck = s.get("neck", {"neck1": 0.55, "neck2": 0.45})
    head, jaw = s.get("head", "head"), s.get("jaw", "jaw")
    hips_b, front_b = s.get("backFrom", "hips"), s.get("backTo", "neck1")
    hind_up = [plan["authorLegs"][k]["upper"] for k in plan["authorLegs"] if k.startswith("hind")]
    lim = s.get("backPitchMinDeg", -8.0)
    soft = s.get("soft", 0.985)
    order = sorted([pb.name for pb in arm.pose.bones], key=lambda n: mt.depth(arm.pose.bones[n]))
    mats = {pb.name: [] for pb in arm.pose.bones}
    rec = {"backDeg": [], "turnDeg": [], "neckDeg": [], "jawErrMm": [], "settleMm": []}
    jaw_from = None
    if s.get("jawFrom"):
        # the jaw height to reach comes from another clip (the clip as it was before its body was stood up)
        ref = m3.sample_basis(arm, bpy.data.actions[s["jawFrom"]], frames)
        jaw_from = []
        for i in range(len(frames)):
            for n in order:
                arm.pose.bones[n].matrix_basis = ref[n][i]
            mt.update()
            jaw_from.append((arm.matrix_world @ arm.pose.bones[jaw].head).z)
    for i, _f in enumerate(frames):
        for n in order:
            arm.pose.bones[n].matrix_basis = src[n][i]
        mt.update()
        J0 = (arm.matrix_world @ arm.pose.bones[jaw].head).copy()
        if jaw_from is not None:
            J0.z = jaw_from[i]
        J0.z += s.get("jawRaiseMm", 0.0) / 1000.0
        R0 = (arm.matrix_world @ arm.pose.bones[head].matrix).to_3x3().normalized()
        back = _pitch(fr, mt.head_w(arm, front_b) - mt.head_w(arm, hips_b))
        turn = max(0.0, lim - back) if s.get("legs", True) else 0.0
        if turn > 1e-3:
            P = sum((mt.head_w(arm, n) for n in hind_up), Vector()) / len(hind_up)
            mt.rotate_about(arm, arm.pose.bones[root], fr.rot(turn, 0, 0), P)
        settle = _solve_legs(arm, fr, rigs, plan["authorDefaults"], soft, root, cap=s.get("cap", 0.0)) if s.get("legs", True) else 0.0
        keep = {n: arm.pose.bones[n].matrix_basis.copy() for n in list(neck) + [head]}

        def jaw_z(a):
            for n, m in keep.items():
                arm.pose.bones[n].matrix_basis = m
            mt.update()
            for n in sorted(neck, key=lambda x: mt.depth(arm.pose.bones[x])):
                # each neck bone turns about a point raised above its joint (toward the crest of the neck), so the
                # coat along the top of the neck bends over the turn instead of folding at the joint
                pivot = mt.head_w(arm, n) + fr.up * (s.get("pivotUpMm", 0.0) / 1000.0)
                mt.rotate_about(arm, arm.pose.bones[n], fr.rot(-a * neck[n], 0, 0), pivot)
            hb = arm.pose.bones[head]
            Rn = (arm.matrix_world @ hb.matrix).to_3x3().normalized()
            mt.rotate_about(arm, hb, R0 @ Rn.inverted(), mt.head_w(arm, head))
            if s.get("headFollow"):
                # the head tips down too, a share of the neck's turn, so the neck bends less at its base
                mt.rotate_about(arm, hb, fr.rot(-a * s["headFollow"], 0, 0), mt.head_w(arm, head))
            return (arm.matrix_world @ arm.pose.bones[jaw].head).z

        lo_a, hi_a = -40.0, 80.0
        if jaw_z(0.0) <= J0.z:
            a = 0.0
            # the jaw is already low enough: lift it back by turning the neck up
            lo_a, hi_a = -60.0, 0.0
            for _ in range(30):
                m_ = 0.5 * (lo_a + hi_a)
                if jaw_z(m_) < J0.z:
                    hi_a = m_
                else:
                    lo_a = m_
            a = 0.5 * (lo_a + hi_a)
        else:
            lo_a, hi_a = 0.0, s.get("neckMaxDeg", 110.0)
            for _ in range(30):
                m_ = 0.5 * (lo_a + hi_a)
                if jaw_z(m_) > J0.z:
                    lo_a = m_
                else:
                    hi_a = m_
            a = 0.5 * (lo_a + hi_a)
        z = jaw_z(a)
        if s.get("replantLegs"):
            # a share of the reach taken by the chest moves the shoulders: the legs go back to their planted spots
            _solve_legs(arm, fr, rigs, plan["authorDefaults"], soft, root, settle=False, cap=s.get("cap", 0.0))
        rec["backDeg"].append(back)
        rec["turnDeg"].append(turn)
        rec["neckDeg"].append(a)
        rec["jawErrMm"].append((z - J0.z) * 1000)
        rec["settleMm"].append(settle * 1000)
        for pb in arm.pose.bones:
            mats[pb.name].append(pb.matrix_basis.copy())
    mt.reset_basis(arm)
    name = act.name
    m3.bake(arm, name, mats, frames)
    summ = {k: [round(float(min(v)), 1), round(float(max(v)), 1)] for k, v in rec.items()}
    ctx["clip"](name)["standTall"] = {"settings": {k: v for k, v in s.items() if k != "op"}, "ranges": summ}
    log(f"standTall {name}: {summ}")


def step_stance3(ctx, s):
    """finish_clips.py's stance, legs by motion_tools_r3 with a soft straight limit."""
    arm, fr, plan = ctx["arm"], ctx["fr"], ctx["plan"]
    base = bpy.data.actions[s["base"]]
    frames = m3.all_frames(base)
    src = m3.sample_basis(arm, base, frames)
    mt.reset_basis(arm)
    mt.update()
    rigs = {k: m3.LegRig3(arm, v, v["side"]) for k, v in plan["authorLegs"].items()}
    root = plan["rootBone"]
    rest_root = mt.head_w(arm, root).copy()
    prefixes = tuple(s.get("restBones", []))
    scales = s.get("turnScale", {})
    order = sorted([pb.name for pb in arm.pose.bones], key=lambda n: mt.depth(arm.pose.bones[n]))
    mats = {pb.name: [] for pb in arm.pose.bones}
    settles = []
    for i, _f in enumerate(frames):
        mt.reset_basis(arm)
        for n in order:
            if n == root or n.startswith(prefixes):
                continue
            m = src[n][i]
            if n in scales:
                # the turn and the bone's own offset both scaled (a retargeted bone carries a small offset too)
                m = Matrix.Translation(m.to_translation() * scales[n]) @ Quaternion().slerp(m.to_quaternion(), scales[n]).to_matrix().to_4x4()
            arm.pose.bones[n].matrix_basis = m
        m = src[root][i]
        q = Quaternion().slerp(m.to_quaternion(), s.get("rootTurnScale", 1.0))
        arm.pose.bones[root].matrix_basis = Matrix.Translation(m.to_translation()) @ q.to_matrix().to_4x4()
        mt.update()
        pb = arm.pose.bones[root]
        off = mt.head_w(arm, root) - rest_root
        ms = s.get("rootMoveScale", 1.0)
        want = Vector((off.x * ms, off.y * ms, 0.0))
        inv = arm.matrix_world.inverted().to_3x3()
        pb.matrix = Matrix.Translation(inv @ (want - off)) @ pb.matrix
        mt.update()
        if s.get("rootDropMm"):
            pb.matrix = Matrix.Translation(inv @ Vector((0, 0, -s["rootDropMm"] / 1000.0))) @ pb.matrix
            mt.update()
        settles.append(_solve_legs(arm, fr, rigs, plan["authorDefaults"], s.get("soft", 0.98), root, cap=s.get("cap", 0.0)))
        for pb in arm.pose.bones:
            mats[pb.name].append(pb.matrix_basis.copy())
    mt.reset_basis(arm)
    m3.bake(arm, s["name"], mats, frames)
    ctx["clip"](s["name"])["derived"] = {
        "op": "stance3", "base": s["base"], "restBones": list(prefixes), "turnScale": scales,
        "rootTurnScale": s.get("rootTurnScale", 1.0), "rootMoveScale": s.get("rootMoveScale", 1.0),
        "rootDropMm": s.get("rootDropMm", 0), "soft": s.get("soft", 0.98), "rootSettledMm": round(max(settles) * 1000, 1),
        "about": "the base clip's body, neck, head and tail on the standing stance, legs solved to their standing spots with a soft straight limit"}
    log(f"stance3 {s['name']}: settled up to {max(settles) * 1000:.1f} mm")


STEPS = {"bridge": step_bridge, "author": step_author, "copy": step_copy, "drop": step_drop, "declick": step_declick, "damp": step_damp,
         "seam": step_seam, "retime": step_retime, "steps": step_steps, "bodyFloor": step_body_floor,
         "standTall": step_stand_tall, "stance3": step_stance3,
         "padsFlat": FC["step_pads_flat"], "turnBones": FC["step_turn_bones"], "overlay": FC["step_overlay"],
         "stance": FC["step_stance"], "contact": FC["step_contact"]}


# --- Main --------------------------------------------------------------------------------------------------

def setup(dog, steps_path, config):
    spec = mc.read_json(mc.repo_path(steps_path))
    plan = mc.read_json(mc.repo_path(spec["plan"]))
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(mc.repo_path(spec["scene"])))
    bpy.context.scene.render.fps = FPS
    arm = bpy.data.objects[plan["armature"]]
    coat = bpy.data.objects[plan["bodyMesh"]]
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent in (None, arm) and o.find_armature() == arm]
    fr = mt.Frame(plan["forward"])
    mc.silence_animation([arm] + [m.data.shape_keys for m in meshes])
    mt.reset_basis(arm)
    mt.update()
    rest_pts = mt.coords(coat)
    report = {"dog": dog, "steps": mc.repo_rel(mc.repo_path(steps_path)), "sceneIn": spec["scene"], "clips": {}, "dropped": {}}
    ctx = {"arm": arm, "coat": coat, "fr": fr, "plan": plan, "spec": spec, "meshes": meshes, "report": report,
           "loops": set(plan.get("loops", [])) | set(spec.get("loops", [])), "dropped": report["dropped"],
           "band": mt.paw_sets(rest_pts, fr, plan["contact"]["pawBandMm"] / 1000.0),
           "pads": FC["skin_sets"](coat, spec["padBones"]), "heels": FC["skin_sets"](coat, spec.get("heelBones", {}))}
    report["padVertices"] = {k: int(len(v)) for k, v in ctx["pads"].items()}
    ctx["clip"] = lambda n: report["clips"].setdefault(n, {})
    return ctx


def run_steps(ctx, only=None):
    arm, coat = ctx["arm"], ctx["coat"]
    report = ctx["report"]
    touched = []
    for i, s in enumerate(ctx["spec"]["steps"]):
        if only is not None and i not in only:
            continue
        names = s.get("clips") or [s.get("clip") or s.get("name")]
        before = {}
        if s["op"] != "drop":
            for n in names:
                if n in bpy.data.actions and n not in touched and "padsBefore" not in report["clips"].get(n, {}):
                    before[n] = FC["pad_summary"](arm, coat, bpy.data.actions[n], ctx["pads"])
        STEPS[s["op"]](ctx, s)
        for n, b in before.items():
            ctx["clip"](n)["padsBefore"] = b
        if s["op"] != "drop":
            touched += [n for n in names if n not in touched]
    touched = [n for n in touched if n in bpy.data.actions]
    for n in touched:
        act = bpy.data.actions[n]
        e = ctx["clip"](n)
        e["seconds"] = round((act.frame_range[1] - act.frame_range[0]) / FPS, 5)
        e["loop"] = n in ctx["loops"]
        e["padsAfter"] = FC["pad_summary"](arm, coat, act, ctx["pads"])
    arm.animation_data.action = None
    mt.reset_basis(arm)
    return touched


def export(ctx, dog, config, work):
    report, plan, arm, meshes = ctx["report"], ctx["plan"], ctx["arm"], ctx["meshes"]
    tx = module_without_main("transfer.py")
    cfg = mc.load_config(config)
    entry = mc.dog_entry(cfg, dog)
    source = mc.repo_path(plan.get("source") or entry["source"]["path"])
    sockets = [bpy.data.objects[plan["socket"]]] if plan.get("socket") in bpy.data.objects else []
    tmp = tempfile.mkdtemp(prefix="round3_")
    exported = os.path.join(tmp, "blender-export.glb")
    tx["export_combined"](exported, [arm] + meshes + sockets, arm)
    out_glb = os.path.join(work, "combined.glb")
    report["graft"] = tx["node_json"]("graft-glb.mjs", source, exported, out_glb)
    compare_path = os.path.join(work, "combined.compare.json")
    tx["node_json"]("compare-glb.mjs", source, out_glb, "--node", plan.get("socket", ""), "--out", compare_path,
                    allow_fail=True)
    cmp_ = mc.read_json(compare_path)
    report["decodeCompare"] = {"fails": cmp_["fails"], "file": os.path.basename(compare_path)}
    for act in bpy.data.actions:
        act.use_fake_user = True
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(work, "combined.blend"), compress=True, copy=True)
    verify_out = os.path.join(work, "combined.verify.json")
    res = subprocess.run([bpy.app.binary_path, "--background", "--factory-startup", "--python",
                          os.path.join(HERE, "verify_round_trip.py"), "--", dog, "--config",
                          os.path.abspath(mc.repo_path(config)), "--dir", work, "--out", verify_out],
                         capture_output=True, text=True)
    if res.returncode != 0 or not os.path.exists(verify_out):
        raise SystemExit(f"verify_round_trip.py did not finish: {res.stderr[-2000:]}")
    ver = mc.read_json(verify_out)
    report["roundTrip"] = {"restMaxMm": ver["restMaxMm"], "worstMm": ver["worstMm"], "actionsChecked": len(ver["actions"])}
    report["outputs"] = {"glbBytes": os.path.getsize(out_glb), "glbSha256": mc.sha256_file(out_glb)}
    log(f"wrote {out_glb}; decode compare fails {cmp_['fails']}; round trip worst {ver['worstMm']} mm")


def main():
    args = mc.parse_args(["dog"], {"steps": None, "work": None, "config": mc.DEFAULT_CONFIG, "only": None,
                                   "no_export": False, "save_blend": False})
    work = os.path.abspath(args.work)
    os.makedirs(work, exist_ok=True)
    ctx = setup(args.dog, args.steps, args.config)
    only = None if not args.only else {int(x) for x in str(args.only).split(",")}
    run_steps(ctx, only)
    mc.write_json(os.path.join(work, "round3.report.json"), ctx["report"])
    if args.no_export:
        if args.save_blend:
            for act in bpy.data.actions:
                act.use_fake_user = True
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(work, "combined.blend"), compress=True, copy=True)
        return
    export(ctx, args.dog, args.config, work)
    mc.write_json(os.path.join(work, "round3.report.json"), ctx["report"])


if __name__ == "__main__":
    main()
