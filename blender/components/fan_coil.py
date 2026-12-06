"""Wall-hung fan coil console, 900 × 550 × 220 mm, for heating and cooling. No brand marks.

Origin at the back-centre (wall plane, half height) so it hangs on zone_tile's `mount`; faces -Y (three.js +Z).
Room air is drawn in through the front grille, where the fan shows against the dark chamber, and leaves through
the louvred discharge in the top cover. Flow/return connections and the condensate drain leave the bottom-left.

`fan` spins about its local Z in glTF (Blender local -Y, front to back): META fanAxis 'z'.
`outlet` sits on the top discharge with its glTF local +Z pointing up, out of the outlet (the runtime's air stream).
"""
import math

import bmesh
import bpy
from mathutils import Matrix

from kit import shapes

REQUIRED_NODES = ["fan_coil", "casing", "grille", "fan", "led_status", "outlet", "port_flow", "port_return"]
META = {"fanAxis": "z"}

W, H, D = 0.90, 0.55, 0.22
FRONT = -D
Z_BOT, Z_TOP = -H / 2, H / 2
PLINTH = 0.045
TOP_T = 0.026                         # top cover thickness
WIN = (0.46, 0.25)                    # front air-intake window (w, h)
WIN_Z = -0.035
FAN_R = 0.105
DIS = (W - 0.18, D - 0.085)           # top discharge opening (x, y)
DIS_Y = -D / 2 - 0.012


def _cut_box(name, size, loc, cuts, mat, bevel, parent, segments=4):
    """A box with rectangular pockets cut by boxes [(size, loc)]; the pocket faces take the near-black interior."""
    from kit import materials
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    o = shapes.mesh_from_bmesh(name, bm, parent)
    o.location = loc
    materials.assign(o, mat)
    cutters = []
    for i, (csize, cloc) in enumerate(cuts):
        cb = bmesh.new()
        bmesh.ops.create_cube(cb, size=1.0)
        bmesh.ops.scale(cb, vec=csize, verts=cb.verts)
        c = shapes.mesh_from_bmesh(f"{name}_cut{i}", cb)
        c.location = cloc
        materials.assign(c, "chamber")
        cutters.append(c)
        m = o.modifiers.new(f"cut{i}", "BOOLEAN")
        m.operation = "DIFFERENCE"
        m.solver = "EXACT"
        m.material_mode = "TRANSFER"
        m.object = c
    bpy.context.view_layer.update()
    with bpy.context.temp_override(active_object=o, object=o, selected_objects=[o], selected_editable_objects=[o]):
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    return shapes._finish(o, None, bevel, segments)


def _join(name, objs, parent):
    """Apply modifiers and join parts into one mesh node (a single draw for the runtime)."""
    for o in objs:
        if o.modifiers:
            with bpy.context.temp_override(active_object=o, object=o, selected_objects=[o], selected_editable_objects=[o]):
                for m in list(o.modifiers):
                    bpy.ops.object.modifier_apply(modifier=m.name)
    a = objs[0]
    with bpy.context.temp_override(active_object=a, object=a, selected_objects=objs, selected_editable_objects=objs):
        bpy.ops.object.join()
    a.name = name
    a.data.name = name
    a.parent = parent
    return a


