"""Draws the posters that hang in the scene (scene.py puts them in frames). Both are our own designs, not copies of the real posters."""
import math
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

W, H = 840, 1200


def _font(path, size):
    return ImageFont.truetype(str(path), size) if path.exists() else ImageFont.load_default(size)


def _title(image, rows, font, width, base, color, accent=None):
    """Rows one under another, each stretched to the same width. accent = (letter, color)."""
    d = ImageDraw.Draw(image)
    y = base
    for row in reversed(rows):
        size = 40
        while _font(font, size + 4).getlength(row) <= width:
            size += 4
        f = _font(font, size)
        x0, top, x1, bottom = d.textbbox((0, 0), row, font=f)
        x = (W - (x1 - x0)) / 2 - x0
        y -= bottom - top
        for i, letter in enumerate(row):
            is_accent = accent and letter == accent[0]
            d.text((x + f.getlength(row[:i]), y - top), letter, font=f, fill=accent[1] if is_accent else color)
        y -= 26


def _gradient(stops):
    """A vertical color gradient; stops = [(height from 0 to 1, color), ...]."""
    strip = Image.new("RGB", (1, H))
    for y in range(H):
        t = y / (H - 1)
        (a, ba), (b, bb) = next((p, q) for p, q in zip(stops, stops[1:]) if p[0] <= t <= q[0])
        k = (t - a) / (b - a)
        strip.putpixel((0, y), tuple(round(u + (v - u) * k) for u, v in zip(ba, bb)))
    return strip.resize((W, H))


def la_la_land(font):
    """Dusk over the city, a street lamp and a bench on a hill."""
    rng = random.Random(4)
    image = _gradient([(0, (12, 16, 74)), (0.3, (62, 34, 140)), (0.5, (190, 62, 150)), (0.62, (255, 142, 96)), (1, (255, 170, 90))])
    d = ImageDraw.Draw(image)
    for _ in range(90):
        x, y, r = rng.uniform(0, W), rng.uniform(0, H * 0.4), rng.choice((2, 2, 3, 5))
        d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 244, 214))

    # distant hills, then a city full of lights
    d.polygon([(0, 760)] + [(x, 725 + 26 * math.sin(x / 90) + 14 * math.sin(x / 37)) for x in range(0, W + 1, 12)] + [(W, H), (0, H)], fill=(92, 34, 104))
    d.rectangle((0, 775, W, H), fill=(38, 18, 66))
    for _ in range(420):
        x, y = rng.uniform(0, W), 780 + 120 * rng.random() ** 1.3
        r = 1.5 + (y - 780) / 50
        d.ellipse((x - r, y - r, x + r, y + r), fill=rng.choice(((255, 206, 110), (255, 170, 90), (255, 236, 190))))

    # the hill in the foreground
    dark = (14, 9, 34)
    d.polygon([(0, 905), (260, 872), (560, 880), (W, 925), (W, H), (0, H)], fill=dark)

    # light of the lamp
    lx, ly = 590, 330
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse((lx - 150, ly - 150, lx + 150, ly + 150), fill=190)
    image.paste((255, 214, 120), mask=glow.filter(ImageFilter.GaussianBlur(70)))
    d = ImageDraw.Draw(image)
    d.rectangle((lx - 9, ly + 50, lx + 9, 900), fill=dark)
    d.rectangle((lx - 24, 850, lx + 24, 900), fill=dark)
    d.polygon([(lx - 34, ly - 40), (lx + 34, ly - 40), (lx + 22, ly + 52), (lx - 22, ly + 52)], fill=(255, 246, 206))
    d.polygon([(lx - 48, ly - 40), (lx + 48, ly - 40), (lx, ly - 84)], fill=dark)
    d.rectangle((lx - 28, ly + 48, lx + 28, ly + 62), fill=dark)

    # bench
    for y in (764, 794, 832):
        d.rectangle((210, y, 480, y + 15), fill=dark)
    for x in (230, 446):
        d.rectangle((x, 758, x + 14, 900), fill=dark)

    _title(image, ["LA LA", "LAND"], font, 480, H - 50, (255, 222, 92))
    return image


def se7en(font):
    """Seven tally marks scratched into a dirty wall."""
    rng = random.Random(7)
    image = _gradient([(0, (30, 30, 24)), (0.45, (74, 68, 50)), (1, (12, 11, 9))])

    # stains: coarse and fine noise
    for scale, strength in ((14, 70), (60, 45), (420, 40)):
        s = Image.effect_noise((scale, scale * H // W), 70).resize((W, H), Image.BICUBIC)
        image = ImageChops.multiply(image, s.point(lambda v: min(255, 255 - strength + v * strength // 128)).convert("RGB"))

    def tally(x0, y0, x1, y1, thickness, color):
        layer = Image.new("L", (W, H), 0)
        d = ImageDraw.Draw(layer)
        n = 60
        for i in range(n):
            t = i / (n - 1)
            r = thickness * (0.55 + 0.45 * math.sin(math.pi * min(1, t * 1.15 + 0.1))) + rng.uniform(-2, 2)
            x, y = x0 + (x1 - x0) * t + rng.uniform(-3, 3), y0 + (y1 - y0) * t
            d.ellipse((x - r, y - r, x + r, y + r), fill=255)
        image.paste(color, mask=layer.filter(ImageFilter.GaussianBlur(1.5)))

    bone, blood = (226, 214, 180), (214, 22, 16)
    for x in (130, 225, 320, 415, 610, 705):  # four upright ones, crossed out, then two more
        tally(x + rng.uniform(-8, 8), 190, x + rng.uniform(-14, 14), 760, 17, bone)
    tally(60, 640, 500, 300, 19, blood)

    _title(image, ["SE7EN"], font, 700, H - 90, bone, ("7", (236, 28, 20)))
    return image
