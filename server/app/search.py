"""Search without an LLM (spec §9.7): a rule-based lexicon pulls hard filters,
SigLIP text embeddings rank the rest, filter matches always come first."""
from __future__ import annotations

from functools import lru_cache

import numpy as np

from . import taxonomy as T
from .models import MODELS
from .palette import FAMILIES

COLOR_WORDS = {f["id"]: f["id"] for f in FAMILIES} | {f["label"].lower(): f["id"] for f in FAMILIES} | {
    "gray": "grey", "maroon": "burgundy", "neela": "blue", "kala": "black", "safed": "white",
    "laal": "red", "hara": "green", "peela": "yellow", "jean": "denim",
}
CATEGORY_WORDS = {syn: cat for cat, syns in T.CATEGORY_SYNONYMS.items() for syn in syns} | {c: c for c in T.CATEGORY_SLOT}
PATTERN_WORDS = {"striped": "striped", "stripes": "striped", "stripy": "striped", "checked": "checked", "checks": "checked",
                 "plaid": "checked", "dotted": "dotted", "polka": "dotted", "floral": "floral", "plain": "plain",
                 "graphic": "graphic"}
STYLE_WORDS = {s: s for s in T.STYLES} | {"office": "formal", "gym": "sporty", "ethnic": "ethnic", "traditional": "ethnic"}


def parse_query(q: str) -> tuple[dict, str]:
    words = q.lower().split()
    filters: dict = {}
    rest = []
    i = 0
    while i < len(words):
        two = " ".join(words[i:i + 2])
        if two in CATEGORY_WORDS:
            filters["category"] = CATEGORY_WORDS[two]
            i += 2
            continue
        w = words[i]
        if w in COLOR_WORDS:
            filters["color"] = COLOR_WORDS[w]
        elif w in CATEGORY_WORDS:
            filters["category"] = CATEGORY_WORDS[w]
        elif w.rstrip("s") in CATEGORY_WORDS:
            filters["category"] = CATEGORY_WORDS[w.rstrip("s")]
        elif w in PATTERN_WORDS:
            filters["pattern"] = PATTERN_WORDS[w]
        elif w in STYLE_WORDS:
            filters["style"] = STYLE_WORDS[w]
        elif w not in {"for", "a", "the", "my", "with", "and"}:
            rest.append(w)
        i += 1
    return filters, " ".join(rest)


@lru_cache(maxsize=512)
def _query_vec(text: str):
    e = MODELS.encode_texts([f"a photo of {text}.", f"a product photo of {text}.", f"{text} clothing."])
    if e is None:
        return None
    v = e.mean(0)
    return v / np.linalg.norm(v)


def search(q: str, items: list[dict]) -> list[dict]:
    filters, rest = parse_query(q)
    qv = _query_vec(q.strip().lower()) if q.strip() else None
    results = []
    for it in items:
        checks = []
        if "color" in filters:
            checks.append(filters["color"] in (it.get("colors") or []))
        if "category" in filters:
            checks.append(it.get("category") == filters["category"])
        if "pattern" in filters:
            checks.append(it.get("pattern") == filters["pattern"])
        if "style" in filters:
            checks.append(it.get("style") == filters["style"])
        fmatch = sum(checks) / len(checks) if checks else 0.0
        sem = 0.0
        if qv is not None and it.get("embedding"):
            sem = float(np.dot(qv, np.asarray(it["embedding"], dtype=np.float32)))
        elif rest:
            sem = 1.0 if any(w in (it.get("name") or "").lower() for w in rest.split()) else 0.0
        score = 0.6 * sem + 0.4 * fmatch
        exact = bool(checks) and all(checks)
        if checks and not any(checks) and qv is None and not sem:
            continue
        results.append({"id": it["id"], "score": round(score, 4), "exact": exact})
    results.sort(key=lambda r: (not r["exact"], -r["score"]))
    return results
