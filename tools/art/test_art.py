"""Run from the project root: python3 -m unittest discover -s tools/art"""
import base64
import io
import json
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

import numpy as np
from PIL import Image, ImageDraw

import budget
import client
import process

BROWN, TEAL, CREAM = (74, 48, 36), (110, 180, 175), (250, 240, 220)
PALETTE = [BROWN, TEAL, CREAM]


def drawing(outline=BROWN, fill=TEAL, box=(200, 300, 800, 700)):
    img = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    ImageDraw.Draw(img).rounded_rectangle(box, 80, fill=fill, outline=outline, width=14)
    return img


class CheckItem(unittest.TestCase):
    def problems(self, img):
        return " | ".join(process.check_item(img, PALETTE))

    def test_clean_item_passes(self):
        self.assertEqual(self.problems(drawing()), "")

    def test_opaque_background(self):
        img = Image.new("RGBA", (1024, 1024), (255, 255, 255, 255))
        img.alpha_composite(drawing())
        self.assertIn("background", self.problems(img))

    def test_white_halo(self):
        img = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
        ImageDraw.Draw(img).rounded_rectangle((192, 292, 808, 708), 88, fill=(255, 255, 255, 255))
        img.alpha_composite(drawing())
        self.assertIn("halo", self.problems(img))

    def test_two_objects(self):
        img = drawing(box=(100, 300, 450, 700))
        img.alpha_composite(drawing(box=(600, 300, 950, 700)))
        self.assertIn("more than one", self.problems(img))

    def test_cut_off_at_edge(self):
        self.assertIn("edge", self.problems(drawing(box=(-60, 300, 700, 700))))

    def test_colours_off_palette(self):
        self.assertIn("palette", self.problems(drawing(fill=(255, 0, 255))))

    def test_empty_image(self):
        self.assertIn("empty", self.problems(Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))))


class ExportItem(unittest.TestCase):
    def test_trims_scales_and_describes_the_shape(self):
        # A 600 x 400 rectangle with its right half cut out below the middle.
        img = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        d.rectangle((200, 300, 799, 499), fill=TEAL)
        d.rectangle((200, 500, 499, 699), fill=TEAL)
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "x.webp"
            info = process.export_item(img, 240, out)
            self.assertEqual((info["w"], info["h"]), (240, 160))
            with Image.open(out) as saved:
                self.assertEqual(saved.size, (600, 400))
        m = info["mask"]
        self.assertEqual((m["w"], m["h"]), (40, 27))
        bits = np.unpackbits(np.frombuffer(base64.b64decode(m["bits"]), np.uint8))[: 40 * 27].reshape(27, 40)
        self.assertEqual(bits[5, 5], 1)
        self.assertEqual(bits[5, 35], 1)
        self.assertEqual(bits[20, 5], 1)
        self.assertEqual(bits[20, 35], 0)


class Budget(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.ledger = Path(self.tmp.name) / "ledger.json"
        patch = mock.patch.object(budget, "LEDGER", self.ledger)
        patch.start()
        self.addCleanup(patch.stop)

    def test_adds_up(self):
        budget.spend("1K", "mug")
        self.assertAlmostEqual(budget.spend("2K", "room"), 0.084)

    def test_stops_before_twenty_dollars(self):
        self.ledger.write_text(json.dumps([{"size": "2K", "usd": 19.98, "note": "earlier"}]))
        before = self.ledger.read_text()
        with self.assertRaises(budget.BudgetExceeded):
            budget.spend("1K", "one too many")
        self.assertEqual(self.ledger.read_text(), before)


class Generate(Budget):
    def reply(self):
        buf = io.BytesIO()
        drawing().save(buf, "PNG")
        body = {"steps": [
            {"type": "thought", "content": [{"type": "text", "text": "hm"}]},
            {"type": "model_output", "content": [
                {"type": "text", "text": "Here you go"},
                {"type": "image", "mime_type": "image/png", "data": base64.b64encode(buf.getvalue()).decode()},
            ]},
        ]}
        return io.BytesIO(json.dumps(body).encode())

    def run_generate(self, side_effect, **kw):
        out = Path(self.tmp.name) / "out.png"
        ref = Path(self.tmp.name) / "ref.png"
        drawing().save(ref)
        with mock.patch.object(client.urllib.request, "urlopen", side_effect=side_effect) as net, \
             mock.patch.object(client.time, "sleep"):
            client.generate("a mug", [ref], "1K", "1:1", kw.get("transparent", True), out)
        return out, net

    def spent(self):
        return sum(e["usd"] for e in json.loads(self.ledger.read_text())) if self.ledger.exists() else 0

    def test_saves_the_image_and_records_the_cost(self):
        out, net = self.run_generate([self.reply()])
        with Image.open(out) as saved:
            self.assertEqual(saved.size, (1024, 1024))
        self.assertAlmostEqual(self.spent(), 0.0336)
        sent = json.loads(net.call_args.args[0].data)
        self.assertEqual(sent["response_format"]["background"], "transparent")
        self.assertEqual([p["type"] for p in sent["input"]], ["text", "image"])
        self.assertNotIn("X-goog-api-key", net.call_args.args[0].headers)

    def test_opaque_request_leaves_background_out(self):
        _, net = self.run_generate([self.reply()], transparent=False)
        self.assertNotIn("background", json.loads(net.call_args.args[0].data)["response_format"])

    def test_retries_when_busy_and_charges_once(self):
        busy = urllib.error.HTTPError("u", 429, "busy", {}, io.BytesIO(b"{}"))
        _, net = self.run_generate([busy, self.reply()])
        self.assertEqual(net.call_count, 2)
        self.assertAlmostEqual(self.spent(), 0.0336)

    def test_refused_request_costs_nothing_and_is_not_retried(self):
        denied = urllib.error.HTTPError("u", 403, "denied", {}, io.BytesIO(b'{"error":{"message":"no key"}}'))
        with self.assertRaisesRegex(RuntimeError, "403.*no key"):
            self.run_generate([denied])
        self.assertEqual(self.spent(), 0)

    def test_does_not_call_out_once_the_budget_is_gone(self):
        self.ledger.write_text(json.dumps([{"size": "2K", "usd": 20.0, "note": "earlier"}]))
        with mock.patch.object(client.urllib.request, "urlopen") as net:
            with self.assertRaises(budget.BudgetExceeded):
                client.generate("a mug", [], "1K", "1:1", True, Path(self.tmp.name) / "o.png")
        net.assert_not_called()


if __name__ == "__main__":
    unittest.main()
