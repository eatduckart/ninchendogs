"""Round 3 of a Meshy re-rig: author new clips on the round-2 rig from key poses, check every frame, export.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/author_round3.py -- <recipe.json>
      --work <scratch dir> [--only clipA,clipB] [--export] [--check-all]

Everything dog-specific comes from the recipe JSON (the dog's id, its round-2 scene, the rig's bone names, the
key poses); the dog's dogs.json entry is read only for the approved source file. Steps:
  author   every recipe clip is built frame by frame with pose_solver.py (rotation-only keys on every bone but
           the root; key poses interpolated per parameter; slow waves for life in a hold) and written as a new
           action on a copy of the template action's slots, so its morph channels play on every mesh as the
           round-2 clips do. Corrective coat morphs follow the clip's `morphs` keys; every other morph is zero
           (the engine owns breathing and blinking).
  check    per clip (and with --check-all every kept clip): bone lengths against rest, rotation step and jerk
           per bone, which side each stifle, hock and elbow bends to, floor contact of the coat regions, stretched
           coat edges, loop seams and the hand-overs the recipe lists (motion_checks in the report).
  export   drops the recipe's replaced clips, exports, grafts the approved mesh data back (graft-glb.mjs),
           decode-compares against the approved source and against the round-2 file (compare-glb.mjs), saves the
           blend and replays every action of the new file against it (verify_glb_scene.py).
Writes <work>/round3-report.json and, with --export, the recipe's output files.
Nothing in this file names a dog.
"""

import datetime
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile

import bpy

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import meshy_common as mc  # noqa: E402
import pose_solver as ps  # noqa: E402

FPS = 30


def log(msg):
    print(f"[round3] {msg}", flush=True)


def transfer_lib():
    """transfer.py's helpers without running its main (it is a script)."""
    path = os.path.join(HERE, "transfer.py")
    with open(path, "r", encoding="utf-8") as fh:
        src = fh.read()
    cut = src.rfind("\nmain()")
    ns = {"__file__": path, "__name__": "transfer_lib"}
    exec(compile(src[:cut], path, "exec"), ns)
    return ns


# --- scene ---------------------------------------------------------------------------------------------

