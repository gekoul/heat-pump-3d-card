"""GLB export of one component root and everything under it, with a required-node check."""
import bpy


def export_glb(root, path, required_nodes):
    objs = [root, *root.children_recursive]
    names = {o.name for o in objs}
    missing = [n for n in required_nodes if n not in names]
    if missing:
        raise RuntimeError(f"{root.name}: missing required nodes {missing}")

    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = root

    kwargs = dict(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_extras=False,
        export_cameras=False,
        export_lights=False,
    )
    try:
        bpy.ops.export_scene.gltf(**kwargs, export_vertex_color="ACTIVE")
    except TypeError:
        bpy.ops.export_scene.gltf(**kwargs)
