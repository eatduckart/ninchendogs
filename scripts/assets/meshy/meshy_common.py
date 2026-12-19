"""Shared helpers for the Meshy re-rig Blender scripts (bake_static.py, render_check.py,
transfer.py, retarget.py).

Everything dog-specific lives in dogs.json; these helpers only know about glTF,
Blender and the registry format.

Coordinate note: Blender (X, Y, Z) = glTF (x, -z, y). A right-handed rotation
about glTF +Y by an angle is the same right-handed rotation about Blender +Z.
"""

import hashlib
import json
import math
import os
import re
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
DEFAULT_CONFIG = os.path.join(HERE, "dogs.json")
DENIED_ACTIONS_PATH = os.path.join(HERE, "denied-actions.json")

# Yaw (right-handed about +Y) that turns a model whose body faces `forward` to face +Z.
_YAW_FROM_FORWARD = {"+Z": 0.0, "-Z": math.pi, "+X": -math.pi / 2, "-X": math.pi / 2}


def script_args():
    argv = sys.argv
    return argv[argv.index("--") + 1:] if "--" in argv else []


def parse_args(positional, options):
    """Tiny argv parser: positional names, then --key value pairs (or --flag)."""
    args = script_args()
    out = dict(options)
    pos = []
    i = 0
    while i < len(args):
        a = args[i]
        if a.startswith("--"):
            key = a[2:].replace("-", "_")
            if i + 1 < len(args) and not args[i + 1].startswith("--"):
                out[key] = args[i + 1]
                i += 2
            else:
                out[key] = True
                i += 1
        else:
            pos.append(a)
            i += 1
    if len(pos) < len(positional):
        raise SystemExit(f"usage: -- {' '.join('<' + p + '>' for p in positional)} [--options]")
    for name, value in zip(positional, pos):
        out[name] = value
    return type("Args", (), out)


def load_config(path=None):
    with open(path or DEFAULT_CONFIG, "r", encoding="utf-8") as fh:
        return json.load(fh)


def checked_library(actions, requested=None):
    """Preflight every action before the first clip is imported, including --only-library."""
    with open(DENIED_ACTIONS_PATH, "r", encoding="utf-8") as fh:
        deny = json.load(fh)
    ids = set(deny["ids"])
    for action in actions:
        action_id = action.get("id")
        if type(action_id) is not int or action_id <= 0:
            raise SystemExit("library action needs a positive integer id")
        if action_id in ids:
            raise SystemExit(f"action {action_id} is on the excluded list")
        for field in ("name", "slug", "action"):
            label = re.sub("[-_]+", " ", str(action.get(field) or "").lower())
            if (any(pattern in label for pattern in deny["namePatterns"])
                    or any(int(n) in ids for n in re.findall(r"\d+", label))):
                raise SystemExit(f"action {action_id} needs a review of its {field}")
    if requested is None:
        return actions
    if not requested.issubset({a["id"] for a in actions}):
        raise SystemExit("choose only reviewed library actions")
    return [a for a in actions if a["id"] in requested]


def check_clip_receipt(path, dog, action_id, files):
    """A renamed or substituted file must still match the recorded download."""
    matches = [f for f in files if f["kind"] == "clip" and f["dog"] == dog and f["path"] == repo_rel(path)]
    if (len(matches) != 1 or matches[0]["actionId"] != action_id
            or matches[0]["sha256"] != sha256_file(path)):
        raise SystemExit(f"action {action_id} needs a matching clip receipt")


def dog_entry(cfg, dog_id):
    dogs = cfg.get("dogs", {})
    if dog_id not in dogs:
        raise SystemExit(f"unknown dog '{dog_id}'; registry has: {', '.join(sorted(dogs))}")
    return dogs[dog_id]


def bake_yaw(dog):
    forward = dog.get("modelForward", "-Z")
    if forward not in _YAW_FROM_FORWARD:
        raise SystemExit(f"modelForward must be one of {sorted(_YAW_FROM_FORWARD)}")
    yaw = _YAW_FROM_FORWARD[forward] + float(dog.get("visualYawRadians", 0.0))
    # Normalise to (-pi, pi] so the record is unambiguous.
    yaw = math.atan2(math.sin(yaw), math.cos(yaw))
    return yaw


def repo_path(path):
    """Absolute path for a registry path (relative paths are taken from the repo root)."""
    return os.path.normpath(path if os.path.isabs(path) else os.path.join(REPO_ROOT, path))


