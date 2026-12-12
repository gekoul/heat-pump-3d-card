"""Low-loss header (hydraulic separator) on a floor stand. Origin on the floor at the header axis.

A vertical insulated steel tube (Ø0.14 m steel, 0.75 m tall). Source connections on -X (supply in high, return out
low), distribution connections on +X (supply out high, return in low). Air vent on top, drain cock at the bottom.
The supplies sit level with the mixing valve (0.1 + 0.8 × the 500 L buffer body), so the distribution flow runs
straight to it. Does not stretch.
"""
import math

import bmesh

from kit import shapes, tank

R_STEEL = 0.07      # Ø140 steel body
R_JACKET = 0.088    # insulation shell (dark, like the tank foam skirts)
Z0, Z1 = 0.51, 1.26  # steel body bottom / top (0.75 m)
Z_SUPPLY = 1.176
Z_RETURN = 0.60
STUB = 0.06          # stub length beyond the jacket

REQUIRED_NODES = ["low_loss_header", "body", "port_src_in", "port_src_out", "port_dist_out", "port_dist_in"]
META = {"diameter": 2 * R_STEEL}


def _cap(name, root, z, sign):
    """Dished steel end cap."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=12, radius=R_STEEL)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z * sign < -1e-4], context="VERTS")
    bmesh.ops.scale(bm, vec=(1, 1, 0.35), verts=bm.verts)
    o = shapes.mesh_from_bmesh(name, bm, root)
    o.location = (0, 0, z)
    shapes._finish(o, "steel")


def _stub(root, name, sign, z, port_name):
    """Welded socket through the jacket with a union nut; sign -1 = source side (-X), +1 = distribution side (+X)."""
    r = 0.018
    tip = sign * (R_JACKET + STUB)
    shapes.tube(f"{name}_stub", [(sign * R_STEEL * 0.8, 0, z), (tip, 0, z)], r, mat="steel", parent=root)
    shapes.cylinder(f"{name}_collar", r * 1.5, 0.012, (sign * (R_JACKET + 0.004), 0, z),
                    rotation=(0, math.radians(90), 0), mat="steel_dark", bevel=0.002, verts=24, parent=root)
    shapes.cylinder(f"{name}_nut", r * 1.6, 0.016, (tip - sign * 0.014, 0, z),
                    rotation=(0, math.radians(90), 0), mat="brass", bevel=0.002, verts=6, parent=root)
    shapes.port(port_name, root, (tip, 0, z), (sign, 0, 0))


def build():
    tank.palette()
    from kit import materials
    materials.PALETTE["insulation"] = ((0.02, 0.021, 0.024), 0.0, 0.80, {})
    root = shapes.root("low_loss_header")

    # steel body, dished ends, insulation shell over the middle with steel bands
    zc = (Z0 + Z1) / 2
    shapes.cylinder("body", R_STEEL, Z1 - Z0, (0, 0, zc), mat="steel", bevel=0.003, verts=40, parent=root, cap=False)
    _cap("cap_top", root, Z1, 1)
    _cap("cap_bottom", root, Z0, -1)
    j0, j1 = Z0 + 0.03, Z1 - 0.03
    shapes.cylinder("jacket", R_JACKET, j1 - j0, (0, 0, (j0 + j1) / 2), mat="insulation", bevel=0.006, verts=48, parent=root)
    for z in (j0 + 0.02, j1 - 0.02, zc):
        shapes.cylinder(f"band_{int(z * 1000)}", R_JACKET + 0.003, 0.014, (0, 0, z), mat="steel", bevel=0.002, verts=48, parent=root)

    # four connections: supplies high, returns low
    _stub(root, "src_in", -1, Z_SUPPLY, "port_src_in")
    _stub(root, "src_out", -1, Z_RETURN, "port_src_out")
    _stub(root, "dist_out", +1, Z_SUPPLY, "port_dist_out")
    _stub(root, "dist_in", +1, Z_RETURN, "port_dist_in")

    # automatic air vent on top
    zt = Z1 + R_STEEL * 0.35
    shapes.cylinder("vent_socket", 0.012, 0.02, (0, 0, zt + 0.006), mat="brass", bevel=0.002, verts=6, parent=root)
    shapes.cylinder("air_vent", 0.019, 0.05, (0, 0, zt + 0.04), mat="brass", bevel=0.003, verts=24, parent=root)
    shapes.cylinder("vent_cap", 0.012, 0.012, (0, 0, zt + 0.071), mat="dark", bevel=0.002, verts=16, parent=root)

    # drain cock at the bottom with a lever
    zb = Z0 - R_STEEL * 0.35
    shapes.cylinder("drain_socket", 0.012, 0.03, (0, 0, zb - 0.012), mat="brass", bevel=0.002, verts=6, parent=root)
    shapes.cylinder("drain_body", 0.014, 0.03, (0, 0, zb - 0.04), mat="brass", bevel=0.002, verts=20, parent=root)
    shapes.cylinder("drain_hose", 0.008, 0.035, (0, -0.02, zb - 0.045), rotation=(math.radians(90), 0, 0),
                    mat="brass", bevel=0.001, verts=12, parent=root)
    shapes.box("drain_lever", (0.05, 0.008, 0.006), (0.022, 0, zb - 0.03), mat="vessel_lever", bevel=0.002, parent=root)

    # floor stand: base plate, a post behind the header (+Y, towards the wall), two clamps
    shapes.box("stand_plate", (0.34, 0.30, 0.014), (0, 0.03, 0.007), mat="steel_dark", bevel=0.003, parent=root)
    post_y = R_JACKET + 0.035
    shapes.box("stand_post", (0.07, 0.03, Z1 - 0.05), (0, post_y, 0.014 + (Z1 - 0.05) / 2), mat="steel_dark", bevel=0.004, parent=root)
    for z in (Z0 + 0.20, Z1 - 0.20):
        shapes.torus(f"clamp_{int(z * 1000)}", R_JACKET + 0.006, 0.006, (0, 0, z), mat="steel_dark", parent=root, seg=40, rseg=8)
        shapes.box(f"clamp_arm_{int(z * 1000)}", (0.02, post_y - R_JACKET, 0.014), (0, (R_JACKET + post_y) / 2, z),
                   mat="steel_dark", bevel=0.002, parent=root)
    for x in (-0.14, 0.14):
        for y in (-0.09, 0.15):
            shapes.cylinder(f"bolt_{x}_{y}", 0.01, 0.01, (x, y, 0.019), mat="steel", bevel=0.001, verts=6, parent=root)
    return root


def _palette():
    from kit import materials
    materials.PALETTE.setdefault("vessel_lever", ((0.55, 0.04, 0.03), 0.0, 0.40, {"coat": 0.3}))


_palette()
