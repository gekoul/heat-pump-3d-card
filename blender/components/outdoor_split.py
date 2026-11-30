"""Outdoor unit, split air-to-water heat pump (~16 kW single fan). No brand marks.

Axes (Blender, Z-up): width X, depth Y (front faces -Y), height Z. Origin on the floor, centred.
The fan spins about the Blender Y axis (glTF local Z after export).
"""
import math

import bmesh
import bpy
from mathutils import Vector

from kit import shapes

REQUIRED_NODES = ["outdoor_split", "fan", "led_status", "port_ref_gas", "port_ref_liquid"]

W, D, H = 1.30, 0.40, 0.92      # casing
FOOT = 0.06                       # rail foot height
Z0 = FOOT                         # casing bottom
FRONT = -D / 2
FAN_X, FAN_Z, FAN_R = -0.17, Z0 + 0.47, 0.335
SPLIT_X = 0.215                   # seam between fan section and service section


def _blade(name, parent, angle):
    """One swept, twisted blade in the XZ plane, thickness along Y."""
    r0, r1, steps = 0.075, FAN_R - 0.025, 14
    lead, trail = [], []
    for i in range(steps + 1):
        t = i / steps
        r = r0 + (r1 - r0) * t
        sweep = 0.55 * t ** 1.4                       # leading edge sweeps forward with radius
        half = 0.62 * (1 - 0.30 * t) + 0.10 * math.sin(t * math.pi)
        lead.append((r, angle + sweep + half))
        trail.append((r, angle + sweep - half * 0.85))
    outline = lead + trail[::-1]
    bm = bmesh.new()
    top, bot = [], []
    for r, th in outline:
        mid = angle + 0.55 * ((r - r0) / (r1 - r0)) ** 1.4
        y = (th - mid) * r * 0.55                      # pitch/twist: chord tilts along the axis
        x, z = r * math.cos(th), r * math.sin(th)
        top.append(bm.verts.new((x, y - 0.004, z)))
        bot.append(bm.verts.new((x, y + 0.004, z)))
    n = len(outline)
    bm.faces.new(top)
    bm.faces.new(bot[::-1])
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((top[i], top[j], bot[j], bot[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = shapes.mesh_from_bmesh(name, bm, parent)
    return shapes._finish(o, "blade_grey", bevel=0.0015, segments=1, angle=60)


def build():
    from kit import materials
    materials.PALETTE.setdefault("blade_grey", ((0.05, 0.055, 0.065), 0.0, 0.35, {}))
    materials.PALETTE.setdefault("shroud", ((0.012, 0.013, 0.016), 0.0, 0.7, {}))
    materials.PALETTE.setdefault("fin_dark", ((0.20, 0.21, 0.23), 1.0, 0.5, {}))
    materials.PALETTE.setdefault("casing", ((0.70, 0.71, 0.70), 0.0, 0.38, {"coat": 0.25}))

    root = shapes.root("outdoor_split")

    # --- casing with the fan opening -------------------------------------------------------
    shapes.box_with_holes(
        "casing", (W, D, H), (0, 0, Z0 + H / 2),
        holes=[((FAN_X, 0.0, FAN_Z - (Z0 + H / 2)), FAN_R, D * 2)],   # through-hole: the casing is a shell around the fan
        mat="casing", bevel=0.014, segments=4, parent=root)
    # top cover lip and base pan
    shapes.box("top_cover", (W + 0.012, D + 0.012, 0.028), (0, 0, Z0 + H - 0.006), mat="casing", bevel=0.008, parent=root)
    shapes.box("base_pan", (W - 0.02, D - 0.02, 0.03), (0, 0, Z0 + 0.012), mat="dark", bevel=0.004, parent=root)
    # panel seam between fan and service sections
    shapes.box("seam", (0.004, 0.004, H - 0.06), (SPLIT_X, FRONT - 0.0005, Z0 + H / 2), mat="dark", bevel=0, parent=root)

    # --- fan opening: bell mouth, coil behind, grille in front ------------------------------
    fy = FRONT
    shapes.torus("bell_mouth", FAN_R + 0.004, 0.018, (FAN_X, fy - 0.002, FAN_Z), rotation=(math.radians(90), 0, 0),
                 mat="casing", parent=root, seg=96, rseg=14)
    shapes.box("coil_back", (2 * FAN_R + 0.04, 0.01, 2 * FAN_R + 0.04), (FAN_X, D / 2 - 0.004, FAN_Z), mat="dark", bevel=0, parent=root)
    for i in range(34):
        x = FAN_X - FAN_R + 0.02 * i + 0.01
        shapes.box(f"coil_fin{i}", (0.0025, 0.03, 2 * FAN_R), (x, D / 2 - 0.025, FAN_Z), mat="fin_dark", bevel=0, parent=root)
    shapes.cylinder("fan_shroud", FAN_R - 0.001, D - 0.01, (FAN_X, 0.0, FAN_Z), rotation=(math.radians(90), 0, 0),
                    mat="shroud", bevel=0, verts=96, parent=root, cap=False)
    shapes.cylinder("motor_mount", 0.05, 0.12, (FAN_X, fy + 0.17, FAN_Z), rotation=(math.radians(90), 0, 0),
                    mat="steel_dark", parent=root)
    for a in (0, 120, 240):
        arm = shapes.box(f"mount_arm{a}", (0.012, 0.012, FAN_R * 2), (FAN_X, fy + 0.19, FAN_Z), mat="steel_dark", bevel=0, parent=root)
        arm.rotation_euler = (0, math.radians(a), 0)

    fan = shapes.group("fan", root, (FAN_X, fy + 0.06, FAN_Z))
    for k in range(3):
        _blade(f"fan_blade{k}", fan, k * 2 * math.pi / 3)
    shapes.cylinder("fan_hub", 0.072, 0.075, (0, 0.01, 0), rotation=(math.radians(90), 0, 0), mat="blade_grey", bevel=0.01, parent=fan)
    cap = shapes.cylinder("fan_cap", 0.05, 0.02, (0, -0.035, 0), rotation=(math.radians(90), 0, 0), mat="steel", bevel=0.008, parent=fan)

    shapes.grille("grille", (FAN_X, fy - 0.022, FAN_Z), [0.05 + 0.04 * i for i in range(8)] + [0.335], 0.0028, 2,
                  2 * FAN_R - 0.01, mat="steel_dark", parent=root)

    # --- service section: louvres, rating plate, LED ----------------------------------------
    sx = (SPLIT_X + W / 2) / 2
    for i in range(6):
        shapes.box(f"louvre{i}", (0.30, 0.012, 0.010), (sx, FRONT - 0.004, Z0 + H - 0.12 - i * 0.03), mat="dark", bevel=0.002, parent=root)
    shapes.box("rating_plate", (0.17, 0.003, 0.09), (sx + 0.05, FRONT - 0.002, Z0 + 0.22), mat="panel_grey", bevel=0.002, parent=root)
    for i in range(4):
        shapes.box(f"plate_line{i}", (0.12 - 0.02 * (i % 2), 0.002, 0.006), (sx + 0.04, FRONT - 0.0035, Z0 + 0.25 - i * 0.018),
                   mat="steel", bevel=0, parent=root)
    shapes.cylinder("led_bezel", 0.011, 0.006, (sx - 0.11, FRONT - 0.002, Z0 + H - 0.07), rotation=(math.radians(90), 0, 0),
                    mat="dark", bevel=0.001, parent=root)
    shapes.cylinder("led_status", 0.0065, 0.006, (sx - 0.11, FRONT - 0.004, Z0 + H - 0.07), rotation=(math.radians(90), 0, 0),
                    mat="led_green", bevel=0.001, parent=root)

    # --- right side: valve cover, service valves, refrigerant stubs, handle ------------------
    rx = W / 2
    shapes.box("valve_cover", (0.012, 0.22, 0.26), (rx + 0.006, 0.05, Z0 + 0.22), mat="casing", bevel=0.004, parent=root)
    shapes.box("handle_slot", (0.006, 0.12, 0.03), (rx + 0.001, 0.0, Z0 + H - 0.14), mat="dark", bevel=0.003, parent=root)
    valves = (("liquid", 0.012, 0.0062, Z0 + 0.14), ("gas", 0.016, 0.0095, Z0 + 0.22))
    for kind, body_r, pipe_r, z in valves:
        y = -0.09
        shapes.box(f"valve_{kind}_body", (0.05, 0.034, 0.034), (rx + 0.03, y, z), mat="brass", bevel=0.004, parent=root)
        shapes.cylinder(f"valve_{kind}_cap", body_r, 0.03, (rx + 0.03, y, z + 0.03), mat="brass", bevel=0.003, parent=root)
        shapes.cylinder(f"valve_{kind}_nut", body_r * 1.15, 0.016, (rx + 0.064, y, z), rotation=(0, math.radians(90), 0),
                        mat="brass", bevel=0.002, verts=6, parent=root)
        shapes.tube(f"ref_{kind}_stub", [(rx + 0.07, y, z), (rx + 0.13, y, z)], pipe_r, mat="copper", parent=root)
        shapes.port(f"port_ref_{kind}", root, (rx + 0.13, y, z), (1, 0, 0))

    # --- back and left: exposed fin coil behind guard wires ---------------------------------
    shapes.box("coil_left", (0.006, D - 0.05, H - 0.10), (-W / 2 - 0.002, 0, Z0 + H / 2), mat="fin_dark", bevel=0, parent=root)
    shapes.box("coil_rear", (W - 0.06, 0.006, H - 0.10), (0, D / 2 + 0.002, Z0 + H / 2), mat="fin_dark", bevel=0, parent=root)
    for i in range(60):
        shapes.box(f"fin_left{i}", (0.004, D - 0.06, 0.002), (-W / 2 - 0.004, 0, Z0 + 0.06 + i * (H - 0.12) / 59), mat="fin", bevel=0, parent=root)
    for i in range(9):
        z = Z0 + 0.08 + i * 0.095
        shapes.cylinder(f"guard_back{i}", 0.0025, W - 0.08, (0, D / 2 + 0.006, z), rotation=(0, math.radians(90), 0),
                        mat="steel_dark", verts=8, bevel=0, parent=root)
        shapes.cylinder(f"guard_left{i}", 0.0025, D - 0.06, (-W / 2 - 0.006, 0, z), rotation=(math.radians(90), 0, 0),
                        mat="steel_dark", verts=8, bevel=0, parent=root)

    # --- rail feet ---------------------------------------------------------------------------
    for x in (-0.46, 0.46):
        shapes.box(f"foot{'L' if x < 0 else 'R'}", (0.085, D + 0.05, FOOT), (x, 0, FOOT / 2), mat="dark", bevel=0.006, parent=root)
        for y in (-(D + 0.05) / 2 + 0.03, (D + 0.05) / 2 - 0.03):
            shapes.box(f"foot_slot{x}{y}", (0.03, 0.012, 0.002), (x, y, FOOT + 0.0005), mat="rubber", bevel=0, parent=root)
    return root
