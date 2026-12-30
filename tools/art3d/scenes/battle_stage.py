"""
battle_stage.py - the outdoors a fight is shown in front of: camera, sky, air,
ground, and the things that stand about on it. Built from kit.py.

World: the eye is at (0, 0, EYE) looking along +y. A person is 2.4 tall. The
fight happens between y = 19 and y = 38, so nothing stands there except at the
far left and right. The horizon is 42 percent of the way down the picture.
"""
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE)); sys.path.insert(0, HERE)
import bpy
import bmesh
from mathutils import Vector, noise
import kit
from kit import *

EYE, FOCAL, HORIZON = 5.2, 2.0, 0.42


def ground_y(share):
    """How far away the ground is at this share of the way down the picture."""
    return FOCAL * EYE / (share - HORIZON)


# ----------------------------------------------------------------- the air ---
SKY = dict(ramp=[(0, '#d9b48a'), (0.6, '#f2dcb4')], glow=None, clouds=None)


def _sky_group():
    """A node group: this pixel's sky, with and without the clouds in it."""
    g = bpy.data.node_groups.new('sky', 'ShaderNodeTree')
    g.interface.new_socket('Plain', in_out='OUTPUT', socket_type='NodeSocketColor')
    g.interface.new_socket('Cloudy', in_out='OUTPUT', socket_type='NodeSocketColor')
    n, l = g.nodes, g.links; out = n.new('NodeGroupOutput')
    co = n.new('ShaderNodeTexCoord'); xyz = n.new('ShaderNodeSeparateXYZ'); l.new(co.outputs['Window'], xyz.inputs[0])
    down = n.new('ShaderNodeMath'); down.operation = 'SUBTRACT'; down.inputs[0].default_value = 1; l.new(xyz.outputs['Y'], down.inputs[1])
    r = n.new('ShaderNodeValToRGB'); r.color_ramp.interpolation = 'EASE'; l.new(down.outputs[0], r.inputs[0])
    e = r.color_ramp.elements
    while len(e) < len(SKY['ramp']): e.new(0.5)
    for i, (p, c) in enumerate(SKY['ramp']): e[i].position = p; e[i].color = rgb(c)
    col = r.outputs['Color']
    if SKY.get('glow'):
        cx, cy, rad, c, k = SKY['glow']
        mp = n.new('ShaderNodeMapping'); mp.inputs['Location'].default_value = (-cx * 2, -(1 - cy), 0); mp.inputs['Scale'].default_value = (2, 1, 0); l.new(co.outputs['Window'], mp.inputs['Vector'])
        ln = n.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; l.new(mp.outputs[0], ln.inputs[0])
        mr = n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0; mr.inputs['From Max'].default_value = rad; mr.inputs['To Min'].default_value = 1; mr.inputs['To Max'].default_value = 0; l.new(ln.outputs['Value'], mr.inputs['Value'])
        pw = n.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 2.4; l.new(mr.outputs[0], pw.inputs[0]); sc = n.new('ShaderNodeMath'); sc.operation = 'MULTIPLY'; sc.inputs[1].default_value = k; l.new(pw.outputs[0], sc.inputs[0])
        mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; l.new(sc.outputs[0], mx.inputs[0]); l.new(col, mx.inputs[6]); mx.inputs[7].default_value = rgb(c); col = mx.outputs[2]
    l.new(col, out.inputs['Plain'])
    if SKY.get('clouds'):
        c = SKY['clouds']
        mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (2 * c.get('sx', 1), c.get('sy', 3), 1); mp.inputs['Location'].default_value = (c.get('seed', 0), 0, 0); l.new(co.outputs['Window'], mp.inputs['Vector'])
        ns = n.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = c.get('scale', 2.2); ns.inputs['Detail'].default_value = c.get('detail', 3); ns.inputs['Roughness'].default_value = 0.5; ns.inputs['Distortion'].default_value = c.get('warp', 0.5); l.new(mp.outputs[0], ns.inputs['Vector'])
        mr = n.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'; mr.inputs['From Min'].default_value = c.get('lo', 0.45); mr.inputs['From Max'].default_value = c.get('hi', 0.62); mr.inputs['To Max'].default_value = c.get('k', 0.7); l.new(ns.outputs[0], mr.inputs['Value'])
        # thin out towards the horizon
        th = n.new('ShaderNodeMapRange'); th.inputs['From Min'].default_value = HORIZON; th.inputs['From Max'].default_value = c.get('fade', 0.12); l.new(down.outputs[0], th.inputs['Value'])
        mu = n.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; l.new(mr.outputs[0], mu.inputs[0]); l.new(th.outputs[0], mu.inputs[1])
        mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; l.new(mu.outputs[0], mx.inputs[0]); l.new(col, mx.inputs[6]); mx.inputs[7].default_value = rgb(c['color']); col = mx.outputs[2]
    l.new(col, out.inputs['Cloudy'])
    return g


