"""Makes surfaces from the CC0 pictures already in this repository, so nothing is downloaded.

  python tools/surfaces.py          (needs numpy and Pillow)

  naturaloak  wide pale oak planks, cut from models/textures/oak_veneer_01
  limestone   large quiet floor tiles, from textures/concrete
  doorwood    dark upright boards for the outer doors, from models/textures/oak_veneer_01
  stucco      the relief of rough outdoor plaster
  paving      warm slabs and cobbles in front of the house, from textures/concrete
  siding      painted timber boards for outer walls
  brick, rubble         brick and natural stone for outer walls
  shingle, claytile, seam   roofs: flat shingles, clay tiles, metal sheets with raised seams
It also makes models/textures/soft_linen and soft_linen_n: rough_linen with soft creases, and
wool_boucle, the light and shade of its relief.

Every picture repeats without a seam. The sizes in metres are `scale` in src/materials.js."""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SIZE = 1024
rng = np.random.default_rng(12)


def read(path):
    picture = Image.open(ROOT / path).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
    return np.asarray(picture, dtype=np.float32) / 255


def grey(picture):
    return picture @ np.array([0.3, 0.6, 0.1], dtype=np.float32)


def noise(rough_to, fine_to, seed):
    """Seamless clouds between -1 and 1, holding details of these numbers of waves per picture."""
    r = np.random.default_rng(seed)
    f = np.fft.fftfreq(SIZE) * SIZE
    far = np.hypot(*np.meshgrid(f, f))
    keep = (far >= rough_to) & (far <= fine_to)
    waves = np.fft.fft2(r.normal(size=(SIZE, SIZE))) * keep / np.maximum(far, 1)
    out = np.fft.ifft2(waves).real
    return (out / np.abs(out).max()).astype(np.float32)


def crop(source, wide, tall):
    """A random piece of a seamless picture, sometimes mirrored."""
    x, y = rng.integers(SIZE, size=2)
    piece = np.take(np.take(source, np.arange(y, y + tall) % SIZE, 0), np.arange(x, x + wide) % SIZE, 1)
    piece = piece[:, ::-1] if rng.random() < 0.5 else piece
    return piece[::-1] if rng.random() < 0.5 else piece


def paint(shade, dark, light):
    """Turns a picture of light and dark into colours between two."""
    dark, light = (np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float32) / 255 for c in (dark, light))
    return dark + (light - dark) * np.clip(shade, 0, 1)[..., None]


