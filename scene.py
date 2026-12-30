"""An art deco cinema box office. Renders docs/lobby-wide.jpg, docs/lobby-tall.jpg and docs/preview.jpg.

Usage:  python scene.py [resolution_percent]   (needs: pip install bpy pillow)
Prints where the lit board is in the image, so the search bar in the CSS lands exactly on it.
"""
import json
import math
import random
import sys
from pathlib import Path

import bpy  # has to come before bmesh
import bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector
from PIL import Image, ImageChops, ImageDraw, ImageFilter

DOCS = Path(__file__).resolve().parent / "docs"
POSTERS = Path(__file__).resolve().parent / "posters"
PERCENT = int(sys.argv[1]) if len(sys.argv) > 1 else 100
FONTS = Path("/usr/share/fonts/truetype")
SERIF = FONTS / "dejavu" / "DejaVuSerifCondensed-Bold.ttf"
EYE = 1.95  # eye height
COUNTER_TOP = 1.24  # top surface of the counter
REGISTER = (0.84, 0.85)  # width and height of the cash register, which can be clicked on the site
# where the popcorn machine and the projector stand: x, (x, projector size)
PLACEMENT = {"wide": {"popcorn": -2.85, "projector": (4.25, 1.0)}, "tall": {"popcorn": -2.2, "projector": (1.24, 0.85)}}
# the lit board: (height of its center, width, height)
MARQUEE = {"wide": (3.48, 4.5, 0.74), "tall": (3.52, 4.8, 0.86)}
# the door for the staff, which can be clicked on the site: (x, y of its front, bottom, width, height).
# On a phone there is no room next to the counter, so it is a low door in the counter.
DOOR = {"wide": (6.6, 2.12, 0.03, 1.12, 2.16), "tall": (1.86, 0.0, 0.215, 1.2, 0.82)}


# ---------- materials ----------

