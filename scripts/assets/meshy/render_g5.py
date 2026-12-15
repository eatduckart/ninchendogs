"""G5 comparison renders: a dog's current rig against its Meshy rig, in one neutral studio.

Usage (from the repo root):
  blender --background --factory-startup --python scripts/assets/meshy/render_g5.py -- <dog> <rig>
      [--out <dir>] [--only idle,walk] [--no-portrait] [--portrait-only] [--no-video]
      [--test <motion>:<seconds>[,<seconds>...]] [--measure]

<rig> is a key of the dog's g5.rigs block in dogs.json (current = the approved game model,
meshy = assets-source/meshy/<dog>/combined.glb). Everything else comes from the registry:
g5Studio (one setup for every dog: light, floor, backdrop, lens, camera azimuth and distance,
size, frame rate, encoder) and the dog's g5 block (meshes to show, eye height, motions as clip
sequences per rig, the portrait pose). Nothing here names a dog.

Per motion it renders every frame with Eevee to PNG, encodes them to an H.264 MP4 through the
sequencer (Blender's own FFmpeg) and writes <motion>__<rig>.json next to it: the clips played,
seconds, frames, the lowest point of the visible meshes per frame (the floor is y = 0; nothing is
moved to hide floor contact), the camera, and the file's size and SHA-256. --portrait-only renders
portrait__<rig>.png, a close three-quarter view that follows the eyes in the portrait pose.
--test renders stills of one motion at the given times (with its props); --measure prints the rest-pose numbers the
g5 block needs for a new dog (eye height, centre) and renders nothing.

Output goes to --out (default artifacts/g5/<dog>); stage it outside the review folder, screen it,
then copy what passes.
"""

import json
import math
import os
import shutil
import sys
import tempfile
import time

import bpy

sys.dont_write_bytecode = True
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc  # noqa: E402


# --- colour ---------------------------------------------------------------------------------

def srgb_hex_to_linear(hex_colour):
    h = hex_colour.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def node(tree, type_name, **inputs):
    n = tree.nodes.new(type_name)
    for k, v in inputs.items():
        n.inputs[k].default_value = v
    return n


# --- scene contents -------------------------------------------------------------------------

def visible_meshes(g5):
    keep = set(g5["meshes"])
    shown = []
    for ob in bpy.data.objects:
        if ob.type != "MESH":
            continue
        names = {ob.name, ob.data.name, mc.strip_suffix(ob.name), mc.strip_suffix(ob.data.name)}
        if names & keep:
            shown.append(ob)
        else:
            ob.hide_render = True
            ob.hide_viewport = True
    missing = keep - {n for ob in shown for n in (mc.strip_suffix(ob.name), mc.strip_suffix(ob.data.name), ob.name, ob.data.name)}
    if missing:
        raise SystemExit(f"g5.meshes not found in the model: {sorted(missing)}")
    return shown


def apply_visual_yaw(yaw):
    """Turn the model about the vertical axis exactly as the game pack's visualYaw does."""
    tops = [o for o in bpy.data.objects if o.parent is None]
    pivot = bpy.data.objects.new("G5_VisualYaw", None)
    bpy.context.scene.collection.objects.link(pivot)
    pivot.rotation_euler = (0.0, 0.0, yaw)  # right-handed about glTF +Y == about Blender +Z
    for ob in tops:
        ob.parent = pivot
    bpy.context.view_layer.update()
    return pivot


def the_armature():
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if len(arms) != 1:
        raise SystemExit(f"expected one armature, found {[a.name for a in arms]}")
    return arms[0]


def mute_all_nla():
    for idb in list(bpy.data.objects) + list(bpy.data.shape_keys):
        ad = idb.animation_data
        if ad is not None:
            for tr in ad.nla_tracks:
                tr.mute = True


class Player:
    """Puts an armature and its meshes' shape keys on one action at one local time."""

    def __init__(self, arm, meshes):
        self.arm = arm
        self.keys = [m.data.shape_keys for m in meshes if m.data.shape_keys is not None]
        self.key_slot_ids = {}
        for k in self.keys:
            ad = k.animation_data
            ident = None
            if ad is not None:
                ident = (ad.action_slot.identifier if ad.action_slot else None) or getattr(ad, "last_slot_identifier", None)
            self.key_slot_ids[k.name] = ident or ("KE" + k.name)
        self.current = None

    def set_action(self, act):
        if self.current is act:
            return
        mc.assign_action(self.arm, act, next((s for s in act.slots if s.target_id_type == "OBJECT"), None))
        for k in self.keys:
            slot = next((s for s in act.slots if s.target_id_type == "KEY" and s.identifier == self.key_slot_ids[k.name]), None)
            if slot is None:
                kslots = [s for s in act.slots if s.target_id_type == "KEY"]
                slot = kslots[0] if len(kslots) == 1 and len(self.keys) == 1 else None
            if slot is not None:
                mc.assign_action(k, act, slot)
            else:
                if k.animation_data is not None:
                    k.animation_data.action = None
                for kb in k.key_blocks[1:]:
                    kb.value = 0.0
        self.current = act

    def pose(self, act, local_seconds, fps):
        self.set_action(act)
        f0, f1 = act.frame_range
        f = min(f0 + local_seconds * fps, f1)
        bpy.context.scene.frame_set(int(math.floor(f)), subframe=f - math.floor(f))
        return f


