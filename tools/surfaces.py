"""Makes surfaces from the CC0 pictures already in this repository, so nothing is downloaded.

  python tools/surfaces.py          (needs numpy and Pillow)

  naturaloak  wide pale oak planks, cut from models/textures/oak_veneer_01
  limestone   large quiet floor tiles, from textures/concrete
  splitstone  stacked split stone for the outer walls, from textures/concrete
  cedar       upright cedar boards, from models/textures/oak_veneer_01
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


def boards(folder, metres, count, lengths, dark, light, vary, groove, rough, soft, seam):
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
            rim = edges(tall, wide, 1.6)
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


def splitstone(metres=2.4):
    """Long flat stones in courses of uneven height, broken on the front."""
    base = grey(read("textures/concrete/color.webp"))
    base = (base - base.mean()) / base.std()
    color = np.zeros((SIZE, SIZE, 3), np.float32) + 0.13
    height = np.zeros((SIZE, SIZE), np.float32)
    chips = noise(14, 260, 5)
    tones = [("#8d857a", "#cfc7ba"), ("#a0968a", "#ddd5c6"), ("#7b7770", "#b9b4aa"), ("#94887a", "#d3c7b3"), ("#b0a99d", "#e6e0d4")]
    chance = [0.28, 0.28, 0.16, 0.12, 0.16]
    y = 0
    while y < SIZE:
        tall = int(rng.uniform(0.035, 0.095) / metres * SIZE)
        tall = SIZE - y if SIZE - y - tall < 0.035 / metres * SIZE else tall
        start = x = int(rng.integers(SIZE))
        while x < start + SIZE:
            left = start + SIZE - x
            wide = int(rng.uniform(0.12, 0.5) / metres * SIZE)
            wide = left if left - wide < 0.1 / metres * SIZE else wide
            rim = edges(tall, wide, 5) ** 0.6
            face = crop(chips, wide, tall)
            tone = tones[rng.choice(len(tones), p=chance)]
            piece = paint(0.5 + 0.12 * crop(base, wide, tall) + 0.55 * face + rng.normal() * 0.13, *tone)
            tilt = np.linspace(-1, 1, tall)[:, None] * rng.uniform(-0.004, 0.004) + np.linspace(-1, 1, wide)[None] * rng.uniform(-0.005, 0.005)
            put(color, x, y, (piece * (0.3 + 0.7 * rim)[..., None]).astype(np.float32))
            put(height, x, y, (rim * (0.012 + rng.uniform(0, 0.012) + tilt + 0.016 * face)).astype(np.float32))
            x += wide
        y += tall
    # The stone above keeps the light off the joint below it.
    above = np.maximum.reduce([np.roll(height, k, 0) - 0.0016 * k for k in range(1, 9)])
    color *= (1 - 0.55 * np.clip((above - height) / 0.02, 0, 1))[..., None]
    save("splitstone", color, relief(height, metres, 0.8), 0.88 + 0.08 * chips)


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
    boards("cedar", 1.44, 12, (3, 4), "#5a3018", "#b9784a", 0.1, 0.004, 0.62, 0.15, 0.4)
    limestone()
    splitstone()
