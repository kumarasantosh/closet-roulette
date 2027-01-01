"""Closet Roulette tagging server (spec §9, §11, local-first edition).

The app owns the closet and the outfit engine on-device; this server does the
heavy ML: quality gate, garment parsing, cut-out, SigLIP embedding, calibrated
tags, garment-only colours, warmth, and semantic search.

Run:  uvicorn app.main:app --host 0.0.0.0 --port 8000
"""
from __future__ import annotations

import base64
import io
import json
import os
import time

import numpy as np
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from pydantic import BaseModel

from . import imaging, tagging, studio, product_photos, text_cleanup
from . import search as search_mod
from . import taxonomy as T
from .models import MODELS

app = FastAPI(title="Closet Roulette", version="1.0.0")
MAX_BYTES = 12 * 1024 * 1024
app.add_middleware(CORSMiddleware,
    allow_origins=os.environ.get("CR_ALLOWED_ORIGINS", "http://localhost:8090,http://127.0.0.1:8090").split(","),
    allow_methods=["GET", "POST", "DELETE"], allow_headers=["Authorization", "Content-Type"])


def auth(authorization: str | None = Header(default=None)):
    """Optional shared-secret auth: set CR_TOKEN to require `Authorization: Bearer <token>`."""
    token = os.environ.get("CR_TOKEN")
    if token and authorization != f"Bearer {token}":
        raise HTTPException(401, "unauthorised")


@app.get("/health")
def health():
    return {"ok": True, "models": MODELS.status(), "tagger": tagging.VERSION, "studio_renderer": studio.VERSION, "product_photo_available": product_photos.configured(), "text_cleanup": {"enabled": text_cleanup.enabled(), "version": text_cleanup.VERSION}}