def evaluated_points(meshes):
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for ob in meshes:
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3, dtype=np.float64)
        me.vertices.foreach_get("co", co)
        ev.to_mesh_clear()
        if co.size:
            m = np.array(ev.matrix_world)
            pts.append(co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3])
    return np.concatenate(pts) if pts else np.zeros((0, 3))


def eye_vertices(meshes, shape_keys):
    """Per mesh, the vertices a blink shape key moves: the eyelids, wherever they live."""
    picks = []
    for ob in meshes:
        sk = ob.data.shape_keys
        if sk is None:
            continue
        basis = sk.key_blocks[0]
        n = len(ob.data.vertices)
        b = np.empty(n * 3)
        basis.data.foreach_get("co", b)
        for name in shape_keys:
            kb = sk.key_blocks.get(name)
            if kb is None:
                continue
            k = np.empty(n * 3)
            kb.data.foreach_get("co", k)
            moved = np.nonzero(np.linalg.norm((k - b).reshape(-1, 3), axis=1) > 1e-5)[0]
            if moved.size:
                picks.append((ob, moved))
    if not picks:
        raise SystemExit(f"no vertices moved by eye shape keys {shape_keys}")
    return picks


def eye_centre(picks):
    dg = bpy.context.evaluated_depsgraph_get()
    acc = []
    for ob, idx in picks:
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        ev.to_mesh_clear()
        m = np.array(ev.matrix_world)
        acc.append(co.reshape(-1, 3)[idx] @ m[:3, :3].T + m[:3, 3])
    return Vector(np.concatenate(acc).mean(axis=0).tolist())


# --- studio ---------------------------------------------------------------------------------

def direction(azimuth_deg, elevation_deg=0.0):
    """Unit vector from the dog. Azimuth 0 = where the dog faces (Blender +Y = glTF -Z),
    positive toward the dog's right (Blender +X)."""
    a = math.radians(azimuth_deg)
    e = math.radians(elevation_deg)
    return Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))


def look_at(ob, target):
    ob.rotation_euler = (target - ob.location).to_track_quat("-Z", "Y").to_euler()


