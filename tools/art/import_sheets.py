"""Cuts every sheet listed in art/salon-sheets.json (one type per row, one look per column) into game files."""
import json
import sys
from pathlib import Path

from PIL import Image

from cut_sheet import cut
from process import check_item, export_item

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/art/salon"


def style_palette() -> list[tuple[int, int, int]]:
    img = Image.open(ROOT / "art/style/b-bright.jpg").convert("RGB").resize((400, 400)).quantize(24)
    flat = img.getpalette()[:72]
    # Navy is not in the sample but is asked for in the prompts, to add variety.
    return [tuple(flat[i:i + 3]) for i in range(0, 72, 3)] + [(66, 78, 115), (40, 48, 78)]


def main() -> int:
    specs = json.loads((ROOT / "art/salon-items.json").read_text())
    manifest = json.loads((OUT / "manifest.json").read_text())
    palette, bad = style_palette(), 0
    for name, types in json.loads((ROOT / "art/salon-sheets.json").read_text()).items():
        items = cut(Image.open(ROOT / "art/sheets" / name), len(types), 3)
        for i, img in enumerate(items):
            kind = types[i // 3]
            key = f"{kind}-{i % 3}"
            problems = check_item(img.resize((img.width, img.height)), palette)
            bad += bool(problems)
            manifest["items"][key] = {"file": f"{key}.webp", **export_item(img, specs[kind]["longest"], OUT / f"{key}.webp")}
            print(f"{key}: {img.width}x{img.height}", *problems, sep="  ")
    (OUT / "manifest.json").write_text(json.dumps(manifest))
    return bad


if __name__ == "__main__":
    sys.exit(main())
