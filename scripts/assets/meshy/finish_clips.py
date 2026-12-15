"""Second pass on a finished combined Meshy-rig scene (refine_combined.py's output): rebuild authored motions,
lay paws flat, turn bones, derive new clips from existing ones, put paws on the floor, then export, graft,
decode-compare and round-trip exactly as refine_combined.py does. Clips no step names are left untouched.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/finish_clips.py -- <dog-id>
      --steps assets-source/meshy/<dog-id>/<steps>.json --work <dir> [--config <dogs.json copy>]
      [--sheets <dir>] [--sheet-views side,quarter,front] [--no-export [--save-blend]]

The steps JSON:
  plan        the refine plan (armature, bodyMesh, socket, forward, authorLegs, authorDefaults, contact, loops)
  scene       the scene to start from (a combined .blend that refine_combined.py saved)
  padBones    per leg (foreLeft, foreRight, hindLeft, hindRight): the bones whose skin is the paw itself (foot and
              toes). A vertex belongs to a paw when its largest skin weight is on one of them. These sets are
              the measure of paw contact here (the refine plan's lowest-band sets read the forearm or the
              hock when the leg lies on the floor).
  heelBones   per leg: the bones whose skin is the heel (hock or wrist), for padsFlat turnAt "heel"
  loops       extra clip names that loop (added to the plan's)
  steps       in order, each {"op": ...}:
    author      {"clips": [names]}: rebuild these motions from the plan's authored JSON (motion_tools.author)
    padsFlat    {"clip", "legs": [leg], "bandMm": [lo, hi], "searchDeg": [min, max], "sigmaFrames", "turnAt"}:
                per key, turn each leg about the model's side axis so the paw's lowest point lands in the band:
                at the foot joint (turnAt "foot", the default: the foot and toes tip) or at the hock or wrist
                (turnAt "meta": the metatarsus or metacarpus turns and the foot keeps its world rotation, so the
                paw is carried down level; turnAt "heel": the same turn made about the lowest point of the leg's
                heelBones skin, so the heel stays where it rests and the joints above follow); the angles are smoothed and baked to rotation keys
    turnBones   {"clip", "bones": {bone: [pitch, roll, yaw]}}: add a fixed turn about world axes at each bone's
                head on every key (pitch nose up positive), parents first; baked to rotation keys
    overlay     {"name", "base", "from", "bones", "cycles"}: a new clip, the base clip with the named bones'
                motion from another clip added on top (as a change from that clip's mean pose), the other clip
                time-scaled so a whole number of its cycles fits the base clip's length (seamless loops)
    stance      {"name", "base", "restBones": [prefixes], "rootHeight": "rest", "rootTurnScale",
                "rootMoveScale", "turnScale": {bone: share of its turn kept}}: a new clip,
                the base clip's body, neck, head and tail on the standing stance: the bones starting with a
                rest prefix held at rest, the root kept at its rest height (its sideways and forward lean and its turn kept,
                scaled by rootMoveScale and rootTurnScale),
                every leg solved to its standing paw spot, and the root lowered by any leg's shortfall
                (settleRoot, default true); legs by motion_tools.LegRig with the plan's defaults
    contact     {"clips": [names], "sets": "pads" | "band", "overrides": {clip: {...}}}: motion_tools.contact_fix
                with the plan's contact settings (and its per-clip overrides, merged with these)
Writes <work>/combined.glb, combined.blend, combined.compare.json, combined.verify.json and finish.report.json
(per changed clip: seconds, loop, paw contact by the paw-skin sets before and after, contact pass details).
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

FPS = 30


def log(msg):
    print(f"[finish] {msg}", flush=True)


def module_without_main(name):
    """Functions of a sibling script without running its main (the scripts run main() at the end)."""
    path = os.path.join(HERE, name)
    with open(path, "r", encoding="utf-8") as fh:
        src = fh.read()
    src = src[:src.rfind("\nmain()")]
    ns = {"__name__": name.replace(".py", "_helpers"), "__file__": path}
    exec(compile(src, path, "exec"), ns)
    return ns


# --- Measures --------------------------------------------------------------------------------------

def skin_sets(coat, groups):
    """{key: vertex indices whose largest skin weight is on one of the key's bones}."""
    names = {g.index: g.name for g in coat.vertex_groups}
    dom = np.full(len(coat.data.vertices), -1)
    for v in coat.data.vertices:
        if v.groups:
            dom[v.index] = max(v.groups, key=lambda x: x.weight).group
    return {k: np.nonzero(np.isin(dom, [i for i, n in names.items() if n in bones]))[0] for k, bones in groups.items()}


def pad_summary(arm, coat, act, sets, band_mm=6.0, max_mm=25.0):
    """Per paw: lowest point of the paw skin on the frames it is meant to be on the floor (near its own lowest
    in the clip and below max_mm), and on every frame."""
    mc.assign_action(arm, act)
    times = mt.key_times(act)
    h, body = mt.measure(coat, sets, times)
    out = {}
    for k, v in h.items():
        m = mt.contact_mask(v, band_mm / 1000.0, max_mm / 1000.0)
        out[k] = {"onFloorFrames": int(m.sum()),
                  "onFloorLowestMm": [round(float(v[m].min()) * 1000, 1), round(float(v[m].max()) * 1000, 1)] if m.any() else None,
                  "clipLowestMm": [round(float(v.min()) * 1000, 1), round(float(v.max()) * 1000, 1)]}
    out["bodyLowestMm"] = round(float(body.min()) * 1000, 1)
    return out


# --- Key helpers -----------------------------------------------------------------------------------

def sample_basis(arm, act, times, bones=None):
    """{bone: [matrix_basis per time]} for the action played at those frame times."""
    mc.assign_action(arm, act)
    out = {pb.name: [] for pb in arm.pose.bones if bones is None or pb.name in bones}
    for t in times:
        mt.frame_set(t)
        for n in out:
            out[n].append(arm.pose.bones[n].matrix_basis.copy())
    return out


def bake_action(arm, name, mats, frames):
    """A new action keyed on every frame from {bone: [matrix_basis]} (rotation, location, scale; linear)."""
    if name in bpy.data.actions:
        bpy.data.actions.remove(bpy.data.actions[name])
    act = bpy.data.actions.new(name)
    act.slots.new(id_type="OBJECT", name=arm.name)
    bag = mt.channelbag(act)
    for bone, ms in mats.items():
        quats, prev = [], None
        for m in ms:
            q = m.to_quaternion()
            if prev is not None and q.dot(prev) < 0:
                q.negate()
            quats.append(q)
            prev = q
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


def mean_quat(qs):
    ref = qs[0]
    acc = np.zeros(4)
    for q in qs:
        a = np.array([q.w, q.x, q.y, q.z])
        if np.dot(a, [ref.w, ref.x, ref.y, ref.z]) < 0:
            a = -a
        acc += a
    acc /= np.linalg.norm(acc)
    return Quaternion(acc)


# --- Steps -----------------------------------------------------------------------------------------

def step_author(ctx, s):
    spec_all = mc.read_json(mc.repo_path(ctx["plan"]["authored"]))
    mt.reset_basis(ctx["arm"])
    rigs = {k: mt.LegRig(ctx["arm"], v, v["side"]) for k, v in ctx["plan"]["authorLegs"].items()}
    for name in s["clips"]:
        if name in bpy.data.actions:
            bpy.data.actions.remove(bpy.data.actions[name])
        act, reach = mt.author(ctx["arm"], ctx["fr"], rigs, spec_all["motions"][name], ctx["plan"]["authorDefaults"],
                               ctx["plan"]["rootBone"], FPS, name)
        act.use_fake_user = True
        ctx["clip"](name)["authored"] = {"from": ctx["plan"]["authored"], "pawTargetShortMm": reach}
        log(f"authored {name}")
    mt.reset_basis(ctx["arm"])


def step_pads_flat(ctx, s):
    arm, coat, fr = ctx["arm"], ctx["coat"], ctx["fr"]
    act = bpy.data.actions[s["clip"]]
    mc.assign_action(arm, act)
    times = mt.key_times(act)
    lo, hi = (x / 1000.0 for x in s.get("bandMm", [0.0, 3.0]))
    target = 0.5 * (lo + hi)
    dmin, dmax = s.get("searchDeg", [-80.0, 40.0])
    legs = ctx["plan"]["authorLegs"]
    at_meta = s.get("turnAt", "foot") in ("meta", "heel")
    at_heel = s.get("turnAt") == "heel"
    pivots = {}
    angles = {k: [] for k in s["legs"]}

    def keyed(k):
        if at_heel:
            return [legs[k]["upper"], legs[k]["lower"], legs[k]["meta"], legs[k]["foot"]]
        return [legs[k]["meta"], legs[k]["foot"]] if at_meta else [legs[k]["foot"]]

    def turn(k, deg):
        """foot: the foot (and toes) turn at the foot joint. meta: the metatarsus or metacarpus turns at the hock or
        wrist and the foot keeps its world rotation (the paw is carried down, not tipped)."""
        name = legs[k]["meta"] if at_meta else legs[k]["foot"]
        foot = arm.pose.bones[legs[k]["foot"]]
        keep = (arm.matrix_world @ foot.matrix).to_3x3().normalized()
        R = Matrix.Rotation(math.radians(deg), 3, fr.right)
        H = mt.head_w(arm, name)
        mt.rotate_about(arm, arm.pose.bones[name], R, H)
        if at_heel:
            # turn about the heel's floor point instead: the hock or wrist joint moves there and the two bones
            # above it follow (motion_tools.shift_meta keeps the turned metatarsus as it is)
            P = pivots[k]
            mt.shift_meta(arm, legs[k], (P + R @ (H - P)) - H)
        if at_meta:
            head = mt.head_w(arm, legs[k]["foot"])
            foot.matrix = arm.matrix_world.inverted() @ (Matrix.Translation(head) @ keep.to_4x4())
            mt.update()

    def lowest(k):
        return float(mt.coords(coat)[ctx["pads"][k], 2].min())

    for t in times:
        for k in s["legs"]:
            mt.frame_set(t)
            base = {n: arm.pose.bones[n].matrix_basis.copy() for n in keyed(k)}
            if at_heel:
                p = mt.coords(coat)[ctx["heels"][k]]
                pivots[k] = Vector(p[int(np.argmin(p[:, 2]))])

            def at(deg):
                for n, m in base.items():
                    arm.pose.bones[n].matrix_basis = m
                mt.update()
                turn(k, deg)
                return lowest(k)
            h0 = at(0.0)
            if lo <= h0 <= hi:
                angles[k].append(0.0)
                continue
            grid = list(np.linspace(dmin, dmax, 13))
            vals = [at(d) for d in grid]
            # the turn nearest zero that lands the paw's lowest point on the target
            best = None
            for i in range(len(grid) - 1):
                if (vals[i] - target) * (vals[i + 1] - target) <= 0:
                    a, b = grid[i], grid[i + 1]
                    fa = vals[i] - target
                    for _ in range(18):
                        m = 0.5 * (a + b)
                        fm = at(m) - target
                        if fa * fm <= 0:
                            b = m
                        else:
                            a, fa = m, fm
                    cand = 0.5 * (a + b)
                    if best is None or abs(cand) < abs(best):
                        best = cand
            angles[k].append(best if best is not None else 0.0)
            for n, m in base.items():
                arm.pose.bones[n].matrix_basis = m
    sm = {k: mt.smooth(np.array(v), s.get("sigmaFrames", 1.0), act.name in ctx["loops"]) for k, v in angles.items()}
    out = {n: [] for k in s["legs"] for n in keyed(k)}
    for i, t in enumerate(times):
        mt.frame_set(t)
        for k in s["legs"]:
            if at_heel:
                p = mt.coords(coat)[ctx["heels"][k]]
                pivots[k] = Vector(p[int(np.argmin(p[:, 2]))])
            turn(k, float(sm[k][i]))
            for n in keyed(k):
                out[n].append(arm.pose.bones[n].matrix_basis.to_quaternion())
    mt.write_rotations(arm, act, out, times)
    ctx["clip"](act.name)["padsFlat"] = {k: {"turnAt": s.get("turnAt", "foot"),
                                             "turnDeg": [round(float(v.min()), 1), round(float(v.max()), 1)]}
                                         for k, v in sm.items()}
    log(f"padsFlat {act.name} turning at the {s.get('turnAt', 'foot')}: "
        + ", ".join(f"{k} {float(v.min()):.1f}..{float(v.max()):.1f} deg" for k, v in sm.items()))


def step_turn_bones(ctx, s):
    arm, fr = ctx["arm"], ctx["fr"]
    act = bpy.data.actions[s["clip"]]
    mc.assign_action(arm, act)
    times = mt.key_times(act)
    order = sorted(s["bones"], key=lambda n: mt.depth(arm.pose.bones[n]))
    out = {n: [] for n in order}
    for t in times:
        mt.frame_set(t)
        for n in order:
            mt.rotate_about(arm, arm.pose.bones[n], fr.rot(*s["bones"][n]), mt.head_w(arm, n))
        for n in order:
            out[n].append(arm.pose.bones[n].matrix_basis.to_quaternion())
    mt.write_rotations(arm, act, out, times)
    ctx["clip"](act.name)["turnedBonesDeg"] = s["bones"]
    log(f"turned {', '.join(order)} on {act.name}")


def step_overlay(ctx, s):
    arm = ctx["arm"]
    base, src = bpy.data.actions[s["base"]], bpy.data.actions[s["from"]]
    b0, b1 = base.frame_range
    s0, s1 = src.frame_range
    frames = [float(f) for f in range(int(round(b0)), int(round(b1)) + 1)]
    scale = (s1 - s0) * s.get("cycles", 1) / (b1 - b0)
    src_times = [s0 + ((f - b0) * scale) % (s1 - s0) for f in frames]
    over = sample_basis(arm, src, src_times, set(s["bones"]))
    ref = {n: mean_quat([m.to_quaternion() for m in ms]).inverted() for n, ms in over.items()}
    mats = sample_basis(arm, base, frames)
    for n, ms in over.items():
        for i, m in enumerate(ms):
            b = mats[n][i]
            q = b.to_quaternion() @ (ref[n] @ m.to_quaternion())
            mats[n][i] = Matrix.Translation(b.to_translation()) @ q.to_matrix().to_4x4()
    bake_action(arm, s["name"], mats, [f - b0 for f in frames])
    ctx["clip"](s["name"])["derived"] = {
        "op": "overlay", "base": s["base"], "from": s["from"], "bones": s["bones"],
        "fromPlaybackRate": round(scale, 4), "about": "the from clip's motion of these bones, as a change from its mean pose, added onto the base clip"}
    log(f"overlay {s['name']}: {s['from']} {s['bones']} on {s['base']} at {scale:.3f}x")


def step_stance(ctx, s):
    arm, fr, plan = ctx["arm"], ctx["fr"], ctx["plan"]
    base = bpy.data.actions[s["base"]]
    b0, b1 = base.frame_range
    frames = [float(f) for f in range(int(round(b0)), int(round(b1)) + 1)]
    src = sample_basis(arm, base, frames)
    mt.reset_basis(arm)
    mt.update()
    rigs = {k: mt.LegRig(arm, v, v["side"]) for k, v in plan["authorLegs"].items()}
    root = plan["rootBone"]
    rest_root = mt.head_w(arm, root).copy()
    prefixes = tuple(s.get("restBones", []))
    turn_scale = s.get("rootTurnScale", 1.0)
    scales = s.get("turnScale", {})
    move_scale = s.get("rootMoveScale", 1.0)
    order = sorted([pb.name for pb in arm.pose.bones], key=lambda n: mt.depth(arm.pose.bones[n]))
    defaults = plan["authorDefaults"]
    mats = {pb.name: [] for pb in arm.pose.bones}
    hips = []
    settles = []
    for i, _f in enumerate(frames):
        mt.reset_basis(arm)
        for n in order:
            if n == root or n.startswith(prefixes):
                continue
            m = src[n][i]
            if n in scales:
                m = Matrix.Translation(m.to_translation()) @ Quaternion().slerp(m.to_quaternion(), scales[n]).to_matrix().to_4x4()
            arm.pose.bones[n].matrix_basis = m
        m = src[root][i]
        q = Quaternion().slerp(m.to_quaternion(), turn_scale)
        arm.pose.bones[root].matrix_basis = Matrix.Translation(m.to_translation()) @ q.to_matrix().to_4x4()
        mt.update()
        pb = arm.pose.bones[root]
        off = mt.head_w(arm, root) - rest_root
        want = Vector((off.x * move_scale, off.y * move_scale, 0.0 if s.get("rootHeight", "rest") == "rest" else off.z))
        inv = arm.matrix_world.inverted().to_3x3()
        pb.matrix = Matrix.Translation(inv @ (want - off)) @ pb.matrix
        mt.update()
        settle = 0.0
        for _round in range(4):
            short = 0.0
            for leg, rig in rigs.items():
                kind = "fore" if leg.startswith("fore") else "hind"
                short = max(short, rig.solve(arm, fr, dict(defaults[kind])))
            if short < 2e-4 or not s.get("settleRoot", True):
                break
            # a leg cannot reach its standing spot (the body leans up): the root comes down by the shortfall
            pb = arm.pose.bones[root]
            inv = arm.matrix_world.inverted().to_3x3()
            pb.matrix = Matrix.Translation(inv @ Vector((0.0, 0.0, -short))) @ pb.matrix
            settle += short
            mt.update()
        settles.append(settle)
        hips.append(mt.head_w(arm, "hips").z if "hips" in arm.pose.bones else 0.0)
        for pb in arm.pose.bones:
            mats[pb.name].append(pb.matrix_basis.copy())
    mt.reset_basis(arm)
    bake_action(arm, s["name"], mats, [f - b0 for f in frames])
    ctx["clip"](s["name"])["derived"] = {
        "op": "stance", "base": s["base"], "restBones": list(prefixes), "rootHeight": s.get("rootHeight", "rest"),
        "rootTurnScale": turn_scale, "turnScale": scales, "rootMoveScale": move_scale, "rootSettledMm": round(max(settles) * 1000, 1),
        "about": "the base clip's body, neck, head and tail on the standing stance: legs solved to their standing paw spots, root at its rest height"}
    log(f"stance {s['name']} from {s['base']}: hips {min(hips) * 1000:.0f}..{max(hips) * 1000:.0f} mm, root settled up to {max(settles) * 1000:.1f} mm")


def step_contact(ctx, s):
    plan = ctx["plan"]
    ccfg = plan["contact"]
    sets = ctx["pads"] if s.get("sets", "band") == "pads" else ctx["band"]
    for name in s["clips"]:
        act = bpy.data.actions[name]
        ov = dict(ccfg.get("overrides", {}).get(name, {}))
        ov.update(s.get("overrides", {}).get(name, {}))
        res = mt.contact_fix(ctx["arm"], ctx["coat"], act, sets, plan["authorLegs"], plan["rootBone"], ccfg,
                             name in ctx["loops"], ov)
        res["sets"] = s.get("sets", "band")
        ctx["clip"](name)["contactPass"] = res
        log(f"contact {name} ({res['sets']}): " + ", ".join(
            f"{k} {res['after'][k]['contactLowestMinMm']}..{res['after'][k]['contactLowestMaxMm']}" for k in sets))


STEPS = {"author": step_author, "padsFlat": step_pads_flat, "turnBones": step_turn_bones, "overlay": step_overlay,
         "stance": step_stance, "contact": step_contact}


# --- Main --------------------------------------------------------------------------------------------------

def main():
    args = mc.parse_args(["dog"], {"steps": None, "work": None, "config": mc.DEFAULT_CONFIG, "sheets": None,
                                   "sheet_views": "side", "no_export": False, "save_blend": False})
    spec = mc.read_json(mc.repo_path(args.steps))
    plan = mc.read_json(mc.repo_path(spec["plan"]))
    work = os.path.abspath(args.work)
    os.makedirs(work, exist_ok=True)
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
    report = {"dog": args.dog, "steps": mc.repo_rel(mc.repo_path(args.steps)), "sceneIn": spec["scene"], "clips": {}}
    ctx = {"arm": arm, "coat": coat, "fr": fr, "plan": plan, "loops": set(plan.get("loops", [])) | set(spec.get("loops", [])),
           "band": mt.paw_sets(rest_pts, fr, plan["contact"]["pawBandMm"] / 1000.0),
           "pads": skin_sets(coat, spec["padBones"]), "heels": skin_sets(coat, spec.get("heelBones", {}))}
    report["padVertices"] = {k: int(len(v)) for k, v in ctx["pads"].items()}
    ctx["clip"] = lambda n: report["clips"].setdefault(n, {})

    touched = []
    for s in spec["steps"]:
        names = s.get("clips") or [s.get("clip") or s.get("name")]
        before = {}
        for n in names:
            if n in bpy.data.actions and n not in touched and "padsBefore" not in report["clips"].get(n, {}):
                before[n] = pad_summary(arm, coat, bpy.data.actions[n], ctx["pads"])
        STEPS[s["op"]](ctx, s)
        for n, b in before.items():
            ctx["clip"](n)["padsBefore"] = b
        touched += [n for n in names if n not in touched]
    for n in touched:
        act = bpy.data.actions[n]
        e = ctx["clip"](n)
        e["seconds"] = round((act.frame_range[1] - act.frame_range[0]) / FPS, 5)
        e["loop"] = n in ctx["loops"]
        e["padsAfter"] = pad_summary(arm, coat, act, ctx["pads"])
    arm.animation_data.action = None
    mt.reset_basis(arm)

    if args.sheets:
        rc = module_without_main("refine_combined.py")
        for o in bpy.data.objects:
            if o.type == "MESH" and o not in meshes:
                o.hide_render = True
        for n in touched:
            ctx["clip"](n)["sheet"] = rc["check_sheet"](arm, coat, fr, bpy.data.actions[n], plan, ctx["pads"],
                                                        os.path.abspath(args.sheets), tuple(args.sheet_views.split(",")))
        for o in ("sheet_floor", "sheet_cam"):
            if o in bpy.data.objects:
                bpy.data.objects.remove(bpy.data.objects[o], do_unlink=True)
        arm.animation_data.action = None
        mt.reset_basis(arm)

    mc.write_json(os.path.join(work, "finish.report.json"), report)
    if args.no_export:
        if args.save_blend:
            for act in bpy.data.actions:
                act.use_fake_user = True
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(work, "combined.blend"), compress=True, copy=True)
        return

    tx = module_without_main("transfer.py")
    cfg = mc.load_config(args.config)
    dog = mc.dog_entry(cfg, args.dog)
    source = mc.repo_path(plan.get("source") or dog["source"]["path"])
    sockets = [bpy.data.objects[plan["socket"]]] if plan.get("socket") in bpy.data.objects else []
    tmp = tempfile.mkdtemp(prefix="finish_")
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
                          os.path.join(HERE, "verify_round_trip.py"), "--", args.dog, "--config",
                          os.path.abspath(mc.repo_path(args.config)), "--dir", work, "--out", verify_out],
                         capture_output=True, text=True)
    if res.returncode != 0 or not os.path.exists(verify_out):
        raise SystemExit(f"verify_round_trip.py did not finish: {res.stderr[-2000:]}")
    ver = mc.read_json(verify_out)
    report["roundTrip"] = {"restMaxMm": ver["restMaxMm"], "worstMm": ver["worstMm"], "actionsChecked": len(ver["actions"])}
    report["outputs"] = {"glbBytes": os.path.getsize(out_glb), "glbSha256": mc.sha256_file(out_glb)}
    mc.write_json(os.path.join(work, "finish.report.json"), report)
    log(f"wrote {out_glb}; decode compare fails {cmp_['fails']}; round trip worst {ver['worstMm']} mm")


main()