class Scene:
    def __init__(self, recipe):
        self.recipe = recipe
        spec = recipe["rig"]
        self.spec = spec
        self.arm = bpy.data.objects[spec["armature"]]
        self.rig = ps.Rig(self.arm, spec["forwardLocal"])
        self.coat = bpy.data.objects[spec["coat"]]
        self.meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == self.arm]
        self.silence()
        act = bpy.data.actions[spec["standClip"]]
        mc.assign_action(self.arm, act)
        set_frame(0)
        self.stand_W = self.rig.current_world()
        self.silence()
        self.poser = ps.Poser(self.rig, spec, self.stand_W)
        self.regions = self.coat_regions()
        self.edges, self.rest_len = self.coat_edges()

    def silence(self):
        for ob in [self.arm] + self.meshes:
            ad = ob.animation_data
            if ad is not None:
                ad.action = None
        for ob in self.meshes:
            keys = ob.data.shape_keys
            if keys is not None:
                if keys.animation_data is not None:
                    keys.animation_data.action = None
                for kb in keys.key_blocks[1:]:
                    kb.value = 0.0
        mc.clear_pose(self.arm)
        bpy.context.view_layer.update()

    def coat_regions(self):
        """Coat vertices grouped by the bone that skins them most (the recipe names the groups)."""
        coat = self.coat
        names = [g.name for g in coat.vertex_groups]
        n = len(coat.data.vertices)
        W = np.zeros((n, len(names)))
        for v in coat.data.vertices:
            for g in v.groups:
                W[v.index, g.group] = g.weight
        dom = np.array(names)[W.argmax(1)]
        self.dominant = dom
        return {k: np.isin(dom, v) for k, v in self.spec["regions"].items()}

    def coat_edges(self):
        coat = self.coat
        e = np.empty(len(coat.data.edges) * 2, dtype=np.int64)
        coat.data.edges.foreach_get("vertices", e)
        e = e.reshape(-1, 2)
        co = np.empty(len(coat.data.vertices) * 3)
        coat.data.shape_keys.reference_key.data.foreach_get("co", co)
        co = co.reshape(-1, 3)
        return e, np.linalg.norm(co[e[:, 0]] - co[e[:, 1]], axis=1)

    def stand_params(self):
        """Every parameter at its stand value: the first key of every clip starts from these."""
        r, t = self.rig, self.spec["trunk"]
        hip = sum((self.stand_W[b].to_translation() for b in self.spec["hipJoints"]), Vector()) / len(self.spec["hipJoints"])
        hd = r.to_dog(hip)
        p = {"pitch": 0.0, "yaw": 0.0, "roll": 0.0, "pelvisPitch": 0.0, "pelvisYaw": 0.0, "pelvisRoll": 0.0,
             "hip": [hd[1], hd[2]], "spine": [0.0] * len(t["spine"]), "spineYaw": [0.0] * len(t["spine"]),
             "neck": [0.0] * len(t["neck"]), "neckYaw": [0.0] * len(t["neck"]), "neckRoll": [0.0] * len(t["neck"]),
             "tail": [[0.0, 0.0, 0.0] for _ in t["tail"]]}
        if t.get("earL"):
            p["earL"] = [0.0, 0.0, 0.0]
        if t.get("earR"):
            p["earR"] = [0.0, 0.0, 0.0]
        if t.get("jaw"):
            p["jaw"] = 0.0
        for leg in self.spec["legs"]:
            paw_bone = leg["bones"][3]
            d = r.to_dog(self.stand_W[paw_bone].to_translation())
            lp = {"paw": [d[0], d[1], d[2]], "pawPitch": 0.0, "hingeYaw": 0.0, "hingeRoll": 0.0,
                  "pawFollow": 1.0 if leg["kind"] == "hind" else 0.0}
            if leg["kind"] == "hind":
                lp["lowPitch"] = 0.0
            else:
                lp["scapula"] = [0.0, 0.0, 0.0]
            p[leg["name"]] = lp
        return p


def set_frame(f):
    bpy.context.scene.frame_set(int(math.floor(f)), subframe=float(f) - math.floor(f))
    bpy.context.view_layer.update()