def repo_rel(path):
    """Repo-relative, forward-slash path for records (keeps machine paths out of the repo)."""
    return os.path.relpath(os.path.abspath(path), REPO_ROOT).replace("\\", "/")


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def op_kwargs(op, **wanted):
    """Keep only the keyword arguments this Blender build's operator accepts."""
    props = set(op.get_rna_type().properties.keys())
    return {k: v for k, v in wanted.items() if k in props}


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb(path):
    op = bpy.ops.import_scene.gltf
    kw = op_kwargs(op, filepath=path, disable_bone_shape=True, merge_vertices=False,
                   guess_original_bind_pose=True, import_pack_images=True)
    op(**kw)


def export_glb(path, **extra):
    op = bpy.ops.export_scene.gltf
    wanted = dict(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True,
        export_apply=False, export_animations=False, export_skins=False, export_morph=False,
        export_texcoords=True, export_normals=True, export_tangents=False,
        export_materials="EXPORT", export_image_format="AUTO", export_cameras=False,
        export_lights=False, export_extras=False, export_vertex_color="NONE",
        export_attributes=False, export_def_bones=False,
    )
    wanted.update(extra)
    op(**op_kwargs(op, **wanted))


def strip_suffix(name):
    """'Dog_Coat.001' -> 'Dog_Coat' (Blender's duplicate-name suffix)."""
    base, dot, tail = name.rpartition(".")
    return base if dot and tail.isdigit() and len(tail) == 3 else name


def find_mesh_objects(gltf_mesh_name):
    hits = []
    for ob in bpy.data.objects:
        if ob.type != "MESH":
            continue
        if gltf_mesh_name in (strip_suffix(ob.name), strip_suffix(ob.data.name), ob.name, ob.data.name):
            hits.append(ob)
    return hits


def to_gltf(v):
    return [v[0], v[2], -v[1]]


def rounded(seq, n=6):
    return [round(float(x), n) for x in seq]


# --- Paths shared by every stage ----------------------------------------------------------

def dog_dir(dog_id):
    """assets-source/meshy/<dog>: where every stage reads and writes a dog's Meshy files."""
    return os.path.join(REPO_ROOT, "assets-source", "meshy", dog_id)


def read_json(path):
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def write_json(path, value):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(value, fh, indent=1)
        fh.write("\n")


# --- glTF JSON, read-only (no 3D library needed) --------------------------------------------

def read_glb_json(path):
    """The JSON chunk of a GLB (the binary chunk is not read)."""
    import struct
    with open(path, "rb") as fh:
        magic, _version, _length, chunk_len, chunk_type = struct.unpack("<IIIII", fh.read(20))
        if magic != 0x46546C67 or chunk_type != 0x4E4F534A:
            raise SystemExit(f"{path}: not a GLB with a JSON chunk")
        return json.loads(fh.read(chunk_len).decode("utf-8"))


def gltf_node_local(node):
    from mathutils import Matrix, Quaternion, Vector
    if "matrix" in node:
        m = node["matrix"]  # column-major
        return Matrix([[m[c * 4 + r] for c in range(4)] for r in range(4)])
    t = node.get("translation", [0.0, 0.0, 0.0])
    r = node.get("rotation", [0.0, 0.0, 0.0, 1.0])
    s = node.get("scale", [1.0, 1.0, 1.0])
    return Matrix.LocRotScale(Vector(t), Quaternion((r[3], r[0], r[1], r[2])), Vector(s))


def gltf_world_matrices(gltf):
    """{node index: world matrix in glTF space at the default (bind) pose}, {child: parent}."""
    nodes = gltf.get("nodes", [])
    parents = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    cache = {}

    def world(i):
        if i not in cache:
            local = gltf_node_local(nodes[i])
            cache[i] = world(parents[i]) @ local if i in parents else local
        return cache[i]

    return {i: world(i) for i in range(len(nodes))}, parents


def gltf_node_index(gltf, name):
    hits = [i for i, n in enumerate(gltf.get("nodes", [])) if n.get("name") == name]
    if len(hits) != 1:
        raise SystemExit(f"glTF node '{name}' found {len(hits)} times")
    return hits[0]


def _axis_matrices():
    from mathutils import Matrix
    gltf_from_blender = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
    return gltf_from_blender, gltf_from_blender.inverted()


