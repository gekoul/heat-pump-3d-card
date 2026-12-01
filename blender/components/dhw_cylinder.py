"""Domestic hot water cylinder (single coil, immersion boss), cut away at the front.

Origin on the floor at the tank axis. Coil connections face -X (towards the heat pump side).
"""
import math

from kit import shapes, tank

R_OUT = 0.31  # Ø620 incl. insulation (300 L class)

REQUIRED_NODES = ["dhw_cylinder", "top_dome", "body", "plinth", "water", "coil", "shell_cut", "immersion_boss",
                  "port_coil_in", "port_coil_out", "probe_top", "probe_bottom", "port_cold_in", "port_hot_out"]
STRETCH = {"base": tank.BASE, "length": tank.LENGTH, "scale": tank.SCALE_NODES, "innerDiameter": 2 * (R_OUT - 0.056)}


def build():
    root = shapes.root("dhw_cylinder")
    r_in = tank.build_tank(root, R_OUT)
    b, L = tank.BASE, tank.LENGTH

    # coil in the lower half: 7 turns, entry high, exit low, both on the +X side (towards the diverter,
    # which sits between the cylinder and the buffer — George's review 2026-12-01)
    coil_r = r_in - 0.055
    z_hi, z_lo = b + 0.58 * L, b + 0.14 * L
    shapes.helix("coil", coil_r, z_hi, z_lo, 7, 0.013, start_angle=0.0, mat="copper", parent=root)
    # Hot flow enters the coil at the middle, cooled water leaves from the bottom (George, 2026-12-01).
    for tag, z in (("in", z_hi), ("out", z_lo)):
        shapes.tube(f"coil_{tag}_lead", [(coil_r, 0, z), (R_OUT, 0, z)], 0.013, mat="copper", parent=root)
        tank.side_stub(root, f"coil_{tag}", 0, z, R_OUT, pipe_r=0.014, port_name=f"port_coil_{tag}")

    # immersion heater boss mid-height, front-left so the element shows through the cut
    a = math.radians(240)
    zi = b + 0.66 * L
    shapes.cylinder("immersion_boss", 0.045, 0.03, (math.cos(a) * (R_OUT + 0.01), math.sin(a) * (R_OUT + 0.01), zi),
                    rotation=(0, math.radians(90), a), mat="steel", bevel=0.004, verts=6, parent=root)
    shapes.tube("immersion_element", [(math.cos(a) * R_OUT, math.sin(a) * R_OUT, zi),
                                      (math.cos(a) * (R_OUT - 0.32), math.sin(a) * (R_OUT - 0.32), zi)],
                0.008, mat="steel", parent=root)

    # cold in (low, back-left) and hot out (top centre)
    tank.side_stub(root, "cold", 150, b + 0.05 * L, R_OUT, pipe_r=0.012, mat="copper", port_name="port_cold_in")
    top = b + L + 0.025 + R_OUT * 0.30
    shapes.cylinder("hot_boss", 0.025, 0.02, (0, 0, top), mat="brass", bevel=0.003, verts=6, parent=root)
    shapes.tube("hot_stub", [(0, 0, top), (0, 0, top + 0.08)], 0.012, mat="copper", parent=root)
    shapes.port("port_hot_out", root, (0, 0, top + 0.08), (0, 0, 1))
    shapes.cylinder("anode_cap", 0.03, 0.025, (0.12, 0.05, top - 0.02), mat="brass", bevel=0.004, verts=6, parent=root)

    # sensor pockets facing front
    tank.probe(root, "probe_top", 270, b + 0.85 * L, R_OUT)
    tank.probe(root, "probe_bottom", 300, b + 0.22 * L, R_OUT)
    return root
