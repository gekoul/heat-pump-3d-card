"""Hard-surface building blocks. Units are metres, Blender is Z-up (the glTF exporter converts to Y-up)."""
import math

import bmesh
import bpy
from mathutils import Vector

from . import materials


def _link(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def root(name: str) -> bpy.types.Object:
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    return _link(e)


def group(name: str, parent, location=(0, 0, 0)) -> bpy.types.Object:
    e = bpy.data.objects.new(name, None)
    e.location = location
    return _link(e, parent)


def port(name: str, parent, location, direction) -> bpy.types.Object:
    """An empty whose local +Z points along `direction` (becomes +Y after glTF export)."""
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "SINGLE_ARROW"
    e.empty_display_size = 0.08
    e.location = location
    e.rotation_euler = Vector(direction).normalized().to_track_quat("Z", "Y").to_euler()
    return _link(e, parent)


def _finish(obj, mat, bevel=0.0, segments=3, smooth=True, angle=30):
    if bevel > 0:
        m = obj.modifiers.new("bevel", "BEVEL")
        m.width = bevel
        m.segments = segments
        m.limit_method = "ANGLE"
        m.angle_limit = math.radians(angle)
        m.harden_normals = True
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
        wn = obj.modifiers.new("wnormal", "WEIGHTED_NORMAL")
        wn.keep_sharp = True
    if mat:
        materials.assign(obj, mat)
    return obj


def mesh_from_bmesh(name, bm, parent=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return _link(bpy.data.objects.new(name, me), parent)


def box(name, size, location=(0, 0, 0), mat="enamel", bevel=0.01, segments=3, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    o = mesh_from_bmesh(name, bm, parent)
    o.location = location
    return _finish(o, mat, bevel, segments)


def box_with_holes(name, size, location, holes, mat="enamel", bevel=0.01, segments=3, parent=None):
    """A box with round through-cuts. holes: [(local_center, radius, depth)] along the Y axis."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    o = mesh_from_bmesh(name, bm, parent)
    o.location = location
    cutters = []
    for i, (center, radius, depth) in enumerate(holes):
        cb = bmesh.new()
        bmesh.ops.create_cone(cb, cap_ends=True, segments=96, radius1=radius, radius2=radius, depth=depth)
        cme = bpy.data.meshes.new(f"{name}_cut{i}")
        cb.to_mesh(cme)
        cb.free()
        c = bpy.data.objects.new(f"{name}_cut{i}", cme)
        bpy.context.scene.collection.objects.link(c)
        c.location = Vector(location) + Vector(center)
        c.rotation_euler = (math.radians(90), 0, 0)
        cutters.append(c)
        m = o.modifiers.new(f"hole{i}", "BOOLEAN")
        m.operation = "DIFFERENCE"
        m.solver = "EXACT"
        m.object = c
    bpy.context.view_layer.update()
    with bpy.context.temp_override(active_object=o, object=o, selected_objects=[o], selected_editable_objects=[o]):
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    return _finish(o, mat, bevel, segments)


def cylinder(name, radius, depth, location=(0, 0, 0), rotation=(0, 0, 0), mat="steel", bevel=0.004,
             verts=48, parent=None, cap=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, segments=verts, radius1=radius, radius2=radius, depth=depth)
    o = mesh_from_bmesh(name, bm, parent)
    o.location = location
    o.rotation_euler = rotation
    return _finish(o, mat, bevel, 2)


def torus(name, major, minor, location=(0, 0, 0), rotation=(0, 0, 0), mat="steel", parent=None, seg=64, rseg=10):
    bm = bmesh.new()
    for i in range(seg):
        a = 2 * math.pi * i / seg
        c = Vector((math.cos(a) * major, math.sin(a) * major, 0))
        n = Vector((math.cos(a), math.sin(a), 0))
        for j in range(rseg):
            b = 2 * math.pi * j / rseg
            bm.verts.new(c + n * math.cos(b) * minor + Vector((0, 0, math.sin(b) * minor)))
    bm.verts.ensure_lookup_table()
    for i in range(seg):
        for j in range(rseg):
            a = i * rseg + j
            b = ((i + 1) % seg) * rseg + j
            c = ((i + 1) % seg) * rseg + (j + 1) % rseg
            d = i * rseg + (j + 1) % rseg
            bm.faces.new((bm.verts[a], bm.verts[b], bm.verts[c], bm.verts[d]))
    o = mesh_from_bmesh(name, bm, parent)
    o.location = location
    o.rotation_euler = rotation
    return _finish(o, mat)


def tube(name, points, radius, mat="copper", parent=None, resolution=8, corner=0.0):
    """A round tube along a polyline. `corner` > 0 rounds the bends."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 3
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    pts = [Vector(p) for p in points]
    if corner > 0 and len(pts) > 2:
        rounded = [pts[0]]
        for i in range(1, len(pts) - 1):
            a, c, b = pts[i - 1], pts[i], pts[i + 1]
            r = min(corner, (c - a).length / 2, (b - c).length / 2)
            p1 = c + (a - c).normalized() * r
            p2 = c + (b - c).normalized() * r
            for k in range(resolution + 1):
                t = k / resolution
                rounded.append((1 - t) ** 2 * p1 + 2 * (1 - t) * t * c + t ** 2 * p2)
        rounded.append(pts[-1])
        pts = rounded
    sp.points.add(len(pts) - 1)
    for p, v in zip(sp.points, pts):
        p.co = (*v, 1.0)
    o = _link(bpy.data.objects.new(name + "_curve", cu), parent)
    with bpy.context.temp_override(active_object=o, object=o, selected_objects=[o], selected_editable_objects=[o]):
        bpy.ops.object.convert(target="MESH")
    o.name = name
    o.data.name = name
    return _finish(o, mat)


def arc_wall(name, r_out, r_in, z0, z1, a0, a1, mat, parent=None, seg=72):
    """A thick cylindrical wall from angle a0 to a1 (degrees, CCW from +X), with end faces at the cut."""
    bm = bmesh.new()
    n = max(4, int(seg * (a1 - a0) / 360))
    rings = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        c, s = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((r_out * c, r_out * s, z0)), bm.verts.new((r_out * c, r_out * s, z1)),
                      bm.verts.new((r_in * c, r_in * s, z1)), bm.verts.new((r_in * c, r_in * s, z0))])
    for i in range(n):
        a, b = rings[i], rings[i + 1]
        for k in range(4):
            bm.faces.new((a[k], b[k], b[(k + 1) % 4], a[(k + 1) % 4]))
    closed = (a1 - a0) >= 360
    if not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_from_bmesh(name, bm, parent)
    return _finish(o, mat, 0.0, smooth=True)


def plane_uv(name, size, location, rotation, mat, parent=None):
    """A UV-mapped plane (for runtime-drawn screens)."""
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5, calc_uvs=True)
    bmesh.ops.scale(bm, vec=Vector((size[0], size[1], 1)), verts=bm.verts)
    o = mesh_from_bmesh(name, bm, parent)
    o.location = location
    o.rotation_euler = rotation
    return _finish(o, mat, 0.0, smooth=False)