def relief(height, metres, strength=1.0):
    """The normal map of a height map in metres."""
    step = metres / SIZE
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * step) * strength
    dy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) / (2 * step) * strength
    n = np.stack([-dx, -dy, np.ones_like(dx)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * 0.5 + 0.5


def save(folder, color, normal, rough):
    out = ROOT / "textures" / folder
    out.mkdir(exist_ok=True)
    pictures = {"color": color, "normal": normal, "roughness": np.repeat(rough[..., None], 3, -1)}
    for name, data in pictures.items():
        picture = Image.fromarray((np.clip(data, 0, 1) * 255).round().astype(np.uint8))
        size = SIZE if name != "roughness" else 256
        picture.resize((size, size), Image.LANCZOS).save(out / f"{name}.webp", quality=86 if name == "color" else 72, method=6)
    Image.fromarray((color[:512, :512].clip(0, 1) * 255).astype(np.uint8)).resize((96, 96), Image.LANCZOS).save(out / "swatch.webp", quality=80)
    print(folder, "#%02x%02x%02x" % tuple(int(v * 255) for v in color.mean((0, 1))))


def edges(tall, wide, soft):
    """How far each pixel is from the rim of a piece: 0 at the rim, 1 from `soft` pixels in."""
    y = np.minimum(np.arange(tall), np.arange(tall)[::-1])[:, None]
    x = np.minimum(np.arange(wide), np.arange(wide)[::-1])[None]
    return np.clip(np.minimum(x, y) / soft, 0, 1)


def put(target, x, y, piece):
    ys = np.arange(y, y + piece.shape[0]) % SIZE
    xs = np.arange(x, x + piece.shape[1]) % SIZE
    target[np.ix_(ys, xs)] = piece


def boards(folder, metres, count, lengths, dark, light, vary, groove, rough, soft, seam, ends=True):
    """Boards running up the picture, each cut from another part of the veneer."""
    veneer = grey(read("models/textures/oak_veneer_01.webp"))
    veneer = (veneer - veneer.mean()) / veneer.std()
    color = np.zeros((SIZE, SIZE, 3), np.float32)
    height = np.zeros((SIZE, SIZE), np.float32)
    lines = np.linspace(0, SIZE, count + 1).round().astype(int)
    for a, b in zip(lines, lines[1:]):
        start = at = int(rng.integers(SIZE))
        while at < start + SIZE:
            left = start + SIZE - at
            tall = min(left, int(rng.uniform(*lengths) / metres * SIZE))
            tall = left if left - tall < 0.3 / metres * SIZE else tall
            wide = b - a
            grain = crop(veneer, wide, tall)
            piece = paint(0.5 + soft * grain + rng.normal() * vary, dark, light)
            piece *= 1 + rng.normal() * 0.012 * np.array([1, 0, -1.5])
            rim = edges(tall, wide, 1.6) if ends else np.repeat(edges(9, wide, 1.6)[4:5], tall, 0)
            put(color, a, at, (piece * (seam + (1 - seam) * rim)[..., None]).astype(np.float32))
            put(height, a, at, (groove * rim + 0.00006 * grain).astype(np.float32))
            at += tall
    shade = grey(color)
    save(folder, color, relief(height, metres), np.clip(rough - 0.25 * (shade - shade.mean()) + 0.05 * noise(2, 12, 3), 0, 1))


def limestone(metres=3.0, across=3, down=5):
    """Tiles of 1 m by 60 cm, laid in half bond."""
    base = grey(read("textures/concrete/color.webp"))
    base = (base - base.mean()) / base.std()
    color = np.zeros((SIZE, SIZE, 3), np.float32)
    height = np.zeros((SIZE, SIZE), np.float32)
    rows = np.linspace(0, SIZE, down + 1).round().astype(int)
    for j, (y0, y1) in enumerate(zip(rows, rows[1:])):
        cols = np.linspace(0, SIZE, across + 1).round().astype(int) + j * SIZE // across // 2
        for x0, x1 in zip(cols, cols[1:]):
            tall, wide = y1 - y0, x1 - x0
            piece = paint(0.5 + 0.13 * crop(base, wide, tall) + rng.normal() * 0.09, "#aaa498", "#dcd7cc")
            rim = edges(tall, wide, 1.4)
            put(color, x0 % SIZE, y0, (piece * (0.8 + 0.2 * rim)[..., None]).astype(np.float32))
            put(height, x0 % SIZE, y0, (0.0008 * rim).astype(np.float32))
    color *= (1 + 0.05 * noise(2, 40, 8) + 0.05 * noise(60, 300, 9))[..., None]
    save("limestone", color, relief(height, metres), 0.42 + 0.14 * noise(2, 30, 4))


def stucco(metres=1.6):
    """Rough white plaster: broad trowel marks with a coarse grain on top. Only the relief is
    kept, because every style paints it in its own colour."""
    trowel = np.abs(noise(3, 22, 51)) ** 0.8
    height = 0.012 * trowel + 0.0045 * noise(20, 90, 52) + 0.0028 * noise(90, 300, 53)
    picture = Image.fromarray((relief(height, metres) * 255).clip(0, 255).astype(np.uint8))
    (ROOT / "textures/stucco").mkdir(exist_ok=True)
    picture.save(ROOT / "textures/stucco/normal.webp", quality=60, method=6)


def paving(metres=2.4):
    """Warm stone slabs with strips of small cobbles between them, a little wet."""
    base = grey(read("textures/concrete/color.webp"))
    base = (base - base.mean()) / base.std()
    color = np.zeros((SIZE, SIZE, 3), np.float32)
    height = np.zeros((SIZE, SIZE), np.float32)
    strip = int(0.16 / metres * SIZE)
    half = SIZE // 2

    def stone(x, y, wide, tall, tones, top, vary, soft):
        rim = edges(tall, wide, soft) ** 0.6
        piece = paint(0.5 + 0.16 * crop(base, wide, tall) + rng.normal() * vary, *tones)
        put(color, x, y, (piece * (0.45 + 0.55 * rim)[..., None]).astype(np.float32))
        put(height, x, y, (top * rim).astype(np.float32))

    slab = [("#8d6f58", "#c6a488"), ("#947a66", "#cbb098"), ("#86634b", "#c0987a")]
    for j in range(2):
        for i in range(2):
            wide = half - strip
            x, y = i * half, j * half
            cut = int(wide * rng.uniform(0.42, 0.62))
            stone(x, y, cut, wide, slab[rng.integers(3)], 0.004, 0.1, 3)
            stone(x + cut, y, wide - cut, wide, slab[rng.integers(3)], 0.004, 0.1, 3)
    small = [("#6f5c4d", "#b09a86"), ("#7d6a5b", "#c4b09c"), ("#5f5148", "#9b8878")]
    size = strip // 3
    for line in range(2):
        for row in range(3):
            for at in range(0, SIZE, size):
                for x, y in [(at, line * half + half - strip + row * size), (line * half + half - strip + row * size, at)]:
                    stone(x, y, size, size, small[rng.integers(3)], 0.006, 0.14, 7)
    wet = noise(1, 7, 61)
    color *= (1 + 0.1 * noise(2, 30, 62) - 0.12 * np.clip(wet * 2, 0, 1))[..., None]
    save("paving", color, relief(height + 0.0004 * noise(20, 200, 63), metres), np.clip(0.42 - 0.5 * wet + 0.1 * noise(20, 200, 64), 0.12, 0.8))


# The outer walls and roofs. Siding, shingle and seam are pale grey, because a house or a style
# gives them its own colour.

def facing(folder, color, height, metres):
    """A surface that is equally dull everywhere: a colour and a relief."""
    out = ROOT / "textures" / folder
    out.mkdir(exist_ok=True)
    for name, data, quality in (("color", color, 82), ("normal", relief(height, metres), 68)):
        Image.fromarray((np.clip(data, 0, 1) * 255).round().astype(np.uint8)).save(out / f"{name}.webp", quality=quality, method=6)
    print(folder, "#%02x%02x%02x" % tuple(int(v * 255) for v in color.mean((0, 1))))


def grid(columns, rows):
    """For each pixel its row and its place in a cell, 0 to 1, from the top left."""
    y, x = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32) / SIZE
    return (y * rows).astype(int), (y * rows) % 1, x * columns


def each(ids, seed):
    """A steady random number from -1 to 1 for every piece."""
    return np.random.default_rng(seed).uniform(-1, 1, 4096)[ids % 4096].astype(np.float32)


def siding(metres=1.6, count=10):
    row, down, _ = grid(1, count)
    grain = np.repeat(noise(1, 400, 71)[:, :8].mean(1)[:, None], SIZE, 1)
    shade = 0.93 + 0.012 * each(row, 72) + 0.02 * noise(2, 60, 73) + 0.02 * grain
    shade *= 1 - 0.42 * np.clip(1 - down / 0.07, 0, 1)  # the shadow under the board above
    facing("siding", np.repeat(shade[..., None], 3, -1), 0.011 * down + 0.0003 * grain, metres)


def brick(metres=1.8, across=8, rows=24):
    row, down, x = grid(across, rows)
    x = x + 0.5 * (row % 2)
    ids = row * across + x.astype(int) % across
    wide, tall = metres / across, metres / rows
    rim = np.minimum(np.minimum(x % 1, 1 - x % 1) * wide, np.minimum(down, 1 - down) * tall) + 0.0016 * noise(20, 160, 81)
    face = np.clip((rim - 0.0045) / 0.003, 0, 1)
    tone = 0.5 + 0.3 * each(ids, 82) + 0.35 * noise(6, 300, 83)
    color = paint(tone, "#7c4031", "#b5705a") * face[..., None] + paint(0.5 + noise(30, 300, 84), "#b3a899", "#cfc6b8") * (1 - face[..., None])
    facing("brick", color, 0.007 * face + 0.0016 * noise(20, 300, 85), metres)


def rubble(metres=2.4, across=9, rows=15):
    """Stones of every size in rough rows: each pixel belongs to the nearest of many points."""
    r = np.random.default_rng(91)
    y, x = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32) / SIZE
    x, y = x + 0.006 * noise(3, 30, 92), y + 0.006 * noise(3, 30, 93)
    first, second, ids = np.full((SIZE, SIZE), 9, np.float32), np.full((SIZE, SIZE), 9, np.float32), np.zeros((SIZE, SIZE), int)
    for j in range(rows):
        for i in range(across):
            px, py = (i + 0.5 * (j % 2) + r.uniform(-0.28, 0.28)) / across, (j + r.uniform(-0.2, 0.2)) / rows
            dx, dy = np.abs(x - px) % 1, np.abs(y - py) % 1
            far = np.maximum(np.minimum(dx, 1 - dx) * across, np.minimum(dy, 1 - dy) * rows * 0.95) + 0.25 * np.hypot(np.minimum(dx, 1 - dx) * across, np.minimum(dy, 1 - dy) * rows)
            closer = far < first
            second = np.where(closer, first, np.minimum(second, far))
            ids, first = np.where(closer, j * across + i, ids), np.minimum(first, far)
    face = np.clip((second - first - 0.05) / 0.16, 0, 1) ** 0.6
    tone = 0.5 + 0.32 * each(ids, 94) + 0.4 * noise(4, 200, 95)
    color = paint(tone, "#7f776b", "#cbbfac") * (1 + 0.05 * each(ids, 96)[..., None] * np.array([1, 0, -1.3]))
    color = color * face[..., None] + paint(0.5 + noise(30, 300, 97), "#94897a", "#b3a897") * (1 - face[..., None])
    facing("rubble", color, 0.02 * face + 0.006 * noise(8, 200, 98), metres)


