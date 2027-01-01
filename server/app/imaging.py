"""Model-free image work: quality gate, garment-only colour, normalisation (§9.2–9.4)."""
from __future__ import annotations

import numpy as np
from PIL import Image, ImageOps
try:
    from pillow_heif import register_heif_opener
    register_heif_opener()
except ImportError:
    pass

from .palette import FAMILIES

BLUR_MIN = 60.0  # variance of the Laplacian on a 512 px grey copy; tune on the golden set


def load_rgba(data: bytes) -> Image.Image:
    import io

    img = Image.open(io.BytesIO(data))
    if img.width * img.height > 25_000_000:
        raise ValueError("image resolution too large")
    img = ImageOps.exif_transpose(img)  # also drops EXIF (incl. location) from what we keep
    img.thumbnail((2048, 2048))
    return img.convert("RGBA")


def quality_gate(img: Image.Image, mask: np.ndarray | None = None) -> list[dict]:
    """Cheap checks first, so bad photos fail fast with a friendly message."""
    issues = []
    grey = np.asarray(img.convert("L").resize(_fit(img.size, 512)), dtype=np.float32)
    lap = grey[1:-1, :-2] + grey[1:-1, 2:] + grey[:-2, 1:-1] + grey[2:, 1:-1] - 4 * grey[1:-1, 1:-1]
    if not lap.size or lap.var() < BLUR_MIN:
        issues.append({"code": "blurry", "message": "A bit blurry. Hold still for a sec?"})
    L = lab_lightness(np.asarray(img.convert("RGB").resize(_fit(img.size, 256)), dtype=np.float32))
    mean_l = float(L.mean())
    if mean_l < 20:
        issues.append({"code": "dark", "message": "Too dark to see the colours. Try near a window."})
    elif mean_l > 95:
        issues.append({"code": "bright", "message": "Too bright. Try out of direct light."})
    return issues


def refine_semantic_mask(img: Image.Image, probabilities: np.ndarray, expansion: float = 0.0) -> np.ndarray | None:
    """Keep the item's opaque interior; refine only the uncertain boundary.

    A semantic probability is not opacity: writing it directly as alpha erases
    low-contrast soles. Eroded foreground cores protect colours and labels.
    """
    import cv2
    if not np.isfinite(probabilities).all() or float(probabilities.max()) < 0.25:
        return None
    work = img.convert("RGB").copy()
    work.thumbnail((1024, 1024))
    rgb = np.asarray(work)
    probability = cv2.resize(probabilities.astype(np.float32), work.size, interpolation=cv2.INTER_LINEAR)
    threshold = min(0.25, float(probability.max()) * 0.5)
    coarse = (probability > threshold).astype(np.uint8)
    if coarse.sum() < 50 or coarse.mean() > 0.98:
        return None
    # Padding ensures the exterior seed is background even when the item touches an edge.
    flood = np.pad(coarse, 1)
    cv2.floodFill(flood, np.zeros((flood.shape[0]+2, flood.shape[1]+2), np.uint8), (0, 0), 2)
    coarse |= (flood[1:-1, 1:-1] == 0).astype(np.uint8)
    kernel = max(3, round(max(work.size) * 0.012) | 1)
    foreground = cv2.erode(coarse, np.ones((kernel, kernel), np.uint8)).astype(bool)
    if foreground.sum() < 10:
        foreground = probability > float(probability.max()) * 0.8
    background = (probability < 0.08) & ~foreground
    if expansion:
        # A hard SAM mask can miss a same-colour patch near an occluding label.
        # Let colour-based refinement recover pixels in a bounded uncertainty band.
        radius = max(1, round(max(work.size) * min(expansion, .05)))
        near = cv2.dilate(coarse, np.ones((2 * radius + 1, 2 * radius + 1), np.uint8)).astype(bool)
        background &= ~near
    if background.sum() < 10:
        return None
    mask = np.full(coarse.shape, cv2.GC_PR_BGD, np.uint8)
    mask[coarse.astype(bool)] = cv2.GC_PR_FGD
    mask[foreground] = cv2.GC_FGD
    mask[background] = cv2.GC_BGD
    cv2.setRNGSeed(0)
    cv2.grabCut(rgb.copy(), mask, None, np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64), 5, cv2.GC_INIT_WITH_MASK)
    alpha = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0.7)
    return np.asarray(Image.fromarray(alpha).resize(img.size, Image.Resampling.BILINEAR), dtype=np.float32) / 255.0