def tube_uv(name, points, radius, mat, parent=None, corner=0.0, resolution=6, ring=10):
    """A swept tube with UVs: U runs along the length in metres (so a runtime texture can scroll along it),
    V goes around. Bends are rounded with `corner`. Built directly in bmesh (curve conversion drops UVs)."""
    pts = [Vector(p) for p in points]
    if corner > 0 and len(pts) > 2:
        rounded = [pts[0]]
        for i in range(1, len(pts) - 1):
            a, c, b = pts[i - 1], pts[i], pts[i + 1]
            r = min(corner, (c - a).length / 2, (b - c).length / 2)
            p1, p2 = c + (a - c).normalized() * r, c + (b - c).normalized() * r
            for k in range(resolution + 1):
                t = k / resolution
                rounded.append((1 - t) ** 2 * p1 + 2 * (1 - t) * t * c + t ** 2 * p2)
        rounded.append(pts[-1])
        pts = rounded
    clean = [pts[0]]
    for p in pts[1:]:
        if (p - clean[-1]).length > 1e-6:
            clean.append(p)
    pts = clean
    # parallel-transport frames
    tangents = []
    for i in range(len(pts)):
        a = pts[max(i - 1, 0)]
        b = pts[min(i + 1, len(pts) - 1)]
        tangents.append((b - a).normalized())
    up = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.9 else Vector((1, 0, 0))
    normal = tangents[0].cross(up).normalized()
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rings, lengths, s = [], [], 0.0
    for i, p in enumerate(pts):
        if i > 0:
            s += (p - pts[i - 1]).length
            axis = tangents[i - 1].cross(tangents[i])
            if axis.length > 1e-8:
                ang = tangents[i - 1].angle(tangents[i])
                from mathutils import Matrix
                normal = (Matrix.Rotation(ang, 3, axis.normalized()) @ normal).normalized()
        binormal = tangents[i].cross(normal).normalized()
        rings.append([bm.verts.new(p + (normal * math.cos(2 * math.pi * j / ring) + binormal * math.sin(2 * math.pi * j / ring)) * radius)
                      for j in range(ring)])
        lengths.append(s)
    for i in range(len(rings) - 1):
        for j in range(ring):
            j2 = (j + 1) % ring
            f = bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][j2], rings[i][j2]))
            coords = ((lengths[i], j / ring), (lengths[i + 1], j / ring), (lengths[i + 1], (j + 1) / ring), (lengths[i], (j + 1) / ring))
            for loop, c in zip(f.loops, coords):
                loop[uv].uv = c
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_from_bmesh(name, bm, parent)
    o["uv_length"] = s   # total length in metres (max U)
    return _finish(o, mat, 0.0, smooth=True)


def helix(name, radius, z0, z1, turns, tube_r, center=(0, 0), mat="copper", parent=None, start_angle=0.0, steps_per_turn=36):
    pts = []
    n = int(turns * steps_per_turn)
    for i in range(n + 1):
        t = i / n
        a = start_angle + 2 * math.pi * turns * t
        pts.append((center[0] + radius * math.cos(a), center[1] + radius * math.sin(a), z0 + (z1 - z0) * t))
    return tube(name, pts, tube_r, mat=mat, parent=parent)


def grille(name, center, radii, wire, spokes, spoke_len, mat="steel_dark", parent=None):
    """Concentric rings + radial spokes in the XZ plane (facing -Y / +Y)."""
    g = group(name, parent, center)
    for i, r in enumerate(radii):
        torus(f"{name}_ring{i}", r, wire, rotation=(math.radians(90), 0, 0), mat=mat, parent=g)
    for i in range(spokes):
        a = math.pi * i / spokes
        cylinder(f"{name}_spoke{i}", wire * 0.9, spoke_len, rotation=(0, a, 0), mat=mat, verts=8, bevel=0, parent=g)
    return g
