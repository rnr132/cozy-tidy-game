"""Checks generated items and turns them into game files."""
import base64
import math
from pathlib import Path

import numpy as np
from PIL import Image

CELL = 6  # room units per shape cell; the same as in src/level/coverage.ts
PIXELS_PER_UNIT = 2.5  # enough to stay sharp when zoomed in


def _inner_edge(solid: np.ndarray, depth: int) -> np.ndarray:
    """Solid pixels within `depth` of the outside."""
    core = solid.copy()
    for _ in range(depth):
        p = np.pad(core, 1)
        core = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return solid & ~core


def _largest_share(solid: np.ndarray) -> float:
    """Share of the solid area that belongs to its largest connected part."""
    img = Image.fromarray((solid * 255).astype(np.uint8)).resize((160, 160), Image.Resampling.BOX)
    left = {(int(y), int(x)) for y, x in np.argwhere(np.asarray(img) > 60)}
    total, largest = len(left), 0
    while left:
        stack, size = [left.pop()], 0
        while stack:
            y, x = stack.pop()
            size += 1
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if (y + dy, x + dx) in left:
                        left.remove((y + dy, x + dx))
                        stack.append((y + dy, x + dx))
        largest = max(largest, size)
    return largest / total if total else 0


def check_item(img: Image.Image, palette: list[tuple[int, int, int]]) -> list[str]:
    """Problems that mean an item should be redone; empty when it is good."""
    px = np.asarray(img.convert("RGBA")).astype(np.int32)
    solid = px[..., 3] > 128
    if not solid.any():
        return ["the image is empty"]
    if solid[0, 0] and solid[0, -1] and solid[-1, 0] and solid[-1, -1]:
        return ["the background is not transparent"]
    problems = []
    if solid[:2].any() or solid[-2:].any() or solid[:, :2].any() or solid[:, -2:].any():
        problems.append("the item touches the image edge")
    if _largest_share(solid) < 0.97:
        problems.append("there is more than one object")
    edge = px[_inner_edge(solid, 4)][:, :3]
    if ((edge @ [0.299, 0.587, 0.114]) > 190).mean() > 0.25:
        problems.append("there is a light halo or no dark outline")
    sample = px[solid][:, :3][:: max(1, int(solid.sum()) // 4000)]
    nearest = np.sqrt(((sample[:, None] - np.array(palette)[None]) ** 2).sum(-1)).min(1)
    if nearest.mean() > 60:
        problems.append("the colours are far from the palette")
    return problems


def export_item(img: Image.Image, longest_units: int, out: Path) -> dict:
    """Trims, scales and saves an item. Returns its size in room units and its packed shape."""
    img = img.convert("RGBA")
    img = img.crop(img.getchannel("A").point(lambda a: 255 if a > 16 else 0).getbbox())
    scale = longest_units / max(img.size)
    w, h = (max(1, round(side * scale)) for side in img.size)
    out.parent.mkdir(parents=True, exist_ok=True)
    sprite = img.resize((round(w * PIXELS_PER_UNIT), round(h * PIXELS_PER_UNIT)), Image.Resampling.LANCZOS)
    sprite.save(out, "WEBP", quality=90, method=6)

    # The shape is centred on the sprite and covers whole cells.
    mw, mh = math.ceil(w / CELL), math.ceil(h / CELL)
    sheet = Image.new("L", (mw * CELL, mh * CELL), 0)
    alpha = img.getchannel("A").resize((w, h), Image.Resampling.BOX)
    sheet.paste(alpha, ((mw * CELL - w) // 2, (mh * CELL - h) // 2))
    cells = np.asarray(sheet.resize((mw, mh), Image.Resampling.BOX)) > 110
    bits = base64.b64encode(np.packbits(cells).tobytes()).decode()
    return {"w": w, "h": h, "mask": {"w": mw, "h": mh, "bits": bits}}
