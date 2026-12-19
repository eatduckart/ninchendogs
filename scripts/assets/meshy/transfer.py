"""Stage 2 of the Meshy re-rig: carry the Meshy skeleton onto a dog's approved meshes.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/transfer.py -- <dog-id>
      [--config scripts/assets/meshy/dogs.json] [--out assets-source/meshy/<dog-id>]
      [--include-held] [--skip-retarget] [--stop-after align|weights|clips|retarget]
      [--only-retarget clip,clip] [--skip-library] [--only-library id,id] [--method skin-fit|constraints]
      [--follow rotation|transforms] [--no-ik]
                                                     (development: a subset, nothing exported)

Reads, per dog, only what dogs.json and the stage-1 records name:
  source GLB (pinned by SHA-256, read-only)       approved meshes, textures, shape keys, legacy rig + clips
  <dog>/rig/rigged-character.glb                   Meshy skeleton and its skinned (throwaway-texture) mesh
  <dog>/rig/rig-transform.json                     upload-to-rig translation, and which upload the rig came
                                                   from (upload.folder: upload/ or a posed upload-<name>/)
  <dog>/<upload folder>/bake-transform.json        the stage-1 orientation (and, for a posed upload, the
                                                   upload pose), undone here
  <dog>/clips/<id>-<slug>.glb                      Meshy library clips (held-back ones are skipped)
Writes:
  <dog>/combined.glb            approved meshes + shape keys + textures on the Meshy skeleton, with every
                                meshy_* clip and every retarget_* clip, 30 fps keys
  <dog>/combined.summary.json   bones, actions and durations, plus every check below
  <dog>/combined.blend          the same scene, editable (for Blender authoring of missing motion)
  <dog>/combined.verify.json    verify_combined.py: the written GLB against this scene, every action

Steps: (1) undo the stage-1 orientation on the Meshy rig and measure how well the meshes line up
(nearest-vertex distances and landmarks, in mm). For a posed upload (stage 1 --pose: legs turned so
Meshy's rig check could see them), the Meshy rig's rest pose is that pose: the legacy armature is put in
the same pose (uploadPose.poseBonesLocal) to line the meshes up, then every Meshy joint is moved back with
the inverse skinning matrix of the legacy bone that skins most of the same coat, and every Meshy vertex
goes back to the rest position of the approved vertex it sits on. The rest pose of the result is the
approved model's own stance; only joint positions change (Meshy joints keep their rest orientation), so
the library clips' rotations play from that stance. (2) Data Transfer of vertex-group weights from the
Meshy mesh to every approved mesh (nearest face, interpolated), normalised and limited to 4 influences;
per mesh the registry may instead copy a same-topology mesh's new weights vertex for vertex ('copy'),
transfer from another approved mesh's new weights ('transferFrom'), rename its legacy weights
('legacy-map') or bind it rigidly; then the Meshy mesh is dropped; (3) the CarrySocket node becomes an
empty on the Meshy head bone; (4) library clips become actions; (5) retarget.py bakes the legacy
signature clips onto the Meshy skeleton, with every approved mesh's morph channels; (6) Blender export,
then graft-glb.mjs puts the approved mesh accessors, materials, textures, samplers, images and node
extras back byte for byte (a Blender round trip alone recomputes normals and morph normals), compare-glb.mjs
decode-checks the approved core against the source, and verify_combined.py replays every action from the
file against this scene, every mesh.

A dog without a Meshy rig is skipped with a message (exit code 0): nothing is written for it.
Nothing in this file names a dog; all dog facts come from dogs.json.
"""

import datetime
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
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc  # noqa: E402

FPS = 30
STAGES = ("align", "weights", "clips", "retarget")
IDENTITY_TOL = 1e-6        # a legacy skinning matrix closer than this to identity counts as unmoved
JOINT_SHELL_M = 0.015      # a joint's legacy skin: the approved surface within its nearest distance + this
JOINT_MOVED_MIN = 0.2      # a joint moves back only when posed legacy bones carry at least this share of it
                           # (keeps joints deep in the body, which pick up a little far shoulder or thigh skin, exact)


def log(msg):
    print(f"[transfer] {msg}", flush=True)


# --- Inputs ---------------------------------------------------------------------------------

def dog_inputs(dog_id, dog):
    base = mc.dog_dir(dog_id)
    paths = {
        "source": mc.repo_path(dog["source"]["path"]),
        "rig": os.path.join(base, "rig", "rigged-character.glb"),
        "rigTransform": os.path.join(base, "rig", "rig-transform.json"),
        "clips": os.path.join(base, "clips"),
    }
    folder = "upload"
    if os.path.exists(paths["rigTransform"]):
        folder = (mc.read_json(paths["rigTransform"]).get("upload") or {}).get("folder") or "upload"
    paths["bakeTransform"] = os.path.join(base, folder, "bake-transform.json")
    missing = [k for k in ("rig", "rigTransform", "bakeTransform") if not os.path.exists(paths[k])]
    return paths, missing


def source_to_blender_matrix(bake, rig_tf):
    """Matrix taking the Meshy rig frame to the source frame, in Blender axes.

    Stage 1: p_rig = R_y(yaw) p_source + t (glTF). Inverse: p_source = R_y(-yaw) (p_rig - t).
    A posed upload was also lowered by floorTranslation after the pose (p_rig = Pose(R_y(yaw) p_source
    + floorTranslation) + t); undoing the translation and the yaw puts the rig on the source armature in
    the same pose (R_y commutes with a translation along y): p_posed_source = R_y(-yaw) (p_rig - t - floor).
    """
    yaw = float(bake["transform"]["yawRadians"])
    t = rig_tf["uploadToRig"]["translation"]
    if rig_tf["uploadToRig"].get("rotation", "none") != "none" or float(rig_tf["uploadToRig"].get("scale", 1)) != 1:
        raise SystemExit("rig-transform.json has a rotation or scale; only a translation is handled")
    floor = (bake.get("uploadPose") or {}).get("floorTranslationGltf", [0.0, 0.0, 0.0])
    if abs(floor[0]) > 1e-12 or abs(floor[2]) > 1e-12:
        raise SystemExit("floorTranslationGltf is not along y; it would not commute with the yaw")
    total = [t[i] + floor[i] for i in range(3)]
    g = Matrix.Rotation(-yaw, 4, "Y") @ Matrix.Translation(Vector((-total[0], -total[1], -total[2])))
    return mc.blender_from_gltf(g), yaw, t, floor


# --- Import ---------------------------------------------------------------------------------

def new_objects(before):
    return [o for o in bpy.data.objects if o.name not in before]


def import_source(path, gltf):
    """Import the approved GLB. Returns the armature (or None), {glTF node name: mesh object}, the legacy
    actions and {node: KEY-slot identifier the clips use for that mesh}. Nothing the importer assigned
    stays active (no action, NLA muted), so rest poses are rest poses and morphs read zero."""
    before = {o.name for o in bpy.data.objects}
    acts_before = {a.name for a in bpy.data.actions}
    mc.import_glb(path)
    objs = new_objects(before)
    arms = [o for o in objs if o.type == "ARMATURE"]
    if len(arms) > 1:
        raise SystemExit(f"source has {len(arms)} armatures; one is expected")
    meshes = {}
    for idx, node in enumerate(gltf.get("nodes", [])):
        if "mesh" not in node:
            continue
        mesh_name = gltf["meshes"][node["mesh"]].get("name", f"mesh{node['mesh']}")
        hits = [o for o in objs if o.type == "MESH" and mc.strip_suffix(o.data.name) == mesh_name]
        if len(hits) != 1:
            raise SystemExit(f"source mesh '{mesh_name}' (node '{node.get('name')}') matched {len(hits)} objects")
        meshes[node.get("name", mesh_name)] = {"object": hits[0], "mesh": mesh_name, "node": idx}
    # The importer also makes an empty for some skinned-mesh nodes; those carry nothing.
    for o in objs:
        if o.type == "EMPTY" and not o.children:
            bpy.data.objects.remove(o, do_unlink=True)
    actions = [a for a in bpy.data.actions if a.name not in acts_before]
    key_idents = {n: mc.key_slot_identifier(m["object"].data.shape_keys)
                  for n, m in meshes.items() if m["object"].data.shape_keys is not None}
    mc.silence_animation(arms + [m["object"].data.shape_keys for m in meshes.values()])
    for m in meshes.values():
        if m["object"].data.shape_keys is not None:
            for kb in m["object"].data.shape_keys.key_blocks[1:]:
                kb.value = 0.0
    return (arms[0] if arms else None), meshes, actions, key_idents


def import_meshy_rig(path):
    """Import the Meshy rigged character and put its rest pose where glTF puts it.

    Blender's importer places the armature object at the skin's root node (Meshy's
    'purebind_armature', half the delivery height above the floor) but builds the bone rest pose from
    the inverse bind matrices as if they were in armature space, and parents the mesh to the armature:
    the whole rest pose sits one root-node offset too high, and imported clips compensate on the root
    bone. This moves the armature object to the origin (glTF bind pose: mesh on the floor, joints where
    the file puts them) and returns the offset so clips can be corrected the same way.
    """
    before = {o.name for o in bpy.data.objects}
    acts_before = {a.name for a in bpy.data.actions}
    mc.import_glb(path)
    objs = new_objects(before)
    arms = [o for o in objs if o.type == "ARMATURE"]
    meshes = [o for o in objs if o.type == "MESH"]
    if len(arms) != 1 or len(meshes) != 1:
        raise SystemExit(f"Meshy rig: expected one armature and one mesh, found {len(arms)} and {len(meshes)}")
    arm, mesh = arms[0], meshes[0]
    offset = arm.matrix_world.copy()
    loc, rot, scale = offset.decompose()
    if rot.angle > 1e-9 or (scale - Vector((1, 1, 1))).length > 1e-9:
        raise SystemExit("Meshy armature object has a rotation or scale; only a translation is handled")
    arm.matrix_world = Matrix.Identity(4)
    # The importer also poses the bones at the file's node transforms, which carry the same offset:
    # clear that pose so the rest pose and the unanimated pose agree.
    mc.clear_pose(arm)
    for a in [a for a in bpy.data.actions if a.name not in acts_before]:
        bpy.data.actions.remove(a)
    if arm.animation_data:
        arm.animation_data_clear()
    bpy.context.view_layer.update()
    return arm, mesh, offset


# --- Geometry checks ----------------------------------------------------------------------------

