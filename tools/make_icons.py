#!/usr/bin/env python3
"""Draw the app icon (a simple radio) as SVG + PNG. Run once: python3 tools/make_icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

out = Path(__file__).resolve().parent.parent / 'public' / 'icons'
out.mkdir(parents=True, exist_ok=True)

SVG = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" rx="112" fill="#15181e"/>
<path d="M150 190 360 96" stroke="#c9ced8" stroke-width="18" stroke-linecap="round"/>
<rect x="88" y="186" width="336" height="236" rx="40" fill="#e8553f"/>
<circle cx="190" cy="304" r="70" fill="#15181e"/><circle cx="190" cy="304" r="22" fill="#e8553f"/>
<rect x="290" y="250" width="96" height="44" rx="10" fill="#1d2a1f"/>
<rect x="290" y="318" width="96" height="16" rx="8" fill="#fff"/><rect x="290" y="350" width="96" height="16" rx="8" fill="#fff"/>
</svg>'''
(out / 'icon.svg').write_text(SVG)

def draw(n):
    s = 4 * n / 512  # supersample
    W = int(512 * s)
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    S = lambda *v: [x * s for x in v]
    d.rounded_rectangle(S(0, 0, 512, 512), radius=112 * s, fill='#15181e')
    d.line(S(150, 190, 360, 96), fill='#c9ced8', width=int(18 * s)); d.ellipse(S(141, 181, 159, 199), fill='#c9ced8'); d.ellipse(S(351, 87, 369, 105), fill='#c9ced8')
    d.rounded_rectangle(S(88, 186, 424, 422), radius=40 * s, fill='#e8553f')
    d.ellipse(S(120, 234, 260, 374), fill='#15181e'); d.ellipse(S(168, 282, 212, 326), fill='#e8553f')
    d.rounded_rectangle(S(290, 250, 386, 294), radius=10 * s, fill='#1d2a1f')
    d.rounded_rectangle(S(290, 318, 386, 334), radius=8 * s, fill='#ffffff'); d.rounded_rectangle(S(290, 350, 386, 366), radius=8 * s, fill='#ffffff')
    return im.resize((n, n), Image.LANCZOS)

for n in (180, 512):
    im = draw(n)
    if n == 180:  # iOS adds its own rounded mask; give it an opaque square
        bg = Image.new('RGB', (n, n), '#15181e'); bg.paste(im, mask=im); im = bg
    im.save(out / f'icon-{n}.png')
print('icons written to', out)
