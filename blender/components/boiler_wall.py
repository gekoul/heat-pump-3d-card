"""Wall-hung condensing gas boiler (24-30 kW class). No brand marks.

Origin at the bottom-centre of the casing, back against the wall (+Y); the front faces -Y. Pipes leave downwards.
Bottom connections, left to right: water return in, condensate drain, gas, water flow out (the heating flow on the
right, as on the split hydro unit, so the same pipe runs serve either unit). The concentric flue leaves the top and
turns into the wall. The `display` is a UV plane (same aspect as the hydro unit's) for the runtime-drawn 256x96 canvas.
"""
import math

from kit import shapes

# `flue` is a group (turret, pipe, clamp) the runtime hides on an electric boiler.
REQUIRED_NODES = ["boiler_wall", "display", "led_status", "flue", "port_flow_out", "port_return_in"]

W, D, H = 0.40, 0.30, 0.70
FRONT = -D / 2
# Water connections sit near the front of the casing (in line with the hydro unit's run along the wall).
PORT_Y = -0.10
PORT_DROP = 0.10


def build():
    from kit import materials
    materials.PALETTE.setdefault("casing", ((0.70, 0.71, 0.70), 0.0, 0.38, {"coat": 0.25}))
    materials.PALETTE.setdefault("flue_white", ((0.86, 0.87, 0.86), 0.0, 0.30, {"coat": 0.3}))
    materials.PALETTE.setdefault("gas_yellow", ((0.85, 0.62, 0.05), 0.0, 0.40, {"coat": 0.3}))
    materials.PALETTE.setdefault("plastic_grey", ((0.42, 0.44, 0.46), 0.0, 0.55, {}))

    root = shapes.root("boiler_wall")
    # cabinet: casing, top lip, dark underside, removable front cover with seams
    shapes.box("casing", (W, D, H), (0, 0, H / 2), mat="casing", bevel=0.012, segments=4, parent=root)
    shapes.box("top_cover", (W + 0.01, D + 0.01, 0.022), (0, 0, H - 0.004), mat="casing", bevel=0.007, parent=root)
    shapes.box("bottom_plate", (W - 0.02, D - 0.02, 0.02), (0, 0, 0.006), mat="dark", bevel=0.004, parent=root)
    shapes.box("front_cover", (W - 0.04, 0.008, H - 0.16), (0, FRONT - 0.002, H / 2 + 0.03), mat="casing", bevel=0.006, parent=root)
    for i, x in enumerate((-(W - 0.04) / 2, (W - 0.04) / 2)):
        shapes.box(f"cover_seam{i}", (0.004, 0.004, H - 0.16), (x, FRONT - 0.001, H / 2 + 0.03), mat="dark", bevel=0, parent=root)
    shapes.box("cover_seam_low", (W - 0.04, 0.004, 0.004), (0, FRONT - 0.001, 0.11), mat="dark", bevel=0, parent=root)

    # control fascia along the bottom of the front: dark glass window with the runtime-drawn display, keys, LED
    fz = 0.07
    shapes.box("fascia", (W - 0.03, 0.02, 0.10), (0, FRONT - 0.004, fz), mat="panel_grey", bevel=0.006, parent=root)
    shapes.box("display_bezel", (0.15, 0.008, 0.062), (-0.06, FRONT - 0.014, fz), mat="dark", bevel=0.005, parent=root)
    shapes.plane_uv("display", (0.128, 0.048), (-0.06, FRONT - 0.0185, fz), (math.radians(90), 0, 0), "screen", parent=root)
    for i, x in enumerate((0.055, 0.085, 0.115)):
        shapes.cylinder(f"key{i}", 0.009, 0.006, (x, FRONT - 0.016, fz + 0.012), rotation=(math.radians(90), 0, 0),
                        mat="steel", bevel=0.002, verts=20, parent=root)
    shapes.cylinder("led_status", 0.005, 0.006, (0.155, FRONT - 0.016, fz + 0.012), rotation=(math.radians(90), 0, 0),
                    mat="led_green", bevel=0.001, verts=20, parent=root)
    # pressure gauge on the fascia
    shapes.cylinder("gauge_ring", 0.019, 0.008, (0.10, FRONT - 0.016, fz - 0.024), rotation=(math.radians(90), 0, 0),
                    mat="steel", bevel=0.002, parent=root)
    shapes.cylinder("gauge_face", 0.015, 0.003, (0.10, FRONT - 0.020, fz - 0.024), rotation=(math.radians(90), 0, 0),
                    mat="enamel", bevel=0, parent=root)
    shapes.box("gauge_needle", (0.0015, 0.0015, 0.013), (0.10, FRONT - 0.0222, fz - 0.020), mat="led_amber", bevel=0, parent=root)

    # rating plate on the right side, air-inlet louvres on both sides near the top
    shapes.box("rating_plate", (0.003, 0.10, 0.055), (W / 2 + 0.001, 0.02, 0.24), mat="panel_grey", bevel=0.002, parent=root)
    for side in (-1, 1):
        for i in range(5):
            shapes.box(f"louvre{'lr'[side > 0]}{i}", (0.006, 0.14, 0.007), (side * (W / 2 + 0.001), 0, H - 0.09 - i * 0.022),
                       mat="dark", bevel=0.002, parent=root)

    # concentric flue: white turret on the top, up and back into the wall, with a steel clamp
    flue = shapes.group("flue", root)
    shapes.cylinder("flue_turret", 0.07, 0.04, (0, 0.02, H + 0.02), mat="flue_white", bevel=0.006, verts=40, parent=flue)
    shapes.tube("flue_pipe", [(0, 0.02, H + 0.03), (0, 0.02, H + 0.17), (0, D / 2 + 0.04, H + 0.17)], 0.05,
                mat="flue_white", parent=flue, resolution=24, corner=0.06)
    shapes.cylinder("flue_clamp", 0.054, 0.02, (0, 0.02, H + 0.08), mat="steel", bevel=0.003, verts=40, parent=flue)

    # bottom connections: brass unions and stubs; the water ones carry the ports
    for name, x, r in (("return_in", -0.12, 0.014), ("flow_out", 0.12, 0.014)):
        shapes.cylinder(f"{name}_union", r * 1.7, 0.03, (x, PORT_Y, -0.012), mat="brass", bevel=0.003, verts=6, parent=root)
        shapes.tube(f"{name}_stub", [(x, PORT_Y, -0.02), (x, PORT_Y, -PORT_DROP)], r, mat="brass", parent=root)
        shapes.port(f"port_{name}", root, (x, PORT_Y, -PORT_DROP), (0, 0, -1))
    # gas cock: brass stub with a yellow lever handle
    shapes.cylinder("gas_union", 0.02, 0.03, (0.03, PORT_Y, -0.012), mat="brass", bevel=0.003, verts=6, parent=root)
    shapes.tube("gas_stub", [(0.03, PORT_Y, -0.02), (0.03, PORT_Y, -0.09)], 0.011, mat="brass", parent=root)
    shapes.box("gas_valve", (0.03, 0.03, 0.03), (0.03, PORT_Y, -0.05), mat="brass", bevel=0.004, parent=root)
    shapes.box("gas_lever", (0.012, 0.055, 0.008), (0.03, PORT_Y - 0.035, -0.05), mat="gas_yellow", bevel=0.003, parent=root)
    # condensate trap and drain
    shapes.cylinder("condensate_trap", 0.022, 0.07, (-0.04, PORT_Y + 0.03, -0.04), mat="plastic_grey", bevel=0.004, verts=24, parent=root)
    shapes.tube("condensate_drain", [(-0.04, PORT_Y + 0.03, -0.075), (-0.04, PORT_Y + 0.03, -0.12)], 0.010,
                mat="plastic_grey", parent=root)
    # wall brackets
    for i, x in enumerate((-0.14, 0.14)):
        shapes.box(f"bracket{i}", (0.06, 0.012, 0.04), (x, D / 2 + 0.006, H - 0.06), mat="steel_dark", bevel=0.002, parent=root)
    return root
