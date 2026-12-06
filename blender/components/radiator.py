"""Steel panel radiator, type 22 (two water panels, convector fins between them), 800 × 500 mm. No brand marks.

Origin at the back-centre (wall plane, half height) so it hangs on zone_tile's `mount`; the radiator stands
off the wall on two brackets and faces -Y (three.js +Z). Flow enters top-left through a thermostatic valve,
return leaves bottom-right through a lockshield valve; both tails turn down to the floor (port +Z → -Z).

`panel` is one mesh (both water panels) with rows of vertices over the full height: the runtime paints a
top → bottom flow → return gradient into its vertex colours.
"""
import math

import bmesh

from kit import shapes

REQUIRED_NODES = ["radiator", "panel", "port_flow", "port_return"]

W, H = 0.80, 0.50
PITCH = 0.033                  # vertical water channels on the front panel
Y_REAR = (-0.040, -0.058)      # rear water panel (back, front face) — 40 mm stand-off from the wall
Y_FRONT = (-0.084, -0.102)     # front water panel
Y_TAP = (Y_FRONT[0] + Y_FRONT[1]) / 2
HEADER = 0.035                 # horizontal water headers top and bottom


def _plate(bm, y_back, y_front, amp, cols_per_pitch):
    """A water panel: flat back, front face with vertical pressed channels between smooth top/bottom headers."""
    x0, x1, z0, z1 = -W / 2, W / 2, -H / 2, H / 2
    n_pitch = round(W / PITCH)
    nx = max(1, n_pitch * cols_per_pitch)
    xs = [x0 + (x1 - x0) * i / nx for i in range(nx + 1)]
    # rows: rolled edge, header, transition, then evenly spaced rows (gradient resolution) and the mirror
    mid = [z0 + HEADER + 0.012 + (H - 2 * HEADER - 0.024) * k / 8 for k in range(9)]
    rows = [(z0, 0.0, 0.0), (z0 + 0.006, 1.0, 0.0), (z0 + HEADER, 1.0, 0.0)]
    rows += [(z, 0.35, 1.0) for z in mid]
    rows += [(z1 - HEADER, 1.0, 0.0), (z1 - 0.006, 1.0, 0.0), (z1, 0.0, 0.0)]

    def front_y(x, hdr, ch):
        bump = 0.5 - 0.5 * math.cos(2 * math.pi * (x - x0) / (W / n_pitch))
        return y_front - amp * (hdr * 0.7 + ch * bump)

    front = [[bm.verts.new((x, front_y(x, h, c), z)) for x in xs] for z, h, c in rows]
    back = [[bm.verts.new((x, y_back, z)) for x in xs] for z, _, _ in rows]
    nr, nc = len(rows), len(xs)
    for r in range(nr - 1):
        for i in range(nc - 1):
            bm.faces.new((front[r][i], front[r][i + 1], front[r + 1][i + 1], front[r + 1][i]))
            bm.faces.new((back[r][i + 1], back[r][i], back[r + 1][i], back[r + 1][i + 1]))
    for i in range(nc - 1):   # bottom and top edges
        bm.faces.new((front[0][i + 1], front[0][i], back[0][i], back[0][i + 1]))
        bm.faces.new((front[-1][i], front[-1][i + 1], back[-1][i + 1], back[-1][i]))
    for r in range(nr - 1):   # left and right edges
        bm.faces.new((front[r + 1][0], front[r][0], back[r][0], back[r + 1][0]))
        bm.faces.new((front[r][-1], front[r + 1][-1], back[r + 1][-1], back[r][-1]))


def _fins(name, parent):
    """Zig-zag convector sheet between the two panels, visible through the open top."""
    bm = bmesh.new()
    ya, yb = Y_REAR[1] - 0.001, Y_FRONT[0] + 0.001
    step = 0.011
    n = int((W - 0.01) / step)
    z0, z1 = -H / 2 + 0.02, H / 2 - 0.012
    prev = None
    for i in range(n + 1):
        x = -W / 2 + 0.005 + i * step
        y = ya if i % 2 == 0 else yb
        pair = (bm.verts.new((x, y, z0)), bm.verts.new((x, y, z1)))
        if prev:
            bm.faces.new((prev[0], pair[0], pair[1], prev[1]))
        prev = pair
    o = shapes.mesh_from_bmesh(name, bm, parent)
    return shapes._finish(o, "fin_paint", 0.0, smooth=False)