def clean_product_mask(alpha: np.ndarray | None) -> np.ndarray | None:
    """Remove isolated matting specks; keep meaningful separate pieces of a pair."""
    if alpha is None:
        return None
    import cv2
    binary = (alpha > .5).astype(np.uint8)
    binary = cv2.morphologyEx(binary, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
    if count < 2:
        return None
    minimum = max(16, int(stats[1:, cv2.CC_STAT_AREA].max() * .005))
    keep = np.zeros(binary.shape, np.uint8)
    for i in range(1, count):
        if stats[i, cv2.CC_STAT_AREA] >= minimum:
            keep[labels == i] = 255
    return cv2.GaussianBlur(keep, (3, 3), .6).astype(np.float32) / 255


def _fit(size: tuple[int, int], side: int) -> tuple[int, int]:
    w, h = size
    s = side / max(w, h)
    return max(1, int(w * s)), max(1, int(h * s))


# ---------- colour ----------

def _srgb_to_linear(c: np.ndarray) -> np.ndarray:
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    """rgb: (..., 3) in 0–255 → CIELAB (D65)."""
    lin = _srgb_to_linear(rgb.astype(np.float64))
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = lin @ m.T
    xyz /= np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    L = 116 * f[..., 1] - 16
    a = 500 * (f[..., 0] - f[..., 1])
    b = 200 * (f[..., 1] - f[..., 2])
    return np.stack([L, a, b], axis=-1)


def lab_lightness(rgb: np.ndarray) -> np.ndarray:
    return rgb_to_lab(rgb)[..., 0]


def delta_e2000(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Vectorised CIEDE2000 between broadcastable (..., 3) arrays."""
    L1, a1, b1 = a[..., 0], a[..., 1], a[..., 2]
    L2, a2, b2 = b[..., 0], b[..., 1], b[..., 2]
    C1, C2 = np.hypot(a1, b1), np.hypot(a2, b2)
    Cm = (C1 + C2) / 2
    G = 0.5 * (1 - np.sqrt(Cm**7 / (Cm**7 + 25.0**7)))
    a1p, a2p = a1 * (1 + G), a2 * (1 + G)
    C1p, C2p = np.hypot(a1p, b1), np.hypot(a2p, b2)
    h1p = np.degrees(np.arctan2(b1, a1p)) % 360
    h2p = np.degrees(np.arctan2(b2, a2p)) % 360
    dL, dC = L2 - L1, C2p - C1p
    dh = h2p - h1p
    dh = np.where(dh > 180, dh - 360, np.where(dh < -180, dh + 360, dh))
    dh = np.where(C1p * C2p == 0, 0, dh)
    dH = 2 * np.sqrt(C1p * C2p) * np.sin(np.radians(dh / 2))
    Lm, Cmp = (L1 + L2) / 2, (C1p + C2p) / 2
    hsum = h1p + h2p
    hm = np.where(np.abs(h1p - h2p) > 180, np.where(hsum < 360, hsum + 360, hsum - 360), hsum) / 2
    hm = np.where(C1p * C2p == 0, hsum, hm)
    T = (1 - 0.17 * np.cos(np.radians(hm - 30)) + 0.24 * np.cos(np.radians(2 * hm))
         + 0.32 * np.cos(np.radians(3 * hm + 6)) - 0.20 * np.cos(np.radians(4 * hm - 63)))
    dTheta = 30 * np.exp(-(((hm - 275) / 25) ** 2))
    Rc = 2 * np.sqrt(Cmp**7 / (Cmp**7 + 25.0**7))
    Sl = 1 + 0.015 * (Lm - 50) ** 2 / np.sqrt(20 + (Lm - 50) ** 2)
    Sc, Sh = 1 + 0.045 * Cmp, 1 + 0.015 * Cmp * T
    Rt = -np.sin(np.radians(2 * dTheta)) * Rc
    return np.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh))


_FAMILY_LAB = rgb_to_lab(np.array([f["rgb"] for f in FAMILIES], dtype=np.float64))


def garment_colors(img: Image.Image, mask: np.ndarray | None, k: int = 5, seed: int = 0) -> list[dict]:
    """Garment pixels only → grey-world white balance → LAB k-means → named families."""
    rgba = np.asarray(img.resize(_fit(img.size, 256)), dtype=np.float32)
    rgb, alpha = rgba[..., :3], rgba[..., 3] / 255.0
    if mask is not None:
        m = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).resize(rgb.shape[1::-1])) / 255.0
        alpha = np.minimum(alpha, m)
    fg = alpha > 0.9
    if fg.sum() < 50:
        fg = np.ones_like(fg)
    if mask is None and fg.all():
        fg = _subtract_border_background(rgb)
    # Grey-world white balance from the background, clamped to ±25% per channel.
    bg = ~fg
    if bg.sum() > 200:
        means = rgb[bg].mean(axis=0)
        gain = np.clip(means.mean() / np.maximum(means, 1), 0.75, 1.25)
        rgb = np.clip(rgb * gain, 0, 255)
    px = rgb[fg]
    rng = np.random.default_rng(seed)
    if len(px) > 20000:
        px = px[rng.choice(len(px), 20000, replace=False)]
    lab = rgb_to_lab(px)
    centers = lab[rng.choice(len(lab), min(k, len(lab)), replace=False)]
    for _ in range(15):
        d = ((lab[:, None, :] - centers[None]) ** 2).sum(-1)
        assign = d.argmin(1)
        centers = np.array([lab[assign == c].mean(0) if (assign == c).any() else centers[c] for c in range(len(centers))])
    clusters = []
    for c in range(len(centers)):
        sel = assign == c
        if sel.any():
            clusters.append({"lab": centers[c], "count": int(sel.sum()), "rgb": px[sel].mean(0)})
    clusters.sort(key=lambda c: -c["count"])
    merged: list[dict] = []
    for c in clusters:
        hit = next((m for m in merged if delta_e2000(m["lab"], c["lab"]) < 8), None)
        if hit:
            t = hit["count"] + c["count"]
            hit["lab"] = (hit["lab"] * hit["count"] + c["lab"] * c["count"]) / t
            hit["rgb"] = (hit["rgb"] * hit["count"] + c["rgb"] * c["count"]) / t
            hit["count"] = t
        else:
            merged.append(dict(c))
    n = len(lab)
    out = []
    for c in merged:
        share = c["count"] / n
        if share < 0.06:
            continue
        fam = FAMILIES[int(delta_e2000(c["lab"][None], _FAMILY_LAB).argmin())]
        r, g, b = (int(round(v)) for v in c["rgb"])
        out.append({"family": fam["id"], "hex": f"#{r:02x}{g:02x}{b:02x}", "share": round(share, 3),
                    "lab": [round(float(v), 2) for v in c["lab"]]})
    return sorted(out, key=lambda c: -c["share"])


def _subtract_border_background(rgb: np.ndarray, thresh: float = 8.0) -> np.ndarray:
    """No mask: treat colours dominating the outer 6% ring as background (ΔE2000 < thresh)."""
    h, w = rgb.shape[:2]
    b = max(2, int(min(w, h) * 0.06))
    ring = np.concatenate([rgb[:b].reshape(-1, 3), rgb[-b:].reshape(-1, 3), rgb[:, :b].reshape(-1, 3), rgb[:, -b:].reshape(-1, 3)])
    bg_lab = rgb_to_lab(np.median(ring, axis=0))
    d = delta_e2000(rgb_to_lab(rgb), bg_lab[None, None, :])
    fg = d >= thresh
    return fg if fg.mean() > 0.04 else np.ones(rgb.shape[:2], dtype=bool)


def normalise_for_embedding(img: Image.Image, mask: np.ndarray | None, side: int = 384) -> Image.Image:
    """Garment on flat 50% grey, centred, square-padded (§9.2 step 3)."""
    rgba = img.copy()
    if mask is not None:
        a = Image.fromarray((mask * 255).astype(np.uint8)).resize(rgba.size)
        rgba.putalpha(a)
    bbox = rgba.getchannel("A").point(lambda v: 255 if v > 128 else 0).getbbox() or (0, 0, *rgba.size)
    crop = rgba.crop(bbox)
    s = max(crop.size)
    canvas = Image.new("RGBA", (s, s), (128, 128, 128, 255))
    canvas.alpha_composite(crop, ((s - crop.size[0]) // 2, (s - crop.size[1]) // 2))
    return canvas.convert("RGB").resize((side, side))


# segformer_b2_clothes labels used to find people (see models.SEG_GARMENT).
_FACE, _HAIR, _LIMBS = 11, 2, (12, 13, 14, 15)
_GARMENTS = (1, 3, 4, 5, 6, 7, 8, 9, 10, 16, 17)


def person_regions(labels: np.ndarray, min_share: float = 0.02, min_relative: float = 0.15) -> list[list[float]]:
    """Normalised [x0, y0, x1, y1] boxes, left to right, one per clothed person.

    A region counts as a person only with body evidence (face, hair or limbs) and
    garment pixels, so a pair of shoes or a flat-lay never reads as two people.
    People standing shoulder to shoulder merge into one blob; their faces split it.
    """
    import cv2
    h, w = labels.shape
    body = (labels != 0).astype(np.uint8)
    n, comp, stats, _ = cv2.connectedComponentsWithStats(body, connectivity=8)
    face_n, face_comp, face_stats, face_centres = cv2.connectedComponentsWithStats((labels == _FACE).astype(np.uint8), connectivity=8)
    # Skin elsewhere (a bare midriff) can parse as "face"; people's heads sit side by
    # side, so keep only the topmost of any blobs that overlap horizontally.
    faces: list[tuple[float, np.ndarray, int]] = []
    spans: list[tuple[int, int]] = []
    for i in sorted(range(1, face_n), key=lambda i: face_stats[i, cv2.CC_STAT_TOP]):
        x0, width = int(face_stats[i, cv2.CC_STAT_LEFT]), int(face_stats[i, cv2.CC_STAT_WIDTH])
        if face_stats[i, cv2.CC_STAT_AREA] < 0.0008 * h * w or any(x0 < b and a < x0 + width for a, b in spans):
            continue
        spans.append((x0, x0 + width))
        faces.append((face_centres[i][0], face_comp == i, i))
    regions: list[np.ndarray] = []
    for c in range(1, n):
        if stats[c, cv2.CC_STAT_AREA] < min_share * h * w:
            continue
        member = comp == c
        member_faces = [(x, i) for x, face, i in faces if (face & member).any()]
        inside = []
        if member_faces:
            # The clothing parser also calls a neck, raised hand or phone-side
            # skin patch "face". Split only on comparably sized, aligned heads.
            anchor = max((i for _, i in member_faces), key=lambda i: face_stats[i, cv2.CC_STAT_AREA])
            for x, i in member_faces:
                comparable = face_stats[i, cv2.CC_STAT_AREA] >= .35 * face_stats[anchor, cv2.CC_STAT_AREA]
                head_band = abs(face_centres[i][1] - face_centres[anchor][1]) <= .65 * max(
                    face_stats[i, cv2.CC_STAT_HEIGHT], face_stats[anchor, cv2.CC_STAT_HEIGHT])
                if comparable and head_band:
                    inside.append(x)
            inside.sort()
        if len(inside) < 2:
            regions.append(member)
            continue
        # Split a merged group at the midpoints between neighbouring faces.
        cuts = [0.0, *((a + b) / 2 for a, b in zip(inside, inside[1:])), float(w)]
        cols = np.arange(w)[None, :]
        regions += [member & (cols >= lo) & (cols < hi) for lo, hi in zip(cuts, cuts[1:])]
    people = []
    for region in regions:
        area = int(region.sum())
        if not area:
            continue
        part = labels[region]
        has_body = np.isin(part, (_FACE, _HAIR, *_LIMBS)).mean() >= 0.03
        clothed = np.isin(part, _GARMENTS).mean() >= 0.1
        if has_body and clothed:
            people.append((area, region))
    if len(people) < 2:
        return []
    largest = max(a for a, _ in people)
    boxes = []
    for area, region in people:
        if area < min_relative * largest:
            continue  # passers-by in the background
        ys, xs = np.nonzero(region)
        boxes.append([xs.min() / w, ys.min() / h, (xs.max() + 1) / w, (ys.max() + 1) / h])
    return sorted(boxes, key=lambda b: b[0])


def crop_box(img: Image.Image, box: list[float], pad: float = 0.04) -> Image.Image:
    """Crop a normalised box with a little breathing room, clamped to the image."""
    x0, y0, x1, y1 = (max(0.0, min(1.0, float(v))) for v in box)
    if x1 - x0 < 0.02 or y1 - y0 < 0.02:
        raise ValueError("subject box too small")
    w, h = img.size
    return img.crop((round(max(0.0, x0 - pad) * w), round(max(0.0, y0 - pad) * h),
                     round(min(1.0, x1 + pad) * w), round(min(1.0, y1 + pad) * h)))
