from array import array
import math
import re
from mathutils import Vector
from pathlib import Path
import struct
import sys

import bmesh
import bpy

# Blender world (X right, -Y forward, Z up) -> game world (X right, Y up, Z forward).
# Source weights target ~10.5k/~5.7k triangles, including four separately animated wheels.
BODY = {
    "front_wheel_windlet": (600, 300),
    "suspension_units": (1000, 550),
    "rear_wing": (700, 350),
    "front_wing": (900, 450),
    "exhaust": (80, 60),
    "headrest": (140, 90),
    "main_body": (3640, 2000),
}
PAINT = {"main_body": 1, "rear_wing": 1, "front_wing": 2, "front_wing_c": 2}

def bounds(mesh):
    return tuple((min(v.co[i] for v in mesh.vertices), max(v.co[i] for v in mesh.vertices)) for i in range(3))

def midpoint(pair):
    return (pair[0] + pair[1]) / 2

def make_source(name, side=None):
    original = bpy.context.scene.objects.get(name)
    if original is None or original.type != "MESH":
        raise RuntimeError(f"Expected mesh {name} in the original .blend")
    graph = bpy.context.evaluated_depsgraph_get()
    evaluated = original.evaluated_get(graph)
    mesh = bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True, depsgraph=graph)
    mesh.transform(evaluated.matrix_world)
    if side is not None:
        bm = bmesh.new()
        try:
            bm.from_mesh(mesh)
            if any(min(v.co.x for v in f.verts) < -0.001 and max(v.co.x for v in f.verts) > 0.001 for f in bm.faces):
                raise RuntimeError(f"{name} has faces joining both wheels")
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.x * side <= 0], context="VERTS")
            bm.to_mesh(mesh)
        finally:
            bm.free()
    if not mesh.polygons:
        raise RuntimeError(f"Empty source mesh: {name}")
    return mesh

def reduced(source, budget):
    mesh = source.copy()
    mesh.calc_loop_triangles()
    obj = bpy.data.objects.new("Trackhania export", mesh)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    try:
        if len(mesh.loop_triangles) > budget:
            modifier = obj.modifiers.new("Web triangle budget", "DECIMATE")
            modifier.ratio = budget / len(mesh.loop_triangles)
            modifier.use_collapse_triangulate = True
            bpy.ops.object.modifier_apply(modifier=modifier.name)
        result = obj.data
        result.calc_loop_triangles()
        return result
    finally:
        bpy.data.objects.remove(obj, do_unlink=True)