def _valve(root, tag, x_side, z, outward, head):
    """Angle valve on a side tapping: tail out of the panel, body, union and a short tail down to the port."""
    s = 1 if outward > 0 else -1
    xb = x_side + s * 0.045
    shapes.cylinder(f"{tag}_tail", 0.0095, 0.05, (x_side + s * 0.02, Y_TAP, z), rotation=(0, math.radians(90), 0),
                    mat="chrome", bevel=0.001, verts=24, parent=root)
    shapes.cylinder(f"{tag}_nut", 0.015, 0.016, (x_side + s * 0.022, Y_TAP, z), rotation=(0, math.radians(90), 0),
                    mat="chrome", bevel=0.002, verts=6, parent=root)
    shapes.box(f"{tag}_body", (0.03, 0.028, 0.032), (xb, Y_TAP, z), mat="chrome", bevel=0.008, parent=root)
    shapes.cylinder(f"{tag}_outlet", 0.0105, 0.045, (xb, Y_TAP, z - 0.035), mat="chrome", bevel=0.001, verts=24, parent=root)
    shapes.cylinder(f"{tag}_union", 0.0145, 0.014, (xb, Y_TAP, z - 0.05), mat="chrome", bevel=0.002, verts=6, parent=root)
    if head == "trv":
        # thermostatic head, pointing out sideways: white body, setting ring, ribbed grip
        hx = xb + s * 0.045
        shapes.cylinder(f"{tag}_head", 0.024, 0.06, (hx, Y_TAP, z), rotation=(0, math.radians(90), 0),
                        mat="trv_white", bevel=0.008, verts=40, parent=root)
        shapes.cylinder(f"{tag}_ring", 0.0255, 0.008, (xb + s * 0.022, Y_TAP, z), rotation=(0, math.radians(90), 0),
                        mat="trv_grey", bevel=0.002, verts=40, parent=root)
        for k in range(10):
            a = 2 * math.pi * k / 10
            shapes.box(f"{tag}_rib{k}", (0.034, 0.004, 0.004), (hx + s * 0.006, Y_TAP + math.cos(a) * 0.024, z + math.sin(a) * 0.024),
                       mat="trv_white", bevel=0.0015, parent=root)
        shapes.box(f"{tag}_mark", (0.012, 0.0015, 0.004), (hx - s * 0.012, Y_TAP - 0.0245, z + 0.004), mat="trv_grey", bevel=0, parent=root)
    else:
        # lockshield: short capped spindle
        shapes.cylinder(f"{tag}_cap", 0.013, 0.028, (xb + s * 0.028, Y_TAP, z), rotation=(0, math.radians(90), 0),
                        mat="chrome", bevel=0.003, verts=32, parent=root)
    return (xb, Y_TAP, z - 0.057)



def build():
    from kit import materials
    materials.PALETTE.setdefault("radiator_white", ((0.86, 0.86, 0.85), 0.0, 0.30, {"coat": 0.45}))
    materials.PALETTE.setdefault("fin_paint", ((0.62, 0.62, 0.61), 0.0, 0.55, {}))
    materials.PALETTE.setdefault("chrome", ((0.82, 0.83, 0.85), 1.0, 0.12, {}))
    materials.PALETTE.setdefault("trv_white", ((0.88, 0.88, 0.87), 0.0, 0.35, {}))
    materials.PALETTE.setdefault("trv_grey", ((0.35, 0.37, 0.40), 0.0, 0.45, {}))

    root = shapes.root("radiator")
    bm = bmesh.new()
    _plate(bm, Y_REAR[0], Y_REAR[1], 0.003, 1)
    _plate(bm, Y_FRONT[0], Y_FRONT[1], 0.005, 6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    panel = shapes.mesh_from_bmesh("panel", bm, root)
    shapes._finish(panel, "radiator_white", 0.0, smooth=True)

    _fins("fins", root)
    # side covers (compact radiator), leaving the top open so the fins show
    for i, s in enumerate((-1, 1)):
        shapes.box(f"side_cover{i}", (0.003, Y_REAR[1] - Y_FRONT[0] + 0.004, H - 0.03),
                   (s * (W / 2 - 0.0015), (Y_REAR[1] + Y_FRONT[0]) / 2, -0.008), mat="radiator_white", bevel=0.001, parent=root)

    # wall brackets: wall plate + hook arm under the top header of the rear panel
    for i, x in enumerate((-0.25, 0.25)):
        shapes.box(f"bracket_plate{i}", (0.035, 0.004, H - 2 * HEADER + 0.02), (x, -0.002, 0), mat="steel_dark", bevel=0.001, parent=root)
        shapes.box(f"bracket_arm{i}", (0.03, 0.04, 0.012), (x, -0.022, H / 2 - HEADER - 0.01), mat="steel_dark", bevel=0.002, parent=root)
        shapes.box(f"bracket_foot{i}", (0.03, 0.04, 0.010), (x, -0.022, -H / 2 + HEADER), mat="steel_dark", bevel=0.002, parent=root)
        for j, z in enumerate((0.12, -0.12)):
            shapes.cylinder(f"bracket_screw{i}{j}", 0.005, 0.004, (x, -0.005, z), rotation=(math.radians(90), 0, 0),
                            mat="steel", bevel=0.001, verts=12, parent=root)

    # top-right: bleed valve (square key spindle); bottom-left: blanking plug
    zt, zb = H / 2 - 0.02, -H / 2 + 0.02
    shapes.cylinder("bleed_body", 0.011, 0.016, (W / 2 + 0.008, Y_TAP, zt), rotation=(0, math.radians(90), 0),
                    mat="chrome", bevel=0.002, verts=6, parent=root)
    shapes.box("bleed_spindle", (0.008, 0.005, 0.005), (W / 2 + 0.019, Y_TAP, zt), mat="brass", bevel=0.001, parent=root)
    shapes.cylinder("blank_plug", 0.012, 0.012, (-W / 2 - 0.006, Y_TAP, zb), rotation=(0, math.radians(90), 0),
                    mat="radiator_white", bevel=0.003, verts=24, parent=root)

    flow = _valve(root, "flow_valve", -W / 2, H / 2 - 0.02 - 0.012, -1, "trv")
    ret = _valve(root, "return_valve", W / 2, -H / 2 + 0.02 + 0.012, 1, "lockshield")
    shapes.port("port_flow", root, flow, (0, 0, -1))
    shapes.port("port_return", root, ret, (0, 0, -1))
    return root
