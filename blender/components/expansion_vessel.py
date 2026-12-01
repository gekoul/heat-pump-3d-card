"""Wall-hung expansion vessel (scenery, 16 L class). Origin at its bottom connection."""
import bmesh

from kit import shapes

REQUIRED_NODES = ["expansion_vessel", "port_in"]
R, H = 0.14, 0.22


def build():
    from kit import materials
    materials.PALETTE.setdefault("vessel_red", ((0.55, 0.04, 0.03), 0.0, 0.32, {"coat": 0.5}))
    root = shapes.root("expansion_vessel")
    zc = 0.06 + R * 0.45 + H / 2
    shapes.cylinder("shell", R, H, (0, 0, zc), mat="vessel_red", bevel=0.004, verts=64, parent=root, cap=False)
    for tag, sgn in (("top", 1), ("bottom", -1)):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=16, radius=R)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z * sgn < -1e-4], context="VERTS")
        bmesh.ops.scale(bm, vec=(1, 1, 0.45), verts=bm.verts)
        o = shapes.mesh_from_bmesh(f"dome_{tag}", bm, root)
        o.location = (0, 0, zc + sgn * H / 2)
        shapes._finish(o, "vessel_red")
    shapes.torus("seam", R + 0.002, 0.004, (0, 0, zc), mat="vessel_red", parent=root)
    shapes.cylinder("schrader", 0.008, 0.025, (0, 0, zc + H / 2 + R * 0.45 + 0.01), mat="brass", bevel=0.002, parent=root)
    shapes.cylinder("connection", 0.016, 0.06, (0, 0, 0.03), mat="brass", bevel=0.003, verts=6, parent=root)
    shapes.box("strap", (0.03, 0.02, 0.24), (0, R + 0.01, zc), mat="steel_dark", bevel=0.003, parent=root)
    shapes.port("port_in", root, (0, 0, 0), (0, 0, -1))
    return root
