"""Downloads what the pictures need into .blender/assets: scanned furniture, plants and
trees, surfaces and garden photos. All CC0, from Poly Haven and ambientCG.
ROOMS_CREDITS.md lists them. Run: python tools/render/room_fetch.py"""
import io
import json
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

HOME = Path(__file__).resolve().parents[2] / ".blender" / "assets"
MODELS = {  # name: size of its textures
    "modern_arm_chair_01": "4k", "ceramic_vase_01": "2k", "ceramic_vase_02": "2k", "ceramic_vase_04": "2k",
    "pachira_aquatica_01": "2k", "island_tree_03": "2k", "decorative_book_set_01": "2k", "wooden_bowl_01": "2k",
    "wooden_bowl_02": "2k", "wooden_cutting_board": "2k", "tea_set_01": "2k", "lemon": "1k",
    "tree_small_02": "2k", "jacaranda_tree": "2k", "searsia_lucida": "2k",  # for outside.py
}
SURFACES = {
    "white_oak_veneer": "4k", "black_oak_veneer": "4k", "rough_linen": "2k", "poly_wool_herringbone": "2k",
    "curly_teddy_natural": "4k", "caban": "2k", "smooth_concrete_floor": "4k",
}
SKIES = ["studio_garden"]
PHOTOS = ["shudu_lake"]  # the print in the gents' salon is cut out of this panorama
AMBIENT = {"Marble012": "4K-JPG", "Fabric045": "2K-JPG", "Fabric030": "2K-JPG", "Fabric061": "2K-JPG"}


def read(url):
    with urlopen(Request(url, headers={"User-Agent": "asset-fetch/1.0"}), timeout=300) as reply:
        return reply.read()


def save(url, path, size):
    if path.exists() and path.stat().st_size == size:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(read(url))


def within(folder, name):
    target = (folder / name).resolve()
    if not target.is_relative_to(folder.resolve()):
        raise ValueError(f"Unexpected path: {name}")
    return target


def jobs(name, kind, size):
    files = json.loads(read(f"https://api.polyhaven.com/files/{name}"))
    if kind == "sky":
        file = files["hdri"][size]["hdr"]
        return [(file["url"], HOME / name / f"{name}.hdr", file["size"])]
    if kind == "photo":
        file = files["tonemapped"]
        return [(file["url"], HOME / name / f"{name}.jpg", file["size"])]
    if kind == "surface":
        found = []
        for part in ("Diffuse", "Rough", "nor_gl", "Displacement"):
            if part in files:
                file = files[part].get(size, files[part]["2k"])["jpg"]
                found.append((file["url"], HOME / name / f"{part}.jpg", file["size"]))
        return found
    sizes = files["blend"]
    file = sizes[size if size in sizes else "2k"]["blend"]
    found = [(file["url"], HOME / name / f"{name}.blend", file["size"])]
    return found + [(extra["url"], within(HOME / name, place), extra["size"]) for place, extra in file.get("include", {}).items()]


def ambient(item):
    name, size = item
    folder = HOME / name
    if folder.exists() and any(folder.glob("*Color*")):
        return
    folder.mkdir(parents=True, exist_ok=True)
    pack = zipfile.ZipFile(io.BytesIO(read(f"https://ambientcg.com/get?file={name}_{size}.zip")))
    for file in pack.namelist():
        if file.lower().endswith(".jpg") and "NormalDX" not in file:
            within(folder, Path(file).name).write_bytes(pack.read(file))


if __name__ == "__main__":
    wanted = [(n, "model", s) for n, s in MODELS.items()] + [(n, "surface", s) for n, s in SURFACES.items()] + [(n, "sky", "8k") for n in SKIES] + [(n, "photo", None) for n in PHOTOS]
    with ThreadPoolExecutor(8) as pool:
        everything = [job for found in pool.map(lambda w: jobs(*w), wanted) for job in found]
        print(f"{len(everything)} files, {sum(j[2] for j in everything) / 1e6:.0f} MB", flush=True)
        list(pool.map(lambda job: save(*job), everything))
        list(pool.map(ambient, AMBIENT.items()))
    print("Done", file=sys.stderr)
