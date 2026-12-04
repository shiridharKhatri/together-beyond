"""Convert FBX, OBJ or .blend files to GLB with Blender's command line.

    blender --background --python scripts/convert-models.py -- <output_dir> <file> [<file> ...]

Every pack currently used by the game ships glTF, so the pipeline does not call this. It exists for
future chapters whose sources only come as FBX.
"""
import os
import sys

import bpy

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(args) < 2:
    sys.exit(__doc__)
out_dir, files = os.path.abspath(args[0]), args[1:]
os.makedirs(out_dir, exist_ok=True)
failed = []
for path in files:
    ext = os.path.splitext(path)[1].lower()
    try:
        if ext == ".blend":
            bpy.ops.wm.open_mainfile(filepath=os.path.abspath(path))
        else:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            if ext == ".fbx":
                bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False)
            elif ext == ".obj":
                bpy.ops.wm.obj_import(filepath=path)
            else:
                raise ValueError(f"unsupported extension {ext}")
        target = os.path.join(out_dir, os.path.splitext(os.path.basename(path))[0] + ".glb")
        bpy.ops.export_scene.gltf(filepath=target, export_format="GLB", export_yup=True, export_animations=True, export_apply=False)
        print("converted", target)
    except Exception as error:  # keep going so one broken file does not hide the rest
        failed.append(f"{path}: {error}")
if failed:
    sys.exit("failed:\n" + "\n".join(failed))