def world_coords(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    ev.to_mesh_clear()
    m = np.array(ev.matrix_world)
    co = co.reshape(-1, 3)
    return co @ m[:3, :3].T + m[:3, 3]


# --- authoring -------------------------------------------------------------------------------------------

def expand(key, poses, stand):
    """A key's parameters: `use` names a pose (stand merged with it), then the key's own values on top."""
    out = {}
    if "use" in key:
        out = ps.merged(stand, poses[key["use"]])
    rest = {k: v for k, v in key.items() if k != "use"}
    return ps.merged(out, rest) if out else rest


def clip_frames(scn, name, cdef, poses):
    """Per-frame flat parameters of one clip."""
    stand = scn.stand_params()
    keys = []
    for i, (f, key) in enumerate(sorted(cdef["keys"], key=lambda fk: fk[0])):
        p = expand(key, poses, stand)
        if i == 0:
            p = ps.merged(stand, p)
        keys.append((f, ps.flatten(p)))
    n = int(cdef["frames"])
    if keys[-1][0] != n:
        raise SystemExit(f"{name}: the last key must be at frame {n}")
    trk = ps.tracks(keys)
    out = []
    for f in range(n + 1):
        flat = ps.sample(trk, f)
        flat = ps.waves(flat, f, cdef.get("waves", []), FPS)
        out.append(flat)
    return out


def solve_frames(scn, flats):
    """Pose-bone bases per frame (location, quaternion), and the solver's notes."""
    frames, notes = [], []
    for flat in flats:
        W, nt = scn.poser.solve(ps.unflatten(flat))
        frames.append(scn.rig.basis(W))
        notes.append(nt)
    return frames, notes


def write_action(scn, name, frames, morph_frames, kind):
    """A new action with the template's slots: every bone keyed every frame (location stays zero but on the root),
    every morph channel the template keys, from morph_frames (zero where not given)."""
    tmpl = bpy.data.actions[scn.recipe["slotTemplate"]]
    if bpy.data.actions.get(name) is not None:
        bpy.data.actions.remove(bpy.data.actions[name])
    act = tmpl.copy()
    act.name = name
    for k in list(act.keys()):
        del act[k]
    act["r3_kind"] = "authored"
    act["r3_cycle"] = kind
    root = scn.spec["trunk"]["root"]
    n = len(frames)
    xs = np.arange(n, dtype=np.float64)
    for slot in act.slots:
        bag = mc.channelbag(act, slot)
        if bag is None:
            continue
        old = [(fc.data_path, fc.array_index, fc.group.name if fc.group else None) for fc in bag.fcurves]
        for fc in list(bag.fcurves):
            bag.fcurves.remove(fc)
        if slot.target_id_type == "OBJECT":
            for b in scn.rig.order:
                q = np.array([[r.w, r.x, r.y, r.z] for _l, r in (fr[b] for fr in frames)])
                for i in range(1, n):
                    if np.dot(q[i], q[i - 1]) < 0:
                        q[i] = -q[i]
                loc = np.array([list(fr[b][0]) for fr in frames]) if b == root else np.zeros((n, 3))
                for prop, vals in (("location", loc), ("rotation_quaternion", q), ("scale", np.ones((n, 3)))):
                    for i in range(vals.shape[1]):
                        add_curve(bag, f'pose.bones["{b}"].{prop}', i, b, xs, vals[:, i])
        else:
            for path, idx, grp in old:
                kname = path.split('"')[1] if '"' in path else None
                vals = np.array([mf.get(kname, 0.0) for mf in morph_frames]) if kname else np.zeros(n)
                if np.allclose(vals, vals[0]):
                    add_curve(bag, path, idx, grp, np.array([0.0, n - 1.0]), np.array([vals[0], vals[0]]))
                else:
                    add_curve(bag, path, idx, grp, xs, vals)
    # The template's own frame range must not carry over: the clip is exactly its keys.
    act.use_frame_range = True
    act.frame_start = 0.0
    act.frame_end = float(n - 1)
    act.use_cyclic = kind == "loop"
    act.use_fake_user = True
    return act


def add_curve(bag, path, idx, group, xs, ys):
    fc = bag.fcurves.new(path, index=idx, group_name=group) if group else bag.fcurves.new(path, index=idx)
    fc.keyframe_points.add(len(xs))
    co = np.empty(len(xs) * 2)
    co[0::2] = xs
    co[1::2] = ys
    fc.keyframe_points.foreach_set("co", co)
    for kp in fc.keyframe_points:
        kp.interpolation = "LINEAR"
    fc.update()


def morph_frames(cdef, n):
    keys = cdef.get("morphs") or [[0, {}]]
    flat_keys = [(f, dict(m)) for f, m in keys]
    names = sorted({k for _f, m in flat_keys for k in m})
    first = {k: flat_keys[0][1].get(k, 0.0) for k in names}
    flat_keys[0] = (flat_keys[0][0], first)
    trk = ps.tracks(flat_keys) if names else {}
    return [ps.sample(trk, f) if trk else {} for f in range(n)]


# --- checks ------------------------------------------------------------------------------------------------

def play(scn, act):
    """Put an action on the armature and its KEY slots on every mesh."""
    mc.assign_action(scn.arm, act)
    mc.play_on_meshes(act, scn.meshes)


def action_length(act):
    return int(round(act.frame_range[1]))


def clip_checks(scn, act, cfg):
    """Per-frame measurements of one action (see the module docstring)."""
    rig = scn.rig
    play(scn, act)
    n = action_length(act)
    legs = scn.spec["legs"]
    lens, steps, jerks, bends, contact, stretch = {}, {}, {}, {}, {}, []
    prev_q, prev_w = {}, {}
    worst_len = (0.0, None, None)
    worst_step = (0.0, None, None)
    worst_jerk = (0.0, None, None)
    reg_min = {k: [] for k in scn.regions}
    low_all = []
    bend_tracks = {}
    first_W = last_W = None
    rest_d = {b: (rig.head[b] - rig.head[rig.parent[b]]).length for b in rig.order if rig.parent[b]}
    for f in range(n + 1):
        set_frame(f)
        W = rig.current_world()
        if f == 0:
            first_W = W
        last_W = W
        for b in rig.order:
            p = rig.parent[b]
            if p is not None:
                d = (W[b].to_translation() - W[p].to_translation()).length - rest_d[b]
                if abs(d) > abs(worst_len[0]):
                    worst_len = (d, b, f)
            pb = scn.arm.pose.bones[b]
            q = pb.rotation_quaternion.copy() if pb.rotation_mode == "QUATERNION" else pb.matrix_basis.to_quaternion()
            if b in prev_q:
                dq = prev_q[b].rotation_difference(q)
                ang = math.degrees(dq.angle)
                if ang > 180:
                    ang = 360 - ang
                axis = dq.axis * math.radians(ang)
                if ang > worst_step[0]:
                    worst_step = (ang, b, f)
                if b in prev_w:
                    j = math.degrees((axis - prev_w[b]).length)
                    if j > worst_jerk[0]:
                        worst_jerk = (j, b, f)
                prev_w[b] = axis
            prev_q[b] = q
        for leg in legs:
            for jname, (a, m, c), sign in bend_joints(leg):
                H, K, J = (W[x].to_translation() for x in (a, m, c))
                hinge = rig.R
                u = (J - H)
                if u.length < 1e-9:
                    continue
                u.normalize()
                nvec = hinge.cross(u) * sign
                nvec = (nvec - u * nvec.dot(u)).normalized()
                off = (K - H).dot(nvec) * 1000.0
                bend_tracks.setdefault(f"{leg['name']}.{jname}", []).append(off)
        pts = world_coords(scn.coat)
        low_all.append(float(pts[:, 2].min()) * 1000)
        for k, sel in scn.regions.items():
            if sel.any():
                reg_min[k].append(float(pts[sel, 2].min()) * 1000)
        e = scn.edges
        ln = np.linalg.norm(pts[e[:, 0]] - pts[e[:, 1]], axis=1)
        ratio = ln / np.maximum(scn.rest_len, 1e-7)
        big = (ratio > 2.5) & (ln > 0.004)
        stretch.append((int(big.sum()), float(ratio.max())))
    out = {"frames": n + 1,
           "boneLengthWorstMm": round(worst_len[0] * 1000, 3), "boneLengthWorstAt": [worst_len[1], worst_len[2]],
           "rotationStepMaxDeg": round(worst_step[0], 2), "rotationStepAt": [worst_step[1], worst_step[2]],
           "jerkMaxDegPerFrame2": round(worst_jerk[0], 2), "jerkAt": [worst_jerk[1], worst_jerk[2]],
           "bendSide": {}, "lowestCoatMm": round(min(low_all), 2),
           "regionLowestMm": {k: [round(min(v), 1), round(max(v), 1)] for k, v in reg_min.items() if v},
           "regionLowestLastFrameMm": {k: round(v[-1], 1) for k, v in reg_min.items() if v},
           "stretchedEdgesMax": max(s[0] for s in stretch), "edgeRatioMax": round(max(s[1] for s in stretch), 2)}
    for k, v in bend_tracks.items():
        v = np.array(v)
        # A flip: the joint goes from clearly one side (more than 3 mm) to clearly the other; a nearly straight
        # leg wobbling about its line (within 3 mm) is not one.
        flips, state = 0, 0
        for x in v:
            s_ = 1 if x > 3.0 else (-1 if x < -3.0 else 0)
            if s_ and state and s_ != state:
                flips += 1
            if s_:
                state = s_
        out["bendSide"][k] = {"minMm": round(float(v.min()), 1), "maxMm": round(float(v.max()), 1), "flips": flips}
    out["bendSideFlips"] = sum(v["flips"] for v in out["bendSide"].values())
    if cfg.get("loop"):
        out["loopSeamDeg"] = round(pose_gap(scn, first_W, last_W), 2)
    out["_first"], out["_last"] = first_W, last_W
    return out


def bend_joints(leg):
    b = leg["bones"]
    if leg["kind"] == "hind":
        return [("stifle", (b[0], b[1], b[2]), 1.0), ("hock", (b[1], b[2], b[3]), -1.0)]
    return [("elbow", (b[1], b[2], b[3]), -1.0)]


def pose_gap(scn, Wa, Wb):
    """Largest difference of any bone's world orientation between two poses, degrees."""
    worst = 0.0
    for b in scn.rig.order:
        qa, qb = Wa[b].to_quaternion(), Wb[b].to_quaternion()
        ang = math.degrees(qa.rotation_difference(qb).angle)
        worst = max(worst, min(ang, 360 - ang))
    return worst


def pose_gap_root(scn, Wa, Wb):
    root = scn.spec["trunk"]["root"]
    return (Wa[root].to_translation() - Wb[root].to_translation()).length * 1000.0


# --- export ------------------------------------------------------------------------------------------------

def export(scn, recipe, src_path, report, T):
    outs = {k: mc.repo_path(v) for k, v in recipe["outputs"].items()}
    for name in recipe.get("drop", []):
        if bpy.data.actions.get(name) is not None:
            bpy.data.actions.remove(bpy.data.actions[name])
    arm = scn.arm
    for a in bpy.data.actions:
        for slot in a.slots:
            if slot.target_id_type == "OBJECT":
                slot.name_display = arm.name
    socket = recipe.get("socket")
    objs = [arm] + scn.meshes + ([bpy.data.objects[socket]] if socket else [])
    tmp = tempfile.mkdtemp(prefix="round3_export_")
    exported = os.path.join(tmp, "blender-export.glb")
    scn.silence()
    T["export_combined"](exported, objs, arm)
    report["graft"] = T["node_json"]("graft-glb.mjs", src_path, exported, outs["glb"])
    cmp_src = os.path.join(tmp, "compare-source.json")
    T["node_json"]("compare-glb.mjs", src_path, outs["glb"], "--node", socket or "", "--out", cmp_src, allow_fail=True)
    report["decodeCompareSource"] = mc.read_json(cmp_src)
    prev = mc.repo_path(recipe["previousGlb"])
    cmp_prev = os.path.join(tmp, "compare-previous.json")
    T["node_json"]("compare-glb.mjs", prev, outs["glb"], "--node", socket or "", "--out", cmp_prev, allow_fail=True)
    report["decodeComparePrevious"] = mc.read_json(cmp_prev)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=outs["blend"], compress=True, copy=True)
    res = subprocess.run([bpy.app.binary_path, "--background", "--factory-startup", "--python",
                          os.path.join(HERE, "verify_glb_scene.py"), "--", recipe["dog"], "--blend", outs["blend"],
                          "--glb", outs["glb"], "--out", outs["verify"]], capture_output=True, text=True)
    if res.returncode != 0 or not os.path.exists(outs["verify"]):
        raise SystemExit(f"verify_glb_scene.py stopped: {res.stderr[-2000:]}")
    ver = mc.read_json(outs["verify"])
    report["roundTrip"] = {"report": mc.repo_rel(outs["verify"]), "restMaxMm": ver["restMaxMm"],
                           "worstMm": ver["worstMm"], "actionsChecked": len(ver["actions"])}
    report["outputs"] = {k: {"path": mc.repo_rel(p), "bytes": os.path.getsize(p),
                             "sha256": mc.sha256_file(p) if k == "glb" else None}
                         for k, p in outs.items() if os.path.exists(p)}
    log(f"export: source compare fails {report['decodeCompareSource'].get('fails')}, previous compare fails "
        f"{report['decodeComparePrevious'].get('fails')}, round trip worst {ver['worstMm']} mm over {len(ver['actions'])}")
    shutil.rmtree(tmp, ignore_errors=True)


