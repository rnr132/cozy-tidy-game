"""Cuts a sheet of items on a flat magenta background into transparent pictures."""
import numpy as np
from PIL import Image

MARGIN = 6


def remove_magenta(img: Image.Image) -> np.ndarray:
    """RGBA pixels. Edge pixels are a blend of item and background, so the background part is taken out."""
    px = np.asarray(img.convert("RGB")).astype(np.float32)
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    # How magenta a pixel is: 1 for the background, about 0 for any colour the items use.
    magenta = np.clip((np.minimum(r, b) - g) / 255, 0, 1)
    alpha = np.clip((1 - magenta - 0.12) / 0.76, 0, 1)
    share = np.maximum(alpha, 0.05)[..., None]
    colour = (px - (1 - share) * np.array([255, 0, 255], np.float32)) / share
    colour = np.clip(colour, 0, 255)
    excess = np.maximum(np.minimum(colour[..., 0], colour[..., 2]) - colour[..., 1] - 8, 0)
    colour[..., 0] -= excess
    colour[..., 2] -= excess
    return np.dstack([colour, alpha * 255]).round().astype(np.uint8)


def _parts(solid: np.ndarray) -> list[tuple[int, int, int, int, int]]:
    """Connected parts as (pixels, left, top, right, bottom), found on a quarter-size copy."""
    h, w = solid.shape
    small = solid[: h // 4 * 4, : w // 4 * 4].reshape(h // 4, 4, w // 4, 4).any((1, 3))
    seen = np.zeros_like(small)
    parts = []
    for y, x in np.argwhere(small):
        if seen[y, x]:
            continue
        stack, cells = [(y, x)], []
        seen[y, x] = True
        while stack:
            cy, cx = stack.pop()
            cells.append((cy, cx))
            for ny in range(max(0, cy - 1), min(small.shape[0], cy + 2)):
                for nx in range(max(0, cx - 1), min(small.shape[1], cx + 2)):
                    if small[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
        ys, xs = [c[0] for c in cells], [c[1] for c in cells]
        parts.append((len(cells), min(xs) * 4, min(ys) * 4, max(xs) * 4 + 4, max(ys) * 4 + 4))
    return parts


def cut(img: Image.Image, rows: int, columns: int) -> list[Image.Image]:
    """One picture per cell in reading order. Each part belongs to the cell its middle is in."""
    px = remove_magenta(img)
    h, w = px.shape[:2]
    boxes: dict[tuple[int, int], list[int]] = {}
    for size, left, top, right, bottom in _parts(px[..., 3] > 128):
        if size < 60:  # specks
            continue
        cell = (int((top + bottom) / 2 / h * rows), int((left + right) / 2 / w * columns))
        old = boxes.get(cell, [left, top, right, bottom])
        boxes[cell] = [min(old[0], left), min(old[1], top), max(old[2], right), max(old[3], bottom)]
    items = []
    for row in range(rows):
        for column in range(columns):
            if (row, column) not in boxes:
                raise ValueError(f"No item found in row {row + 1}, column {column + 1}")
            left, top, right, bottom = boxes[row, column]
            box = (max(0, left - MARGIN), max(0, top - MARGIN), min(w, right + MARGIN), min(h, bottom + MARGIN))
            items.append(Image.fromarray(px[box[1]:box[3], box[0]:box[2]], "RGBA"))
    return items
