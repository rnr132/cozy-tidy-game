"""Lays item pictures side by side for a check by eye: contact_sheet.py OUT.png IMAGE..."""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw


def sheet(paths: list[Path], out: Path, cell: int = 220, columns: int = 6) -> Path:
    rows = math.ceil(len(paths) / columns)
    page = Image.new("RGB", (columns * cell, rows * (cell + 22)), (236, 226, 208))
    draw = ImageDraw.Draw(page)
    for i, path in enumerate(paths):
        x, y = (i % columns) * cell, (i // columns) * (cell + 22)
        img = Image.open(path).convert("RGBA")
        img.thumbnail((cell - 16, cell - 16))
        page.paste(img, (x + (cell - img.width) // 2, y + (cell - img.height) // 2), img)
        draw.text((x + 8, y + cell), path.stem, fill=(70, 50, 40))
    page.save(out)
    return out


if __name__ == "__main__":
    sheet([Path(p) for p in sys.argv[2:]], Path(sys.argv[1]))