def shingle(metres=2.0, across=10, rows=12):
    row, down, x = grid(across, rows)
    x = x + 0.5 * (row % 2) + 0.12 * each(row, 101)
    ids = row * across + np.floor(x).astype(int) % across
    gap = np.clip(np.minimum(x % 1, 1 - x % 1) * metres / across / 0.004, 0, 1)
    shade = (0.8 + 0.1 * each(ids, 102) + 0.12 * noise(20, 400, 103)) * (0.55 + 0.45 * gap) * (1 - 0.45 * np.clip(1 - down / 0.08, 0, 1))
    facing("shingle", np.repeat(shade[..., None], 3, -1), 0.009 * down * gap + 0.0012 * noise(30, 400, 104), metres)


def claytile(metres=1.8, across=8, rows=6):
    row, down, x = grid(across, rows)
    ids = row * across + x.astype(int) % across
    bow = np.abs(np.sin((x % 1) * np.pi))  # one round back for each tile, with a groove between
    color = paint(0.5 + 0.3 * each(ids, 111) + 0.35 * noise(5, 200, 112), "#94492f", "#cf8560")
    color *= ((0.5 + 0.5 * np.clip(bow * 2.2, 0, 1)) * (1 - 0.45 * np.clip(1 - down / 0.06, 0, 1)))[..., None]
    facing("claytile", color, 0.032 * bow + 0.014 * down, metres)


