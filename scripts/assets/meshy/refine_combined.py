"""Finish a combined Meshy-rig scene for review: keep and rename clips, author new motions from key poses,
put paws on the floor, write side-view check sheets, export, graft and decode-compare.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/refine_combined.py -- <dog-id>
      --plan assets-source/meshy/<dog-id>/<plan>.json --blend <scene .blend from transfer.py> --work <dir>
      [--config <dogs.json copy>] [--only <clip,clip>] [--no-export] [--no-contact] [--sheets <dir>]
      [--sheet-clips <clip,clip>]

The scene is transfer.py's combined.blend (approved meshes on the Meshy skeleton, meshy_* and retarget_*
clips). Everything dog-specific comes from the plan JSON:
  armature, bodyMesh, socket          object names in the scene
  forward                             the model's forward axis in Blender world axes
  clips                               [{"name": new name, "from": action in the scene}]; every other action goes
  authored                            path of a JSON of key-posed motions (motion_tools.author), built after
  authorLegs                          per leg: side (+1 right, -1 left) and bones upper, lower, meta, foot, toe
  authorDefaults                      per leg kind (fore, hind): paw, meta, foot, pole at the stand
  contact                             floor-contact settings (motion_tools.contact_fix; legs from authorLegs),
                                      per-clip overrides and clips left as they are (with the reason)
  loops                               clip names that loop (the rest play once)
Writes <work>/combined.glb (grafted onto the approved source), combined.blend, combined.verify.json and
refine.report.json (per clip: seconds, keys, floor contact before and after, authored reach, check angles).
--sheets renders a side view every 0.25 s of each --sheet-clips clip (default: the authored ones) with
joint angles, paw heights and balance in <sheets>/<clip>.json. Nothing in this file names a dog.
"""

import json
import math
import os
import shutil
import subprocess
import sys
import tempfile

import bpy

sys.dont_write_bytecode = True
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import meshy_common as mc  # noqa: E402
import motion_tools as mt  # noqa: E402

FPS = 30


def log(msg):
    print(f"[refine] {msg}", flush=True)


def transfer_helpers():
    """export_combined and node_json from transfer.py, without running its main (it is a script)."""
    path = os.path.join(HERE, "transfer.py")
    with open(path, "r", encoding="utf-8") as fh:
        src = fh.read()
    src = src[:src.rfind("\nmain()")]
    ns = {"__name__": "transfer_helpers", "__file__": path}
    exec(compile(src, path, "exec"), ns)
    return ns


# --- Check sheets ----------------------------------------------------------------------------------------