def world_coords(ob, evaluated=True):
    if evaluated:
        dg = bpy.context.evaluated_depsgraph_get()
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3, dtype=np.float64)
        me.vertices.foreach_get("co", co)
        ev.to_mesh_clear()
        m = np.array(ev.matrix_world)
    else:
        me = ob.data
        co = np.empty(len(me.vertices) * 3, dtype=np.float64)
        me.vertices.foreach_get("co", co)
        m = np.array(ob.matrix_world)
    co = co.reshape(-1, 3)
    return co @ m[:3, :3].T + m[:3, 3]


def basis_coords(ob):
    """The approved rest positions of a mesh object (basis shape key, or the vertices), world frame."""
    keys = ob.data.shape_keys
    n = len(ob.data.vertices)
    co = np.empty(n * 3)
    (keys.reference_key.data if keys is not None else ob.data.vertices).foreach_get("co", co)
    m = np.array(ob.matrix_world)
    return co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]


def kd_tree(pts):
    tree = KDTree(len(pts))
    for i, p in enumerate(pts):
        tree.insert(p, i)
    tree.balance()
    return tree


def body_axes(yaw):
    """Forward, up and right of the body in the source frame, Blender axes."""
    fwd = Matrix.Rotation(-yaw, 3, "Z") @ Vector((0.0, -1.0, 0.0))  # glTF +Z is Blender -Y
    up = Vector((0.0, 0.0, 1.0))
    return np.array(fwd), np.array(up), np.array(fwd.cross(up))


def landmarks(pts, fwd, up, right):
    f, u, s = pts @ fwd, pts @ up, pts @ right
    out = {}
    tip = f.max()
    out["noseTip"] = pts[f > tip - 0.002].mean(axis=0)
    rear = f < f.min() + 0.2 * (f.max() - f.min())
    top = u[rear].max()
    out["tailTip"] = pts[rear & (u > top - 0.002)].mean(axis=0)
    low = u < u.min() + 0.010
    f_mid = 0.5 * (f[low].min() + f[low].max())
    s_mid = np.median(s[low])
    for name, fsel, ssel in (("pawForeLeft", f >= f_mid, s < s_mid), ("pawForeRight", f >= f_mid, s >= s_mid),
                             ("pawHindLeft", f < f_mid, s < s_mid), ("pawHindRight", f < f_mid, s >= s_mid)):
        sel = low & fsel & ssel
        out[name] = pts[sel].mean(axis=0) if sel.any() else None
    return out


def alignment_report(source_meshes, meshy_mesh, yaw, what=None):
    src = np.concatenate([world_coords(m["object"]) for m in source_meshes])
    body = world_coords(source_meshes[0]["object"])
    tgt = world_coords(meshy_mesh)
    tree = kd_tree(tgt)
    found = [tree.find(p) for p in body]
    d = np.array([f[2] for f in found])
    corr = np.array([f[1] for f in found], dtype=np.int64)
    fwd, up, right = body_axes(yaw)
    lm_src = landmarks(body, fwd, up, right)
    lm_tgt = landmarks(tgt, fwd, up, right)
    lms = {}
    for k in lm_src:
        if lm_src[k] is None or lm_tgt[k] is None:
            lms[k] = None
            continue
        lms[k] = {"approvedGltf": mc.rounded(mc.to_gltf(lm_src[k]), 5), "meshyGltf": mc.rounded(mc.to_gltf(lm_tgt[k]), 5),
                  "residualMm": round(float(np.linalg.norm(lm_src[k] - lm_tgt[k])) * 1000, 3)}

    def bounds(p):
        mn, mx = p.min(axis=0), p.max(axis=0)
        return {"minGltf": mc.rounded([mn[0], mn[2], -mx[1]], 5), "maxGltf": mc.rounded([mx[0], mx[2], -mn[1]], 5)}

    bb_src, bb_tgt = bounds(body), bounds(tgt)
    bb_res = max(abs(a - b) for k in ("minGltf", "maxGltf") for a, b in zip(bb_src[k], bb_tgt[k]))
    return corr, {
        "method": what or ("approved body mesh at rest (shape keys at zero) against the Meshy rig mesh after the inverse "
                           "of the stage-1 transform; nearest Meshy vertex for every approved vertex; landmarks computed "
                           "the same way on both meshes (nose: most forward 2 mm; tail: highest point of the rear "
                           "fifth; paws: centroid of the lowest 10 mm in each quarter)"),
        "nearestVertexMm": {"max": round(float(d.max()) * 1000, 4), "p99": round(float(np.percentile(d, 99)) * 1000, 4),
                            "mean": round(float(d.mean()) * 1000, 4)},
        "boundsApproved": bb_src, "boundsMeshy": bb_tgt, "boundsResidualMm": round(bb_res * 1000, 4),
        "landmarks": lms,
        "allMeshesVertexCount": int(len(src)),
    }


# --- Posed upload: back to the approved stance ---------------------------------------------------

def set_legacy_pose(legacy_arm, pose_local=None):
    """The legacy armature at rest, or in the upload pose (bake-transform.json uploadPose.poseBonesLocal:
    Blender pose channels of the armature as the glTF importer builds it, the same importer used here)."""
    mc.clear_pose(legacy_arm)
    for name, ch in (pose_local or {}).items():
        pb = legacy_arm.pose.bones.get(name)
        if pb is None:
            raise SystemExit(f"uploadPose names bone {name}, which the source armature lacks")
        pb.rotation_mode = ch.get("rotationMode", "QUATERNION")
        pb.rotation_quaternion = Quaternion(ch["rotationQuaternionWXYZ"])
        pb.location = Vector(ch["location"])
        pb.scale = Vector(ch["scale"])
    legacy_arm.data.pose_position = "POSE"
    bpy.context.view_layer.update()


def skinning_matrices(legacy_arm):
    """World-frame skinning matrix of every legacy bone at its current pose: p_posed = S @ p_rest."""
    A = legacy_arm.matrix_world
    return {pb.name: A @ pb.matrix @ pb.bone.matrix_local.inverted() @ A.inverted() for pb in legacy_arm.pose.bones}


def is_identity(M, tol=IDENTITY_TOL):
    return all(abs(M[r][c] - (1.0 if r == c else 0.0)) <= tol for r in range(4) for c in range(4))


def skinning_record_check(S, bake, yaw):
    """The skinning matrices measured here against the ones bake_static.py recorded (upload frame, glTF):
    S_upload = T(floor) R_y(yaw) S_source R_y(-yaw) T(-floor). Largest element difference."""
    pose = bake["uploadPose"]
    floor = Vector(pose["floorTranslationGltf"])
    G = Matrix.Translation(floor) @ Matrix.Rotation(yaw, 4, "Y")
    worst = 0.0
    for name, rec in pose["skinningUploadGltf"].items():
        want = Matrix(rec["matrix4x4RowMajor"])
        got = G @ mc.gltf_from_blender(S[name]) @ G.inverted()
        worst = max(worst, max(abs(want[r][c] - got[r][c]) for r in range(4) for c in range(4)))
    return worst