def build_studio(st):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    ee = sc.eevee
    for k, v in st["eevee"].items():
        if hasattr(ee, k):
            setattr(ee, k, v)
    sc.render.resolution_x = st["size"]
    sc.render.resolution_y = st["size"]
    sc.render.resolution_percentage = 100
    sc.render.fps = st["fps"]
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = st.get("exposure", 0.0)
    sc.view_settings.gamma = 1.0

    floor_lin = srgb_hex_to_linear(st["floorHex"])
    back_lin = srgb_hex_to_linear(st["backdropHex"])

    # World: the camera sees the backdrop colour exactly; everything else gets a soft warm ambient.
    world = bpy.data.worlds.new("G5_World")
    world.use_nodes = True
    wt = world.node_tree
    wt.nodes.clear()
    out = wt.nodes.new("ShaderNodeOutputWorld")
    lp = wt.nodes.new("ShaderNodeLightPath")
    amb = node(wt, "ShaderNodeBackground", Color=(*st["ambient"]["colour"], 1.0), Strength=st["ambient"]["strength"])
    bg = node(wt, "ShaderNodeBackground", Color=(*back_lin, 1.0), Strength=1.0)
    mix = wt.nodes.new("ShaderNodeMixShader")
    wt.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
    wt.links.new(amb.outputs[0], mix.inputs[1])
    wt.links.new(bg.outputs[0], mix.inputs[2])
    wt.links.new(mix.outputs[0], out.inputs[0])
    sc.world = world

    # Floor: matte cream near the dog, fading into the backdrop colour far away (no horizon line).
    fl = st["floor"]
    bpy.ops.mesh.primitive_plane_add(size=fl["size"], location=(0, 0, 0))
    floor = bpy.context.active_object
    floor.name = "G5_Floor"
    mat = bpy.data.materials.new("G5_Floor")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    mout = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = node(nt, "ShaderNodeBsdfPrincipled", **{"Base Color": (*floor_lin, 1.0), "Roughness": fl["roughness"]})
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = fl.get("specular", 0.2)
    emit = node(nt, "ShaderNodeEmission", Color=(*back_lin, 1.0), Strength=1.0)
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geo.outputs["Position"], sep.inputs[0])
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(sep.outputs["X"], comb.inputs["X"])
    nt.links.new(sep.outputs["Y"], comb.inputs["Y"])
    length = nt.nodes.new("ShaderNodeVectorMath")
    length.operation = "LENGTH"
    nt.links.new(comb.outputs[0], length.inputs[0])
    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.interpolation_type = "SMOOTHSTEP"
    ramp.inputs["From Min"].default_value = fl["fadeStart"]
    ramp.inputs["From Max"].default_value = fl["fadeEnd"]
    nt.links.new(length.outputs["Value"], ramp.inputs["Value"])
    mix2 = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(ramp.outputs[0], mix2.inputs[0])
    nt.links.new(bsdf.outputs[0], mix2.inputs[1])
    nt.links.new(emit.outputs[0], mix2.inputs[2])
    nt.links.new(mix2.outputs[0], mout.inputs["Surface"])
    floor.data.materials.append(mat)

    # Three-point light, placed around the dog by azimuth and elevation. Suns with a wide angle
    # give soft shadows and light the whole floor evenly (no fall-off band toward the horizon).
    for name, L in st["lights"].items():
        kind = L.get("type", "SUN")
        data = bpy.data.lights.new(f"G5_{name}", type=kind)
        if kind == "SUN":
            data.energy = L["strength"]
            data.angle = math.radians(L["angleDegrees"])
        else:
            data.shape = "DISK"
            data.size = L["size"]
            data.energy = L["power"]
        data.color = L["colour"]
        if hasattr(data, "use_shadow"):
            data.use_shadow = True
        if hasattr(data, "use_soft_falloff"):
            data.use_soft_falloff = True
        ob = bpy.data.objects.new(f"G5_{name}", data)
        sc.collection.objects.link(ob)
        aim = Vector((0.0, 0.0, L.get("aimHeight", 0.2)))
        ob.location = aim + direction(L["azimuth"], L["elevation"]) * L.get("distance", 2.0)
        look_at(ob, aim)
    return floor


def make_camera(name, lens, sensor=36.0):
    data = bpy.data.cameras.new(name)
    data.lens = lens
    data.sensor_width = sensor
    data.sensor_fit = "HORIZONTAL"
    data.clip_start = 0.01
    data.clip_end = 100.0
    cam = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(cam)
    return cam


def stage_camera(st, g5, framing_name):
    """Same lens, azimuth and distance for every dog (true scale); height from the dog's eyes."""
    cs = st["camera"]
    fr = dict(cs["framings"]["standard"])
    fr.update(cs["framings"].get(framing_name, {}))
    h = g5["heightMeters"]
    centre = Vector((g5["centre"][0], g5["centre"][1], 0.0))
    cam_z = g5["eyeHeightMeters"] + cs["aboveEyesFraction"] * h
    aim = centre + Vector((0.0, 0.0, fr["aimHeightFraction"] * h))
    dist = cs["distanceMeters"] * fr.get("distanceScale", 1.0)
    flat = direction(cs["azimuth"])
    loc = Vector((centre.x, centre.y, cam_z)) + Vector((flat.x, flat.y, 0.0)) * dist
    loc.z = cam_z + fr.get("raise", 0.0)
    cam = make_camera(f"G5_Cam_{framing_name}", cs["lens"])
    cam.location = loc
    look_at(cam, aim)
    return cam, {"framing": framing_name, "lensMm": cs["lens"], "azimuthDeg": cs["azimuth"],
                 "locationBlender": mc.rounded(loc, 4), "aimBlender": mc.rounded(aim, 4)}


def portrait_camera(st, eyes, height):
    """Three-quarter close-up: aim a little above the eyes, distance in dog heights."""
    ps = st["portrait"]
    cam = make_camera("G5_Cam_portrait", ps["lens"])
    aim = eyes + Vector((0.0, 0.0, ps.get("aimAboveEyesFraction", 0.0) * height))
    cam.location = aim + direction(ps["azimuth"], ps["elevation"]) * (ps["distanceHeights"] * height)
    look_at(cam, aim)
    return cam, aim


# --- props ----------------------------------------------------------------------------------
# A prop (g5Studio.props.<name>) is shown only in the motions whose registry entry lists it under
# "props". Its shape and colour are shared by every dog; where it stands is worked out per render
# from that rig's own clip, so nothing here names a dog or a clip.

def rest_points(meshes):
    """World positions of every visible vertex in the bind pose (basis shape, no deformation),
    in the order evaluated_points() returns them."""
    arrs = []
    for ob in meshes:
        n = len(ob.data.vertices)
        co = np.empty(n * 3, dtype=np.float64)
        ob.data.vertices.foreach_get("co", co)
        m = np.array(ob.matrix_world)
        arrs.append(co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3])
    return np.concatenate(arrs)


