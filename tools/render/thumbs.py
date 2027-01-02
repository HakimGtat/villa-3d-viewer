"""Makes the small pictures for the strip on renders.html: a thumbs/<name>.webp beside every picture.
Run: .blender/blender-5.3.1-windows-x64/blender.exe -b --python tools/render/thumbs.py"""
from pathlib import Path

import bpy

FOLDER = Path(__file__).resolve().parents[2] / "renders"
for path in sorted([*FOLDER.glob("*.jpg"), *FOLDER.glob("*/*.jpg")]):
    (path.parent / "thumbs").mkdir(exist_ok=True)
    picture = bpy.data.images.load(str(path))
    picture.scale(320, 180)
    picture.file_format = "WEBP"
    picture.save(filepath=str(path.parent / "thumbs" / f"{path.stem}.webp"), quality=80)
