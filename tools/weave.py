"""Draws the woven wicker of the garden seats: models/textures/wicker.webp and wicker_n.webp.

  python tools/weave.py        (needs numpy and Pillow)

Flat strands go over two and under two, as in the architect's pictures of the terrace. One copy
covers 0.2 metre and repeats without a seam.
"""
from pathlib import Path

import numpy as np
from PIL import Image

SIZE, STRANDS = 512, 16
OUT = Path(__file__).resolve().parents[1] / "models/textures"
rng = np.random.default_rng(3)

v, u = np.mgrid[0:SIZE, 0:SIZE] / SIZE * STRANDS
column, row = u.astype(int) % STRANDS, v.astype(int) % STRANDS


def strands(across, along, lane, step):
    """Height and colour of the strands that run one way. `step` says where each dips under."""
    round_ = np.sqrt(np.clip(1 - ((across % 1 - 0.5) / 0.46) ** 2, 0, 1))
    wave = np.sin((along + lane * step - 0.5) * np.pi / 2 + np.pi / 4)
    tone = rng.uniform(0.72, 1.2, STRANDS)[lane]
    fibre = 1 + 0.1 * np.sin(across * 2 * np.pi * 5 + rng.uniform(0, 6, STRANDS)[lane])
    return round_ * 0.5 + wave * 0.55 - (round_ == 0) * 2, tone * fibre * (0.55 + 0.45 * round_)


high_a, tone_a = strands(v, u, row, 1)
high_b, tone_b = strands(u, v, column, 1)
high_b = high_b - 2 * 0.55 * np.sin((v + column - 0.5) * np.pi / 2 + np.pi / 4)  # the other way round
over = high_a > high_b
height = np.clip(np.where(over, high_a, high_b), -0.7, None)
tone = np.where(over, tone_a, tone_b) * np.clip(0.55 + 0.5 * height, 0.18, 1.1)

color = np.array([138, 104, 78]) * tone[..., None]
Image.fromarray(np.clip(color, 0, 255).astype(np.uint8)).save(OUT / "wicker.webp", quality=82, method=6)

slope = 7.0
dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * slope
dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * slope
normal = np.stack([-dx, dy, np.ones_like(dx)], -1)
normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
Image.fromarray(((normal * 0.5 + 0.5) * 255).astype(np.uint8)).save(OUT / "wicker_n.webp", quality=88, method=6)
