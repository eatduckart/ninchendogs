"""Fold the shins behind the knees while keeping the seated body and plume.

The approved reference has an extra segment above each femur. Measure its
actual knee and hock bends from the four joint centres, then solve those
angles at this rig's own lengths. Paw targets are in metres, coat offsets in
millimetres. The body, head, seated coat compression and tail stay as before.
"""

from author_round3_fix import mc
from ground_sit import apply as seat


def apply(arm, coat, spec):
    recipe = mc.read_json(mc.repo_path(spec["seatRecipe"]))
    recipe["sit"].update(spec["hind"])
    recipe["firstLanding"] = spec.get("firstLanding", 0.5)
    for key in ("stepsDown", "stepsUp", "leanDown", "leanUp", "coatTurn", "coatShift"):
        recipe[key] = spec[key]
    return seat(arm, coat, recipe)
