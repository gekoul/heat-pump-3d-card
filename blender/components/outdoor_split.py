"""Outdoor unit, split air-to-water heat pump (~14-16 kW, two stacked fans). No brand marks.

Shared body (casing, fans, coil, service section) lives in kit/outdoor.py; this file adds the refrigerant valves.
Fan nodes: `fan` (top), `fan_2` (bottom).
"""
import math

from kit import outdoor, shapes
from kit.outdoor import W, Z0

REQUIRED_NODES = ["outdoor_split", "fan", "fan_2", "led_status", "port_ref_gas", "port_ref_liquid"]


def build():
    root = shapes.root("outdoor_split")
    outdoor.build_body(root)

    # --- right side: service valves and refrigerant stubs ------------------------------------
    rx = W / 2
    valves = (("liquid", 0.012, 0.0062, Z0 + 0.14), ("gas", 0.016, 0.0095, Z0 + 0.22))
    for kind, body_r, pipe_r, z in valves:
        y = -0.09
        shapes.box(f"valve_{kind}_body", (0.05, 0.034, 0.034), (rx + 0.03, y, z), mat="brass", bevel=0.004, parent=root)
        shapes.cylinder(f"valve_{kind}_cap", body_r, 0.03, (rx + 0.03, y, z + 0.03), mat="brass", bevel=0.003, parent=root)
        shapes.cylinder(f"valve_{kind}_nut", body_r * 1.15, 0.016, (rx + 0.064, y, z), rotation=(0, math.radians(90), 0),
                        mat="brass", bevel=0.002, verts=6, parent=root)
        shapes.tube(f"ref_{kind}_stub", [(rx + 0.07, y, z), (rx + 0.13, y, z)], pipe_r, mat="copper", parent=root)
        shapes.port(f"port_ref_{kind}", root, (rx + 0.13, y, z), (1, 0, 0))
    return root