def _air(group, start, end, power, most):
    """Every surface fades into the sky behind it as it gets further away."""
    for m in bpy.data.materials:
        if not m.use_nodes or m.get('noair'): continue
        n, l = m.node_tree.nodes, m.node_tree.links
        out = next((x for x in n if x.type == 'OUTPUT_MATERIAL'), None)
        if not out or not out.inputs['Surface'].links: continue
        src = out.inputs['Surface'].links[0].from_socket
        cam = n.new('ShaderNodeCameraData'); mr = n.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = start; mr.inputs['From Max'].default_value = end; l.new(cam.outputs['View Z Depth'], mr.inputs['Value'])
        pw = n.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = power; l.new(mr.outputs[0], pw.inputs[0])
        lp = n.new('ShaderNodeLightPath'); a = n.new('ShaderNodeMath'); a.operation = 'MULTIPLY'; a.inputs[1].default_value = most; l.new(pw.outputs[0], a.inputs[0])
        b = n.new('ShaderNodeMath'); b.operation = 'MULTIPLY'; l.new(a.outputs[0], b.inputs[0]); l.new(lp.outputs['Is Camera Ray'], b.inputs[1])
        g = n.new('ShaderNodeGroup'); g.node_tree = group; em = n.new('ShaderNodeEmission'); l.new(g.outputs['Plain'], em.inputs['Color'])
        mx = n.new('ShaderNodeMixShader'); l.new(b.outputs[0], mx.inputs[0]); l.new(src, mx.inputs[1]); l.new(em.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], out.inputs['Surface'])


def sun(rx, rz, energy, color='#fff0d8', soft=0.12):
    """rx: degrees from straight down, rz: which way it comes from (0 from behind the eye, 90 from the left)."""
    d = bpy.data.lights.new('sun', 'SUN'); d.energy = energy; d.color = rgb(color)[:3]; d.angle = soft
    o = bpy.data.objects.new('sun', d); o.rotation_euler = (math.radians(rx), 0, math.radians(-rz)); bpy.context.scene.collection.objects.link(o); o['fg'] = False
    return o


def shoot(name, out, samples=12, scale=0.5, ambient=('#ffe9cf', 0.6), air=(30, 160, 0.8, 0.95), exposure=0.0, alpha=False, cut=None):
    """Render what has been built, 1600 x 800 at scale 1, or only the part of it inside cut=(left, top, right, bottom), in shares of the whole."""
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = (0, 0, EYE); cam.rotation_euler = (math.pi / 2, 0, 0)
    cam.data.sensor_fit = 'HORIZONTAL'; cam.data.angle = 2 * math.atan(1 / FOCAL); cam.data.shift_y = -(0.5 - HORIZON) / 2; cam.data.clip_start = 0.5; cam.data.clip_end = 900
    r = sc.render; r.engine = 'CYCLES'; r.resolution_x = round(1600 * scale); r.resolution_y = round(800 * scale); r.resolution_percentage = 100
    r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
    cy = sc.cycles; cy.samples = samples; cy.use_denoising = True; cy.max_bounces = 4; cy.adaptive_threshold = 0.05; cy.sample_clamp_indirect = 4; cy.caustics_reflective = cy.caustics_refractive = False
    sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = exposure
    group = _sky_group()
    if air: _air(group, *air)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; n, l = w.node_tree.nodes, w.node_tree.links
    bg = n['Background']; bg.inputs['Color'].default_value = rgb(ambient[0]); bg.inputs['Strength'].default_value = ambient[1]
    g = n.new('ShaderNodeGroup'); g.node_tree = group; see = n.new('ShaderNodeBackground'); l.new(g.outputs['Cloudy'], see.inputs['Color'])
    lp = n.new('ShaderNodeLightPath'); mx = n.new('ShaderNodeMixShader'); l.new(lp.outputs['Is Camera Ray'], mx.inputs[0]); l.new(bg.outputs[0], mx.inputs[1]); l.new(see.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n['World Output'].inputs['Surface'])
    if cut: r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_max_y, r.border_max_x, r.border_min_y = cut[0] + 1e-5, 1 - cut[1] + 1e-5, cut[2] + 1e-5, 1 - cut[3] + 1e-5      # a hair over, or a dot is lost to rounding
    r.film_transparent = alpha; r.filepath = f'{out}/{name}.png'; bpy.ops.render.render(write_still=True)


