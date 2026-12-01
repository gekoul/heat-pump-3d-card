"""Outdoor unit, split air-to-water heat pump (~14–16 kW, two stacked fans). No brand marks.

Axes (Blender, Z-up): width X, depth Y (front faces -Y), height Z. Origin on the floor, centred.
Each fan spins about the Blender Y axis (glTF local Z after export). Fan nodes: `fan` (top), `fan_2` (bottom).
"""
import math

import bmesh

from kit import shapes

REQUIRED_NODES = ["outdoor_split", "fan", "fan_2", "led_status", "port_ref_gas", "port_ref_liquid"]

W, D, H = 0.98, 0.37, 1.32      # casing
FOOT = 0.06                       # rail foot height
Z0 = FOOT                         # casing bottom
FRONT = -D / 2
FAN_R = 0.27
FAN_X = -0.13
FAN_ZS = (Z0 + H * 0.735, Z0 + H * 0.29)   # top fan, bottom fan
FAN_NAMES = ("fan", "fan_2")
SPLIT_X = 0.20                    # seam between fan section and service section


def _blade(name, parent, angle):
    """One swept, twisted blade in the XZ plane, thickness along Y."""
    r0, r1, steps = 0.065, FAN_R - 0.022, 14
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


def _fan_bay(root, idx, fz):
    """Fan opening contents: shroud, coil behind, motor mount, rotor, bell mouth, guard."""
    tag = "" if idx == 0 else f"_{idx + 1}"
    shapes.torus(f"bell_mouth{tag}", FAN_R + 0.004, 0.016, (FAN_X, FRONT - 0.002, fz), rotation=(math.radians(90), 0, 0),
                 mat="casing", parent=root, seg=96, rseg=14)
    shapes.cylinder(f"fan_shroud{tag}", FAN_R - 0.001, D - 0.01, (FAN_X, 0.0, fz), rotation=(math.radians(90), 0, 0),
                    mat="shroud", bevel=0, verts=96, parent=root, cap=False)
    shapes.cylinder(f"motor_mount{tag}", 0.045, 0.11, (FAN_X, FRONT + 0.17, fz), rotation=(math.radians(90), 0, 0),
                    mat="steel_dark", parent=root)
    for a in (0, 120, 240):
        arm = shapes.box(f"mount_arm{tag}_{a}", (0.011, 0.011, FAN_R * 2), (FAN_X, FRONT + 0.19, fz), mat="steel_dark",
                         bevel=0, parent=root)
        arm.rotation_euler = (0, math.radians(a), 0)

    fan = shapes.group(FAN_NAMES[idx], root, (FAN_X, FRONT + 0.06, fz))
    phase = idx * math.pi / 3          # so the two rotors never look like a copy
    for k in range(3):
        _blade(f"fan_blade{tag}_{k}", fan, phase + k * 2 * math.pi / 3)
    shapes.cylinder(f"fan_hub{tag}", 0.062, 0.07, (0, 0.01, 0), rotation=(math.radians(90), 0, 0), mat="blade_grey",
                    bevel=0.009, parent=fan)
    shapes.cylinder(f"fan_cap{tag}", 0.043, 0.02, (0, -0.033, 0), rotation=(math.radians(90), 0, 0), mat="steel",
                    bevel=0.007, parent=fan)

    shapes.grille(f"grille{tag}", (FAN_X, FRONT - 0.02, fz), [0.045 + 0.033 * i for i in range(7)] + [0.27], 0.0026, 2,
                  2 * FAN_R - 0.01, mat="steel_dark", parent=root)


