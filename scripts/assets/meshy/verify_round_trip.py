"""Round-trip check of a combined.glb against the scene it was exported from (combined.blend), for every action
the scene holds whatever its name (a copy of verify_combined.py, which checks meshy_* and retarget_* only).

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/verify_round_trip.py -- <dog-id>
      [--config <dogs.json>] [--dir <folder with combined.blend and combined.glb>] [--out <report.json>]
      [--prefixes a_,b_]   (only actions with one of these prefixes; default every action)

Opens <dir>/combined.blend, imports <dir>/combined.glb next to it, and for every animation compares every
mesh of the file with the authoring scene's mesh of the same glTF name, vertex for vertex (both keep the
approved vertex order), at the first, middle and last frame, each mesh on its own shape-key slot of the
action; also the rest pose, and the carry socket's world position at the same frames. Read-only apart from
the report.
"""

import json
import os
import sys

import bpy

sys.dont_write_bytecode = True
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc  # noqa: E402


def coords(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    ev.to_mesh_clear()
    m = np.array(ev.matrix_world)
    return co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]


def play(arm, meshes, act, idents):
    mc.assign_action(arm, act)
    if act is None:
        for ob in meshes:
            keys = ob.data.shape_keys
            if keys is not None:
                if keys.animation_data:
                    keys.animation_data.action = None
                for kb in keys.key_blocks[1:]:
                    kb.value = 0.0
        return
    mc.play_on_meshes(act, meshes, idents)


def main():
    args = mc.parse_args(["dog"], {"config": mc.DEFAULT_CONFIG, "dir": None, "out": None, "prefixes": None})
    prefixes = tuple(args.prefixes.split(",")) if args.prefixes else None
    cfg = mc.load_config(args.config)
    dog = mc.dog_entry(cfg, args.dog)
    tcfg = dog["transfer"]
    base = os.path.abspath(args.dir or mc.dog_dir(args.dog))
    blend, glb = os.path.join(base, "combined.blend"), os.path.join(base, "combined.glb")
    bpy.ops.wm.open_mainfile(filepath=blend)
    scene = bpy.context.scene
    scene.render.fps = 30
    arm_a = bpy.data.objects[tcfg["armatureName"]]
    body = tcfg["alignmentMeshes"][0]
    sock_name = (tcfg.get("carrySocket") or {}).get("node")
    sock_a = bpy.data.objects.get(sock_name) if sock_name else None
    mesh_a = [o for o in bpy.data.objects if o.type == "MESH"]
    acts_a = {a.name: a for a in bpy.data.actions}
    # Shape-key slots each side plays, read before anything is reassigned.
    idents_a = {o.name: mc.key_slot_identifier(o.data.shape_keys) for o in mesh_a if o.data.shape_keys is not None}
    before = {o.name for o in bpy.data.objects}
    acts_before = set(acts_a)
    mc.import_glb(glb)
    new = [o for o in bpy.data.objects if o.name not in before]
    arm_b = next(o for o in new if o.type == "ARMATURE")
    mesh_b = [o for o in new if o.type == "MESH"]
    idents_b = {o.name: mc.key_slot_identifier(o.data.shape_keys) for o in mesh_b if o.data.shape_keys is not None}
    sock_b = next((o for o in new if mc.strip_suffix(o.name) == sock_name), None) if sock_name else None
    acts_b = {mc.strip_suffix(a.name): a for a in bpy.data.actions if a.name not in acts_before}
    for o in (arm_a, arm_b):
        if o.animation_data:
            for t in o.animation_data.nla_tracks:
                t.mute = True
    for o in mesh_a + mesh_b:
        if o.data.shape_keys and o.data.shape_keys.animation_data:
            for t in o.data.shape_keys.animation_data.nla_tracks:
                t.mute = True
    # Pair the meshes by glTF mesh name (the blend's mesh data carry it; the importer names its data after it).
    by_mesh_b = {mc.strip_suffix(o.data.name): o for o in mesh_b}
    pairs = []
    for oa in mesh_a:
        ob = by_mesh_b.get(mc.strip_suffix(oa.data.name))
        if ob is None:
            raise SystemExit(f"mesh {oa.data.name} is not in the GLB")
        if len(oa.data.vertices) != len(ob.data.vertices):
            raise SystemExit(f"{oa.data.name}: vertex counts differ ({len(oa.data.vertices)} / {len(ob.data.vertices)})")
        pairs.append((oa.name, oa, ob))
    body_pair = next((p for p in pairs if p[0] == body or p[1].data.name == body), pairs[0])

    report = {"dog": args.dog, "glb": mc.repo_rel(glb), "glbSha256": mc.sha256_file(glb), "blend": mc.repo_rel(blend),
              "vertexCounts": [len(body_pair[1].data.vertices), len(body_pair[2].data.vertices)],
              "meshes": {n: {"glTFMesh": mc.strip_suffix(oa.data.name), "vertices": len(oa.data.vertices)} for n, oa, _ob in pairs},
              "actions": {}}
    play(arm_a, mesh_a, None, idents_a)
    play(arm_b, mesh_b, None, idents_b)
    mc.clear_pose(arm_a)
    mc.clear_pose(arm_b)
    scene.frame_set(0)
    rest = {n: round(float(np.linalg.norm(coords(oa) - coords(ob), axis=1).max()) * 1000, 5) for n, oa, ob in pairs}
    report["restMaxMm"] = max(rest.values())
    report["restMaxMmPerMesh"] = rest
    worst = 0.0
    for name, act in sorted(acts_a.items()):
        if prefixes is not None and not name.startswith(prefixes):
            continue
        other = acts_b.get(name)
        if other is None:
            report["actions"][name] = {"missingInGlb": True}
            worst = float("inf")
            continue
        play(arm_a, mesh_a, act, idents_a)
        play(arm_b, mesh_b, other, idents_b)
        f0, f1 = act.frame_range
        rows = []
        for f in sorted({f0, round((f0 + f1) / 2), f1}):
            scene.frame_set(int(f), subframe=float(f) - int(f))
            per = {n: float(np.linalg.norm(coords(oa) - coords(ob), axis=1).max()) * 1000 for n, oa, ob in pairs}
            row = {"frame": round(float(f), 3), "maxMm": round(per[body_pair[0]], 4),
                   "allMeshesMaxMm": round(max(per.values()), 4), "worstMesh": max(per, key=per.get)}
            if sock_a is not None and sock_b is not None:
                row["socketMm"] = round((sock_a.matrix_world.translation - sock_b.matrix_world.translation).length * 1000, 4)
            rows.append(row)
            worst = max(worst, row["allMeshesMaxMm"])
        report["actions"][name] = {"frames": rows, "glbFrameRange": mc.rounded(other.frame_range, 4),
                                   "blendFrameRange": mc.rounded(act.frame_range, 4)}
    report["worstMm"] = worst
    out = args.out or os.path.join(base, "combined.verify.json")
    mc.write_json(out, report)
    print(f"[verify] {args.dog}: rest {report['restMaxMm']} mm, worst over {len(report['actions'])} actions and "
          f"{len(pairs)} meshes {worst} mm -> {out}")


main()
