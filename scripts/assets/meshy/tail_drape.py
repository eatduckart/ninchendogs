"""Let the free lower edge of a long tail coat go with the tail in chosen clips, leaving every other clip as it was.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/tail_drape.py -- <in.blend> <out.blend>
      --config <tail-drape.json> [--report <report.json>]

Config (everything dog-specific lives there; this file names no dog):
  {
    "pelvisBone": "...", "tailBones": ["root", "next", ...],
    "frontBones": [...], "hindBones": [...],     their rest heads give the body's forward direction
    "meshes": null | ["object name", ...],        null: every mesh skinned to the armature with tail weight
    "helper": {"name": "...", "restLike": "<tail bone>"},
    "field": {"behind": [b0, b1], "height": [lo0, lo1, hi1, hi0], "needTail": 0.0},
    "clips": [{"action": "...", "envelope": [[frame, 0..1], ...], "follow": "<tail bone>", "share": 0..1,
               "extra": deg, "pivot": "<tail bone>"}]
  }

How: one new deform bone (helper.name) is added as a child of the pelvis with the rest transform of
helper.restLike. A clip that does not key it plays it at its rest transform under the pelvis, so it moves exactly
as the pelvis does, and vertices that now hang from it move exactly as before. Each vertex hands a share p of its
pelvis weight to the helper (nothing else changes), where p is a smooth field of the vertex's rest position only:
eased from 0 to 1 between `behind` b0 and b1 metres behind the root tail bone's rest head (along the body's
horizontal backward direction), and over `height` (metres relative to that head's height) from 0 at lo0 to 1 at
lo1, 1 up to hi1 and 0 again at hi0; with needTail > 0 only vertices with at least that much tail weight take part. Influence counts
do not grow: where 0 < p < 1 and a vertex already has 4 influences, its smallest one is folded into the pelvis
weight first and the helper takes its slot, unless that one is a tail bone or above `maxDrop` (default 0.05): then
p is rounded to 0 or 1 for that vertex (both counts reported).

Clips: in each listed action the helper is keyed on every frame so that, as a skinning transform, it goes from
the pelvis towards `follow` (turned up by `extra` degrees about the body's lateral axis at follow's rest head) by
share * envelope(frame), rigidly about `pivot`'s rest head. No other key of any action changes.
Rest positions, shape keys, UVs, materials and every other weight stay as they were.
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
sys.path.insert(0, os.environ.get("MESHY_SCRIPTS", HERE))  # scratch copies can point at the repo helpers
import meshy_common as mc  # noqa: E402


def log(msg):
    print(f"[tail-drape] {msg}", flush=True)


def smooth5(x):
    x = min(1.0, max(0.0, x))
    return x * x * x * (x * (6.0 * x - 15.0) + 10.0)


def curve(keys, f):
    if f <= keys[0][0]:
        return keys[0][1]
    for (f0, v0), (f1, v1) in zip(keys, keys[1:]):
        if f <= f1:
            return v0 + (v1 - v0) * smooth5((f - f0) / max(f1 - f0, 1e-9))
    return keys[-1][1]


def ease(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def skin_matrix(ob, names):
    col = {n: i for i, n in enumerate(names)}
    gname = {g.index: g.name for g in ob.vertex_groups}
    W = np.zeros((len(ob.data.vertices), len(names)))
    for v in ob.data.vertices:
        for g in v.groups:
            nm = gname[g.group]
            if nm in col and g.weight > 0:
                W[v.index, col[nm]] = g.weight
    return W


def body_frame(arm, cfg):
    """World-space backward (horizontal) and lateral axes, and the root tail bone's rest head."""
    def mid(names):
        return sum((arm.matrix_world @ arm.data.bones[n].head_local for n in names), Vector()) / len(names)
    fwd = mid(cfg["frontBones"]) - mid(cfg["hindBones"])
    fwd.z = 0.0
    fwd.normalize()
    up = Vector((0.0, 0.0, 1.0))
    root = arm.matrix_world @ arm.data.bones[cfg["tailBones"][0]].head_local
    return -fwd, up.cross(fwd).normalized(), root


def drape_field(co, back, root, fcfg):
    rel = co - np.array(root)
    b = rel @ np.array(back)
    z = rel[:, 2]
    b0, b1 = fcfg["behind"]
    lo0, lo1, hi1, hi0 = fcfg["height"]
    return ease((b - b0) / (b1 - b0)) * ease((z - lo0) / (lo1 - lo0)) * ease((hi0 - z) / (hi0 - hi1))