def build():
    from kit import materials
    materials.PALETTE.setdefault("blade_grey", ((0.05, 0.055, 0.065), 0.0, 0.35, {}))
    materials.PALETTE.setdefault("shroud", ((0.012, 0.013, 0.016), 0.0, 0.7, {}))
    materials.PALETTE.setdefault("fin_dark", ((0.20, 0.21, 0.23), 1.0, 0.5, {}))
    materials.PALETTE.setdefault("casing", ((0.70, 0.71, 0.70), 0.0, 0.38, {"coat": 0.25}))

    root = shapes.root("outdoor_split")
    cz = Z0 + H / 2

    # --- casing with two fan openings (through-holes: the casing is a shell around the fans) --
    shapes.box_with_holes(
        "casing", (W, D, H), (0, 0, cz),
        holes=[((FAN_X, 0.0, fz - cz), FAN_R, D * 2) for fz in FAN_ZS],
        mat="casing", bevel=0.014, segments=4, parent=root)
    shapes.box("top_cover", (W + 0.012, D + 0.012, 0.028), (0, 0, Z0 + H - 0.006), mat="casing", bevel=0.008, parent=root)
    shapes.box("base_pan", (W - 0.02, D - 0.02, 0.03), (0, 0, Z0 + 0.012), mat="dark", bevel=0.004, parent=root)
    shapes.box("seam", (0.004, 0.004, H - 0.06), (SPLIT_X, FRONT - 0.0005, cz), mat="dark", bevel=0, parent=root)
    # divider rail between the two fans
    shapes.box("fan_divider", (SPLIT_X + W / 2 - 0.04, 0.006, 0.012), ((SPLIT_X - W / 2) / 2, FRONT - 0.002, (FAN_ZS[0] + FAN_ZS[1]) / 2),
               mat="casing", bevel=0.003, parent=root)

    # coil across the whole back, visible through both openings
    shapes.box("coil_back", (W - 0.06, 0.01, H - 0.08), (0, D / 2 - 0.004, cz), mat="dark", bevel=0, parent=root)
    for i in range(int((2 * FAN_R) / 0.02)):
        x = FAN_X - FAN_R + 0.02 * i + 0.01
        shapes.box(f"coil_fin{i}", (0.0025, 0.03, H - 0.12), (x, D / 2 - 0.025, cz), mat="fin_dark", bevel=0, parent=root)

    for idx, fz in enumerate(FAN_ZS):
        _fan_bay(root, idx, fz)

    # --- service section: louvres, rating plate, LED ----------------------------------------
    sx = (SPLIT_X + W / 2) / 2
    sw = W / 2 - SPLIT_X - 0.06
    for i in range(6):
        shapes.box(f"louvre{i}", (sw, 0.012, 0.010), (sx, FRONT - 0.004, Z0 + H - 0.14 - i * 0.03), mat="dark", bevel=0.002, parent=root)
    shapes.box("rating_plate", (min(0.17, sw), 0.003, 0.09), (sx, FRONT - 0.002, Z0 + 0.26), mat="panel_grey", bevel=0.002, parent=root)
    for i in range(4):
        shapes.box(f"plate_line{i}", (0.11 - 0.02 * (i % 2), 0.002, 0.006), (sx - 0.005, FRONT - 0.0035, Z0 + 0.29 - i * 0.018),
                   mat="steel", bevel=0, parent=root)
    led_x, led_z = sx - sw / 2 + 0.02, Z0 + H - 0.08
    shapes.cylinder("led_bezel", 0.011, 0.006, (led_x, FRONT - 0.002, led_z), rotation=(math.radians(90), 0, 0),
                    mat="dark", bevel=0.001, parent=root)
    shapes.cylinder("led_status", 0.0065, 0.006, (led_x, FRONT - 0.004, led_z), rotation=(math.radians(90), 0, 0),
                    mat="led_green", bevel=0.001, parent=root)

    # --- right side: valve cover, service valves, refrigerant stubs, handle ------------------
    rx = W / 2
    shapes.box("valve_cover", (0.012, 0.22, 0.26), (rx + 0.006, 0.04, Z0 + 0.22), mat="casing", bevel=0.004, parent=root)
    shapes.box("handle_slot", (0.006, 0.12, 0.03), (rx + 0.001, 0.0, Z0 + H - 0.16), mat="dark", bevel=0.003, parent=root)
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
    shapes.box("coil_left", (0.006, D - 0.05, H - 0.10), (-W / 2 - 0.002, 0, cz), mat="fin_dark", bevel=0, parent=root)
    shapes.box("coil_rear", (W - 0.06, 0.006, H - 0.10), (0, D / 2 + 0.002, cz), mat="fin_dark", bevel=0, parent=root)
    n_fins = int((H - 0.12) / 0.0155)
    for i in range(n_fins):
        shapes.box(f"fin_left{i}", (0.004, D - 0.06, 0.002), (-W / 2 - 0.004, 0, Z0 + 0.06 + i * (H - 0.12) / (n_fins - 1)),
                   mat="fin", bevel=0, parent=root)
    n_guard = int((H - 0.12) / 0.095) + 1
    for i in range(n_guard):
        z = Z0 + 0.08 + i * 0.095
        shapes.cylinder(f"guard_back{i}", 0.0025, W - 0.08, (0, D / 2 + 0.006, z), rotation=(0, math.radians(90), 0),
                        mat="steel_dark", verts=8, bevel=0, parent=root)
        shapes.cylinder(f"guard_left{i}", 0.0025, D - 0.06, (-W / 2 - 0.006, 0, z), rotation=(math.radians(90), 0, 0),
                        mat="steel_dark", verts=8, bevel=0, parent=root)

    # --- rail feet ---------------------------------------------------------------------------
    for x in (-0.34, 0.34):
        shapes.box(f"foot{'L' if x < 0 else 'R'}", (0.085, D + 0.05, FOOT), (x, 0, FOOT / 2), mat="dark", bevel=0.006, parent=root)
        for y in (-(D + 0.05) / 2 + 0.03, (D + 0.05) / 2 - 0.03):
            shapes.box(f"foot_slot{x}{y}", (0.03, 0.012, 0.002), (x, y, FOOT + 0.0005), mat="rubber", bevel=0, parent=root)
    return root