# ------------------------------------------------------------------ ground ---
def ground(m, y0=8, y1=60, x=90, amp=0.25, freq=0.12, flat=None, seed=3, dip=None, z=0.0, fine=0.0):
    """
    Rolling earth. flat=(near, far): between these it is level, for the fight.
    dip=(x, y, r, depth): a bowl in it. m may be a material or a colour.
    """
    nx, ny = 130, 90
    def make(bm):
        vs = []
        for j in range(ny + 1):
            y = y0 + (y1 - y0) * (j / ny) ** 1.7
            for i in range(nx + 1):
                xx = (i / nx * 2 - 1) * x * (0.35 + 0.65 * j / ny)
                h = noise.noise(Vector((xx * freq, y * freq, seed))) * amp + noise.noise(Vector((xx * freq * 3.1, y * freq * 3.1, seed + 5))) * amp * 0.35
                if fine: h += noise.noise(Vector((xx * 2.2, y * 2.2, seed))) * fine
                if flat:
                    a, b = flat; k = max(0, min(1, (a - y) / 3 if y < a else (y - b) / 6)) if not (a <= y <= b) else 0
                    side = max(0, min(1, (abs(xx) - 13) / 10)); h *= max(k, side, 0.12)
                if dip:
                    d = math.hypot(xx - dip[0], (y - dip[1]) * dip[4] if len(dip) > 4 else y - dip[1]) / dip[2]
                    if d < 1: h -= dip[3] * (1 - d * d) ** 1.5
                    elif d < 1.5 and y > dip[1]: h += dip[3] * 0.34 * math.sin((d - 1) / 0.5 * math.pi) * min(1, (y - dip[1]) / dip[2] * 2)
                vs.append(bm.verts.new((xx, y, h)))
        for j in range(ny):
            for i in range(nx):
                k = j * (nx + 1) + i; bm.faces.new((vs[k], vs[k + 1], vs[k + nx + 2], vs[k + nx + 1]))
    o = kit._mesh('ground', make); o.location.z = z
    return kit._add(o, m)


