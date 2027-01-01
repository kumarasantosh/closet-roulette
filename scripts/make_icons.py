"""Draws the app icon set (spec §4.12): the single-line doodle face on a flat accent,
plus four seasonal variants (scarf, sunglasses, umbrella, beanie).
Usage: python3 -I scripts/make_icons.py assets
"""
import math, os, sys
from PIL import Image, ImageDraw

S = 1024
INK = (20, 20, 20)
PAPER = (244, 241, 234)
ACC = {"butter": (245, 220, 122), "mint": (143, 227, 192), "peach": (247, 181, 154), "rain": (159, 183, 201), "frost": (184, 216, 242)}
W = 34  # stroke

def wobble_circle(d, cx, cy, r, fill=None, width=W):
    pts = []
    for i in range(181):
        a = i / 180 * 2 * math.pi
        rr = r * (1 + 0.012 * math.sin(a * 3) + 0.008 * math.sin(a * 7 + 1))
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    if fill: d.polygon(pts, fill=fill)
    d.line(pts, fill=INK, width=width, joint="curve")

def face(d, extra):
    cx, cy, r = S / 2, S / 2 + 20, 300
    wobble_circle(d, cx, cy, r, fill=PAPER)
    # nose: one line
    d.line([(cx, cy - 40), (cx - 30, cy + 50), (cx + 12, cy + 62)], fill=INK, width=W, joint="curve")
    # mouth
    d.arc([cx - 120, cy + 20, cx + 120, cy + 180], 25, 155, fill=INK, width=W)
    if extra != "sunglasses":
        for ex in (-105, 105):
            d.ellipse([cx + ex - 24, cy - 95, cx + ex + 24, cy - 47], fill=INK)
    return cx, cy, r

def draw(name, accent, extra=None, out=None, size=S, bg=True, scale=1.0):
    im = Image.new("RGBA", (S, S), accent + (255,) if bg else (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy, r = face(d, extra)
    if extra == "scarf":
        d.polygon([(cx - 290, cy + 170), (cx + 290, cy + 170), (cx + 270, cy + 260), (cx - 270, cy + 260)], fill=(162, 81, 42), outline=INK)
        d.line([(cx - 290, cy + 170), (cx + 290, cy + 170), (cx + 270, cy + 260), (cx - 270, cy + 260), (cx - 290, cy + 170)], fill=INK, width=W)
        d.polygon([(cx + 120, cy + 250), (cx + 220, cy + 250), (cx + 200, cy + 420), (cx + 130, cy + 420)], fill=(162, 81, 42))
        d.line([(cx + 120, cy + 250), (cx + 130, cy + 420), (cx + 200, cy + 420), (cx + 220, cy + 250)], fill=INK, width=W)
    if extra == "sunglasses":
        for ex in (-110, 110):
            d.rounded_rectangle([cx + ex - 85, cy - 125, cx + ex + 85, cy - 25], 40, fill=INK)
        d.line([(cx - 25, cy - 85), (cx + 25, cy - 85)], fill=INK, width=W)
    if extra == "umbrella":
        ux, uy = cx + 170, cy - 300
        d.pieslice([ux - 230, uy - 160, ux + 230, uy + 160], 180, 360, fill=PAPER)
        d.arc([ux - 230, uy - 160, ux + 230, uy + 160], 180, 360, fill=INK, width=W)
        d.line([(ux - 230, uy), (ux + 230, uy)], fill=INK, width=W)
        d.line([(ux, uy), (ux, uy + 260)], fill=INK, width=W)
        d.arc([ux - 60, uy + 220, ux, uy + 290], 0, 180, fill=INK, width=W)
    if extra == "beanie":
        d.chord([cx - 300, cy - 440, cx + 300, cy - 20], 180, 360, fill=(110, 31, 45))
        d.arc([cx - 300, cy - 440, cx + 300, cy - 20], 180, 360, fill=INK, width=W)
        d.rounded_rectangle([cx - 320, cy - 250, cx + 320, cy - 170], 30, fill=PAPER, outline=INK, width=W)
        d.ellipse([cx - 55, cy - 520, cx + 55, cy - 410], fill=PAPER, outline=INK, width=W)
    if size != S:
        im = im.resize((size, size), Image.LANCZOS)
    im.save(out)

outdir = sys.argv[1]
draw("main", ACC["butter"], out=os.path.join(outdir, "icon.png"))
draw("splash", ACC["butter"], out=os.path.join(outdir, "splash-icon.png"), bg=False)
draw("adaptive", ACC["butter"], out=os.path.join(outdir, "android-icon-foreground.png"), bg=False)
Image.new("RGBA", (S, S), ACC["butter"] + (255,)).save(os.path.join(outdir, "android-icon-background.png"))
mono = Image.open(os.path.join(outdir, "android-icon-foreground.png")).convert("LA").convert("RGBA")
mono.save(os.path.join(outdir, "android-icon-monochrome.png"))
for name, acc, extra in [("scarf", "mint", "scarf"), ("sunny", "peach", "sunglasses"), ("rain", "rain", "umbrella"), ("winter", "frost", "beanie")]:
    draw(name, ACC[acc], extra, out=os.path.join(outdir, "icons", f"{name}.png"))
print("icons written")
