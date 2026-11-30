"""Studio turntable previews (4 angles) for review."""
import math
import os

import bpy
from mathutils import Vector

RES = (1024, 768)
SAMPLES = int(__import__("os").environ.get("HP3D_SAMPLES", "24"))


def _bounds(root):
    pts = [o.matrix_world @ Vector(c) for o in root.children_recursive if o.type == "MESH" for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def _area(name, loc, target, energy, size, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, "AREA")
    l.energy = energy
    l.size = size
    l.color = color
    o = bpy.data.objects.new(name, l)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def render_turntable(root, out_prefix):
    scene = bpy.context.scene
    lo, hi = _bounds(root)
    c = (lo + hi) / 2
    r = (hi - lo).length / 2

    scene.render.engine = "CYCLES"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = RES
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    world = scene.world or bpy.data.worlds.new("preview_world")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.012, 0.016, 0.026, 1)
    bg.inputs["Strength"].default_value = 1.0

    # floor
    bpy.ops.mesh.primitive_plane_add(size=r * 20, location=(c.x, c.y, lo.z))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("preview_floor")
    fm.use_nodes = True
    fb = fm.node_tree.nodes["Principled BSDF"]
    fb.inputs["Base Color"].default_value = (0.03, 0.035, 0.045, 1)
    fb.inputs["Roughness"].default_value = 0.6
    floor.data.materials.append(fm)

    _area("key", c + Vector((r * 2.2, -r * 2.6, r * 3.0)), c, 700 * r * r, r * 2.0, (1.0, 0.95, 0.88))
    _area("fill", c + Vector((-r * 3.0, -r * 1.5, r * 1.2)), c, 260 * r * r, r * 3.0, (0.75, 0.85, 1.0))
    _area("rim", c + Vector((-r * 0.5, r * 3.0, r * 2.5)), c, 650 * r * r, r * 1.5, (0.7, 0.8, 1.0))

    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 70
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    os.makedirs(os.path.dirname(out_prefix), exist_ok=True)
    dist = r * 4.4
    for deg in (0, 90, 180, 270):
        a = math.radians(deg - 35)  # 3/4 view at "0"
        cam.location = c + Vector((math.sin(a) * dist, -math.cos(a) * dist, r * 1.35))
        cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = f"{out_prefix}_{deg}.png"
        bpy.ops.render.render(write_still=True)
