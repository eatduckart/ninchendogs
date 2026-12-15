"""Bake a dog's static upload for Meshy: bind-pose body, base colour only, facing +Z.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/bake_static.py -- <dog-id>
      [--config scripts/assets/meshy/dogs.json] [--out assets-source/meshy/<dog-id>/upload]
      [--pose <name>]

Reads the dog's entry in dogs.json, refuses a source whose SHA-256 differs, and writes
  <out>/static.glb            mesh + UVs + normals + one base-colour texture; no armature,
                              animation, morph targets or other maps
  <out>/bake-transform.json   the exact transform applied (and its inverse) plus checks

The source file is only read. The body is taken at its bind (rest) pose with every
morph target at zero, rotated by bakeYaw about glTF +Y (no translation or scale).

--pose <name> instead poses the dog's own armature with uploadPoses.<name> from dogs.json before
the bake (default --out assets-source/meshy/<dog-id>/upload-<name>), for a dog whose coat joins
its legs to its body so Meshy's rig check refuses the bind pose (limbs_not_separated). Each listed
leg turns about its top joint: outward (abduction, about the body's forward axis, away from the
midline) and fore and aft (fore legs forward, hind legs back, about the body's side axis); the
listed level bone of each leg turns back so the paw keeps its rest orientation (flat on the
floor). Morph targets stay at zero. After the bakeYaw rotation the body is lowered (or raised)
so its lowest point is on y = 0. bake-transform.json then also records, for stage 2: every pose
bone's local rotation and location (re-apply them to the source armature to rebuild the same
posed mesh), and every moved bone's skinning matrix in the upload frame (p_upload = S *
p_rest_upload for a vertex skinned only to that bone), with the inverse of each.
"""

import datetime
import json
import math
import os
import sys

import bpy

sys.dont_write_bytecode = True
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc  # noqa: E402


def base_colour_image(mat):
    if mat is None or mat.node_tree is None:
        raise SystemExit("body material has no node tree")
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        raise SystemExit(f"material {mat.name} has no Principled BSDF")
    sock = bsdf.inputs["Base Color"]
    if not sock.is_linked:
        return None, list(sock.default_value)
    src = sock.links[0].from_node
    if src.type != "TEX_IMAGE" or src.image is None:
        raise SystemExit(f"material {mat.name}: base colour is driven by {src.type}, expected an image")
    return src.image, None


def make_material(name, image, colour):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None and hasattr(mat, "use_nodes"):
        mat.use_nodes = True  # Blender < 5 only; 5.x materials always have nodes
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None) or nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 1.0
    if image is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = image
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = colour
    return mat


def corner_normals(me):
    if hasattr(me, "corner_normals"):
        return [Vector(cn.vector) for cn in me.corner_normals]
    me.calc_normals_split()
    return [Vector(l.normal) for l in me.loops]


# --- Optional upload pose (--pose) ---------------------------------------------------------------

def per_end(value, end):
    """A pose setting given once for every leg, or per leg end as {"fore": x, "hind": y}."""
    return float(value[end]) if isinstance(value, dict) else float(value)


def clear_animation(arm, meshes):
    """No clip may leak into the bake: unassign actions, mute NLA, rest pose, morphs at zero."""
    for owner in [arm] + [m.data.shape_keys for m in meshes if m.data.shape_keys is not None]:
        ad = owner.animation_data
        if ad is not None:
            ad.action = None
            for track in ad.nla_tracks:
                track.mute = True
    mc.clear_pose(arm)
    for m in meshes:
        if m.data.shape_keys is not None:
            for kb in m.data.shape_keys.key_blocks:
                kb.value = 0.0


