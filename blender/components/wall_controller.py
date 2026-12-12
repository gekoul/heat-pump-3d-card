"""Wall-mounted room controller for a monobloc heat pump. No brand marks.

Origin at the back-centre of the housing, back against the wall (+Y); the front faces -Y. Z is centred on the origin.
The `display` is a UV plane (same mapping and aspect as the hydro unit's) for the runtime-drawn 256x96 canvas.
"""
import math

from kit import shapes

REQUIRED_NODES = ["wall_controller", "display", "led_status"]

W, D, H = 0.16, 0.03, 0.12
FRONT = -D


def build():
    from kit import materials
    materials.PALETTE.setdefault("casing", ((0.70, 0.71, 0.70), 0.0, 0.38, {"coat": 0.25}))

    root = shapes.root("wall_controller")
    shapes.box("housing", (W, D, H), (0, -D / 2, 0), mat="casing", bevel=0.006, segments=4, parent=root)
    shapes.box("wall_plate", (W - 0.02, 0.004, H - 0.02), (0, -0.002, 0), mat="dark", bevel=0.002, parent=root)
    # bezel + glass-dark window with the display
    shapes.box("bezel", (0.14, 0.004, 0.062), (0, FRONT - 0.001, 0.017), mat="dark", bevel=0.003, parent=root)
    shapes.plane_uv("display", (0.128, 0.048), (0, FRONT - 0.0035, 0.017), (math.radians(90), 0, 0), "screen", parent=root)
    # touch keys and status LED along the bottom
    for i, x in enumerate((-0.045, -0.015, 0.015, 0.045)):
        shapes.cylinder(f"key{i}", 0.0085, 0.004, (x, FRONT - 0.001, -0.037), rotation=(math.radians(90), 0, 0),
                        mat="steel", bevel=0.0015, verts=20, parent=root)
    shapes.cylinder("led_status", 0.0035, 0.003, (0.066, FRONT - 0.001, -0.052), rotation=(math.radians(90), 0, 0),
                    mat="led_green", bevel=0.0008, verts=16, parent=root)
    # small vent slots on top edge
    for i in range(3):
        shapes.box(f"vent{i}", (0.03, 0.002, 0.003), (-0.03 + i * 0.03, FRONT - 0.0005, H / 2 - 0.008), mat="dark", bevel=0, parent=root)
    return root
