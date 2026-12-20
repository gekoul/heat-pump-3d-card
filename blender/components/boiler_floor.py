"""Floor-standing oil / pellet boiler (25 kW class) with a pellet hopper beside it. No brand marks.

Origin at the bottom-centre of the cabinet, back towards the wall (+Y); the front faces -Y. A steel flue rises from
the top-back (`flue_top` marks its outlet, where the runtime puts the heat shimmer). The front door carries the
`sight_window` (a UV plane: the runtime gives it the flame material) and, on the fascia above, the `display` (same
256x96 aspect as the wall boiler's). The hopper stands on the -X side with a level window; `hopper_level` is the
pellet column inside it, origin at its bottom and full at scale 1 (the runtime scales it vertically). `hopper`,
`feed_tube` and `hopper_level` stay separate so the runtime can hide them on an oil boiler. The water ports leave
the top (flow, pointing up) and the right side (return, pointing +X) where the scene's runs meet them.
"""
import math

from kit import shapes

REQUIRED_NODES = ["boiler_floor", "display", "led_status", "sight_window", "flue_top", "hopper", "feed_tube",
                  "hopper_level", "port_flow_out", "port_return_in"]

W, D, H = 0.55, 0.60, 0.85
FRONT = -D / 2
BACK = D / 2
PLINTH = 0.05
# Hopper beside the cabinet (-X), a hand's gap away.
HW, HD, HH = 0.40, 0.45, 1.00
HX = -(W / 2 + 0.10 + HW / 2)
HY = FRONT + HD / 2 + 0.03
WIN_Z0, WIN_H = 0.18, 0.70


