"""
surface_kit.py - camera, light and a few shapes for the pictures that are not rooms.

Everything out of doors is seen from a little above by a camera with no
perspective, so a strip of it can repeat sideways without a join. One unit is
ten world units, as in kit.py. x runs right, y back, z up; the ground is cut
open at y = 0. A point lands on the picture at (x, z cos T + y sin T).
"""
import math, os, random, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import bpy, bmesh
import kit
from kit import *
import props
from mathutils import Vector

TILT = math.radians(12)


def screen(x, y, z):
    return x, z * math.cos(TILT) + y * math.sin(TILT)


def sun(energy=3.2, color='#fff0d6', rot=(48, 0, -38), angle=0.35):
    d = bpy.data.lights.new('sun', 'SUN'); d.energy = energy; d.color = rgb(color)[:3]; d.angle = angle
    o = bpy.data.objects.new('sun', d); o.rotation_euler = [math.radians(a) for a in rot]
    bpy.context.scene.collection.objects.link(o); return o


def world(color, strength):
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True
    b = w.node_tree.nodes['Background']; b.inputs['Color'].default_value = rgb(color); b.inputs['Strength'].default_value = strength


def shoot(path, x0, x1, s0, s1, px=60, samples=16, tilt=TILT, exposure=0.1, clear=True, cut=None):
    """Picture of x0..x1 by s0..s1 at px pixels to the unit, or only the part of it inside cut=(left, top, right, bottom), in shares of the whole."""
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    w, h = x1 - x0, s1 - s0
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(w, h); cam.data.sensor_fit = 'HORIZONTAL' if w >= h else 'VERTICAL'
    cam.data.clip_end = 400
    up = (s0 + s1) / 2; d = 120        # the point on screen at the middle, pushed back along the view
    cam.rotation_euler = (math.pi / 2 - tilt, 0, 0)
    cam.location = ((x0 + x1) / 2, up * math.sin(tilt) - d * math.cos(tilt), up * math.cos(tilt) + d * math.sin(tilt))
    r = sc.render; r.engine = 'CYCLES'; r.resolution_x = round(w * px); r.resolution_y = round(h * px); r.resolution_percentage = 100
    r.film_transparent = clear; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA' if clear else 'RGB'
    cy = sc.cycles; cy.samples = samples; cy.use_denoising = True; cy.max_bounces = 4; cy.adaptive_threshold = 0.04; cy.sample_clamp_indirect = 4
    cy.caustics_reflective = cy.caustics_refractive = False; cy.transparent_max_bounces = 12
    sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = exposure
    if cut: r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_max_y, r.border_max_x, r.border_min_y = cut[0] + 1e-5, 1 - cut[1] + 1e-5, cut[2] + 1e-5, 1 - cut[3] + 1e-5      # a hair over, or a dot is lost to rounding
    r.filepath = path; bpy.ops.render.render(write_still=True)


