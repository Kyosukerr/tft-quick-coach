#!/usr/bin/env python3
"""Icône originale de l'appli : hexagone violet et losange doré sur fond nuit."""
import math, pathlib
from PIL import Image, ImageDraw, ImageFilter

OUT = pathlib.Path(__file__).resolve().parent.parent / "icons"

def hexagon(cx, cy, r):
    return [(cx + r * math.cos(math.radians(60 * i - 90)), cy + r * math.sin(math.radians(60 * i - 90))) for i in range(6)]

def icon(size, pad=0.0, round_bg=False):
    S = size * 4
    im = Image.new("RGBA", (S, S), (7, 8, 13, 255))
    d = ImageDraw.Draw(im)
    for y in range(S):  # dégradé nuit → violet sombre
        t = y / S
        d.line([(0, y), (S, y)], fill=(int(12 + 20 * (1 - t)), int(12 + 8 * (1 - t)), int(30 + 40 * (1 - t)), 255))
    c = S / 2
    r = S * (0.36 - pad)
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).polygon(hexagon(c, c, r * 1.05), fill=(140, 100, 255, 150))
    im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(S * 0.04)))
    d.polygon(hexagon(c, c, r), fill=(60, 40, 130, 255), outline=(169, 139, 255, 255), width=int(S * 0.025))
    d.polygon(hexagon(c, c, r * 0.72), outline=(110, 80, 220, 255), width=int(S * 0.012))
    k = r * 0.48  # losange (Diamond)
    d.polygon([(c, c - k), (c + k * 0.72, c), (c, c + k), (c - k * 0.72, c)], fill=(231, 184, 80, 255))
    d.polygon([(c, c - k), (c + k * 0.72, c), (c, c)], fill=(250, 214, 130, 255))
    im = im.resize((size, size), Image.LANCZOS)
    return im

OUT.mkdir(exist_ok=True)
icon(192).save(OUT / "icon-192.png")
icon(512).save(OUT / "icon-512.png")
icon(512, pad=0.07).save(OUT / "icon-maskable-512.png")
icon(180).convert("RGB").save(OUT / "apple-touch-icon.png")
print("icônes écrites dans", OUT)
