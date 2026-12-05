"""Room tile for one heating zone: a floor patch with a low cut-away wall stub along its back edge.

Origin at the centre of the patch, on the room floor. The stub stands on the back edge (+Y in Blender,
-Z in three.js); wall units (radiator, fan coil) hang on `mount`, an empty on the stub's front face whose
axes match the tile's (glTF +Z points out of the wall, towards the camera), so a unit's back-centre sits on it.
An underfloor panel lies on the floor patch instead (top of the patch at FLOOR_T).
"""
from kit import shapes

REQUIRED_NODES = ["zone_tile", "floor", "stub", "mount"]

# These mirror TILE in src/scene/layout-t1.ts — keep both in step.
TILE_W = 1.1      # TILE.w   (X)
TILE_D = 1.0      # TILE.d   (depth, front to back)
STUB_H = 0.6      # TILE.stubH
STUB_T = 0.05     # TILE.stubT

FLOOR_T = 0.02    # the patch is raised slightly so it never z-fights with the room floor
MOUNT_Z = 0.34    # centre height of a wall unit (radiator bottom ~0.09 m above the patch)


def build():
    from kit import materials
    materials.PALETTE.setdefault("floor_oak", ((0.30, 0.19, 0.10), 0.0, 0.55, {"coat": 0.15}))
    materials.PALETTE.setdefault("plaster", ((0.74, 0.73, 0.70), 0.0, 0.80, {}))
    materials.PALETTE.setdefault("wall_cut", ((0.09, 0.09, 0.09), 0.0, 0.90, {}))
    materials.PALETTE.setdefault("plank_joint", ((0.05, 0.035, 0.02), 0.0, 0.9, {}))
    materials.PALETTE.setdefault("skirting", ((0.86, 0.86, 0.84), 0.0, 0.35, {"coat": 0.3}))

    root = shapes.root("zone_tile")
    shapes.box("floor", (TILE_W, TILE_D, FLOOR_T), (0, 0, FLOOR_T / 2), mat="floor_oak", bevel=0.003, parent=root)
    # plank joints (boards run left to right, staggered butt joints)
    rows = 7
    pitch = TILE_D / rows
    for r in range(1, rows):
        y = -TILE_D / 2 + r * pitch
        shapes.box(f"joint{r}", (TILE_W - 0.004, 0.003, 0.0008), (0, y, FLOOR_T + 0.0002), mat="plank_joint", bevel=0, parent=root)
    for r, x in enumerate((-0.30, 0.15, -0.05, 0.32, -0.22, 0.05, 0.25)):
        y = -TILE_D / 2 + (r + 0.5) * pitch
        shapes.box(f"butt{r}", (0.003, pitch - 0.004, 0.0008), (x, y, FLOOR_T + 0.0002), mat="plank_joint", bevel=0, parent=root)

    # wall stub: painted plaster, darker cut faces on top and at both ends so it reads as a sectioned wall
    y_stub = TILE_D / 2 - STUB_T / 2
    shapes.box("stub", (TILE_W, STUB_T, STUB_H - FLOOR_T), (0, y_stub, FLOOR_T + (STUB_H - FLOOR_T) / 2),
               mat="plaster", bevel=0.002, parent=root)
    shapes.box("stub_cut_top", (TILE_W + 0.001, STUB_T + 0.001, 0.004), (0, y_stub, STUB_H - 0.0015), mat="wall_cut", bevel=0, parent=root)
    for i, x in enumerate((-TILE_W / 2, TILE_W / 2)):
        shapes.box(f"stub_cut_end{i}", (0.003, STUB_T + 0.001, STUB_H - FLOOR_T - 0.002),
                   (x, y_stub, FLOOR_T + (STUB_H - FLOOR_T) / 2), mat="wall_cut", bevel=0, parent=root)
    shapes.box("skirting", (TILE_W, 0.012, 0.045), (0, TILE_D / 2 - STUB_T - 0.006, FLOOR_T + 0.0225), mat="skirting", bevel=0.002, parent=root)

    # wall-unit mount point on the stub's front face; identity rotation → glTF +Z out of the wall
    shapes.group("mount", root, (0, TILE_D / 2 - STUB_T, MOUNT_Z))
    return root
