"""Support the back of the neck through a low reach, on the existing joints.

Each correction table is fitted at the seven original stations of one reach.
The upper neckline follows a broad shoulder-to-crown arc, like the profile of
the other reviewed reaches. Both ear bases follow the crown through the turn.
The fit uses the upper coat and eyelid positions to keep the curls together.
"""

import json
from pathlib import Path

import curl_reach


def apply(arm, coat, spec):
    """Keep stance, timing and morph channels from the original reach recipe."""
    controls = json.loads(Path(spec["baseRecipe"]).read_text(encoding="utf-8"))
    joints = controls["joints"]
    for target, corrections in spec["corrections"].items():
        poses = controls["poses"][target]
        for joint, offsets in corrections.items():
            index = joints.index(joint)
            for pose, offset in zip(poses, offsets, strict=True):
                # Millimetres forward and up, then pitch about this joint in degrees.
                pose[index] = [v + d for v, d in zip(pose[index], offset, strict=True)]
    curl_reach.apply(arm, coat, controls)