def rebase_meshy_rig(arm, meshy_mesh, legacy_arm, legacy_coat, bake, yaw):
    """Move a posed-upload Meshy rig back to the approved stance (see the module notes). The Meshy rig is
    already in the source frame on top of the legacy coat in the upload pose. Returns the report, the
    Meshy-vertex-to-approved-vertex correspondence and the set of Meshy bones whose rest moved."""
    import retarget  # noqa: E402  (shares the weight-matrix and fit helpers)
    pose_local = bake["uploadPose"]["poseBonesLocal"]
    set_legacy_pose(legacy_arm, None)
    rest_pts = world_coords(legacy_coat)
    set_legacy_pose(legacy_arm, pose_local)
    posed_pts = world_coords(legacy_coat)
    S = skinning_matrices(legacy_arm)
    record_diff = skinning_record_check(S, bake, yaw)
    set_legacy_pose(legacy_arm, None)

    meshy_pts = world_coords(meshy_mesh)
    tree = kd_tree(posed_pts)
    hits = [tree.find(p) for p in meshy_pts]
    idx = np.array([h[1] for h in hits], dtype=np.int64)
    dist = np.array([h[2] for h in hits])
    unposed = rest_pts[idx]

    names = [b.name for b in arm.data.bones]
    order = retarget.bone_order(arm)
    legacy_names = [b.name for b in legacy_arm.data.bones]
    Wm = retarget.skin_matrix(meshy_mesh, names)
    Wl_coat = retarget.skin_matrix(legacy_coat, legacy_names)
    H = Wm.T @ Wl_coat[idx]
    moved_legacy = {n for n, M in S.items() if not is_identity(M)}
    moved_cols = np.array([n in moved_legacy for n in legacy_names])
    S_np = np.array([np.array(S[n]) for n in legacy_names])
    A = arm.matrix_world.copy()
    A_inv = A.inverted()
    joints, new_heads = {}, {}
    for name in order:
        j = names.index(name)
        bone = arm.data.bones[name]
        head = A @ bone.head_local
        # The legacy skin at the joint: legacy weights of the approved surface around it in the upload pose
        # (every vertex within JOINT_SHELL_M of the nearest one, weighted by 1 / distance^2).
        near = tree.find(head)[2]
        found = tree.find_range(head, near + JOINT_SHELL_M)
        ids = np.array([f[1] for f in found], dtype=np.int64)
        dw = 1.0 / (np.array([f[2] for f in found]) ** 2 + 1e-8)
        wj = (dw[:, None] * Wl_coat[ids]).sum(axis=0)
        wj = wj / wj.sum()
        posed_share = float(wj[moved_cols].sum())
        moved = posed_share >= JOINT_MOVED_MIN
        if moved:
            M = np.tensordot(wj, S_np, axes=1)
            new = Vector((np.linalg.inv(M) @ np.array(list(head) + [1.0]))[:3].tolist())
        else:
            new = head.copy()
        new_heads[name] = A_inv @ new
        rec = {"legacyBoneMoved": moved, "posedSkinShare": round(posed_share, 4),
               "moveMm": round((new - head).length * 1000, 3),
               "surfaceVertices": int(len(ids)), "nearestSurfaceMm": round(near * 1000, 2),
               "legacySkinAtJoint": [[legacy_names[k], round(float(wj[k]), 3)] for k in np.argsort(-wj)[:4] if wj[k] >= 0.01],
               "uploadHeadGltf": mc.rounded(mc.to_gltf(head), 6), "restHeadGltf": mc.rounded(mc.to_gltf(new), 6)}
        # Cross-checks: (a) the legacy bone sharing most skin with this Meshy bone, its inverse skinning matrix
        # alone; (b) the rigid motion that best carries this bone's own vertices back to rest (weight^2).
        row = H[j]
        if row.sum() > 1e-6:
            lb = legacy_names[int(np.argmax(row))]
            alt = S[lb].inverted() @ head
            rec["dominantLegacyBone"] = lb
            rec["dominantBoneDifferenceMm"] = round((alt - new).length * 1000, 3)
        sel = np.nonzero(Wm[:, j] >= 0.02)[0]
        if len(sel) >= 10:
            K = retarget.kabsch(meshy_pts[sel], unposed[sel], Wm[sel, j] ** 2)
            hk = K[:3, :3] @ np.array(head) + K[:3, 3]
            rec["vertexFitDifferenceMm"] = round(float(np.linalg.norm(hk - np.array(new))) * 1000, 3)
        joints[name] = rec

    # Joints move; Meshy joints have identity rest rotations, so every bone keeps its orientation, length
    # and roll and only its head (and tail) shift: rotation keys keep their meaning, translation keys
    # (root only in Meshy clips) are deltas from rest and stay valid.
    rot_before = {b.name: b.matrix_local.to_3x3().copy() for b in arm.data.bones}
    bpy.context.view_layer.objects.active = arm
    for o in bpy.context.view_layer.objects:
        o.select_set(o == arm)
    with bpy.context.temp_override(active_object=arm, object=arm, selected_objects=[arm], selected_editable_objects=[arm]):
        bpy.ops.object.mode_set(mode="EDIT")
        ebs = arm.data.edit_bones
        for eb in ebs:
            eb.use_connect = False
        for eb in ebs:
            d = new_heads[eb.name] - eb.head
            if d.length > 0:
                eb.head = eb.head + d
                eb.tail = eb.tail + d
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()
    rot_err = max(max(abs((b.matrix_local.to_3x3()[r][c]) - rot_before[b.name][r][c]) for r in range(3) for c in range(3))
                  for b in arm.data.bones)
    head_err = max((arm.data.bones[n].head_local - new_heads[n]).length for n in names)

    # The Meshy mesh back to rest: every vertex onto the rest position of the approved vertex it sits on.
    mw_inv = np.array(meshy_mesh.matrix_world.inverted())
    local = unposed @ mw_inv[:3, :3].T + mw_inv[:3, 3]
    meshy_mesh.data.vertices.foreach_set("co", local.reshape(-1).astype(np.float32))
    meshy_mesh.data.update()
    bpy.context.view_layer.update()
    back = world_coords(meshy_mesh)
    unchanged = set()
    for name in order:
        b = arm.data.bones[name]
        parent_ok = b.parent is None or b.parent.name in unchanged
        if parent_ok and not joints[name]["legacyBoneMoved"]:
            unchanged.add(name)
    report = {
        "why": "the rig was made from a posed upload (its rest pose is that pose); every joint goes back by inverse "
               "linear-blend skinning: the legacy skinning matrices of the upload pose, blended with the legacy "
               "weights of the approved surface around the joint (every vertex within the nearest distance + "
               f"{JOINT_SHELL_M * 1000:g} mm, weighted by 1/distance^2), inverted and applied to the joint; every "
               "Meshy vertex goes back to the rest position of the approved vertex it sits on; joint rest "
               f"orientations are kept. A joint whose surrounding skin is less than {JOINT_MOVED_MIN:g} posed bones "
               "does not move",
        "upload": bake["uploadPose"]["name"],
        "legacyBonesInUploadPose": sorted(moved_legacy),
        "skinningMatchesRecordMax": record_diff,
        "meshyVertexToPosedApprovedVertexMm": {"max": round(float(dist.max()) * 1000, 5),
                                               "p99": round(float(np.percentile(dist, 99)) * 1000, 5)},
        "meshyMeshBackToRestMaxErrorMm": round(float(np.abs(back - unposed).max()) * 1000, 6),
        "boneOrientationChangeMax": rot_err,
        "jointPlacementErrorMm": round(head_err * 1000, 6),
        "jointsMoved": sorted(n for n in names if joints[n]["legacyBoneMoved"]),
        "jointsKept": sorted(n for n in names if not joints[n]["legacyBoneMoved"]),
        "bonesWhosePoseDependsOnNoMovedJoint": sorted(unchanged),
        "joints": joints,
    }
    log(f"rebase: {len(report['jointsMoved'])} joints moved (max {max(r['moveMm'] for r in joints.values())} mm), "
        f"{len(report['jointsKept'])} kept; skinning record diff {record_diff:.2e}; Meshy mesh back to rest, "
        f"max {report['meshyMeshBackToRestMaxErrorMm']} mm")
    return report, idx, {n for n in names if n not in unchanged}


# --- Weights --------------------------------------------------------------------------------

def with_object(ob, fn, selected=None):
    sel = selected or [ob]
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=sel, selected_editable_objects=sel):
        return fn()


def clear_skin(ob):
    for m in [m for m in ob.modifiers if m.type == "ARMATURE"]:
        ob.modifiers.remove(m)
    ob.vertex_groups.clear()


def weight_stats(ob):
    n_groups = len(ob.vertex_groups)
    counts = np.zeros(len(ob.data.vertices), dtype=np.int32)
    sums = np.zeros(len(ob.data.vertices))
    used = {}
    for v in ob.data.vertices:
        for g in v.groups:
            if g.weight > 0:
                counts[v.index] += 1
                sums[v.index] += g.weight
                used[g.group] = used.get(g.group, 0) + 1
    return {
        "vertices": len(ob.data.vertices), "groups": n_groups,
        "maxInfluences": int(counts.max()) if len(counts) else 0,
        "unweightedVertices": int((counts == 0).sum()),
        "weightSumRange": [round(float(sums.min()), 6), round(float(sums.max()), 6)] if len(sums) else None,
        "bonesUsed": len(used),
        "topBones": sorted(((ob.vertex_groups[g].name, c) for g, c in used.items()), key=lambda kv: -kv[1])[:8],
    }


def transfer_weights(ob, source_mesh, bone_names):
    """Data Transfer (vertex groups, nearest face interpolated), then normalise and limit to 4."""
    for name in bone_names:
        ob.vertex_groups.new(name=name)
    mod = ob.modifiers.new("meshy_weights", "DATA_TRANSFER")
    mod.object = source_mesh
    mod.use_object_transform = True
    mod.use_vert_data = True
    mod.data_types_verts = {"VGROUP_WEIGHTS"}
    mod.vert_mapping = "POLYINTERP_NEAREST"
    mod.layers_vgroup_select_src = "ALL"
    mod.layers_vgroup_select_dst = "NAME"
    mod.mix_mode = "REPLACE"
    mod.mix_factor = 1.0
    bpy.context.view_layer.update()
    keys = ob.data.shape_keys
    try:
        with_object(ob, lambda: bpy.ops.object.modifier_apply(modifier=mod.name))
        how = "Data Transfer modifier applied (shape keys kept: the modifier is non-geometric)"
    except RuntimeError as err:
        if keys is None:
            raise
        # Fallback for builds that refuse any modifier on a mesh with shape keys: the same transfer
        # through the operator, which never touches geometry.
        ob.modifiers.remove(mod)
        with_object(source_mesh, lambda: bpy.ops.object.data_transfer(
            use_reverse_transfer=False, data_type="VGROUP_WEIGHTS", use_create=True,
            vert_mapping="POLYINTERP_NEAREST", use_object_transform=True, layers_select_src="ALL",
            layers_select_dst="NAME", mix_mode="REPLACE", mix_factor=1.0), selected=[source_mesh, ob])
        how = f"Data Transfer operator (modifier refused: {err})"
    finish_weights(ob)
    return how


def finish_weights(ob, limit=4):
    """Normalise, keep the `limit` largest influences per vertex, normalise again (glTF carries 4)."""
    with_object(ob, lambda: bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False))
    groups = list(ob.vertex_groups)
    drop = {}
    for v in ob.data.vertices:
        ws = sorted(((g.weight, g.group) for g in v.groups if g.weight > 0), reverse=True)
        for _w, gi in ws[limit:]:
            drop.setdefault(gi, []).append(v.index)
        for g in v.groups:
            if g.weight <= 0:
                drop.setdefault(g.group, []).append(v.index)
    for gi, idx in drop.items():
        groups[gi].remove(idx)
    with_object(ob, lambda: bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False))
    return sum(len(v) for v in drop.values())


def copy_weights(ob, src_ob, bone_names):
    """Same topology: every vertex takes the new weights of the vertex with the same index in src_ob."""
    if len(ob.data.vertices) != len(src_ob.data.vertices):
        raise SystemExit(f"{ob.name}: 'copy' weights need the same vertex count as {src_ob.name}")
    sg = {g.index: g.name for g in src_ob.vertex_groups}
    clear_skin(ob)
    groups = {name: ob.vertex_groups.new(name=name) for name in bone_names}
    for v in src_ob.data.vertices:
        for g in v.groups:
            if g.weight > 0:
                groups[sg[g.group]].add([v.index], g.weight, "REPLACE")
    finish_weights(ob)


def legacy_mapped_weights(ob, legacy_to_meshy, bone_names):
    """Weights read from the approved (legacy) skin and renamed through the bone map: for small parts
    the Meshy mesh does not cover (a tongue inside a closed mouth, collapsed eyelids)."""
    old = {g.index: g.name for g in ob.vertex_groups}
    per_vertex = []
    for v in ob.data.vertices:
        acc = {}
        for g in v.groups:
            if g.weight <= 0:
                continue
            target = legacy_to_meshy.get(old[g.group])
            if target is None:
                raise SystemExit(f"{ob.name}: legacy bone '{old[g.group]}' has no entry in legacyToMeshy")
            acc[target] = acc.get(target, 0.0) + g.weight
        per_vertex.append(acc)
    clear_skin(ob)
    groups = {name: ob.vertex_groups.new(name=name) for name in bone_names}
    for i, acc in enumerate(per_vertex):
        for name, w in acc.items():
            groups[name].add([i], w, "REPLACE")
    finish_weights(ob)