def earth(a, b, c=None, scale=0.35, rough=0.95, bump=0.25, stretch=(1, 1, 1)):
    """Bare ground in two or three tones, mottled."""
    key = ('earth', a, b, c, scale, rough, bump, stretch)
    if key in kit._mats: return kit._mats[key]
    m = bpy.data.materials.new('earth'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; p = n['Principled BSDF']; p.inputs['Roughness'].default_value = rough
    co = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; l.new(co.outputs['Object'], mp.inputs['Vector'])
    big = n.new('ShaderNodeTexNoise'); big.inputs['Scale'].default_value = scale; big.inputs['Detail'].default_value = 5; big.inputs['Roughness'].default_value = 0.55; big.inputs['Distortion'].default_value = 0.6; l.new(mp.outputs[0], big.inputs['Vector'])
    r = n.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position = 0.36; e[0].color = rgb(a); e[1].position = 0.6; e[1].color = rgb(b)
    if c: x = e.new(0.7); x.color = rgb(c)
    l.new(big.outputs[0], r.inputs[0]); l.new(r.outputs[0], p.inputs['Base Color'])
    f = n.new('ShaderNodeTexNoise'); f.inputs['Scale'].default_value = 2.4; f.inputs['Detail'].default_value = 5; l.new(co.outputs['Object'], f.inputs['Vector'])
    bu = n.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = bump; bu.inputs['Distance'].default_value = 0.2; l.new(f.outputs[0], bu.inputs['Height']); l.new(bu.outputs[0], p.inputs['Normal'])
    kit._mats[key] = m
    return m


def rock(x, y, z, r, m, sx=1, sy=1, sz=0.75, seed=0, rough=0.35, rot=0):
    """A chunky boulder: planes with soft edges."""
    def make(bm):
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
        for v in bm.verts:
            v.co *= 1 + noise.noise(v.co / r * 1.3 + Vector((seed * 7.1, seed, 0))) * rough * 1.6
    o = kit._mesh('rock', make); o.location = (x, y, z); o.scale = (sx, sy, sz); o.rotation_euler = (0, 0, rot or seed * 1.7)
    d = o.modifiers.new('dec', 'DECIMATE'); d.ratio = 0.45
    b = o.modifiers.new('bev', 'BEVEL'); b.width = r * 0.09; b.segments = 3; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(18)
    return kit._add(o, m)


def rubble(x, y, r, n=26, ms=('concrete', 'concrete_warm', 'brick'), seed=0, h=0.5, size=(0.14, 0.5), z=0.0, spread=1.0):
    """A heap of broken wall, high in the middle."""
    rnd = random.Random(seed)
    for i in range(n):
        a = rnd.random() * 6.28; d = rnd.random() ** 0.65; px, py = x + math.cos(a) * d * r, y + math.sin(a) * d * r * 0.6 * spread
        s = rnd.uniform(*size) * (1.25 - d * 0.6); m = mat(rnd.choice(ms), 0.9, wear=0.7); zz = z + (1 - d) * h * rnd.uniform(0.5, 1)
        if rnd.random() < 0.35: rock(px, py, zz + s * 0.2, s * 0.62, m, seed=rnd.random() * 9)
        else:
            o = box(px, py, zz, s * rnd.uniform(0.9, 1.9), s * rnd.uniform(0.7, 1.2), s * rnd.uniform(0.45, 0.9), m, 0.05, rot=rnd.uniform(0, 180)); o.rotation_euler.x = rnd.uniform(-0.5, 0.5); o.rotation_euler.y = rnd.uniform(-0.5, 0.5)


def scatter(m, n, y=(19, 38), x=16, size=(0.05, 0.16), seed=0, keep=None):
    """Small stones over open ground."""
    rnd = random.Random(seed)
    for _ in range(n):
        yy = rnd.uniform(*y); s = rnd.uniform(*size); xx = rnd.uniform(-1, 1) * x * yy / 26
        if keep and keep(xx, yy): continue
        rock(xx, yy, s * 0.15, s, m, rnd.uniform(0.8, 1.6), 1, 0.6, seed=rnd.random() * 9)


def tuft(x, y, m, s=0.6, seed=0, n=9, z=0.0):
    """Dry grass."""
    rnd = random.Random(seed + round(x * 13 + y * 7))
    for i in range(n):
        a = rnd.uniform(-1, 1); L = s * rnd.uniform(0.6, 1.2); bx = x + rnd.uniform(-0.25, 0.25) * s
        limb([(bx, y + rnd.uniform(-.1, .1) * s, z - 0.05), (bx + a * L * 0.25, y, z + L * 0.6), (bx + a * L * 0.75, y, z + L * (1 - abs(a) * 0.35))], 0.05 * s / 0.6, 0.004, m)


def limb(points, r0, r1, m, res=3, **kw):
    """A curved, tapering branch, root, horn or cable."""
    pts = [Vector(p) for p in points]; path = []
    n = 8 if len(pts) > 2 else 1
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]; p0 = pts[max(0, i - 1)]; p3 = pts[min(len(pts) - 1, i + 2)]
        for j in range(n):
            t = j / n; path.append(0.5 * ((2 * a) + (b - p0) * t + (2 * p0 - 5 * a + 4 * b - p3) * t * t + (3 * a - p0 - 3 * b + p3) * t ** 3))
    path.append(pts[-1])
    cu = bpy.data.curves.new('limb', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 1; cu.bevel_resolution = res; cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(path) - 1)
    for i, p in enumerate(path):
        sp.points[i].co = (*p, 1); sp.points[i].radius = r0 + (r1 - r0) * i / (len(path) - 1)
    return kit._add(bpy.data.objects.new('limb', cu), m, smooth=False, **kw)


# ------------------------------------------------------------------ things ---
def tree(x, y, h, m, seed=0, r=None, lean=0, spread=1.0, twigs=3):
    """A dead tree: a fat trunk, roots, and arms that fork."""
    rnd = random.Random(seed); r = r or h * 0.055
    def grow(p, d, L, w, depth):
        d = d.normalized(); mid = p + d * L * 0.5 + Vector((rnd.uniform(-1, 1), rnd.uniform(-.4, .4), 0)) * L * 0.09; end = p + d * L + Vector((rnd.uniform(-1, 1), 0, rnd.uniform(-.2, .5))) * L * 0.14
        limb([p, mid, end], w, w * 0.62, m)
        if depth <= 0:
            limb([end, end + (end - mid).normalized() * L * 0.35 + Vector((rnd.uniform(-.2, .2) * L, 0, 0.06 * L))], w * 0.62, w * 0.1, m); return
        for s in (-1, 1) if depth > 1 or rnd.random() < 0.85 else (rnd.choice((-1, 1)),):
            q = (end - mid).normalized(); q = Vector((q.x + s * rnd.uniform(0.45, 0.95) * spread, q.y + rnd.uniform(-.35, .35), q.z + rnd.uniform(-.1, .25)))
            grow(end, q, L * rnd.uniform(0.55, 0.74), w * 0.6, depth - 1)
        if rnd.random() < 0.5: # a snapped stub
            s = rnd.choice((-1, 1)); limb([mid, mid + Vector((s * L * 0.2, 0, L * 0.12))], w * 0.55, w * 0.35, m)
    grow(Vector((x, y, -0.2)), Vector((lean, 0, 1)), h * 0.42, r, twigs)
    for i in range(5):
        a = i * 1.26 + rnd.random(); limb([(x, y, r * 2.2), (x + math.cos(a) * r * 1.5, y + math.sin(a) * r * 1.2, r * 0.6), (x + math.cos(a) * r * 3.4, y + math.sin(a) * r * 2.4, -0.1)], r * 0.62, r * 0.15, m)


