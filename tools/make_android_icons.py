#!/usr/bin/env python3
"""Generate Android launcher icons (mdpi..xxxhdpi) into android/src/main/res/."""
from pathlib import Path
from PIL import Image, ImageDraw

res_root = Path(__file__).resolve().parent.parent / 'android' / 'src' / 'main' / 'res'

def draw_icon(n):
    s = 4 * n / 512
    W = int(512 * s)
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    S = lambda *v: [x * s for x in v]
    d.rounded_rectangle(S(16, 16, 496, 496), radius=108 * s, fill='#15181e')
    d.line(S(154, 194, 356, 102), fill='#c9ced8', width=max(1, int(18 * s)))
    d.ellipse(S(145, 185, 163, 203), fill='#c9ced8')
    d.ellipse(S(347, 93, 365, 111), fill='#c9ced8')
    d.rounded_rectangle(S(92, 190, 420, 418), radius=40 * s, fill='#e8553f')
    d.ellipse(S(124, 236, 260, 372), fill='#15181e')
    d.ellipse(S(170, 282, 214, 326), fill='#e8553f')
    d.rounded_rectangle(S(288, 252, 384, 296), radius=10 * s, fill='#1d2a1f')
    d.rounded_rectangle(S(288, 318, 384, 334), radius=8 * s, fill='#ffffff')
    d.rounded_rectangle(S(288, 350, 384, 366), radius=8 * s, fill='#ffffff')
    return im.resize((n, n), Image.LANCZOS)

SIZES = {
    'mipmap-mdpi': 48,
    'mipmap-hdpi': 72,
    'mipmap-xhdpi': 96,
    'mipmap-xxhdpi': 144,
    'mipmap-xxxhdpi': 192,
}

for folder, px in SIZES.items():
    d = res_root / folder
    d.mkdir(parents=True, exist_ok=True)
    draw_icon(px).save(d / 'ic_launcher.png')

print('Android launcher icons written to', res_root)
