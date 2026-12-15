"""Retarget a dog's legacy signature clips onto its Meshy skeleton (stage 2, step 5 of transfer.py).

Called by transfer.py as run(dog, tcfg, skel, arm, legacy_arm, final, legacy_actions, fps); everything
dog-specific comes from the dog's 'transfer.retarget' block in dogs.json:
  clips        legacy clip names; each becomes retarget_<clip>
  method       'skin-fit' (default) or 'constraints'
  root         {meshy, legacy}: the Meshy root bone follows this legacy bone rigidly, location included
  fitSweeps    skin-fit refinement sweeps (default 4)
  contact      legacy bones whose vertices count as torso / lower limbs for the pass-through check
  constraintsMethod {follow, rotationMap, ik}: only for method 'constraints'

Method 'skin-fit' (default): see class SkinFit. Every Meshy bone takes, per 30 fps frame, the rigid
  motion that best carries the vertices it skins from rest onto the approved mesh as the legacy skeleton
  deforms it (weighted Kabsch), refined with SSDR sweeps on the blended skin. No bone map is needed: the
  legacy skin itself says what moves each region. Bones that skin too little follow the legacy bone that
  skins most of their vertices; the root follows the registry's root bone.

Method 'constraints', all with constraints that are then baked (visual keying) at 30 fps:
  pass 1, rotation retarget, rest-pose corrected: each mapped Meshy bone gets a Copy Rotation (world
          to world) from a helper empty parented to its legacy bone and placed at the Meshy bone's
          rest transform. A Meshy bone therefore turns exactly as its legacy bone turns, each measured
          from its own rest pose. The root takes Copy Transforms instead, so the body's travel and
          height come along.
  pass 2, paw contact: the two skeletons put their joints in different places, so rotations alone
          land the paws slightly off the legacy paws. On a throwaway copy of the armature, a locked
          tip bone per leg (parent head to effector head) carries an IK constraint (no stretch) whose
          target is a helper on the legacy paw at the effector's rest position; the effector keeps
          the legacy paw's rotation. Baked over pass 1, and the leg bones' keys come back to the real
          armature. This is a recorded reach correction (QUADRUPED-LOCOMOTION.md): its size is in the
          report. The real armature's bones are never edited.
  morphs: the legacy clip's shape-key channels (lids, breath) are copied onto a KEY slot of the
          same action, so the approved meshes' morph animation plays with the new skeleton.
Checks per clip (new skin against the legacy skin on the same approved mesh, vertex for vertex):
  whole-mesh deviation; sole centroids per paw; slide inside every interval where the legacy paw is
  planted; lower-limb/torso surface intersections, new against legacy; loop seam.
"""

import math

import bpy

import numpy as np
from bpy_extras import anim_utils
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import meshy_common as mc

PLANT_HEIGHT_M = 0.005      # sole centroid within 5 mm of its rest height
PLANT_SPEED_M = 0.001       # and moving less than 1 mm per 30 fps frame
SOLE_BAND_M = 0.012         # lowest 12 mm of the rest coat are the soles
CONTACT_EVERY = 3           # pass-through check on every 3rd frame


def log(msg):
    print(f"[retarget] {msg}", flush=True)


def bake_options():
    return anim_utils.BakeOptions(only_selected=False, do_pose=True, do_object=False, do_visual_keying=True,
                                  do_constraint_clear=False, do_parents_clear=False, do_clean=False,
                                  do_location=True, do_rotation=True, do_scale=True, do_bbone=False,
                                  do_custom_props=False)


def bake(obj, frames, name, clear=False):
    """Bake the visual pose (constraints included) of every bone. With clear=True the object first
    loses its action and pose, so bones no constraint drives stay at rest."""
    if clear:
        if obj.animation_data:
            obj.animation_data.action = None
        mc.clear_pose(obj)
    act = anim_utils.bake_action(obj, action=None, frames=frames, bake_options=bake_options())
    act.name = name
    mc.assign_action(obj, act)
    return act


def helper(name, legacy_arm, bone, world):
    if bone not in legacy_arm.data.bones:
        raise SystemExit(f"retarget map names legacy bone '{bone}', which the legacy rig lacks")
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.01
    bpy.context.scene.collection.objects.link(e)
    e.parent = legacy_arm
    e.parent_type = "BONE"
    e.parent_bone = bone
    bpy.context.view_layer.update()
    e.matrix_world = world
    return e


def strip(arm, tag):
    for pb in arm.pose.bones:
        for c in [c for c in pb.constraints if c.name.startswith(tag)]:
            pb.constraints.remove(c)


def set_meshes_enabled(objs, enabled):
    for o in objs:
        o.hide_viewport = not enabled
    bpy.context.view_layer.update()


def world_coords(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    ev.to_mesh_clear()
    m = np.array(ev.matrix_world)
    return co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]


def legacy_slots(act):
    obj = next((s for s in act.slots if s.target_id_type == "OBJECT"), None)
    key = next((s for s in act.slots if s.target_id_type == "KEY"), None)
    return obj, key


def attachment(body_rest, mesh_rest):
    """For every vertex of a mesh worn on the body (eyelid, sweater, fitted coat): its nearest body vertex at
    rest and the offset to it. drift() then says how far it slides against that spot when both move."""
    from mathutils.kdtree import KDTree
    tree = KDTree(len(body_rest))
    for i, p in enumerate(body_rest):
        tree.insert(p, i)
    tree.balance()
    near = np.array([tree.find(p)[1] for p in mesh_rest], dtype=np.int64)
    return near, mesh_rest - body_rest[near]


def drift(body_now, mesh_now, att):
    near, off = att
    return np.linalg.norm((mesh_now - body_now[near]) - off, axis=1)


