"""Side-by-side sheet of a retargeted clip against its legacy original (G5 evidence).

Usage (from the repo root), after a partial run that keeps both rigs:
  blender --background --factory-startup --python scripts/assets/meshy/transfer.py -- <dog> --skip-library --out <dir>
  blender --background --factory-startup --python scripts/assets/meshy/render_retarget_compare.py -- \\
      <dir>/partial.blend <clip> <frames e.g. 0,18,36> <out-stem> [side,front,quarter] [--jpeg]
      [--meshes <node,node>]   (only these approved meshes and their legacy copies; default: all)

Rows are frames (top = first); per view, the legacy original on the left and retarget_<clip> on the right,
both with their morph channels. Each row is framed on both meshes together. Writes <out-stem>.png
(or .jpg with --jpeg). Read-only for the .blend.
"""
import bpy, sys, math, os, numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import meshy_common as mc  # noqa: E402
argv = sys.argv[sys.argv.index("--")+1:]
jpeg = "--jpeg" in argv
argv = [a for a in argv if a != "--jpeg"]
only = None
if "--meshes" in argv:
    i = argv.index("--meshes"); only = argv[i + 1].split(","); argv = argv[:i] + argv[i + 2:]
bpy.ops.wm.open_mainfile(filepath=argv[0])
clip, frames, out = argv[1], [int(x) for x in argv[2].split(",")], argv[3]
views = (argv[4] if len(argv) > 4 else "side,front,quarter").split(",")
sc = bpy.context.scene
leg = bpy.data.objects["legacy_rig"]
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE' and o.name != 'legacy_rig')
lobs = [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith("legacy_")]
nobs = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith("legacy_")]
if only is not None:
    nobs = [o for o in nobs if o.name in only]
    lobs = [o for o in lobs if o.data.name in {'legacy_' + n.data.name for n in nobs}]
for o in bpy.data.objects:
    if o.type == 'MESH' and o not in lobs and o not in nobs:
        o.hide_render = True; o.hide_viewport = True
def assign(idown, act, kind):
    if idown.animation_data is None: idown.animation_data_create()
    idown.animation_data.action = act
    s = next((s for s in act.slots if s.target_id_type == kind), None)
    if s: idown.animation_data.action_slot = s
src = bpy.data.actions[clip]; new = bpy.data.actions["retarget_" + clip]
assign(leg, src, 'OBJECT'); assign(arm, new, 'OBJECT')
mc.play_on_meshes(src, lobs)  # each mesh its own KEY slot (several meshes may carry morphs)
mc.play_on_meshes(new, nobs)
for o in bpy.data.objects:
    if o.type == 'EMPTY': o.hide_render = True
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
T = 420
sc.render.resolution_x = T; sc.render.resolution_y = T
world = bpy.data.worlds.new("w"); world.color = (0.8, 0.81, 0.82); sc.world = world
sc.view_settings.view_transform = 'Standard'
bpy.ops.mesh.primitive_plane_add(size=2, location=(0, 0, -0.0005))
fl = bpy.context.active_object; m = bpy.data.materials.new("f"); m.diffuse_color = (0.62, 0.66, 0.6, 1); fl.data.materials.append(m)
def bounds(objs):
    dg = bpy.context.evaluated_depsgraph_get(); mn = np.full(3, 1e9); mx = np.full(3, -1e9)
    for o in objs:
        ev = o.evaluated_get(dg); me = ev.to_mesh(); co = np.empty(len(me.vertices)*3); me.vertices.foreach_get("co", co); ev.to_mesh_clear()
        mw = np.array(ev.matrix_world); co = co.reshape(-1,3) @ mw[:3,:3].T + mw[:3,3]
        mn = np.minimum(mn, co.min(0)); mx = np.maximum(mx, co.max(0))
    return mn, mx
dirs = {"side": Vector((1, 0, 0.12)), "front": Vector((0, 1, 0.12)), "quarter": Vector((0.8, 0.75, 0.45)), "back": Vector((0, -1, 0.12)), "top": Vector((0.001, 0.0, 1))}
rows = []
for f in frames:
    sc.frame_set(f)
    mn, mx = bounds(lobs + nobs)
    c = Vector(((mn + mx) / 2).tolist()); size = float(max(mx - mn)) * 1.15
    row = []
    for vname in views:
        cd = bpy.data.cameras.new(vname); cd.type = 'ORTHO'; cd.ortho_scale = size
        cam = bpy.data.objects.new(vname, cd); sc.collection.objects.link(cam)
        cam.location = c + dirs[vname].normalized() * 3
        cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.camera = cam
        for group, other in ((lobs, nobs), (nobs, lobs)):
            for o in group: o.hide_render = False
            for o in other: o.hide_render = True
            p = f"{out}_tmp.png"; sc.render.filepath = p; bpy.ops.render.render(write_still=True)
            img = bpy.data.images.load(p); a = np.array(img.pixels[:]).reshape(T, T, 4); bpy.data.images.remove(img)
            row.append(a)
    rows.append(np.concatenate([np.pad(a, ((2,2),(2,2),(0,0)), constant_values=0.2) for a in row], axis=1))
sheet = np.concatenate(rows[::-1], axis=0)
H, W = sheet.shape[:2]
img = bpy.data.images.new("sheet", W, H, alpha=False); img.pixels.foreach_set(sheet.astype(np.float32).ravel())
ext = ".jpg" if jpeg else ".png"
img.filepath_raw = out + ext; img.file_format = 'JPEG' if jpeg else 'PNG'
if jpeg:
    sc.render.image_settings.quality = 88
img.save(quality=88) if jpeg else img.save()
os.remove(f"{out}_tmp.png")
print("done", out + ext, "columns: per view legacy|new; rows: frames", frames)