def build():
    from kit import materials
    materials.PALETTE.setdefault("casing", ((0.70, 0.71, 0.70), 0.0, 0.38, {"coat": 0.25}))
    materials.PALETTE.setdefault("chamber", ((0.008, 0.009, 0.011), 0.0, 0.8, {}))
    materials.PALETTE.setdefault("fan_blade", ((0.42, 0.44, 0.47), 0.0, 0.40, {}))
    materials.PALETTE.setdefault("louvre_grey", ((0.30, 0.31, 0.33), 0.0, 0.45, {}))
    materials.PALETTE.setdefault("drain_hose", ((0.80, 0.80, 0.78), 0.0, 0.6, {}))

    root = shapes.root("fan_coil")
    body_z0, body_z1 = Z_BOT + PLINTH - 0.005, Z_TOP - TOP_T + 0.004
    body_h = body_z1 - body_z0
    shapes.box("plinth", (W - 0.03, D - 0.03, PLINTH), (0, -D / 2 + 0.005, Z_BOT + PLINTH / 2), mat="dark", bevel=0.006, parent=root)
    _cut_box("casing", (W, D, body_h), (0, -D / 2, (body_z0 + body_z1) / 2),
             [((WIN[0], 0.2, WIN[1]), (0, FRONT, WIN_Z))], "casing", 0.012, root)
    # top cover with a slight lip all round and the louvred discharge pocket
    _cut_box("top_cover", (W + 0.012, D + 0.010, TOP_T), (0, -D / 2 - 0.001, Z_TOP - TOP_T / 2),
             [((DIS[0], DIS[1], 0.04), (0, DIS_Y, Z_TOP))], "casing", 0.007, root, segments=3)

    # discharge louvres: slats along X, tilted forward to throw air up and out into the room
    n_l = 7
    for i in range(n_l):
        y = DIS_Y - DIS[1] / 2 + (i + 0.5) * DIS[1] / n_l
        s = shapes.box(f"louvre{i}", (DIS[0] - 0.004, 0.0025, 0.013), (0, y, Z_TOP - 0.011), mat="louvre_grey", bevel=0.001, parent=root)
        s.rotation_euler = (math.radians(-20), 0, 0)
    for i in range(1, 4):
        shapes.box(f"louvre_rib{i}", (0.004, DIS[1] - 0.002, 0.016), (-DIS[0] / 2 + i * DIS[0] / 4, DIS_Y, Z_TOP - 0.010),
                   mat="louvre_grey", bevel=0.001, parent=root)

    # front intake grille over the window: frame + horizontal bars, one mesh
    parts = []
    fx, fz, fw = WIN[0] / 2, WIN[1] / 2, 0.014
    yg = FRONT - 0.004
    for i, (sx, sz, x, z) in enumerate(((WIN[0] + 2 * fw, fw, 0, fz + fw / 2), (WIN[0] + 2 * fw, fw, 0, -fz - fw / 2),
                                         (fw, WIN[1], -fx - fw / 2, 0), (fw, WIN[1], fx + fw / 2, 0))):
        parts.append(shapes.box(f"grille_frame{i}", (sx, 0.008, sz), (x, yg, WIN_Z + z), mat="casing", bevel=0.003, parent=root))
    n_b = 8
    for i in range(n_b):
        z = -fz + (i + 1) * WIN[1] / (n_b + 1)
        b = shapes.box(f"grille_bar{i}", (WIN[0], 0.010, 0.0065), (0, yg + 0.001, WIN_Z + z), mat="casing", bevel=0.002, parent=root)
        b.rotation_euler = (math.radians(30), 0, 0)
        parts.append(b)
    for i in range(1, 3):
        parts.append(shapes.box(f"grille_post{i}", (0.006, 0.006, WIN[1]), (-fx + i * WIN[0] / 3, yg + 0.004, WIN_Z),
                                mat="casing", bevel=0.002, parent=root))
    _join("grille", parts, root)

    # fan: shroud ring (static) and the rotor (hub + swept blades) on an empty spinning about front-back
    yf = FRONT + 0.075
    shapes.torus("fan_shroud", FAN_R + 0.012, 0.007, (0, yf, WIN_Z), rotation=(math.radians(90), 0, 0), mat="steel_dark", parent=root, seg=64, rseg=8)
    shapes.box("fan_motor_strut", (0.006, 0.006, WIN[1]), (0, yf + 0.03, WIN_Z), mat="steel_dark", bevel=0.001, parent=root)
    fan = shapes.group("fan", root, (0, yf, WIN_Z))
    rotor = [shapes.cylinder("fan_hub", 0.032, 0.04, (0, 0, 0), rotation=(math.radians(90), 0, 0), mat="fan_blade", bevel=0.008, parent=fan),
             shapes.cylinder("fan_cap", 0.012, 0.044, (0, 0, 0), rotation=(math.radians(90), 0, 0), mat="steel", bevel=0.004, verts=24, parent=fan)]
    for k in range(7):
        a = 2 * math.pi * k / 7
        r_mid = (0.03 + FAN_R) / 2
        b = shapes.box(f"fan_blade{k}", (0.05, 0.003, FAN_R - 0.03), (math.sin(a) * r_mid, 0, math.cos(a) * r_mid),
                       mat="fan_blade", bevel=0.001, parent=fan)
        # radial along the blade, pitched 30° about its own radial axis
        b.rotation_euler = (Matrix.Rotation(a, 3, "Y") @ Matrix.Rotation(math.radians(30), 3, "Z")).to_euler()
        rotor.append(b)
    _join("fan_rotor", rotor, fan)

    # panel seams: front cheeks and a removable access panel on the right-hand side (piping side is left)
    for i, x in enumerate((-W / 2 + 0.05, W / 2 - 0.05)):
        shapes.box(f"front_seam{i}", (0.003, 0.002, body_h - 0.03), (x, FRONT - 0.0005, (body_z0 + body_z1) / 2), mat="dark", bevel=0, parent=root)
    sx = W / 2 + 0.0005
    ap_y, ap_z, ap_d, ap_h = -D / 2, (body_z0 + body_z1) / 2, D - 0.05, body_h - 0.07
    for i, (dy, dz, sy, sz) in enumerate(((0, ap_h / 2, ap_d, 0.003), (0, -ap_h / 2, ap_d, 0.003),
                                          (ap_d / 2, 0, 0.003, ap_h), (-ap_d / 2, 0, 0.003, ap_h))):
        shapes.box(f"access_seam{i}", (0.002, sy, sz), (sx, ap_y + dy, ap_z + dz), mat="dark", bevel=0, parent=root)
    for i, dz in enumerate((ap_h / 2 - 0.02, -ap_h / 2 + 0.02)):
        shapes.cylinder(f"access_screw{i}", 0.004, 0.003, (sx + 0.001, ap_y, ap_z + dz), rotation=(0, math.radians(90), 0),
                        mat="steel", bevel=0.001, verts=12, parent=root)

    # controls top-right: bezel, three buttons, status LED; rating plate on the left cheek
    cz = WIN_Z + WIN[1] / 2 - 0.01
    shapes.box("control_bezel", (0.11, 0.006, 0.05), (0.33, FRONT - 0.002, cz), mat="dark", bevel=0.005, parent=root)
    for i, x in enumerate((0.30, 0.325, 0.35)):
        shapes.cylinder(f"button{i}", 0.006, 0.005, (x, FRONT - 0.006, cz - 0.006), rotation=(math.radians(90), 0, 0),
                        mat="steel", bevel=0.0015, verts=16, parent=root)
    shapes.cylinder("led_status", 0.0045, 0.004, (0.37, FRONT - 0.0065, cz - 0.006), rotation=(math.radians(90), 0, 0),
                    mat="led_green", bevel=0.001, verts=16, parent=root)
    shapes.box("rating_plate", (0.075, 0.002, 0.045), (-0.37, FRONT - 0.001, -0.15), mat="panel_grey", bevel=0.001, parent=root)
    for i in range(4):
        shapes.box(f"rating_text{i}", (0.05 - 0.008 * (i % 2), 0.0008, 0.003), (-0.375, FRONT - 0.0022, -0.135 - i * 0.009),
                   mat="enamel", bevel=0, parent=root)

    # connections bottom-left: flow and return (brass unions), condensate drain hose
    ports = {}
    for tag, x in (("flow", -0.36), ("return", -0.30)):
        y = -0.075
        shapes.cylinder(f"{tag}_union", 0.016, 0.018, (x, y, Z_BOT - 0.009), mat="brass", bevel=0.002, verts=6, parent=root)
        shapes.tube(f"{tag}_tail", [(x, y, Z_BOT), (x, y, Z_BOT - 0.03)], 0.0095, mat="copper", parent=root)
        ports[tag] = (x, y, Z_BOT - 0.03)
    shapes.tube("drain_hose", [(-0.405, -0.12, Z_BOT + 0.002), (-0.405, -0.12, Z_BOT - 0.025)], 0.007, mat="drain_hose", parent=root)
    shapes.port("port_flow", root, ports["flow"], (0, 0, -1))
    shapes.port("port_return", root, ports["return"], (0, 0, -1))

    # air outlet on the discharge: rotate so local -Y (glTF +Z) points up, out of the louvres
    out = shapes.group("outlet", root, (0, DIS_Y, Z_TOP))
    out.rotation_euler = (math.radians(-90), 0, 0)
    return root
