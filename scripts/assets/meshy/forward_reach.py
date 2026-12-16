"""Reach from a standing pelvis, solving the forelegs to the idle paw prints.

Run on the combined scene with the NLA tracks muted. The recipe uses the
pose_solver parameters and the existing authoring library's monotone keys.
Only the reach actions receive new body keys. Keep their slots, morphs,
tail animation, duration and interpolation.
"""

import bpy
from mathutils import Vector

import author_round3_fix as author
import meshy_common as mc


def apply(arm, coat, spec):
    base = mc.read_json(mc.repo_path(spec["baseRecipe"]))
    # The earlier planting pass is already baked into the source scene.
    lib = author.NS
    base["rig"].update(armature=arm.name, coat=coat.name)
    scene = lib["Scene"]({**base, "plant": []})
    trunk = scene.spec["trunk"]
    names = [b for b in scene.rig.order if b not in trunk["tail"]]
    for name, clip in spec["clips"].items():
        act = bpy.data.actions[name]
        duration = base["clips"][name]["frames"]
        if tuple(act.frame_range) != (0, duration):
            raise ValueError(f"Check the reach frame range for {name}")
        keys = lib["clip_frames"](scene, name, {"frames": duration, **clip}, spec["poses"])
        frames, _ = lib["solve_frames"](scene, keys)
        tracks = {}
        for bone in names:
            tracks[bone] = [
                (loc if bone == trunk["root"] else Vector(), rot, Vector((1, 1, 1)))
                for loc, rot in (frame[bone] for frame in frames)
            ]
        author.write_keys(scene, act, range(len(frames)), tracks)
