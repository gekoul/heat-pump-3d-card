"""Wet-rotor circulator on a vertical leg: water in from below, out at the top; motor faces front (-Y).

Origin at the volute centre. `impeller` is a visible rotor badge on the front of the head; it spins
about the Blender Y axis (glTF local Z).
"""
import math

from kit import shapes

REQUIRED_NODES = ["circulator", "impeller", "led_ring", "port_in", "port_out"]


def build():
    from kit import materials
    materials.PALETTE.setdefault("cast_iron", ((0.09, 0.10, 0.11), 0.6, 0.55, {}))
    root = shapes.root("circulator")
    shapes.cylinder("volute", 0.05, 0.09, (0, 0, 0), rotation=(math.radians(90), 0, 0), mat="cast_iron", bevel=0.008, parent=root)
    shapes.cylinder("inlet", 0.024, 0.075, (0, 0, -0.07), mat="cast_iron", bevel=0.004, parent=root)
    shapes.cylinder("outlet", 0.024, 0.075, (0, 0, 0.07), mat="cast_iron", bevel=0.004, parent=root)
    for tag, z in (("in", -0.11), ("out", 0.11)):
        shapes.cylinder(f"union_{tag}", 0.032, 0.028, (0, 0, z), mat="brass", bevel=0.003, verts=6, parent=root)
    shapes.cylinder("motor", 0.058, 0.10, (0, -0.095, 0), rotation=(math.radians(90), 0, 0), mat="pump_green", bevel=0.01, parent=root)
    for i in range(8):
        a = math.radians(i * 45)
        shapes.box(f"rib{i}", (0.006, 0.08, 0.006), (math.cos(a) * 0.06, -0.095, math.sin(a) * 0.06), mat="pump_green", bevel=0.002, parent=root)
    shapes.box("head", (0.095, 0.04, 0.095), (0, -0.165, 0), mat="dark", bevel=0.014, segments=4, parent=root)
    shapes.torus("led_ring", 0.03, 0.003, (0, -0.186, 0.005), rotation=(math.radians(90), 0, 0), mat="led_green", parent=root, seg=48, rseg=6)
    imp = shapes.group("impeller", root, (0, -0.187, 0.005))
    for k in range(3):
        a = k * 2 * math.pi / 3
        shapes.box(f"impeller_vane{k}", (0.004, 0.002, 0.022), (math.sin(a) * 0.011, 0, math.cos(a) * 0.011), mat="led_green", bevel=0, parent=imp).rotation_euler = (0, -a, 0)
    shapes.box("display", (0.05, 0.002, 0.016), (0, -0.186, -0.03), mat="screen", bevel=0.001, parent=root)
    shapes.box("button", (0.014, 0.004, 0.008), (0.03, -0.186, -0.03), mat="steel", bevel=0.001, parent=root)
    shapes.port("port_in", root, (0, 0, -0.125), (0, 0, -1))
    shapes.port("port_out", root, (0, 0, 0.125), (0, 0, 1))
    return root
