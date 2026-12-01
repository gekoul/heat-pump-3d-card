"""Wall-hung hydro unit for a split heat pump (refrigerant in, water out). No brand marks.

Origin at the bottom-centre of the casing, back against the wall (+Y). Pipes leave downwards.
Bottom connections, left to right: refrigerant liquid, refrigerant gas, water return in, water flow out.
"""
import math

from kit import shapes

REQUIRED_NODES = ["hydro_split", "display", "led_status", "port_ref_liquid", "port_ref_gas", "port_return_in", "port_flow_out"]

W, D, H = 0.52, 0.30, 0.86
FRONT = -D / 2


def build():
    from kit import materials
    materials.PALETTE.setdefault("casing", ((0.70, 0.71, 0.70), 0.0, 0.38, {"coat": 0.25}))

    root = shapes.root("hydro_split")
    shapes.box("casing", (W, D, H), (0, 0, H / 2), mat="casing", bevel=0.012, segments=4, parent=root)
    shapes.box("top_cover", (W + 0.01, D + 0.01, 0.024), (0, 0, H - 0.005), mat="casing", bevel=0.007, parent=root)
    shapes.box("bottom_plate", (W - 0.02, D - 0.02, 0.02), (0, 0, 0.006), mat="dark", bevel=0.004, parent=root)
    # front panel: inset seam around the removable cover
    shapes.box("front_panel", (W - 0.05, 0.008, H - 0.10), (0, FRONT - 0.002, H / 2 + 0.01), mat="casing", bevel=0.006, parent=root)
    for i, x in enumerate((-(W - 0.05) / 2, (W - 0.05) / 2)):
        shapes.box(f"panel_seam{i}", (0.004, 0.004, H - 0.10), (x, FRONT - 0.001, H / 2 + 0.01), mat="dark", bevel=0, parent=root)

    # controller window: dark glass with the runtime-drawn display
    shapes.box("control_bezel", (0.26, 0.010, 0.12), (0, FRONT - 0.008, H - 0.16), mat="dark", bevel=0.008, parent=root)
    shapes.plane_uv("display", (0.20, 0.075), (0, FRONT - 0.0135, H - 0.16), (math.radians(90), 0, 0), "screen", parent=root)
    for i, x in enumerate((-0.08, -0.04, 0.0, 0.04, 0.08)):
        shapes.cylinder(f"button{i}", 0.008, 0.006, (x, FRONT - 0.013, H - 0.212), rotation=(math.radians(90), 0, 0),
                        mat="steel", bevel=0.002, verts=20, parent=root)
    shapes.cylinder("led_status", 0.006, 0.006, (0.11, FRONT - 0.014, H - 0.115), rotation=(math.radians(90), 0, 0),
                    mat="led_green", bevel=0.001, verts=20, parent=root)

    # pressure gauge, lower front
    gz = 0.17
    shapes.cylinder("gauge_ring", 0.032, 0.012, (-0.13, FRONT - 0.010, gz), rotation=(math.radians(90), 0, 0),
                    mat="steel", bevel=0.003, parent=root)
    shapes.cylinder("gauge_face", 0.027, 0.004, (-0.13, FRONT - 0.016, gz), rotation=(math.radians(90), 0, 0),
                    mat="enamel", bevel=0, parent=root)
    shapes.box("gauge_needle", (0.002, 0.002, 0.022), (-0.13, FRONT - 0.0185, gz + 0.006), mat="led_amber", bevel=0, parent=root)
    # rating plate + side vent louvres
    shapes.box("rating_plate", (0.12, 0.003, 0.06), (0.11, FRONT - 0.007, 0.17), mat="panel_grey", bevel=0.002, parent=root)
    for i in range(7):
        shapes.box(f"vent{i}", (0.006, 0.16, 0.008), (W / 2 + 0.001, 0, H - 0.30 - i * 0.025), mat="dark", bevel=0.002, parent=root)

    # bottom connections
    conns = (("ref_liquid", -0.18, 0.0065, "copper"), ("ref_gas", -0.115, 0.0095, "copper"),
             ("return_in", 0.07, 0.014, "brass"), ("flow_out", 0.17, 0.014, "brass"))
    for name, x, r, mat in conns:
        y = -0.02
        shapes.cylinder(f"{name}_union", r * 1.7, 0.03, (x, y, -0.012), mat="brass", bevel=0.003, verts=6, parent=root)
        shapes.tube(f"{name}_stub", [(x, y, -0.02), (x, y, -0.10)], r, mat=mat, parent=root)
        shapes.port(f"port_{name}", root, (x, y, -0.10), (0, 0, -1))
    # wall brackets
    for i, x in enumerate((-0.18, 0.18)):
        shapes.box(f"bracket{i}", (0.06, 0.012, 0.04), (x, D / 2 + 0.006, H - 0.06), mat="steel_dark", bevel=0.002, parent=root)
    return root