def mesh_pairs(final, key_idents):
    """(node, legacy object, new object, legacy KEY-slot identifier) for every approved mesh; the
    alignment (body) mesh is not special here."""
    return [(node, m["legacy"], m["object"], key_idents.get(node)) for node, m in final.items()]


def copy_key_channels(src_act, src_slot, dst_act, slot_name, frames):
    """Shape-key channels of the legacy clip, sampled on the 30 fps frames, onto a KEY slot of dst named
    after the mesh object it drives (export and replay find it by that name)."""
    src_bag = mc.channelbag(src_act, src_slot)
    if src_bag is None or not len(src_bag.fcurves):
        return None
    slot = dst_act.slots.new(id_type="KEY", name=slot_name)
    bag = mc.channelbag(dst_act, slot, create=True)
    for fc in src_bag.fcurves:
        const = all(kp.interpolation == "CONSTANT" for kp in fc.keyframe_points)
        out = bag.fcurves.new(fc.data_path, index=fc.array_index)
        out.keyframe_points.add(len(frames))
        co = np.empty(len(frames) * 2)
        co[0::2] = frames
        co[1::2] = [fc.evaluate(f) for f in frames]
        out.keyframe_points.foreach_set("co", co)
        for kp in out.keyframe_points:
            kp.interpolation = "CONSTANT" if const else "LINEAR"
        out.update()
    return slot


# --- Pass 1 and pass 2 ------------------------------------------------------------------------

def setup_pass1(arm, legacy_arm, rcfg):
    rest = {b.name: arm.matrix_world @ b.matrix_local for b in arm.data.bones}
    root = rcfg["root"]
    helpers = {}
    for meshy, legacy in [(root["meshy"], root["legacy"])] + [(m, l) for m, l in rcfg["rotationMap"].items() if m != root["meshy"]]:
        if meshy not in arm.data.bones:
            raise SystemExit(f"retarget map names Meshy bone '{meshy}', which the rig lacks")
        helpers[meshy] = helper(f"rt_{meshy}", legacy_arm, legacy, rest[meshy])
    bpy.context.view_layer.update()
    err = max((helpers[m].matrix_world.to_translation() - rest[m].to_translation()).length for m in helpers)
    full = rcfg.get("follow", "rotation") == "transforms"
    for meshy, h in helpers.items():
        pb = arm.pose.bones[meshy]
        c = pb.constraints.new("COPY_TRANSFORMS" if (full or meshy == root["meshy"]) else "COPY_ROTATION")
        c.name = "rt_pass1"
        c.target = h
        c.owner_space = "WORLD"
        c.target_space = "WORLD"
        if c.type == "COPY_ROTATION":
            c.mix_mode = "REPLACE"
    return helpers, err


def ik_rig(arm, legacy_arm, rcfg, helpers):
    """A throwaway copy of the armature with a locked tip bone per leg and the IK constraints."""
    ik_arm = arm.copy()
    ik_arm.data = arm.data.copy()
    ik_arm.name = "rt_ik_rig"
    bpy.context.scene.collection.objects.link(ik_arm)
    for pb in ik_arm.pose.bones:
        for c in list(pb.constraints):
            pb.constraints.remove(c)
    bpy.context.view_layer.objects.active = ik_arm
    for o in bpy.context.view_layer.objects:
        o.select_set(o == ik_arm)
    with bpy.context.temp_override(active_object=ik_arm, object=ik_arm, selected_objects=[ik_arm]):
        bpy.ops.object.mode_set(mode="EDIT")
        ebs = ik_arm.data.edit_bones
        for leg in rcfg["ik"]:
            eff = ebs[leg["effector"]]
            tip = ebs.new(f"rt_tip.{leg['effector']}")
            tip.head = eff.parent.head.copy()
            tip.tail = eff.head.copy()
            tip.parent = eff.parent
            tip.use_connect = False
            tip.use_deform = False
        bpy.ops.object.mode_set(mode="OBJECT")
    rest = {b.name: arm.matrix_world @ b.matrix_local for b in arm.data.bones}
    targets = {}
    for leg in rcfg["ik"]:
        tip = ik_arm.pose.bones[f"rt_tip.{leg['effector']}"]
        tip.lock_ik_x = tip.lock_ik_y = tip.lock_ik_z = True
        tgt = helper(f"rt_ik.{leg['effector']}", legacy_arm, leg["legacy"], rest[leg["effector"]])
        targets[leg["effector"]] = tgt
        c = tip.constraints.new("IK")
        c.name = "rt_ik"
        c.target = tgt
        c.use_tail = True
        c.chain_count = 1 + int(leg["chain"])
        c.use_stretch = False
        c.iterations = 500
        eff = ik_arm.pose.bones[leg["effector"]]
        c2 = eff.constraints.new("COPY_ROTATION")
        c2.name = "rt_ik_rot"
        c2.target = helpers.get(leg["effector"])
        c2.owner_space = "WORLD"
        c2.target_space = "WORLD"
        c2.mix_mode = "REPLACE"
    return ik_arm, targets


def chain_bones(arm, leg):
    out = []
    b = arm.data.bones[leg["effector"]].parent
    for _ in range(int(leg["chain"])):
        out.append(b.name)
        b = b.parent
    return out


def merge_leg_keys(pass1, pass2, bone_names):
    """pass1 with the keys of the listed bones replaced by pass2's."""
    bag1, bag2 = mc.channelbag(pass1), mc.channelbag(pass2)
    for name in bone_names:
        prefix = f'pose.bones["{name}"].'
        for fc in [fc for fc in bag1.fcurves if fc.data_path.startswith(prefix)]:
            bag1.fcurves.remove(fc)
        for fc in [fc for fc in bag2.fcurves if fc.data_path.startswith(prefix)]:
            out = bag1.fcurves.new(fc.data_path, index=fc.array_index, group_name=name)
            n = len(fc.keyframe_points)
            co = np.empty(n * 2)
            fc.keyframe_points.foreach_get("co", co)
            out.keyframe_points.add(n)
            out.keyframe_points.foreach_set("co", co)
            for kp in out.keyframe_points:
                kp.interpolation = "LINEAR"
            out.update()