def auto_legacy_to_meshy(coat, legacy_coat, legacy_arm, explicit, needed=None):
    """legacyToMeshy for the legacy bones in `needed` (default: all): the registry's entry when there is
    one, else the Meshy bone that skins the most of the coat vertices this legacy bone skins (product of
    the two weights); a legacy bone that skins no coat vertex takes its parent's answer."""
    import retarget  # noqa: E402  (shares the weight-matrix helper)
    meshy_names = [g.name for g in coat.vertex_groups]
    legacy_names = [b.name for b in legacy_arm.data.bones]
    H = retarget.skin_matrix(legacy_coat, legacy_names).T @ retarget.skin_matrix(coat, meshy_names)
    out, how = {}, {}

    def resolve(name):
        if name in out:
            return out[name]
        if name in explicit:
            out[name], how[name] = explicit[name], "registry"
        else:
            row = H[legacy_names.index(name)]
            if row.sum() > 1e-6:
                out[name], how[name] = meshy_names[int(np.argmax(row))], "skin overlap"
            else:
                parent = legacy_arm.data.bones[name].parent
                if parent is None:
                    raise SystemExit(f"legacy bone {name} skins no coat vertex and has no parent")
                out[name], how[name] = resolve(parent.name), f"parent {parent.name}"
        return out[name]

    for name in (legacy_names if needed is None else needed):
        resolve(name)
    return out, how


def set_skin(ob, W, names):
    """Replace a mesh's vertex-group weights with matrix W (vertices x names), then normalise and limit."""
    for g in list(ob.vertex_groups):
        ob.vertex_groups.remove(g)
    groups = [ob.vertex_groups.new(name=n) for n in names]
    for j, g in enumerate(groups):
        idx = np.nonzero(W[:, j] > 1e-6)[0]
        for i in idx:
            g.add([int(i)], float(W[i, j]), "REPLACE")
    finish_weights(ob)


def restrict_bones(ob, allowed, bone_names):
    """Keep only the allowed bones' weights (renormalised); a vertex left with none takes the weights of the
    nearest vertex of the same mesh that kept some."""
    import retarget  # noqa: E402
    missing = [b for b in allowed if b not in bone_names]
    if missing:
        raise SystemExit(f"{ob.name}: onlyBones names bones the rig lacks: {missing}")
    W = retarget.skin_matrix(ob, bone_names)
    keep = np.array([b in allowed for b in bone_names])
    W[:, ~keep] = 0.0
    s = W.sum(axis=1)
    empty = np.nonzero(s <= 1e-6)[0]
    if len(empty):
        co = basis_coords(ob)
        full = np.nonzero(s > 1e-6)[0]
        tree = kd_tree(co[full])
        for i in empty:
            W[i] = W[full[tree.find(co[i])[1]]]
    set_skin(ob, W, bone_names)
    return int(len(empty))


def garment_weights(ob, garment, bone_names, inner_m, outer_m):
    """Where `ob` lies under a garment, take the garment's weights so the two move together: within inner_m of
    the garment's surface fully, fading back to ob's own weights at outer_m (weights interpolated on the
    nearest garment triangle). Returns how many vertices changed and how many took the garment's fully."""
    import retarget  # noqa: E402
    from mathutils.bvhtree import BVHTree
    from mathutils.geometry import barycentric_transform
    gco = basis_coords(garment)
    me = garment.data
    me.calc_loop_triangles()
    tris = [tuple(t.vertices) for t in me.loop_triangles]
    bvh = BVHTree.FromPolygons([Vector(p) for p in gco], tris, all_triangles=True)
    Wg = retarget.skin_matrix(garment, bone_names)
    W = retarget.skin_matrix(ob, bone_names)
    co = basis_coords(ob)
    changed = full = 0
    for i, p in enumerate(co):
        loc, _n, fi, d = bvh.find_nearest(Vector(p), outer_m)
        if loc is None or d >= outer_m:
            continue
        a, b, c = tris[fi]
        bc = np.array(barycentric_transform(loc, Vector(gco[a]), Vector(gco[b]), Vector(gco[c]),
                                            Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))))
        if not np.all(np.isfinite(bc)) or bc.sum() <= 1e-9:
            # Degenerate triangle: the weights of its corner nearest to the point.
            bc = np.zeros(3)
            bc[int(np.argmin([np.linalg.norm(gco[k] - np.array(loc)) for k in (a, b, c)]))] = 1.0
        bc = np.clip(bc, 0.0, None)
        bc = bc / bc.sum()
        wg = bc[0] * Wg[a] + bc[1] * Wg[b] + bc[2] * Wg[c]
        t = 1.0 if d <= inner_m else (outer_m - d) / (outer_m - inner_m)
        W[i] = t * wg + (1.0 - t) * W[i]
        changed += 1
        full += int(t >= 1.0)
    set_skin(ob, np.clip(W, 0.0, None), bone_names)
    return changed, full


def split_meshy_weights(meshy_mesh, splits, legacy_coat, legacy_arm, meshy_to_approved):
    """Registry weightSplits, on the Meshy mesh before any transfer (so every approved mesh inherits them):
    for each {from, to, legacy}, every Meshy vertex moves the share of its `from` weight that the legacy skin
    of the approved vertex it sits on gives the `legacy` bones over to `to`. For a joint Meshy put in the
    skeleton but left (nearly) unweighted, e.g. a paw skinned with the forearm: the legacy skin says where
    the paw is. Returns the record and the indices of the Meshy vertices it changed."""
    import retarget  # noqa: E402
    legacy_names = [b.name for b in legacy_arm.data.bones]
    Wl = retarget.skin_matrix(legacy_coat, legacy_names)[meshy_to_approved]
    names = [g.name for g in meshy_mesh.vertex_groups]
    out, changed = [], set()
    for sp in splits:
        for key in ("from", "to"):
            if sp[key] not in names:
                raise SystemExit(f"weightSplits names Meshy bone {sp[key]}, which the rig lacks")
        lost = [n for n in sp["legacy"] if n not in legacy_names]
        if lost:
            raise SystemExit(f"weightSplits names legacy bones the source lacks: {lost}")
        W = retarget.skin_matrix(meshy_mesh, names)
        i_from, i_to = names.index(sp["from"]), names.index(sp["to"])
        share = Wl[:, [legacy_names.index(n) for n in sp["legacy"]]].sum(axis=1)
        move = W[:, i_from] * np.clip(share, 0.0, 1.0)
        idx = np.nonzero(move > 1e-6)[0]
        g_from, g_to = meshy_mesh.vertex_groups[sp["from"]], meshy_mesh.vertex_groups[sp["to"]]
        before = {"fromMass": round(float(W[:, i_from].sum()), 3), "toMass": round(float(W[:, i_to].sum()), 3)}
        for i in idx:
            g_from.add([int(i)], float(W[i, i_from] - move[i]), "REPLACE")
            g_to.add([int(i)], float(W[i, i_to] + move[i]), "REPLACE")
        changed.update(int(i) for i in idx)
        out.append(dict(sp, verticesChanged=int(len(idx)), weightMoved=round(float(move.sum()), 3), before=before,
                        after={"fromMass": round(float(W[:, i_from].sum() - move.sum()), 3),
                               "toMass": round(float(W[:, i_to].sum() + move.sum()), 3)}))
        log(f"weight split {sp['from']} -> {sp['to']} by legacy {sp['legacy']}: {len(idx)} Meshy vertices, "
            f"mass {before['fromMass']}/{before['toMass']} -> {out[-1]['after']['fromMass']}/{out[-1]['after']['toMass']}")
    return out, changed


def rigid_weights(ob, bone, bone_names):
    clear_skin(ob)
    groups = {name: ob.vertex_groups.new(name=name) for name in bone_names}
    groups[bone].add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")


def bind_to(ob, arm):
    mw = ob.matrix_world.copy()
    ob.parent = arm
    ob.parent_type = "OBJECT"
    ob.matrix_world = mw
    mod = ob.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    mod.use_vertex_groups = True
    mod.use_bone_envelopes = False


def normal_mode(mode):
    """A registry weight mode as a dict: 'transfer' (from the Meshy mesh), 'legacy-map', {rigid}, {copy},
    {transferFrom: node or 'meshy'}, each optionally with onlyBones and garmentFrom / garmentReachMm."""
    if mode == "transfer":
        return {"transferFrom": "meshy"}
    if mode == "legacy-map":
        return {"legacyMap": True}
    if isinstance(mode, dict) and any(k in mode for k in ("copy", "transferFrom", "rigid", "legacyMap")):
        return dict(mode)
    raise SystemExit(f"unknown weight mode {mode!r}")


def weight_plan(src_meshes, modes, body_names):
    """Order in which the approved meshes get their weights: the body first (it is what legacy-map reads),
    then every mesh after the approved meshes its mode names (copy, transferFrom, garmentFrom).
    Returns [(node, mode dict)]; mode keys may name a glTF mesh or a node."""
    by_mesh = {m["mesh"]: n for n, m in src_meshes.items()}

    def node_of(ref):
        node = ref if ref in src_meshes else by_mesh.get(ref)
        if node is None:
            raise SystemExit(f"weights: '{ref}' is not an approved mesh or node")
        return node

    plan_modes = {}
    for n, m in src_meshes.items():
        mode = normal_mode(modes.get(m["mesh"], modes.get(n, modes.get("default", "transfer"))))
        for key in ("copy", "garmentFrom"):
            if key in mode:
                mode[key] = node_of(mode[key])
        if mode.get("transferFrom", "meshy") != "meshy":
            mode["transferFrom"] = node_of(mode["transferFrom"])
        plan_modes[n] = mode

    def deps(n):
        mode = plan_modes[n]
        out = {mode[k] for k in ("copy", "garmentFrom") if k in mode}
        if mode.get("transferFrom", "meshy") != "meshy":
            out.add(mode["transferFrom"])
        if mode.get("legacyMap"):
            out.update(b for b in body_names if b != n)
        return out

    order = [n for n in body_names if not deps(n)]
    pending = [n for n in src_meshes if n not in order]
    while pending:
        ready = [n for n in pending if deps(n) <= set(order)]
        if not ready:
            raise SystemExit(f"weights: circular or missing sources for {pending}")
        order.extend(ready)
        pending = [n for n in pending if n not in ready]
    return [(n, plan_modes[n]) for n in order]