def car(x, y, rot, paint, seed=0, z=0.0, tyres=(1, 1, 1, 1), smashed=True, scale=1.0, tilt=0, van=False):
    """A fat little saloon that is going nowhere. rot 0 faces right."""
    rnd = random.Random(seed); made = []; before = set(bpy.context.scene.collection.objects)
    body = mat(paint, 0.45, wear=1.0, coat=0.2); dark = mat('#241d24', 0.35); rust = mat('#8a4a2c', 0.9, wear=0.8); chrome = mat('#b9b6ae', 0.35, 0.5, wear=0.6)
    if van: low = [(-2.35, .45), (-2.4, 1.2), (-2.2, 2.35), (1.0, 2.4), (1.7, 1.5), (2.3, 1.35), (2.4, .45)]
    else: low = [(-2.4, .45), (-2.5, 1.0), (-2.2, 1.28), (-1.5, 1.36), (1.2, 1.36), (2.2, 1.2), (2.5, .95), (2.45, .45)]
    slab(low, -0.95, 1.9, body, 0.16)
    if not van:
        slab([(-1.55, 1.3), (-1.15, 1.98), (-.95, 2.08), (.35, 2.08), (.55, 1.98), (1.2, 1.3)], -0.8, 1.6, body, 0.14)
        slab([(-1.28, 1.38), (-.98, 1.9), (-.35, 1.9), (-.35, 1.38)], -0.86, 1.72, dark, 0.05); slab([(-.2, 1.38), (-.2, 1.9), (.36, 1.9), (.9, 1.38)], -0.86, 1.72, dark, 0.05)
    else:
        slab([(-.1, 1.4), (-.1, 2.1), (.85, 2.1), (1.4, 1.4)], -1.0, 2.0, dark, 0.05)
        box(-1.2, 0, 1.2, 1.7, 1.98, 0.14, mat(mixc(paint, '#ffffff', .4), .5, wear=.8), 0.03)
    for i, (wx, sy) in enumerate(((-1.45, -1), (1.5, -1), (-1.45, 1), (1.5, 1))):
        ring(wx, sy * 0.9, .52, .5, .12, mat(mixc(paint, '#1d1a22', .5), .6))
        if tyres[i]: cyl(wx, sy * 0.86, .44, .44, .34, mat('#2b2830', 0.9), axis='y', bevel=0.09); cyl(wx, sy * 1.02, .44, .22, .08, chrome, axis='y')
        else: cyl(wx, sy * 0.86, .42, .24, .3, rust, axis='y')
    for s in (-1, 1): box(s * 2.45, 0, .5, .2, 2.0, .24, chrome, .07)
    for s in (-1, 1): cyl(2.46, s * .62, 1.02, .19, .14, mat('#efe2c4', .3), axis='x'); cyl(-2.46, s * .68, 1.05, .13, .12, mat('#a8352a', .4), axis='x')
    box(.05, -.97, .95, .06, .03, .5, dark, .01); box(-.12, -.99, 1.12, .22, .05, .07, chrome, .02)
    for _ in range(4): ball(rnd.uniform(-2, 2), -.95, rnd.uniform(.6, 1.15), rnd.uniform(.12, .3), rust, sy=.12, sz=.7)
    if smashed: o = box(1.75, 0, 1.36, 1.3, 1.7, .1, body, .04); o.rotation_euler.y = math.radians(-24); o.location.z += .22
    made = [o for o in bpy.context.scene.collection.objects if o not in before]
    return place(made, x, y, z, rot, scale, tilt)


def place(objs, x, y, z=0, rot=0, scale=1.0, tilt=0, roll=0):
    """Turn, size and move a group that was built round the origin."""
    e = bpy.data.objects.new('grp', None); bpy.context.scene.collection.objects.link(e)
    for o in objs: o.parent = e
    e.location = (x, y, z); e.rotation_euler = (math.radians(roll), math.radians(tilt), math.radians(rot)); e.scale = (scale,) * 3
    return e