def head_and_nose(meshes, g5, place):
    """Masks over evaluated_points(): the head (rest vertices within headRadiusHeights x height of
    the eyes, which the blink keys locate) and the muzzle tip (the head's front-most noseDepthMeters;
    the dog faces Blender +Y after the visual yaw)."""
    rest = rest_points(meshes)
    offsets, o = {}, 0
    for ob in meshes:
        offsets[ob.name] = o
        o += len(ob.data.vertices)
    picks = eye_vertices(meshes, g5["eyeShapeKeys"])
    eyes = rest[np.concatenate([offsets[ob.name] + idx for ob, idx in picks])].mean(axis=0)
    head = np.linalg.norm(rest - eyes, axis=1) < place["headRadiusHeights"] * g5["heightMeters"]
    front = rest[head, 1].max()
    nose = head & (rest[:, 1] >= front - place["noseDepthMeters"])
    return head, nose, rest, eyes


def bowl_profile(spec):
    """(r, z) points of a plain bowl's cross-section, from the middle of its underside round the
    foot, up the outside, over a rounded rim, down the inside to the middle of its inner floor."""
    ro = spec["outerDiameterMeters"] / 2
    rb = spec["baseDiameterMeters"] / 2
    h = spec["heightMeters"]
    w = spec["wallMeters"]
    b = spec["baseMeters"]
    lip = w / 2
    foot = min(0.003, b / 2)

    def outer(t):  # t 0..1 up the outer wall, from the foot to the start of the rim
        return rb + (ro - rb) * (1 - (1 - t) ** 1.6), foot + (h - lip - foot) * t

    prof = [(0.0, 0.0), (rb - foot, 0.0)]
    prof += [outer(k / 12) for k in range(13)]
    prof += [(ro - lip + lip * math.cos(math.pi * k / 8), h - lip + lip * math.sin(math.pi * k / 8)) for k in range(1, 9)]
    inner = []
    for k in range(12, -1, -1):
        r, z = outer(k / 12)
        z_in = b + (z - foot) * (h - lip - b) / (h - lip - foot)
        inner.append((r - w, z_in))
    fillet = min(0.008, inner[-1][0] / 3)
    inner[-1] = (inner[-1][0] - fillet * 0.3, inner[-1][1] + fillet * 0.3)
    prof += inner
    prof += [(inner[-1][0] - fillet, b), (0.0, b)]
    return prof


def bowl_radius_at(spec, z, inside):
    """Outer or inner radius of the bowl wall at height z (the profile's flare, ignoring the rim)."""
    ro, rb = spec["outerDiameterMeters"] / 2, spec["baseDiameterMeters"] / 2
    t = np.clip(z / spec["heightMeters"], 0.0, 1.0)
    r = rb + (ro - rb) * (1 - (1 - t) ** 1.6)
    return r - spec["wallMeters"] if inside else r


def build_bowl(name, spec):
    prof = bowl_profile(spec)
    segs = int(spec.get("segments", 96))
    verts, faces = [], []
    rings = []
    for r, z in prof:
        if r <= 1e-9:
            verts.append((0.0, 0.0, z))
            rings.append([len(verts) - 1] * segs)
        else:
            ring = []
            for s in range(segs):
                a = 2 * math.pi * s / segs
                verts.append((r * math.cos(a), r * math.sin(a), z))
                ring.append(len(verts) - 1)
            rings.append(ring)
    for k in range(len(rings) - 1):
        A, B = rings[k], rings[k + 1]
        for s in range(segs):
            s2 = (s + 1) % segs
            quad = [A[s], A[s2], B[s2], B[s]]
            uniq = list(dict.fromkeys(quad))
            if len(uniq) >= 3:
                faces.append(uniq)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    if hasattr(me, "shade_smooth"):
        me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    mout = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = node(nt, "ShaderNodeBsdfPrincipled", **{"Base Color": (*srgb_hex_to_linear(spec["colourHex"]), 1.0),
                                                     "Roughness": spec["roughness"]})
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = spec.get("coat", 0.0)
    nt.links.new(bsdf.outputs[0], mout.inputs["Surface"])
    me.materials.append(mat)
    ob.hide_render = True
    ob.hide_viewport = True
    return ob


def build_props(st):
    return {name: build_bowl(f"G5_{name}", spec) for name, spec in st.get("props", {}).items()
            if isinstance(spec, dict) and spec.get("shape") == "bowl"}


