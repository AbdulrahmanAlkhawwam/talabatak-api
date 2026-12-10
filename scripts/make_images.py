"""Generates the sample shop banners and product pictures in public/images.

Each picture is a soft gradient with a large food emoji from Noto Color Emoji
(SIL Open Font License), so the demo needs no downloaded photos.
Run: python3 scripts/make_images.py
"""
import math
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

EMOJI_FONT = "/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf"
OUT = Path(__file__).resolve().parent.parent / "public" / "images"

PRODUCTS = {
    "burger": ("🍔", "#F6C177", "#E8833A"), "chicken": ("🍗", "#F7D08A", "#D9822B"),
    "hotdog": ("🌭", "#F9C784", "#E4572E"), "fries": ("🍟", "#FFE08A", "#F29E4C"),
    "shake": ("🥤", "#F8D7E3", "#E98BB0"), "roll": ("🥐", "#F3D9B1", "#B9844F"),
    "cake": ("🍰", "#F9E0D9", "#C9867A"), "cookie": ("🍪", "#EED9C4", "#A9744F"),
    "doughnut": ("🍩", "#FAD4E4", "#D96A9C"), "cocoa": ("☕", "#E6D2C3", "#7B4B36"),
    "sushi": ("🍣", "#FBD3C4", "#E5735A"), "bento": ("🍱", "#D8E8C8", "#6E9E57"),
    "ramen": ("🍜", "#F8DDB5", "#D08A3E"), "edamame": ("🫛", "#DCEFC9", "#6FA84F"),
    "pizza": ("🍕", "#FBD8A8", "#E0662F"), "spaghetti": ("🍝", "#FBE3B0", "#D98C3A"),
    "bread": ("🥖", "#F1DDB8", "#B98544"), "steak": ("🥩", "#F4C6BE", "#B4433A"),
    "skewer": ("🍢", "#F5D2B5", "#C0683A"), "wrap": ("🌯", "#F0DDB9", "#B98A4A"),
    "corn": ("🌽", "#FBEBA5", "#D9A92B"), "orange": ("🍊", "#FFE0B2", "#F57C00"),
    "smoothie": ("🥭", "#FFE7A8", "#F0A030"), "coffee": ("🧋", "#E9D8C8", "#8A5A3C"),
    "lemon": ("🍋", "#F4F6B8", "#9CC23A"),
}

SHOPS = {
    1: ("🍔", "#EF2E29", "#8E1512"), 2: ("🧁", "#E86A92", "#7A2546"),
    3: ("🍣", "#2E8B6E", "#0F3D30"), 4: ("🍕", "#E0662F", "#7C2A0D"),
    5: ("🔥", "#5B3A29", "#1E120C"), 6: ("🥤", "#30C68D", "#0C5A3E"),
}

_font = ImageFont.truetype(EMOJI_FONT, 109)  # the only size the bitmap font has


def gradient(size, top, bottom):
    """Diagonal gradient from the top-left corner (top) to the bottom-right (bottom)."""
    w, h = size
    small = Image.new("L", (64, 64))
    small.putdata([min(255, round((x + y) / 126 * 255)) for y in range(64) for x in range(64)])
    mask = small.resize(size, Image.BICUBIC)
    return Image.composite(Image.new("RGB", size, bottom), Image.new("RGB", size, top), mask)


def emoji(char, size):
    img = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
    ImageDraw.Draw(img).text((80, 80), char, font=_font, embedded_color=True, anchor="mm")
    img = img.crop(img.getbbox())
    scale = size / max(img.size)
    return img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)


def with_shadow(base, sprite, center):
    shadow = Image.new("RGBA", base.size, (0, 0, 0, 0))
    alpha = sprite.split()[3].point(lambda a: a * 0.35)
    x, y = center[0] - sprite.width // 2, center[1] - sprite.height // 2
    shadow.paste((0, 0, 0, 255), (x + 10, y + 24), alpha)
    base.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(18)))
    base.alpha_composite(sprite, (x, y))


def confetti(base, seed, colour, count=26):
    rnd = random.Random(seed)
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for _ in range(count):
        r = rnd.randint(6, 22)
        x, y = rnd.randint(0, base.width), rnd.randint(0, base.height)
        d.ellipse((x - r, y - r, x + r, y + r), fill=colour + (rnd.randint(25, 60),))
    base.alpha_composite(layer)


def product(name, char, top, bottom):
    img = gradient((480, 480), top, bottom).convert("RGBA")
    confetti(img, name, (255, 255, 255))
    with_shadow(img, emoji(char, 270), (240, 232))
    img.convert("RGB").save(OUT / "products" / f"{name}.jpg", quality=86, optimize=True)


def shop(shop_id, char, top, bottom):
    img = gradient((960, 480), top, bottom).convert("RGBA")
    confetti(img, shop_id, (255, 255, 255), 40)
    big = emoji(char, 330)
    for angle, x, y in ((-14, 740, 240),):
        with_shadow(img, big.rotate(angle, expand=True, resample=Image.BICUBIC), (x, y))
    img.convert("RGB").save(OUT / "shops" / f"{shop_id}.jpg", quality=86, optimize=True)


if __name__ == "__main__":
    (OUT / "products").mkdir(parents=True, exist_ok=True)
    (OUT / "shops").mkdir(parents=True, exist_ok=True)
    for name, spec in PRODUCTS.items():
        product(name, *spec)
    for shop_id, spec in SHOPS.items():
        shop(shop_id, *spec)
    print(f"wrote {len(PRODUCTS)} products and {len(SHOPS)} shops to {OUT}")
    # The app bundles the same pictures as a fallback (assets/demo/images).
    # Pass the app's folder to refresh that copy too.
    if len(sys.argv) > 1:
        import shutil
        app_copy = Path(sys.argv[1]).resolve() / "assets" / "demo" / "images"
        shutil.rmtree(app_copy, ignore_errors=True)
        shutil.copytree(OUT, app_copy)
        print(f"copied them to {app_copy}")