def texture_for(material):
    if not material or not material.node_tree:
        return None
    principled = next((node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED"), None)
    if principled:
        for link in principled.inputs["Base Color"].links:
            if link.from_node.type == "TEX_IMAGE" and link.from_node.image:
                return link.from_node.image
    return next((node.image for node in material.node_tree.nodes
                 if node.type == "TEX_IMAGE" and node.image and "BaseColor" in node.image.name), None)

class Colours:
    tile = 384
    padding = 8

    def __init__(self, sources, output):
        images = {image.name: image for mesh in sources for material in mesh.materials
                  if (image := texture_for(material)) is not None}
        if not images:
            raise RuntimeError("The original car's color textures are missing")
        self.cols = math.ceil(math.sqrt(len(images)))
        self.width = self.tile * self.cols
        self.height = self.tile * math.ceil(len(images) / self.cols)
        self.textures = {}
        atlas_pixels = array("f", [0.0]) * (self.width * self.height * 4)
        limit = self.tile - 2 * self.padding
        for i, (name, image) in enumerate(sorted(images.items())):
            copy = image.copy()
            try:
                copy.scale(limit, limit)
                channels = copy.channels
                if channels != 4 or tuple(copy.size) != (limit, limit):
                    raise RuntimeError(f"Missing RGBA pixels: {name}")
                pixels = array("f", [0.0]) * (limit * limit * channels)
                copy.pixels.foreach_get(pixels)
            finally:
                bpy.data.images.remove(copy)
            ox, oy = i % self.cols * self.tile, i // self.cols * self.tile
            self.textures[name] = (ox, oy, pixels)
            for y in range(self.tile):
                source = min(limit - 1, max(0, y - self.padding)) * limit * 4
                row = pixels[source:source + limit * 4]
                padded = row[:4] * self.padding + row + row[-4:] * self.padding
                at = ((oy + y) * self.width + ox) * 4
                atlas_pixels[at:at + len(padded)] = padded
        atlas = bpy.data.images.new("Trackhania color atlas", width=self.width, height=self.height, alpha=True)
        try:
            atlas.colorspace_settings.name = "Non-Color"
            atlas.pixels.foreach_set(atlas_pixels)
            atlas.file_format = "PNG"
            atlas.filepath_raw = str(output)
            atlas.save()
        finally:
            bpy.data.images.remove(atlas)

    def sample(self, material, uv, image):
        if uv is None or image is None:
            return (tuple(material.diffuse_color[:3]) if material else (0.25, 0.25, 0.25)), (-1., -1.)
        ox, oy, pixels = self.textures[image.name]
        n = self.tile - 2 * self.padding
        # The source uses filename-numbered UV tiles (1001, 1002, ...).
        # Subtract the actual tile origin rather than wrapping at an exact edge.
        match = re.search(r"\\.(1\\d{3})\\.", image.name)
        tile = int(match[1]) - 1001 if match else 0
        u = max(0., min(1., uv.x - tile % 10))
        v = max(0., min(1., uv.y - tile // 10))
        x, y = round(u * (n - 1)), round(v * (n - 1))
        at = (y * n + x) * 4
        color = tuple(max(0.0, min(1.0, pixels[at + i])) for i in range(3))
        return color, ((ox + self.padding + .5 + u * (n - 1)) / self.width,
                       1. - (oy + self.padding + .5 + v * (n - 1)) / self.height)

def read_reference(path):
    data = path.read_bytes()
    if data[:4] != b"THM1" or struct.unpack_from("<I", data, 8)[0] != 4:
        raise RuntimeError(f"Expected four wheels from the shipped model: {path}")
    rows = (struct.unpack_from("<IIffffI", data, 12 + i * 28) for i in range(4))
    return {(1 if x > 0 else -1, bool(front)): (x, y, z, r)
            for _, _, x, y, z, r, front in rows}

def export(out, variant, detail, body, wheels, targets, colours):
    points = 0
    rows = []
    data = bytearray()
    front = sum(midpoint(bounds(wheels[side, True])[1]) for side in (-1, 1)) / 2
    rear = sum(midpoint(bounds(wheels[side, False])[1]) for side in (-1, 1)) / 2
    front_z, rear_z = targets[-1, True][2], targets[-1, False][2]
    dz = (front_z - rear_z) / (rear - front)
    src_x = sum(abs(midpoint(bounds(src)[0])) for src in wheels.values())
    sx = sum(abs(target[0]) for target in targets.values()) / src_x
    radii_y = [bounds(mesh)[2] for mesh in wheels.values()]
    ground = min(lo for lo, _ in radii_y)
    sy = sum(value[3] for value in targets.values()) / sum((hi - lo) / 2 for lo, hi in radii_y)
    clearance = min(v[1] - v[3] for v in targets.values())

    def append(mesh, point, scales):
        nonlocal points
        uv_layer = mesh.uv_layers.active
        mats = [(m, texture_for(m)) for m in mesh.materials]
        for tri in mesh.loop_triangles:
            material, image = mats[tri.material_index] if tri.material_index < len(mats) else (None, None)
            for corner, vert in zip(tri.loops, tri.vertices):
                color, uv = colours.sample(material, uv_layer.data[corner].uv if uv_layer else None, image)
                # Repaint painted panels only, retaining authored dark trim and grayscale decals.
                mask = PAINT.get(material.name, 0) if material else 0
                if max(color) < .10 or max(color) - min(color) < .10:
                    mask = 0
                pos = point(mesh.vertices[vert].co)
                n = mesh.vertex_normals[vert].vector
                normal = Vector((n.x / scales[0], n.z / scales[1], -n.y / scales[2]))
                if normal.length_squared > 1e-8:
                    normal.normalize()
                if not all(map(math.isfinite, (*pos, *color, *normal, *uv))):
                    raise RuntimeError("Non-finite mesh data")
                data.extend(struct.pack("<6fI5f", *pos, *color, mask, *normal, *uv))
                points += 1

    for name, mesh in body.items():
        small = reduced(mesh, BODY[name][detail])
        append(small, lambda v: (v.x * sx, clearance + (v.z - ground) * sy, front_z + (front - v.y) * dz), (sx, sy, dz))
        bpy.data.meshes.remove(small)
    for side in (-1, 1):
        for is_front in (True, False):
            source = wheels[side, is_front]
            x, y, z, rad = targets[side, is_front]
            bb = bounds(source)
            cx, cy, cz = map(midpoint, bb)
            wy = 2 * rad / (bb[2][1] - bb[2][0])
            wz = 2 * rad / (bb[1][1] - bb[1][0])
            first = points * 6
            small = reduced(source, (870, 475)[detail])
            append(small, lambda v: (x + (v.x - cx) * sx, y + (v.z - cz) * wy, z + (cy - v.y) * wz), (sx, wy, wz))
            bpy.data.meshes.remove(small)
            if points * 6 == first:
                raise RuntimeError("Wheel was lost during simplification")
            rows.append((first, points * 6, x, y, z, rad, int(is_front)))
    if not points or points % 3 or points // 3 > (14000, 8000)[detail]:
        raise RuntimeError(f"Unexpected {variant} triangle count: {points / 3}")
    with (out / f"f1-sketchfab-textured-{variant}.mesh").open("xb") as f:
        f.write(b"THM3" + struct.pack("<II", points, len(rows)))
        for row in rows:
            f.write(struct.pack("<IIffffI", *row))
        f.write(data)
    print(f"{variant}: {points // 3} triangles, {len(rows)} wheels, {len(colours.textures)} color maps")

def main():
    if len(sys.argv[sys.argv.index("--") + 1:]) != 2:
        raise RuntimeError("Usage: Blender SOURCE.blend --background --python export_f1.py -- OUTPUT_DIR REFERENCE.mesh")
    out, ref = map(Path, sys.argv[sys.argv.index("--") + 1:])
    if not bpy.data.filepath:
        raise RuntimeError("Open the original .blend directly")
    print("Source:", bpy.data.filepath)
    body = {name: make_source(name) for name in BODY}
    wheels = {(side, front): make_source("front_tire" if front else "rear_tire", side)
              for side in (-1, 1) for front in (True, False)}
    targets = read_reference(ref)
    atlas = out / "f1-sketchfab-atlas.png"
    if atlas.exists():
        raise FileExistsError(atlas)
    colours = Colours([*body.values(), *wheels.values()], atlas)
    for detail, variant in enumerate(("high", "low")):
        export(out, variant, detail, body, wheels, targets, colours)

if __name__ == "__main__":
    main()