# --- Checks ---------------------------------------------------------------------------------------

def sole_sets(rest_pts, yaw):
    fwd = np.array(Matrix.Rotation(-yaw, 3, "Z") @ Vector((0.0, -1.0, 0.0)))
    right = np.array(Vector(fwd).cross(Vector((0.0, 0.0, 1.0))))
    z = rest_pts[:, 2]
    low = z < z.min() + SOLE_BAND_M
    f, s = rest_pts @ fwd, rest_pts @ right
    f_mid = 0.5 * (f[low].min() + f[low].max())
    s_mid = np.median(s[low])
    return {"foreLeft": np.nonzero(low & (f >= f_mid) & (s < s_mid))[0],
            "foreRight": np.nonzero(low & (f >= f_mid) & (s >= s_mid))[0],
            "hindLeft": np.nonzero(low & (f < f_mid) & (s < s_mid))[0],
            "hindRight": np.nonzero(low & (f < f_mid) & (s >= s_mid))[0]}


def region_verts(legacy_ob, bone_names):
    want = {legacy_ob.vertex_groups[n].index for n in bone_names if n in legacy_ob.vertex_groups}
    out = []
    for v in legacy_ob.data.vertices:
        if v.groups and max(v.groups, key=lambda g: g.weight).group in want:
            out.append(v.index)
    return out


def region_faces(legacy_ob, bone_names):
    """Faces whose three vertices are all dominated by one of the given legacy bones."""
    want = {legacy_ob.vertex_groups[n].index for n in bone_names if n in legacy_ob.vertex_groups}
    dom = np.full(len(legacy_ob.data.vertices), -1)
    for v in legacy_ob.data.vertices:
        if v.groups:
            g = max(v.groups, key=lambda g: g.weight)
            dom[v.index] = g.group
    inside = np.isin(dom, list(want))
    polys = [tuple(p.vertices) for p in legacy_ob.data.polygons if all(inside[i] for i in p.vertices)]
    return polys


def intersections(pts, faces_a, faces_b, limb_verts):
    """Crossing triangle pairs between the two regions, and how deep lower-limb vertices sit behind the
    torso surface (signed against the nearest torso face's outward normal; deeper than 1 mm counts)."""
    if not faces_a or not faces_b:
        return 0, 0, 0.0
    verts = [Vector(p) for p in pts]
    ta = BVHTree.FromPolygons(verts, faces_a, all_triangles=True)
    tb = BVHTree.FromPolygons(verts, faces_b, all_triangles=True)
    pairs = len(ta.overlap(tb))
    inside, deepest = 0, 0.0
    for i in limb_verts:
        loc, nrm, _idx, dist = ta.find_nearest(verts[i], 0.05)
        if loc is None:
            continue
        depth = -(verts[i] - loc).dot(nrm)
        if depth > 0.001:
            inside += 1
            deepest = max(deepest, depth)
    return pairs, inside, deepest


def paw_report(c_leg, c_new, rest_leg):
    """Planted intervals from the legacy soles; slide of legacy and new soles inside them (mm)."""
    n = len(c_leg)
    planted = np.zeros(n, dtype=bool)
    for f in range(n):
        low = c_leg[f][2] - rest_leg[2] < PLANT_HEIGHT_M
        still = True
        if f > 0:
            still = np.linalg.norm(c_leg[f][:2] - c_leg[f - 1][:2]) < PLANT_SPEED_M
        if f + 1 < n:
            still = still and np.linalg.norm(c_leg[f + 1][:2] - c_leg[f][:2]) < PLANT_SPEED_M
        planted[f] = low and still
    runs, f = [], 0
    while f < n:
        if planted[f]:
            g = f
            while g + 1 < n and planted[g + 1]:
                g += 1
            if g - f >= 2:
                runs.append((f, g))
            f = g + 1
        else:
            f += 1
    out_runs = []
    for a, b in runs:
        slide_leg = max(np.linalg.norm(c_leg[k][:2] - c_leg[a][:2]) for k in range(a, b + 1))
        slide_new = max(np.linalg.norm(c_new[k][:2] - c_new[a][:2]) for k in range(a, b + 1))
        drift_new = max(np.linalg.norm(c_new[k] - c_new[a]) for k in range(a, b + 1))
        off = max(np.linalg.norm(c_new[k] - c_leg[k]) for k in range(a, b + 1))
        out_runs.append({"frames": [a, b], "legacySlideMm": round(float(slide_leg) * 1000, 3),
                         "newSlideMm": round(float(slide_new) * 1000, 3),
                         "newDriftMm": round(float(drift_new) * 1000, 3),
                         "newToLegacyMm": round(float(off) * 1000, 3)})
    every = [float(np.linalg.norm(c_new[k] - c_leg[k])) for k in range(n)]
    return {"plantedIntervals": out_runs,
            "maxNewSlideInPlantedMm": max((r["newSlideMm"] for r in out_runs), default=None),
            "maxLegacySlideInPlantedMm": max((r["legacySlideMm"] for r in out_runs), default=None),
            "maxNewToLegacyMm": round(max(every) * 1000, 3),
            "lowestNewSoleCentroidZmm": round(float(min(c[2] for c in c_new)) * 1000, 3),
            "lowestLegacySoleCentroidZmm": round(float(min(c[2] for c in c_leg)) * 1000, 3)}


