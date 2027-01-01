import numpy as np
import pytest
from PIL import Image, ImageDraw
from app.studio import BACKGROUND, render_product


def test_studio_keeps_product_pixels_and_aspect_ratio():
    item = Image.new("RGBA", (200, 400), (0, 0, 0, 0))
    draw = ImageDraw.Draw(item)
    draw.rectangle((20, 20, 179, 379), fill=(30, 190, 90, 255))
    draw.rectangle((60, 100, 139, 170), fill=(240, 140, 190, 255))
    draw.text((65, 120), "LOGO", fill="white")
    output = render_product(item)
    assert output.mode == "RGB" and output.size == (1024, 1024)
    assert output.getpixel((0, 0)) == BACKGROUND
    expected = item.crop((20, 20, 180, 380))
    expected = expected.resize((round(160 * 768 / 360), 768), Image.Resampling.LANCZOS)
    x, y = (1024 - expected.width) // 2, (1024 - expected.height) // 2 - 8
    actual = np.asarray(output.crop((x, y, x + expected.width, y + expected.height)))
    np.testing.assert_array_equal(actual, np.asarray(expected)[:, :, :3])
    # A soft surface shadow appears outside the product, with clear canvas margins.
    assert output.getpixel((x + expected.width + 8, y + 400)) != BACKGROUND


def test_empty_mask_is_not_rendered_as_a_successful_studio_photo():
    with pytest.raises(ValueError, match="foreground"):
        render_product(Image.new("RGBA", (128, 128), (0, 0, 0, 0)))


def test_product_deployment_does_not_call_legacy_models(monkeypatch):
    import io
    import base64
    from fastapi.testclient import TestClient
    from app import main
    monkeypatch.setenv("CR_SEGMENTATION", "product")
    def forbidden(*args, **kwargs):
        raise AssertionError("Product deployment must not call legacy weights")
    monkeypatch.setattr(main, "_subjects", forbidden)
    monkeypatch.setattr(main.MODELS, "semantic_alpha", forbidden)
    monkeypatch.setattr(main.MODELS, "parse", forbidden)
    pixels = np.random.default_rng(5).integers(90, 220, (512, 512, 3), dtype=np.uint8)
    image = Image.fromarray(pixels)
    alpha = np.zeros((512, 512), dtype=np.float32)
    alpha[70:440, 80:430] = 1
    monkeypatch.setattr(main.MODELS, "product_alpha", lambda img: alpha)
    monkeypatch.setattr(main, "_embedding", lambda *args: np.array([1., 0.]))
    monkeypatch.setattr(main.tagging, "is_clothing", lambda *args: .99)
    monkeypatch.setattr(main.tagging, "tag", lambda *args: {"category": {"top": [{"label": "sandals", "p": .9}], "policy": "ask"}})
    monkeypatch.setattr(main.tagging, "warmth", lambda *args: 1)
    data = io.BytesIO(); image.save(data, "PNG")
    result = TestClient(main.app).post('/v1/analyze', files={"file": ("product.png", data.getvalue(), "image/png")})
    assert result.status_code == 200
    assert result.json()['status'] == 'ready'
    assert Image.open(io.BytesIO(base64.b64decode(result.json()['studio_png']))).size == (1024, 1024)


def test_product_mask_cleanup_keeps_both_shoes_and_drops_specks():
    from app.imaging import clean_product_mask
    alpha = np.zeros((400, 400), dtype=np.float32)
    alpha[60:340, 70:150] = 1
    alpha[60:340, 220:300] = 1
    alpha[20:24, 340:344] = 1
    result = clean_product_mask(alpha)
    assert result[200, 110] > .95 and result[200, 260] > .95
    assert result[22, 342] == 0
    assert result[200, 190] == 0
