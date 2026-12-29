"""Makes the moving parts: the frames of the film reels and the popcorn sprites.

Usage (after scene.py):  python animations.py   (needs: pip install bpy pillow)
Only the area around the projector is rendered, so it is much faster than the whole image.
"""
import json
import math
import random
import tempfile
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
from PIL import Image, ImageChops, ImageFilter, ImageStat

import scene as s

FRAMES = 8  # a reel has 5 spokes, so a 72 degree turn gives the same image
MARGIN = 32  # extra space around the crop, so the glow at its edges matches the whole image


def on_image(sc, camera, point):
    v = world_to_camera_view(sc, camera, Vector(point))
    return v.x, 1 - v.y


def reels_crop(sc, camera, reels, res):
    points = []
    for reel in reels:
        c = reel.matrix_world.translation
        r = (reel["r"] + 0.04) * reel.matrix_world.to_scale().x
        points += [on_image(sc, camera, c + Vector((dx * r, -0.05, dz * r))) for dx in (-1, 1) for dz in (-1, 1)]
    xs, ys = [t[0] * res[0] for t in points], [t[1] * res[1] for t in points]
    return int(min(xs)) - 3, int(min(ys)) - 3, int(max(xs)) + 4, int(max(ys)) + 4


def reel_frames(name):
    res, visible_width, center_z = s.VIEWS[name]
    sc, camera, _ = s.set_up(name, res, visible_width, center_z)
    reels = [bpy.data.objects["reel-left"], bpy.data.objects["reel-right"]]
    x0, y0, x1, y1 = reels_crop(sc, camera, reels, res)
    X0, Y0, X1, Y1 = x0 - MARGIN, y0 - MARGIN, x1 + MARGIN, y1 + MARGIN

    r = sc.render
    r.use_persistent_data = True
    r.use_border = r.use_crop_to_border = True
    # +0.1 pixels: Blender rounds the edges down, and without this the crop could be one row short
    r.border_min_x, r.border_max_x = (X0 + 0.1) / res[0], (X1 + 0.1) / res[0]
    r.border_min_y, r.border_max_y = (res[1] - Y1 + 0.1) / res[1], (res[1] - Y0 + 0.1) / res[1]
    r.image_settings.file_format = "PNG"
    mask = s.edge_mask(res).crop((X0, Y0, X1, Y1))

    frames = []
    for k in range(FRAMES):
        for reel in reels:
            reel.rotation_euler.y = math.radians(72 * k / FRAMES)
        r.filepath = str(Path(tempfile.gettempdir()) / f"reel-{name}-{k}.png")
        bpy.ops.render.render(write_still=True)
        image = Image.open(r.filepath).convert("RGB")
        assert image.size == (X1 - X0, Y1 - Y0), f"crop is {image.size}, expected {(X1 - X0, Y1 - Y0)}"
        image = s.darken_edges(s.glow(image, res[0] * 0.007), mask.resize(image.size))
        frames.append(image.crop((MARGIN, MARGIN, MARGIN + x1 - x0, MARGIN + y1 - y0)))

    # transparent wherever nothing changes, so the seam with the big image doesn't show
    difference = Image.new("L", frames[0].size, 0)
    for frame in frames[1:]:
        difference = ImageChops.lighter(difference, ImageChops.difference(frame, frames[0]).convert("L"))
    alpha = difference.point(lambda v: 255 if v > 9 else 0).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1))

    w, h = frames[0].size
    strip = Image.new("RGBA", (w * FRAMES, h))
    for k, frame in enumerate(frames):
        frame.putalpha(alpha)
        strip.paste(frame, (k * w, 0))
    strip.save(s.DOCS / f"reels-{name}.webp", quality=90, method=6)

    # inside of the popcorn machine, at the depth of the kettle
    machine_x = s.PLACEMENT[name]["popcorn"]
    left, top = on_image(sc, camera, (machine_x - 0.44, 0.44, s.COUNTER_TOP + 1.16))
    right, bottom = on_image(sc, camera, (machine_x + 0.44, 0.44, s.COUNTER_TOP + 0.34))
    return {
        "reels": {"x": x0 / res[0], "y": y0 / res[1], "w": (x1 - x0) / res[0], "h": (y1 - y0) / res[1],
                     "image": f"reels-{name}.webp", "frames": FRAMES},
        "popcorn": {"x": left, "y": top, "w": right - left, "h": bottom - top},
    }


def popcorn_sprites(target, count=6, size=64):
    """Popcorn with a transparent background: each one is a lump of a few bumpy balls."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    p = s.palette()
    rng = random.Random(3)
    parts = [s.ball_mesh(f"d{i}", 0.2, p["popcorn" if i % 3 == 0 else "popcorn2"], 0.35, i) for i in range(6)]
    for i in range(count):
        cx = i - (count - 1) / 2
        s.add_object(rng.choice(parts), (cx, 0, 0))
        for k in range(4):
            u = k * math.pi / 2 + rng.uniform(-0.4, 0.4)
            s.add_object(rng.choice(parts), (cx + 0.19 * math.cos(u), rng.uniform(-0.1, 0.1), 0.19 * math.sin(u)),
                      (rng.uniform(0, 6), rng.uniform(0, 6), rng.uniform(0, 6)))
    s.add_light((-2, -3, 3), 130, (1.0, 0.9, 0.75), 2, (math.radians(45), 0, math.radians(-30)))
    s.add_light((0, -1, -2), 25, (1.0, 0.55, 0.15), 3, (math.radians(150), 0, 0))
    cam = bpy.data.cameras.new("c")
    cam.type, cam.ortho_scale = "ORTHO", count
    camera = bpy.data.objects.new("c", cam)
    camera.location, camera.rotation_euler = (0, -5, 0), (math.pi / 2, 0, 0)
    sc.collection.objects.link(camera)
    sc.camera = camera
    r = sc.render
    r.engine, sc.cycles.samples, r.film_transparent = "CYCLES", 32, True
    r.resolution_x, r.resolution_y = count * size, size
    r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGBA"
    r.filepath = str(s.DOCS / "popcorn.png")
    sc.view_settings.view_transform = "Standard"
    bpy.ops.render.render(write_still=True)

    image = Image.open(r.filepath).convert("RGBA")
    now = ImageStat.Stat(image.convert("RGB"), image.getchannel("A").point(lambda a: 255 if a > 200 else 0)).mean
    channels = [channel.point([min(255, round(v * c / s_)) for v in range(256)])
              for channel, c, s_ in zip(image.split()[:3], target, now)]
    Image.merge("RGBA", (*channels, image.getchannel("A"))).save(r.filepath)


def pile_color(place):
    """Average color of the popcorn in the lower middle of the machine in the finished image."""
    image = Image.open(s.DOCS / "cinema-wide.jpg").convert("RGB")
    W, H = image.size
    region = ((place["x"] + 0.35 * place["w"]) * W, (place["y"] + 0.68 * place["h"]) * H,
             (place["x"] + 0.65 * place["w"]) * W, (place["y"] + 0.9 * place["h"]) * H)
    return ImageStat.Stat(image.crop(tuple(round(v) for v in region))).mean


if __name__ == "__main__":
    places = {name: reel_frames(name) for name in s.VIEWS}
    (s.DOCS / "animations.json").write_text(json.dumps(places, indent=1), encoding="utf-8")
    popcorn_sprites(pile_color(places["wide"]["popcorn"]))
    print("DONE", json.dumps(places))
