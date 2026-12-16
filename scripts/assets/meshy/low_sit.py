"""Lower a long-coated sit while keeping the stand, ear and head motion and two-bone tail.

The recipe's body rows are frame, hip forward and up (mm), body pitch, additional
pelvis pitch and shoulder blade pitch (degrees). Each hind paw takes two small
steps, keeping the sole flat and stationary between them.
"""

import bpy
from mathutils import Matrix, Vector

from author_round3_fix import NS, mc, ps, write_keys


def transition(scn, spec, name, down):
    clip = scn.recipe["clips"][name]
    stand = scn.stand_params()
    sit = scn.recipe["poses"]["sit"]
    # Keep the head and tail phrasing. Specify the body and paw paths independently.
    keys = [(0, {} if down else {"use": "sit"}), (clip["frames"], {"use": "sit" if down else "stand"})]
    for f, key in clip["keys"]:
        extra = {k: key[k] for k in ("neck", "tail") if k in key}
        if extra:
            keys.append((f, extra))
    for f, forward, height, pitch, pelvis, blade in spec["down" if down else "rise"]:
        shoulder = {"scapula": [blade, 0, 0]}
        keys.append((f, {"hip": [forward / 1000, height / 1000], "pitch": pitch,
                         "pelvisPitch": pelvis, "foreL": shoulder, "foreR": shoulder}))
    for side, timing in zip(("hindL", "hindR"), spec["stepsDown" if down else "stepsUp"]):
        rest = stand[side]["paw"]
        final = sit[side]["paw"]
        # Use the same landing point in both directions. An earlier long step
        # lets the hock lower behind the paw as the knee folds.
        fraction = spec.get("firstLanding", 0.5)
        middle = [(1 - fraction) * a + fraction * b for a, b in zip(rest, final)]
        targets = [rest, middle, final] if down else [final, middle, rest]
        for i in (0, 1):
            a, b = timing[i * 2:i * 2 + 2]
            lift = [(x + y) / 2 for x, y in zip(targets[i], targets[i + 1])]
            lift[2] += 0.005
            keys.extend([(a, {side: {"paw": targets[i]}}),
                         ((a + b) / 2, {side: {"paw": lift}}),
                         (b, {side: {"paw": targets[i + 1]}})])
    for f, left, right in spec["leanDown" if down else "leanUp"]:
        keys.append((f, {"hindL": {"lowPitch": left}, "hindR": {"lowPitch": right}}))
    clip["keys"] = keys


def solve(scn, spec, flat):
    params = ps.unflatten(flat)
    params["hindL"]["pawFollow"] = params["hindR"]["pawFollow"] = 0
    world, notes = scn.poser.solve(params)
    # The fringe hangs as the leg folds. Turn only the existing coat helpers at
    # their pivots, fading to the original keys as each hock straightens.
    for side, sign in (("L", 1), ("R", -1)):
        leg = "hind" + side
        amount = ps.smooth(params[leg]["lowPitch"] / spec["sit"][leg]["lowPitch"])
        for region, (pitch, yaw, roll) in spec["coatTurn"].items():
            helper = "fur.hind." + region + "." + side
            mat = world[helper]
            turn = scn.rig.qdog(amount * pitch, amount * yaw * sign, amount * roll * sign)
            world[helper] = Matrix.LocRotScale(mat.translation, turn @ mat.to_quaternion(), None)
    return world, notes


def apply(arm, coat, spec):
    recipe = mc.read_json(mc.repo_path(spec["baseRecipe"]))
    # The inherited recipe's optional planting pass belongs to a different action.
    recipe["plant"] = []
    recipe["rig"].update(armature=arm.name, coat=coat.name)
    scn = NS["Scene"](recipe)
    recipe["poses"]["sit"].update(spec["sit"])
    summary = {}
    for name in ("authored_sit_down", "authored_sit", "authored_rise_sit"):
        clip = recipe["clips"][name]
        if name != "authored_sit":
            transition(scn, spec, name, name == "authored_sit_down")
        flats = NS["clip_frames"](scn, name, clip, recipe["poses"])
        tracks = {b: [] for b in scn.rig.order}
        reach = 0.0
        for flat in flats:
            world, notes = solve(scn, spec, flat)
            reach = max(reach, *(v["reach"] for v in notes.values()))
            for bone, (loc, rot) in scn.rig.basis(world).items():
                tracks[bone].append((loc if bone == scn.poser.root else Vector(), rot, (1, 1, 1)))
        write_keys(scn, bpy.data.actions[name], range(len(flats)), tracks)
        summary[name] = {"frames": len(flats), "maxReach": reach}
    return summary
