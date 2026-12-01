"""4-way motorised mixing valve (brass body, round actuator facing front).

Ports: in (-X), a (+X), b (down), c (up). Origin at the body centre.
"""
import math

from kit import shapes

REQUIRED_NODES = ["mixing_valve", "actuator", "led_status", "port_in", "port_a", "port_b", "port_c"]


def build():
    from kit import materials
    materials.PALETTE.setdefault("casing_light", ((0.82, 0.83, 0.84), 0.0, 0.40, {"coat": 0.2}))
    root = shapes.root("mixing_valve")
    shapes.box("body", (0.085, 0.07, 0.085), (0, 0, 0), mat="brass", bevel=0.010, segments=3, parent=root)
    for tag, loc, rot in (("in", (-0.055, 0, 0), (0, math.radians(90), 0)), ("a", (0.055, 0, 0), (0, math.radians(90), 0)),
                          ("b", (0, 0, -0.055), (0, 0, 0)), ("c", (0, 0, 0.055), (0, 0, 0))):
        shapes.cylinder(f"nut_{tag}", 0.026, 0.024, loc, rotation=rot, mat="brass", bevel=0.002, verts=6, parent=root)
    act = shapes.group("actuator", root, (0, -0.06, 0))
    shapes.cylinder("motor", 0.045, 0.06, (0, 0, 0), rotation=(math.radians(90), 0, 0), mat="casing_light", bevel=0.008, parent=act)
    shapes.cylinder("knob", 0.03, 0.02, (0, -0.038, 0), rotation=(math.radians(90), 0, 0), mat="dark", bevel=0.004, parent=act)
    shapes.box("knob_mark", (0.004, 0.002, 0.022), (0, -0.0485, 0.008), mat="led_amber", bevel=0, parent=act)
    for i in range(11):
        a = math.radians(-75 + i * 15)
        shapes.box(f"scale{i}", (0.0015, 0.001, 0.006), (math.sin(a) * 0.041, -0.031, math.cos(a) * 0.041), mat="dark", bevel=0, parent=act)
    shapes.cylinder("led_status", 0.004, 0.004, (0.032, -0.031, -0.026), rotation=(math.radians(90), 0, 0), mat="led_green", bevel=0, parent=act)
    shapes.port("port_in", root, (-0.07, 0, 0), (-1, 0, 0))
    shapes.port("port_a", root, (0.07, 0, 0), (1, 0, 0))
    shapes.port("port_b", root, (0, 0, -0.07), (0, 0, -1))
    shapes.port("port_c", root, (0, 0, 0.07), (0, 0, 1))
    return root
