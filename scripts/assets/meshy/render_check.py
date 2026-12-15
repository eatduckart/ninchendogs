"""Render a contact sheet of a GLB for a quick visual check, plus a numeric summary.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/render_check.py -- <in.glb> <out.png>
      [--mode static|clip|pose] [--frames 6] [--tile 384] [--axes] [--colour texture|material|single]
      [--views front,side,top,quarter] [--action <name>] [--frame 0] [--front-axis +Z|-Z]
      [--meshes <glTF mesh,glTF mesh>]   (draw only these meshes, e.g. one outfit; default: all)

static: one tile per view, two columns (default views front, side, top, quarter).
pose:   one row, one tile per view, of --action at --frame (default views front, side, quarter).
        --front-axis -Z when the model faces glTF -Z (the approved models), so 'front' sees the face.
clip:   one row per view (default side, quarter), one column per frame sampled evenly
        over the clip's frame range.
Writes <out>.json next to the sheet: clip name, frame range, per-frame bounds, the lowest
point, and the largest bounds diagonal relative to the first frame, to flag broken or
exploded meshes before anyone looks at the pictures.
"""

import json
import math
import os
import sys
import tempfile

import bpy

sys.dont_write_bytecode = True
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc  # noqa: E402

GAP = 4


def setup_render(tile, colour):
    sc = bpy.context.scene
    try:
        sc.render.engine = "BLENDER_WORKBENCH"
    except TypeError as err:
        raise SystemExit(f"workbench engine unavailable: {err}")
    sc.render.resolution_x = tile
    sc.render.resolution_y = tile
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.film_transparent = False
    sh = sc.display.shading
    sh.light = "STUDIO"
    sh.color_type = {"texture": "TEXTURE", "material": "MATERIAL", "single": "SINGLE"}[colour]
    if colour == "single":
        sh.single_color = (0.8, 0.78, 0.74)
    sh.show_shadows = False
    sh.show_cavity = False
    world = bpy.data.worlds.new("check_world")
    world.color = (0.80, 0.81, 0.82)
    sc.world = world
    try:
        sc.view_settings.view_transform = "Standard"
    except TypeError:
        pass


def mesh_objects():
    return [o for o in bpy.data.objects if o.type == "MESH" and not o.hide_render]


def world_bounds(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    count = 0
    for ob in objs:
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3, dtype=np.float64)
        me.vertices.foreach_get("co", co)
        ev.to_mesh_clear()
        if co.size == 0:
            continue
        co = co.reshape(-1, 3)
        m = np.array(ev.matrix_world)
        co = co @ m[:3, :3].T + m[:3, 3]
        count += len(co)
        for i in range(3):
            mn[i] = min(mn[i], float(co[:, i].min()))
            mx[i] = max(mx[i], float(co[:, i].max()))
    return mn, mx, count


def add_camera(name, loc, target, ortho_scale=None, lens=50.0, rot=None):
    data = bpy.data.cameras.new(name)
    data.clip_start = 0.001
    data.clip_end = 1000.0
    if ortho_scale is not None:
        data.type = "ORTHO"
        data.ortho_scale = ortho_scale
    else:
        data.lens = lens
    cam = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = loc
    if rot is not None:
        cam.rotation_euler = rot
    else:
        cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()
    return cam


def make_cameras(views, mn, mx, flip=False):
    c = (mn + mx) / 2
    if flip:  # model faces glTF -Z (Blender +Y): turn every view half way round
        views = [{"front": "back", "back": "front"}.get(v, v) for v in views]
    d = mx - mn
    far = max(d) * 6 + 1.0
    pad = 1.18
    cams = []
    for v in views:
        if v == "front":   # from glTF +Z (Blender -Y): sees the face of a +Z-facing model
            cams.append(add_camera(v, c + Vector((0, -far, 0)), c, ortho_scale=max(d.x, d.z) * pad))
        elif v == "back":
            cams.append(add_camera(v, c + Vector((0, far, 0)), c, ortho_scale=max(d.x, d.z) * pad))
        elif v == "side":  # from glTF +X (the model's left side when it faces +Z)
            cams.append(add_camera(v, c + Vector((-far if flip else far, 0, 0)), c, ortho_scale=max(d.y, d.z) * pad))
        elif v == "top":   # looking down, model forward (glTF +Z) at the top of the image
            cams.append(add_camera(v, c + Vector((0, 0, far)), c, ortho_scale=max(d.x, d.y) * pad,
                                   rot=(0.0, 0.0, math.pi)))
        elif v == "bottom":  # looking up from under the floor, model forward at the top
            cams.append(add_camera(v, c + Vector((0, 0, -far)), c, ortho_scale=max(d.x, d.y) * pad,
                                   rot=(math.pi, 0.0, 0.0)))
        elif v == "quarter":
            radius = d.length / 2
            fov = 2 * math.atan(18.0 / 50.0)
            dist = radius / math.sin(fov / 2) * 1.08
            direction = Vector((0.55, -0.75, 0.38)).normalized()
            if flip:
                direction = Vector((-direction.x, -direction.y, direction.z))
            cams.append(add_camera(v, c + direction * dist, c, lens=50.0))
        else:
            raise SystemExit(f"unknown view {v}")
    return cams