def setup_studio(fr):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.resolution_x = 360
    sc.render.resolution_y = 360
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sh = sc.display.shading
    sh.light = "STUDIO"
    sh.color_type = "TEXTURE"
    sh.show_shadows = False
    try:
        sc.view_settings.view_transform = "Standard"
    except TypeError:
        pass
    world = bpy.data.worlds.new("sheet_world")
    world.color = (0.86, 0.87, 0.88)
    sc.world = world
    bpy.ops.mesh.primitive_plane_add(size=4.0, location=(0, 0, -0.0005))
    floor = bpy.context.active_object
    floor.name = "sheet_floor"
    mat = bpy.data.materials.new("sheet_floor")
    mat.diffuse_color = (0.55, 0.56, 0.58, 1.0)
    floor.data.materials.append(mat)
    cam_data = bpy.data.cameras.new("sheet_cam")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("sheet_cam", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return cam, floor


def place_camera(cam, fr, view, centre, scale):
    c = Vector(centre)
    d = {"side": fr.right, "front": fr.fwd, "back": -fr.fwd, "top": fr.up,
         "quarter": (fr.right + fr.fwd * 0.8 + fr.up * 0.6).normalized(),
         "rearQuarter": (fr.right - fr.fwd * 0.8 + fr.up * 0.6).normalized()}[view]
    cam.location = c + d * 2.0
    cam.data.ortho_scale = scale
    cam.data.clip_end = 10.0
    look = (c - cam.location).normalized()
    cam.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()


def render_png(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def compose(paths, out, cols):
    imgs = []
    for p in paths:
        im = bpy.data.images.load(p)
        w, h = im.size
        a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
        imgs.append(a)
        bpy.data.images.remove(im)
    h, w = imgs[0].shape[:2]
    rows = int(math.ceil(len(imgs) / cols))
    sheet = np.ones((rows * h + (rows - 1) * 4, cols * w + (cols - 1) * 4, 4), dtype=np.float32)
    for i, a in enumerate(imgs):
        r, c = divmod(i, cols)
        y0 = (rows - 1 - r) * (h + 4)
        sheet[y0:y0 + h, c * (w + 4):c * (w + 4) + w] = a
    im = bpy.data.images.new("sheet", sheet.shape[1], sheet.shape[0], alpha=True)
    im.pixels = sheet.ravel()
    im.filepath_raw = out
    im.file_format = "PNG"
    im.save()
    bpy.data.images.remove(im)


def check_sheet(arm, coat, fr, act, plan, sets, out_dir, views=("side",)):
    os.makedirs(out_dir, exist_ok=True)
    mc.assign_action(arm, act)
    f0, f1 = act.frame_range
    step = 0.25 * FPS
    frames = list(np.arange(f0, f1 + 1e-6, step))
    if frames[-1] < f1 - 1e-6:
        frames.append(f1)
    cam = bpy.data.objects.get("sheet_cam")
    if cam is None:
        cam, _floor = setup_studio(fr)
    sheet_cfg = plan.get("sheet", {})
    centre, scale = sheet_cfg.get("centre", [0, 0, 0.3]), sheet_cfg.get("orthoScale", 0.9)
    legs = plan["authorLegs"]
    spine = sheet_cfg.get("spineChain", [])
    tmp = tempfile.mkdtemp(prefix="sheet_")
    rows = []
    paths = {v: [] for v in views}
    for f in frames:
        mt.frame_set(float(f))
        p = mt.coords(coat)
        row = {"t": round(float(f - f0) / FPS, 3)}
        row["pawLowestMm"] = {k: round(float(p[idx, 2].min()) * 1000, 1) for k, idx in sets.items()}
        row["bodyLowestMm"] = round(float(p[:, 2].min()) * 1000, 1)
        lo_i = int(np.argmin(p[:, 2]))
        row["bodyLowestAtMm"] = {"forward": round(float(np.dot(p[lo_i], np.array(fr.fwd))) * 1000, 1),
                                 "out": round(float(np.dot(p[lo_i], np.array(fr.right))) * 1000, 1)}
        hind_feet = [mt.head_w(arm, s["foot"]) for k, s in legs.items() if k.startswith("hind")]
        com = Vector(p.mean(0))
        if hind_feet:
            mid = sum(hind_feet, Vector()) / len(hind_feet)
            row["comAheadOfHindPawsMm"] = round((com - mid).dot(fr.fwd) * 1000, 1)
        if len(spine) >= 2:
            pts = [mt.head_w(arm, b) for b in spine]
            v = pts[-1] - pts[0]
            row["spineFromHorizontalDeg"] = round(math.degrees(math.atan2(v.dot(fr.up), v.dot(fr.fwd))), 1)
            bends = []
            for i in range(1, len(pts) - 1):
                a, b = pts[i] - pts[i - 1], pts[i + 1] - pts[i]
                if a.length > 1e-6 and b.length > 1e-6:
                    bends.append(round(math.degrees(a.angle(b)), 1))
            row["spineSegmentBendsDeg"] = bends
        row["legs"] = {}
        for k, s in legs.items():
            a = mt.leg_angles(arm, fr, s)
            row["legs"][k] = {x: a[x] for x in ("kneeDeg", "metaJointDeg", "pawJointDeg", "kneeForwardMm",
                                                 "metaJointForwardMm", "metaFromVerticalDeg")}
        rows.append(row)
        for v in views:
            place_camera(cam, fr, v, centre, scale)
            path = os.path.join(tmp, f"{v}_{len(paths[v]):03d}.png")
            render_png(path)
            paths[v].append(path)
    for v in views:
        compose(paths[v], os.path.join(out_dir, f"{act.name}__{v}.png"), cols=min(7, len(paths[v])))
    mc.write_json(os.path.join(out_dir, f"{act.name}.json"), rows)
    shutil.rmtree(tmp, ignore_errors=True)
    return rows


# --- Main --------------------------------------------------------------------------------------------------

def main():
    args = mc.parse_args(["dog"], {"plan": None, "blend": None, "work": None, "config": mc.DEFAULT_CONFIG,
                                   "only": None, "no_export": False, "no_contact": False, "sheets": None,
                                   "sheet_clips": None, "sheet_views": "side"})
    plan = mc.read_json(mc.repo_path(args.plan))
    work = os.path.abspath(args.work)
    os.makedirs(work, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(args.blend))
    sc = bpy.context.scene
    sc.render.fps = FPS
    arm = bpy.data.objects[plan["armature"]]
    coat = bpy.data.objects[plan["bodyMesh"]]
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent in (None, arm) and o.find_armature() == arm]
    fr = mt.Frame(plan["forward"])
    mc.silence_animation([arm] + [m.data.shape_keys for m in meshes])
    mt.reset_basis(arm)
    mt.update()
    rest_pts = mt.coords(coat)
    sets = mt.paw_sets(rest_pts, fr, plan["contact"]["pawBandMm"] / 1000.0)
    report = {"dog": args.dog, "plan": mc.repo_rel(mc.repo_path(args.plan)), "sceneIn": os.path.basename(args.blend),
              "pawVertices": {k: int(len(v)) for k, v in sets.items()},
              "restLowestMm": round(float(rest_pts[:, 2].min()) * 1000, 3), "clips": {}}

    # 1. Keep and rename.
    keep = {c["from"]: c["name"] for c in plan["clips"]}
    only = set(args.only.split(",")) if args.only else None
    for act in list(bpy.data.actions):
        if act.name in keep and (only is None or keep[act.name] in only):
            act.name = keep[act.name]
        else:
            bpy.data.actions.remove(act)
    for act in bpy.data.actions:
        for slot in act.slots:
            if slot.target_id_type == "OBJECT":
                slot.name_display = arm.name

    # 2. Authored motions.
    if plan.get("authored"):
        spec_all = mc.read_json(mc.repo_path(plan["authored"]))
        rigs = {k: mt.LegRig(arm, s, s["side"]) for k, s in plan["authorLegs"].items()}
        for name, spec in spec_all["motions"].items():
            if only is not None and name not in only:
                continue
            act, reach = mt.author(arm, fr, rigs, spec, plan["authorDefaults"], plan["rootBone"], FPS, name)
            report["clips"][name] = {"source": "authored", "authoredReachShortMm": reach}
            log(f"authored {name}: {spec['seconds']} s; paw targets out of reach by {reach} mm")
        mt.reset_basis(arm)

    # 3. Floor contact.
    loops = set(plan.get("loops", []))
    ccfg = plan["contact"]
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        entry = report["clips"].setdefault(act.name, {})
        entry["seconds"] = round((act.frame_range[1] - act.frame_range[0]) / FPS, 5)
        entry["loop"] = act.name in loops
        if args.no_contact:
            continue
        if act.name in ccfg.get("leaveAsIs", {}):
            entry["floorContact"] = {"leftAsIs": ccfg["leaveAsIs"][act.name]}
            continue
        legs = plan["authorLegs"]
        res = mt.contact_fix(arm, coat, act, sets, legs, plan["rootBone"], ccfg, act.name in loops,
                             ccfg.get("overrides", {}).get(act.name))
        entry["floorContact"] = res
        b, a = res["before"], res["after"]
        log(f"contact {act.name}: " + ", ".join(
            f"{k} {b[k]['contactLowestMinMm']}..{b[k]['contactLowestMaxMm']} -> {a[k]['contactLowestMinMm']}..{a[k]['contactLowestMaxMm']}"
            for k in sets) + f"; body lowest {b['bodyLowestMm']} -> {a['bodyLowestMm']} mm")
    arm.animation_data.action = None
    mt.reset_basis(arm)

    # 4. Check sheets.
    if args.sheets:
        names = args.sheet_clips.split(",") if args.sheet_clips else [n for n, e in report["clips"].items()
                                                                      if e.get("source") == "authored"]
        hidden = [o for o in bpy.data.objects if o.type == "MESH" and o not in meshes]
        for o in hidden:
            o.hide_render = True
        for n in names:
            if n in bpy.data.actions:
                rows = check_sheet(arm, coat, fr, bpy.data.actions[n], plan, sets, os.path.abspath(args.sheets),
                                   tuple(args.sheet_views.split(",")))
                report["clips"][n]["sheet"] = rows
        for o in ("sheet_floor", "sheet_cam"):
            if o in bpy.data.objects:
                bpy.data.objects.remove(bpy.data.objects[o], do_unlink=True)
        arm.animation_data.action = None
        mt.reset_basis(arm)

    mc.write_json(os.path.join(work, "refine.report.json"), report)
    if args.no_export:
        return

    # 5. Export, graft, compare, round trip.
    tx = transfer_helpers()
    cfg = mc.load_config(args.config)
    dog = mc.dog_entry(cfg, args.dog)
    source = mc.repo_path(plan.get("source") or dog["source"]["path"])
    sockets = [bpy.data.objects[plan["socket"]]] if plan.get("socket") in bpy.data.objects else []
    objs = [arm] + meshes + sockets
    tmp = tempfile.mkdtemp(prefix="refine_")
    exported = os.path.join(tmp, "blender-export.glb")
    tx["export_combined"](exported, objs, arm)
    out_glb = os.path.join(work, "combined.glb")
    report["graft"] = tx["node_json"]("graft-glb.mjs", source, exported, out_glb)
    compare_path = os.path.join(work, "combined.compare.json")
    tx["node_json"]("compare-glb.mjs", source, out_glb, "--node", plan.get("socket", ""), "--out", compare_path,
                    allow_fail=True)
    cmp_ = mc.read_json(compare_path)
    report["decodeCompare"] = {"fails": cmp_["fails"], "file": os.path.basename(compare_path)}
    for act in bpy.data.actions:            # kept in the saved scene although nothing plays them
        act.use_fake_user = True
    blend_path = os.path.join(work, "combined.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True, copy=True)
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
    mc.write_json(os.path.join(work, "refine.report.json"), report)
    log(f"wrote {out_glb}; decode compare fails {cmp_['fails']}; round trip worst {ver['worstMm']} mm")


main()