def add_helper_bone(arm, name, parent, rest_like):
    if name in arm.data.bones:
        raise SystemExit(f"helper {name}: the rig already has that bone")
    before = {b.name: np.array(b.matrix_local) for b in arm.data.bones}
    for o in bpy.context.view_layer.objects:
        o.select_set(o == arm)
    bpy.context.view_layer.objects.active = arm
    with bpy.context.temp_override(active_object=arm, object=arm, selected_objects=[arm]):
        bpy.ops.object.mode_set(mode="EDIT")
        ebs = arm.data.edit_bones
        src = ebs[rest_like]
        eb = ebs.new(name)
        eb.head, eb.tail, eb.roll = src.head.copy(), src.tail.copy(), src.roll
        eb.parent = ebs[parent]
        eb.use_connect = False
        eb.use_deform = True
        eb.inherit_scale = "FULL"
        bpy.ops.object.mode_set(mode="OBJECT")
    arm.pose.bones[name].rotation_mode = "QUATERNION"
    moved = max(float(np.abs(np.array(arm.data.bones[n].matrix_local) - m).max()) for n, m in before.items())
    placed = float(np.abs(np.array(arm.data.bones[name].matrix_local) - np.array(arm.data.bones[rest_like].matrix_local)).max())
    return moved, placed


def partial(D, e, c):
    """A rigid rest-space transform D taken a fraction e of the way, turning about point c."""
    R = D.to_3x3()
    d = R @ c + D.to_translation() - c
    q = Quaternion().slerp(R.to_quaternion(), e)
    M = q.to_matrix().to_4x4()
    M.translation = c + d * e - M.to_3x3() @ c
    return M


def turn_about(point, axis, deg):
    return Matrix.Translation(point) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-point)


def key_helper(arm, name, pelvis, spec, lateral_arm):
    act = bpy.data.actions[spec["action"]]
    mc.assign_action(arm, act)
    rest = {b.name: b.matrix_local.copy() for b in arm.data.bones}
    follow, pivot = spec["follow"], spec.get("pivot", spec["follow"])
    fh = Vector(arm.data.bones[follow].head_local)
    c = Vector(arm.data.bones[pivot].head_local)
    f0, f1 = act.frame_range
    frames = list(range(int(f0), int(math.ceil(f1)) + 1))
    sc = bpy.context.scene
    reads = []
    for f in frames:
        sc.frame_set(f)
        Sp = arm.pose.bones[pelvis].matrix @ rest[pelvis].inverted()
        Sf = arm.pose.bones[follow].matrix @ rest[follow].inverted()
        reads.append((Sp, Sf))
    prev = None
    want = []
    for f, (Sp, Sf) in zip(frames, reads):
        u = curve(spec["envelope"], f)
        T = Sf @ turn_about(fh, lateral_arm, spec.get("extra", 0.0) * u)
        SH = Sp @ partial(Sp.inverted() @ T, spec.get("share", 1.0) * u, c)
        want.append(SH)
        sc.frame_set(f)
        pb = arm.pose.bones[name]
        pb.matrix = SH @ rest[name]
        bpy.context.view_layer.update()
        q = pb.rotation_quaternion.copy()
        if prev is not None:
            q.make_compatible(prev)
        pb.rotation_quaternion = q
        prev = q.copy()
        for path in ("location", "rotation_quaternion", "scale"):
            pb.keyframe_insert(path, frame=f, group=name)
    err = 0.0
    for f, SH in zip(frames, want):
        sc.frame_set(f)
        got = arm.pose.bones[name].matrix @ rest[name].inverted()
        err = max(err, float(np.abs(np.array(SH) - np.array(got)).max()))
    return {"action": spec["action"], "frames": len(frames), "follow": follow, "pivot": pivot,
            "share": spec.get("share", 1.0), "extraDeg": spec.get("extra", 0.0), "envelope": spec["envelope"],
            "replayMaxError": err}