def shape_key_weight_report(ob, legacy_ob, core_mm=1.0):
    """For every shape key: how far it moves vertices, and which bones carry them (shares weighted by
    how far each vertex moves), new skin against the legacy skin. Also proves the key data are the
    approved ones (largest coordinate difference to the legacy copy)."""
    keys = ob.data.shape_keys
    if keys is None:
        return {}
    n = len(ob.data.vertices)

    def coords(kb):
        co = np.empty(n * 3)
        kb.data.foreach_get("co", co)
        return co.reshape(-1, 3)

    base = coords(keys.reference_key)
    legacy_keys = legacy_ob.data.shape_keys
    out = {}
    for kb in keys.key_blocks:
        co = coords(kb)
        lk = legacy_keys.key_blocks.get(kb.name) if legacy_keys else None
        same = float(np.abs(co - coords(lk)).max()) if lk is not None else None
        if kb == keys.reference_key:
            out["_basis"] = {"maxDifferenceToApprovedMetres": same}
            continue
        disp = np.linalg.norm(co - base, axis=1)
        moved = np.nonzero(disp > core_mm / 1000.0)[0]

        def shares(obj):
            acc = {}
            for i in moved:
                for g in obj.data.vertices[i].groups:
                    name = obj.vertex_groups[g.group].name
                    acc[name] = acc.get(name, 0.0) + g.weight * disp[i]
            tot = sum(acc.values()) or 1.0
            return {k: round(v / tot, 4) for k, v in sorted(acc.items(), key=lambda kv: -kv[1])[:6]}

        out[kb.name] = {
            "maxMoveMm": round(float(disp.max()) * 1000, 3),
            "verticesMovedOver1mm": int(len(moved)),
            "newBonesShare": shares(ob),
            "legacyBonesShare": shares(legacy_ob),
            "maxDifferenceToApprovedMetres": same,
        }
    return out


# --- Carry socket -------------------------------------------------------------------------------

def make_socket(name, gltf_world, arm, parent_bone):
    """An empty with the approved socket's exact rest transform, parented to a Meshy bone."""
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "ARROWS"
    empty.empty_display_size = 0.03
    bpy.context.scene.collection.objects.link(empty)
    if parent_bone not in arm.data.bones:
        raise SystemExit(f"carry socket parent bone '{parent_bone}' is not in the Meshy skeleton")
    empty.parent = arm
    empty.parent_type = "BONE"
    empty.parent_bone = parent_bone
    bpy.context.view_layer.update()
    empty.matrix_world = mc.blender_from_gltf(gltf_world)
    bpy.context.view_layer.update()
    return empty


# --- Library clips --------------------------------------------------------------------------------

def screening_verdicts(dog):
    """{action id: status} from the dog's screening file; (None, note) when the registry names none or the
    file does not exist yet (then no clip is held back)."""
    path = dog.get("transfer", {}).get("screening")
    if not path:
        return {}, "no screening file named in the registry"
    full = mc.repo_path(path)
    if not os.path.exists(full):
        return {}, f"{path} does not exist yet: no clip held back"
    data = mc.read_json(full)
    return {int(c["actionId"]): c.get("status", "") for c in data.get("clips", [])}, path


def resample_bag(src_bag, dst_bag, frames_src, frames_dst, fix=None):
    """Copy every F-curve of a channel bag, sampled at frames_src and keyed at frames_dst (linear).
    Quaternion channels are renormalised and kept in one hemisphere. `fix(data_path, index, values)`
    may adjust values (used for the root offset)."""
    groups = {}
    for fc in src_bag.fcurves:
        groups.setdefault(fc.data_path, {})[fc.array_index] = fc
    for path, comps in groups.items():
        size = max(comps) + 1
        vals = np.array([[comps[i].evaluate(f) if i in comps else 0.0 for i in range(size)] for f in frames_src])
        if path.endswith("rotation_quaternion") and size == 4:
            vals /= np.linalg.norm(vals, axis=1, keepdims=True)
            for k in range(1, len(vals)):
                if np.dot(vals[k], vals[k - 1]) < 0:
                    vals[k] = -vals[k]
        if fix is not None:
            vals = fix(path, vals)
        group_name = comps[min(comps)].group.name if comps[min(comps)].group else None
        for i in comps:
            fc = dst_bag.fcurves.new(path, index=i, group_name=group_name) if group_name else dst_bag.fcurves.new(path, index=i)
            fc.keyframe_points.add(len(frames_dst))
            co = np.empty(len(frames_dst) * 2)
            co[0::2] = frames_dst
            co[1::2] = vals[:, i]
            fc.keyframe_points.foreach_set("co", co)
            fc.keyframe_points.foreach_set("interpolation", [bpy.types.Keyframe.bl_rna.properties["interpolation"].enum_items["LINEAR"].value] * len(frames_dst))
            fc.update()


def frames_at_fps(end_frame):
    """Integer frames 0..floor(end), plus the exact end when it is not a whole frame."""
    whole = int(math.floor(end_frame + 1e-6))
    frames = [float(f) for f in range(whole + 1)]
    if end_frame - whole > 1e-4:
        frames.append(float(end_frame))
    return frames


def root_fix_function(arm, root_name, offset):
    """Clips imported with the Meshy rig's root-node offset: move it from the armature object into the
    root bone's keys (pose = rest^-1 * offset * rest * pose_old; a pure translation here)."""
    rest = arm.data.bones[root_name].matrix_local
    delta = rest.to_3x3().inverted() @ offset.to_translation()
    path = f'pose.bones["{root_name}"].location'

    def fix(p, vals):
        if p == path:
            vals = vals + np.array(delta)
        return vals

    return fix, list(delta)


def stats_mm(d):
    return {"maxMm": round(float(d.max()) * 1000, 3), "p99Mm": round(float(np.percentile(d, 99)) * 1000, 3),
            "meanMm": round(float(d.mean()) * 1000, 4)}


def clip_fidelity(clip_mesh, coat, check, arm, act, frames):
    """Approved body on the new skin against the Meshy mesh as the clip file itself poses it (moved into the
    source frame), vertex for vertex through the rest-pose correspondence, on the vertices whose bones did
    not move in a rebase (all of them for a bind-pose upload); and, for a posed upload, every vertex against
    the Meshy mesh moved back to rest and played on the same rebased skeleton (the weight transfer alone)."""
    m = np.array(check["toSource"])
    corr, mask, unposed = check["corr"], check["mask"], check.get("unposed")
    mc.assign_action(arm, act)
    if unposed is not None:
        unposed.hide_viewport = False
    out = []
    for f in frames:
        bpy.context.scene.frame_set(int(f))
        b = world_coords(coat)
        row = {"frame": int(f)}
        if mask.any():
            a = world_coords(clip_mesh) @ m[:3, :3].T + m[:3, 3]
            row.update(stats_mm(np.linalg.norm(b[mask] - a[corr[mask]], axis=1)))
            row["vertices"] = int(mask.sum())
        if unposed is not None:
            u = world_coords(unposed)
            row["againstMeshyMeshAtRestStance"] = stats_mm(np.linalg.norm(b - u[check["corrRest"]], axis=1))
        out.append(row)
    if unposed is not None:
        unposed.hide_viewport = True
    arm.animation_data.action = None
    return out


def import_clip(path, arm, root_name, offset, action_name, loop_kind, rest_ref, check=None):
    """Import one Meshy clip GLB, keep only its action, resampled to 30 fps keys on `arm`'s bones.
    rest_ref: {bone: head in armature space} of the rig as Meshy delivered it (before any rebase).
    `check` (see clip_fidelity) adds a fidelity test."""
    before = {o.name for o in bpy.data.objects}
    acts_before = {a.name for a in bpy.data.actions}
    meshes_before = {m.name for m in bpy.data.meshes}
    mats_before = {m.name for m in bpy.data.materials}
    imgs_before = {i.name for i in bpy.data.images}
    arms_before = {a.name for a in bpy.data.armatures}
    mc.import_glb(path)
    objs = new_objects(before)
    clip_arm = next(o for o in objs if o.type == "ARMATURE")
    if len(clip_arm.data.bones) != len(arm.data.bones) or {b.name for b in clip_arm.data.bones} != {b.name for b in arm.data.bones}:
        raise SystemExit(f"{path}: skeleton differs from the rig")
    rest_err = max((clip_arm.data.bones[name].head_local - head).length for name, head in rest_ref.items())
    src = next(a for a in bpy.data.actions if a.name not in acts_before)
    src_bag = mc.channelbag(src)
    f0, f1 = src.frame_range
    keys = sorted({kp.co[0] for fc in src_bag.fcurves for kp in fc.keyframe_points})
    native_dt = (keys[1] - keys[0]) / FPS if len(keys) > 1 else 0.0
    end = f1
    closed = False
    if loop_kind == "open":
        # An open loop's last key is one step before the first pose comes round again: append it.
        step = keys[1] - keys[0]
        end = f1 + step
        for fc in src_bag.fcurves:
            v0 = fc.evaluate(f0)
            fc.keyframe_points.insert(end, v0, options={"FAST"})
            fc.keyframe_points[-1].interpolation = "LINEAR"
            fc.update()
        closed = True
    frames = frames_at_fps(end)
    fix, delta = root_fix_function(arm, root_name, offset)
    act = bpy.data.actions.new(action_name)
    act.use_fake_user = True
    slot = act.slots.new(id_type="OBJECT", name=arm.name)
    bag = mc.channelbag(act, slot, create=True)
    resample_bag(src_bag, bag, frames, frames, fix=fix)
    act.use_frame_range = True
    act.frame_start, act.frame_end = 0.0, frames[-1]
    act.use_cyclic = loop_kind in ("open", "closed")
    info = {
        "sourceClip": src.name, "nativeFps": round(1.0 / native_dt, 3) if native_dt else None,
        "nativeKeys": len(keys), "sourceSeconds": round(f1 / FPS, 5),
        "seconds": round(frames[-1] / FPS, 5), "frames30": frames[-1], "keys": len(frames),
        "cycle": loop_kind, "closingKeyAppended": closed, "restMaxDifferenceMm": round(rest_err * 1000, 5),
        "rootOffsetMovedIntoKeys": mc.rounded(delta, 6),
    }
    if check is not None:
        clip_mesh = next(o for o in objs if o.type == "MESH")
        mc.assign_action(clip_arm, src)
        info["fidelityAgainstMeshyMesh"] = clip_fidelity(clip_mesh, check["coat"], check, arm, act,
                                                         [f0, math.floor((f0 + f1) / 2), math.floor(f1)])
    # Drop everything the clip import made.
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.actions.remove(src)
    for coll, keep in ((bpy.data.meshes, meshes_before), (bpy.data.materials, mats_before),
                       (bpy.data.images, imgs_before), (bpy.data.armatures, arms_before)):
        for item in [x for x in coll if x.name not in keep]:
            coll.remove(item)
    return act, info