def place_bowl(name, spec, tl, start_at, n, fps, player, meshes, g5):
    """Stands the bowl on the floor under the muzzle where the muzzle is lowest in this render;
    moves it forward (along the dog's facing) only as far as needed for every non-head vertex
    below its rim to stay clearanceMeters outside it, keeping the muzzle over the inside.
    Returns the centre and the numbers the sidecar records."""
    place = spec["placement"]
    head, nose, _, _ = head_and_nose(meshes, g5, place)
    h = spec["heightMeters"]
    ro = spec["outerDiameterMeters"] / 2
    ri = ro - spec["wallMeters"]
    clear = place["clearanceMeters"]
    nose_track = np.empty((n, 3))
    body_low, head_low = [], []
    for i in range(n):
        act, local = sample(tl, start_at + i / fps)
        player.pose(act, local, fps)
        pts = evaluated_points(meshes)
        if len(pts) != len(head):
            raise SystemExit("evaluated vertex count differs from the mesh; props need plain skinned meshes")
        nose_track[i] = pts[nose].mean(axis=0)
        low = pts[:, 2] < h + clear
        body_low.append(pts[low & ~head][:, :2])
        head_low.append(pts[low & head])
    i_low = int(np.argmin(nose_track[:, 2]))
    nose_xy = nose_track[i_low, :2]
    body = np.concatenate(body_low) if body_low else np.zeros((0, 2))

    def body_gap(c):
        return float(np.linalg.norm(body - c, axis=1).min() - ro) if len(body) else float("inf")

    reach = ri - place["noseInsideMarginMeters"]
    step = place["stepMeters"]
    shift = 0.0
    centre = nose_xy.copy()
    while body_gap(centre) < clear and shift + step <= reach + 1e-9:
        shift += step
        centre = nose_xy + np.array([0.0, shift])
    wall_max, below_floor = 0, 0.0
    for hp in head_low:
        if not len(hp):
            continue
        r = np.linalg.norm(hp[:, :2] - centre, axis=1)
        r_out = bowl_radius_at(spec, hp[:, 2], False)
        r_in = bowl_radius_at(spec, hp[:, 2], True)
        in_wall = (r > r_in) & (r < r_out) & (hp[:, 2] < h)
        wall_max = max(wall_max, int(in_wall.sum()))
        inside = (r <= r_in) & (hp[:, 2] < spec["baseMeters"])
        if inside.any():
            below_floor = max(below_floor, float(spec["baseMeters"] - hp[inside, 2].min()))
    gap = body_gap(centre)
    info = {"prop": name, "centreBlender": mc.rounded([centre[0], centre[1], 0.0], 4),
            "outerDiameterMm": round(spec["outerDiameterMeters"] * 1000, 1), "heightMm": round(h * 1000, 1),
            "muzzleLowestMm": round(float(nose_track[i_low, 2]) * 1000, 1),
            "muzzleLowestAtSeconds": round(i_low / fps, 4),
            "movedForwardMm": round(shift * 1000, 1),
            "bodyClearanceMm": None if gap == float("inf") else round(gap * 1000, 1),
            "headVerticesInWallMax": wall_max,
            "headBelowInnerFloorMm": round(below_floor * 1000, 1)}
    if gap < clear:
        print(f"[render_g5] WARNING {name}: a paw or leg comes within {gap * 1000:.1f} mm of the bowl")
    return centre, info


def show_props(props, wanted, tl, start_at, n, fps, player, meshes, g5, st):
    """Places and shows the props a motion lists; hides every other prop. Returns sidecar records."""
    recs = []
    for name, ob in props.items():
        ob.hide_render = True
        ob.hide_viewport = True
    for name in wanted or []:
        if name not in props:
            raise SystemExit(f"prop '{name}' is not defined in g5Studio.props")
        centre, info = place_bowl(name, st["props"][name], tl, start_at, n, fps, player, meshes, g5)
        ob = props[name]
        ob.location = (float(centre[0]), float(centre[1]), 0.0)
        ob.hide_render = False
        ob.hide_viewport = False
        recs.append(info)
        print(f"[render_g5] prop {name}: {info}")
    return recs


# --- eyelids --------------------------------------------------------------------------------

def lid_weights(g5):
    """How far each lid shape key closes the eye (g5.lidShapeKeys), else the blink keys at 1."""
    return g5.get("lidShapeKeys") or {k: 1.0 for k in g5["eyeShapeKeys"]}


def lid_closure(meshes, weights):
    best = 0.0
    for ob in meshes:
        sk = ob.data.shape_keys
        if sk is None:
            continue
        s = sum(w * sk.key_blocks[k].value for k, w in weights.items() if k in sk.key_blocks)
        best = max(best, s)
    return min(best, 1.0)