def _analyze(data: bytes, memory: list[dict] | None, want_cutout: bool, subject: list[float] | None = None,
             single: bool = False) -> dict:
    t0 = time.perf_counter()
    img = imaging.load_rgba(data)
    if subject is not None:
        img = imaging.crop_box(img, subject)
    timings: dict[str, float] = {}

    # Reject unreadable photos before spending time on model inference.
    preliminary = imaging.quality_gate(img)
    if min(img.size) < 256:
        preliminary.append({"code": "low_resolution", "message": "This photo is too small. Take a new photo closer to the garment."})
    if preliminary:
        return _incomplete(preliminary, "needs_retake")

    try:
        img, cleanup = text_cleanup.clean(img)
    except text_cleanup.CleanupUnavailable as error:
        raise HTTPException(503, str(error)) from error
    timings['text_cleanup'] = time.perf_counter() - t0

    # A group photo holds several outfits; the person adding clothes picks one.
    if subject is None and not single and os.getenv("CR_SEGMENTATION") != "product":
        subjects = _subjects(img)
        timings["people"] = time.perf_counter() - t0
        if subjects:
            return {**_incomplete([{"code": "multiple_people", "message": f"We found {len(subjects)} people in this photo. Choose whose outfit to add."}], "choose_subject"),
                    "subjects": subjects, "timings_ms": {k: round(v * 1000, 1) for k, v in timings.items()}}

    # Identify the product before segmentation, without a human-parser category veto.
    original_embedding = _embedding(img)
    initial_tags = tagging.tag(original_embedding, None, memory) if original_embedding is not None else {}
    initial_category = initial_tags.get("category", {}).get("top", [{}])[0].get("label")
    product_mode = os.getenv("CR_SEGMENTATION") == "product"
    alpha = MODELS.product_alpha(img) if product_mode else MODELS.semantic_alpha(img, initial_category) if initial_category else None
    seg_mask, slot = None, None
    if not product_mode:
        if alpha is None:
            alpha = MODELS.cutout_alpha(img) if want_cutout else None
        if alpha is None:
            alpha = MODELS.foreground_alpha(img)
        if alpha is None:
            parsed = MODELS.parse(img)
            seg_mask, _ = parsed if parsed else (None, None)
            if seg_mask is not None and 0.08 <= float(seg_mask.mean()) <= 0.95:
                alpha = seg_mask
    # Semantic and general foreground models cover shoes, bags and standalone garments.
    # Human parsing is a final fallback; its slot never hard-filters attribute guesses.
    timings["cutout"] = time.perf_counter() - t0
    mask = (alpha > 0.5).astype(np.float32) if alpha is not None else None
    if img.getchannel("A").getextrema()[0] < 250 and mask is None:
        alpha = np.asarray(img.getchannel("A"), dtype=np.float32) / 255.0
        mask = (alpha > 0.5).astype(np.float32)
    if mask is None and seg_mask is not None:
        return _incomplete([{"code": "background_removal_failed", "message": "We couldn't isolate this item. Try a plain background or another photo."}], "unavailable")
    # A failed model is not evidence that a clear photo is blurry or far away.
    if mask is not None and not 0.01 <= float(mask.mean()) <= 0.99:
        return _incomplete([{"code": "background_removal_failed", "message": "We couldn't separate this item from the background. Try a plain background or another photo."}], "unavailable")
    issues = []
    colors = imaging.garment_colors(img, mask)
    timings["colors"] = time.perf_counter() - t0

    emb = _embedding(img, mask)
    timings["embed"] = time.perf_counter() - t0

    tags: dict = {}
    clothing_p = None
    if emb is not None:
        clothing_p = tagging.is_clothing(emb)
        if clothing_p is not None and clothing_p < 0.5:
            issues.append({"code": "not_clothing", "message": "Hmm, that doesn't look like clothing."})
        tags = tagging.tag(emb, slot, memory)
        # Pattern cross-check: a "plain" call with 3+ big clusters is suspect (§9.4.5).
        if tags.get("pattern", {}).get("top", [{}])[0].get("label") == "plain" and \
                sum(1 for c in colors if c["share"] > 0.15) >= 3:
            tags["pattern"]["policy"] = "ask"
    category = tags.get("category", {}).get("top", [{}])[0].get("label")

    if any(q["code"] == "not_clothing" for q in issues):
        return _incomplete(issues, "needs_retake")
    cutout_png = None
    studio_png = None
    if alpha is not None:
        rgba = img.copy()
        rgba.putalpha(Image.fromarray((alpha * 255).astype(np.uint8)))
        bbox = rgba.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
        if bbox:
            rgba = rgba.crop(bbox)
        rgba.thumbnail((1024, 1024))
        buf = io.BytesIO()
        rgba.save(buf, "PNG", optimize=True)
        if want_cutout:
            cutout_png = base64.b64encode(buf.getvalue()).decode()
        studio_buf = io.BytesIO()
        studio.render_product(rgba).save(studio_buf, "PNG", optimize=True)
        studio_png = base64.b64encode(studio_buf.getvalue()).decode()
        timings["studio"] = time.perf_counter() - t0

    return {
        "status": "ready" if emb is not None and (not want_cutout or cutout_png) else "unavailable",
        "quality_checked": True,
        "text_cleanup": cleanup,
        "product_photo_available": product_photos.configured(),
        "quality": issues,
        "slot": slot or (T.CATEGORY_SLOT.get(category) if category else None),
        "tags": tags,
        "colors": colors,
        "warmth": tagging.warmth(emb, category),
        "clothing_p": clothing_p,
        "embedding": [round(float(x), 5) for x in emb] if emb is not None else None,
        "cutout_png": cutout_png,
        "studio_png": studio_png,
        "studio": {"version": studio.VERSION, "width": studio.SIZE, "height": studio.SIZE,
                   "product_preserved": True, "generative": False,
                   "text_repaired": cleanup["changed"]} if studio_png else None,
        "coverage": float(mask.mean()) if mask is not None else None,
        "model_versions": {"tagger": tagging.VERSION, **{k: v for k, v in MODELS.status().items() if isinstance(v, bool)}},
        "timings_ms": {k: round(v * 1000, 1) for k, v in timings.items()},
    }


def _embedding(img: Image.Image, mask: np.ndarray | None = None) -> np.ndarray | None:
    normalised = imaging.normalise_for_embedding(img, mask)
    vectors = MODELS.encode_images([normalised, normalised.transpose(Image.Transpose.FLIP_LEFT_RIGHT)])
    if vectors is None:
        return None
    vector = vectors.mean(0)
    norm = np.linalg.norm(vector)
    return vector / norm if norm > 0 and np.isfinite(norm) else None


