"""Tagging done properly (spec §9.3): prompt ensembles + synonyms, optional
linear probes, per-user kNN memory, fused and temperature-calibrated, then the
confidence policy decides what the app pre-fills."""
from __future__ import annotations

import json
import os
from pathlib import Path

import numpy as np

from . import taxonomy as T
from .models import MODELS

ARTIFACTS = Path(os.environ.get("CR_ARTIFACTS", Path(__file__).resolve().parent.parent / "artifacts"))
VERSION = "zs-ensemble@1"


class TextBanks:
    """One averaged, normalised text embedding per synonym, computed once."""

    def __init__(self):
        self._banks: dict[str, tuple[list[str], list[int], np.ndarray]] = {}

    def get(self, attr: str):
        if attr in self._banks:
            return self._banks[attr]
        table = {"category": T.CATEGORY_SYNONYMS, "pattern": T.PATTERNS, "style": T.STYLES}[attr]
        labels, owners, vecs = list(table), [], []
        for li, (label, syns) in enumerate(table.items()):
            for syn in syns:
                prompts = [tpl.format(syn) for tpl in T.TEMPLATES[attr]]
                e = MODELS.encode_texts(prompts)
                if e is None:
                    return None
                v = e.mean(0)
                vecs.append(v / np.linalg.norm(v))
                owners.append(li)
        bank = (labels, owners, np.stack(vecs))
        self._banks[attr] = bank
        return bank


BANKS = TextBanks()


def _calibration() -> dict:
    p = ARTIFACTS / "calibration.json"
    return json.loads(p.read_text()) if p.exists() else {}


def _probe(attr: str):
    p = ARTIFACTS / f"probe_{attr}.npz"
    if not p.exists():
        return None
    z = np.load(p, allow_pickle=True)
    return z["W"], z["b"], list(z["labels"])


def _softmax(x: np.ndarray, t: float) -> np.ndarray:
    z = x / t
    z = z - z.max()
    e = np.exp(z)
    return e / e.sum()


def policy(p: float) -> str:
    return "solid" if p >= T.SOLID else "suggest" if p >= T.SUGGEST else "ask"


def tag(embedding: np.ndarray, slot_hint: str | None, memory: list[dict] | None = None) -> dict:
    """embedding: normalised image embedding. memory: user's confirmed items
    [{embedding: [...], category, pattern, style}] for kNN votes."""
    calib = _calibration()
    scale = MODELS.logit_scale()
    out: dict = {}
    for attr in ("category", "pattern", "style"):
        bank = BANKS.get(attr)
        if bank is None:
            continue
        labels, owners, vecs = bank
        sims = vecs @ embedding
        zs = np.full(len(labels), -1e9)
        for s, o in zip(sims, owners):
            zs[o] = max(zs[o], s * scale)  # max over synonyms
        c = calib.get(attr, {})
        logits = c.get("alpha", 1.0) * zs
        pr = _probe(attr)
        if pr is not None:
            W, b, plabels = pr
            pl = W @ embedding + b
            pmap = dict(zip(plabels, pl))
            logits = logits + c.get("beta", 1.0) * np.array([pmap.get(lab, 0.0) for lab in labels])
        if memory:
            votes = np.zeros(len(labels))
            for m in memory:
                if attr not in m or "embedding" not in m:
                    continue
                sim = float(np.dot(np.asarray(m["embedding"], dtype=np.float32), embedding))
                if sim > 0.85 and m[attr] in labels:
                    votes[labels.index(m[attr])] += sim
            logits = logits + c.get("gamma", 2.0) * np.log(votes + 1e-3)
        if attr == "category" and slot_hint:
            # Slot consistency: pants can't be a blouse (§9.3 hierarchy).
            allowed = {"top": {"top", "layer"}, "bottom": {"bottom"}, "one_piece": {"one_piece"},
                       "shoes": {"shoes"}, "accessory": {"accessory"}}.get(slot_hint)
            if allowed:
                for i, lab in enumerate(labels):
                    if T.CATEGORY_SLOT.get(lab) not in allowed:
                        logits[i] = -1e9
        probs = _softmax(logits, c.get("temperature", 1.0) * (scale / 10))
        order = np.argsort(-probs)[:3]
        top = [{"label": labels[i], "p": round(float(probs[i]), 3)} for i in order]
        out[attr] = {"top": top, "policy": policy(top[0]["p"])}
    return out


def is_clothing(embedding: np.ndarray) -> float | None:
    """P(clothing) from a zero-shot gate (§9.2 step 0)."""
    pos = MODELS.encode_texts([T.TEMPLATES["gate"][0].format(x) for x in T.GATE_POSITIVE])
    neg = MODELS.encode_texts([T.TEMPLATES["gate"][0].format(x) for x in T.GATE_NEGATIVE])
    if pos is None or neg is None:
        return None
    s = np.concatenate([pos @ embedding, neg @ embedding]) * MODELS.logit_scale()
    p = _softmax(s, 1.0)
    return float(p[: len(pos)].sum())


def warmth(embedding: np.ndarray | None, category: str | None) -> int:
    """Category prior blended with a prompt-based warmth regressor (§9.5)."""
    prior = T.CATEGORY_WARMTH.get(category or "", 2)
    if embedding is None:
        return prior
    levels, vecs = [], []
    for lvl, words in T.WARMTH_PROMPTS.items():
        e = MODELS.encode_texts([T.TEMPLATES["warmth"][0].format(w) for w in words])
        if e is None:
            return prior
        v = e.mean(0)
        vecs.append(v / np.linalg.norm(v))
        levels.append(lvl)
    p = _softmax(np.stack(vecs) @ embedding * MODELS.logit_scale(), 1.0)
    reg = float(np.dot(p, levels))
    return int(np.clip(round(0.5 * prior + 0.5 * reg), 1, 5))