def add_axis_markers(mn, mx):
    size = max(mx - mn) * 0.04
    reach = max(mx - mn) * 0.62
    for name, loc, colour in (("plusZ_forward", (0, -reach, 0), (0.1, 0.25, 0.95, 1)),
                              ("plusX", (reach, 0, 0), (0.9, 0.12, 0.1, 1))):
        bpy.ops.mesh.primitive_cube_add(size=size, location=loc)
        ob = bpy.context.active_object
        ob.name = name
        mat = bpy.data.materials.new(name)
        mat.diffuse_color = colour
        ob.data.materials.append(mat)


def render_tile(cam, path):
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    w, h = img.size
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    return arr.reshape(h, w, 4)


def compose(tiles, rows, cols, tile, out_png):
    W = cols * tile + (cols + 1) * GAP
    H = rows * tile + (rows + 1) * GAP
    sheet = np.full((H, W, 4), 0.18, dtype=np.float32)
    sheet[:, :, 3] = 1.0
    for (r, c), arr in tiles.items():
        y0 = GAP + (rows - 1 - r) * (tile + GAP)  # Blender pixel rows run bottom to top
        x0 = GAP + c * (tile + GAP)
        sheet[y0:y0 + tile, x0:x0 + tile, :] = arr
    img = bpy.data.images.new("sheet", W, H, alpha=True)
    img.pixels.foreach_set(sheet.ravel())
    img.filepath_raw = out_png
    img.file_format = "PNG"
    img.save()


def find_action(name=None):
    if name:
        act = bpy.data.actions.get(name)
        if act is None:
            raise SystemExit(f"no action named {name}; have {[a.name for a in bpy.data.actions]}")
        return act
    for ob in bpy.data.objects:
        ad = ob.animation_data
        if ad and ad.action:
            return ad.action
    return bpy.data.actions[0] if bpy.data.actions else None


def assign_action(act):
    for ob in bpy.data.objects:
        if ob.type == "ARMATURE":
            if ob.animation_data is None:
                ob.animation_data_create()
            ad = ob.animation_data
            for tr in list(ad.nla_tracks):
                tr.mute = True
            ad.action = act
            slot = next((s for s in act.slots if s.target_id_type == "OBJECT"), None) if hasattr(act, "slots") else None
            if slot is not None:
                ad.action_slot = slot


def play_morphs(act, objs, idents):
    """Each mesh's shape keys on its own KEY slot of the action (morphs at zero where it has none)."""
    for ob in objs:
        keys = ob.data.shape_keys
        if keys is not None and keys.animation_data is not None:
            for t in keys.animation_data.nla_tracks:
                t.mute = True
    mc.play_on_meshes(act, objs, idents)