def lid_summary(values, fps):
    """Closure per frame (0 open, 1 shut): the peak, and the longest stretch held a quarter or
    half closed, so a blink (a few frames) can be told from eyes held half closed."""
    def longest(th):
        run = best = 0
        for v in values:
            run = run + 1 if v >= th else 0
            best = max(best, run)
        return best
    return {"closureMax": round(max(values), 3) if values else 0.0,
            "framesAtLeastQuarter": int(sum(1 for v in values if v >= 0.25)),
            "longestQuarterClosedFrames": longest(0.25),
            "longestHalfClosedFrames": longest(0.5)}


# --- motion timelines -----------------------------------------------------------------------

def expand(seq):
    """Clip names in play order: a segment is {clip, repeat} or {group: [segments], repeat}."""
    for seg in seq:
        for _ in range(int(seg.get("repeat", 1))):
            if "group" in seg:
                yield from expand(seg["group"])
            else:
                yield seg["clip"]


def describe(seq):
    return [({"group": describe(s["group"])} if "group" in s else {"clip": s["clip"]}) | {"repeat": int(s.get("repeat", 1))}
            for s in seq]


def timeline(seq, fps, max_seconds, start_at=0.0):
    """[(action, start_s, length_s)] from a registry sequence; the window shown is
    [start_at, start_at + max_seconds], so `total` is its length and `natural` the whole sequence."""
    out = []
    t = 0.0
    for name in expand(seq):
        act = bpy.data.actions.get(name)
        if act is None:
            raise SystemExit(f"clip {name} is not in this model")
        f0, f1 = act.frame_range
        length = (f1 - f0) / fps
        out.append((act, t, length))
        t += length
    total = min(t - start_at, max_seconds)
    return out, total, t


def sample(tl, t):
    for act, start, length in tl:
        if t < start + length - 1e-9:
            return act, t - start
    act, start, length = tl[-1]
    return act, length


# --- output ---------------------------------------------------------------------------------

def render_still(cam, path):
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.image_settings.media_type = "IMAGE"
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.compression = 15
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def encode_mp4(frame_paths, out_mp4, st):
    """PNG frames to H.264 MP4 through a sequencer-only scene (no colour transform on the way)."""
    main = bpy.context.window.scene if bpy.context.window else bpy.context.scene
    enc = bpy.data.scenes.new("G5_Encode")
    enc.render.resolution_x = st["size"]
    enc.render.resolution_y = st["size"]
    enc.render.resolution_percentage = 100
    enc.render.fps = st["fps"]
    enc.view_settings.view_transform = "Standard"
    enc.view_settings.look = "None"
    se = enc.sequence_editor_create()
    first = frame_paths[0]
    strip = se.strips.new_image(name="frames", filepath=first, channel=1, frame_start=1)
    for p in frame_paths[1:]:
        strip.elements.append(os.path.basename(p))
    enc.frame_start = 1
    enc.frame_end = len(frame_paths)
    r = enc.render
    r.use_sequencer = True
    r.image_settings.media_type = "VIDEO"
    r.image_settings.file_format = "FFMPEG"
    ff = r.ffmpeg
    enc_cfg = st["encoder"]
    ff.format = "MPEG4"
    ff.codec = "H264"
    ff.constant_rate_factor = enc_cfg["crf"]
    ff.ffmpeg_preset = enc_cfg["preset"]
    ff.gopsize = enc_cfg["gop"]
    ff.audio_codec = "NONE"
    tmp_base = os.path.join(os.path.dirname(first), "enc_")
    r.filepath = tmp_base
    if bpy.context.window:
        bpy.context.window.scene = enc
    with bpy.context.temp_override(scene=enc):
        bpy.ops.render.render(animation=True, scene=enc.name)
    produced = [os.path.join(os.path.dirname(first), f) for f in os.listdir(os.path.dirname(first))
                if f.startswith("enc_") and f.endswith(".mp4")]
    if len(produced) != 1:
        raise SystemExit(f"encoder produced {produced}")
    os.makedirs(os.path.dirname(out_mp4), exist_ok=True)
    shutil.move(produced[0], out_mp4)
    if bpy.context.window:
        bpy.context.window.scene = main
    bpy.data.scenes.remove(enc)


def held_clips(dog):
    """Clips the dog's stage-2 screening file holds back (retargets kept in the model for repair):
    never rendered for review. Held-back library clips are not in the model at all."""
    path = (dog.get("transfer") or {}).get("screening")
    if not path or not os.path.exists(mc.repo_path(path)):
        return {}
    s = mc.read_json(mc.repo_path(path))
    return {r["name"]: r.get("note", "") for r in s.get("retargets", []) if r.get("status") == "held back"}