def evaluate(clip, legacy_arm, legacy_coat, legacy_act, arm, coat, act, frames, soles, regions, rest_leg,
             coat_ident=None, others=(), attach=None, worn_on=None):
    """Checks of one retarget. `others` = (node, legacy object, new object, legacy KEY identifier) for the
    approved meshes besides the body: each gets its own whole-mesh deviation, morphs playing on both, and,
    with `attach` ({node: attachment()}), how far it slides on the body (or on the mesh worn_on names for
    it), legacy and new. coat_ident is the KEY-slot identifier of the legacy body mesh (None: found from its
    shape keys)."""
    worn_on = worn_on or {}
    o_slot, _k = legacy_slots(legacy_act)
    mc.assign_action(legacy_arm, legacy_act, o_slot)
    mc.assign_action(arm, act)
    for lob, nob, ident in [(legacy_coat, coat, coat_ident)] + [(o[1], o[2], o[3]) for o in others]:
        if lob.data.shape_keys is not None:
            mc.play_on_meshes(legacy_act, [lob], {lob.name: ident} if ident else None)
        if nob.data.shape_keys is not None:
            mc.play_on_meshes(act, [nob])
    dev_max, dev_p99, lowest, lowest_leg = [], [], [], []
    c_leg = {k: [] for k in soles}
    c_new = {k: [] for k in soles}
    contact = []
    other_dev = {o[0]: {"max": [], "p99": [], "driftLegacy": [], "driftNew": [], "driftLegacyP99": [], "driftNewP99": []}
                 for o in others}
    for i, f in enumerate(frames):
        bpy.context.scene.frame_set(int(f))
        a = world_coords(legacy_coat)
        b = world_coords(coat)
        d = np.linalg.norm(a - b, axis=1)
        dev_max.append(float(d.max()))
        dev_p99.append(float(np.percentile(d, 99)))
        lowest.append(float(b[:, 2].min()))
        lowest_leg.append(float(a[:, 2].min()))
        for k, idx in soles.items():
            c_leg[k].append(a[idx].mean(axis=0))
            c_new[k].append(b[idx].mean(axis=0))
        if regions and i % CONTACT_EVERY == 0:
            contact.append((int(f), intersections(a, *regions), intersections(b, *regions)))
        now = {node: (world_coords(lob), world_coords(nob)) for node, lob, nob, _ident in others}
        for node, lob, nob, _ident in others:
            pa, pb = now[node]
            do = np.linalg.norm(pa - pb, axis=1)
            od = other_dev[node]
            od["max"].append(float(do.max()))
            od["p99"].append(float(np.percentile(do, 99)))
            if attach and node in attach:
                ref = worn_on.get(node)
                ra, rb = now[ref] if ref in now else (a, b)
                dl, dn = drift(ra, pa, attach[node]), drift(rb, pb, attach[node])
                od["driftLegacy"].append(float(dl.max()))
                od["driftNew"].append(float(dn.max()))
                od["driftLegacyP99"].append(float(np.percentile(dl, 99)))
                od["driftNewP99"].append(float(np.percentile(dn, 99)))
    paws = {k: paw_report(c_leg[k], c_new[k], rest_leg[k]) for k in soles}
    worst = int(np.argmax(dev_max))
    out = {
        "meshDeviationFromLegacyMm": {"max": round(max(dev_max) * 1000, 2), "atFrame": int(frames[worst]),
                                      "p99Max": round(max(dev_p99) * 1000, 2),
                                      "p99Mean": round(float(np.mean(dev_p99)) * 1000, 2)},
        "lowestVertexZmm": round(min(lowest) * 1000, 2),
        "lowestLegacyVertexZmm": round(min(lowest_leg) * 1000, 2),
        "paws": paws,
    }
    if others:
        out["otherMeshesDeviationFromLegacyMm"] = {
            node: {"max": round(max(v["max"]) * 1000, 2), "atFrame": int(frames[int(np.argmax(v["max"]))]),
                   "p99Max": round(max(v["p99"]) * 1000, 2), "p99Mean": round(float(np.mean(v["p99"])) * 1000, 2)}
            for node, v in other_dev.items()}
        if attach:
            out["slideOnBodyMm"] = {
                node: {"legacyMax": round(max(v["driftLegacy"]) * 1000, 2), "newMax": round(max(v["driftNew"]) * 1000, 2),
                       "legacyP99Max": round(max(v["driftLegacyP99"]) * 1000, 2),
                       "newP99Max": round(max(v["driftNewP99"]) * 1000, 2)}
                for node, v in other_dev.items() if v["driftNew"]}
    if contact:
        out["limbTorsoIntersections"] = {
            "framesChecked": len(contact),
            "crossingPairsLegacyMax": max(c[1][0] for c in contact), "crossingPairsNewMax": max(c[2][0] for c in contact),
            "limbVerticesInsideTorsoLegacyMax": max(c[1][1] for c in contact),
            "limbVerticesInsideTorsoNewMax": max(c[2][1] for c in contact),
            "deepestInsideLegacyMm": round(max(c[1][2] for c in contact) * 1000, 2),
            "deepestInsideNewMm": round(max(c[2][2] for c in contact) * 1000, 2),
            "framesWhereNewIsDeeper": [c[0] for c in contact if c[2][2] > c[1][2] + 0.001],
        }
    legacy_arm.animation_data.action = None
    arm.animation_data.action = None
    for ob in [legacy_coat, coat] + [o[1] for o in others] + [o[2] for o in others]:
        if ob.data.shape_keys is not None and ob.data.shape_keys.animation_data:
            ob.data.shape_keys.animation_data.action = None
    return out