# --- main --------------------------------------------------------------------------------------------------

def main():
    args = mc.parse_args(["recipe"], {"work": None, "only": None, "export": False, "check_all": False,
                                      "config": mc.DEFAULT_CONFIG})
    rpath = args.recipe if os.path.isabs(args.recipe) else mc.repo_path(args.recipe)
    recipe = mc.read_json(rpath)
    work = os.path.abspath(args.work)
    os.makedirs(work, exist_ok=True)
    cfg = mc.load_config(args.config)
    dog = mc.dog_entry(cfg, recipe["dog"])
    src = mc.repo_path(dog["source"]["path"]) if not os.path.isabs(dog["source"]["path"]) else dog["source"]["path"]
    if args.export and mc.sha256_file(src) != dog["source"]["sha256"]:
        raise SystemExit("source hash differs from dogs.json")
    bpy.ops.wm.open_mainfile(filepath=mc.repo_path(recipe["base"]))
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1.0
    scn = Scene(recipe)
    report = {"schemaVersion": 1, "date": datetime.date.today().isoformat(), "blender": bpy.app.version_string,
              "fps": FPS, "recipe": mc.repo_rel(rpath), "clips": {}}
    only = set(args.only.split(",")) if args.only else None
    poses = recipe.get("poses", {})
    authored = {}
    for name, cdef in recipe["clips"].items():
        if only and name not in only:
            continue
        flats = clip_frames(scn, name, cdef, poses)
        frames, notes = solve_frames(scn, flats)
        reach = {}
        for nt in notes:
            for leg, v in nt.items():
                reach[leg] = max(reach.get(leg, 0.0), v["reach"])
        act = write_action(scn, name, frames, morph_frames(cdef, len(frames)), cdef.get("kind", "once"))
        authored[name] = act
        report["clips"][name] = {"seconds": round((len(frames) - 1) / FPS, 4), "kind": cdef.get("kind", "once"),
                                 "legReachMax": {k: round(v, 4) for k, v in reach.items()}}
        log(f"authored {name}: {len(frames)} frames")
    scn.silence()
    checked = {}
    names = list(authored)
    if args.check_all:
        names = sorted({a.name for a in bpy.data.actions if a.name not in recipe.get("drop", [])} | set(authored))
    for name in names:
        act = bpy.data.actions[name]
        cdef = recipe["clips"].get(name, {})
        loop = cdef.get("kind", act.get("r3_cycle", "")) == "loop" if cdef else False
        res = clip_checks(scn, act, {"loop": loop})
        checked[name] = res
        rec = report["clips"].setdefault(name, {})
        rec["checks"] = {k: v for k, v in res.items() if not k.startswith("_")}
        log(f"checks {name}: len {res['boneLengthWorstMm']} mm, step {res['rotationStepMaxDeg']} deg, jerk "
            f"{res['jerkMaxDegPerFrame2']}, bend flips {res['bendSideFlips']}, lowest {res['lowestCoatMm']} mm, "
            f"stretched {res['stretchedEdgesMax']}" + (f", seam {res.get('loopSeamDeg')}" if loop else ""))
    # Hand-overs: [from clip, "first"|"last", to clip, "first"|"last"] or the stand.
    hand = []
    stand = scn.stand_W
    for a, ea, b, eb in recipe.get("handovers", []):
        def pose_of(name, end):
            if name == "stand":
                return stand
            if name not in checked:
                checked[name] = clip_checks(scn, bpy.data.actions[name], {})
            return checked[name]["_first" if end == "first" else "_last"]
        Wa, Wb = pose_of(a, ea), pose_of(b, eb)
        hand.append({"from": [a, ea], "to": [b, eb], "maxBoneDeg": round(pose_gap(scn, Wa, Wb), 2),
                     "rootMm": round(pose_gap_root(scn, Wa, Wb), 2)})
    report["handovers"] = hand
    for h in hand:
        log(f"hand-over {h['from']} -> {h['to']}: {h['maxBoneDeg']} deg, root {h['rootMm']} mm")
    scn.silence()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(work, "round3-authored.blend"), compress=True, copy=True)
    if args.export:
        export(scn, recipe, src, report, transfer_lib())
    mc.write_json(os.path.join(work, "round3-report.json"), report)


main()