def apply_upload_pose(arm, pose_cfg, R):
    """Pose the leg chains named by pose_cfg. Rotations are built in the upload frame (glTF after
    bakeYaw: +Z forward, +Y up, +X the dog's left) and carried into armature space."""
    A = arm.matrix_world.copy()
    to_arm = A.inverted() @ R.inverted()          # upload frame (Blender axes) -> armature space
    from_arm = R @ A
    legs = pose_cfg["legs"]
    heads_up = {}
    for leg in legs:
        b = arm.data.bones.get(leg["bone"])
        if b is None or arm.data.bones.get(leg["levelBone"]) is None:
            raise SystemExit(f"uploadPose names a missing bone: {leg['bone']} / {leg['levelBone']}")
        heads_up[leg["bone"]] = mc.to_gltf(from_arm @ b.head_local)
    midline = sum(h[0] for h in heads_up.values()) / len(heads_up)
    records = []
    for leg in legs:
        end = leg["end"]
        if end not in ("fore", "hind"):
            raise SystemExit(f"uploadPose leg end must be fore or hind, not {end}")
        side = 1.0 if heads_up[leg["bone"]][0] > midline else -1.0   # +1: the dog's left (+X)
        abduct = math.radians(per_end(pose_cfg["abductDegrees"], end)) * side
        spread = math.radians(per_end(pose_cfg["spreadDegrees"], end)) * (-1.0 if end == "fore" else 1.0)
        # glTF frame: +angle about +Z swings a downward leg toward +X; +angle about +X swings it toward -Z.
        W_gltf = Matrix.Rotation(spread, 4, "X") @ Matrix.Rotation(abduct, 4, "Z")
        r3 = to_arm.to_3x3()
        W_arm = (r3 @ mc.blender_from_gltf(W_gltf).to_3x3() @ r3.inverted()).to_4x4()  # rotation only
        pb = arm.pose.bones[leg["bone"]]
        h = pb.bone.head_local
        pb.matrix = Matrix.Translation(h) @ W_arm @ Matrix.Translation(-h) @ pb.bone.matrix_local
        bpy.context.view_layer.update()
        lb = arm.pose.bones[leg["levelBone"]]
        cur = lb.matrix.copy()
        lb.matrix = Matrix.Translation(cur.translation) @ lb.bone.matrix_local.to_3x3().to_4x4()
        bpy.context.view_layer.update()
        records.append({
            "bone": leg["bone"], "levelBone": leg["levelBone"], "end": end,
            "side": "left (+X)" if side > 0 else "right (-X)",
            "abductDegrees": round(math.degrees(abduct), 6), "spreadDegrees": round(math.degrees(spread), 6),
            "pivotRestUploadGltf": mc.rounded(heads_up[leg["bone"]], 7),
            "pivotNote": "R_y(yaw) * rest joint, before floorTranslation; add floorTranslation for the frame of "
                         "skinningUploadGltf, whose matrix for this bone keeps that point fixed",
            "worldRotationUploadGltf": {
                "formula": "R_x(spreadDegrees) * R_z(abductDegrees) about pivotRestUploadGltf",
                "quaternionXYZW": mc.rounded(list(W_gltf.to_quaternion()[1:]) + [W_gltf.to_quaternion()[0]], 9),
            },
        })
    return records, to_arm, from_arm


def pose_record(arm, from_arm, drop_blender):
    """Every pose bone's local channels, and the skinning matrix of each moved bone in the upload frame."""
    D = Matrix.Translation(drop_blender)
    local, skin = {}, {}
    for pb in arm.pose.bones:
        moved = (pb.location.length > 1e-7 or abs(pb.rotation_quaternion.w - 1.0) > 1e-9
                 or (pb.scale - Vector((1, 1, 1))).length > 1e-7)
        if not moved:
            continue
        local[pb.name] = {
            "rotationMode": pb.rotation_mode,
            "rotationQuaternionWXYZ": mc.rounded(pb.rotation_quaternion, 9),
            "location": mc.rounded(pb.location, 9),
            "scale": mc.rounded(pb.scale, 9),
        }
    for pb in arm.pose.bones:
        S_arm = pb.matrix @ pb.bone.matrix_local.inverted()
        if all(abs(S_arm[r][c] - (1.0 if r == c else 0.0)) < 1e-6 for r in range(4) for c in range(4)):
            continue
        S_up = mc.gltf_from_blender(D @ from_arm @ S_arm @ from_arm.inverted() @ D.inverted())
        skin[pb.name] = {"matrix4x4RowMajor": mc.matrix_rows(S_up, 9),
                         "inverseMatrix4x4RowMajor": mc.matrix_rows(S_up.inverted(), 9)}
    return local, skin


def facing_away_fraction(me):
    """Share of corner normals pointing away from their own face: custom normals that did not follow
    the pose show up here."""
    cn = corner_normals(me)
    bad = sum(1 for p in me.polygons for li in p.loop_indices if cn[li].dot(p.normal) < 0.0)
    return bad / max(1, len(cn))


def leg_weight_mask(ob, arm, bones):
    """Per vertex, the summed skin weight of the given bones and all their descendants."""
    names = set()
    for n in bones:
        b = arm.data.bones[n]
        names.add(b.name)
        names.update(c.name for c in b.children_recursive)
    idx = {vg.index for vg in ob.vertex_groups if vg.name in names}
    out = []
    for v in ob.data.vertices:
        out.append(sum(g.weight for g in v.groups if g.group in idx))
    return out


