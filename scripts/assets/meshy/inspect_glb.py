"""Inspect a dog GLB in Blender (read-only) and write a JSON report.

Usage:
  blender --background --factory-startup --python inspect_glb.py -- <in.glb> <out.json>

Reports objects, meshes (counts, materials, shape keys, world bounds at rest),
materials and the textures wired into them, armature bones (rest heads in glTF
coordinates) and actions. Nothing is written next to the input file.
"""

import json
import os
import sys

import bpy

sys.dont_write_bytecode = True
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc  # noqa: E402


def argv_after_dashes():
    argv = sys.argv
    return argv[argv.index("--") + 1:] if "--" in argv else []


def to_gltf(v):
    # Blender Z-up (x, y, z) -> glTF Y-up (x, z, -y)
    return [round(v.x, 6), round(v.z, 6), round(-v.y, 6)]


def material_report(mat):
    out = {"name": mat.name, "textures": []}
    if not mat.use_nodes or mat.node_tree is None:
        return out
    for node in mat.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image is not None:
            targets = []
            for link in mat.node_tree.links:
                if link.from_node == node:
                    targets.append(f"{link.to_node.type}:{link.to_socket.name}")
            img = node.image
            out["textures"].append({
                "image": img.name,
                "size": list(img.size),
                "colorspace": img.colorspace_settings.name,
                "to": targets,
            })
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is not None:
        bc = bsdf.inputs.get("Base Color")
        if bc is not None and not bc.is_linked:
            out["base_color_value"] = [round(c, 4) for c in bc.default_value]
    out["blend_method"] = getattr(mat, "surface_render_method", None)
    return out


def main():
    args = argv_after_dashes()
    if len(args) < 2:
        raise SystemExit("usage: -- <in.glb> <out.json>")
    src, dst = args[0], args[1]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)

    # Put every armature in rest pose so evaluated meshes are the bind pose.
    for ob in bpy.data.objects:
        if ob.type == "ARMATURE":
            ob.data.pose_position = "REST"
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()

    report = {"source": mc.repo_rel(src), "objects": [], "materials": [], "armatures": [], "actions": []}
    scene_min = Vector((1e9, 1e9, 1e9))
    scene_max = Vector((-1e9, -1e9, -1e9))

    for ob in bpy.data.objects:
        entry = {
            "name": ob.name,
            "type": ob.type,
            "parent": ob.parent.name if ob.parent else None,
            "parent_type": ob.parent_type if ob.parent else None,
            "hide_render": ob.hide_render,
            "matrix_world": [[round(x, 6) for x in row] for row in ob.matrix_world],
            "modifiers": [f"{m.type}:{m.name}" for m in ob.modifiers],
        }
        if ob.type == "MESH":
            me = ob.data
            me.calc_loop_triangles()
            entry.update({
                "mesh": me.name,
                "vertices": len(me.vertices),
                "polygons": len(me.polygons),
                "triangles": len(me.loop_triangles),
                "materials": [m.name if m else None for m in me.materials],
                "uv_layers": [uv.name for uv in me.uv_layers],
                "color_attributes": [a.name for a in me.color_attributes],
                "vertex_groups": len(ob.vertex_groups),
                "shape_keys": [kb.name for kb in me.shape_keys.key_blocks] if me.shape_keys else [],
            })
            ev = ob.evaluated_get(depsgraph)
            em = ev.to_mesh()
            mn = Vector((1e9, 1e9, 1e9))
            mx = Vector((-1e9, -1e9, -1e9))
            mw = ev.matrix_world
            for v in em.vertices:
                w = mw @ v.co
                for i in range(3):
                    mn[i] = min(mn[i], w[i])
                    mx[i] = max(mx[i], w[i])
            ev.to_mesh_clear()
            entry["rest_bounds_blender"] = {"min": [round(c, 5) for c in mn], "max": [round(c, 5) for c in mx]}
            for i in range(3):
                scene_min[i] = min(scene_min[i], mn[i])
                scene_max[i] = max(scene_max[i], mx[i])
        report["objects"].append(entry)

    for mat in bpy.data.materials:
        report["materials"].append(material_report(mat))

    for ob in bpy.data.objects:
        if ob.type != "ARMATURE":
            continue
        bones = []
        for b in ob.data.bones:
            head = ob.matrix_world @ b.head_local
            tail = ob.matrix_world @ b.tail_local
            bones.append({
                "name": b.name,
                "parent": b.parent.name if b.parent else None,
                "head_gltf": to_gltf(head),
                "tail_gltf": to_gltf(tail),
            })
        report["armatures"].append({"name": ob.name, "bone_count": len(bones), "bones": bones})

    for act in bpy.data.actions:
        rng = act.frame_range
        report["actions"].append({"name": act.name, "frame_range": [round(rng[0], 3), round(rng[1], 3)]})

    report["scene_rest_bounds_blender"] = {
        "min": [round(c, 5) for c in scene_min],
        "max": [round(c, 5) for c in scene_max],
    }
    report["scene_rest_bounds_gltf"] = {
        "min": to_gltf(Vector((scene_min.x, scene_max.y, scene_min.z))),
        "max": to_gltf(Vector((scene_max.x, scene_min.y, scene_max.z))),
    }
    report["images"] = [{"name": i.name, "size": list(i.size)} for i in bpy.data.images]

    with open(dst, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1)
    print(f"[inspect] wrote {dst}")


main()