def blender_from_gltf(m):
    """A transform written in glTF axes, as the same transform in Blender axes."""
    g_from_b, b_from_g = _axis_matrices()
    return b_from_g @ m @ g_from_b


def gltf_from_blender(m):
    g_from_b, b_from_g = _axis_matrices()
    return g_from_b @ m @ b_from_g


def matrix_rows(m, n=7):
    return [[round(float(x), n) for x in row] for row in m]


# --- Actions (Blender 4.4+ slotted actions) -------------------------------------------------

def channelbag(action, slot=None, create=False):
    """The F-curve bag of one slot of a layered action (the first slot when none is given)."""
    from bpy_extras import anim_utils
    if slot is None:
        if not len(action.slots):
            if not create:
                return None
            slot = action.slots.new(id_type="OBJECT", name="Armature")
        else:
            slot = action.slots[0]
    bag = anim_utils.action_get_channelbag_for_slot(action, slot)
    if bag is None and create:
        bag = anim_utils.action_ensure_channelbag_for_slot(action, slot)
    return bag


def assign_action(id_owner, action, slot=None):
    """Assign an action (and one of its slots) to an object or shape-key datablock."""
    if id_owner.animation_data is None:
        id_owner.animation_data_create()
    ad = id_owner.animation_data
    ad.action = action
    if action is None:
        return
    if slot is None:
        want = "KEY" if isinstance(id_owner, bpy.types.Key) else "OBJECT"
        slot = next((s for s in action.slots if s.target_id_type == want), None)
    if slot is not None:
        ad.action_slot = slot


def clear_pose(arm):
    """Every pose bone back to its rest transform (quaternion rotation mode)."""
    for pb in arm.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def mute_nla(id_owner):
    ad = id_owner.animation_data
    if ad is not None:
        for track in ad.nla_tracks:
            track.mute = True


def key_slot_identifier(keys):
    """The action-slot identifier a shape-key datablock plays: its assigned slot, the last one it played,
    or the slot of its first NLA strip (the glTF importer gives every mesh its own KEY slot, 'KE' + the
    object name at import time, and uses that one identifier in every action)."""
    ad = keys.animation_data if keys is not None else None
    if ad is None:
        return None
    if ad.action_slot is not None:
        return ad.action_slot.identifier
    ident = getattr(ad, "last_slot_identifier", None)
    if ident:
        return ident
    for track in ad.nla_tracks:
        for strip in track.strips:
            if getattr(strip, "action_slot", None) is not None:
                return strip.action_slot.identifier
    return None


def key_slot_for(action, ob, identifier=None, keyed_meshes=None):
    """The KEY slot of `action` that drives mesh object `ob`'s shape keys, or None. Tried in order: the
    given identifier (or the one the mesh's shape keys already play), a slot named after the object, and
    the only KEY slot when only one mesh has shape keys (keyed_meshes == 1)."""
    keys = ob.data.shape_keys if ob is not None and ob.type == "MESH" else None
    if action is None or keys is None:
        return None
    kslots = [s for s in action.slots if s.target_id_type == "KEY"]
    ident = identifier or key_slot_identifier(keys)
    for s in kslots:
        if ident and s.identifier == ident:
            return s
    for s in kslots:
        if s.name_display == ob.name:
            return s
    if len(kslots) == 1 and keyed_meshes == 1:
        return kslots[0]
    return None


def play_on_meshes(action, meshes, identifiers=None):
    """Put every mesh's shape keys on its own KEY slot of `action` (morphs at zero where it has none)."""
    identifiers = identifiers or {}
    keyed = sum(1 for m in meshes if m.data.shape_keys is not None)
    for ob in meshes:
        keys = ob.data.shape_keys
        if keys is None:
            continue
        slot = key_slot_for(action, ob, identifiers.get(ob.name), keyed)
        if slot is not None:
            assign_action(keys, action, slot)
        else:
            if keys.animation_data is not None:
                keys.animation_data.action = None
            for kb in keys.key_blocks[1:]:
                kb.value = 0.0


def silence_animation(owners):
    """No active action and every NLA track muted, so nothing an importer assigned leaks into a pose."""
    for owner in owners:
        if owner is None:
            continue
        ad = owner.animation_data
        if ad is not None:
            ad.action = None
            for track in ad.nla_tracks:
                track.mute = True