def clip_contact(coat, arm, act, soles, hidden, worn, every=2):
    """Every 30 fps frame of a clip on the approved body: its lowest point and each paw's sole centroid,
    height above the floor (z = 0) in mm; and on every `every`-th frame how far each mesh worn on the body
    (`worn`: {node: (object, retarget.attachment(), node it is worn on or None for the body)}) slides
    against the spot it sits on.
    `hidden` (legacy copies) are hidden meanwhile; they do not move."""
    import retarget  # noqa: E402
    for o in hidden:
        o.hide_viewport = True
    mc.assign_action(arm, act)
    f0, f1 = act.frame_range
    low, sole = [], {k: [] for k in soles}
    slide = {n: [] for n in worn}
    frames = list(range(int(round(f0)), int(math.floor(f1 + 1e-6)) + 1))
    for i, f in enumerate(frames):
        bpy.context.scene.frame_set(f)
        p = world_coords(coat)
        low.append(float(p[:, 2].min()))
        for k, idx in soles.items():
            sole[k].append(float(p[idx, 2].mean()))
        if i % every == 0 or f == frames[-1]:
            now = {n: world_coords(ob) for n, (ob, _att, _ref) in worn.items()}
            for n, (ob, att, ref) in worn.items():
                d = retarget.drift(now[ref] if ref in now else p, now[n], att)
                slide[n].append((float(d.max()), float(np.percentile(d, 99))))
    arm.animation_data.action = None
    for o in hidden:
        o.hide_viewport = False
    k = int(np.argmin(low))
    out = {"lowestVertexZmm": round(low[k] * 1000, 2), "atFrame": frames[k],
           "highestLowestVertexZmm": round(max(low) * 1000, 2),
           "soleCentroidZmm": {p: {"min": round(min(v) * 1000, 2), "max": round(max(v) * 1000, 2)} for p, v in sole.items()},
           "framesChecked": len(frames)}
    if worn:
        out["slideOnBodyMm"] = {n: {"max": round(max(x[0] for x in v) * 1000, 2), "p99Max": round(max(x[1] for x in v) * 1000, 2)}
                                for n, v in slide.items()}
    return out


def loop_seam(act, arm):
    """Largest first/last-frame difference of the action: rotation (deg) and location (mm)."""
    bag = mc.channelbag(act)
    f0, f1 = act.frame_range
    rot, loc = 0.0, 0.0
    groups = {}
    for fc in bag.fcurves:
        groups.setdefault(fc.data_path, {})[fc.array_index] = fc
    for path, comps in groups.items():
        a = np.array([comps[i].evaluate(f0) for i in sorted(comps)])
        b = np.array([comps[i].evaluate(f1) for i in sorted(comps)])
        if path.endswith("rotation_quaternion"):
            d = min(1.0, abs(float(np.dot(a / np.linalg.norm(a), b / np.linalg.norm(b)))))
            rot = max(rot, math.degrees(2 * math.acos(d)))
        elif path.endswith("location"):
            loc = max(loc, float(np.linalg.norm(a - b)) * 1000)
    return round(rot, 4), round(loc, 4)


def present_roles(roles, bones, override=None):
    """The template roles (with the dog's override) reduced to the bones this rig has, and what is missing."""
    out, missing = {}, {}
    for k, v in dict(roles, **(override or {})).items():
        if isinstance(v, list):
            have = [b for b in v if b in bones]
            lost = [b for b in v if b not in bones]
            if have:
                out[k] = have
            if lost:
                missing[k] = lost
        elif v in bones:
            out[k] = v
        else:
            missing[k] = v
    return out, missing


# --- Export and decode check ------------------------------------------------------------------------

