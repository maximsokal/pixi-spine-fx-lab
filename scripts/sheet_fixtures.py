#!/usr/bin/env python3
"""Synthesize small spritesheet intake fixtures with Pillow.

Development-only helper: writes deterministic PNG/WebP/JPEG files consumed by
scripts/test_sheet_core.cjs. Local files only; no network access.
"""
from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image


def sheet_2x2() -> Image.Image:
    image = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    colors = [(220, 40, 40, 255), (40, 200, 60, 255), (40, 80, 220, 255), (240, 200, 40, 255)]
    for index, color in enumerate(colors):
        image.paste(Image.new("RGBA", (30, 30), color), ((index % 2) * 32 + 1, (index // 2) * 32 + 1))
    return image


def strip_3() -> Image.Image:
    image = Image.new("RGBA", (96, 32), (0, 0, 0, 0))
    for index in range(3):
        color = (30 + index * 60, 90, 200 - index * 50, 255)
        image.paste(Image.new("RGBA", (30, 30), color), (index * 32 + 1, 1))
    return image


def premultiplied() -> Image.Image:
    image = Image.new("RGBA", (16, 16))
    image.putdata([(a, a // 2, a // 3, a) for a in range(256)])
    return image


def straight() -> Image.Image:
    image = Image.new("RGBA", (16, 16))
    image.putdata([(255, 200, 120, a) for a in range(256)])
    return image


def gray_alpha() -> Image.Image:
    image = Image.new("LA", (8, 8))
    image.putdata([((i * 32) % 256, (i * 16) % 256) for i in range(64)])
    return image


def indexed() -> Image.Image:
    image = Image.new("P", (8, 8))
    palette = []
    for i in range(256):
        palette.extend((i, 255 - i, (i * 3) % 256))
    image.putpalette(palette)
    image.putdata(list(range(64)))
    return image


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parent / "fixtures" / "sheet-intake",
    )
    args = parser.parse_args()
    output: Path = args.output
    output.mkdir(parents=True, exist_ok=True)

    sheet_2x2().save(output / "png_rgba_2x2.png")
    strip_3().save(output / "png_rgba_strip3.png")
    Image.new("RGB", (32, 32), (10, 20, 30)).save(output / "png_rgb_opaque.png")
    premultiplied().save(output / "png_premultiplied.png")
    straight().save(output / "png_straight.png")
    gray_alpha().save(output / "png_gray_alpha.png")
    indexed().save(output / "png_indexed.png", transparency=bytes(255 - i for i in range(64)))
    sheet_2x2().save(output / "webp_rgba_lossless.webp", lossless=True)
    Image.new("RGB", (16, 16), (90, 140, 220)).save(output / "jpeg_opaque.jpg", quality=90)

    for path in sorted(output.iterdir()):
        print(path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
