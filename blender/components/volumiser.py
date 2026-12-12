"""Inline volumiser (~50 L insulated buffer vessel) on short legs. Origin on the floor at the vessel axis.

Heating return enters high on the left (-X) and leaves low on the right (+X). Does not stretch.
"""
import math

import bmesh

from kit import shapes, tank

R_OUT = 0.18  # Ø360 incl. insulation
LEG_H = 0.08
H_BODY = 0.52
Z0 = LEG_H
Z1 = LEG_H + H_BODY
Z_MID = (Z0 + Z1) / 2
JACKET = 0.005

REQUIRED_NODES = ["volumiser", "body", "port_in", "port_out"]
META = {"litres": 50}


def _dome(name, root, r, z, sign, mat="jacket", squash=0.28):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=16, radius=r)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z * sign < -1e-4], context="VERTS")
    bmesh.ops.scale(bm, vec=(1, 1, squash), verts=bm.verts)
    o = shapes.mesh_from_bmesh(name, bm, root)
    o.location = (0, 0, z)
    shapes._finish(o, mat)
    return o


def _stub(root, name, sign, z, port_name):
    """Threaded tapping with a union nut on one side; sign -1 = left (-X), +1 = right (+X)."""
    r = 0.016
    base = (sign * R_OUT, 0, z)
    tip = (sign * (R_OUT + 0.075), 0, z)
    shapes.cylinder(f"{name}_boss", r * 1.8, 0.02, (sign * (R_OUT + 0.008), 0, z),
                    rotation=(0, math.radians(90), 0), mat="brass", bevel=0.003, verts=6, parent=root)
    shapes.tube(f"{name}_stub", [base, tip], r, mat="brass", parent=root)
    shapes.cylinder(f"{name}_nut", r * 1.6, 0.016, (sign * (R_OUT + 0.062), 0, z),
                    rotation=(0, math.radians(90), 0), mat="brass", bevel=0.002, verts=6, parent=root)
    shapes.port(port_name, root, tip, (sign, 0, 0))


def build():
    tank.palette()
    root = shapes.root("volumiser")

    r_foam_out = R_OUT - JACKET
    shapes.cylinder("body", R_OUT, H_BODY, (0, 0, Z_MID), mat="jacket", bevel=0.01, verts=64, parent=root, cap=False)
    shapes.cylinder("body_foam", r_foam_out - 0.002, H_BODY - 0.01, (0, 0, Z_MID), mat="pu_foam", bevel=0, verts=48, parent=root)
    _dome("top_dome", root, R_OUT, Z1, 1)
    _dome("bottom_dome", root, R_OUT * 0.96, Z0, -1)

    # steel top rim and bottom ring, two light bands on the jacket
    shapes.cylinder("top_rim", R_OUT + 0.003, 0.016, (0, 0, Z1 + 0.002), mat="steel", bevel=0.004, verts=64, parent=root)
    shapes.cylinder("bottom_ring", R_OUT * 0.97, 0.016, (0, 0, Z0 - 0.002), mat="steel", bevel=0.004, verts=64, parent=root)
    for k in (0.2, 0.8):
        shapes.cylinder(f"band_{int(k * 100)}", R_OUT + 0.003, 0.02, (0, 0, Z0 + H_BODY * k), mat="steel", bevel=0.003, verts=64, parent=root)

    # four short legs on a dark base ring
    shapes.cylinder("plinth", R_OUT * 0.9, 0.02, (0, 0, LEG_H - 0.04), mat="dark", bevel=0.005, verts=48, parent=root)
    for a in (45, 135, 225, 315):
        x, y = math.cos(math.radians(a)) * R_OUT * 0.68, math.sin(math.radians(a)) * R_OUT * 0.68
        shapes.cylinder(f"leg_{a}", 0.014, LEG_H - 0.03, (x, y, (LEG_H - 0.03) / 2 + 0.012), mat="steel_dark", bevel=0.003, verts=16, parent=root)
        shapes.cylinder(f"foot_{a}", 0.026, 0.012, (x, y, 0.006), mat="rubber", bevel=0.003, verts=20, parent=root)

    # ports: inlet high on the left, outlet low on the right
    _stub(root, "in", -1, Z0 + H_BODY * 0.80, "port_in")
    _stub(root, "out", +1, Z0 + H_BODY * 0.20, "port_out")

    # drain cock low on the front
    shapes.cylinder("drain", 0.011, 0.04, (0, -(R_OUT + 0.016), Z0 + 0.05),
                    rotation=(math.radians(90), 0, 0), mat="brass", bevel=0.002, verts=12, parent=root)

    # small air vent on top
    z_top = Z1 + R_OUT * 0.28
    shapes.cylinder("vent_base", 0.014, 0.02, (0, 0, z_top + 0.008), mat="brass", bevel=0.002, verts=6, parent=root)
    shapes.cylinder("air_vent", 0.011, 0.03, (0, 0, z_top + 0.03), mat="brass", bevel=0.002, verts=12, parent=root)
    shapes.cylinder("vent_cap", 0.015, 0.008, (0, 0, z_top + 0.048), mat="dark", bevel=0.002, verts=12, parent=root)
    return root