def catcher(x0, x1, y0, y1, z=0.0):
    """Bare ground that only shows the shadows falling on it."""
    me = bpy.data.meshes.new('ground'); me.from_pydata([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [], [(0, 1, 2, 3)])
    o = kit._add(bpy.data.objects.new('ground', me), 'concrete', smooth=False); o.is_shadow_catcher = True; return o


def boxes(items, m, bevel=0.0, seg=2):
    """Many boxes as one object: items are (x, y, z, w, d, h) standing on z, with an optional lean in degrees."""
    verts, faces = [], []
    for it in items:
        x, y, z, w, d, h = it[:6]; lean = math.radians(it[6]) if len(it) > 6 else 0; n = len(verts)
        for dz in (0, h):
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                px, pz = sx * w / 2, dz
                verts.append((x + px * math.cos(lean) + pz * math.sin(lean), y + sy * d / 2, z - px * math.sin(lean) + pz * math.cos(lean)))
        faces += [[n + i for i in f] for f in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
    me = bpy.data.meshes.new('boxes'); me.from_pydata(verts, [], faces); me.update()
    return kit._add(bpy.data.objects.new('boxes', me), m, bevel, seg, smooth=False)


def taper(o, top):
    """Pull the top of a box in, by `top` units on every side."""
    zs = [v.co.z for v in o.data.vertices]; hi = max(zs)
    for v in o.data.vertices:
        if v.co.z > hi - 1e-4: v.co.x -= math.copysign(top, v.co.x); v.co.y -= math.copysign(top, v.co.y)
    return o


def sandbag(x, y, z, rot=0, s=1.0, m=None, rnd=random):
    """Fat in the middle, tied at one end."""
    m = m or mat(rnd.choice(['#c4a873', '#b3935e', '#d0b683', '#bda06a']), 0.9, wear=0.7, scale=2)
    def make(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=1)
        for v in bm.verts:
            q = lambda a, p: math.copysign(abs(a) ** p, a)
            v.co = (q(v.co.x, .62) * .36 * s, q(v.co.y, .75) * .23 * s, q(v.co.z, .72) * .145 * s * (1 - .18 * abs(v.co.x) ** 3))
    o = kit._mesh('bag', make); o.location = (x, y, z + .13 * s); o.rotation_euler = (0, math.radians(rnd.uniform(-5, 5)), math.radians(rot + rnd.uniform(-9, 9)))
    return kit._add(o, m)


def bagwall(points, rows=3, s=1.0, seed=3):
    """Sandbags along a line of (x, y), each row half a bag along and one shorter."""
    rnd = random.Random(seed)
    for r in range(rows):
        d = 0.0; run = []
        for (ax, ay), (bx, by) in zip(points, points[1:]):
            L = math.hypot(bx - ax, by - ay); a = math.degrees(math.atan2(by - ay, bx - ax)); t = 0
            while t < L: run.append((ax + (bx - ax) * t / L, ay + (by - ay) * t / L, a)); t += 0.63 * s
        for x, y, a in run[: len(run) - (r + 1) // 2] if r % 2 == 0 else run[1:]:
            off = 0.315 * s if r % 2 else 0
            sandbag(x - off * math.cos(math.radians(a)), y + r * .03, r * 0.215 * s, a, s, rnd=rnd)


def lattice(x, y, z, h, w0, w1, m='steel', bays=8, r=0.035):
    """A mast: two legs coming together, crossed all the way up."""
    at = lambda t: (w0 + (w1 - w0) * t) / 2
    for s in (-1, 1): pipe([(x + s * at(0), y, z), (x + s * at(1), y, z + h)], r * 1.5, m)
    for i in range(bays):
        a, b = i / bays, (i + 1) / bays
        pipe([(x - at(a), y, z + h * a), (x + at(b), y, z + h * b)], r, m); pipe([(x + at(a), y, z + h * a), (x - at(b), y, z + h * b)], r, m)
        pipe([(x - at(b), y, z + h * b), (x + at(b), y, z + h * b)], r, m)


def tuft(x, y, z, s=1.0, rnd=random, colors=('#8f8a4e', '#a39a58', '#75793f', '#b8a962')):
    """A clump of dry grass."""
    n = rnd.randint(6, 10); verts, faces = [], []
    for i in range(n):
        a = (i / (n - 1) - 0.5) * 1.9 + rnd.uniform(-.15, .15); h = s * rnd.uniform(.45, 1) * (1 - abs(a) * .28); w = 0.045 * s; bx = x + (i / (n - 1) - .5) * .28 * s
        yy = y + rnd.uniform(-.08, .08); k = len(verts)
        for j in range(5):
            t = j / 4; lean = a * t * t * .75
            cx, cz = bx + math.sin(lean) * h * t, z + h * t * math.cos(lean * .8); ww = w * (1 - t) + .004
            verts += [(cx - ww, yy, cz), (cx + ww, yy, cz)]
        faces += [[k + 2 * j, k + 2 * j + 1, k + 2 * j + 3, k + 2 * j + 2] for j in range(4)]
    me = bpy.data.meshes.new('tuft'); me.from_pydata(verts, [], faces); me.update(); o = bpy.data.objects.new('tuft', me)
    kit._add(o, mat(rnd.choice(colors), .8), 0, smooth=False); so = o.modifiers.new('s', 'SOLIDIFY'); so.thickness = .03 * s
    return o


def stone(x, y, z, r, m=None, rnd=random, squash=0.75):
    """A rounded lump, no two alike."""
    def make(bm):
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r)
        dirs = [Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized() for _ in range(9)]
        for v in bm.verts:
            n = v.co.normalized(); k = 1.0
            for d in dirs: k -= max(0, n.dot(d) - .72) * .75
            v.co = n * r * k
    o = kit._mesh('stone', make); o.location = (x, y, z); o.scale = (1, 1, squash); o.rotation_euler = (0, rnd.uniform(-.4, .4), rnd.uniform(0, 6.28))
    return kit._add(o, m or mat(rnd.choice(['#9a9082', '#87807a', '#a89a86', '#7d7470']), .85, wear=.8, scale=2))


def webp(png, out, q=80):
    from PIL import Image
    im = Image.open(png); im.save(out, 'WEBP', quality=q, method=6, alpha_quality=85); print(out, im.size, os.path.getsize(out) // 1024, 'KB', flush=True)


def args():
    """scene.py [OUT] [draft] [k=v]: where to write, whether it is only a look."""
    a = sys.argv[1:]; kw = dict(x.split('=', 1) for x in a if '=' in x); rest = [x for x in a if '=' not in x and x != 'draft']
    out = os.path.abspath(rest[0]) if rest else '/tmp/art3d'; os.makedirs(out, exist_ok=True)
    draft = 'draft' in a
    return out, draft, kw
