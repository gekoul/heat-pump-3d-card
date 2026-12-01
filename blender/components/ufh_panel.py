"""Underfloor heating zone: a 1 × 1 m screed slab with its serpentine loop visible on top.

The `loop` mesh has UVs whose U runs along the pipe in metres, so the runtime scrolls a pulse along it.
Origin at the slab centre on the floor; supply/return leave at the back edge (+Y side faces the manifold).
"""
from kit import shapes

REQUIRED_NODES = ["ufh_panel", "slab", "loop", "port_in", "port_out"]
# Filled at build time: total loop length (m) so the runtime maps U to 0..1 (inlet → outlet).
META = {}

# Same colours as src/scene/zones.ts (LOOP_HOT → LOOP_COLD).
HOT, COLD = (1.0, 0.32, 0.12), (0.16, 0.55, 1.0)


def _preview_gradient(obj, length):
    """Preview-only material: red at the inlet fading to blue at the outlet, driven by U along the pipe.
    (The runtime draws its own live version; the exporter falls back to a plain colour for this node tree.)"""
    import bpy
    m = bpy.data.materials.new("loop_gradient")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.3
    uv = nt.nodes.new("ShaderNodeUVMap")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    div = nt.nodes.new("ShaderNodeMath")
    div.operation = "DIVIDE"
    div.inputs[1].default_value = length
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*HOT, 1)
    ramp.color_ramp.elements[1].color = (*COLD, 1)
    nt.links.new(uv.outputs["UV"], sep.inputs[0])
    nt.links.new(sep.outputs["X"], div.inputs[0])
    nt.links.new(div.outputs[0], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 0.12
    obj.data.materials.clear()
    obj.data.materials.append(m)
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
    # Rows stop short of the right edge, leaving a channel for the return lead (no crossings).
    x_ret = S / 2 - 0.05
    xl, xr = -S / 2 + margin, x_ret - 0.09
    y_back = S / 2 - 0.02
    pts = [(xl, y_back, z)]
    for r in range(rows):                      # rows is odd → the last row ends on the right
        y = S / 2 - margin - r * pitch
        a, b = (xl, xr) if r % 2 == 0 else (xr, xl)
        pts += [(a, y, z), (b, y, z)]
    y_last = S / 2 - margin - (rows - 1) * pitch
    pts += [(x_ret, y_last, z), (x_ret, y_back, z)]
    loop = shapes.tube_uv("loop", pts, 0.009, "pex", parent=root, corner=0.05)
    META["loopLength"] = round(loop["uv_length"], 4)
    _preview_gradient(loop, loop["uv_length"])
    shapes.port("port_in", root, (xl, y_back, z), (0, 1, 0))
    shapes.port("port_out", root, (x_ret, y_back, z), (0, 1, 0))
    return root