def seam(metres=1.8, across=4):
    _, _, x = grid(across, 1)
    near = np.minimum(x % 1, 1 - x % 1) * metres / across
    ridge = np.clip((0.014 - near) / 0.006, 0, 1)
    shade = 0.88 + 0.03 * noise(1, 12, 121) + 0.06 * ridge - 0.2 * np.exp(-((near - 0.017) / 0.005) ** 2)
    facing("seam", np.repeat(shade[..., None], 3, -1), 0.014 * ridge + 0.0008 * noise(1, 8, 122), metres)


def creases(metres=1.0):
    """Loose cloth: short soft ridges running every way, over two copies of the linen weave."""
    weave = read("models/textures/rough_linen_n.webp") * 2 - 1
    small = np.asarray(Image.fromarray(((weave + 1) * 127.5).astype(np.uint8)).resize((SIZE // 2, SIZE // 2), Image.LANCZOS), np.float32) / 127.5 - 1
    weave = np.tile(small, (2, 2, 1))
    ridges = sum((1 - np.abs(noise(2, 9 + 3 * k, 30 + k)) * 5).clip(0, 1) ** 2 for k in range(3)) / 3
    height = 0.0045 * ridges + 0.005 * noise(2, 7, 40)
    n = relief(height, metres) * 2 - 1
    n[..., :2] += weave[..., :2] * 0.9
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    Image.fromarray(((n + 1) * 127.5).clip(0, 255).astype(np.uint8)).save(ROOT / "models/textures/soft_linen_n.webp", quality=72, method=6)
    # The colour is the same cloth with a little shade in the hollows and beside the ridges.
    thread = Image.open(ROOT / "models/textures/rough_linen.webp").convert("RGB").resize((SIZE // 2, SIZE // 2), Image.LANCZOS)
    cloth = np.tile(np.asarray(thread, np.float32) / 255, (2, 2, 1))
    slope = np.roll(height, 5, 0) + np.roll(height, 5, 1) - 2 * height
    shade = 1 + (14 * (height - height.mean())).clip(-0.07, 0.04) - (12 * slope).clip(-0.03, 0.06)
    cloth = (cloth * 1.06 * shade[..., None]).clip(0, 1)
    Image.fromarray((cloth * 255).astype(np.uint8)).save(ROOT / "models/textures/soft_linen.webp", quality=80, method=6)
    # The loops of boucle wool: pale on top, darker between them.
    loops = read("models/textures/wool_boucle_n.webp")[..., 2]
    loops = np.clip((loops - loops.mean()) / loops.std(), -2.2, 1)
    grey_loops = np.repeat((0.93 + 0.07 * loops)[..., None], 3, -1).clip(0, 1)
    Image.fromarray((grey_loops * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(ROOT / "models/textures/wool_boucle.webp", quality=78, method=6)


if __name__ == "__main__":
    creases()
    boards("naturaloak", 2.4, 12, (1.2, 2.4), "#a08362", "#dcc3a1", 0.06, 0.0009, 0.5, 0.11, 0.78)
    boards("doorwood", 1.44, 12, (3, 4), "#30241b", "#6e543f", 0.1, 0.004, 0.5, 0.15, 0.4, ends=False)
    limestone()
    stucco()
    paving()
    for facade in (siding, brick, rubble, shingle, claytile, seam):
        facade()