def ik_effect(pass1, final, legs, arm):
    """Largest change pass 2 made to each leg's chain rotations (degrees)."""
    b1, b2 = mc.channelbag(pass1), mc.channelbag(final)
    out = {}
    for leg in legs:
        worst = 0.0
        for name in chain_bones(arm, leg):
            path = f'pose.bones["{name}"].rotation_quaternion'
            c1 = {fc.array_index: fc for fc in b1.fcurves if fc.data_path == path}
            c2 = {fc.array_index: fc for fc in b2.fcurves if fc.data_path == path}
            if len(c1) != 4 or len(c2) != 4:
                continue
            for kp in c1[0].keyframe_points:
                f = kp.co[0]
                q1 = np.array([c1[i].evaluate(f) for i in range(4)])
                q2 = np.array([c2[i].evaluate(f) for i in range(4)])
                d = min(1.0, abs(float(np.dot(q1 / np.linalg.norm(q1), q2 / np.linalg.norm(q2)))))
                worst = max(worst, math.degrees(2 * math.acos(d)))
        out[leg["effector"]] = round(worst, 3)
    return out


def ik_residual(arm, targets, frames):
    worst = {k: 0.0 for k in targets}
    for f in frames:
        bpy.context.scene.frame_set(int(f))
        for eff, tgt in targets.items():
            head = arm.matrix_world @ arm.pose.bones[eff].head
            worst[eff] = max(worst[eff], (head - tgt.matrix_world.to_translation()).length)
    return {k: round(v * 1000, 3) for k, v in worst.items()}


# --- Entry ----------------------------------------------------------------------------------------

# --- Skin fit ------------------------------------------------------------------------------------

FIT_MIN_WEIGHT = 0.02      # vertices a Meshy bone skins with at least this weight take part in its fit
FIT_MIN_MASS = 30.0        # below this summed weight a bone follows its main legacy bone rigidly
FIT_MIN_SPREAD = 1e-3      # and also when its vertices are (nearly) collinear
FIT_SWEEPS = 4             # refinement sweeps on the blended skin (SSDR bone update)
FIT_REFINE_MIN_WEIGHT = 0.1


def skin_matrix(ob, names):
    col = {n: i for i, n in enumerate(names)}
    gname = {g.index: g.name for g in ob.vertex_groups}
    W = np.zeros((len(ob.data.vertices), len(names)))
    for v in ob.data.vertices:
        for g in v.groups:
            j = col.get(gname[g.group])
            if j is not None:
                W[v.index, j] = g.weight
    return W


def overlap_map(coat, legacy_coat, meshy_names):
    """For every Meshy bone, the legacy bones that skin the same vertices (shares of the weight product)."""
    legacy_names = [g.name for g in legacy_coat.vertex_groups]
    Wm, Wl = skin_matrix(coat, meshy_names), skin_matrix(legacy_coat, legacy_names)
    H = Wm.T @ Wl
    out = {}
    for i, b in enumerate(meshy_names):
        tot = float(H[i].sum())
        order = np.argsort(-H[i])
        out[b] = {"mass": round(float(Wm[:, i].sum()), 3),
                  "legacyShares": [[legacy_names[j], round(float(H[i, j]) / tot, 3)] for j in order[:3]
                                   if tot > 0 and H[i, j] / tot >= 0.02]}
    return out, Wm


def kabsch(P, Q, w):
    """Weighted rigid fit: the 4x4 (R, t) minimising sum w |R p + t - q|^2."""
    wn = w / w.sum()
    cp = wn @ P
    cq = wn @ Q
    C = ((P - cp) * wn[:, None]).T @ (Q - cq)
    U, _S, Vt = np.linalg.svd(C)
    d = 1.0 if np.linalg.det(Vt.T @ U.T) >= 0 else -1.0
    R = Vt.T @ np.diag([1.0, 1.0, d]) @ U.T
    M = np.eye(4)
    M[:3, :3] = R
    M[:3, 3] = cq - R @ cp
    return M


def bone_order(arm):
    order, todo = [], [b for b in arm.data.bones if b.parent is None]
    while todo:
        b = todo.pop(0)
        order.append(b.name)
        todo.extend(b.children)
    return order