def group(fn, *a, **kw):
    """Run something that builds round the origin and hand back what it made."""
    before = set(bpy.context.scene.collection.objects); fn(*a, **kw)
    return [o for o in bpy.context.scene.collection.objects if o not in before]


def house(w=7, d=6, h=3.4, wall='#c9b48e', roof='#7a4a3a', trim='#efe2c4', seed=0, ruin=0.5, door=0, chimney=1, floors=1):
    """A clapboard house, front to the eye, built round its own feet. ruin 0..1 is how much is gone, from the right."""
    rnd = random.Random(seed); pale = mat(wall, .8, wear=1.0); inside = mat('#2c2028', .95); tr = mat(trim, .7, wear=.8); H_ = h * floors
    wreck = lambda px, z: (px / w + .5) * 1.1 + z / (H_ * 2.2) + rnd.uniform(-.12, .12) > 1.55 - ruin
    box(0, d * .5 + .3, 0, w - .5, d - .5, H_ * (1 - ruin * .25), inside, 0)
    box(-w * ruin * .16, d * .55, 0, w * (1 - ruin * .33), d * .9, H_, mat(mixc(wall, '#1d1a22', .35), .9, wear=1), 0)
    box(0, d * .5, 0, w + .5, d + .5, .35, mat('concrete', .9, wear=.9), .06)
    rows = max(5, round(H_ / .36)); dz = (H_ - .35) / rows
    holes = [(-w * .28, .95, 1.25, 1.35), (w * .27, .95, 1.25, 1.35)] + ([(-w * .28, h + .7, 1.2, 1.3), (0, h + .7, 1.2, 1.3), (w * .27, h + .7, 1.2, 1.3)] if floors > 1 else []) + [(door, 0, 1.2, 2.5)]
    for i in range(rows):
        z = .35 + i * dz; x0, x1 = -w / 2, w / 2
        cuts = sorted([(hx - hw / 2, hx + hw / 2) for hx, hz, hw, hh in holes if z + dz * .5 > hz and z + dz * .5 < hz + hh]); segs = []; px = x0
        for a, b in cuts: segs.append((px, a)); px = b
        segs.append((px, x1))
        for a, b in segs:
            while b > a + .1 and wreck(b - .1, z): b -= rnd.uniform(.25, .7)
            if b - a > .15: o = box((a + b) / 2, -.02, z, b - a, .16, dz + .05, pale, .03); o.rotation_euler.x = .09
    for hx, hz, hw, hh in holes:
        if wreck(hx, hz + .3) and hx != door: continue
        box(hx, .1, hz, hw, .1, hh, inside, 0)
        for s in (-1, 1): box(hx + s * hw / 2, -.12, hz, .16, .16, hh + .1, tr, .03)
        box(hx, -.12, hz + hh, hw + .4, .2, .18, tr, .03)
        if hx != door:
            box(hx, -.14, hz - .1, hw + .4, .28, .14, tr, .03); k = rnd.random()
            if k < .55:
                for q in range(rnd.choice((1, 2, 2))): o = box(hx, -.22, hz + .25 + q * .5, hw + .5, .08, .24, mat('wood', .85, wear=1), .02); o.rotation_euler.y = rnd.uniform(-.3, .3)
            else: box(hx, -.05, hz, .08, .1, hh, tr, .01); box(hx, -.05, hz + hh * .48, hw, .1, .08, tr, .01)
        else: o = box(hx + .1, .02, .35, 1.0, .1, 2.05, mat(rnd.choice(['teal', 'rust', 'navy']), .6, wear=1), .03); o.rotation_euler.z = -.5; o.rotation_euler.y = .06
    for s in (-1, 1):
        if s > 0 and ruin > .35: continue
        box(s * w / 2, -.06, .2, .22, .22, H_, tr, .03)
    # the roof: planks on rafters, fewer towards the bad end
    rise = w * .3; L = math.hypot(w / 2 + .5, rise); ang = math.atan2(rise, w / 2 + .5)
    rf = mat(roof, .8, wear=1.0); n = 9
    for side in (-1, 1):
        for i in range(n):
            t = (i + .5) / n; px = side * (w / 2 + .5) * (1 - t)
            if side > 0 and rnd.random() < ruin * 1.15 or side < 0 and rnd.random() < ruin * .18: continue
            deep = d + 1 - (rnd.uniform(0, d * .5) if side > 0 and rnd.random() < ruin else 0)
            o = box(px, d * .5 - .1, H_ + rise * t, L / n + .12, deep, .2, rf, .05); o.rotation_euler.y = side * ang
        for k in range(4):
            if side > 0 and rnd.random() < ruin * .4: continue
            yy = k * d / 3; pipe([(side * (w / 2 + .4), yy, H_ - .06), (0, yy, H_ + rise - .08)], .09, mat('wood_dark', .9), bend=.01)
    slab([(-w / 2, H_), (0, H_ + rise - .1), (w * (.5 - ruin * .55), H_ + rise * min(1, ruin * 1.1) - .1), (w * (.5 - ruin * .55), H_)] if ruin > .12 else [(-w / 2, H_), (0, H_ + rise - .1), (w / 2, H_)], .1, .2, pale, .02)
    cyl(-w * .06, -.02, H_ + rise * .4, .34, .14, inside, axis='y'); ring(-w * .06, -.06, H_ + rise * .4, .36, .07, tr)
    if chimney: box(-w * .28, d * .6, H_ + .2, .9, .9, rise + .6, mat('brick', .9, wear=1), .05); box(-w * .28, d * .6, H_ + rise + .7, 1.1, 1.1, .22, mat('concrete', .9, wear=.8), .05)


