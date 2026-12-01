"""Motorised 3-way diverting valve. In from -X; A (heating/buffer) out +X; B (DHW) out down.

Origin at the valve body centre.
"""
import math

from kit import shapes

REQUIRED_NODES = ["diverter_3way", "actuator", "led_status", "port_in", "port_a", "port_b"]
R = 0.016   # DN25 pipe radius


def build():
    root = shapes.root("diverter_3way")
    shapes.cylinder("body_x", 0.032, 0.12, rotation=(0, math.radians(90), 0), mat="brass", bevel=0.004, parent=root)
    shapes.cylinder("body_z", 0.030, 0.07, (0, 0, -0.035), mat="brass", bevel=0.004, parent=root)
    shapes.cylinder("bonnet", 0.026, 0.035, (0, 0, 0.045), mat="brass", bevel=0.003, verts=6, parent=root)
    for tag, loc, rot in (("in", (-0.07, 0, 0), (0, math.radians(90), 0)), ("a", (0.07, 0, 0), (0, math.radians(90), 0)),
                          ("b", (0, 0, -0.075), (0, 0, 0))):
        shapes.cylinder(f"nut_{tag}", 0.028, 0.022, loc, rotation=rot, mat="brass", bevel=0.002, verts=6, parent=root)
    act = shapes.group("actuator", root, (0, 0, 0.12))
    shapes.box("actuator_body", (0.11, 0.09, 0.095), (0, 0, 0), mat="casing_light", bevel=0.012, segments=4, parent=act)
    shapes.box("actuator_lid", (0.112, 0.092, 0.012), (0, 0, 0.044), mat="dark", bevel=0.004, parent=act)
    shapes.cylinder("position_window", 0.018, 0.004, (0, -0.046, 0.005), rotation=(math.radians(90), 0, 0), mat="screen", bevel=0, parent=act)
    shapes.box("position_pointer", (0.004, 0.002, 0.016), (0, -0.0485, 0.005), mat="led_amber", bevel=0, parent=act)
    shapes.cylinder("led_status", 0.005, 0.004, (0.035, -0.046, 0.025), rotation=(math.radians(90), 0, 0), mat="led_green", bevel=0, parent=act)
    shapes.cylinder("cable_gland", 0.009, 0.02, (0.06, 0, 0.0), rotation=(0, math.radians(90), 0), mat="dark", bevel=0.002, parent=act)
    shapes.port("port_in", root, (-0.085, 0, 0), (-1, 0, 0))
    shapes.port("port_a", root, (0.085, 0, 0), (1, 0, 0))
    shapes.port("port_b", root, (0, 0, -0.09), (0, 0, -1))
    return root


def _palette():
    from kit import materials
    materials.PALETTE.setdefault("casing_light", ((0.82, 0.83, 0.84), 0.0, 0.40, {"coat": 0.2}))


_palette()