def main():
    args = mc.parse_args(["src", "dst"], {"config": None, "report": None})
    cfg = mc.read_json(args.config)
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.src))
    bpy.context.scene.render.fps = 30
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE" and o.name != "legacy_rig")
    if arm.animation_data:
        arm.animation_data.action = None
    mc.clear_pose(arm)
    bpy.context.view_layer.update()
    pelvis, tails, hcfg = cfg["pelvisBone"], cfg["tailBones"], cfg["helper"]
    back, lateral, root = body_frame(arm, cfg)
    lateral_arm = (arm.matrix_world.inverted().to_3x3() @ lateral).normalized()
    # A positive turn about lateral_arm lifts a tail that points back.
    t0 = arm.data.bones[tails[0]]
    tdir = Vector(t0.tail_local) - Vector(t0.head_local)
    if (Matrix.Rotation(0.1, 3, lateral_arm) @ tdir).z < tdir.z:
        lateral_arm = -lateral_arm
    report = {"config": cfg, "rootRestHead": [round(x, 6) for x in root], "backward": [round(x, 6) for x in back],
              "meshes": {}, "clips": []}
    moved, placed = add_helper_bone(arm, hcfg["name"], pelvis, hcfg["restLike"])
    report["helperBone"] = {"name": hcfg["name"], "parent": pelvis, "restLike": hcfg["restLike"],
                            "existingBoneRestChangeMax": moved, "placementError": placed}
    names = [b.name for b in arm.data.bones]
    ip, ih = names.index(pelvis), names.index(hcfg["name"])
    it = [names.index(t) for t in tails]
    wanted = cfg.get("meshes")
    for ob in bpy.data.objects:
        if ob.type != "MESH" or ob.parent != arm or (wanted is not None and ob.name not in wanted):
            continue
        W = skin_matrix(ob, names)
        if W[:, it].sum() == 0:
            continue
        W_orig = W.copy()
        n = len(ob.data.vertices)
        co = np.empty(n * 3)
        ob.data.vertices.foreach_get("co", co)
        M = np.array(ob.matrix_world)
        co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        p = drape_field(co, back, root, cfg["field"])
        need = float(cfg["field"].get("needTail", 0.0))
        if need > 0:
            p = np.where(W[:, it].sum(axis=1) >= need, p, 0.0)
        h = W[:, ip]
        p = np.where(h > 0, p, 0.0)
        p = np.where(p >= 1 - 1e-6, 1.0, p)
        full = ((W > 0).sum(axis=1) >= 4) & (p > 1e-6) & (p < 1.0)
        folded = []
        rounded = []
        for i in np.nonzero(full)[0]:
            row = np.where(W[i] > 0, W[i], np.inf)
            j = int(np.argmin(row))
            if j == ip:
                p[i] = 1.0          # the pelvis share is the smallest: all of it goes
                continue
            if j in it or W[i, j] > float(cfg["field"].get("maxDrop", 0.05)):
                rounded.append(int(i))      # a tail share is never folded: the vertex goes all or nothing
                p[i] = 1.0 if p[i] >= 0.5 else 0.0
                continue
            folded.append((int(i), names[j], float(W[i, j])))
            W[i, ip] += W[i, j]
            ob.vertex_groups[names[j]].remove([int(i)])
            W[i, j] = 0.0
        kept = np.zeros(n, dtype=bool)
        h = W[:, ip]
        rows = np.nonzero(p > 1e-6)[0]
        g = ob.vertex_groups.get(hcfg["name"]) or ob.vertex_groups.new(name=hcfg["name"])
        gp = ob.vertex_groups[pelvis]
        for i in rows:
            hv = float(h[i]) * float(p[i])
            g.add([int(i)], hv, "REPLACE")
            rest_h = float(h[i]) - hv
            if rest_h <= 1e-6:
                gp.remove([int(i)])
            else:
                gp.add([int(i)], rest_h, "REPLACE")
        back_W = skin_matrix(ob, names)
        expect = W.copy()
        expect[rows, ih] = h[rows] * p[rows]
        expect[rows, ip] = h[rows] - expect[rows, ih]
        expect[expect <= 1e-6] = 0.0
        untouched = np.setdiff1d(np.arange(n), rows)
        report["meshes"][ob.name] = {
            "vertices": n, "verticesChanged": int(len(rows)), "fullyOnHelper": int((p[rows] >= 1.0).sum()),
            "weightHanded": round(float((h * p).sum()), 3),
            "foldedIntoPelvis": {"vertices": len(folded), "maxWeight": round(max([w for _, _, w in folded], default=0.0), 4),
                                 "bones": sorted({b for _, b, _ in folded})},
            "roundedToAllOrNothing": len(rounded),
            "maxInfluences": int((back_W > 0).sum(axis=1).max()),
            "writeBackError": float(np.abs(back_W - expect).max()),
            "untouchedVerticesExact": bool((back_W[untouched] == W_orig[untouched]).all()),
            "sumToOneMaxError": float(np.abs(back_W.sum(axis=1) - W_orig.sum(axis=1)).max()),
        }
        log(f"weights {ob.name}: {report['meshes'][ob.name]}")
    for spec in cfg["clips"]:
        r = key_helper(arm, hcfg["name"], pelvis, spec, lateral_arm)
        report["clips"].append(r)
        log(f"keyed {r}")
    if arm.animation_data:
        arm.animation_data.action = None
    mc.clear_pose(arm)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.dst), compress=True, copy=True)
    if args.report:
        mc.write_json(args.report, report)
    log(f"saved {args.dst}")


main()
