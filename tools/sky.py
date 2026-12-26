"""Makes the sky pictures in sky/ from Poly Haven's cloud-only panoramas (CC0).

Keeps the sky and a strip below the horizon. Run it with Blender, which reads and writes the
pictures: blender -b --python tools/sky.py"""
import json
from pathlib import Path
from urllib.request import Request, urlopen

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
STORE = ROOT / ".blender" / "sky"
SKIES = {"day": "sunflowers_puresky", "dusk": "belfast_sunset_puresky", "night": "qwantani_moonrise_puresky"}
WIDTH, HEIGHT, KEEP = 4096, 2048, 1152


def read(url):
    with urlopen(Request(url, headers={"User-Agent": "asset-fetch/1.0"}), timeout=300) as reply:
        return reply.read()


STORE.mkdir(parents=True, exist_ok=True)
for name, source in SKIES.items():
    photo = STORE / f"{source}.jpg"
    if not photo.exists():
        photo.write_bytes(read(json.loads(read(f"https://api.polyhaven.com/files/{source}"))["tonemapped"]["url"]))
    whole = bpy.data.images.load(str(photo))
    whole.scale(WIDTH, HEIGHT)
    pixels = np.empty(WIDTH * HEIGHT * 4, dtype=np.float32)
    whole.pixels.foreach_get(pixels)
    pixels = pixels.reshape(HEIGHT, WIDTH, 4)  # the bottom row comes first
    light = pixels[HEIGHT // 2:, :, :3].sum(axis=2)
    column = np.unravel_index(np.argmax(light + np.roll(light, 3, 1) + np.roll(light, -3, 1)), light.shape)
    print(f"SKY {name}: brightest at {column[1] / WIDTH:.3f}, {column[0] / HEIGHT * 180:.0f} degrees up")
    part = bpy.data.images.new(name, WIDTH, KEEP)
    part.pixels.foreach_set(pixels[HEIGHT - KEEP:].ravel())
    part.file_format = "WEBP"
    part.save(filepath=str(ROOT / "sky" / f"{name}.webp"), quality=82)
