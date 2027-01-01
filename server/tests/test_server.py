import io

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFilter

from app import imaging
from app.main import app
from app.search import parse_query, search

client = TestClient(app)


def png(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def shirt_photo(color=(34, 48, 79), bg=(235, 232, 225), size=512, stripes=None, stripe_h=10) -> Image.Image:
    im = Image.new("RGB", (size, size), bg)
    d = ImageDraw.Draw(im)
    d.rectangle([140, 100, 372, 440], fill=color)
    if stripes:
        for y in range(100, 440, stripe_h * 2 + 4):
            d.rectangle([140, y, 372, y + stripe_h], fill=stripes)
    # texture so the blur check passes
    arr = np.asarray(im).astype(np.int16)
    noise = np.random.default_rng(0).integers(-12, 12, arr.shape)
    return Image.fromarray(np.clip(arr + noise, 0, 255).astype(np.uint8))


def test_health():
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["models"]["enabled"] is False


def test_analyze_colors_without_models():
    r = client.post("/v1/analyze", files={"file": ("s.png", png(shirt_photo()), "image/png")})
    assert r.status_code == 200, r.text
    body = r.json()
    fams = [c["family"] for c in body["colors"]]
    # No parser without models, so background is included; navy must still be found.
    assert "navy" in fams
    assert body["embedding"] is None and body["tags"] == {}
    assert body["cutout_png"] is None


def test_analyze_uses_alpha_of_existing_cutout():
    im = shirt_photo((200, 53, 44), stripes=(247, 246, 242)).convert("RGBA")
    a = Image.new("L", im.size, 0)
    ImageDraw.Draw(a).rectangle([140, 100, 372, 440], fill=255)
    im.putalpha(a)
    body = client.post("/v1/analyze", files={"file": ("s.png", png(im), "image/png")}).json()
    fams = {c["family"] for c in body["colors"]}
    assert {"red", "white"} <= fams, body["colors"]
    assert body["coverage"] < 0.5


def test_quality_gate_flags_blur_and_dark():
    blurry = shirt_photo().filter(ImageFilter.GaussianBlur(12))
    codes = {i["code"] for i in imaging.quality_gate(blurry.convert("RGBA"))}
    assert "blurry" in codes
    dark = Image.new("RGB", (300, 300), (8, 8, 10)).convert("RGBA")
    assert "dark" in {i["code"] for i in imaging.quality_gate(dark)}


def test_rejects_garbage():
    r = client.post("/v1/analyze", files={"file": ("x.png", b"not an image", "image/png")})
    assert r.status_code == 422
    assert client.post("/v1/analyze", files={"file": ("x.png", b"", "image/png")}).status_code == 400


def test_delta_e_reference():
    # Sharma et al. 2005, pair 1
    d = imaging.delta_e2000(np.array([50, 2.6772, -79.7751]), np.array([50, 0, -82.7485]))
    assert abs(float(d) - 2.0425) < 1e-3


def test_query_parser_and_rule_search():
    f, rest = parse_query("navy striped shirt for office")
    assert f == {"color": "navy", "pattern": "striped", "category": "shirt", "style": "formal"}
    items = [
        {"id": "a", "name": "Navy striped shirt", "category": "shirt", "colors": ["navy", "white"], "pattern": "striped", "style": "formal"},
        {"id": "b", "name": "Red tee", "category": "tshirt", "colors": ["red"], "pattern": "plain", "style": "street"},
        {"id": "c", "name": "Navy chinos", "category": "trousers", "colors": ["navy"], "pattern": "plain", "style": "classic"},
    ]
    res = search("navy striped shirt", items)
    assert res[0]["id"] == "a" and res[0]["exact"]
    assert "b" not in [r["id"] for r in res]
    assert parse_query("jumper")[0] == {"category": "sweater"}
    assert parse_query("neela kurta")[0] == {"color": "blue", "category": "kurta"}


def test_search_endpoint():
    r = client.post("/v1/search", json={"q": "black jeans", "items": [
        {"id": "1", "category": "jeans", "colors": ["black"]},
        {"id": "2", "category": "jeans", "colors": ["denim"]},
    ]})
    assert r.status_code == 200
    assert r.json()["results"][0]["id"] == "1"


def test_token_auth(monkeypatch):
    monkeypatch.setenv("CR_TOKEN", "s3cret")
    assert client.post("/v1/search", json={"q": "x", "items": []}).status_code == 401
    ok = client.post("/v1/search", json={"q": "x", "items": []}, headers={"Authorization": "Bearer s3cret"})
    assert ok.status_code == 200


def test_background_is_subtracted_without_a_mask():
    img = shirt_photo(bg=(214, 206, 190), stripes=(247, 246, 242), stripe_h=24)
    body = client.post("/v1/analyze", files={"file": ("s.png", png(img), "image/png")}).json()
    fams = {c["family"] for c in body["colors"]}
    assert {"navy", "white"} <= fams, body["colors"]
    assert not fams & {"beige", "cream", "tan", "khaki"}, body["colors"]


def test_unclear_photo_fails_before_models(monkeypatch):
    from app.main import MODELS
    def unexpected(*args):
        raise AssertionError("Models should not run for an unreadable photo")
    monkeypatch.setattr(MODELS, "parse", unexpected)
    blurry = shirt_photo().filter(ImageFilter.GaussianBlur(12))
    body = client.post("/v1/analyze", files={"file": ("blur.png", png(blurry), "image/png")}).json()
    assert body["status"] == "needs_retake"
    assert "blurry" in {i["code"] for i in body["quality"]}
    assert body["cutout_png"] is None and body["tags"] == {}


def test_pipeline_returns_cutout_and_attributes(monkeypatch):
    import base64
    from app.main import MODELS, tagging
    image = shirt_photo()
    mask = np.zeros((512, 512), dtype=np.float32)
    mask[100:440, 140:372] = 1
    mask[110:210, 95:420] = 1
    monkeypatch.setattr(MODELS, "parse", lambda img: (mask, "top"))
    monkeypatch.setattr(MODELS, "cutout_alpha", lambda img: None)
    monkeypatch.setattr(MODELS, "encode_images", lambda imgs: np.array([[1., 0.], [1., 0.]]))
    monkeypatch.setattr(tagging, "is_clothing", lambda emb: .99)
    monkeypatch.setattr(tagging, "tag", lambda *args: {k: {"top": [{"label": v, "p": .95}], "policy": "solid"} for k, v in [("category", "tshirt"), ("pattern", "plain"), ("style", "minimal")]})
    monkeypatch.setattr(tagging, "warmth", lambda *args: 1)
    body = client.post("/v1/analyze", files={"file": ("shirt.png", png(image), "image/png")}).json()
    assert body["status"] == "ready", body
    assert body["tags"]["category"]["top"][0]["label"] == "tshirt"
    cutout = Image.open(io.BytesIO(base64.b64decode(body["cutout_png"])))
    assert cutout.mode == "RGBA"
    assert cutout.getchannel("A").getextrema() == (0, 255)
    product_photo = Image.open(io.BytesIO(base64.b64decode(body["studio_png"])))
    assert product_photo.mode == "RGB" and product_photo.size == (1024, 1024)
    assert body["studio"]["product_preserved"] is True
    assert body["studio"]["generative"] is False
    assert body["embedding"] == [1., 0.]
    assert body["colors"]


def test_missing_models_are_explicit_and_not_ready():
    body = client.post("/v1/analyze", files={"file": ("shirt.png", png(shirt_photo()), "image/png")}).json()
    assert body["status"] == "unavailable"


def test_failed_segmentation_is_not_a_photo_quality_rejection(monkeypatch):
    from app.main import MODELS
    monkeypatch.setattr(MODELS, "parse", lambda img: (np.zeros((512, 512), dtype=np.float32), None))
    monkeypatch.setattr(MODELS, "cutout_alpha", lambda img: None)
    body = client.post("/v1/analyze", files={"file": ("shirt.png", png(shirt_photo()), "image/png")}).json()
    assert body["status"] == "unavailable"
    assert {q["code"] for q in body["quality"]} == {"background_removal_failed"}
    assert body["cutout_png"] is None


def test_local_preview_cors():
    response = client.options("/v1/analyze", headers={"Origin": "http://localhost:8090", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization"})
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:8090"


def test_small_photo_requires_retake():
    body = client.post("/v1/analyze", files={"file": ("tiny.png", png(shirt_photo(size=120)), "image/png")}).json()
    assert body["status"] == "needs_retake"
    assert "low_resolution" in {q["code"] for q in body["quality"]}


def test_oversized_upload_is_bounded(monkeypatch):
    from app import main
    monkeypatch.setattr(main, "MAX_BYTES", 32)
    assert client.post("/v1/analyze", files={"file": ("large.png", b"x" * 33, "image/png")}).status_code == 413


def test_memory_payload_is_validated():
    assert client.post("/v1/analyze", files={"file": ("shirt.png", png(shirt_photo()), "image/png")}, data={"memory": '{}'}).status_code == 400


def test_heic_image_can_be_decoded():
    import pytest
    pytest.importorskip("pillow_heif")
    raw = io.BytesIO()
    shirt_photo().save(raw, format="HEIF")
    decoded = imaging.load_rgba(raw.getvalue())
    assert decoded.mode == "RGBA" and decoded.size == (512, 512)


def test_semantic_mask_keeps_opaque_product_interiors():
    # White details inside a shoe must remain opaque, even against a white background.
    im = Image.new("RGBA", (256, 256), "white")
    ImageDraw.Draw(im).rectangle([45, 40, 210, 220], fill=(20, 190, 60, 255))
    ImageDraw.Draw(im).rectangle([105, 100, 150, 155], fill=(255, 255, 255, 255))
    probabilities = np.zeros((256, 256), dtype=np.float32)
    probabilities[40:221, 45:211] = .7
    probabilities[100:156, 105:151] = .3
    alpha = imaging.refine_semantic_mask(im, probabilities)
    assert alpha is not None
    assert alpha[120, 120] > .95, 'semantic probabilities are not transparency'
    assert alpha[190, 160] > .95
    assert alpha[10, 10] < .05


def test_clear_product_does_not_inherit_a_wrong_human_parser_slot(monkeypatch):
    from app.main import MODELS, tagging
    mask = np.zeros((512, 512), dtype=np.float32)
    mask[100:440, 140:372] = 1
    def unexpected(*args):
        raise AssertionError("Human parser must not veto semantic product segmentation")
    monkeypatch.setattr(MODELS, "parse", unexpected)
    monkeypatch.setattr(MODELS, "encode_images", lambda imgs: np.array([[1., 0.], [1., 0.]]))
    monkeypatch.setattr(MODELS, "semantic_alpha", lambda img, category: mask if category == "sandals" else None)
    monkeypatch.setattr(tagging, "is_clothing", lambda emb: .99)
    def tag(embedding, slot_hint, memory):
        assert slot_hint is None
        return {k: {"top": [{"label": v, "p": .9}], "policy": "solid"} for k, v in [("category", "sandals"), ("pattern", "plain"), ("style", "sporty")]}
    monkeypatch.setattr(tagging, "tag", tag)
    monkeypatch.setattr(tagging, "warmth", lambda *args: 1)
    response = client.post("/v1/analyze", files={"file": ("sandals.png", png(shirt_photo()), "image/png")})
    body = response.json()
    assert body["status"] == "ready", body
    assert body["slot"] == "shoes"
    assert body["tags"]["category"]["top"][0]["label"] == "sandals"
    assert body["quality"] == []


def test_low_parser_coverage_is_not_a_clarity_measure():
    codes = {q["code"] for q in imaging.quality_gate(shirt_photo().convert("RGBA"), np.zeros((512,512), dtype=np.float32))}
    assert not codes & {"tiny", "no_subject", "blurry", "dark"}


def person_labels(xs, size=(400, 600), gap=True):
    """Synthetic segformer labels: hair, face, top, arms, pants, shoes per person."""
    h, w = size
    lab = np.zeros((h, w), np.int64)
    for x in xs:
        lab[40:70, x:x + 60] = 2                 # hair
        lab[70:130, x + 10:x + 50] = 11          # face
        lab[130:250, x - 10:x + 70] = 4          # top
        lab[130:240, x - 25:x - 10] = 14         # arm
        lab[130:240, x + 70:x + 85] = 15         # arm
        lab[250:360, x:x + 60] = 6               # pants
        lab[360:380, x:x + 60] = 9               # shoes
    return lab


def test_person_regions_finds_each_person_left_to_right():
    boxes = imaging.person_regions(person_labels([300, 80]))
    assert len(boxes) == 2
    assert boxes[0][0] < boxes[1][0]
    assert all(0 <= v <= 1 for b in boxes for v in b)


def test_person_regions_splits_people_touching_shoulders():
    # 95 px apart: arms overlap so both bodies form a single blob.
    boxes = imaging.person_regions(person_labels([100, 195]))
    assert len(boxes) == 2


def test_person_regions_ignores_single_person_shoes_and_flat_lays():
    assert imaging.person_regions(person_labels([200])) == []
    shoes = np.zeros((400, 600), np.int64)
    shoes[200:260, 100:220] = 9
    shoes[200:260, 350:470] = 10
    assert imaging.person_regions(shoes) == []
    flat = np.zeros((400, 600), np.int64)
    flat[50:200, 50:250] = 4
    flat[50:350, 350:500] = 6
    assert imaging.person_regions(flat) == []


def test_person_regions_does_not_split_one_person_with_bare_midriff():
    lab = person_labels([200])
    lab[180:215, 205:255] = 11  # skin between a crop top and trousers parses as face
    assert imaging.person_regions(lab) == []


def test_person_regions_ignores_small_background_people():
    lab = person_labels([100])
    small = np.zeros_like(lab)
    small[300:330, 450:470] = 11
    small[330:390, 445:475] = 4
    assert imaging.person_regions(lab | small) == []


def test_analyze_accepts_subject_box_and_rejects_bad_ones():
    photo = png(shirt_photo())
    ok = client.post("/v1/analyze", files={"file": ("s.png", photo, "image/png")},
                     data={"subject": "[0.2, 0.15, 0.8, 0.9]", "single": "true"})
    assert ok.status_code == 200, ok.text
    assert ok.json()["status"] != "choose_subject"
    bad = client.post("/v1/analyze", files={"file": ("s.png", photo, "image/png")}, data={"subject": "[1, 2]"})
    assert bad.status_code == 400


def test_analyze_asks_to_choose_when_several_people(monkeypatch):
    from app import main
    monkeypatch.setattr(main.MODELS, "labels", lambda img, side=None: person_labels([300, 80]))
    body = client.post("/v1/analyze", files={"file": ("g.png", png(shirt_photo()), "image/png")}).json()
    assert body["status"] == "choose_subject"
    assert len(body["subjects"]) == 2 and body["subjects"][0]["crop_jpeg"]
    assert body["quality"][0]["code"] == "multiple_people"
    single = client.post("/v1/analyze", files={"file": ("g.png", png(shirt_photo()), "image/png")}, data={"single": "true"}).json()
    assert single["status"] != "choose_subject"


def test_single_mirror_selfie_neck_and_raised_hand_are_not_two_people():
    lab = np.zeros((453,512),np.int64)
    lab[35:453,80:500]=4
    lab[0:54,213:277]=11  # cropped neck
    lab[48:107,329:345]=11  # raised hand mislabeled as face
    lab[0:48,261:304]=2
    assert imaging.person_regions(lab)==[]


def test_large_raised_hand_below_face_does_not_split_one_torso():
    lab = person_labels([200])
    lab[155:215,265:310]=11  # similar size to the real face, different head band
    assert imaging.person_regions(lab)==[]