class SkinFit:
    """Per frame, every Meshy bone takes the rigid motion that best carries the vertices it skins (by its
    own weights) from rest onto the approved mesh as the legacy skeleton deforms it (morphs off), by
    weighted Kabsch. Bones that skin too little follow their main legacy bone rigidly (rest-corrected);
    the root follows the registry's root bone. World motions become local keys through the hierarchy."""

    name = "skin-fit"

    def __init__(self, arm, legacy_arm, coat, legacy_coat, rcfg, rest_pts):
        self.arm, self.legacy_arm, self.coat, self.legacy_coat = arm, legacy_arm, coat, legacy_coat
        names = [b.name for b in arm.data.bones]
        self.overlap, W = overlap_map(coat, legacy_coat, names)
        self.order = bone_order(arm)
        self.A = np.array(arm.matrix_world)
        self.A_inv = np.linalg.inv(self.A)
        self.rest = {b.name: np.array(b.matrix_local) for b in arm.data.bones}
        self.rest_inv = {k: np.linalg.inv(v) for k, v in self.rest.items()}
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in arm.data.bones}
        self.fits, self.rigid, self.with_parent = {}, {}, []
        root = rcfg["root"]
        for j, b in enumerate(names):
            idx = np.nonzero(W[:, j] >= FIT_MIN_WEIGHT)[0]
            w = W[idx, j]
            ok = b != root["meshy"] and w.sum() >= FIT_MIN_MASS
            if ok:
                P = rest_pts[idx]
                c = (w / w.sum()) @ P
                ev = np.linalg.eigvalsh(((P - c) * (w / w.sum())[:, None]).T @ (P - c))
                ok = ev[0] / max(ev[-1], 1e-12) >= FIT_MIN_SPREAD
            if ok:
                self.fits[b] = (idx, w, rest_pts[idx])
            elif b == root["meshy"]:
                self.rigid[b] = root["legacy"]
            elif self.overlap[b]["legacyShares"]:
                self.rigid[b] = self.overlap[b]["legacyShares"][0][0]
            else:
                # Skins no vertex of the body mesh at all: keeps its rest pose relative to its parent.
                self.with_parent.append(b)
        self.with_parent = [b for b in self.order if b in self.with_parent]
        self.legacy_rest_inv = {lb: np.linalg.inv(np.array(legacy_arm.matrix_world @ legacy_arm.data.bones[lb].matrix_local))
                                for lb in set(self.rigid.values())}
        self.sweeps = int(rcfg.get("fitSweeps", FIT_SWEEPS))
        self.names, self.W, self.rest_pts = names, W, rest_pts
        self.nz = [np.nonzero(W[:, j] > 0)[0] for j in range(len(names))]
        self.refine_idx = [np.nonzero(W[:, j] >= FIT_REFINE_MIN_WEIGHT)[0] for j in range(len(names))]

    def deltas(self, Q):
        D = {b: kabsch(P, Q[idx], w) for b, (idx, w, P) in self.fits.items()}
        for b, lb in self.rigid.items():
            now = np.array(self.legacy_arm.matrix_world @ self.legacy_arm.pose.bones[lb].matrix)
            D[b] = now @ self.legacy_rest_inv[lb]
        for b in self.with_parent:  # parents first (bone order); they skin nothing, so refine ignores them
            D[b] = D[self.parent[b]]
        if self.sweeps:
            self.refine(D, Q)
            for b in self.with_parent:
                D[b] = D[self.parent[b]]
        return D

    def refine(self, D, Q):
        """SSDR rigid-bone update: each fitted bone is refitted to what the other bones leave unexplained,
        r = q - sum_{c != b} w_c D_c p, by weighted Kabsch on r / w_b with weights w_b^2. This lowers the
        error of the blended skin, which is what the approved mesh is compared against."""
        P, W, names = self.rest_pts, self.W, self.names
        blend = np.zeros_like(P)
        for j, b in enumerate(names):
            nz = self.nz[j]
            M = D[b]
            blend[nz] += W[nz, j, None] * (P[nz] @ M[:3, :3].T + M[:3, 3])
        for _ in range(self.sweeps):
            for j, b in enumerate(names):
                if b not in self.fits:
                    continue
                idx = self.refine_idx[j]
                if len(idx) < 10:
                    continue
                w = W[idx, j]
                M = D[b]
                own = P[idx] @ M[:3, :3].T + M[:3, 3]
                target = (Q[idx] - blend[idx] + w[:, None] * own) / w[:, None]
                M2 = kabsch(P[idx], target, w * w)
                nz = self.nz[j]
                blend[nz] += W[nz, j, None] * ((P[nz] @ M2[:3, :3].T + M2[:3, 3]) - (P[nz] @ M[:3, :3].T + M[:3, 3]))
                D[b] = M2

    def basis(self, D):
        Pm, out = {}, {}
        for b in self.order:
            Pm[b] = self.A_inv @ D[b] @ self.A @ self.rest[b]
            p = self.parent[b]
            if p is None:
                M = self.rest_inv[b] @ Pm[b]
            else:
                M = self.rest_inv[b] @ self.rest[p] @ np.linalg.inv(Pm[p]) @ Pm[b]
            out[b] = Matrix(M.tolist()).decompose()
        return out

    def make(self, clip, src, o_slot, frames, meshes):
        set_meshes_enabled([m for m in meshes if m is not self.legacy_coat], False)
        set_meshes_enabled([self.legacy_coat], True)
        keys = self.legacy_coat.data.shape_keys
        if keys is not None:
            if keys.animation_data:
                keys.animation_data.action = None
            for kb in keys.key_blocks[1:]:
                kb.value = 0.0
        mc.assign_action(self.legacy_arm, src, o_slot)
        tracks = {b: [] for b in self.order}
        for f in frames:
            bpy.context.scene.frame_set(int(f))
            Q = world_coords(self.legacy_coat)
            for b, (loc, rot, scale) in self.basis(self.deltas(Q)).items():
                tracks[b].append((loc, rot, scale))
        act = bpy.data.actions.new(f"retarget_{clip}")
        slot = act.slots.new(id_type="OBJECT", name=self.arm.name)
        bag = mc.channelbag(act, slot, create=True)
        for b, seq in tracks.items():
            q = np.array([[r.w, r.x, r.y, r.z] for _l, r, _s in seq])
            for k in range(1, len(q)):
                if np.dot(q[k], q[k - 1]) < 0:
                    q[k] = -q[k]
            chans = (("location", np.array([list(l) for l, _r, _s in seq])), ("rotation_quaternion", q),
                     ("scale", np.array([list(s) for _l, _r, s in seq])))
            for prop, vals in chans:
                for i in range(vals.shape[1]):
                    fc = bag.fcurves.new(f'pose.bones["{b}"].{prop}', index=i, group_name=b)
                    fc.keyframe_points.add(len(frames))
                    co = np.empty(len(frames) * 2)
                    co[0::2] = frames
                    co[1::2] = vals[:, i]
                    fc.keyframe_points.foreach_set("co", co)
                    for kp in fc.keyframe_points:
                        kp.interpolation = "LINEAR"
                    fc.update()
        return act, None

    def cleanup(self):
        pass

    def summary(self):
        return {"method": "skin-fit: per frame, weighted Kabsch fit of every Meshy bone's skinned vertices "
                          "(rest to the legacy-deformed approved mesh, morphs off); low-mass or degenerate bones "
                          "follow their main legacy bone rigidly; root follows the registry root bone",
                "fitMinWeight": FIT_MIN_WEIGHT, "fitMinMass": FIT_MIN_MASS, "refinementSweeps": self.sweeps,
                "refinementMinWeight": FIT_REFINE_MIN_WEIGHT,
                "fittedBones": sorted(self.fits), "rigidBones": dict(sorted(self.rigid.items())),
                "bonesKeptOnTheirParent": self.with_parent,
                "skinOverlap": self.overlap}