def render_motion(motion, rig, g5, st, player, meshes, out_dir, cams, props, make_video=True):
    seq = motion.get(rig)
    if not seq:
        return None
    names = list(expand(seq))
    held = [c for c in names if c in g5["_held"]]
    missing = [c for c in names if bpy.data.actions.get(c) is None]
    if held or missing:
        why = (f"held back by the screening file: {sorted(set(held))}" if held else "") + \
              ("; " if held and missing else "") + (f"not in this model: {sorted(set(missing))}" if missing else "")
        print(f"[render_g5] SKIPPED {motion['motion']}__{rig}: {why}")
        g5["_skipped"].append({"motion": motion["motion"], "rig": rig, "why": why})
        return None
    fps = st["fps"]
    start_at = float(motion.get("startAtSeconds", 0.0))
    tl, total, natural = timeline(seq, fps, st["maxSeconds"], start_at)
    framing = motion.get("framing", "standard")
    cam, cam_info = cams(framing)
    n = max(1, int(round(total * fps)))
    prop_recs = show_props(props, motion.get("props"), tl, start_at, n, fps, player, meshes, g5, st)
    weights = lid_weights(g5)
    tmp = tempfile.mkdtemp(prefix=f"g5_{motion['motion']}_{rig}_")
    frames = []
    lows = []
    lids = []
    t_start = time.time()
    for i in range(n):
        t = start_at + i / fps
        act, local = sample(tl, t)
        player.pose(act, local, fps)
        pts = evaluated_points(meshes)
        lows.append(float(pts[:, 2].min()))
        lids.append(lid_closure(meshes, weights))
        p = os.path.join(tmp, f"f_{i + 1:04d}.png")
        if make_video:
            render_still(cam, p)
        frames.append(p)
    stem = f"{motion['motion']}__{rig}"
    out_mp4 = os.path.join(out_dir, stem + ".mp4")
    rec = {
        "dog": g5["_dog"], "motion": motion["motion"], "rig": rig, "file": mc.repo_rel(out_mp4),
        "model": g5["rigs"][rig]["model"],
        "clips": describe(seq),
        "seconds": round(n / fps, 4), "frames": n, "fps": fps,
        "naturalSeconds": round(natural, 4),
        "window": [round(start_at, 4), round(start_at + total, 4)] if (start_at > 0 or natural > total + 1e-6) else None,
        "lowestPointMm": {"min": round(min(lows) * 1000, 1), "max": round(max(lows) * 1000, 1),
                          "framesBelowMinus2mm": int(sum(1 for v in lows if v < -0.002))},
        "eyelids": dict(lid_summary(lids, fps), keys=weights),
        "camera": cam_info, "renderSeconds": round(time.time() - t_start, 1),
    }
    if prop_recs:
        rec["props"] = prop_recs
    if make_video:
        encode_mp4(frames, out_mp4, st)
        rec["bytes"] = os.path.getsize(out_mp4)
        rec["sha256"] = mc.sha256_file(out_mp4)
    mc.write_json(os.path.join(out_dir, stem + ".json"), rec)
    shutil.rmtree(tmp, ignore_errors=True)
    print(f"[render_g5] {stem}: {n} frames, {rec.get('bytes')} B, lowest {rec['lowestPointMm']}")
    return rec


def render_portrait(rig, g5, st, player, meshes, out_dir):
    spec = g5["portrait"].get(rig)
    if not spec:
        return None
    act = bpy.data.actions.get(spec["clip"])
    if act is None:
        raise SystemExit(f"portrait clip {spec['clip']} is not in this model")
    player.pose(act, spec["seconds"], st["fps"])
    picks = eye_vertices(meshes, g5["eyeShapeKeys"])
    target = eye_centre(picks)
    cam, aim = portrait_camera(st, target, g5["heightMeters"])
    out_png = os.path.join(out_dir, f"portrait__{rig}.png")
    os.makedirs(out_dir, exist_ok=True)
    render_still(cam, out_png)
    lids = {}
    for m in meshes:
        if m.data.shape_keys is not None:
            for kb in m.data.shape_keys.key_blocks[1:]:
                lids[f"{mc.strip_suffix(m.name)}:{kb.name}"] = round(kb.value, 4)
    rec = {"dog": g5["_dog"], "motion": "portrait", "rig": rig, "file": mc.repo_rel(out_png),
           "model": g5["rigs"][rig]["model"], "clip": spec["clip"], "atSeconds": spec["seconds"],
           "eyeCentreBlender": mc.rounded(target, 4), "aimBlender": mc.rounded(aim, 4),
           "cameraBlender": mc.rounded(cam.location, 4), "lensMm": st["portrait"]["lens"],
           "shapeKeys": lids, "bytes": os.path.getsize(out_png), "sha256": mc.sha256_file(out_png)}
    mc.write_json(os.path.join(out_dir, f"portrait__{rig}.json"), rec)
    print(f"[render_g5] portrait__{rig}: eyes at {rec['eyeCentreBlender']}")
    return rec