def node_json(script, *args, allow_fail=False):
    """Run one of the Node helpers next to this file; return its JSON output."""
    cmd = ["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), script)] + [a for a in args if a != ""]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 and not allow_fail:
        raise SystemExit(f"{script} failed: {res.stderr.strip() or res.stdout.strip()}")
    return json.loads(res.stdout) if res.stdout.strip().startswith("{") else {"stdout": res.stdout}


def export_combined(path, objs, arm):
    """Blender's glTF export of the scene. Armature actions are all picked up (single-armature mode);
    shape-key channels only through NLA strips on the shape keys, so each action with a KEY slot for a
    mesh (named after the mesh object) gets one muted single-strip track on that mesh's shape keys, and
    the exporter merges it with the bone channels by name."""
    for o in bpy.data.objects:
        o.select_set(o in objs)
    bpy.context.view_layer.objects.active = arm
    mc.clear_pose(arm)
    arm.animation_data.action = None
    for track in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(track)
    keyed = [o for o in objs if o.type == "MESH" and o.data.shape_keys is not None]
    for o in keyed:
        keys = o.data.shape_keys
        if keys.animation_data is None:
            keys.animation_data_create()
        keys.animation_data.action = None
        for track in list(keys.animation_data.nla_tracks):
            keys.animation_data.nla_tracks.remove(track)
        for kb in keys.key_blocks[1:]:
            kb.value = 0.0
        for act in sorted(bpy.data.actions, key=lambda a: a.name):
            kslots = [s for s in act.slots if s.target_id_type == "KEY"]
            slot = next((s for s in kslots if s.name_display == o.name), None)
            if slot is None and len(kslots) == 1 and len(keyed) == 1:
                slot = kslots[0]
            if slot is None:
                continue
            track = keys.animation_data.nla_tracks.new()
            track.name = act.name
            strip = track.strips.new(act.name, int(act.frame_range[0]), act)
            strip.action_slot = slot
            track.mute = True
    bpy.context.scene.frame_set(0)
    mc.export_glb(path, export_animations=True, export_animation_mode="ACTIONS", export_skins=True,
                  export_morph=True, export_morph_normal=True, export_morph_animation=True,
                  export_morph_reset_sk_data=True, export_force_sampling=False,
                  export_optimize_animation_size=False, export_frame_range=False,
                  export_anim_single_armature=True, export_reset_pose_bones=True,
                  export_rest_position_armature=True, export_def_bones=False, export_leaf_bone=False,
                  export_influence_nb=4, export_all_influences=False, export_try_sparse_sk=True,
                  export_extras=False, export_nla_strips=False)


# --- Main -------------------------------------------------------------------------------------------

def main():
    args = mc.parse_args(["dog"], {"config": mc.DEFAULT_CONFIG, "out": None, "include_held": False,
                                   "skip_retarget": False, "stop_after": None, "only_retarget": None,
                                   "skip_library": False, "only_library": None, "follow": None, "no_ik": False,
                                   "method": None})
    if (args.only_retarget or args.skip_library or args.only_library) and args.stop_after is None:
        args.stop_after = "retarget"  # a partial run never exports
    if args.stop_after and args.stop_after not in STAGES:
        raise SystemExit(f"--stop-after must be one of {STAGES}")
    cfg = mc.load_config(args.config)
    only_lib = {int(x) for x in str(args.only_library).split(",")} if args.only_library else None
    library = [] if args.skip_library else mc.checked_library(cfg["libraryActions"], only_lib)
    dog = mc.dog_entry(cfg, args.dog)
    tcfg = dog.get("transfer")
    if not tcfg:
        raise SystemExit(f"dogs.json has no 'transfer' block for {args.dog}")
    paths, missing = dog_inputs(args.dog, dog)
    if missing:
        log(f"{args.dog}: waiting for its stage 1 rig (needs {', '.join(missing)})")
        return
    digest = mc.sha256_file(paths["source"])
    if digest != dog["source"]["sha256"]:
        raise SystemExit(f"source hash mismatch for {dog['source']['path']}: {digest}")
    out_dir = os.path.abspath(args.out or mc.dog_dir(args.dog))
    os.makedirs(out_dir, exist_ok=True)
    skel = cfg["meshySkeleton"]
    bake = mc.read_json(paths["bakeTransform"])
    rig_tf = mc.read_json(paths["rigTransform"])
    posed = bake.get("uploadPose") is not None
    report = {"schemaVersion": 1, "dog": args.dog, "date": datetime.date.today().isoformat(),
              "blender": bpy.app.version_string, "fps": FPS,
              "inputs": {"source": {"path": mc.repo_rel(paths["source"]), "sha256": digest},
                         "meshyRig": {"path": mc.repo_rel(paths["rig"]), "sha256": mc.sha256_file(paths["rig"])},
                         "bakeTransform": mc.repo_rel(paths["bakeTransform"]),
                         "rigTransform": mc.repo_rel(paths["rigTransform"]),
                         "uploadPose": bake["uploadPose"]["name"] if posed else None}}

    mc.reset_scene()
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1.0

    # 1. Approved model and Meshy rig, lined up in the approved model's frame.
    gltf = mc.read_glb_json(paths["source"])
    legacy_arm, src_meshes, legacy_actions, key_idents = import_source(paths["source"], gltf)
    if legacy_arm is not None:
        legacy_arm.name = "legacy_rig"
        legacy_arm.data.pose_position = "REST"
    for m in src_meshes.values():
        m["object"].name = "legacy_" + m["object"].name
        m["object"].data.name = "legacy_" + m["object"].data.name
    arm, meshy_mesh, root_offset = import_meshy_rig(paths["rig"])
    to_source, yaw, t, floor = source_to_blender_matrix(bake, rig_tf)
    arm.matrix_world = to_source @ arm.matrix_world
    bpy.context.view_layer.update()
    want_joints = (rig_tf.get("armature") or {}).get("joints", skel["joints"])
    if len(arm.data.bones) != want_joints:
        raise SystemExit(f"Meshy rig has {len(arm.data.bones)} joints; rig-transform.json says {want_joints}")
    rest_ref = {b.name: b.head_local.copy() for b in arm.data.bones}
    body_names = [n for n in tcfg.get("alignmentMeshes", []) if n in src_meshes] or list(src_meshes)[:1]
    if posed:
        if legacy_arm is None:
            raise SystemExit("a posed upload needs the source armature to rebuild the pose")
        set_legacy_pose(legacy_arm, bake["uploadPose"]["poseBonesLocal"])
        _corr_up, report["alignment"] = alignment_report(
            [src_meshes[n] for n in body_names], meshy_mesh, yaw,
            what="approved body mesh in the upload pose (source armature posed with uploadPose.poseBonesLocal, shape "
                 "keys at zero) against the Meshy rig mesh after the inverse of the stage-1 yaw, rig translation and "
                 "floorTranslation; nearest Meshy vertex for every approved vertex; landmarks as for a bind-pose upload")
        set_legacy_pose(legacy_arm, None)
        legacy_arm.data.pose_position = "REST"
        log(f"alignment (upload pose): nearest vertex max {report['alignment']['nearestVertexMm']['max']} mm")
        report["rebase"], meshy_to_approved, moved_bones = rebase_meshy_rig(
            arm, meshy_mesh, legacy_arm, src_meshes[body_names[0]]["object"], bake, yaw)
        legacy_arm.data.pose_position = "REST"
        corr, report["alignmentAtRest"] = alignment_report(
            [src_meshes[n] for n in body_names], meshy_mesh, yaw,
            what="approved body mesh at rest against the Meshy rig mesh after the rebase (every Meshy vertex on the "
                 "rest position of the approved vertex it sat on in the upload pose)")
        log(f"alignment (rest, after rebase): nearest vertex max {report['alignmentAtRest']['nearestVertexMm']['max']} mm")
    else:
        corr, report["alignment"] = alignment_report([src_meshes[n] for n in body_names], meshy_mesh, yaw)
        moved_bones = set()
    report["alignment"]["meshyRigToSource"] = {
        "formula": ("p_source = R_y(-yaw) * (p_rig - t), glTF axes" if not posed else
                    "p_posed_source = R_y(-yaw) * (p_rig - t - floorTranslation), glTF axes; then the rebase (joints and "
                    "Meshy vertices back to rest, see 'rebase')"),
        "yawRadians": yaw, "t": t, "floorTranslationGltf": floor,
        "armatureRootNodeOffsetGltf": mc.rounded(mc.to_gltf(root_offset.to_translation()), 7),
        "armatureNodeWorldGltf": mc.matrix_rows(mc.gltf_from_blender(arm.matrix_world)),
    }
    log(f"alignment: nearest vertex max {report['alignment']['nearestVertexMm']['max']} mm, "
        f"landmarks {[(k, v and v['residualMm']) for k, v in report['alignment']['landmarks'].items()]}")
    if args.stop_after == "align":
        mc.write_json(os.path.join(out_dir, "combined.summary.partial.json"), report)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, "partial.blend"), copy=True)
        return

    # 1b. Registry weight splits on the Meshy mesh (before any transfer, so every approved mesh inherits them).
    split_cfg = tcfg.get("weightSplits") or {}
    split_changed = set()
    if split_cfg.get("splits"):
        if legacy_arm is None:
            raise SystemExit("weightSplits need the legacy rig")
        if not posed:
            legacy_arm.data.pose_position = "REST"
            tree = kd_tree(world_coords(src_meshes[body_names[0]]["object"]))
            meshy_to_approved = np.array([tree.find(p)[1] for p in world_coords(meshy_mesh)], dtype=np.int64)
        splits_done, split_changed = split_meshy_weights(meshy_mesh, split_cfg["splits"], src_meshes[body_names[0]]["object"],
                                                         legacy_arm, meshy_to_approved)
        dropped = finish_weights(meshy_mesh)  # a split can add a fifth influence; glTF carries four
        report["weightSplits"] = {"why": split_cfg.get("why"), "splits": splits_done,
                                  "meshyMeshInfluencesDroppedAfterSplit": dropped}

    # 2. Weights onto copies of every approved mesh; the Meshy mesh is dropped afterwards (kept hidden until
    #    the clips are in for a posed upload, for the fidelity check against it).
    bone_names = [b.name for b in arm.data.bones]
    legacy_to_meshy = tcfg.get("legacyToMeshy", {})
    modes = tcfg.get("weights", {})
    final = {}
    report["weights"] = {}
    coat_for_map = None
    for node_name, mode in weight_plan(src_meshes, modes, body_names):
        m = src_meshes[node_name]
        legacy_ob = m["object"]
        ob = legacy_ob.copy()
        ob.data = legacy_ob.data.copy()
        scene.collection.objects.link(ob)
        ob.name = node_name
        ob.data.name = m["mesh"]
        ob.animation_data_clear()
        if ob.data.shape_keys is not None:
            ob.data.shape_keys.animation_data_clear()
            ob.active_shape_key_index = 0
        if "copy" in mode:
            src_ob = final[mode["copy"]]["object"]
            copy_weights(ob, src_ob, bone_names)
            dist = np.linalg.norm(basis_coords(ob) - basis_coords(src_ob), axis=1)
            how = (f"new weights of {mode['copy']} copied vertex for vertex (same topology; rest positions differ by up to "
                   f"{round(float(dist.max()) * 1000, 2)} mm, {int((dist > 0.001).sum())} vertices over 1 mm), normalised, limited to 4")
        elif mode.get("transferFrom") == "meshy":
            clear_skin(ob)
            how = transfer_weights(ob, meshy_mesh, bone_names) + (" from the Meshy mesh moved back to rest" if posed else "")
            if node_name in body_names and coat_for_map is None:
                coat_for_map = (ob, legacy_ob)
        elif "transferFrom" in mode:
            clear_skin(ob)
            how = transfer_weights(ob, final[mode["transferFrom"]]["object"], bone_names) + f" from the new weights of {mode['transferFrom']}"
        elif mode.get("legacyMap"):
            if legacy_arm is None or coat_for_map is None:
                raise SystemExit("legacy-map weights need the legacy rig and a transferred body mesh")
            used = sorted({legacy_ob.vertex_groups[g.group].name for v in legacy_ob.data.vertices for g in v.groups if g.weight > 0})
            full_map, map_how = auto_legacy_to_meshy(coat_for_map[0], coat_for_map[1], legacy_arm, legacy_to_meshy, used)
            legacy_mapped_weights(ob, full_map, bone_names)
            how = ("legacy weights renamed through legacyToMeshy ("
                   + ", ".join(f"{u} -> {full_map[u]} [{map_how[u]}]" for u in used) + "), normalised, limited to 4")
        elif "rigid" in mode:
            rigid_weights(ob, mode["rigid"], bone_names)
            how = f"every vertex on {mode['rigid']}"
        else:
            raise SystemExit(f"unknown weight mode {mode!r} for {m['mesh']}")
        if mode.get("onlyBones"):
            refilled = restrict_bones(ob, mode["onlyBones"], bone_names)
            how += (f"; then only {', '.join(mode['onlyBones'])} (renormalised; {refilled} vertices left without weight took "
                    "their nearest vertex's)")
        if mode.get("garmentFrom"):
            inner, outer = [x / 1000.0 for x in mode.get("garmentReachMm", [10, 25])]
            changed, full = garment_weights(ob, final[mode["garmentFrom"]]["object"], bone_names, inner, outer)
            how += (f"; under the garment {mode['garmentFrom']} its weights (within {inner * 1000:g} mm fully, fading out by "
                    f"{outer * 1000:g} mm): {full} vertices fully, {changed - full} blended")
        ob.parent = None
        ob.matrix_world = Matrix.Identity(4)
        bind_to(ob, arm)
        stats = weight_stats(ob)
        if stats["unweightedVertices"]:
            raise SystemExit(f"{m['mesh']}: {stats['unweightedVertices']} vertices have no weight after '{how}'")
        stats["method"] = how
        stats["node"] = node_name
        stats["shapeKeys"] = [kb.name for kb in ob.data.shape_keys.key_blocks[1:]] if ob.data.shape_keys else []
        stats["shapeKeyBones"] = shape_key_weight_report(ob, legacy_ob)
        report["weights"][m["mesh"]] = stats
        final[node_name] = {"object": ob, "legacy": legacy_ob, "mesh": m["mesh"]}
        log(f"weights {m['mesh']}: {how[:160]}; max influences {stats['maxInfluences']}, unweighted {stats['unweightedVertices']}")
    final = {n: final[n] for n in src_meshes if n in final}   # source order
    unposed_meshy = None
    if posed:
        unposed_meshy = meshy_mesh
        unposed_meshy.name = "meshy_mesh_at_rest_stance"
        unposed_meshy.hide_viewport = True
    else:
        bpy.data.objects.remove(meshy_mesh, do_unlink=True)

    # Rest pose: every approved mesh, skinned to the new rest, must sit exactly on its approved basis.
    mc.clear_pose(arm)
    bpy.context.view_layer.update()
    report["restPoseCheck"] = {
        "about": "every approved mesh on the new skeleton at its rest pose (no action, morphs at zero) against its "
                 "approved basis positions, mm",
        "maxMm": {m["mesh"]: round(float(np.linalg.norm(world_coords(m["object"]) - basis_coords(m["legacy"]), axis=1).max()) * 1000, 6)
                  for m in final.values()}}
    log(f"rest pose check: {report['restPoseCheck']['maxMm']}")

    # 3. Carry socket.
    sockets = []
    sock_cfg = tcfg.get("carrySocket")
    if sock_cfg:
        worlds, _parents = mc.gltf_world_matrices(gltf)
        idx = mc.gltf_node_index(gltf, sock_cfg["node"])
        sockets.append(make_socket(sock_cfg["node"], worlds[idx], arm, sock_cfg["parentBone"]))
        report["carrySocket"] = {"node": sock_cfg["node"], "parentBone": sock_cfg["parentBone"],
                                 "restWorldGltf": mc.matrix_rows(worlds[idx])}
    if args.stop_after == "weights":
        mc.write_json(os.path.join(out_dir, "combined.summary.partial.json"), report)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, "partial.blend"), copy=True)
        return

    # 4. Library clips.
    import retarget
    verdicts, screening_note = screening_verdicts(dog)
    report["screening"] = screening_note
    held = []
    report["actions"] = []
    coat = final[body_names[0]]["object"]
    rest_pts = world_coords(coat)
    soles = retarget.sole_sets(rest_pts, yaw)
    mask = np.ones(len(rest_pts), dtype=bool)
    if moved_bones:
        moved_groups = {g.index for g in coat.vertex_groups if g.name in moved_bones}
        meshy_groups = None
        mask = np.array([not any(g.group in moved_groups and g.weight > 0 for g in v.groups) for v in coat.data.vertices])
        if unposed_meshy is not None:
            meshy_groups = {g.index for g in unposed_meshy.vertex_groups if g.name in moved_bones}
            on_moved = np.array([any(g.group in meshy_groups and g.weight > 0 for g in v.groups)
                                 for v in unposed_meshy.data.vertices])
            mask &= ~on_moved[corr]
    if split_changed:
        on_split = np.zeros(int(corr.max()) + 1, dtype=bool)
        on_split[[i for i in split_changed if i < len(on_split)]] = True
        mask &= ~on_split[corr]
    corr_rest = corr  # for a posed upload, corr already pairs rest positions (alignment after the rebase)
    report["clipChecks"] = {
        "fidelity": "approved body on the new skin against the Meshy mesh as the clip file poses it, through the rest "
                    "correspondence, on the vertices no moved joint influences (new or Meshy weights)"
                    + ("; againstMeshyMeshAtRestStance: every vertex against the Meshy mesh moved back to rest and "
                       "played on the same rebased skeleton (the weight transfer alone)" if posed else ""),
        "fidelityVertices": int(mask.sum()), "bodyVertices": int(len(mask)),
        "floorContact": "every 30 fps frame on the approved body (outfit-free coat): lowest vertex and each paw's sole "
                        f"centroid (lowest {retarget.SOLE_BAND_M * 1000:g} mm of the rest coat, per quarter), mm above "
                        "the floor z = 0; at rest the lowest vertex is "
                        f"{round(float(rest_pts[:, 2].min()) * 1000, 3)} mm",
        "soleVertices": {k: int(len(v)) for k, v in soles.items()},
    }
    hidden = [m["legacy"] for m in final.values()]
    worn_on = {k: v for k, v in (tcfg.get("wornOn") or {}).items() if k in final and v in final}
    # A part that only shows in one shape key (an eyelid collapsed at rest, shown by Blink) is checked with
    # that key fully on, where it is seen: registry wornShapeKey.
    worn_key = tcfg.get("wornShapeKey")
    keyed_on = []
    for n, m in final.items():
        keys = m["object"].data.shape_keys
        if n != body_names[0] and worn_key and keys is not None and keys.key_blocks.get(worn_key) is not None:
            if keys.animation_data:
                keys.animation_data.action = None
            keys.key_blocks[worn_key].value = 1.0
            keyed_on.append(n)
    bpy.context.view_layer.update()
    worn = {n: (m["object"], retarget.attachment(world_coords(final[worn_on[n]]["object"]) if n in worn_on else rest_pts,
                                                 world_coords(m["object"])), worn_on.get(n))
            for n, m in final.items() if n != body_names[0]}
    report["clipChecks"]["wornShapeKeyOn"] = {"key": worn_key, "meshes": keyed_on}
    report["clipChecks"]["slideOnBody"] = (
        "for every other approved mesh (worn on the body, or on the mesh wornOn names for it): each vertex's offset to "
        "its nearest vertex of that mesh at rest, and how far that offset changes while the clip plays (every 2nd "
        "frame), mm: the mesh sliding over what it is worn on")
    report["clipChecks"]["wornOn"] = worn_on
    check = {"coat": coat, "corr": corr, "toSource": to_source, "mask": mask,
             "unposed": unposed_meshy, "corrRest": corr_rest}
    files = mc.read_json(mc.repo_path("assets-source/meshy/RECEIPTS.json"))["files"] if library else []
    for la in library:
        clip_path = os.path.join(paths["clips"], f"{la['id']}-{la['slug']}.glb")
        if not os.path.exists(clip_path):
            continue
        verdict = verdicts.get(la["id"], "")
        if "held" in verdict and not args.include_held:
            held.append({"actionId": la["id"], "name": la["name"], "file": mc.repo_rel(clip_path), "screening": verdict})
            continue
        mc.check_clip_receipt(clip_path, args.dog, la["id"], files)
        act, info = import_clip(clip_path, arm, skel["roles"]["root"], root_offset, la["action"], la.get("cycle", "none"),
                                rest_ref, check=check)
        rot, loc = loop_seam(act, arm)
        info.update({"name": act.name, "kind": "meshy", "actionId": la["id"], "libraryName": la["name"],
                     "file": mc.repo_rel(clip_path), "fileSha256": mc.sha256_file(clip_path), "screening": verdict,
                     "loopSeamDeg": rot, "loopSeamMm": loc})
        info["floorContact"] = clip_contact(coat, arm, act, soles, hidden, worn)
        report["actions"].append(info)
        fid = max(x.get("maxMm", 0) for x in info["fidelityAgainstMeshyMesh"])
        fid_u = max((x["againstMeshyMeshAtRestStance"]["maxMm"] for x in info["fidelityAgainstMeshyMesh"]
                     if "againstMeshyMeshAtRestStance" in x), default=None)
        slide = {n: v["max"] for n, v in info["floorContact"].get("slideOnBodyMm", {}).items()}
        log(f"clip {act.name}: {info['seconds']} s, {info['keys']} keys, seam {rot} deg / {loc} mm, vs clip file max {fid} mm"
            f"{'' if fid_u is None else f', vs Meshy mesh at rest stance max {fid_u} mm'}; lowest "
            f"{info['floorContact']['lowestVertexZmm']} mm; slide on body {slide}")
    report["heldBack"] = held
    for n in keyed_on:
        final[n]["object"].data.shape_keys.key_blocks[worn_key].value = 0.0
    if unposed_meshy is not None:
        bpy.data.objects.remove(unposed_meshy, do_unlink=True)
    if args.stop_after == "clips":
        mc.write_json(os.path.join(out_dir, "combined.summary.partial.json"), report)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, "partial.blend"), copy=True)
        return

    # 5. Retargeted signature clips.
    if legacy_arm is not None and tcfg.get("retarget") and not args.skip_retarget:
        if args.only_retarget:
            tcfg = dict(tcfg, retarget=dict(tcfg["retarget"], clips=args.only_retarget.split(",")))
        cm = dict(tcfg["retarget"].get("constraintsMethod", {}))
        if args.follow:
            cm["follow"] = args.follow
        if args.no_ik:
            cm["ik"] = []
        tcfg = dict(tcfg, retarget=dict(tcfg["retarget"], constraintsMethod=cm))
        if args.method:
            tcfg = dict(tcfg, retarget=dict(tcfg["retarget"], method=args.method))
        rt_report = retarget.run(dog, tcfg, skel, arm, legacy_arm, final, legacy_actions, FPS, key_idents)
        report["retarget"] = rt_report["summary"]
        report["actions"].extend(rt_report["actions"])
    if args.stop_after == "retarget":
        mc.write_json(os.path.join(out_dir, "combined.summary.partial.json"), report)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, "partial.blend"), copy=True)
        return

    # 6. Clean up, name, export.
    for a in list(bpy.data.actions):
        if not (a.name.startswith("meshy_") or a.name.startswith("retarget_")):
            bpy.data.actions.remove(a)
    for m in final.values():
        bpy.data.objects.remove(m["legacy"], do_unlink=True)
    if legacy_arm is not None:
        bpy.data.objects.remove(legacy_arm, do_unlink=True)
    for o in [o for o in bpy.data.objects if o.name.startswith("rt_")]:
        bpy.data.objects.remove(o, do_unlink=True)
    for m in final.values():
        m["object"].hide_viewport = False
    arm.name = tcfg["armatureName"]
    arm.data.name = tcfg["armatureName"]
    for act in bpy.data.actions:
        for slot in act.slots:
            if slot.target_id_type == "OBJECT":
                slot.name_display = arm.name
    out_glb = os.path.join(out_dir, "combined.glb")
    objs = [arm] + [m["object"] for m in final.values()] + sockets
    tmp_dir = tempfile.mkdtemp(prefix="meshy_transfer_")
    exported = os.path.join(tmp_dir, "blender-export.glb")
    export_combined(exported, objs, arm)
    report["graft"] = node_json("graft-glb.mjs", paths["source"], exported, out_glb)
    compare_path = os.path.join(tmp_dir, "compare.json")
    node_json("compare-glb.mjs", paths["source"], out_glb, "--node", sock_cfg["node"] if sock_cfg else "", "--out", compare_path,
              allow_fail=True)
    report["decodeCompare"] = mc.read_json(compare_path)
    if report["decodeCompare"]["fails"]:
        log(f"decode compare FAILED: {report['decodeCompare']['fails']}")
    blend_path = os.path.join(out_dir, "combined.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True, copy=True)

    report["bones"] = [{"name": b.name, "parent": b.parent.name if b.parent else None,
                        "headGltf": mc.rounded(mc.to_gltf(arm.matrix_world @ b.head_local), 6)}
                       for b in arm.data.bones]
    roles, roles_missing = present_roles(skel["roles"], {b.name for b in arm.data.bones}, tcfg.get("meshyRoles"))
    report["roles"] = dict(roles, carrySocket=sock_cfg["node"] if sock_cfg else None)
    report["rolesMissing"] = roles_missing
    report["meshes"] = {m["mesh"]: {"node": n, "vertices": len(m["object"].data.vertices)} for n, m in final.items()}
    report["outputs"] = {
        "combinedGlb": {"path": mc.repo_rel(out_glb), "bytes": os.path.getsize(out_glb), "sha256": mc.sha256_file(out_glb)},
        "combinedBlend": {"path": mc.repo_rel(blend_path), "bytes": os.path.getsize(blend_path)},
    }
    # Round trip: the written file against the scene it came from (separate Blender process).
    verify_out = os.path.join(out_dir, "combined.verify.json")
    res = subprocess.run([bpy.app.binary_path, "--background", "--factory-startup", "--python",
                          os.path.join(os.path.dirname(os.path.abspath(__file__)), "verify_combined.py"), "--",
                          args.dog, "--config", os.path.abspath(args.config), "--dir", out_dir, "--out", verify_out],
                         capture_output=True, text=True)
    if res.returncode != 0 or not os.path.exists(verify_out):
        raise SystemExit(f"verify_combined.py failed: {res.stderr[-2000:]}")
    ver = mc.read_json(verify_out)
    report["roundTrip"] = {"report": mc.repo_rel(verify_out), "restMaxMm": ver["restMaxMm"], "worstMm": ver["worstMm"],
                           "actionsChecked": len(ver["actions"]), "meshesChecked": ver.get("meshes")}
    mc.write_json(os.path.join(out_dir, "combined.summary.json"), report)
    partial = os.path.join(out_dir, "combined.summary.partial.json")
    if os.path.exists(partial):
        os.remove(partial)
    log(f"wrote {out_glb} ({report['outputs']['combinedGlb']['bytes']} bytes)")


main()