def main():
    args = mc.parse_args(["src", "out"], {"mode": "static", "frames": "6", "tile": "384", "axes": False,
                                          "colour": "texture", "views": None, "action": None, "frame": "0",
                                          "front_axis": "+Z", "meshes": None})
    flip = args.front_axis == "-Z"
    tile = int(args.tile)
    mode = args.mode
    out_png = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out_png), exist_ok=True)

    mc.reset_scene()
    bpy.context.scene.render.fps = 30  # seconds map to 30 fps frames, as in the stage-2 actions
    mc.import_glb(os.path.abspath(args.src))
    idents = {o.name: mc.key_slot_identifier(o.data.shape_keys) for o in bpy.data.objects
              if o.type == "MESH" and o.data.shape_keys is not None}
    if args.meshes:
        # Only these glTF meshes (e.g. one outfit of a dog with garments); the rest are not drawn.
        want = set(str(args.meshes).split(","))
        for o in bpy.data.objects:
            if o.type == "MESH" and mc.strip_suffix(o.data.name) not in want and mc.strip_suffix(o.name) not in want:
                o.hide_render = True
                o.hide_viewport = True
    objs = mesh_objects()
    if not objs:
        raise SystemExit("no meshes in file")
    sc = bpy.context.scene
    summary = {"source": mc.repo_rel(args.src), "sha256": mc.sha256_file(args.src), "mode": mode,
               "meshes": [{"name": o.name, "vertices": len(o.data.vertices),
                           "polygons": len(o.data.polygons)} for o in objs],
               "armatures": [{"name": o.name, "bones": len(o.data.bones)}
                             for o in bpy.data.objects if o.type == "ARMATURE"],
               "actions": [{"name": a.name, "frame_range": mc.rounded(a.frame_range, 3)} for a in bpy.data.actions]}

    if mode == "pose":
        act = find_action(args.action)
        if act is None:
            raise SystemExit("pose mode needs an action")
        assign_action(act)
        play_morphs(act, objs, idents)
        f = float(args.frame)
        sc.frame_set(int(math.floor(f)), subframe=f - math.floor(f))
        mn, mx, count = world_bounds(objs)
        views = (args.views or "front,side,quarter").split(",")
        lids = {}
        for ob in objs:
            if ob.data.shape_keys is not None:
                lids.update({kb.name: round(kb.value, 4) for kb in ob.data.shape_keys.key_blocks[1:]})
        summary.update({"action": act.name, "frame": f, "fps": sc.render.fps, "frameRange": mc.rounded(act.frame_range, 3),
                        "boundsGltf": {"min": mc.rounded([mn.x, mn.z, -mx.y], 5), "max": mc.rounded([mx.x, mx.z, -mn.y], 5)},
                        "lowestPointMetres": round(mn.z, 5), "shapeKeyValues": lids})
        setup_render(tile, args.colour)
        cams = make_cameras(views, mn, mx, flip)
        tmp = tempfile.mkdtemp(prefix="render_check_")
        tiles = {(0, i): render_tile(cam, os.path.join(tmp, f"t_{i}.png")) for i, cam in enumerate(cams)}
        compose(tiles, 1, len(cams), tile, out_png)
        summary["layout"] = {"row": views}
    elif mode == "clip":
        act = find_action(args.action)
        if act is None:
            raise SystemExit("clip mode needs an action")
        assign_action(act)
        play_morphs(act, objs, idents)
        f0, f1 = act.frame_range
        n = max(2, int(args.frames))
        frames = [f0 + (f1 - f0) * i / (n - 1) for i in range(n)]
        views = (args.views or "side,quarter").split(",")
        per_frame = []
        mn_all = Vector((1e9, 1e9, 1e9))
        mx_all = Vector((-1e9, -1e9, -1e9))
        for f in frames:
            sc.frame_set(int(math.floor(f)), subframe=f - math.floor(f))
            mn, mx, _ = world_bounds(objs)
            per_frame.append({"frame": round(f, 3), "min": mc.rounded(mn, 4), "max": mc.rounded(mx, 4),
                              "diagonal": round((mx - mn).length, 4)})
            for i in range(3):
                mn_all[i] = min(mn_all[i], mn[i])
                mx_all[i] = max(mx_all[i], mx[i])
        d0 = per_frame[0]["diagonal"] or 1e-9
        summary.update({
            "action": act.name, "frameRange": mc.rounded((f0, f1), 3), "fps": sc.render.fps,
            "sampledFrames": per_frame,
            "lowestPointZ": round(min(p["min"][2] for p in per_frame), 4),
            "maxDiagonalRatio": round(max(p["diagonal"] for p in per_frame) / d0, 3),
            "minDiagonalRatio": round(min(p["diagonal"] for p in per_frame) / d0, 3),
        })
        setup_render(tile, args.colour)
        cams = make_cameras(views, mn_all, mx_all, flip)
        tiles = {}
        tmp = tempfile.mkdtemp(prefix="render_check_")
        for c_i, f in enumerate(frames):
            sc.frame_set(int(math.floor(f)), subframe=f - math.floor(f))
            for r_i, cam in enumerate(cams):
                tiles[(r_i, c_i)] = render_tile(cam, os.path.join(tmp, f"t_{r_i}_{c_i}.png"))
        compose(tiles, len(cams), len(frames), tile, out_png)
        summary["layout"] = {"rows": views, "columns": [round(f, 2) for f in frames]}
    else:
        views = (args.views or "front,side,top,quarter").split(",")
        mn, mx, count = world_bounds(objs)
        summary.update({"boundsBlender": {"min": mc.rounded(mn, 5), "max": mc.rounded(mx, 5)},
                        "boundsGltf": {"min": mc.rounded([mn.x, mn.z, -mx.y], 5),
                                       "max": mc.rounded([mx.x, mx.z, -mn.y], 5)},
                        "heightMetres": round(mx.z - mn.z, 5), "vertexCount": count})
        if args.axes:
            add_axis_markers(mn, mx)
        setup_render(tile, args.colour)
        cams = make_cameras(views, mn, mx, flip)
        tmp = tempfile.mkdtemp(prefix="render_check_")
        cols = 2
        rows = (len(cams) + 1) // 2
        tiles = {}
        for i, cam in enumerate(cams):
            tiles[(i // cols, i % cols)] = render_tile(cam, os.path.join(tmp, f"t_{i}.png"))
        compose(tiles, rows, cols, tile, out_png)
        summary["layout"] = {"grid": [views[i:i + 2] for i in range(0, len(views), 2)]}

    with open(out_png[:-4] + ".json", "w", encoding="utf-8", newline="\n") as fh:
        json.dump(summary, fh, indent=1)
        fh.write("\n")
    print(f"[render_check] wrote {out_png}")


main()
