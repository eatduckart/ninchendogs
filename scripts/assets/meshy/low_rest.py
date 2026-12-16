"""Rest near the original head height, keeping the established hind steps and tail motion."""

from mathutils import Matrix, Vector

import bpy

from meshy_common import assign_action, read_json, repo_path
import motion_tools as mt
import pose_solver as ps


def _stand(rig, spec, world):
    """Defaults for the parameters needed by the upper body and the foreleg solver."""
    hip = sum((rig.to_dog(world[k].translation) for k in spec["hipJoints"]), Vector())
    hip /= len(spec["hipJoints"])
    stand = {
        "hip": [hip.y, hip.z], "pitch": 0, "pelvisPitch": 0,
        "spine": [0] * len(spec["trunk"]["spine"]),
        "neck": [0] * len(spec["trunk"]["neck"]),
        "neckYaw": [0] * len(spec["trunk"]["neck"]),
    }
    for leg in spec["legs"]:
        if leg["kind"] == "fore":
            paw = rig.to_dog(world[leg["bones"][3]].translation)
            stand[leg["name"]] = {"paw": list(paw), "pawPitch": 0, "scapula": [0, 0, 0]}
    return stand


def _wrist(rig, world, leg, pivot, u):
    """Fold the forearm at the weight transition behind the paw's standing pivot."""
    if u <= 0:
        return
    lower, paw = leg["bones"][2:4]
    start = world[lower].translation.copy()
    offset = rig.from_dog(pivot["forearm"]) * u
    pitch = pivot["pitch"] * u
    roll = pivot["roll"][leg["name"]] * u
    turn = rig.qdog(pitch, 0, roll).to_matrix().to_4x4()
    world[lower] = Matrix.Translation(start + offset) @ turn @ Matrix.Translation(-start) @ world[lower]
    # Keep the sole level while shifting the effective joint. Leave the
    # other clips, bind positions, joint scales and skin weights alone.
    world[paw].translation += rig.from_dog(pivot["paw"]) * u


def apply(arm, coat, spec):
    """Key the front half and its moving wrist pivots in the existing action slots."""
    source = read_json(repo_path(spec["source"]))
    config = source["rig"]
    rig = ps.Rig(arm, config["forwardLocal"])
    assign_action(arm, bpy.data.actions[config["standClip"]])
    mt.frame_set(0)
    world = rig.current_world()
    stand = _stand(rig, config, world)
    poser = ps.Poser(rig, config, world)
    poses = source["poses"]
    poses["rest"] = ps.merged(poses["rest"], spec["rest"])
    chains = [config["trunk"][k] for k in ("spine", "neck")]
    chains.extend(leg["bones"] for leg in config["legs"] if leg["kind"] == "fore")
    # Each extra key overrides just its stated channels. Retain the holds,
    # gait timing and the head movement already authored in the source.
    fields = set(ps.flatten(stand))
    for name in ("authored_settle", "authored_rest", "authored_rise"):
        clip = source["clips"][name]
        keys = [(0, ps.flatten(stand))]
        for t, key in clip["keys"] + spec["keys"][name]:
            base = ps.merged(stand, poses[key["use"]]) if "use" in key else {}
            pose = ps.merged(base, {k: v for k, v in key.items() if k != "use"})
            keys.append((t, {k: v for k, v in ps.flatten(pose).items() if k in fields}))
        tracks = ps.tracks(keys)
        waves = [wave for wave in clip.get("waves", []) if wave["param"] in fields]
        action = bpy.data.actions[name]
        times = mt.key_times(action)
        values = {b: [] for chain in chains for b in chain}
        legs = [leg for leg in config["legs"] if leg["kind"] == "fore"]
        locations = {b: [] for leg in legs for b in leg["bones"][2:4]}
        timing = ps.tracks(spec["pivot"]["keys"][name])
        for t in times:
            flat = ps.waves(ps.sample(tracks, t), t, waves, 30)
            solved, _ = poser.solve(ps.unflatten(flat))
            weight = ps.sample(timing, t)
            for leg in legs:
                _wrist(rig, solved, leg, spec["pivot"], weight[leg["name"]])
            basis = rig.basis(solved)
            for b in locations:
                locations[b].append(basis[b][0])
            for b in values:
                values[b].append(basis[b][1])
        mt.write_rotations(arm, action, values, times)
        for b, samples in locations.items():
            mt.write_locations(action, b, times, samples)