def measure(g5, meshes, player):
    """Rest-pose numbers for a new dog's g5 block."""
    for ob in bpy.data.objects:
        if ob.animation_data is not None:
            ob.animation_data.action = None
    mc.clear_pose(the_armature())
    for m in meshes:
        if m.data.shape_keys is not None:
            if m.data.shape_keys.animation_data is not None:
                m.data.shape_keys.animation_data.action = None
            for kb in m.data.shape_keys.key_blocks[1:]:
                kb.value = 0.0
    bpy.context.view_layer.update()
    pts = evaluated_points(meshes)
    eyes = eye_centre(eye_vertices(meshes, g5["eyeShapeKeys"]))
    mn, mx = pts.min(axis=0), pts.max(axis=0)
    print("[render_g5] measure " + json.dumps({
        "boundsMinBlender": mc.rounded(mn, 4), "boundsMaxBlender": mc.rounded(mx, 4),
        "centre": mc.rounded(((mn + mx) / 2)[:2], 4), "eyeCentreBlender": mc.rounded(eyes, 4),
        "eyeHeightMeters": round(eyes.z, 4)}))


def main():
    args = mc.parse_args(["dog", "rig"], {"out": None, "only": None, "no_portrait": False, "portrait_only": False,
                                          "no_video": False, "test": None, "measure": False})
    cfg = mc.load_config()
    dog = mc.dog_entry(cfg, args.dog)
    st = cfg["g5Studio"]
    g5 = dict(dog["g5"])
    g5["_dog"] = args.dog
    g5["heightMeters"] = dog["heightMeters"]
    g5["_held"] = held_clips(dog)
    g5["_skipped"] = []
    if args.rig not in g5["rigs"]:
        raise SystemExit(f"{args.dog} has no '{args.rig}' rig in g5.rigs ({', '.join(g5['rigs'])})")
    model = mc.repo_path(g5["rigs"][args.rig]["model"])
    if not os.path.exists(model):
        raise SystemExit(f"{args.dog}/{args.rig}: model {model} does not exist; nothing rendered")
    want_sha = g5["rigs"][args.rig].get("sha256")
    if want_sha and mc.sha256_file(model) != want_sha:
        raise SystemExit(f"{model}: SHA-256 does not match the registry")
    out_dir = os.path.abspath(args.out) if args.out else os.path.join(mc.REPO_ROOT, "artifacts", "g5", args.dog)

    mc.reset_scene()
    bpy.context.scene.render.fps = st["fps"]
    mc.import_glb(model)
    meshes = visible_meshes(g5)
    apply_visual_yaw(float(dog.get("visualYawRadians", 0.0)))
    arm = the_armature()
    mute_all_nla()
    player = Player(arm, meshes)

    if args.measure:
        measure(g5, meshes, player)
        return

    build_studio(st)
    props = build_props(st)
    cam_cache = {}

    def cams(name):
        if name not in cam_cache:
            cam_cache[name] = stage_camera(st, g5, name)
        return cam_cache[name]

    os.makedirs(out_dir, exist_ok=True)
    if args.test:
        name, secs_list = args.test.split(":")
        motion = next(m for m in g5["motions"] if m["motion"] == name)
        start_at = float(motion.get("startAtSeconds", 0.0))
        tl, total, _ = timeline(motion[args.rig], st["fps"], st["maxSeconds"], start_at)
        show_props(props, motion.get("props"), tl, start_at, max(1, int(round(total * st["fps"]))), st["fps"],
                   player, meshes, g5, st)
        cam, info = cams(motion.get("framing", "standard"))
        for secs in secs_list.split(","):
            act, local = sample(tl, start_at + float(secs))
            player.pose(act, local, st["fps"])
            p = os.path.join(out_dir, f"test_{args.dog}_{name}__{args.rig}_{secs}.png")
            t0 = time.time()
            render_still(cam, p)
            print(f"[render_g5] test still {p} in {time.time() - t0:.2f}s; lowest {evaluated_points(meshes)[:, 2].min():.4f}")
        return

    records = []
    if not args.portrait_only:
        only = set(args.only.split(",")) if args.only else None
        for motion in g5["motions"]:
            if only and motion["motion"] not in only:
                continue
            rec = render_motion(motion, args.rig, g5, st, player, meshes, out_dir, cams, props,
                                make_video=not args.no_video)
            if rec:
                records.append(rec)
    if not args.no_portrait:
        show_props(props, None, None, 0.0, 0, st["fps"], player, meshes, g5, st)
        rec = render_portrait(args.rig, g5, st, player, meshes, out_dir)
        if rec:
            records.append(rec)
    print(f"[render_g5] {args.dog}/{args.rig}: {len(records)} outputs in {out_dir}; skipped {g5['_skipped']}")


main()
