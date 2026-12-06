"""Build component GLBs and preview renders.

Usage (headless):
  blender -b --factory-startup --python blender/build.py -- --only outdoor_split [--no-preview]

Raw GLBs go to blender/out/ (git-ignored); scripts/compress.mjs writes the shipped files to assets/.
assets/manifest.json lists each component's required node names (checked by tests/assets.test.ts).
"""
import argparse
import importlib
import json
import os
import sys
import time

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

from kit import bake, export, preview  # noqa: E402


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--only", nargs="*", help="component names (default: all in blender/components)")
    p.add_argument("--out", default=os.path.join(HERE, "out"))
    p.add_argument("--preview", default=os.path.join(ROOT, "previews"))
    p.add_argument("--no-preview", action="store_true")
    p.add_argument("--no-bake", action="store_true")
    return p.parse_args(argv)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def main():
    a = args()
    comp_dir = os.path.join(HERE, "components")
    names = a.only or sorted(f[:-3] for f in os.listdir(comp_dir) if f.endswith(".py") and not f.startswith("_"))
    os.makedirs(a.out, exist_ok=True)
    manifest_path = os.path.join(ROOT, "assets", "manifest.json")
    os.makedirs(os.path.dirname(manifest_path), exist_ok=True)
    manifest = json.load(open(manifest_path)) if os.path.exists(manifest_path) else {}

    for name in names:
        t0 = time.time()
        reset_scene()
        mod = importlib.import_module(f"components.{name}")
        importlib.reload(mod)
        root = mod.build()
        if not a.no_bake:
            bake.bake_contact_shadows(root)
        # Fewer draw calls for wall tablets. Tanks keep their parts: the runtime stretches them by node.
        if not getattr(mod, "STRETCH", None):
            export.merge_static(root, mod.REQUIRED_NODES)
        export.export_glb(root, os.path.join(a.out, f"{name}.glb"), mod.REQUIRED_NODES)
        manifest[name] = {"nodes": list(mod.REQUIRED_NODES), "portAxis": "+Y"}
        if getattr(mod, "STRETCH", None):
            manifest[name]["stretch"] = mod.STRETCH
        manifest[name].update(getattr(mod, "META", {}))
        if not a.no_preview:
            preview.render_turntable(root, os.path.join(a.preview, name))
        print(f"[build] {name}: {time.time() - t0:.1f}s")

    with open(manifest_path, "w") as f:
        json.dump(dict(sorted(manifest.items())), f, indent=2)


if __name__ == "__main__":
    main()
