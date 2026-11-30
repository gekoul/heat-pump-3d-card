"""Procedural, glTF-friendly materials.

Every material multiplies its base colour by the "AO" colour attribute (baked contact shadows).
The glTF exporter turns that into COLOR_0, which three.js multiplies into the base colour too.
"""
import bpy

AO_ATTR = "AO"

# name: (base RGB linear, metallic, roughness, extras)
PALETTE = {
    "enamel":      ((0.80, 0.82, 0.85), 0.0, 0.32, {"coat": 0.4}),
    "enamel_warm": ((0.78, 0.77, 0.74), 0.0, 0.40, {"coat": 0.2}),
    "panel_grey":  ((0.32, 0.34, 0.38), 0.0, 0.55, {}),
    "dark":        ((0.025, 0.028, 0.035), 0.0, 0.50, {}),
    "rubber":      ((0.015, 0.015, 0.017), 0.0, 0.85, {}),
    "steel":       ((0.62, 0.64, 0.67), 1.0, 0.32, {}),
    "steel_dark":  ((0.22, 0.23, 0.25), 1.0, 0.38, {}),
    "brass":       ((0.78, 0.56, 0.24), 1.0, 0.28, {}),
    "copper":      ((0.80, 0.42, 0.24), 1.0, 0.30, {}),
    "fin":         ((0.55, 0.57, 0.60), 1.0, 0.45, {}),
    "pump_green":  ((0.03, 0.22, 0.13), 0.0, 0.35, {"coat": 0.5}),
    "glass":       ((0.85, 0.90, 1.00), 0.0, 0.05, {"transmission": 1.0, "alpha": 0.25}),
    "led_green":   ((0.10, 1.00, 0.55), 0.0, 0.30, {"emission": 4.0}),
    "led_amber":   ((1.00, 0.45, 0.10), 0.0, 0.30, {"emission": 4.0}),
    "screen":      ((0.01, 0.015, 0.02), 0.0, 0.15, {}),
}


def get(name: str) -> bpy.types.Material:
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    rgb, metallic, rough, ex = PALETTE[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    if "coat" in ex:
        bsdf.inputs["Coat Weight"].default_value = ex["coat"]
        bsdf.inputs["Coat Roughness"].default_value = 0.15
    if "transmission" in ex:
        bsdf.inputs["Transmission Weight"].default_value = ex["transmission"]
    if "alpha" in ex:
        bsdf.inputs["Alpha"].default_value = ex["alpha"]
        m.surface_render_method = "BLENDED"
    if "emission" in ex:
        bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = ex["emission"]

    # base colour × AO attribute
    rgbn = nt.nodes.new("ShaderNodeRGB")
    rgbn.outputs[0].default_value = (*rgb, 1.0)
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = AO_ATTR
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    nt.links.new(rgbn.outputs[0], mix.inputs[6])
    nt.links.new(attr.outputs["Color"], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    return m


def assign(obj: bpy.types.Object, name: str) -> bpy.types.Object:
    obj.data.materials.clear()
    obj.data.materials.append(get(name))
    return obj
