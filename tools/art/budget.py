"""Keeps a running total of image costs and refuses to pass the limit."""
import json
from pathlib import Path

LEDGER = Path(__file__).resolve().parents[2] / "art" / "ledger.json"
LIMIT_USD = 20.00
COST = {"1K": 0.0336, "2K": 0.0504}  # listed prices, 30 December 2026


class BudgetExceeded(RuntimeError):
    pass


def _entries() -> list[dict]:
    return json.loads(LEDGER.read_text()) if LEDGER.exists() else []


def _save(entries: list[dict]) -> None:
    LEDGER.parent.mkdir(parents=True, exist_ok=True)
    LEDGER.write_text(json.dumps(entries, indent=0))


def total() -> float:
    return sum(e["usd"] for e in _entries())


def spend(size: str, note: str) -> float:
    """Records one image and returns the new total. Raises before passing the limit."""
    entries = _entries()
    after = sum(e["usd"] for e in entries) + COST[size]
    if after > LIMIT_USD:
        raise BudgetExceeded(f"This image would bring the total to ${after:.2f}; the limit is ${LIMIT_USD:.2f}.")
    _save([*entries, {"size": size, "usd": COST[size], "note": note}])
    return after


def refund_last() -> None:
    """Drops the latest entry, for a request the service refused."""
    _save(_entries()[:-1])
