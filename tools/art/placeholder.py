"""Plain stand-in shapes, so the game can be built before the real art exists."""
import json
from pathlib import Path

from PIL import Image, ImageDraw

from process import export_item

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/art/salon"
INK = (74, 48, 36)
LOOKS = [(224, 122, 95), (129, 178, 154), (242, 204, 143)]
W = 30


def draw(kind: str, c: tuple) -> Image.Image:
    img = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    k = dict(fill=c, outline=INK, width=W)
    pale = dict(fill=(250, 240, 220), outline=INK, width=W)
    if kind == "hair-dryer":
        d.polygon([(470, 480), (640, 480), (600, 900), (470, 900)], fill=c, outline=INK, width=W)
        d.rounded_rectangle((120, 200, 800, 520), 150, **k); d.rectangle((60, 260, 180, 460), **pale)
    elif kind == "hairbrush":
        d.rounded_rectangle((80, 330, 620, 640), 150, **k); d.rounded_rectangle((590, 430, 960, 540), 50, **pale)
    elif kind == "scissors":
        d.line([(120, 200), (640, 620)], INK, 90); d.line([(120, 620), (640, 200)], INK, 90)
        d.ellipse((600, 80, 900, 380), outline=c, width=80); d.ellipse((600, 440, 900, 740), outline=c, width=80)
    elif kind == "spray-bottle":
        d.rounded_rectangle((320, 380, 700, 960), 90, **k); d.rectangle((420, 200, 600, 400), **pale); d.polygon([(240, 100), (640, 100), (640, 230), (240, 200)], **pale)
    elif kind == "hand-mirror":
        d.rounded_rectangle((450, 560, 570, 970), 50, **k); d.ellipse((260, 60, 760, 620), **k); d.ellipse((330, 130, 690, 550), **pale)
    elif kind == "claw-clip":
        d.pieslice((120, 250, 900, 950), 180, 360, **k)
        for x in range(180, 820, 130): d.rectangle((x, 560, x + 70, 760), **k)
    elif kind == "towel":
        d.rounded_rectangle((80, 320, 940, 700), 180, **k); d.ellipse((80, 320, 400, 700), **pale); d.ellipse((170, 430, 310, 590), outline=INK, width=W)
    elif kind == "nail-polish":
        d.rounded_rectangle((300, 480, 720, 950), 110, **k); d.rounded_rectangle((420, 80, 600, 500), 40, fill=INK)
    elif kind == "perfume":
        d.polygon([(220, 420), (800, 420), (880, 920), (140, 920)], **k); d.rectangle((430, 260, 590, 430), **pale); d.ellipse((400, 90, 620, 300), **k)
    elif kind == "mug":
        d.ellipse((620, 340, 960, 760), outline=INK, width=70); d.rounded_rectangle((120, 240, 740, 860), 90, **k); d.ellipse((120, 190, 740, 330), **pale)
    elif kind == "sunglasses":
        d.rounded_rectangle((60, 340, 470, 660), 120, **k); d.rounded_rectangle((560, 340, 970, 660), 120, **k); d.rectangle((440, 400, 590, 450), fill=INK)
    elif kind == "headphones":
        d.arc((170, 120, 860, 860), 180, 360, fill=INK, width=90); d.rounded_rectangle((90, 440, 330, 860), 100, **k); d.rounded_rectangle((700, 440, 940, 860), 100, **k)
    elif kind == "plant":
        for box in ((120, 200, 540, 560), (480, 160, 900, 540), (330, 60, 690, 560)): d.ellipse(box, fill=(110, 160, 100), outline=INK, width=W)
        d.polygon([(270, 520), (750, 520), (680, 940), (340, 940)], **k)
    return img


def main() -> None:
    items = {}
    for kind, spec in json.loads((ROOT / "art/salon-items.json").read_text()).items():
        for look, colour in enumerate(LOOKS):
            key = f"{kind}-{look}"
            items[key] = {"file": f"{key}.webp", **export_item(draw(kind, colour), spec["longest"], OUT / f"{key}.webp")}
    room = Image.new("RGB", (1350, 2400), (240, 226, 200))
    d = ImageDraw.Draw(room)
    d.polygon([(0, 1050), (675, 850), (1350, 1050), (1350, 2400), (0, 2400)], fill=(214, 200, 180))
    d.line([(675, 0), (675, 850)], (222, 204, 172), 8)
    room.save(OUT / "room.webp", quality=90)
    (OUT / "manifest.json").write_text(json.dumps({"room": "room.webp", "items": items}))
    (OUT / "zones.json").write_text(json.dumps([
        {"name": "floor", "weight": 3, "polygon": [[40, 860], [540, 720], [1040, 860], [1040, 1780], [40, 1780]]},
        {"name": "wall shelf", "weight": 1, "polygon": [[40, 480], [1040, 480], [1040, 860], [40, 860]]},
    ]))


if __name__ == "__main__":
    main()