def build():
    from kit import materials
    materials.PALETTE.setdefault("casing", ((0.70, 0.71, 0.70), 0.0, 0.38, {"coat": 0.25}))
    materials.PALETTE.setdefault("pellet", ((0.52, 0.37, 0.20), 0.0, 0.85, {}))

    root = shapes.root("boiler_floor")
    # cabinet: dark plinth, casing, top lip, front door with seams and a hinge side
    shapes.box("plinth", (W - 0.03, D - 0.03, PLINTH), (0, 0, PLINTH / 2), mat="dark", bevel=0.004, parent=root)
    shapes.box("casing", (W, D, H - PLINTH), (0, 0, PLINTH + (H - PLINTH) / 2), mat="casing", bevel=0.012, segments=4,
               parent=root)
    shapes.box("top_cover", (W + 0.012, D + 0.012, 0.024), (0, 0, H - 0.004), mat="casing", bevel=0.008, parent=root)
    shapes.box("door", (W - 0.05, 0.010, 0.56), (0, FRONT - 0.003, PLINTH + 0.03 + 0.28), mat="casing", bevel=0.006,
               parent=root)
    for i, x in enumerate((-(W - 0.05) / 2, (W - 0.05) / 2)):
        shapes.box(f"door_seam{i}", (0.004, 0.004, 0.56), (x, FRONT - 0.002, PLINTH + 0.31), mat="dark", bevel=0,
                   parent=root)
    shapes.box("door_seam_top", (W - 0.05, 0.004, 0.004), (0, FRONT - 0.002, PLINTH + 0.59), mat="dark", bevel=0,
               parent=root)
    shapes.box("door_handle", (0.016, 0.022, 0.12), (W / 2 - 0.06, FRONT - 0.016, PLINTH + 0.36), mat="steel_dark",
               bevel=0.004, parent=root)

    # sight window in the lower half of the door: steel bezel, dark glass plane (the runtime draws the flame on it)
    sz = PLINTH + 0.22
    shapes.box("sight_bezel", (0.19, 0.008, 0.15), (0, FRONT - 0.010, sz), mat="steel_dark", bevel=0.004, parent=root)
    shapes.plane_uv("sight_window", (0.16, 0.12), (0, FRONT - 0.0145, sz), (math.radians(90), 0, 0), "screen",
                    parent=root)

    # control fascia above the door: display window, keys, status LED, thermometer/pressure gauge
    fz = H - 0.13
    shapes.box("fascia", (W - 0.04, 0.02, 0.15), (0, FRONT - 0.004, fz), mat="panel_grey", bevel=0.006, parent=root)
    shapes.box("display_bezel", (0.15, 0.008, 0.062), (-0.10, FRONT - 0.014, fz), mat="dark", bevel=0.005, parent=root)
    shapes.plane_uv("display", (0.128, 0.048), (-0.10, FRONT - 0.0185, fz), (math.radians(90), 0, 0), "screen",
                    parent=root)
    for i, x in enumerate((0.03, 0.06, 0.09)):
        shapes.cylinder(f"key{i}", 0.009, 0.006, (x, FRONT - 0.016, fz - 0.02), rotation=(math.radians(90), 0, 0),
                        mat="steel", bevel=0.002, verts=20, parent=root)
    shapes.cylinder("led_status", 0.005, 0.006, (0.12, FRONT - 0.016, fz - 0.02), rotation=(math.radians(90), 0, 0),
                    mat="led_green", bevel=0.001, verts=20, parent=root)
    shapes.cylinder("gauge_ring", 0.024, 0.008, (0.19, FRONT - 0.016, fz + 0.01), rotation=(math.radians(90), 0, 0),
                    mat="steel", bevel=0.002, parent=root)
    shapes.cylinder("gauge_face", 0.019, 0.003, (0.19, FRONT - 0.020, fz + 0.01), rotation=(math.radians(90), 0, 0),
                    mat="enamel", bevel=0, parent=root)
    shapes.box("gauge_needle", (0.0015, 0.0015, 0.016), (0.19, FRONT - 0.0222, fz + 0.015), mat="led_amber", bevel=0,
               parent=root)

    # rating plate and side louvres (right side, away from the hopper)
    shapes.box("rating_plate", (0.003, 0.11, 0.06), (W / 2 + 0.001, -0.08, 0.30), mat="panel_grey", bevel=0.002,
               parent=root)
    for i in range(5):
        shapes.box(f"louvre{i}", (0.006, 0.16, 0.008), (W / 2 + 0.001, 0.10, H - 0.12 - i * 0.024), mat="dark",
                   bevel=0.002, parent=root)

    # steel flue: collar on the top-back, single-wall pipe rising, a cleaning cap and the outlet marker
    fy = BACK - 0.11
    shapes.cylinder("flue_collar", 0.085, 0.05, (0, fy, H + 0.02), mat="steel_dark", bevel=0.006, verts=40, parent=root)
    shapes.tube("flue_pipe", [(0, fy, H + 0.04), (0, fy, H + 0.48)], 0.065, mat="steel", parent=root, resolution=28)
    shapes.cylinder("flue_band", 0.070, 0.025, (0, fy, H + 0.20), mat="steel_dark", bevel=0.003, verts=40, parent=root)
    top = shapes.group("flue_top", root, (0, fy, H + 0.48))
    top.empty_display_size = 0.05

    # water connections (scene/layout-t1.ts FLOOR_BOILER): the flow leaves the top near the back, pointing up, into the
    # hydro unit's flow run; the return enters the right side low, level with the return run along the wall
    shapes.cylinder("flow_out_union", 0.024, 0.03, (0.20, 0.24, H + 0.012), mat="brass", bevel=0.003, verts=6, parent=root)
    shapes.tube("flow_out_stub", [(0.20, 0.24, H), (0.20, 0.24, H + 0.04)], 0.014, mat="brass", parent=root)
    shapes.port("port_flow_out", root, (0.20, 0.24, H + 0.04), (0, 0, 1))
    shapes.cylinder("return_in_union", 0.024, 0.03, (W / 2 + 0.012, 0.11, 0.20), rotation=(0, math.radians(90), 0),
                    mat="brass", bevel=0.003, verts=6, parent=root)
    shapes.tube("return_in_stub", [(W / 2, 0.11, 0.20), (W / 2 + 0.05, 0.11, 0.20)], 0.014, mat="brass", parent=root)
    shapes.port("port_return_in", root, (W / 2 + 0.05, 0.11, 0.20), (1, 0, 0))
    # oil / gas supply line on the back
    shapes.tube("fuel_line", [(0.02, BACK, 0.22), (0.02, BACK + 0.05, 0.22), (0.02, BACK + 0.05, 0.06)], 0.006,
                mat="copper", parent=root, corner=0.02)
    shapes.box("fuel_valve", (0.026, 0.026, 0.026), (0.02, BACK + 0.05, 0.12), mat="brass", bevel=0.004, parent=root)

    # pellet hopper: casing body with a hinged lid and a level window on its front
    hopper = shapes.group("hopper", root)
    shapes.box("hopper_body", (HW, HD, HH - 0.03), (HX, HY, (HH - 0.03) / 2), mat="casing", bevel=0.012, segments=4,
               parent=hopper)
    shapes.box("hopper_lid", (HW + 0.012, HD + 0.012, 0.03), (HX, HY, HH - 0.015), mat="casing", bevel=0.008,
               parent=hopper)
    shapes.box("hopper_lid_handle", (0.12, 0.02, 0.014), (HX, HY - HD / 2 + 0.03, HH + 0.007), mat="steel_dark",
               bevel=0.004, parent=hopper)
    wfront = HY - HD / 2
    shapes.box("hopper_window_frame", (0.09, 0.008, WIN_H + 0.03), (HX, wfront - 0.002, WIN_Z0 + WIN_H / 2),
               mat="steel_dark", bevel=0.003, parent=hopper)
    shapes.box("hopper_window_recess", (0.06, 0.004, WIN_H), (HX, wfront - 0.004, WIN_Z0 + WIN_H / 2), mat="dark",
               bevel=0, parent=hopper)
    shapes.box("hopper_window_glass", (0.06, 0.003, WIN_H), (HX, wfront - 0.012, WIN_Z0 + WIN_H / 2), mat="glass",
               bevel=0, parent=hopper)
    # the pellet column behind the glass: an empty at its bottom (the runtime scales it vertically, full at scale 1)
    # holding the column; the mesh itself is re-based by compression, so it cannot be the pivot
    lvl = shapes.group("hopper_level", hopper, (HX, wfront - 0.008, WIN_Z0))
    shapes.box("hopper_level_fill", (0.056, 0.004, WIN_H), (0, 0, WIN_H / 2), mat="pellet", bevel=0, parent=lvl)

    # auger feed: a tube from the hopper's base rising into the cabinet's side, with its motor at the hopper end
    feed = shapes.group("feed_tube", root)
    x0, x1 = HX + HW / 2 - 0.02, -W / 2 + 0.01
    shapes.tube("auger", [(x0 - 0.04, HY, 0.12), (x0 + 0.03, HY, 0.20), (x1, HY, 0.34)], 0.035, mat="steel",
                parent=feed, resolution=20, corner=0.04)
    shapes.box("auger_motor", (0.10, 0.09, 0.09), (x0 - 0.06, HY - 0.08, 0.12), mat="pump_green", bevel=0.008,
               parent=feed)
    return root
