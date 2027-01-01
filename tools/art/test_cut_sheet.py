import io
import unittest

import numpy as np
from PIL import Image, ImageDraw

import cut_sheet

MAGENTA, BROWN, TEAL = (255, 0, 255), (90, 40, 30), (80, 180, 185)


def sheet(skip=None):
    """A 2 x 2 sheet, saved as JPEG like the real ones: box, ring, two-part item, off-centre box."""
    img = Image.new("RGB", (1000, 1000), MAGENTA)
    d = ImageDraw.Draw(img)
    shapes = [
        lambda: d.rectangle((100, 100, 400, 400), fill=TEAL, outline=BROWN, width=12),
        lambda: d.ellipse((600, 100, 900, 400), fill=MAGENTA, outline=BROWN, width=60),
        lambda: (d.rectangle((100, 600, 200, 900), fill=TEAL, outline=BROWN, width=12), d.rectangle((260, 600, 400, 900), fill=TEAL, outline=BROWN, width=12)),
        lambda: d.rectangle((470, 600, 800, 900), fill=TEAL, outline=BROWN, width=12),  # reaches into the next cell
    ]
    for i, s in enumerate(shapes):
        if i != skip:
            s()
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=85)
    return Image.open(buf)


class CutSheet(unittest.TestCase):
    def setUp(self):
        self.items = cut_sheet.cut(sheet(), 2, 2)

    def test_finds_items_in_reading_order(self):
        self.assertEqual(len(self.items), 4)
        sizes = [Image.Image.getbbox(i.getchannel("A")) for i in self.items]
        widths = [b[2] - b[0] for b in sizes]
        for got, want in zip(widths, [301, 301, 301, 331]):
            self.assertAlmostEqual(got, want, delta=4)

    def test_background_and_holes_are_clear_and_items_solid(self):
        ring = np.asarray(self.items[1].getchannel("A"))
        h, w = ring.shape
        self.assertEqual(ring[h // 2, w // 2], 0)
        self.assertEqual(ring[0, 0], 0)
        box = np.asarray(self.items[0].getchannel("A"))
        self.assertEqual(box[box.shape[0] // 2, box.shape[1] // 2], 255)

    def test_no_magenta_is_left_on_the_edges(self):
        for item in self.items:
            px = np.asarray(item).astype(int)
            seen = px[px[..., 3] > 40]
            self.assertLess((np.minimum(seen[:, 0], seen[:, 2]) - seen[:, 1]).max(), 25)

    def test_keeps_inner_colours(self):
        px = np.asarray(self.items[0])
        middle = px[px.shape[0] // 2, px.shape[1] // 2, :3].astype(int)
        self.assertLess(np.abs(middle - TEAL).max(), 6)

    def test_a_missing_item_is_reported_by_place(self):
        with self.assertRaisesRegex(ValueError, "row 2, column 1"):
            cut_sheet.cut(sheet(skip=2), 2, 2)


if __name__ == "__main__":
    unittest.main()
