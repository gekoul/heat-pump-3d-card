"""Underfloor heating zone: a 1 × 1 m screed slab with its serpentine loop visible on top.

The `loop` mesh has UVs whose U runs along the pipe in metres, so the runtime scrolls a pulse along it.
Origin at the slab centre on the floor; supply/return leave at the back edge (+Y side faces the manifold).
"""
from kit import shapes

REQUIRED_NODES = ["ufh_panel", "slab", "loop", "port_in", "port_out"]
S = 1.0
T = 0.05


def build():
    from kit import materials
    materials.PALETTE.setdefault("screed", ((0.20, 0.21, 0.23), 0.0, 0.85, {}))
    materials.PALETTE.setdefault("pex", ((0.75, 0.20, 0.10), 0.0, 0.45, {}))
    root = shapes.root("ufh_panel")
    shapes.box("slab", (S, S, T), (0, 0, T / 2), mat="screed", bevel=0.006, parent=root)
    z = T + 0.012
    rows, margin = 7, 0.08
    pitch = (S - 2 * margin) / (rows - 1)
    xl, xr = -S / 2 + margin, S / 2 - margin
    y_back = S / 2 - 0.02
    pts = [(-0.06, y_back, z), (-0.06, S / 2 - margin, z)]
    for r in range(rows):
        y = S / 2 - margin - r * pitch
        b = xr if r % 2 == 0 else xl
        if r == 0:
            pts.append((xl, y, z))
        pts.append((b, y, z))
        if r < rows - 1:
            pts.append((b, y - pitch, z))
    end_x = pts[-1][0]
    pts += [(end_x, -S / 2 + margin - 0.04, z), (0.06, -S / 2 + margin - 0.04, z), (0.06, y_back, z)]
    shapes.tube_uv("loop", pts, 0.009, "pex", parent=root, corner=0.05)
    shapes.port("port_in", root, (-0.06, y_back, z), (0, 1, 0))
    shapes.port("port_out", root, (0.06, y_back, z), (0, 1, 0))
    return root
