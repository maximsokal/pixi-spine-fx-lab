#!/usr/bin/env python3
"""Generate the two multipage-atlas PNGs for the pixi5-spine3.8 renderer acceptance fixture.

Both pages are saved as premultiplied-alpha RGBA PNGs because the atlas declares
PMA pages -- that is what a Spine PMA atlas page contains. Soft alpha edges
are intentional: they are the pixels that expose a dark PMA fringe if the
runtime/texture alpha mode is wrong.

The checked-in ``atlas.atlas`` uses the legacy 3.8 grammar that pixi-spine 2.1.2
understands (``rotate``/``xy``/``size``/``orig``/``offset``/``index``,
``repeat: none``, no ``pma:`` header); the harness sets the PMA alpha mode on the
page BaseTexture. Regenerating the pages does not rewrite the atlas.

Run with the project Python venv (Pillow is required):
    /e/tmp/snow-venv/Scripts/python.exe scripts/fixtures/compatibility/pixi5-spine3.8-render/generate.py
"""
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
SIZE = 64


def premultiplied(straight: Image.Image) -> Image.Image:
    """Return the PMA version of a straight-alpha RGBA image."""
    out = Image.new('RGBA', straight.size)
    src = straight.load()
    dst = out.load()
    for y in range(straight.height):
        for x in range(straight.width):
            r, g, b, a = src[x, y]
            dst[x, y] = (round(r * a / 255), round(g * a / 255), round(b * a / 255), a)
    return out


def page_a() -> Image.Image:
    """Page A: the 64x64 'body' region used by both a region and a weighted mesh."""
    im = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    px = im.load()
    for y in range(SIZE):
        for x in range(SIZE):
            # Soft elliptical blob: opaque core, linear alpha falloff to the rim.
            d = (((x - 32) / 30.0) ** 2 + ((y - 32) / 26.0) ** 2) ** 0.5
            if d >= 1.0:
                continue
            a = 255 if d < 0.55 else round(255 * (1.0 - (d - 0.55) / 0.45))
            px[x, y] = (255, 120, 30, max(0, min(255, a)))
    # A second opaque-ish accent so the page is not a single flat colour.
    for y in range(SIZE):
        for x in range(SIZE):
            if (x - 46) ** 2 + (y - 18) ** 2 <= 64:
                px[x, y] = (80, 200, 255, 220)
    return premultiplied(im)


def page_b() -> Image.Image:
    """Page B: 'wing' (32x32), 'badge' (16x16) and 'badgeAlt' (16x16) regions."""
    im = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    px = im.load()
    # wing: soft triangular wedge inside 0..32 x 0..32
    for y in range(32):
        for x in range(32):
            edge = 32 - abs(x - y) - y  # >0 inside the wedge x >= y
            if x < y:
                continue
            a = 255 if edge > 8 else round(255 * edge / 8)
            px[x, y] = (60, 220, 180, max(0, min(255, a)))
    # badge: magenta rounded square with a soft border, 32..48 x 0..16
    for y in range(16):
        for x in range(32, 48):
            dx, dy = abs(x - 40), abs(y - 8)
            edge = min(7 - dx, 7 - dy)
            a = 255 if edge > 2 else round(255 * (edge + 1) / 3)
            px[x, y] = (230, 40, 200, max(0, min(255, a)))
    # badgeAlt: yellow disc, 48..64 x 0..16
    for y in range(16):
        for x in range(48, 64):
            d = ((x - 56) ** 2 + (y - 8) ** 2) ** 0.5
            if d >= 8:
                continue
            a = 255 if d < 5 else round(255 * (8 - d) / 3)
            px[x, y] = (240, 220, 40, max(0, min(255, a)))
    return premultiplied(im)


def main() -> None:
    for name, image in (('page-a.png', page_a()), ('page-b.png', page_b())):
        target = HERE / name
        image.save(target, format='PNG', optimize=True)
        print(f'wrote {target.name} {image.size} mode={image.mode}')


if __name__ == '__main__':
    main()
