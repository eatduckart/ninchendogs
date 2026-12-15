"""Measure daylight between a dog's legs, and between the legs and the belly, in its silhouettes.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/silhouette_gaps.py -- <in.glb> <out.json>
      [--views front,side,back] [--mm 1] [--min-gap-mm 3] [--png <mask.png>]

Why: Meshy's rig check looks at the model and refuses one whose "arms or legs touch the body or
each other" (limbs_not_separated). limb_sections.py counts outlines in horizontal cuts; this script
answers the question the check asks of a picture: in an orthographic silhouette (front from glTF
+Z, side from glTF +X, back from glTF -Z; the upload faces +Z), how high above the floor does
daylight show between the legs, and how wide is it. Each view is rendered flat black on white at
--mm millimetres a pixel with no anti-aliasing; a row is split into dark runs, and gaps narrower than
--min-gap-mm (single fur strands) are ignored. Per view the report gives, every 5 mm, the runs and
gap widths, and in summary the height at which the silhouette first becomes one piece
(daylightTopMetres: daylight shows between legs everywhere below it) plus the widest gap at 2 cm
and 5 cm. Read-only: nothing is written next to the input. Dog-agnostic: works on any GLB.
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


def bounds(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for ob in objs:
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        ev.to_mesh_clear()
        m = np.array(ev.matrix_world)
        pts.append(co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3])
    p = np.concatenate(pts)
    return Vector(p.min(axis=0)), Vector(p.max(axis=0))


def setup(px):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.resolution_x = px
    sc.render.resolution_y = px
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sc.display.render_aa = "OFF"
    sh = sc.display.shading
    sh.light = "FLAT"
    sh.color_type = "SINGLE"
    sh.single_color = (0.0, 0.0, 0.0)
    sh.show_shadows = False
    sh.show_cavity = False
    sh.show_object_outline = False
    world = bpy.data.worlds.new("white")
    world.color = (1.0, 1.0, 1.0)
    sc.world = world
    try:
        sc.view_settings.view_transform = "Standard"
    except TypeError:
        pass


def camera(view, centre, size, far):
    data = bpy.data.cameras.new(view)
    data.type = "ORTHO"
    data.ortho_scale = size
    data.clip_start = 0.001
    data.clip_end = far * 4
    cam = bpy.data.objects.new(view, data)
    bpy.context.scene.collection.objects.link(cam)
    offset = {"front": Vector((0, -far, 0)), "back": Vector((0, far, 0)), "side": Vector((far, 0, 0))}[view]
    cam.location = centre + offset
    cam.rotation_euler = (-offset).to_track_quat("-Z", "Y").to_euler()
    return cam


def render_mask(cam, path):
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    w, h = img.size
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    return arr.reshape(h, w, 4)[:, :, 0] < 0.5  # rows bottom to top


def runs(row, min_gap):
    """Dark runs of one pixel row, merging runs separated by fewer than min_gap pixels."""
    idx = np.flatnonzero(row)
    if idx.size == 0:
        return []
    out = [[int(idx[0]), int(idx[0])]]
    for i in idx[1:]:
        if i - out[-1][1] - 1 < min_gap:
            out[-1][1] = int(i)
        else:
            out.append([int(i), int(i)])
    return out


def main():
    args = mc.parse_args(["src", "out"], {"views": "front,side,back", "mm": "1", "min_gap_mm": "3", "png": None})
    mc.reset_scene()
    mc.import_glb(os.path.abspath(args.src))
    for ob in bpy.data.objects:
        if ob.type == "ARMATURE":
            ob.data.pose_position = "REST"
    bpy.context.view_layer.update()
    objs = [o for o in bpy.data.objects if o.type == "MESH" and not o.hide_render]
    mn, mx = bounds(objs)
    metres_per_px = float(args.mm) / 1000.0
    size = max(mx - mn) * 1.1
    px = int(math.ceil(size / metres_per_px))
    size = px * metres_per_px
    centre = (mn + mx) / 2
    setup(px)
    min_gap = max(1, int(round(float(args.min_gap_mm) / float(args.mm))))
    tmp = tempfile.mkdtemp(prefix="silhouette_")
    report = {"source": mc.repo_rel(args.src), "sha256": mc.sha256_file(args.src),
              "heightMetres": round(mx.z - mn.z, 5), "millimetresPerPixel": float(args.mm),
              "minGapMillimetres": float(args.min_gap_mm), "views": {}}
    masks = []
    for view in args.views.split(","):
        mask = render_mask(camera(view, centre, size, max(mx - mn) * 4 + 1), os.path.join(tmp, f"{view}.png"))
        masks.append(mask)
        rows_dark = np.flatnonzero(mask.any(axis=1))
        floor = int(rows_dark.min())
        top = int(rows_dark.max())
        per_row = []
        daylight_top = None
        for r in range(floor, top + 1):
            rr = runs(mask[r], min_gap)
            if daylight_top is None and len(rr) <= 1 and r > floor + min_gap:
                daylight_top = (r - floor) * metres_per_px
            per_row.append(rr)

        def at(height):
            r = int(round(height / metres_per_px))
            if r >= len(per_row):
                return None
            rr = per_row[r]
            gaps = [(b[0] - a[1] - 1) * metres_per_px for a, b in zip(rr, rr[1:])]
            return {"heightMetres": round(height, 3), "runs": len(rr),
                    "runWidthsMetres": [round((b - a + 1) * metres_per_px, 4) for a, b in rr],
                    "gapWidthsMetres": [round(g, 4) for g in gaps]}

        samples = [at(h / 1000.0) for h in range(5, int((top - floor) * float(args.mm)) // 2, 5)]
        report["views"][view] = {
            "daylightTopMetres": None if daylight_top is None else round(daylight_top, 4),
            "daylightTopFractionOfHeight": None if daylight_top is None else round(daylight_top / (mx.z - mn.z), 3),
            "at2cm": at(0.02), "at5cm": at(0.05),
            "rows": [s for s in samples if s is not None],
        }
        print(f"[silhouette] {view}: daylight up to {daylight_top} m; 2 cm {report['views'][view]['at2cm']}")
    if args.png:
        sheet = np.concatenate([np.where(m, 0.0, 1.0) for m in masks], axis=1).astype(np.float32)
        h, w = sheet.shape
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[:, :, 0] = rgba[:, :, 1] = rgba[:, :, 2] = sheet
        img = bpy.data.images.new("masks", w, h, alpha=True)
        img.pixels.foreach_set(rgba.ravel())
        img.filepath_raw = os.path.abspath(args.png)
        img.file_format = "PNG"
        img.save()
    with open(args.out, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(report, fh, indent=1)
        fh.write("\n")


main()