class ConstraintRetarget:
    """The constraint method (rotation-based, rest-pose corrected), with the IK paw-contact pass."""

    name = "constraints"

    def __init__(self, arm, legacy_arm, rcfg):
        self.arm, self.legacy_arm, self.rcfg = arm, legacy_arm, rcfg
        self.helpers, self.helper_err = setup_pass1(arm, legacy_arm, rcfg)
        self.ik_arm, self.targets = (ik_rig(arm, legacy_arm, rcfg, self.helpers) if rcfg.get("ik") else (None, {}))
        self.leg_bones = sorted({b for leg in rcfg.get("ik", []) for b in chain_bones(arm, leg)} |
                                {leg["effector"] for leg in rcfg.get("ik", [])})

    def make(self, clip, src, o_slot, frames, meshes):
        arm = self.arm
        set_meshes_enabled(meshes, False)
        for pb in arm.pose.bones:
            for c in pb.constraints:
                if c.name.startswith("rt_"):
                    c.mute = False
        mc.assign_action(self.legacy_arm, src, o_slot)
        pass1 = bake(arm, [int(f) for f in frames], f"rt_pass1_{clip}", clear=True)
        final_act = pass1
        if self.ik_arm is not None:
            mc.assign_action(self.ik_arm, pass1)
            pass2 = bake(self.ik_arm, [int(f) for f in frames], f"rt_pass2_{clip}")
            final_act = pass1.copy()
            merge_leg_keys(final_act, pass2, self.leg_bones)
            self.ik_arm.animation_data.action = None
            bpy.data.actions.remove(pass2)
        final_act.name = f"retarget_{clip}"
        for pb in arm.pose.bones:
            for c in pb.constraints:
                if c.name.startswith("rt_"):
                    c.mute = True
        mc.assign_action(arm, final_act)
        ik_info = None
        if self.ik_arm is not None:
            ik_info = {"chainRotationChangeDeg": ik_effect(pass1, final_act, self.rcfg["ik"], arm),
                       "effectorToTargetMaxMm": ik_residual(arm, self.targets, frames)}
            bpy.data.actions.remove(pass1)
        return final_act, ik_info

    def cleanup(self):
        strip(self.arm, "rt_")
        if self.ik_arm is not None:
            data = self.ik_arm.data
            bpy.data.objects.remove(self.ik_arm, do_unlink=True)
            bpy.data.armatures.remove(data)
        for h in list(self.helpers.values()) + list(self.targets.values()):
            bpy.data.objects.remove(h, do_unlink=True)

    def summary(self):
        rcfg = self.rcfg
        return {"method": "constraints: pass 1 Copy Rotation (world) per mapped bone from helpers on the legacy "
                          "bones at the Meshy bones' rest transforms (rest-pose corrected), Copy Transforms on the "
                          "root; pass 2 IK per leg (no stretch) on a throwaway copy pulling the paw joint onto a "
                          "helper on the legacy paw; both baked with visual keying",
                "follow": rcfg.get("follow", "rotation"), "rotationMap": rcfg["rotationMap"],
                "unmappedMeshyBones": sorted(b.name for b in self.arm.data.bones
                                             if b.name not in rcfg["rotationMap"] and b.name != rcfg["root"]["meshy"]),
                "ik": rcfg.get("ik", []), "helperPlacementErrorMm": round(self.helper_err * 1000, 6)}


# --- Entry ----------------------------------------------------------------------------------------