def main():
    args = mc.parse_args(["dog"], {"config": mc.DEFAULT_CONFIG, "out": None, "pose": None})
    cfg = mc.load_config(args.config)
    dog = mc.dog_entry(cfg, args.dog)
    pose_cfg = None
    if args.pose:
        pose_cfg = dog.get("uploadPoses", {}).get(args.pose)
        if pose_cfg is None:
            raise SystemExit(f"no uploadPoses.{args.pose} for {args.dog} in the registry")
    src = mc.repo_path(dog["source"]["path"])
    digest = mc.sha256_file(src)
    if digest != dog["source"]["sha256"]:
        raise SystemExit(f"source hash mismatch for {dog['source']['path']}: {digest}")
    folder = f"upload-{args.pose}" if args.pose else "upload"
    out_dir = os.path.abspath(args.out or os.path.join(mc.REPO_ROOT, "assets-source", "meshy", args.dog, folder))
    os.makedirs(out_dir, exist_ok=True)
    out_glb = os.path.join(out_dir, "static.glb")
    out_json = os.path.join(out_dir, "bake-transform.json")

    mc.reset_scene()
    mc.import_glb(src)
    scene = bpy.context.scene

    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if len(arms) != 1:
        raise SystemExit(f"expected one armature, found {len(arms)}")
    arm = arms[0]
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    joints = len(arm.data.bones)
    clips = len(bpy.data.actions)
    expected = dog["source"]
    if joints != expected["joints"] or clips != expected["clips"]:
        raise SystemExit(f"source has {joints} joints / {clips} clips, registry says "
                         f"{expected['joints']} / {expected['clips']}")

    yaw = mc.bake_yaw(dog)
    R = Matrix.Rotation(yaw, 4, "Z")  # Blender +Z == glTF +Y, same handedness

    # Body-axis check from rest joint heads (fore midpoint minus hind midpoint).
    def mid(names):
        pts = []
        for n in names:
            b = arm.data.bones.get(n)
            if b is None:
                raise SystemExit(f"bodyAxisJoints names a missing joint: {n}")
            pts.append(arm.matrix_world @ b.head_local)
        return sum(pts, Vector()) / len(pts)

    axis_src = mid(dog["bodyAxisJoints"]["fore"]) - mid(dog["bodyAxisJoints"]["hind"])
    axis_out = R.to_3x3() @ axis_src
    g_src, g_out = mc.to_gltf(axis_src), mc.to_gltf(axis_out)
    src_heading = math.degrees(math.atan2(g_src[0], g_src[2]))
    out_heading = math.degrees(math.atan2(g_out[0], g_out[2]))

    # Same-topology meshes (e.g. a duplicate coat) and how far they differ, for the record.
    body_objs = []
    for name in dog["bodyMeshes"]:
        hits = mc.find_mesh_objects(name)
        if len(hits) != 1:
            raise SystemExit(f"body mesh '{name}' matched {len(hits)} objects: {[h.name for h in hits]}")
        body_objs.append((name, hits[0]))

    twins = []
    for name, ob in body_objs:
        for other in bpy.data.objects:
            if other is ob or other.type != "MESH" or len(other.data.vertices) != len(ob.data.vertices):
                continue
            dmax = max((a.co - b.co).length for a, b in zip(ob.data.vertices, other.data.vertices))
            twins.append({"body": name, "other": other.name, "maxVertexDistanceMetres": round(dmax, 7)})

    # Optional upload pose on the dog's own armature (morphs at zero, no clip assigned).
    pose_legs = None
    rest_eval_err = None
    if pose_cfg is not None:
        clear_animation(arm, [ob for _, ob in body_objs])
        arm.data.pose_position = "POSE"
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        rest_eval_err = 0.0
        for _, ob in body_objs:  # the armature at rest must reproduce the basis positions exactly
            ev_me = ob.evaluated_get(dg).to_mesh()
            basis = ob.data.shape_keys.reference_key.data if ob.data.shape_keys else ob.data.vertices
            for a, b in zip(ev_me.vertices, basis):
                rest_eval_err = max(rest_eval_err, (a.co - b.co).length)
            ob.evaluated_get(dg).to_mesh_clear()
        pose_legs, to_arm, from_arm = apply_upload_pose(arm, pose_cfg, R)
        leg_mask = {name: leg_weight_mask(ob, arm, [l["bone"] for l in pose_cfg["legs"]]) for name, ob in body_objs}

    # Build the static copy.
    static_objs = []
    mesh_records = []
    normal_err = 0.0
    follow = {}
    for name, ob in body_objs:
        if pose_cfg is None:
            me = ob.data.copy()
            me.name = f"{name}_static"
            if me.shape_keys is not None:
                basis = me.shape_keys.reference_key
                co = [0.0] * (len(me.vertices) * 3)
                basis.data.foreach_get("co", co)
                me.vertices.foreach_set("co", co)
        else:
            dg = bpy.context.evaluated_depsgraph_get()
            rest_co = [Vector(v.co) for v in (ob.data.shape_keys.reference_key.data if ob.data.shape_keys
                                              else ob.data.vertices)]
            me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            me.name = f"{name}_static"
            moved = [(v.co - r).length for v, r in zip(me.vertices, rest_co)]
            mask = leg_mask[name]
            still = [d for d, w in zip(moved, mask) if w == 0.0]
            follow[name] = {
                "verticesOnPosedLegs": sum(1 for w in mask if w > 0.0),
                "maxMoveMetres": round(max(moved), 6),
                "maxMoveOfVerticesWithNoLegWeightMetres": round(max(still) if still else 0.0, 9),
                "cornerNormalsFacingAwayFromTheirFaceRest": round(facing_away_fraction(ob.data), 6),
                "cornerNormalsFacingAwayFromTheirFacePosed": round(facing_away_fraction(me), 6),
            }
        new_ob = bpy.data.objects.new(f"{name}_static", me)
        scene.collection.objects.link(new_ob)
        if me.shape_keys is not None:
            new_ob.shape_key_clear()
        before = corner_normals(me)
        me.transform(ob.matrix_world)
        me.transform(R)
        me.update()
        after = corner_normals(me)
        rot3 = (R @ ob.matrix_world).to_3x3()
        for nb, na in zip(before[::97], after[::97]):
            normal_err = max(normal_err, ((rot3 @ nb).normalized() - na.normalized()).length)
        img, colour = base_colour_image(ob.active_material)
        me.materials.clear()
        me.materials.append(make_material(f"{args.dog}_base_colour", img, colour))
        me.calc_loop_triangles()
        mesh_records.append({
            "gltfMesh": name,
            "blenderObject": ob.name,
            "vertices": len(me.vertices),
            "triangles": len(me.loop_triangles),
            "baseColourImage": None if img is None else {"name": img.name, "size": list(img.size)},
        })
        static_objs.append(new_ob)

    # Custom normals that did not follow the pose turn away from their faces.
    pose_normals_stale = any(f["cornerNormalsFacingAwayFromTheirFacePosed"]
                             > f["cornerNormalsFacingAwayFromTheirFaceRest"] + 0.01 for f in follow.values())
    if normal_err > 0.05 or pose_normals_stale:  # a missed rotation shows up as ~2*sin(yaw/2), not 1e-3 rounding
        # Custom normals did not follow the rotation: fall back to computed smooth normals.
        for ob in static_objs:
            with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
                bpy.ops.mesh.customdata_custom_splitnormals_clear()

    # Bounds of the result in glTF coordinates.
    def static_bounds():
        lo = Vector((1e9, 1e9, 1e9))
        hi = Vector((-1e9, -1e9, -1e9))
        for ob in static_objs:
            for v in ob.data.vertices:
                for i in range(3):
                    lo[i] = min(lo[i], v.co[i])
                    hi[i] = max(hi[i], v.co[i])
        return lo, hi

    mn, mx = static_bounds()
    drop = Vector((0.0, 0.0, 0.0))
    pose_block = None
    if pose_cfg is not None:
        # The posed legs no longer reach the floor exactly: put the lowest point back on y = 0.
        drop = Vector((0.0, 0.0, -mn.z))
        for ob in static_objs:
            ob.data.transform(Matrix.Translation(drop))
            ob.data.update()
        mn, mx = static_bounds()
        local, skin = pose_record(arm, from_arm, drop)
        pose_block = {
            "name": args.pose,
            "registry": pose_cfg,
            "armature": arm.name,
            "legs": pose_legs,
            "poseBonesLocal": local,
            "poseBonesLocalNote": "Blender pose-bone channels (rest-relative, bone space) of the source armature as "
                                  "this script imports it (glTF importer, guess_original_bind_pose); setting them "
                                  "on that armature rebuilds this posed mesh",
            "skinningUploadGltf": skin,
            "skinningNote": "p_upload = S * p_rest_upload for a vertex skinned only to that bone, where "
                            "p_rest_upload = R_y(yaw) * p_source + floorTranslation (the bind pose in the upload "
                            "frame); a blended vertex takes the weighted sum (linear blend skinning). Bones not "
                            "listed are not moved (S = identity). inverseMatrix4x4RowMajor undoes a single-bone "
                            "transform",
            "floorTranslationGltf": mc.rounded(mc.to_gltf(drop), 9),
            "restEvaluationMaxErrorMetres": round(rest_eval_err, 9),
            "follow": follow,
        }

    keep = set(static_objs)
    for ob in list(bpy.data.objects):
        if ob not in keep:
            bpy.data.objects.remove(ob, do_unlink=True)
    for ob in static_objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = static_objs[0]

    bounds_gltf = {
        "min": mc.rounded([mn.x, mn.z, -mx.y]),
        "max": mc.rounded([mx.x, mx.z, -mn.y]),
    }

    mc.export_glb(out_glb)

    c, s = math.cos(yaw), math.sin(yaw)
    record = {
        "schemaVersion": 1,
        "dog": args.dog,
        "date": datetime.date.today().isoformat(),
        "blender": bpy.app.version_string,
        "source": {"path": mc.repo_rel(src), "sha256": digest, "joints": joints, "clips": clips},
        "bodyMeshes": mesh_records,
        "leftOut": dog.get("leftOut", {}),
        "sameTopologyMeshes": twins,
        "pose": ("bind (rest) pose; armature removed; every morph target at zero (basis positions)"
                 if pose_block is None else
                 f"upload pose '{args.pose}' on the source armature (legs only, see uploadPose); armature removed; "
                 "every morph target at zero"),
        "transform": {
            "space": "glTF: right-handed, +Y up, metres",
            "formula": ("p_static = R_y(yaw) * p_source (also applied to normals); no translation, no scale"
                        if pose_block is None else
                        "p_static = Pose(R_y(yaw) * p_source + floorTranslation), where Pose is the linear-blend "
                        "skinning of uploadPose.skinningUploadGltf; the yaw part below is the same as for the "
                        "bind-pose upload"),
            "derivation": f"yaw = yawFromForward('{dog.get('modelForward', '-Z')}') + visualYawRadians "
                          f"({dog.get('visualYawRadians', 0.0)!r}), normalised to (-pi, pi]",
            "yawRadians": yaw,
            "yawDegrees": math.degrees(yaw),
            "quaternionXYZW": [0.0, math.sin(yaw / 2), 0.0, math.cos(yaw / 2)],
            "matrix4x4RowMajor": [[c, 0.0, s, 0.0], [0.0, 1.0, 0.0, 0.0], [-s, 0.0, c, 0.0], [0.0, 0.0, 0.0, 1.0]],
            "inverse": {
                "yawRadians": -yaw,
                "quaternionXYZW": [0.0, -math.sin(yaw / 2), 0.0, math.cos(yaw / 2)],
                "matrix4x4RowMajor": [[c, 0.0, -s, 0.0], [0.0, 1.0, 0.0, 0.0], [s, 0.0, c, 0.0], [0.0, 0.0, 0.0, 1.0]],
            },
        },
        "checks": {
            "bodyAxisJoints": dog["bodyAxisJoints"],
            "bodyHeadingSourceDegrees": round(src_heading, 3),
            "bodyHeadingStaticDegrees": round(out_heading, 3),
            "headingNote": "atan2(x, z) of (fore - hind) in glTF; 0 means facing +Z",
            "boundsGltf": bounds_gltf,
            "heightMetres": round(mx.z - mn.z, 6),
            "registryHeightMetres": dog["heightMeters"],
            "normalsMaxErrorAfterRotation": round(normal_err, 6),
            "customNormalsCleared": normal_err > 0.05 or pose_normals_stale,
        },
        "output": {
            "path": os.path.relpath(out_glb, mc.REPO_ROOT).replace("\\", "/"),
            "bytes": os.path.getsize(out_glb),
            "sha256": mc.sha256_file(out_glb),
        },
    }
    if pose_block is not None:
        record["uploadPose"] = pose_block
    with open(out_json, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(record, fh, indent=2)
        fh.write("\n")
    print(f"[bake] {args.dog}: yaw {math.degrees(yaw):.4f} deg, heading {src_heading:.3f} -> {out_heading:.3f} deg, "
          f"height {mx.z - mn.z:.4f} m, normals err {normal_err:.2e}, wrote {out_glb}")


main()