def mat(name, color=(0.5, 0.5, 0.5), roughness=0.5, metal=0.0, glow=0.0, coat=0.0,
        velvet=0.0, pattern=None, ao=0.0, relief=None):
    """pattern = (scale_xyz, detail, distortion, [(place, color), ...]); ao = reach of the corner shading."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    b = nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = roughness
    b.inputs["Metallic"].default_value = metal
    if glow:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = glow
    if coat:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.06
    if velvet:
        b.inputs["Sheen Weight"].default_value = velvet
        b.inputs["Sheen Roughness"].default_value = 0.35
        b.inputs["Sheen Tint"].default_value = (*[min(1, c * 4 + 0.05) for c in color], 1)

    position = nodes.new("ShaderNodeNewGeometry").outputs["Position"]

    def noise(scale, detail, distortion):
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = scale
        links.new(position, mapping.inputs["Vector"])
        s = nodes.new("ShaderNodeTexNoise")
        s.inputs["Scale"].default_value = 1
        s.inputs["Detail"].default_value = detail
        s.inputs["Distortion"].default_value = distortion
        links.new(mapping.outputs["Vector"], s.inputs["Vector"])
        return s.outputs["Fac"]

    source = None
    if pattern:
        scale, detail, distortion, stops = pattern
        ramp = nodes.new("ShaderNodeValToRGB")
        elements = ramp.color_ramp.elements
        while len(elements) < len(stops):
            elements.new(0.5)
        for element, (place, c) in zip(elements, stops):
            element.position, element.color = place, (*c, 1)
        links.new(noise(scale, detail, distortion), ramp.inputs["Fac"])
        source = ramp.outputs["Color"]
    if ao:  # darker in corners and joints (ambient occlusion)
        node = nodes.new("ShaderNodeAmbientOcclusion")
        node.samples = 4
        node.inputs["Distance"].default_value = ao
        node.inputs["Color"].default_value = (*color, 1)
        if source:
            links.new(source, node.inputs["Color"])
        source = node.outputs["Color"]
    if source:
        links.new(source, b.inputs["Base Color"])
    if relief:
        scale, strength = relief
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = strength
        bump.inputs["Distance"].default_value = 0.02
        links.new(noise(scale, 4, 0), bump.inputs["Height"])
        links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def glass():
    """Glass that lets light through, with a stronger reflection at the edges."""
    m = bpy.data.materials.get("glass")
    if m:
        return m
    m = bpy.data.materials.new("glass")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    transparent = nodes.new("ShaderNodeBsdfTransparent")
    gloss = nodes.new("ShaderNodeBsdfGlossy")
    gloss.inputs["Roughness"].default_value = 0.02
    edge = nodes.new("ShaderNodeLayerWeight")
    edge.inputs["Blend"].default_value = 0.22
    mix = nodes.new("ShaderNodeMixShader")
    output = nodes.new("ShaderNodeOutputMaterial")
    links.new(edge.outputs["Fresnel"], mix.inputs["Fac"])
    links.new(transparent.outputs[0], mix.inputs[1])
    links.new(gloss.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], output.inputs["Surface"])
    return m


def palette():
    walnut = ((16, 16, 1.3), 7, 1.2, [(0.35, (0.018, 0.005, 0.002)), (0.52, (0.09, 0.028, 0.008)), (0.66, (0.035, 0.01, 0.003))])
    black_marble = ((1.1, 1.1, 1.6), 11, 2.2, [(0.455, (0.004, 0.004, 0.005)), (0.493, (0.55, 0.36, 0.13)), (0.515, (0.006, 0.006, 0.007))])
    white_marble = ((0.8, 0.8, 0.8), 11, 1.8, [(0.44, (0.62, 0.55, 0.43)), (0.495, (0.2, 0.16, 0.12)), (0.54, (0.68, 0.61, 0.48))])
    return dict(
        walnut=mat("walnut", roughness=0.3, coat=0.6, pattern=walnut, ao=0.18),
        marble=mat("marble", roughness=0.07, pattern=black_marble),
        floor_black=mat("floor_black", roughness=0.09, pattern=black_marble, ao=0.05),
        floor_white=mat("floor_white", roughness=0.11, pattern=white_marble, ao=0.05),
        brass=mat("brass", (0.78, 0.5, 0.16), 0.22, metal=1.0, relief=((90, 90, 90), 0.06)),
        wall=mat("wall", (0.003, 0.052, 0.04), 0.55, ao=0.5, relief=((22, 22, 22), 0.35)),
        wall_dark=mat("wall_dark", (0.002, 0.026, 0.021), 0.45, ao=0.35),
        velvet=mat("velvet", (0.16, 0.002, 0.012), 0.9, velvet=1.0, relief=((140, 140, 140), 0.15)),
        cherry=mat("cherry", (0.28, 0.004, 0.012), 0.18, coat=1.0, ao=0.12),
        cream=mat("cream", (0.8, 0.68, 0.45), 0.45, ao=0.08),
        teal=mat("teal", (0.006, 0.17, 0.15), 0.3, coat=0.5),
        black=mat("black", (0.008, 0.008, 0.009), 0.3),
        register=mat("register", (0.72, 0.7, 0.66), 0.32, coat=0.4, ao=0.06),
        drawer=mat("drawer", (0.2, 0.2, 0.2), 0.4, ao=0.06),
        display=mat("display", (0.004, 0.004, 0.005), 0.25),
        bulb=mat("bulb", (1.0, 0.6, 0.22), glow=9.0),
        neon=mat("neon", (1.0, 0.22, 0.09), glow=5.0),
        board=mat("board", (0.9, 0.82, 0.64), 0.35, glow=0.72),
        warm=mat("warm", (1.0, 0.55, 0.18), glow=1.6),
        led=mat("led", (1.0, 0.45, 0.1), glow=3.0),
        popcorn=mat("popcorn", (1.0, 0.56, 0.04), 0.7, glow=0.1, ao=0.09),
        popcorn2=mat("popcorn2", (1.0, 0.76, 0.22), 0.7, glow=0.1, ao=0.09),
        syrup_red=mat("syrup_red", (0.45, 0.005, 0.015), 0.08, glow=0.45),
        syrup_orange=mat("syrup_orange", (0.9, 0.24, 0.004), 0.08, glow=0.45),
        syrup_green=mat("syrup_green", (0.02, 0.36, 0.07), 0.08, glow=0.45),
    )


# ---------- shapes ----------

def add_object(mesh, loc, rot=(0, 0, 0)):
    o = bpy.data.objects.new(mesh.name, mesh)
    o.location, o.rotation_euler = loc, rot
    bpy.context.collection.objects.link(o)
    return o


def make_mesh(name, verts, faces, materials, indices=None, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for m in materials:
        me.materials.append(m)
    for k, p in enumerate(me.polygons):
        p.use_smooth = smooth
        if indices:
            p.material_index = indices[k]
    me.update()
    return me


def box(x, y, z, sx, sy, sz, m, bevel=0.012, rot=(0, 0, 0)):
    t = [(a * sx / 2, b * sy / 2, c * sz / 2) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    s = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = add_object(make_mesh("box", t, s, [m]), (x, y, z), rot)
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width, mod.segments = bevel, 3
    return o


def block(x0, x1, y0, y1, z0, z1, m, bevel=0.012):
    return box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, m, bevel)


def cone(x, y, z, r0, r1, height, materials, segments=32, cap=True, rot=(0, 0, 0)):
    """A cut-off cone with its base at height z; the materials alternate around the sides."""
    n = segments
    verts = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), h)
              for r, h in ((r0, 0), (r1, height)) for i in range(n)]
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    indices = [i % len(materials) for i in range(n)]
    smooth = len(materials) == 1 and n >= 24
    faces.append(tuple(reversed(range(n))))
    indices.append(0)
    if cap:
        faces.append(tuple(range(n, 2 * n)))
        indices.append(0)
    o = add_object(make_mesh("cone", verts, faces, materials, indices, smooth), (x, y, z), rot)
    if smooth:
        mod = o.modifiers.new("e", "EDGE_SPLIT")
        mod.split_angle = math.radians(40)
    return o


def tube(points, r, m, closed=False):
    """A tube along a list of points (rods, arches, taps, rings)."""
    c = bpy.data.curves.new("c", "CURVE")
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.use_fill_caps = "3D", r, 4, True
    s = c.splines.new("POLY")
    s.points.add(len(points) - 1)
    for point, p in zip(points, s.points):
        p.co = (*point, 1)
    s.use_cyclic_u = closed
    c.materials.append(m)
    o = bpy.data.objects.new("c", c)
    bpy.context.collection.objects.link(o)
    return o


def arc(cx, y, cz, r, start, end, n=32):
    return [(cx + r * math.cos(start + (end - start) * i / n), y, cz + r * math.sin(start + (end - start) * i / n)) for i in range(n + 1)]


def ball_mesh(name, r, material, bumpy=0.0, seed=0):
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3 if not bumpy else 2, radius=r)
    for v in bm.verts:
        v.co *= 1 + rng.uniform(-bumpy, bumpy)
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    return me


def pile(meshes, x, y, z, rx, ry, height, count, rng):
    for _ in range(count):
        h = rng.random() ** 1.6
        d = math.sqrt(rng.random()) * (1 - 0.7 * h)
        u = rng.uniform(0, 2 * math.pi)
        add_object(rng.choice(meshes), (x + d * rx * math.cos(u), y + d * ry * math.sin(u), z + h * height),
                (rng.uniform(0, 6), rng.uniform(0, 6), rng.uniform(0, 6)))


def add_text(content, x, y, z, height, m, max_width=None, raised=0.008, outline=0.0):
    """outline > 0 makes a neon tube along the edges of the letters."""
    c = bpy.data.curves.new("t", "FONT")
    if SERIF.exists():
        c.font = bpy.data.fonts.load(str(SERIF), check_existing=True)
    c.body, c.size = content, height
    c.align_x = c.align_y = "CENTER"
    if outline:
        c.fill_mode, c.bevel_depth, c.bevel_resolution = "NONE", outline, 3
    else:
        c.extrude, c.bevel_depth = raised, height * 0.008
    c.materials.append(m)
    o = bpy.data.objects.new("t", c)
    o.location, o.rotation_euler = (x, y, z), (math.pi / 2, 0, 0)
    bpy.context.collection.objects.link(o)
    if max_width:
        bpy.context.view_layer.update()
        if o.dimensions.x > max_width:
            o.scale = (max_width / o.dimensions.x,) * 3
    return o


def add_light(loc, power, color, size, rot=(0, 0, 0), kind="AREA"):
    l = bpy.data.lights.new("s", kind)
    l.energy, l.color = power, color
    if kind == "AREA":
        l.size = size
    else:
        l.shadow_soft_size = size
    o = bpy.data.objects.new("s", l)
    o.location, o.rotation_euler = loc, rot
    bpy.context.collection.objects.link(o)
    return o


# ---------- parts of the scene ----------

def floor(p):
    a = 0.8
    tiles = bpy.data.collections.new("floor")
    tiles.objects.link(block(-10, 10, -15, 2.6, -0.07, -0.006, mat("grout", (0.004, 0.004, 0.004), 1.0), 0))
    for i in range(-12, 13):
        for j in range(-19, 3):
            tiles.objects.link(block(
                i * a - a / 2 + 0.004, i * a + a / 2 - 0.004, j * a - a / 2 + 0.004 + 0.6, j * a + a / 2 - 0.004 + 0.6,
                -0.06, 0.0, p["floor_black" if (i + j) % 2 else "floor_white"], 0.004))


def wall(p, door_x=None):
    block(-12, 12, 2.3, 2.5, -0.1, 16, p["wall"], 0)
    block(-12, 12, 2.24, 2.3, 0.0, 1.5, p["wall_dark"])
    block(-12, 12, 2.2, 2.3, 1.5, 1.56, p["brass"])
    for i in range(-9, 10):  # brass strips on the wall
        x = i * 1.25 + 0.62
        if door_x and abs(x - door_x) < 0.7:
            continue
        for dx in (-0.045, 0, 0.045):
            tube([(x + dx, 2.29, 1.58), (x + dx, 2.29, 15)], 0.009, p["brass"])


def sunburst(z, p):
    """Art deco rays behind the sign."""
    for k in range(19):
        u = math.radians(6 + k * 168 / 18)
        length = 2.6 if k % 2 == 0 else 2.1
        r = 0.9 + length / 2
        box(r * math.cos(u), 2.2, z + r * math.sin(u), length, 0.03, 0.035 if k % 2 == 0 else 0.018,
               p["brass"], 0.006, (0, -u, 0))
    for r in (0.85, 3.6):
        tube(arc(0, 2.2, z, r, math.radians(3), math.radians(177), 64), 0.022, p["brass"])


def counter(width, p):
    k = width / 2
    block(-k, k, 0.08, 0.95, 0.14, 1.13, p["walnut"])
    n = int(width / 0.13)
    for i in range(n):  # fluted front: half-round slats
        x = -k + (i + 0.5) * width / n
        cone(x, 0.09, 0.19, 0.052, 0.052, 0.86, [p["walnut"]], 24)
    for x in (-k, -k * 0.34, k * 0.34, k):
        block(x - 0.07, x + 0.07, -0.01, 0.12, 0.14, 1.13, p["brass"], 0.02)
    block(-k - 0.02, k + 0.02, 0.0, 0.95, 1.05, 1.15, p["brass"], 0.015)
    block(-k - 0.02, k + 0.02, 0.0, 0.95, 0.14, 0.2, p["brass"], 0.012)
    block(-k, k, 0.16, 0.9, 0.0, 0.14, p["black"], 0)
    block(-k + 0.05, k - 0.05, 0.13, 0.16, 0.085, 0.105, p["led"], 0)  # light under the counter
    block(-k - 0.16, k + 0.16, -0.16, 1.02, 1.15, COUNTER_TOP, p["marble"], 0.028)
    tube([(-k + 0.2, -0.22, 0.27), (k - 0.2, -0.22, 0.27)], 0.032, p["brass"])  # foot rail
    for i in range(6):
        x = -k + 0.4 + i * (width - 0.8) / 5
        tube([(x, -0.22, 0.27), (x, 0.06, 0.27)], 0.018, p["brass"])


def ticket_booth(p):
    """Ticket window: a brass arch with bars."""
    y, r, sz = 0.55, 0.74, 2.02
    for dr, thick in ((0, 0.05), (0.11, 0.022)):
        points = [(-r - dr, y, COUNTER_TOP)] + arc(0, y, sz, r + dr, math.pi, 0, 40) + [(r + dr, y, COUNTER_TOP)]
        tube(points, thick, p["brass"])
    for i in range(-6, 7):
        x = i * 0.108
        peak = sz + math.sqrt(max(0, r * r - x * x))
        tube([(x, y, 1.62 if abs(i) <= 3 else COUNTER_TOP), (x, y, peak)], 0.009, p["brass"])
    tube([(-0.4, y, 1.62), (0.4, y, 1.62)], 0.022, p["brass"])
    block(-r, r, 0.95, 1.0, COUNTER_TOP, sz + r * 0.6, p["velvet"], 0)
    for i in range(12):  # folds of the curtain
        x = -r + 0.06 + i * (2 * r - 0.12) / 11
        cone(x, 0.94, COUNTER_TOP, 0.06, 0.06, 1.0, [p["velvet"]], 24)
    block(-0.56, 0.56, y - 0.09, y - 0.04, 2.14, 2.46, p["cherry"], 0.02)
    tube([(a, y - 0.1, b) for a, b in ((-0.52, 2.17), (0.52, 2.17), (0.52, 2.43), (-0.52, 2.43))], 0.011, p["brass"], True)
    add_text("TICKETS", 0, y - 0.11, 2.3, 0.22, p["board"], 0.9)
    add_light((0, 0.72, 2.1), 14, (1.0, 0.6, 0.25), 0.12, kind="POINT")


def popcorn_machine(x, p, meshes, rng):
    z = COUNTER_TOP
    block(x - 0.52, x + 0.52, 0.12, 0.76, z + 0.08, z + 0.32, p["cherry"], 0.04)
    for dx in (-0.42, 0.42):
        for dy in (0.2, 0.68):
            cone(x + dx, dy, z, 0.045, 0.03, 0.09, [p["brass"]], 16)
    tube([(x - 0.46, 0.115, z + 0.2), (x + 0.46, 0.115, z + 0.2)], 0.012, p["brass"])
    for dx in (-0.48, 0.48):
        for dy in (0.16, 0.72):
            tube([(x + dx, dy, z + 0.3), (x + dx, dy, z + 1.18)], 0.022, p["brass"])
    block(x - 0.46, x + 0.46, 0.152, 0.156, z + 0.33, z + 1.16, glass(), 0)
    block(x - 0.46, x + 0.46, 0.72, 0.74, z + 0.33, z + 1.16, p["warm"], 0)
    pile(meshes, x, 0.44, z + 0.36, 0.4, 0.22, 0.34, 330, rng)
    tube([(x, 0.44, z + 1.16), (x, 0.44, z + 0.98)], 0.012, p["brass"])
    cone(x, 0.44, z + 0.76, 0.14, 0.18, 0.22, [p["brass"]], 32)
    block(x - 0.56, x + 0.56, 0.08, 0.8, z + 1.18, z + 1.4, p["cherry"], 0.05)
    add_text("POPCORN", x, 0.065, z + 1.29, 0.17, p["board"], 0.86)
    cone(x, 0.44, z + 1.4, 0.5, 0.16, 0.2, [p["cherry"], p["cream"]], 20)
    add_object(ball_mesh("finial", 0.065, p["brass"]), (x, 0.44, z + 1.66))
    add_light((x, 0.26, z + 1.06), 26, (1.0, 0.74, 0.36), 0.12, kind="POINT")


def drinks_fountain(x, p):
    """Retro drinks fountain: glass tanks of syrup and taps."""
    z = COUNTER_TOP
    block(x - 0.56, x + 0.56, 0.24, 0.74, z, z + 0.46, p["brass"], 0.06)
    block(x - 0.46, x + 0.46, 0.215, 0.24, z + 0.24, z + 0.42, p["walnut"], 0.01)
    add_text("DRINKS", x, 0.2, z + 0.33, 0.14, p["board"], 0.7)
    for i, syrup in enumerate((p["syrup_red"], p["syrup_orange"], p["syrup_green"])):
        cx = x - 0.36 + i * 0.36
        cone(cx, 0.48, z + 0.46, 0.155, 0.155, 0.05, [p["brass"]])
        cone(cx, 0.48, z + 0.51, 0.13, 0.13, 0.4, [syrup])
        cone(cx, 0.48, z + 0.5, 0.148, 0.148, 0.56, [glass()], cap=False)
        cone(cx, 0.48, z + 1.06, 0.16, 0.12, 0.07, [p["brass"]])
        add_object(ball_mesh("knob", 0.04, p["brass"]), (cx, 0.48, z + 1.16))
        tube([(cx, 0.24, z + 0.18), (cx, 0.12, z + 0.19), (cx, 0.08, z + 0.15), (cx, 0.08, z + 0.1)], 0.02, p["brass"])
        tube([(cx, 0.15, z + 0.2), (cx, 0.1, z + 0.29)], 0.012, p["brass"])
        add_object(ball_mesh(f"handle{i}", 0.032, syrup), (cx, 0.095, z + 0.31))
    block(x - 0.5, x + 0.5, 0.0, 0.26, z, z + 0.022, p["black"], 0.006)


def candy_jar(x, y, p, colors, rng):
    candies = [ball_mesh(f"b{int(x * 100)}{i}", 0.036, mat(f"candy{i}", b, 0.12, coat=1.0)) for i, b in enumerate(colors)]
    for _ in range(150):
        d, u = math.sqrt(rng.random()) * 0.17, rng.uniform(0, 2 * math.pi)
        add_object(rng.choice(candies), (x + d * math.cos(u), y + d * math.sin(u), COUNTER_TOP + 0.07 + rng.random() * 0.3))
    cone(x, y, COUNTER_TOP, 0.15, 0.17, 0.035, [p["brass"]])
    profile = [(0.17, 0.03), (0.23, 0.12), (0.23, 0.36), (0.15, 0.48)]
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        cone(x, y, COUNTER_TOP + z0, r0, r1, z1 - z0, [glass()], cap=False)
    cone(x, y, COUNTER_TOP + 0.48, 0.17, 0.17, 0.05, [p["brass"]])
    add_object(ball_mesh("lid", 0.05, p["brass"]), (x, y, COUNTER_TOP + 0.57))


def popcorn_bucket(x, y, r, height, p, meshes, rng):
    z = COUNTER_TOP
    cone(x, y, z, r * 0.72, r, height, [p["teal"], p["cream"]], 16, cap=False)
    tube([(x + r * 1.02 * math.cos(a / 24 * 2 * math.pi), y + r * 1.02 * math.sin(a / 24 * 2 * math.pi), z + height) for a in range(24)],
        0.016, p["brass"], True)
    cone(x, y, z + height * 0.36, r * 0.9, r * 0.93, height * 0.24, [p["cherry"]], 48, cap=False)
    pile(meshes, x, y, z + height - 0.04, r * 0.86, r * 0.86, r * 1.0, 85, rng)


def cup(x, y, r, height, p):
    z = COUNTER_TOP
    cone(x, y, z, r * 0.72, r, height, [p["cream"], p["cream"], p["teal"]], 24)
    cone(x, y, z + height, r * 1.07, r * 1.0, 0.035, [p["brass"]])
    tube([(x + 0.01, y, z + height), (x + 0.04, y, z + height + 0.16), (x + 0.11, y, z + height + 0.2)], 0.013, p["cherry"])


def into_group(name, place, build):
    """Attaches everything build() makes to an empty object at place, so it turns and scales together."""
    before = set(bpy.data.objects)
    build()
    children = [o for o in set(bpy.data.objects) - before if o.parent is None]
    group = bpy.data.objects.new(name, None)
    group.location = place
    bpy.context.collection.objects.link(group)
    for o in children:
        o.parent = group
        o.matrix_parent_inverse = Matrix.Translation(-Vector(place))
    return group


def reel(x, y, z, r, p):
    """A film reel facing us."""
    for rr, thick, m in ((r, 0.024, p["brass"]), (r * 0.2, 0.022, p["brass"]), (r * 0.55, 0.06, p["black"])):
        tube(arc(x, y, z, rr, 0, 2 * math.pi, 48)[:-1], thick, m, True)
    for k in range(5):
        u = k * 2 * math.pi / 5
        tube([(x, y - 0.03, z), (x + r * math.cos(u), y - 0.03, z + r * math.sin(u))], 0.015, p["brass"])


def projector(x, p):
    z = COUNTER_TOP
    for dx in (-0.28, 0.28):
        cone(x + dx, 0.4, z, 0.05, 0.035, 0.1, [p["brass"]], 16)
    block(x - 0.36, x + 0.36, 0.26, 0.58, z + 0.1, z + 0.56, p["black"], 0.07)
    block(x - 0.3, x + 0.02, 0.238, 0.26, z + 0.17, z + 0.49, p["brass"], 0.015)
    for i in range(6):
        tube([(x - 0.27, 0.232, z + 0.21 + i * 0.048), (x - 0.01, 0.232, z + 0.21 + i * 0.048)], 0.007, p["black"])
    for r, y0, length, m in ((0.13, 0.26, -0.1, p["brass"]), (0.1, 0.16, -0.1, p["black"]), (0.085, 0.06, -0.015, p["brass"])):
        cone(x + 0.18, y0, z + 0.33, r, r, -length, [m], 32, rot=(math.pi / 2, 0, 0))
    add_object(ball_mesh("lens", 0.06, mat("lens", (0.02, 0.08, 0.2), 0.0, metal=0.9)), (x + 0.18, 0.055, z + 0.33))
    for name, cx, cy, cz, r in (("reel-left", x - 0.2, 0.4, z + 0.86, 0.27), ("reel-right", x + 0.27, 0.46, z + 0.79, 0.22)):
        into_group(name, (cx, cy, cz), lambda: reel(cx, cy, cz, r, p))["r"] = r
    tube([(x - 0.2, 0.42, z + 0.56), (x - 0.2, 0.42, z + 0.86)], 0.025, p["brass"])
    tube([(x + 0.27, 0.48, z + 0.56), (x + 0.27, 0.48, z + 0.79)], 0.025, p["brass"])


def clapper_and_tickets(x, p):
    z = COUNTER_TOP
    block(x - 0.34, x + 0.34, 0.34, 0.4, z, z + 0.46, p["black"], 0.012)
    add_text("CINEMA", x, 0.33, z + 0.27, 0.11, p["cream"], 0.56, 0.002)
    add_text("SCENE 1   TAKE 7", x, 0.33, z + 0.12, 0.055, p["cream"], 0.56, 0.002)
    for row, height, tilt in ((0, 0.52, 0.0), (1, 0.66, -0.2)):
        for i in range(6):
            box(x - 0.28 + i * 0.112, 0.36, z + height + row * 0.01 - tilt * (i * 0.112 - 0.28), 0.114, 0.065, 0.09,
                   p["cream" if (i + row) % 2 else "black"], 0.004, (0, tilt, 0))
    for i in range(5):
        block(x + 0.4, x + 0.72, 0.1, 0.3, z + i * 0.022, z + i * 0.022 + 0.018, p["cherry" if i % 2 else "cream"], 0.003)


def letterboxd_dots(x, y, z, r):
    """The Letterboxd logo, with the proportions and colors from letterboxd.com/about/brand."""
    step = 1.697 * r  # distance between the centers
    # they only glow, so the lamps in the scene don't wash the colors out
    orange, green, blue, overlap = (mat(f"dots{i}", (0, 0, 0), 1.0) for i in range(4))
    for m, color in ((orange, (1.0, 0.216, 0.0)), (green, (0.0, 0.745, 0.089)), (blue, (0.051, 0.503, 0.905)), (overlap, (0.091, 0.133, 0.184))):
        shader = m.node_tree.nodes["Principled BSDF"].inputs
        shader["Specular IOR Level"].default_value = 0
        shader["Emission Color"].default_value = (*color, 1)
        shader["Emission Strength"].default_value = 0.55
    for i, m in enumerate((orange, green, blue)):
        cone(x + (i - 1) * step, y, z, r, r, 0.006, [m], 64, rot=(math.pi / 2, 0, 0))
    u = math.acos(step / 2 / r)
    for cx in (x - step / 2, x + step / 2):
        lens = arc(cx - step / 2, y - 0.008, z, r, -u, u, 16) + arc(cx + step / 2, y - 0.008, z, r, math.pi - u, math.pi + u, 16)
        add_object(make_mesh("overlap", lens, [tuple(range(len(lens)))], [overlap]), (0, 0, 0))


def cash_register(x, p):
    """A modern register seen from the customer's side, turned a little so its slope shows.
    The screen on the pole has the logo, and the sign is under it."""
    z, y = COUNTER_TOP, 0.16
    w, d = 0.35, 0.25  # half of the width and the depth of the drawer
    white, grey = p["register"], p["drawer"]

    def body():
        for sx in (-1, 1):
            for sy in (-1, 1):
                cone(x + sx * (w - 0.05), y + sy * (d - 0.05), z, 0.022, 0.022, 0.02, [p["black"]], 20)
        block(x - w, x + w, y - d, y + d, z + 0.01, z + 0.18, grey, 0.018)
        # the side view of the body: a high back and a slope down to the keys, which face the cashier
        curve = [(0.40 - 0.19 * t ** 2 * (3 - 2 * t), 0.05 + 0.33 * t) for t in (i / 14 for i in range(15))]
        side = [(-d + 0.012, 0.19), (-d + 0.03, 0.40)] + [(-d + run, h) for h, run in curve] + [(d - 0.02, 0.19)]
        k, n = w - 0.012, len(side)
        verts = [(sx * k, a, b) for sx in (-1, 1) for a, b in side]
        faces = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
        shell = add_object(make_mesh("register", verts, faces, [white]), (x, y, z))
        mod = shell.modifiers.new("b", "BEVEL")
        mod.width, mod.segments, mod.angle_limit = 0.016, 4, math.radians(40)
        block(x - k + 0.012, x + k - 0.012, y - d + 0.02, y + d - 0.03, z + 0.178, z + 0.194, p["black"], 0)  # the gap over the drawer
        o = add_text("ACCOUNT", x, y - d + 0.018, z + 0.295, 0.17, p["black"], 2 * k - 0.1, 0.006)
        o.rotation_euler.x -= math.atan2(0.018, 0.21)  # the back leans a little
        tube([(x, y - 0.12, z + 0.38), (x, y - 0.12, z + 0.62)], 0.03, white)
        cone(x, y - 0.12, z + 0.395, 0.055, 0.045, 0.02, [white], 32)

    def screen():
        sw, low, high = 0.33, z + 0.53, z + REGISTER[1]
        block(x - sw, x + sw, y - 0.18, y - 0.12, low, high, p["black"], 0.016)
        block(x - sw + 0.02, x + sw - 0.02, y - 0.183, y - 0.17, low + 0.02, high - 0.02, p["display"], 0.004)
        letterboxd_dots(x, y - 0.187, (low + high) / 2, 0.085)

    into_group("register", (x, y, z), body).rotation_euler.z = math.radians(24)
    into_group("screen", (x, y - 0.12, z), screen).rotation_euler.z = math.radians(8)


def door_leaf(place, sign_z, sign_height, lines, p):
    """The part of a door that opens: wood with a brass edge, a sign and a knob. The hinges are on the left."""
    x, y, z, w, h = place
    k = w / 2
    block(x - k, x + k, y, y + 0.05, z, z + h, p["walnut"], 0.01)
    edge = 0.045
    tube([(x + a * (k - edge), y, z + b) for a, b in ((-1, edge), (1, edge), (1, h - edge), (-1, h - edge))], 0.012, p["brass"], True)
    sign_width = w * 0.8
    block(x - sign_width / 2 - 0.025, x + sign_width / 2 + 0.025, y - 0.02, y, sign_z - sign_height / 2 - 0.025, sign_z + sign_height / 2 + 0.025, p["brass"], 0.012)
    block(x - sign_width / 2, x + sign_width / 2, y - 0.03, y, sign_z - sign_height / 2, sign_z + sign_height / 2, p["cream"], 0.01)
    row = sign_height / len(lines)
    for i, line in enumerate(lines):
        add_text(line, x, y - 0.035, sign_z + ((len(lines) - 1) / 2 - i) * row * 0.94, row * 1.02, p["cherry"], sign_width * 0.9, 0.004)


def staff_door(place, p):
    """A door in the wall with a lit window above it, in the shape of the ticket window."""
    x, y, z, w, h = place
    k, top = w / 2, z + h
    door_leaf(place, z + 1.5, 0.62, ("STAFF", "ONLY"), p)
    block(x - k + 0.09, x + k - 0.09, y - 0.01, y, z + 0.1, z + 0.34, p["brass"], 0.006)  # kick plate
    block(x - k + 0.14, x + k - 0.14, y - 0.012, y, z + 0.46, z + 0.98, p["walnut"], 0.012)
    tube([(x + a * (k - 0.14), y - 0.008, b) for a, b in ((-1, z + 0.46), (1, z + 0.46), (1, z + 0.98), (-1, z + 0.98))], 0.007, p["brass"], True)
    add_object(ball_mesh("knob", 0.045, p["brass"]), (x + k - 0.12, y - 0.06, z + 1.08))
    cone(x + k - 0.12, y, z + 1.08, 0.05, 0.05, 0.02, [p["brass"]], 24, rot=(math.pi / 2, 0, 0))

    r = k + 0.05
    for dr, thick in ((0, 0.042), (0.09, 0.02)):
        points = [(x - r - dr, y - 0.02, 0)] + arc(x, y - 0.02, top + 0.06, r + dr, math.pi, 0, 40) + [(x + r + dr, y - 0.02, 0)]
        tube(points, thick, p["brass"])
    tube([(x - r, y - 0.02, top + 0.04), (x + r, y - 0.02, top + 0.04)], 0.035, p["brass"])
    fan = arc(x, y + 0.03, top + 0.06, r, 0, math.pi, 40)
    add_object(make_mesh("fan", fan, [tuple(range(len(fan)))], [mat("fan", (1.0, 0.5, 0.16), glow=1.1)]), (0, 0, 0))
    for i in range(1, 6):
        u = i * math.pi / 6
        tube([(x + 0.14 * math.cos(u), y, top + 0.06 + 0.14 * math.sin(u)), (x + r * math.cos(u), y, top + 0.06 + r * math.sin(u))], 0.01, p["brass"])
    tube(arc(x, y, top + 0.06, 0.14, 0, math.pi, 16), 0.012, p["brass"])
    add_light((x - 0.1, y - 1.3, top + 0.9), 34, (1.0, 0.8, 0.55), 0.4, (math.radians(38), 0, 0))


def counter_door(place, p):
    """A low door in the front of the counter."""
    x, y, z, w, h = place
    k = w / 2 + 0.03
    block(x - k, x + k, y + 0.02, y + 0.1, z - 0.02, z + h + 0.02, p["black"], 0)
    door_leaf(place, z + h * 0.53, 0.4, ("STAFF", "ONLY"), p)
    for sx in (-1, 1):
        block(x + sx * k - 0.025, x + sx * k + 0.025, y - 0.015, y + 0.1, z - 0.02, z + h + 0.02, p["brass"], 0.01)
    add_object(ball_mesh("knob", 0.035, p["brass"]), (x + w / 2 - 0.06, y - 0.05, z + h * 0.53))


def wall_lamp(x, z, p):
    """A wall lamp that throws light up and down."""
    block(x - 0.05, x + 0.05, 2.22, 2.3, z - 0.3, z + 0.3, p["brass"], 0.02)
    cone(x, 2.14, z - 0.2, 0.07, 0.13, 0.4, [p["board"]], 6, cap=False)
    for dz in (-0.2, 0.2):
        tube([(x + 0.135 * math.cos(a / 6 * 2 * math.pi), 2.14 + 0.135 * math.sin(a / 6 * 2 * math.pi), z + dz) for a in range(6)],
            0.012, p["brass"], True)
    add_light((x, 2.08, z + 0.3), 9, (1.0, 0.62, 0.28), 0.05, kind="POINT")
    add_light((x, 2.08, z - 0.32), 9, (1.0, 0.62, 0.28), 0.05, kind="POINT")


def poster(x, z, name, p):
    """A framed poster; name is a 2:3 image from the posters folder."""
    w, h, y = 1.02, 1.53, 2.2
    block(x - w / 2 - 0.09, x + w / 2 + 0.09, y + 0.02, y + 0.09, z - h / 2 - 0.09, z + h / 2 + 0.09, p["brass"], 0.025)

    m = mat(f"poster_{name}", roughness=1.0)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    image = nodes.new("ShaderNodeTexImage")
    image.image = bpy.data.images.load(str(POSTERS / f"{name}.jpg"))
    b = nodes["Principled BSDF"]
    links.new(image.outputs["Color"], b.inputs["Base Color"])
    links.new(image.outputs["Color"], b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = 0.45  # so it shows in a dark corner too
    b.inputs["Specular IOR Level"].default_value = 0.0  # no reflections, or the lights wash out the dark colors
    me = make_mesh("poster", [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)], [(0, 1, 2, 3)], [m])
    uv = me.uv_layers.new()
    for loop, point in zip(uv.data, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop.uv = point
    add_object(me, (x, y, z))
    add_light((x, 1.75, z + h / 2 + 0.3), 7, (1.0, 0.8, 0.55), 0.35, (math.radians(40), 0, 0))


def curtain(x0, x1, p):
    n = 120
    verts, faces = [], []
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        y = 1.75 + 0.14 * math.sin(x * 17) + 0.04 * math.sin(x * 41)
        verts += [(x, y, 0.0), (x, y, 15.0)]
    for i in range(n):
        a = 2 * i
        faces.append((a, a + 2, a + 3, a + 1))
    add_object(make_mesh("curtain", verts, faces, [p["velvet"]], smooth=True), (0, 0, 0))


def marquee(z, width, height, p):
    """The lit board with bulbs; in the browser the search bar sits on it."""
    y = 0.2
    k, h = width / 2, height / 2
    block(-k - 0.24, k + 0.24, y + 0.03, y + 0.3, z - h - 0.24, z + h + 0.24, p["cherry"], 0.08)
    block(-k, k, y, y + 0.04, z - h, z + h, p["board"], 0.015)
    for rub, thick in ((0.035, 0.028), (0.23, 0.035)):
        tube([(a * (k + rub), y - 0.01, z + b * (h + rub)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], thick, p["brass"], True)
    bulb = ball_mesh("bulb", 0.038, p["bulb"])
    rub = 0.135
    for length, horizontal in ((width + 2 * rub, True), (height + 2 * rub, False)):
        n = round(length / 0.19)
        for i in range(n + 1):
            t = -length / 2 + i * length / n
            for s in (-1, 1):
                if horizontal:
                    add_object(bulb, (t, y - 0.01, z + s * (h + rub)))
                elif 0 < i < n:
                    add_object(bulb, (s * (k + rub), y - 0.01, z + t))
    for dx in (-k * 0.75, k * 0.75):  # rods up to the ceiling
        tube([(dx, 0.35, z + h + 0.2), (dx, 0.35, 15)], 0.022, p["brass"])


def sign(z, p):
    add_text("CINEMA", 0, 0.1, z, 0.98, p["neon"], 4.4, outline=0.017)
    add_text("CINEMA", 0, 0.2, z, 0.98, p["cherry"], 4.4, 0.03)
    for s in (-1, 1):
        for i, length in enumerate((0.62, 0.45, 0.3)):
            tube([(s * 2.45, 0.2, z + 0.17 - i * 0.17), (s * (2.45 + length), 0.2, z + 0.17 - i * 0.17)], 0.022, p["neon"])
    add_light((0, -0.15, z), 12, (1.0, 0.25, 0.1), 2.5, (math.pi / 2, 0, 0))


# ---------- scene, camera, render ----------

COLORS = [(0.75, 0.01, 0.04), (0.95, 0.42, 0.005), (0.01, 0.4, 0.1), (0.01, 0.16, 0.7), (0.45, 0.02, 0.45), (0.95, 0.75, 0.05)]


def build_scene(tall, p):
    rng = random.Random(7)
    meshes = [ball_mesh(f"k{i}", 0.045, p["popcorn" if i % 2 else "popcorn2"], 0.5, i) for i in range(8)]
    width = 6.5 if tall else 10.0
    door = DOOR["tall" if tall else "wide"]
    floor(p)
    wall(p, None if tall else door[0])
    sunburst(3.55, p)
    counter(width, p)
    ticket_booth(p)
    cash_register(0.0, p)
    marquee(*MARQUEE["tall" if tall else "wide"], p)
    sign(4.62, p)

    spots = PLACEMENT["tall" if tall else "wide"]
    ax = -spots["popcorn"]
    popcorn_machine(-ax, p, meshes, rng)
    drinks_fountain(ax, p)
    tx = 1.24 if tall else 1.38
    candy_jar(-tx, 0.34, p, COLORS, rng)
    if not tall:  # on a phone the projector takes the place of the second jar
        candy_jar(tx, 0.34, p, COLORS[::-1], rng)
    px, size = spots["projector"]
    group = into_group("projector", (px, 0.4, COUNTER_TOP), lambda: projector(px, p))
    group.scale = (size,) * 3
    for s in (-1, 1):
        wall_lamp(s * (1.3 if tall else 1.75), 2.45, p)
    if tall:
        popcorn_bucket(-3.04, 0.2, 0.17, 0.36, p, meshes, rng)
        cup(3.03, 0.2, 0.12, 0.36, p)
        counter_door(door, p)
        curtain(-5.2, -3.45, p)
        curtain(3.45, 5.2, p)
    else:
        popcorn_bucket(-2.0, 0.12, 0.17, 0.35, p, meshes, rng)
        cup(1.95, 0.08, 0.11, 0.33, p)
        cup(2.18, 0.0, 0.09, 0.27, p)
        clapper_and_tickets(-4.5, p)
        popcorn_bucket(-3.73, 0.25, 0.19, 0.4, p, meshes, rng)
        poster(-4.52, 3.32, "la-la-land", p)
        poster(4.52, 3.32, "se7en", p)
        curtain(-11, -5.35, p)
        staff_door(door, p)
        curtain(7.5, 11, p)  # further right than on the left, to make room for the door

    # lights: a warm main one from the side (soft shadows), a cold one from the other, a gentle one from above
    add_light((-6, -5, 6.5), 420, (1.0, 0.82, 0.62), 2.2, (math.radians(52), 0, math.radians(-48)))
    add_light((7, -4, 4), 130, (0.45, 0.75, 1.0), 3, (math.radians(68), 0, math.radians(58)))
    add_light((0, -6, 3), 60, (1.0, 0.92, 0.85), 5, (math.radians(84), 0, 0))
    for x in (-2.8, 2.8):
        add_light((x, -0.5, 3.9), 40, (1.0, 0.8, 0.55), 0.5, (math.radians(22), 0, 0))


def color_bleed(tall):
    """Color bleed: every colored surface and light also tints what is around it.

    Cycles does part of this by itself (bounced light), and these lights make it strong enough to see.
    """
    curtain_x = 3.9 if tall else 5.7
    ax = 2.2 if tall else 2.85
    for s in (-1, 1):  # red from the curtains on the floor, counter and wall
        red = add_light((s * (curtain_x - 0.4), 0.5, 1.6), 44, (1.0, 0.015, 0.04), 2.4, (math.pi / 2, 0, s * math.pi / 2))
        red.visible_glossy = False  # or the floor shows a sharp red rectangle
        add_light((s * (2.75 if tall else 2.7), 1.7, 3.5), 14, (1.0, 0.04, 0.03), 0.3, kind="POINT")  # frame of the board on the wall
    add_light((0, 1.75, 4.6), 38, (1.0, 0.17, 0.04), 3.2, (math.pi / 2, 0, 0))  # neon on the wall
    green = add_light((0, 2.0, 2.0), 34, (0.0, 0.75, 0.52), 5.0, (-math.pi / 2, 0, 0))  # green from the wall on the edges of things
    tiles = bpy.data.collections["floor"]  # but not on the floor, there it shows as green lines between the tiles
    green.light_linking.receiver_collection = tiles
    for tile in tiles.collection_objects:
        tile.light_linking.link_state = "EXCLUDE"
    add_light((0, 0.64, 1.6), 7, (1.0, 0.03, 0.03), 0.15, kind="POINT")  # red curtain of the ticket window on the counter
    for i, color in enumerate(((1.0, 0.02, 0.03), (1.0, 0.3, 0.0), (0.02, 1.0, 0.15))):  # syrups on the marble
        add_light((ax - 0.36 + i * 0.36, 0.02, COUNTER_TOP + 0.62), 3.5, color, 0.05, kind="POINT")
    add_light((-ax, -0.12, COUNTER_TOP + 0.55), 3, (1.0, 0.5, 0.06), 0.2, kind="POINT")  # yellow from the popcorn
    add_light((0, -0.3, 0.13), 16, (1.0, 0.4, 0.04), 6.0 if tall else 9.0)  # strip under the counter on the floor


def glow(image, radius):
    """Glow around the light sources."""
    bright = image.point(lambda v: max(0, v - 195) * 4)
    soft = bright.filter(ImageFilter.GaussianBlur(radius)).point(lambda v: int(v * 0.55))
    return ImageChops.screen(image, soft)


def darken_edges(image, mask):
    return Image.composite(image, image.point(lambda v: int(v * 0.45)), mask)


def edge_mask(size):
    mask = Image.new("L", (400, 400), 0)
    ImageDraw.Draw(mask).ellipse((-60, -50, 460, 450), fill=255)
    return mask.filter(ImageFilter.GaussianBlur(55)).resize(size)


def finish(path):
    image = Image.open(path).convert("RGB")
    image = darken_edges(glow(image, image.width * 0.007), edge_mask(image.size))
    image.save(path, quality=88)


def set_up(name, res, visible_width, center_z):
    """Makes the scene, the camera and the render settings, without rendering."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    p = palette()
    tall = name == "tall"
    build_scene(tall, p)
    color_bleed(tall)

    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.01, 0.022, 0.024, 1)
    scene.world = world

    # camera straight on, at eye height; the view is moved with lens shift, not by tilting
    cam = bpy.data.cameras.new("c")
    cam.lens, cam.sensor_width, cam.sensor_fit = 38, 36, "HORIZONTAL"
    cam.shift_y = (center_z - EYE) / visible_width
    camera = bpy.data.objects.new("c", cam)
    camera.location, camera.rotation_euler = (0, -visible_width * 38 / 36, EYE), (math.pi / 2, 0, 0)
    scene.collection.objects.link(camera)
    scene.camera = camera

    r = scene.render
    r.engine = "CYCLES"
    r.resolution_x, r.resolution_y = res
    r.resolution_percentage = PERCENT
    r.image_settings.file_format = "JPEG"
    r.image_settings.quality = 93
    path = DOCS / f"lobby-{name}.jpg"
    r.filepath = str(path)
    c = scene.cycles
    c.samples, c.adaptive_threshold = 56, 0.025
    c.use_denoising = True
    c.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 10, 5, 4, 24
    c.sample_clamp_indirect = 10
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.35

    bpy.context.view_layer.update()
    return scene, camera, path