def _subjects(img: Image.Image, limit: int = 6) -> list[dict]:
    labels = MODELS.labels(img, side=512)
    if labels is None:
        return []
    out = []
    for box in imaging.person_regions(labels)[:limit]:
        crop = imaging.crop_box(img, box)
        preview = Image.new("RGB", crop.size, (255, 255, 255))
        preview.paste(crop, mask=crop.getchannel("A"))
        preview.thumbnail((1600, 1600))
        buf = io.BytesIO()
        preview.save(buf, "JPEG", quality=90)
        out.append({"box": [round(v, 4) for v in box], "crop_jpeg": base64.b64encode(buf.getvalue()).decode()})
    return out


def _incomplete(issues: list[dict], status: str) -> dict:
    return {"status": status, "quality_checked": True, "quality": issues, "slot": None,
            "tags": {}, "colors": [], "warmth": 2, "clothing_p": None,
            "embedding": None, "cutout_png": None, "studio_png": None, "studio": None, "coverage": None,
            "model_versions": {}, "timings_ms": {}}


@app.post("/v1/analyze", dependencies=[Depends(auth)])
async def analyze(file: UploadFile = File(...), memory: str | None = Form(default=None), cutout: bool = Form(default=True),
                  subject: str | None = Form(default=None), single: bool = Form(default=False)):
    data = await file.read(MAX_BYTES + 1)
    if not data:
        raise HTTPException(400, "empty upload")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "image too large")
    try:
        mem = json.loads(memory) if memory else None
        if mem is not None and (not isinstance(mem, list) or len(mem) > 60 or any(not isinstance(x, dict) for x in mem)):
            raise HTTPException(400, "memory must be a list of up to 60 items")
    except json.JSONDecodeError:
        raise HTTPException(400, "memory must be JSON")
    try:
        box = json.loads(subject) if subject else None
        if box is not None and (not isinstance(box, list) or len(box) != 4 or not all(isinstance(v, (int, float)) for v in box)):
            raise HTTPException(400, "subject must be [x0, y0, x1, y1] in 0..1")
    except json.JSONDecodeError:
        raise HTTPException(400, "subject must be JSON")
    try:
        return await run_in_threadpool(_analyze, data, mem, cutout, box, single)
    except (OSError, ValueError, Image.DecompressionBombError) as e:
        raise HTTPException(422, "Could not read this image. Choose a JPEG, PNG or WebP photo.") from e
    except Exception as e:  # noqa: BLE001
        raise HTTPException(503, "Photo processing is unavailable. Please try again.") from e


@app.post('/v1/product-photos', dependencies=[Depends(auth)], status_code=202)
async def create_product_photo(file: UploadFile = File(...)):
    data = await file.read(MAX_BYTES + 1)
    if not data:
        raise HTTPException(400, 'empty upload')
    if len(data) > MAX_BYTES:
        raise HTTPException(413, 'image too large')
    return await product_photos.request('POST', data=data)


@app.get('/v1/product-photos/{job_id}', dependencies=[Depends(auth)])
async def get_product_photo(job_id: str):
    return await product_photos.request('GET', job_id)


@app.delete('/v1/product-photos/{job_id}', dependencies=[Depends(auth)])
async def cancel_product_photo(job_id: str):
    return await product_photos.request('DELETE', job_id)


class SearchItem(BaseModel):
    id: str
    name: str | None = None
    category: str | None = None
    colors: list[str] | None = None
    pattern: str | None = None
    style: str | None = None
    embedding: list[float] | None = None


class SearchBody(BaseModel):
    q: str
    items: list[SearchItem]


@app.post("/v1/search", dependencies=[Depends(auth)])
async def search(body: SearchBody):
    items = [i.model_dump() for i in body.items]
    return {"results": await run_in_threadpool(search_mod.search, body.q, items),
            "filters": search_mod.parse_query(body.q)[0]}


class EmbedBody(BaseModel):
    texts: list[str]


@app.post("/v1/embed-text", dependencies=[Depends(auth)])
async def embed_text(body: EmbedBody):
    e = await run_in_threadpool(MODELS.encode_texts, body.texts)
    if e is None:
        raise HTTPException(503, "text encoder unavailable")
    return {"embeddings": e.round(5).tolist()}