def fence(x0, x1, y, m, seed=0, h=1.1, gap=.42, z=0):
    rnd = random.Random(seed); x = x0
    while x < x1:
        if rnd.random() > .2:
            o = box(x, y, z, .26, .07, h * rnd.uniform(.72, 1), m, .03); o.rotation_euler.y = rnd.uniform(-.12, .12) * (3 if rnd.random() < .15 else 1)
        x += gap
    for zz in (.35, .8): o = box((x0 + x1) / 2, y + .08, z + zz * h, x1 - x0, .07, .12, m, .02); o.rotation_euler.y = rnd.uniform(-.015, .015)


def street_lamp(x, y, h=6.4, face=1, lit=None, lean=0, m='#5d6068'):
    objs = group(_lamp, h, face, lit, m); return place(objs, x, y, 0, 0, 1, lean)


def _lamp(h, face, lit, m):
    st = mat(m, .5, .2, wear=.6); cyl(0, 0, 0, .3, .3, st); cyl(0, 0, 0, .13, h, st, r2=.08, bevel=0)
    pipe([(0, 0, h - .1), (0, 0, h + .5), (face * 1.6, 0, h + .5)], .075, st, bend=.5); o = box(face * 1.75, 0, h + .38, .95, .42, .2, st, .08)
    box(face * 1.8, 0, h + .32, .7, .3, .08, glow(lit, 14) if lit else mat('#c9c2ae', .3), .03)
    if lit: light(face * 1.8, 0, h + .2, 260, lit, .5, 'POINT')


def pole(x, y, h=8, arms=2, m='#5a4636', lean=0, wires=None):
    """A telephone pole. Returns nothing; wires=[(x, y, z), ...] hangs cables to those points."""
    w = mat(m, .9, wear=1); objs = group(lambda: [cyl(0, 0, -.3, .2, h, w, r2=.14, bevel=0)] + [box(0, 0, h - .9 - i * .8, 2.6 - i * .4, .16, .2, w, .03) for i in range(arms)] + [cyl(s * (1.1 - i * .2), 0, h - .7 - i * .8, .08, .2, mat('#6f8f88', .3), bevel=.03) for i in range(arms) for s in (-1, 1)])
    place(objs, x, y, 0, 0, 1, lean)


def cable(a, b, sag=1.0, r=.035, m='#2b2128'):
    a, b = Vector(a), Vector(b); limb([a.lerp(b, t) - Vector((0, 0, sag * 4 * t * (1 - t))) for t in (0, .25, .5, .75, 1)], r, r, mat(m, .9), res=1)


def pylon(x, y, h, m, r=.09, lean=0, rot=0, arms=((.62, 3.2), (.78, 4.2), (.92, 2.6))):
    """A lattice tower. Built from few fat bars, so it still reads as one when small."""
    def make():
        b = h * .13
        wid = lambda t: b * (1 - t) ** 1.25 + h * .018
        c = lambda t, i: Vector(((1 if i in (0, 3) else -1) * wid(t), (1 if i < 2 else -1) * wid(t), h * t))
        lv = [0, .2, .37, .51, .62, .72, .82, .92, 1]
        for i in range(4):
            limb([c(t, i) for t in lv], r * 1.3, r * .9, m, res=2)
            for a, q in zip(lv, lv[1:]):
                j = (i + 1) % 4
                if i % 2 == 0 or a < .3: limb([c(a, i), c(q, j)], r * .65, r * .65, m, res=1); limb([c(a, j), c(q, i)], r * .65, r * .65, m, res=1)
                limb([c(q, i), c(q, j)], r * .6, r * .6, m, res=1)
        for t, L in arms:
            z = h * t; L = L * h / 24
            for s in (-1, 1):
                limb([(0, 0, z + h * .05), (s * L, 0, z)], r * .8, r * .7, m, res=1); limb([(0, 0, z - h * .008), (s * L, 0, z)], r * .8, r * .7, m, res=1); limb([(s * L, 0, z), (s * L, 0, z - h * .035)], r * 1.1, r * 1.1, mat('#6b5560', .5), res=1)
    place(group(make), x, y, -.2, rot, 1, lean)


