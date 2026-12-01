"""Buffer tank, cut away at the front. Primary side on -X (from the diverter), secondary side on +X.

Origin on the floor at the tank axis.
"""
from kit import shapes, tank

R_OUT = 0.40  # Ø800 incl. insulation (500 L class)

REQUIRED_NODES = ["buffer_tank", "top_dome", "body", "plinth", "water", "shell_cut",
                  "port_primary_in", "port_primary_out", "port_sec_flow", "port_sec_return", "probe_top", "probe_bottom"]
STRETCH = {"base": tank.BASE, "length": tank.LENGTH, "scale": tank.SCALE_NODES, "innerDiameter": 2 * (R_OUT - 0.056)}


def build():
    root = shapes.root("buffer_tank")
    tank.build_tank(root, R_OUT)
    b, L = tank.BASE, tank.LENGTH

    # Primary (heat pump side, -X): hot in at the middle, return to the pump from the bottom.
    # Secondary (+X): hot out to the underfloor from the top, underfloor return in low. (George, 2026-12-01)
    tank.side_stub(root, "prim_in", 180, b + 0.50 * L, R_OUT, pipe_r=0.016, port_name="port_primary_in")
    tank.side_stub(root, "prim_out", 180, b + 0.10 * L, R_OUT, pipe_r=0.016, port_name="port_primary_out")
    tank.side_stub(root, "sec_flow", 0, b + 0.80 * L, R_OUT, pipe_r=0.016, port_name="port_sec_flow")
    tank.side_stub(root, "sec_ret", 0, b + 0.20 * L, R_OUT, pipe_r=0.016, port_name="port_sec_return")
    # spare tappings, capped (real buffers have several)
    for i, z in enumerate((0.35, 0.55, 0.70)):
        tank.side_stub(root, f"spare{i}", 140, b + z * L, R_OUT, pipe_r=0.012, length=0.025, mat="brass")
    top = b + L + 0.025 + R_OUT * 0.30
    shapes.cylinder("air_vent", 0.018, 0.05, (0, 0, top + 0.02), mat="brass", bevel=0.003, verts=12, parent=root)

    tank.probe(root, "probe_top", 270, b + 0.85 * L, R_OUT)
    tank.probe(root, "probe_bottom", 270, b + 0.15 * L, R_OUT)
    return root
