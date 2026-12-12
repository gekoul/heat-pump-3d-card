"""Outdoor unit, monobloc air-to-water heat pump (~14-16 kW, two stacked fans). No brand marks.

Same casing and fans as the split unit (kit/outdoor.py); the right side carries two insulated water pipes with
brass isolation valves instead of refrigerant valves. `port_flow_out` sits above `port_return_in`, both point +X.
Fan nodes: `fan` (top), `fan_2` (bottom).
"""
import math

from kit import outdoor, shapes
from kit.outdoor import W, Z0

REQUIRED_NODES = ["outdoor_monobloc", "fan", "fan_2", "led_status", "port_flow_out", "port_return_in"]

FOAM_R = 0.025        # insulated pipe, ~D50
PIPE_Y = -0.09


def _water_pipe(root, name, z, port_name):
    rx = W / 2
    x = lambda d: rx + d  # noqa: E731
    X90 = (0, math.radians(90), 0)
    # black foam sleeve out of the cover, with a cut end and a brass union behind the valve
    shapes.cylinder(f"{name}_foam", FOAM_R, 0.11, (x(0.055), PIPE_Y, z), rotation=X90, mat="foam_black", bevel=0.004, verts=24, parent=root)
    shapes.cylinder(f"{name}_foam_end", FOAM_R * 1.03, 0.008, (x(0.112), PIPE_Y, z), rotation=X90, mat="foam_black", bevel=0.002, verts=24, parent=root)
    shapes.tube(f"{name}_core", [(x(0.11), PIPE_Y, z), (x(0.25), PIPE_Y, z)], 0.014, mat="brass", parent=root)
    # isolation (ball) valve: body, hex unions either side, stem and lever handle
    shapes.cylinder(f"{name}_valve_body", 0.022, 0.05, (x(0.15), PIPE_Y, z), rotation=X90, mat="brass", bevel=0.006, verts=24, parent=root)
    for side, dx in (("a", 0.122), ("b", 0.178)):
        shapes.cylinder(f"{name}_valve_nut_{side}", 0.021, 0.014, (x(dx), PIPE_Y, z), rotation=X90, mat="brass", bevel=0.002, verts=6, parent=root)
    shapes.cylinder(f"{name}_valve_stem", 0.008, 0.03, (x(0.15), PIPE_Y, z + 0.034), mat="steel", bevel=0.002, verts=16, parent=root)
    shapes.box(f"{name}_valve_lever", (0.06, 0.012, 0.008), (x(0.15) + 0.02, PIPE_Y, z + 0.052), mat="rubber", bevel=0.002, parent=root)
    shapes.cylinder(f"{name}_union", 0.02, 0.016, (x(0.215), PIPE_Y, z), rotation=X90, mat="brass", bevel=0.002, verts=6, parent=root)
    shapes.port(port_name, root, (x(0.25), PIPE_Y, z), (1, 0, 0))


def build():
    from kit import materials
    materials.PALETTE.setdefault("foam_black", ((0.02, 0.02, 0.023), 0.0, 0.92, {}))

    root = shapes.root("outdoor_monobloc")
    outdoor.build_body(root)
    _water_pipe(root, "return", Z0 + 0.14, "port_return_in")
    _water_pipe(root, "flow", Z0 + 0.26, "port_flow_out")
    return root
