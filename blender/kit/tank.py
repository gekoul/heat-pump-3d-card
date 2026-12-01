"""Shared cut-away tank builder (DHW cylinder, buffer).

Layout along Z (Blender units = metres):
  0 .. BASE                 plinth + bottom dome          (not stretched)
  BASE .. BASE + 1.0        `body`, the stretchable section (unit length)
  BASE + 1.0 ..             top dome and fittings          (shifted, not stretched)
The runtime scales the nodes listed in STRETCH["scale"] along the vertical axis about BASE,
and moves every other node whose origin lies above BASE by the same proportion.
Front (cut-away) faces -Y; the removed sector is 210°..330°.
"""
import math

import bmesh

from . import materials, shapes

BASE = 0.10
LENGTH = 1.0
CUT_A0, CUT_A1 = 210, 330
SCALE_NODES = ["body", "foam", "inner_wall", "shell_cut", "water", "coil", "bands"]


def palette():
    materials.PALETTE.setdefault("jacket", ((0.78, 0.79, 0.80), 0.0, 0.30, {"coat": 0.35}))
    materials.PALETTE.setdefault("pu_foam", ((0.80, 0.62, 0.22), 0.0, 0.90, {}))
    materials.PALETTE.setdefault("tank_steel", ((0.45, 0.47, 0.50), 1.0, 0.40, {}))
    materials.PALETTE.setdefault("water_preview", ((0.55, 0.70, 0.95), 0.0, 0.10, {"alpha": 0.55}))


def build_tank(root, r_out, jacket=0.006, foam=0.05):
    palette()
    r_foam_out = r_out - jacket
    r_inner = r_foam_out - foam
    z0, z1 = BASE, BASE + LENGTH
    # body = outer jacket (opaque arc); foam and inner steel wall show at the cut faces
    shapes.arc_wall("body", r_out, r_foam_out, z0, z1, CUT_A1, CUT_A0 + 360, "jacket", parent=root)
    shapes.arc_wall("foam", r_foam_out, r_inner + 0.004, z0, z1, CUT_A1, CUT_A0 + 360, "pu_foam", parent=root)
    shapes.arc_wall("inner_wall", r_inner + 0.004, r_inner, z0, z1, CUT_A1, CUT_A0 + 360, "tank_steel", parent=root)
    shapes.arc_wall("shell_cut", r_out, r_out - 0.002, z0, z1, CUT_A0, CUT_A1, "glass", parent=root)
    shapes.cylinder("water", r_inner - 0.003, LENGTH, (0, 0, (z0 + z1) / 2), mat="water_preview", bevel=0, verts=64, parent=root)

    # decorative steel bands on the jacket (kept as one node so the runtime stretches them together)
    bands = shapes.group("bands", root, (0, 0, 0))
    for k in (0.08, 0.92):
        shapes.arc_wall(f"band_{int(k * 100)}", r_out + 0.004, r_out - 0.001, z0 + LENGTH * k - 0.012, z0 + LENGTH * k + 0.012,
                        CUT_A1, CUT_A0 + 360, "steel", parent=bands)

    # plinth and bottom: dark skirt + three feet
    shapes.cylinder("plinth", r_out * 0.96, BASE - 0.02, (0, 0, 0.02 + (BASE - 0.02) / 2), mat="dark", bevel=0.006, verts=72, parent=root)
    for a in (90, 210, 330):
        x, y = math.cos(math.radians(a)) * r_out * 0.7, math.sin(math.radians(a)) * r_out * 0.7
        shapes.cylinder(f"foot_{a}", 0.03, 0.02, (x, y, 0.01), mat="rubber", bevel=0.004, verts=24, parent=root)

    # top rim + dome
    shapes.cylinder("top_rim", r_out + 0.004, 0.03, (0, 0, z1 + 0.012), mat="steel", bevel=0.006, verts=96, parent=root)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=72, v_segments=24, radius=r_out)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-4], context="VERTS")
    bmesh.ops.scale(bm, vec=(1, 1, 0.30), verts=bm.verts)
    o = shapes.mesh_from_bmesh("top_dome", bm, root)
    o.location = (0, 0, z1 + 0.025)
    shapes._finish(o, "jacket")
    return r_inner


def side_stub(root, name, angle_deg, z, r_out, pipe_r=0.014, length=0.07, mat="brass", port_name=None):
    """A threaded tapping on the tank side with a pipe stub; optional port at its tip."""
    a = math.radians(angle_deg)
    d = (math.cos(a), math.sin(a), 0)
    base = (d[0] * r_out, d[1] * r_out, z)
    tip = (d[0] * (r_out + length), d[1] * (r_out + length), z)
    shapes.cylinder(f"{name}_boss", pipe_r * 1.8, 0.02, (d[0] * (r_out + 0.008), d[1] * (r_out + 0.008), z),
                    rotation=(0, math.radians(90), a), mat="brass", bevel=0.003, verts=6, parent=root)
    shapes.tube(f"{name}_stub", [base, tip], pipe_r, mat=mat, parent=root)
    if port_name:
        shapes.port(port_name, root, tip, d)


def probe(root, name, angle_deg, z, r_out):
    """An empty marking a temperature probe on the surface (label anchor) + a small pocket cap."""
    a = math.radians(angle_deg)
    p = (math.cos(a) * (r_out + 0.012), math.sin(a) * (r_out + 0.012), z)
    shapes.cylinder(f"{name}_pocket", 0.012, 0.024, (math.cos(a) * (r_out + 0.006), math.sin(a) * (r_out + 0.006), z),
                    rotation=(0, math.radians(90), a), mat="brass", bevel=0.002, verts=16, parent=root)
    shapes.port(name, root, p, (math.cos(a), math.sin(a), 0))
