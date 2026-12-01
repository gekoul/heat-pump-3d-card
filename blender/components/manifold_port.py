"""One underfloor manifold module, 0.10 m along X (from x=0 to x=0.10): flow bar (upper) with a flow meter,
return bar (lower) with a zone actuator. The loop leaves both bars forward (-Y) and turns down to the floor.

Origin at the return bar axis, x=0. The runtime repeats this module once per zone.
"""
import math

from kit import shapes

REQUIRED_NODES = ["manifold_port", "actuator_led", "flowmeter", "port_zone_flow", "port_zone_return"]
L = 0.10
Z_FLOW = 0.20
BAR_R = 0.019


def build():
    from kit import materials
    materials.PALETTE.setdefault("casing_light", ((0.82, 0.83, 0.84), 0.0, 0.40, {"coat": 0.2}))
    materials.PALETTE.setdefault("flowmeter_glass", ((0.85, 0.92, 1.0), 0.0, 0.05, {"transmission": 1.0, "alpha": 0.35}))
    root = shapes.root("manifold_port")
    cx = L / 2
    # Flow and return outlets are offset along the bar so the two drops of each loop stay visibly apart
    # (flow collector = upper bar, return collector = lower bar — George's review 2026-12-01).
    OUT_X = {"flow": cx - 0.026, "return": cx + 0.026}
    for tag, z in (("flow", Z_FLOW), ("return", 0.0)):
        ox = OUT_X[tag]
        shapes.cylinder(f"bar_{tag}", BAR_R, L, (cx, 0, z), rotation=(0, math.radians(90), 0), mat="brass", bevel=0, parent=root, cap=False)
        shapes.cylinder(f"tee_{tag}", BAR_R * 0.8, 0.05, (ox, -0.035, z), rotation=(math.radians(90), 0, 0), mat="brass", bevel=0.002, parent=root)
        shapes.cylinder(f"euroconus_{tag}", 0.016, 0.022, (ox, -0.07, z), rotation=(math.radians(90), 0, 0), mat="brass", bevel=0.002, verts=6, parent=root)
        shapes.tube(f"elbow_{tag}", [(ox, -0.08, z), (ox, -0.11, z), (ox, -0.11, z - 0.08)], 0.009, mat="pex", parent=root, corner=0.03)
    # flow meter on top of the flow bar
    fm = shapes.group("flowmeter", root, (cx, 0, Z_FLOW + BAR_R))
    shapes.cylinder("flowmeter_body", 0.012, 0.07, (0, 0, 0.035), mat="flowmeter_glass", bevel=0, parent=fm)
    shapes.cylinder("flowmeter_float", 0.007, 0.012, (0, 0, 0.03), mat="led_amber", bevel=0, parent=fm)
    shapes.cylinder("flowmeter_cap", 0.014, 0.014, (0, 0, 0.075), mat="dark", bevel=0.003, parent=fm)
    # thermo-electric actuator on the return bar (top)
    shapes.cylinder("actuator", 0.019, 0.05, (cx, 0, BAR_R + 0.025), mat="casing_light", bevel=0.006, parent=root)
    shapes.cylinder("actuator_led", 0.004, 0.003, (cx, -0.019, BAR_R + 0.04), rotation=(math.radians(90), 0, 0), mat="led_green", bevel=0, parent=root)
    shapes.port("port_zone_flow", root, (OUT_X["flow"], -0.11, Z_FLOW - 0.08), (0, 0, -1))
    shapes.port("port_zone_return", root, (OUT_X["return"], -0.11, -0.08), (0, 0, -1))
    return root


def _palette():
    from kit import materials
    materials.PALETTE.setdefault("pex", ((0.75, 0.20, 0.10), 0.0, 0.45, {}))


_palette()
