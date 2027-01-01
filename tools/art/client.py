"""Asks Google's image service for one picture.

No key is sent from here: the environment adds it on the way out.
"""
import base64
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

import budget

URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
MODEL = "gemini-nano-banana-3"
WAITS = (5, 20, 60)
MIME = {".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp"}


def _send(body: dict) -> dict:
    request = urllib.request.Request(
        URL,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Api-Revision": "2026-05-20"},
        method="POST",
    )
    for wait in (*WAITS, None):
        try:
            with urllib.request.urlopen(request, timeout=300) as reply:
                return json.load(reply)
        except urllib.error.HTTPError as error:
            detail = error.read().decode(errors="replace")[:500]
            if wait is None or (error.code != 429 and error.code < 500):
                raise RuntimeError(f"Image service answered {error.code}: {detail}") from None
        time.sleep(wait)
    raise AssertionError("unreachable")


def generate(prompt: str, refs: list[Path], size: str, aspect: str, transparent: bool, out: Path) -> Path:
    look = {"type": "image", "aspect_ratio": aspect, "image_size": size}
    if transparent:
        look |= {"background": "transparent", "mime_type": "image/png"}
    parts = [{"type": "text", "text": prompt}]
    for ref in refs:
        data = base64.b64encode(ref.read_bytes()).decode()
        parts.append({"type": "image", "mime_type": MIME[ref.suffix], "data": data})

    budget.spend(size, out.stem)
    try:
        reply = _send({"model": MODEL, "input": parts, "response_format": look})
    except RuntimeError:
        budget.refund_last()
        raise
    images = [
        part["data"]
        for step in reply.get("steps", []) if step.get("type") == "model_output"
        for part in step.get("content", []) if part.get("type") == "image"
    ]
    if not images:
        raise RuntimeError(f"No image came back for {out.stem}: {json.dumps(reply)[:400]}")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(base64.b64decode(images[0]))
    return out
