"""GLB export of one component root and everything under it, with a required-node check."""
import bpy


def merge_static(root, keep):
    """Join every mesh the runtime never addresses into one object (one draw per material instead of one per part).
    Meshes named in `keep`, or under a node named in `keep` (other than the root), stay separate."""
    keep_set = set(keep) - {root.name}

    def kept(o):
        p = o
        while p is not None and p is not root:
            if p.name in keep_set:
                return True
            p = p.parent
        return False

    meshes = [o for o in root.children_recursive if o.type == "MESH" and not kept(o)]
    if len(meshes) < 2:
        return
    active = meshes[0]
    with bpy.context.temp_override(active_object=active, object=active, selected_objects=meshes,
                                   selected_editable_objects=meshes):
        bpy.ops.object.join()
    active.name = f"{root.name}_static"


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
