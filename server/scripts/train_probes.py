"""Train linear probes on frozen FashionSigLIP embeddings + fit calibration (spec §9.3b).

    python scripts/train_probes.py --limit 8000

Uses ashraq/fashion-product-images-small (check its licence before commercial use).
Writes artifacts/probe_<attr>.npz and artifacts/calibration.json, which the
server picks up automatically on the next request.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app import imaging  # noqa: E402
from app.models import MODELS  # noqa: E402

ART = Path(__file__).resolve().parent.parent / "artifacts"

# Map the dataset's articleType to our category ids (subset; extend as needed).
ARTICLE_TO_CATEGORY = {
    "Tshirts": "tshirt", "Shirts": "shirt", "Tops": "blouse", "Kurtas": "kurta", "Sweaters": "sweater",
    "Sweatshirts": "hoodie", "Jackets": "jacket", "Blazers": "blazer", "Jeans": "jeans", "Trousers": "trousers",
    "Track Pants": "joggers", "Shorts": "shorts", "Skirts": "skirt", "Dresses": "dress", "Jumpsuit": "jumpsuit",
    "Casual Shoes": "sneakers", "Sports Shoes": "sneakers", "Formal Shoes": "shoes", "Sandals": "sandals",
    "Heels": "heels", "Flats": "heels", "Caps": "cap", "Scarves": "scarf", "Sunglasses": "sunglasses",
    "Handbags": "bag", "Backpacks": "bag", "Tunics": "kurta", "Kurtis": "kurta",
}
USAGE_TO_STYLE = {"Casual": "minimal", "Formal": "formal", "Sports": "sporty", "Ethnic": "ethnic",
                  "Smart Casual": "classic", "Party": "street"}


def fit_logreg(X: np.ndarray, y: np.ndarray, n_classes: int, epochs: int = 300, lr: float = 0.5, l2: float = 1e-3):
    W = np.zeros((n_classes, X.shape[1]))
    b = np.zeros(n_classes)
    Y = np.eye(n_classes)[y]
    for _ in range(epochs):
        z = X @ W.T + b
        z -= z.max(1, keepdims=True)
        p = np.exp(z)
        p /= p.sum(1, keepdims=True)
        g = p - Y
        W -= lr * (g.T @ X / len(X) + l2 * W)
        b -= lr * g.mean(0)
    return W, b


def fit_temperature(logits: np.ndarray, y: np.ndarray) -> float:
    best, best_nll = 1.0, np.inf
    for t in np.linspace(0.3, 5, 48):
        z = logits / t
        z -= z.max(1, keepdims=True)
        lp = z - np.log(np.exp(z).sum(1, keepdims=True))
        nll = -lp[np.arange(len(y)), y].mean()
        if nll < best_nll:
            best, best_nll = float(t), nll
    return best


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=8000)
    args = ap.parse_args()
    from datasets import load_dataset

    ds = load_dataset("ashraq/fashion-product-images-small", split="train").shuffle(seed=0).select(range(args.limit))
    embs, cats, styles = [], [], []
    batch = []
    for row in ds:
        cat = ARTICLE_TO_CATEGORY.get(row["articleType"])
        if not cat:
            continue
        img = row["image"].convert("RGBA")
        batch.append((imaging.normalise_for_embedding(img, None), cat, USAGE_TO_STYLE.get(row["usage"])))
        if len(batch) == 64:
            e = MODELS.encode_images([b[0] for b in batch])
            embs.append(e)
            cats += [b[1] for b in batch]
            styles += [b[2] for b in batch]
            batch = []
    X = np.concatenate(embs)
    calib = {}
    for attr, labels_raw in (("category", cats), ("style", styles)):
        keep = [i for i, v in enumerate(labels_raw) if v]
        labels = sorted({labels_raw[i] for i in keep})
        y = np.array([labels.index(labels_raw[i]) for i in keep])
        Xa = X[keep]
        split = int(len(Xa) * 0.8)
        W, b = fit_logreg(Xa[:split], y[:split], len(labels))
        val = Xa[split:] @ W.T + b
        acc = float((val.argmax(1) == y[split:]).mean())
        t = fit_temperature(val, y[split:])
        np.savez(ART / f"probe_{attr}.npz", W=W, b=b, labels=np.array(labels))
        calib[attr] = {"alpha": 1.0, "beta": 1.0, "gamma": 2.0, "temperature": t}
        print(f"{attr}: {len(labels)} classes, val acc {acc:.3f}, T={t:.2f}")
    (ART / "calibration.json").write_text(json.dumps(calib, indent=2))


if __name__ == "__main__":
    main()