def run(dog, tcfg, skel, arm, legacy_arm, final, legacy_actions, fps, key_idents=None):
    """key_idents: {node: KEY-slot identifier the legacy clips use for that mesh} (transfer.py reads them
    from the import); every approved mesh with shape keys gets its legacy morph channels, on a KEY slot of
    the retarget action named after the mesh object."""
    rcfg = tcfg["retarget"]
    key_idents = key_idents or {}
    yaw = mc.bake_yaw(dog)
    body_node = tcfg.get("alignmentMeshes", [next(iter(final))])[0]
    coat, legacy_coat = final[body_node]["object"], final[body_node]["legacy"]
    meshes = [m["object"] for m in final.values()] + [m["legacy"] for m in final.values()]
    others = [p for p in mesh_pairs(final, key_idents) if p[0] != body_node]
    keyed_legacy = sum(1 for m in final.values() if m["legacy"].data.shape_keys is not None)
    by_name = {a.name: a for a in legacy_actions}
    missing = [c for c in rcfg["clips"] if c not in by_name]
    if missing:
        raise SystemExit(f"legacy clips not in the source: {missing}")

    mc.clear_pose(legacy_arm)
    legacy_arm.data.pose_position = "POSE"
    arm.data.pose_position = "POSE"
    if legacy_coat.data.shape_keys is not None:
        for kb in legacy_coat.data.shape_keys.key_blocks[1:]:
            kb.value = 0.0
    bpy.context.view_layer.update()
    rest_pts = world_coords(legacy_coat)
    soles = sole_sets(rest_pts, yaw)
    rest_leg = {k: rest_pts[idx].mean(axis=0) for k, idx in soles.items()}
    worn_on = {k: v for k, v in (tcfg.get("wornOn") or {}).items() if k in final and v in final}
    attach = {node: attachment(world_coords(final[worn_on[node]]["legacy"]) if node in worn_on else rest_pts,
                               world_coords(lob)) for node, lob, _nob, _i in others}
    regions = None
    contact = rcfg.get("contact")
    if contact and contact.get("torso") and contact.get("limbs"):
        regions = (region_faces(legacy_coat, contact["torso"]), region_faces(legacy_coat, contact["limbs"]),
                   region_verts(legacy_coat, contact["limbs"]))

    method = rcfg.get("method", "skin-fit")
    if method == "skin-fit":
        maker = SkinFit(arm, legacy_arm, coat, legacy_coat, rcfg, rest_pts)
    elif method == "constraints":
        maker = ConstraintRetarget(arm, legacy_arm, dict(rcfg, **rcfg.get("constraintsMethod", {})))
    else:
        raise SystemExit(f"unknown retarget method {method!r}")
    log(f"method {maker.name}")

    actions = []
    for clip in rcfg["clips"]:
        src = by_name[clip]
        o_slot, _k = legacy_slots(src)
        f0, f1 = src.frame_range
        frames = [float(f) for f in range(int(round(f0)), int(round(f1)) + 1)]
        final_act, extra = maker.make(clip, src, o_slot, frames, meshes)
        final_act.use_fake_user = True
        final_act.use_frame_range = True
        final_act.frame_start, final_act.frame_end = frames[0], frames[-1]
        for slot in final_act.slots:
            if slot.target_id_type == "OBJECT":
                slot.name_display = arm.name
        morph = {}
        for node, m in final.items():
            if m["object"].data.shape_keys is None:
                continue
            k_slot = mc.key_slot_for(src, m["legacy"], key_idents.get(node), keyed_legacy)
            if k_slot is not None and copy_key_channels(src, k_slot, final_act, m["object"].name, frames) is not None:
                morph[node] = k_slot.identifier
        set_meshes_enabled(meshes, True)
        checks = evaluate(clip, legacy_arm, legacy_coat, src, arm, coat, final_act, frames, soles, regions, rest_leg,
                          coat_ident=key_idents.get(body_node), others=others, attach=attach, worn_on=worn_on)
        seam_rot, seam_loc = loop_seam_bones(final_act)
        leg_seam_rot, leg_seam_loc = loop_seam_bones(src, slot=o_slot)
        info = {"name": final_act.name, "kind": "retarget", "method": maker.name, "legacyClip": clip,
                "seconds": round(frames[-1] / fps, 5), "frames30": frames[-1], "keys": len(frames),
                "morphChannels": bool(morph), "morphChannelsFrom": morph,
                "loopSeamDeg": seam_rot, "loopSeamMm": seam_loc,
                "legacyLoopSeamDeg": leg_seam_rot, "legacyLoopSeamMm": leg_seam_loc,
                "pawContactPass": extra, "checks": checks}
        actions.append(info)
        dev = checks["meshDeviationFromLegacyMm"]
        inter = checks.get("limbTorsoIntersections", {})
        inter = {"legacyMax": (inter.get("limbVerticesInsideTorsoLegacyMax"), inter.get("deepestInsideLegacyMm")),
                 "newMax": (inter.get("limbVerticesInsideTorsoNewMax"), inter.get("deepestInsideNewMm"))}
        odev = {k: v["max"] for k, v in checks.get("otherMeshesDeviationFromLegacyMm", {}).items()}
        slide = {k: (v["legacyMax"], v["newMax"]) for k, v in checks.get("slideOnBodyMm", {}).items()}
        log(f"{final_act.name}: {info['seconds']} s; mesh vs legacy max {dev['max']} mm (p99 {dev['p99Max']}); "
            f"planted slide new {[(k, v['maxNewSlideInPlantedMm']) for k, v in checks['paws'].items()]}; "
            f"sole vs legacy {[(k, v['maxNewToLegacyMm']) for k, v in checks['paws'].items()]}; "
            f"crossings legacy {inter.get('legacyMax')} new {inter.get('newMax')}; other meshes max {odev}; "
            f"slide on body (legacy, new) {slide}")

    maker.cleanup()
    mc.clear_pose(arm)
    summary = dict(maker.summary(), clips=rcfg["clips"], rootFollows=rcfg["root"],
                   method=maker.name, plantedRule={"heightMm": PLANT_HEIGHT_M * 1000, "speedMmPerFrame": PLANT_SPEED_M * 1000,
                                "soleBandMm": SOLE_BAND_M * 1000, "soleVertices": {k: int(len(v)) for k, v in soles.items()}},
                   contactRule={"everyNthFrame": CONTACT_EVERY, "torso": (contact or {}).get("torso"),
                                "limbs": (contact or {}).get("limbs"),
                                "faces": None if regions is None else {"torso": len(regions[0]), "limbs": len(regions[1])}})
    return {"summary": summary, "actions": actions}


def loop_seam_bones(act, slot=None):
    bag = mc.channelbag(act, slot)
    f0, f1 = act.frame_range
    rot, loc = 0.0, 0.0
    groups = {}
    for fc in bag.fcurves:
        groups.setdefault(fc.data_path, {})[fc.array_index] = fc
    for path, comps in groups.items():
        a = np.array([comps[i].evaluate(f0) for i in sorted(comps)])
        b = np.array([comps[i].evaluate(f1) for i in sorted(comps)])
        if path.endswith("rotation_quaternion") and len(a) == 4:
            d = min(1.0, abs(float(np.dot(a / np.linalg.norm(a), b / np.linalg.norm(b)))))
            rot = max(rot, math.degrees(2 * math.acos(d)))
        elif path.endswith("location"):
            loc = max(loc, float(np.linalg.norm(a - b)) * 1000)
    return round(rot, 4), round(loc, 4)
