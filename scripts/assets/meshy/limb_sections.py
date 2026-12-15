"""Cut a dog mesh with horizontal planes and count the separate outlines at each height.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/limb_sections.py -- <in.glb> <out.json>
      [--step 0.01] [--max-fraction 0.6] [--min-perimeter 0.01]

Why: Meshy's rig check refuses a model whose "arms or legs touch the body or each other".
Near the floor a standing quadruped should cut into four separate outlines, one per leg.
Fewer outlines at a height mean the surface (often long fur) joins legs there. Seam
vertices are welded first (1 micron) so UV splits do not break outlines apart. Outlines
shorter than --min-perimeter are ignored as stray fur. Coordinates in the report are glTF
(x right, y up, z forward). Read-only: nothing is written next to the input.
"""

import json
import os
import sys

import bmesh
import bpy

sys.dont_write_bytecode = True
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc  # noqa: E402


def welded_world_bmesh():
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new()
    for ob in bpy.data.objects:
        if ob.type != "MESH" or ob.hide_render:
            continue
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        tmp = bmesh.new()
        tmp.from_mesh(me)
        tmp.transform(ev.matrix_world)
        me_tmp = bpy.data.meshes.new("tmp")
        tmp.to_mesh(me_tmp)
        tmp.free()
        bm.from_mesh(me_tmp)
        bpy.data.meshes.remove(me_tmp)
        ev.to_mesh_clear()
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    return bm


def sections(bm, h, min_perimeter):
    z = np.array([v.co.z for v in bm.verts])
    crossing = {}
    for e in bm.edges:
        a, b = e.verts[0].index, e.verts[1].index
        if (z[a] - h) * (z[b] - h) < 0:
            t = (h - z[a]) / (z[b] - z[a])
            pa, pb = e.verts[0].co, e.verts[1].co
            crossing[e.index] = (pa.x + t * (pb.x - pa.x), pa.y + t * (pb.y - pa.y))
    parent = {k: k for k in crossing}

    def find(k):
        while parent[k] != k:
            parent[k] = parent[parent[k]]
            k = parent[k]
        return k

    segments = []
    for f in bm.faces:
        ids = [e.index for e in f.edges if e.index in crossing]
        for i in range(1, len(ids)):
            ra, rb = find(ids[0]), find(ids[i])
            if ra != rb:
                parent[ra] = rb
        if len(ids) >= 2:
            segments.append((ids[0], ids[1]))
    groups = {}
    for k in crossing:
        groups.setdefault(find(k), []).append(k)
    perim = {}
    for a, b in segments:
        r = find(a)
        pa, pb = np.array(crossing[a]), np.array(crossing[b])
        perim[r] = perim.get(r, 0.0) + float(np.linalg.norm(pa - pb))
    out = []
    for r, ks in groups.items():
        p = perim.get(r, 0.0)
        if p < min_perimeter:
            continue
        pts = np.array([crossing[k] for k in ks])
        # Blender (x, y) on the plane -> glTF (x, z = -y)
        gx, gz = pts[:, 0], -pts[:, 1]
        out.append({
            "perimeterMetres": round(p, 4),
            "centre": [round(float(gx.mean()), 4), round(float(gz.mean()), 4)],
            "xRange": [round(float(gx.min()), 4), round(float(gx.max()), 4)],
            "zRange": [round(float(gz.min()), 4), round(float(gz.max()), 4)],
        })
    out.sort(key=lambda o: (-o["centre"][1], o["centre"][0]))
    return out


def main():
    args = mc.parse_args(["src", "out"], {"step": "0.01", "max_fraction": "0.6", "min_perimeter": "0.01"})
    mc.reset_scene()
    mc.import_glb(os.path.abspath(args.src))
    for ob in bpy.data.objects:
        if ob.type == "ARMATURE":
            ob.data.pose_position = "REST"
    bpy.context.view_layer.update()
    bm = welded_world_bmesh()
    zs = [v.co.z for v in bm.verts]
    z0, z1 = min(zs), max(zs)
    step = float(args.step)
    rows = []
    h = z0 + step
    while h <= z0 + (z1 - z0) * float(args.max_fraction) + 1e-9:
        outlines = sections(bm, h, float(args.min_perimeter))
        rows.append({"heightMetres": round(h - z0, 4), "outlines": len(outlines), "detail": outlines})
        h += step
    report = {"source": mc.repo_rel(args.src), "sha256": mc.sha256_file(args.src),
              "weldedVertices": len(bm.verts), "faces": len(bm.faces),
              "heightMetres": round(z1 - z0, 4), "stepMetres": step,
              "minPerimeterMetres": float(args.min_perimeter), "sections": rows}
    bm.free()
    with open(args.out, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(report, fh, indent=1)
        fh.write("\n")
    print("[limb_sections] " + " ".join(f"{r['heightMetres']:.2f}:{r['outlines']}" for r in rows))


main()