def tower(x, y, w, d, h, m, seed=0, win='#3a2c33', broken=.4, cols=5):
    """A building on the skyline with its top bitten off."""
    rnd = random.Random(seed); n = 9; top = [(-w / 2, 0)]
    for i in range(n + 1): top.append((-w / 2 + w * i / n, h * (1 - broken * max(0, (i / n - .25)) * rnd.uniform(.2, 1.1)) + rnd.uniform(-.02, .02) * h))
    top.append((w / 2, 0)); mm = mat(m, .9, wear=.8)
    place(group(lambda: [slab(top, 0, d, mm, .1)] + [box(-w / 2 + w * (i + .5) / cols, -.04, z, w / cols * .5, .1, w / cols * .75, mat(win, .8), 0) for i in range(cols) for z in [k * w / cols * 1.35 + 1 for k in range(int(h / (w / cols * 1.35)))] if z + w / cols < h * (1 - broken * max(0, (i + .5) / cols - .1)) and rnd.random() < .85]), x, y)


def bag(x, y, z, w, m, rot=0, seed=0):
    """One full sandbag: a fat pillow that sags at the ends, tied at one of them."""
    def make(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=16, radius=1)
        for v in bm.verts:
            c = v.co; f = lambda q, k: math.copysign(abs(q) ** k, q); c.x, c.y, c.z = f(c.x, .62), f(c.y, .7), f(c.z, .72)
            pinch = 1 - .34 * abs(c.x) ** 3; c.y *= pinch; c.z *= pinch; c.z -= .10 * c.x * c.x; c *= 1 + noise.noise(c * 1.6 + Vector((seed, 0, 0))) * .10
    o = kit._mesh('bag', make); o.location = (x, y, z + .19); o.scale = (w * .53, .35, .205); o.rotation_euler = (0, 0, math.radians(rot))
    return kit._add(o, m)


_bag = bag


def sandbags(x0, x1, y, rows=3, m='#b59b6c', seed=0, z=0, bag=.95):
    rnd = random.Random(seed); ms = [mat(mixc(m, k, .14), .95, wear=.9) for k in ('#ffffff', '#6d4527', '#7c8246')]
    for r in range(rows):
        x = x0 + (bag * .5 if r % 2 else 0) + r * .12
        while x < x1 - r * .25:
            _bag(x + bag / 2, y + rnd.uniform(-.06, .06), z + r * .31, bag * 1.04, rnd.choice(ms), rnd.uniform(-8, 8), rnd.random() * 9); x += bag


def barrier(x, y, rot=0, w=2.6, m='#c9bfae', stripe='#c8402f', z=0, tilt=0):
    """A concrete road block."""
    def make():
        cc = mat(m, .85, wear=1.0); o = slab([(-.42, 0), (-.42, .25), (-.2, .5), (-.14, 1.05), (.14, 1.05), (.2, .5), (.42, .25), (.42, 0)], -w / 2, w, cc, .05); o.rotation_euler.z = math.pi / 2; o.location = (w / 2, 0, 0)
    place(group(make), x, y, z, rot, 1, tilt)


def drum(x, y, z=0, m='rust', lying=0, rot=0, r=.48, h=1.35):
    def make():
        cyl(0, 0, 0, r, h, mat(m, .6, wear=1.0), bevel=.05)
        for k in (.03, .34, .66, .95): cyl(0, 0, h * k, r + .035, .06, mat(m, .6, wear=1.0), bevel=.025)
        cyl(0, 0, h + .01, r * .84, .02, mat(mixc(m, '#1d1a22', .4), .7)); cyl(r * .45, 0, h + .01, .09, .07, 'steel_dark')
    place(group(make), x, y, z + (r if lying else 0), rot, 1, 90 if lying else 0)


def tyre(x, y, z=0, r=.5, flat=True, lean=0):
    o = ring(x, y, z + (.2 if flat else r * 1.2), r, r * .42, mat('#322c34', .95, wear=.4), axis='z' if flat else 'y'); o.scale.z = .9 if flat else 1; o.rotation_euler.y += lean
