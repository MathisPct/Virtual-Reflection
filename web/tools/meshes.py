"""From repo root: blender -b --python web/tools/meshes.py"""

import bpy
from pathlib import Path
from mathutils import Matrix

bpy.ops.wm.read_factory_settings(use_empty=True)
# glTF changes (x,y,z) to (x,z,-y). FBX mesh instances in Unity retain a
# separate transform and use centimetres. Camera and receiver are whole FBXs.
local = Matrix(((-0.01, 0, 0, 0), (0, 0, 0.01, 0), (0, 0.01, 0, 0), (0, 0, 0, 1)))
world = Matrix.Diagonal((-1, -1, 1, 1))
for path in sorted(Path("Assets/Ressources/Meshes").glob("*/*.fbx")):
    if path.stem == "Mirrors":
        continue
    bpy.ops.import_scene.fbx(filepath=str(path.resolve()))
    for obj in list(bpy.context.selected_objects):
        if obj.type != "MESH":
            continue
        model = path.stem in ("security_cam", "receptor")
        if model:
            obj.name = path.stem + "/" + obj.name
        mesh = obj.data.copy()
        obj.data = mesh
        matrix = world @ obj.matrix_world if model else local
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        mesh.transform(matrix)
        if matrix.determinant() < 0:
            mesh.flip_normals()
        if "Power generator Free" in obj.name and len(mesh.polygons) > 10000:
            obj.modifiers.new("Mobile LOD", "DECIMATE").ratio = 0.18
        for slot in obj.material_slots:
            base = slot.material.name.split(".")[0]
            if base in bpy.data.materials and base != "Material":
                slot.material = bpy.data.materials[base]

bpy.ops.export_scene.gltf(
    filepath=str(Path("web/public/facility.glb").resolve()),
    use_visible=True,
    export_format="GLB",
    export_apply=True,
    export_materials="EXPORT",
    export_image_format="NONE",
    export_animations=False,
    export_cameras=False,
    export_lights=False,
)
