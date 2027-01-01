"""Turns the salon pictures in art/ into game files: every sheet listed in art/salon-sheets.json
(one type per row, one look per column), the room, and the areas where clutter may lie."""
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
    # Navy, duck yellow and bow red are not in the sample but are asked for in the prompts, to add variety.
    return [tuple(flat[i:i + 3]) for i in range(0, 72, 3)] + [(66, 78, 115), (40, 48, 78), (250, 212, 66), (208, 52, 56)]


# How the room's picture sits in the room: units per picture pixel, and the height of its top edge in units.
ROOM_SCALE, ROOM_TOP, ROOM_H = 1.4, 255, 1920
ROOM_PIXELS_PER_UNIT = 1.25


def export_room() -> None:
    picture = Image.open(ROOT / "art/sheets/salon-room-wide.jpg").convert("RGB")
    k = ROOM_SCALE * ROOM_PIXELS_PER_UNIT
    w, h = round(picture.width * k), round(picture.height * k)
    picture = picture.resize((w, h), Image.Resampling.LANCZOS)
    room = Image.new("RGB", (w, round(ROOM_H * ROOM_PIXELS_PER_UNIT)))
    top = round(ROOM_TOP * ROOM_PIXELS_PER_UNIT)
    # Above and below, where the bins and buttons are, the wall and floor simply go on.
    room.paste(picture.crop((0, 4, w, 8)).resize((w, top + 8)), (0, 0))
    room.paste(picture.crop((0, h - 8, w, h - 4)).resize((w, room.height - top - h + 8)), (0, top + h - 8))
    room.paste(picture.crop((0, 4, w, h - 4)), (0, top + 4))
    # Slightly faded, so that the items stand out against it.
    faded = Image.blend(room, Image.new("RGB", room.size, (255, 246, 230)), 0.2)
    faded.save(OUT / "room.webp", "WEBP", quality=86, method=6)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    export_room()
    (OUT / "zones.json").write_text((ROOT / "art/salon-zones.json").read_text())
    specs = json.loads((ROOT / "art/salon-items.json").read_text())
    manifest = {"room": "room.webp", "items": {}}
    palette, bad = style_palette(), 0
    for name, types in json.loads((ROOT / "art/salon-sheets.json").read_text()).items():
        items = cut(Image.open(ROOT / "art/sheets" / name), len(types), 3)
        for i, img in enumerate(items):
            kind = types[i // 3]
            key = f"{kind}-{i % 3}"
            problems = check_item(img, palette)
            bad += bool(problems)
            manifest["items"][key] = {"file": f"{key}.webp", **export_item(img, specs[kind]["longest"], OUT / f"{key}.webp")}
            print(f"{key}: {img.width}x{img.height}", *problems, sep="  ")
    (OUT / "manifest.json").write_text(json.dumps(manifest))
    return bad


if __name__ == "__main__":
    sys.exit(main())
