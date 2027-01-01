"""Product-preserving studio presentation after ML foreground extraction.

Only framing, background and shadow are rendered. Product RGB pixels are never
regenerated, recoloured or relit. Existing occlusions remain visible.
"""
from PIL import Image, ImageFilter

VERSION = "studio-preserve-v1"
SIZE = 1024
BACKGROUND = (252, 252, 250)


def render_product(cutout: Image.Image) -> Image.Image:
    subject = cutout.convert("RGBA")
    bounds = subject.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
    if not bounds:
        raise ValueError("No foreground to photograph")
    subject = subject.crop(bounds)
    # Consistent catalogue framing with generous space for a natural shadow.
    scale = min(768 / subject.width, 768 / subject.height)
    subject = subject.resize((max(1, round(subject.width * scale)), max(1, round(subject.height * scale))), Image.Resampling.LANCZOS)
    x, y = (SIZE - subject.width) // 2, (SIZE - subject.height) // 2 - 8
    canvas = Image.new("RGBA", (SIZE, SIZE), (*BACKGROUND, 255))
    silhouette = Image.new("L", canvas.size)
    silhouette.paste(subject.getchannel("A"), (x + 7, y + 16))
    soft = silhouette.filter(ImageFilter.GaussianBlur(20)).point(lambda v: round(v * 0.16))
    shadow = Image.new("RGBA", canvas.size, (30, 28, 24, 0))
    shadow.putalpha(soft)
    canvas = Image.alpha_composite(canvas, shadow)
    canvas.alpha_composite(subject, (x, y))
    return canvas.convert("RGB")
