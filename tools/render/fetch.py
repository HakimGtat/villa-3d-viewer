"""Downloads the plants, surfaces and sky for the rendered pictures into .blender/assets.

Everything is CC0 from Poly Haven. These are the full-detail originals, far too heavy for
the web page, so they stay out of git. Run: python tools/render/fetch.py"""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

HOME = Path(__file__).resolve().parents[2] / ".blender" / "assets"
MODELS = ["grass_medium_01", "grass_medium_02", "grass_bermuda_01", "shrub_01", "shrub_04", "wild_rooibos_bush",
          "searsia_lucida", "jacaranda_tree", "tree_small_02", "island_tree_01",
          "namaqualand_boulder_05", "othonna_cerarioides", "fern_02"]
SURFACES = ["japanese_cedar_planks", "clean_pebbles", "white_plaster_02", "castle_wall_slates"]
# Surfaces of the outside, as separate pictures: colour, roughness, bumps and height.
MAPS = {"white_stucco": "4k", "concrete_floor_worn_001": "4k", "okoume_veneer": "4k", "teak_veneer": "4k", "brown_mud_leaves_01": "4k",
        "rock_face_04": "4k", "sandstone_cracks": "4k", "bark_willow": "2k", "rough_linen": "2k", "clean_asphalt": "4k"}
HDR_SKIES = ["kloofendal_48d_partly_cloudy_puresky", "qwantani_dusk_2_puresky", "qwantani_dusk_1_puresky", "industrial_sunset_02_puresky"]
SKIES = ["sunflowers_puresky", "belfast_sunset_puresky", "qwantani_moonrise_puresky"]


def read(url):
    with urlopen(Request(url, headers={"User-Agent": "asset-fetch/1.0"}), timeout=300) as reply:
        return reply.read()


def save(url, path, size):
    if path.exists() and path.stat().st_size == size:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(read(url))


def jobs(name, kind):
    files = json.loads(read(f"https://api.polyhaven.com/files/{name}"))
    if kind == "sky":
        file = files["hdri"]["8k"]["exr"]
        return [(file["url"], HOME / f"{name}.exr", file["size"])]
    if kind == "hdr":
        file = files["hdri"]["8k"]["hdr"]
        return [(file["url"], HOME / f"{name}.hdr", file["size"])]
    if kind == "maps":
        found = []
        for theirs, ours in (("Diffuse", "diff"), ("Rough", "rough"), ("nor_gl", "nor"), ("Displacement", "disp")):
            if theirs in files:
                file = files[theirs][MAPS[name]]["jpg"]
                found.append((file["url"], HOME / name / "textures" / f"{name}_{ours}.jpg", file["size"]))
        return found
    sizes = files["blend"]
    file = sizes[next(s for s in (("2k", "1k") if kind == "model" else ("4k", "2k")) if s in sizes)]["blend"]
    found = [(file["url"], HOME / name / f"{name}.blend", file["size"])]
    for place, extra in file.get("include", {}).items():
        target = (HOME / name / place).resolve()
        if not target.is_relative_to(HOME / name):
            raise ValueError(f"Unexpected path in {name}: {place}")
        found.append((extra["url"], target, extra["size"]))
    return found


if __name__ == "__main__":
    wanted = [(n, "model") for n in MODELS] + [(n, "surface") for n in SURFACES] + [(n, "sky") for n in SKIES]
    wanted += [(n, "maps") for n in MAPS] + [(n, "hdr") for n in HDR_SKIES]
    with ThreadPoolExecutor(8) as pool:
        lists = pool.map(lambda w: jobs(*w), wanted)
        everything = [job for found in lists for job in found]
        print(f"{len(everything)} files, {sum(j[2] for j in everything) / 1e6:.0f} MB", flush=True)
        list(pool.map(lambda job: save(*job), everything))
    print("Done", file=sys.stderr)