def make(name, res, visible_width, center_z):
    scene, camera, path = set_up(name, res, visible_width, center_z)
    # where the search field, the cash register and the door are, in percent, for docs/style.css
    z, board_width, board_height = MARQUEE[name]
    door_x, door_y, door_z, door_width, door_height = DOOR[name]
    for label, x, half, y, top, bottom in (
        ("BOARD", 0, board_width / 2, 0.2, z + board_height / 2, z - board_height / 2),
        ("REGISTER", 0, REGISTER[0] / 2, -0.04, COUNTER_TOP + REGISTER[1], COUNTER_TOP),
        ("DOOR", door_x, door_width / 2, door_y, door_z + door_height, door_z),
    ):
        a = world_to_camera_view(scene, camera, Vector((x - half, y, top)))
        b = world_to_camera_view(scene, camera, Vector((x + half, y, bottom)))
        place = {"left": round(a.x * 100, 2), "top": round((1 - a.y) * 100, 2),
                 "width": round((b.x - a.x) * 100, 2), "height": round((a.y - b.y) * 100, 2)}
        print(label, name, json.dumps(place), flush=True)
    bpy.ops.render.render(write_still=True)
    finish(path)
    if name == "wide":  # a 16:9 piece for the README
        image = Image.open(path)
        w, h = image.size
        top = round((h - w * 9 / 16) * 0.56)
        image.crop((0, top, w, top + round(w * 9 / 16))).save(DOCS / "preview.jpg", quality=88)


VIEWS = {"wide": ((2240, 1680), 14.8, 2.5), "tall": ((1000, 1800), 7.0, 2.7)}

if __name__ == "__main__":
    DOCS.mkdir(exist_ok=True)
    for name in sys.argv[2:] or VIEWS:
        make(name, *VIEWS[name])
