"""Manifold inlet end (x from -0.06 to 0): ball valves with thermometers on flow and return, wall bracket.
The runtime places one at the start and a mirrored copy at the far end.

Origin at the return bar axis, x=0 (where the first manifold_port begins).
"""
import math

from kit import shapes

REQUIRED_NODES = ["manifold_end", "port_flow_in", "port_return_out"]
Z_FLOW = 0.20
BAR_R = 0.019


def build():
    from kit import materials
    materials.PALETTE.setdefault("blue_handle", ((0.05, 0.25, 0.75), 0.0, 0.4, {}))
    root = shapes.root("manifold_end")
    for tag, z, handle in (("flow", Z_FLOW, "led_amber"), ("return", 0.0, "blue_handle")):
        shapes.cylinder(f"stub_{tag}", BAR_R, 0.03, (-0.015, 0, z), rotation=(0, math.radians(90), 0), mat="brass", bevel=0.002, parent=root)
        shapes.box(f"ballvalve_{tag}", (0.04, 0.04, 0.045), (-0.045, 0, z), mat="brass", bevel=0.008, parent=root)
        shapes.box(f"lever_{tag}", (0.012, 0.07, 0.008), (-0.045, -0.035, z + 0.03), mat=handle, bevel=0.003, parent=root)
        shapes.cylinder(f"thermo_{tag}", 0.022, 0.012, (-0.045, -0.03, z - 0.035), rotation=(math.radians(90), 0, 0), mat="steel", bevel=0.002, parent=root)
        shapes.cylinder(f"thermo_face_{tag}", 0.018, 0.003, (-0.045, -0.037, z - 0.035), rotation=(math.radians(90), 0, 0), mat="enamel", bevel=0, parent=root)
        shapes.cylinder(f"inlet_{tag}", 0.02, 0.03, (-0.08, 0, z), rotation=(0, math.radians(90), 0), mat="brass", bevel=0.002, verts=6, parent=root)
        shapes.port(f"port_{'flow_in' if tag == 'flow' else 'return_out'}", root, (-0.095, 0, z), (-1, 0, 0))
    shapes.box("bracket", (0.012, 0.05, Z_FLOW + 0.12), (-0.02, 0.035, Z_FLOW / 2), mat="steel_dark", bevel=0.003, parent=root)
    return root
