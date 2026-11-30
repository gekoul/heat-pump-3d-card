"""Bake contact shadows (ambient occlusion) into a colour attribute on every mesh under a root.

Modifiers are applied first so the attribute matches the exported geometry. A temporary floor
is added so feet and bases pick up contact shading, then removed.
"""
import bmesh
import bpy

from .materials import AO_ATTR

LIFT = 0.30        # keep AO from going fully black: c = LIFT + (1 - LIFT) * ao
DISTANCE = 0.12    # metres — contact scale, not room scale
SAMPLES = 32


def _meshes(root):
    return [o for o in root.children_recursive if o.type == "MESH"]


def _apply_modifiers(obj):
    if not obj.modifiers:
        return
    with bpy.context.temp_override(active_object=obj, object=obj, selected_objects=[obj], selected_editable_objects=[obj]):
        for m in list(obj.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)


def bake_contact_shadows(root):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = SAMPLES
    scene.cycles.device = "CPU"
    if scene.world is None:
        scene.world = bpy.data.worlds.new("bake_world")
    scene.world.light_settings.distance = DISTANCE

    meshes = _meshes(root)
    for o in meshes:
        _apply_modifiers(o)
        if AO_ATTR not in o.data.color_attributes:
            o.data.color_attributes.new(AO_ATTR, "BYTE_COLOR", "CORNER")
        o.data.color_attributes.active_color = o.data.color_attributes[AO_ATTR]

    # temporary floor for contact shading
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=4.0)
    me = bpy.data.meshes.new("bake_floor")
    bm.to_mesh(me)
    bm.free()
    floor = bpy.data.objects.new("bake_floor", me)
    scene.collection.objects.link(floor)
    lowest = min((o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices)
    floor.location.z = lowest - 0.0005

    for o in meshes:
        with bpy.context.temp_override(active_object=o, object=o, selected_objects=[o], selected_editable_objects=[o]):
            bpy.ops.object.bake(type="AO", target="VERTEX_COLORS", margin=0)
        attr = o.data.color_attributes[AO_ATTR]
        for d in attr.data:
            v = d.color[0]
            c = LIFT + (1 - LIFT) * v
            d.color = (c, c, c, 1.0)

    bpy.data.objects.remove(floor, do_unlink=True)
