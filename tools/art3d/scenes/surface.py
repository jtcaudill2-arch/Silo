"""
surface.py - what is left of the city, in strips that repeat sideways, and the ground cut open.

  python surface.py OUT [draft] layer=far|mid|near|ground|cap

far, mid and near are lit like noon and left uncoloured: the game washes them with the hour and
the haze. ground is the soil over the silo's shoulders; its top is 24 world units above level 1.
"""
from surface_kit import *

W = 51.2


def tile(w):
    """Copies of everything one strip to either side, so shadows and overhangs meet."""
    sc = bpy.context.scene
    for o in [o for o in sc.objects if o.type in ('MESH', 'CURVE', 'FONT')]:
        for s in (-1, 1):
            c = o.copy(); c.location.x += s * w; sc.collection.objects.link(c)


def grouped(lists, at, lean=0.0, bevel=0.0):
    for m, items in lists.items():
        if not items: continue
        o = boxes(items, m, bevel); o.location = at; o.rotation_euler.y = math.radians(lean)


def ruin(x, y, w, h, d=1.6, seed=1, paint='#a99a88', cell=0.8, fh=0.86, jag=4, lean=0.0, z=0.0, frame=2, front='windows'):
    """An office block with its top gone: whole windows low down, bare frame above, daylight through it."""
    rnd = random.Random(seed); n = max(2, round(w / cell)); cw = w / n; F = max(2, round(h / fh))
    wall = mat(paint, .85, wear=.9, scale=.5); pale = mat(mixc(paint, '#fff0d8', .22), .85, wear=.6); trim = mat(mixc(paint, '#3a2a30', .22), .85, wear=.5); hole = mat('#4a3f46', .6); inner = mat(mixc(paint, '#2a1f26', .45), .9)
    L = {wall: [], trim: [], hole: [], inner: [], pale: []}
    top = []; t = F
    for i in range(n): t = max(2, min(F, t + rnd.choice([-2, -1, 0, 0, 1, 1]))); top.append(max(2, t - (jag if rnd.random() < .12 else 0)))
    if n > 2 and rnd.random() < .7: k = rnd.choice([0, n - 1]); top[k] = max(2, top[k] - rnd.randint(1, 3))
    for i in range(n):
        cx = -w / 2 + (i + .5) * cw; solid = max(1, top[i] - rnd.randint(0, frame)); face = -d / 2
        L[wall].append((cx, .06, 0, cw + .01, d - .12, solid * fh))
        for f in range(top[i]):
            zz = f * fh
            if f < solid:
                if front == 'ribs': L[pale].append((cx - cw / 2, face, zz, .14, .16, fh))
                elif f % 2 == 0 or front == 'windows': L[trim].append((cx, face + .02, zz - .03, cw + .02, .12, .07))
                r = rnd.random()
                if r < .13: continue
                if front == 'ribbon': L[hole].append((cx, face + .04, zz + .28, cw + .02 if r > .3 else cw * .7, .06, fh * .44))
                else: L[hole].append((cx, face + .04, zz + .2, cw * (.5 if front == 'windows' else .56), .06, fh * (.58 if front == 'windows' else .72)))
            else:
                L[inner].append((cx, .3, zz, cw * .9, .08, fh * rnd.uniform(.2, .9))) if rnd.random() < .5 else None
                L[trim].append((cx, 0, zz, cw * 1.02, d + .04, .11))
                for s in (-1, 1): L[trim].append((cx + s * cw * .46, face + .1, zz, .1, .12, fh * (1 if f < top[i] - 1 else rnd.uniform(.35, 1.1))))
        if rnd.random() < .35: # bent iron sticking out
            for _ in range(2): L[trim].append((cx + rnd.uniform(-.2, .2), rnd.uniform(-.4, .2), top[i] * fh, .05, .05, rnd.uniform(.25, .6), rnd.uniform(-25, 25)))
    if rnd.random() < .6 and front != 'windows': L[pale].append((0, -d / 2 - .02, 0, w + .1, .1, fh * .9))
    grouped(L, (x, y, z), lean)


def heap(x, y, w, h, seed=1, z=0.0, colors=('#a08f7e', '#8a7a6c', '#b3a28e', '#94604a')):
    """Rubble."""
    rnd = random.Random(seed)
    for _ in range(int(w * 7)):
        u = rnd.uniform(-1, 1); s = rnd.uniform(.12, .42); top = h * (1 - abs(u) ** 1.6)
        b = box(x + u * w / 2, y + rnd.uniform(-.5, .5), z + rnd.uniform(0, 1) * top - .1, s * rnd.uniform(.8, 1.8), s, s, mat(rnd.choice(colors), .9, wear=.6), .03, rnd.uniform(0, 90), rnd.uniform(-35, 35))


def ridge(y, base, waves, m, seed=0, thick=3.0, n=220, w=W, low=-6):
    """A line of hills: the sum of a few waves that all fit the strip."""
    xs = [w * i / n - w / 2 for i in range(n + 1)]
    f = lambda x: base + sum(a * math.sin(2 * math.pi * k * x / w + p) for k, a, p in waves)
    verts, faces = [], []
    for i, x in enumerate(xs):
        z = f(x)
        for j in range(9):      # rounded over from the front face to the back
            t = j / 8 * math.pi / 2; verts.append((x, y + thick * (1 - math.cos(t)), z - 1.1 * (1 - math.sin(t))))
        verts.append((x, y, low))
    k = 10
    for i in range(n):
        a, b = i * k, (i + 1) * k
        faces.append([a + 9, b + 9, b, a]); faces += [[a + j, b + j, b + j + 1, a + j + 1] for j in range(8)]
    me = bpy.data.meshes.new('ridge'); me.from_pydata(verts, [], faces); me.update(); kit._add(bpy.data.objects.new('ridge', me), m, smooth=True)
    return f


def far():
    rnd = random.Random(21); stone_ = ['#a89c8e', '#b3a592', '#9c9488', '#a8917c', '#97999a']
    # tall ones in the middle distance, in clumps with air between
    for x, w, h, s, ln in ((-23.5, 3.0, 5.2, 3, 0), (-20.4, 2.4, 7.6, 4, 0), (-17.8, 3.2, 4.4, 5, 0), (-14.2, 2.0, 6.4, 6, 4), (-10.6, 3.6, 3.4, 7, 0), (-6.2, 2.6, 8.4, 8, 0), (-3.4, 2.2, 5.6, 9, 0), (-.6, 3.2, 3.8, 10, 0),
                           (4.0, 2.4, 5.0, 11, -5), (6.6, 2.8, 7.4, 12, 0), (9.6, 2.2, 4.4, 13, 0), (13.2, 3.4, 3.2, 14, 0), (17.0, 2.4, 9.0, 15, 0), (19.6, 2.6, 6.0, 16, 0), (22.6, 3.0, 4.0, 17, 0)):
        ruin(x, rnd.uniform(-1, 1), w, h, 1.6, s, rnd.choice(stone_), .7, .78, 4, ln, front=('windows', 'ribs', 'ribbon')[s % 3])
    for i in range(18): ruin(-25 + i * 2.85 + rnd.uniform(-.6, .6), 3.5 + rnd.uniform(0, 1), rnd.uniform(1.6, 3.4), rnd.uniform(1.6, 4.2), 1.4, 100 + i, rnd.choice(stone_), .8, .8, 3, front=('ribs', 'windows', 'ribbon')[i % 3])
    # a needle with its saucer hanging on
    cyl(1.6, -.5, 0, .3, 7.8, mat('#b8ad9c', .7, wear=.6), r2=.1); cyl(1.6, -.5, 6.6, .9, .34, mat('#a8a398', .6, wear=.6), r2=1.25); dome(1.6, -.5, 6.94, 1.2, mat('#8f8b84', .6, wear=.6), .35); cyl(1.6, -.5, 7.2, .05, 2.1, 'steel_dark')
    ridge(-2.4, .5, ((2, .35, .4), (5, .2, 2.0), (9, .1, 1.1)), mat('#a08f7a', .95, wear=.6, scale=.4), thick=2)


def bridge(x0, x1, z, y, gap):
    """A road on legs with a span gone out of it."""
    road = mat('#9a9088', .85, wear=.9, scale=.6); leg = mat('#a89c8c', .85, wear=.9); iron = mat('#6b5248', .7)
    for a, b in ((x0, gap[0]), (gap[1], x1)):
        box((a + b) / 2, y, z, b - a, 1.5, .42, road, .05); box((a + b) / 2, y - .72, z + .42, b - a, .08, .32, leg, .02)
        n = max(1, round((b - a) / 3.4))
        for i in range(n + 1):
            x = a + .35 + (b - a - .7) * i / n
            box(x, y, -2, .6, .9, z + 1.6, leg, .08); taper(box(x, y, z - .5, .8, 1.4, .5, leg, .05), -.18)
    # the slab that fell, still hanging by its iron
    s = box(gap[0] + .95, y, z - 2.0, 2.4, 1.4, .36, road, .05, tilt=58)
    for k in range(5): pipe([(gap[0] - .1, y - .6 + k * .3, z + .2), (gap[0] + .3, y - .6 + k * .3, z + .1), (gap[0] + .4 + k * .05, y - .6 + k * .3, z - .5)], .03, iron)
    for k in range(4): pipe([(gap[1] + .1, y - .5 + k * .3, z + .2), (gap[1] - .5, y - .5 + k * .3, z + .25), (gap[1] - .7 - k * .1, y - .5 + k * .3, z - .1)], .03, iron)


def car(x, y, z, m='#8a6a4a', s=1.0, tilt=0, rot=0):
    """A round-shouldered old saloon, wheels gone."""
    body = mat(m, .55, wear=1, scale=2); e = bpy.data.objects.new('car', None); bpy.context.scene.collection.objects.link(e); before = set(bpy.context.scene.objects)
    box(0, 0, .12, 2.3, .95, .42, body, .18); taper(box(-.08, 0, .5, 1.35, .86, .42, body, .14), .16)
    for sx in (-.42, .22): box(sx, -.40, .58, .5, .08, .26, 'ink', .05)
    for sx in (-.72, .72): cyl(sx, -.42, .16, .24, .12, 'ink', axis='y'); cyl(sx, -.5, .16, .12, .04, 'rust', axis='y')
    box(1.13, 0, .2, .1, .9, .12, 'steel', .03); cyl(1.14, -.3, .42, .09, .05, 'cream', axis='x')
    for o in set(bpy.context.scene.objects) - before: o.parent = e
    e.location = (x, y, z); e.scale = (s, s, s); e.rotation_euler = (0, math.radians(tilt), math.radians(rot)); return e


def unparent():
    """Bake parents in, so copies for the tile land where they should."""
    bpy.context.view_layer.update()
    for o in list(bpy.context.scene.objects):
        if o.parent: m = o.matrix_world.copy(); o.parent = None; o.matrix_world = m
    bpy.context.view_layer.update()


def mid():
    rnd = random.Random(5); g = mat('#a38e74', .95, wear=.8, scale=.5)
    ruin(-22.6, 1.5, 4.0, 5.6, 2, 41, '#b5805f', 1.0, 1.05, 2); ruin(-18.6, 2.4, 2.8, 3.8, 2, 42, '#a59a8c', .9, 1.0, 2, front='ribbon'); heap(-20.5, .4, 5, 1.0, 1)
    bridge(-15.2, 3.4, 3.5, 1.2, (-8.4, -4.9)); car(-10.2, .9, 3.92, '#b0552f', .82)
    ruin(-1.6, 4, 3.4, 5.8, 2, 43, '#a89c90', .9, 1.0, 3, 3, front='ribs')
    # water tower
    x = 7.4
    for sx, sy in ((-1, -1), (1, -1), (-1, 1), (1, 1)): pipe([(x + sx * 1.15, 1 + sy * .8, -1), (x + sx * .75, 1 + sy * .55, 4.1)], .085, mat('#7d5a48', .6, wear=.8))
    for z in (1.2, 2.7): pipe([(x - 1.0, .25, z), (x + 1.0, .25, z)], .045, 'rust')
    for a, b in ((0, 1.2), (1.2, 2.7), (2.7, 4)): pipe([(x - 1.0, .25, a), (x + .92, .25, b)], .03, 'rust'); pipe([(x + 1.0, .25, a), (x - .92, .25, b)], .03, 'rust')
    tk = mat('#c0683f', .55, wear=1, scale=.8); cyl(x, 1, 4.1, 1.35, 1.7, tk, bevel=.1); cyl(x, 1, 5.75, 1.5, .95, mat('#8f4a30', .6, wear=.9), r2=.12); cyl(x, 1, 4.0, 1.5, .1, 'steel_dark'); ball(x, 1, 4.15, 1.28, tk, sz=.45)
    # the works: striped chimneys and a saw-tooth roof
    for cx, h in ((12.6, 7.2), (14.6, 5.6)):
        for i in range(6): cyl(cx, 2, h * i / 6, .56 - .032 * i, h / 6 + .01, mat('#c0563c' if i % 2 else '#ddd0b8', .7, wear=.9), r2=.56 - .032 * (i + 1), bevel=0)
        cyl(cx, 2, h, .43, .16, 'steel_dark')
    shed = mat('#8f7f72', .8, wear=.9); box(15.6, 1.4, -1, 7.4, 2.4, 2.9, shed, .05)
    for i in range(4): slab([(11.95 + i * 1.84, 1.9), (13.75 + i * 1.84, 1.9), (13.75 + i * 1.84, 2.85)], .25, 2.3, mat('#7a5a4c', .7, wear=.9), .03)
    for i in range(6): box(12.6 + i * 1.18, .18, .55, .72, .1, .72, 'ink', .02)
    # the wheel from the fair, a third of it gone
    cx, cz, R = 22.2, 4.0, 3.5; st = mat('#b8643e', .55, wear=.8)
    for y in (.9, 1.5):
        for a in range(3, 27): p = [(cx + math.sin((a + k) * math.pi / 15) * R, y, cz + math.cos((a + k) * math.pi / 15) * R) for k in (0, .5, 1)]; pipe(p, .06, st, bend=.05)
        for a in range(3, 28, 3): pipe([(cx, y, cz), (cx + math.sin(a * math.pi / 15) * R, y, cz + math.cos(a * math.pi / 15) * R)], .035, 'steel')
        for s in (-1, 1): pipe([(cx, y, cz), (cx + s * 1.7, y + (.5 if y > 1 else -.5), -1)], .09, mat('#7d6a5a', .6, wear=.6))
    cyl(cx, 1.2, cz, .3, 1.0, 'steel_dark', axis='y')
    cabs = ['amber', 'teal', 'cream', 'red']
    for i, a in enumerate(range(3, 28, 3)):
        px, pz = cx + math.sin(a * math.pi / 15) * R, cz + math.cos(a * math.pi / 15) * R
        box(px, 1.2, pz - .82, .7, .62, .34, mat(cabs[i % 4], .5, wear=.8), .08, tilt=rnd.uniform(-8, 8)); cyl(px, 1.2, pz - .2, .44, .18, mat(cabs[i % 4], .5, wear=.8), r2=.1); pipe([(px, 1.2, pz), (px, 1.2, pz - .5)], .03, 'steel')
    ridge(-.8, .35, ((1, .3, .3), (3, .32, 1.2), (7, .13, 2)), g, thick=2.4)
    heap(-6.4, -.6, 3.4, .8, 7); heap(3.6, .2, 2.4, .8, 8)


def tree(x, y, z, h, seed):
    """Dead, and still standing."""
    rnd = random.Random(seed); m = mat('#6b5a50', .9, wear=.7)
    def grow(p, a, ln, r, d):
        q = p; pts = [p]
        for _ in range(3): a += rnd.uniform(-.25, .25); q = (q[0] + math.sin(a) * ln / 3, q[1], q[2] + math.cos(a) * ln / 3); pts.append(q)
        pipe(pts, r, m, bend=.2)
        if d:
            for s in (-1, 1): grow(pts[-1] if s < 0 else pts[2], a + s * rnd.uniform(.35, .95), ln * rnd.uniform(.55, .78), r * .6, d - 1)
    grow((x, y, z), rnd.uniform(-.15, .15), h * .42, .085 * h / 2.4, 3)


def near():
    rnd = random.Random(8); g = mat('#b0977a', .95, wear=.9, scale=.4); g2 = mat('#9d866c', .95, wear=.9, scale=.4)
    f2 = ridge(2.6, 1.5, ((2, .55, 1.4), (3, .3, .2), (8, .08, 1)), g2, thick=3); f = ridge(-.6, .55, ((1, .34, 2.6), (3, .25, .5), (6, .1, 2)), g, thick=3)
    for x, h, s in ((-21, 3.2, 1), (-17.8, 2.2, 2), (-3.2, 2.9, 3), (11.4, 2.5, 4), (19.8, 3.4, 5)): tree(x, 2.4, f2(x) - .35, h, s)
    # telegraph poles, evenly, so the wire joins up round the strip
    n = 4; tops = []
    for i in range(n + 1):
        x = -W / 2 + W * i / n; z = -.2; h = 4.6; tops.append((x, h))
        if i == n: break
        ln = (3, -4, 2, 7)[i]; box(x, .6, z, .16, .16, h, mat('#6d4f3c', .85, wear=.7), .03, tilt=ln); a = math.radians(ln); tx = x + math.sin(a) * h
        box(tx - math.sin(a) * .45, .55, z + h * math.cos(a) - .5, 1.3, .12, .12, mat('#6d4f3c', .85), .02, tilt=ln)
        for k in (-.5, 0, .5): cyl(tx + k - math.sin(a) * .4, .5, z + h * math.cos(a) - .38 - k * math.sin(a), .05, .14, 'mint', bevel=.02)
    for i in range(n):
        for k in (-.5, .5):
            (ax, h), (bx, _) = tops[i], tops[i + 1]; la, lb = (3, -4, 2, 7, 3)[i], (3, -4, 2, 7, 3)[i + 1]
            p = lambda x, l: (x + math.sin(math.radians(l)) * 4.2 + k, .5, 3.95)
            a, b = p(ax, la), p(bx, lb)
            if i == 2 and k > 0: pipe([a, (a[0] + 1.6, .5, 2.4), (a[0] + 2.4, .5, 1.0)], .018, 'ink', bend=.8); continue
            pipe([(a[0] + (b[0] - a[0]) * t / 10, .5, a[2] + (b[2] - a[2]) * t / 10 - 1.0 * (1 - (2 * t / 10 - 1) ** 2)) for t in range(11)], .018, 'ink', bend=.3)
    car(-9.4, .2, f(-9.4) - .35, '#4f8a86', 1.0, 9, 8); car(15.6, .4, f(15.6) - .5, '#b5502b', .95, -12, 172)
    # an advert nobody has read for forty years
    x = 3.6
    for s in (-1, 1): box(x + s * 1.2, 1.0, -.5, .14, .14, 3.4, 'wood_dark', .02)
    box(x, .9, 1.75, 3.6, .1, 1.7, mat('#d8c39a', .8, wear=1, scale=2), .03); box(x - .75, .82, 1.9, 1.5, .06, 1.35, mat('#c8553d', .8, wear=1, scale=2), .02); cyl(x - .75, .78, 2.6, .42, .05, mat('#efe2c4', .8, wear=.8), axis='y')
    for i, w in enumerate((1.3, 1.0, 1.2)): box(x + .95, .82, 2.85 - i * .34, w, .05, .15, mat('#5a4038', .8, wear=.8), .01)
    for i in range(34):
        x = rnd.uniform(-W / 2, W / 2); tuft(x, -.35, f(x) - .5, rnd.uniform(.5, .95), rnd)
    for i in range(26): x = rnd.uniform(-W / 2, W / 2); stone(x, -.3, f(x) - .55, rnd.uniform(.12, .42), rnd=rnd)


def around(m, w, stops, scale=1.0, wob=0.35, bump=.5):
    """Ground colour by depth, mottled by noise that joins up after `w`."""
    m = bpy.data.materials.new(m); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = .95
    geo = n.new('ShaderNodeNewGeometry'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(geo.outputs['Position'], sep.inputs[0])
    ang = n.new('ShaderNodeMath'); ang.operation = 'MULTIPLY'; ang.inputs[1].default_value = 2 * math.pi / w; l.new(sep.outputs['X'], ang.inputs[0]); R = w / 2 / math.pi
    co = n.new('ShaderNodeCombineXYZ')
    for i, op in enumerate(('COSINE', 'SINE')):
        a = n.new('ShaderNodeMath'); a.operation = op; l.new(ang.outputs[0], a.inputs[0]); s = n.new('ShaderNodeMath'); s.operation = 'MULTIPLY'; s.inputs[1].default_value = R; l.new(a.outputs[0], s.inputs[0]); l.new(s.outputs[0], co.inputs[i])
    zz = n.new('ShaderNodeMath'); zz.operation = 'ADD'; l.new(sep.outputs['Z'], zz.inputs[0]); l.new(sep.outputs['Y'], zz.inputs[1]); l.new(zz.outputs[0], co.inputs[2])
    def noise(sc, det=5):
        t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = sc * scale; t.inputs['Detail'].default_value = det; l.new(co.outputs[0], t.inputs['Vector']); return t.outputs['Fac']
    big, fine = noise(.9), noise(5, 6)
    add = n.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'; add.inputs[1].default_value = wob * 2; l.new(big, add.inputs[0]); l.new(sep.outputs['Z'], add.inputs[2])
    rng = n.new('ShaderNodeMapRange'); rng.inputs['From Min'].default_value = stops[0][0] + wob; rng.inputs['From Max'].default_value = stops[-1][0] + wob; l.new(add.outputs[0], rng.inputs['Value'])
    ramp = n.new('ShaderNodeValToRGB'); lo, hi = stops[0][0], stops[-1][0]; e = ramp.color_ramp.elements
    e[0].position = 0; e[0].color = rgb(stops[0][1]); e[1].position = 1; e[1].color = rgb(stops[-1][1])
    for z, c in stops[1:-1]: k = e.new((z - lo) / (hi - lo)); k.color = rgb(c)
    l.new(rng.outputs[0], ramp.inputs['Fac'])
    mixer = n.new('ShaderNodeMix'); mixer.data_type = 'RGBA'; mixer.blend_type = 'SOFT_LIGHT'; mixer.inputs[0].default_value = .75; l.new(ramp.outputs[0], mixer.inputs[6]); l.new(fine, mixer.inputs[7]); l.new(mixer.outputs[2], b.inputs['Base Color'])
    bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .12; l.new(fine, bp.inputs['Height']); l.new(bp.outputs[0], b.inputs['Normal'])
    return m


GW, GDEEP = 25.6, 2.4


def ground():
    rnd = random.Random(31); n = 160; prof = lambda x: .03 * math.sin(2 * math.pi * 2 * x / GW + 1) + .025 * math.sin(2 * math.pi * 5 * x / GW)
    soil = around('soil', GW, ((-3.0, '#54392c'), (-1.9, '#6b4a36'), (-.9, '#86603f'), (-.35, '#9a7550'), (-.1, '#7c6646'), (.12, '#b59d74')), wob=.22)
    verts, faces = [], []
    ys = [0, .06, .2, .6, 1.5, 3, 5, 7, 8.6]
    for i in range(n + 1):
        x = GW * i / n - GW / 2; z = prof(x); verts += [(x, .05, -4), (x, 0, -1.2), (x, -.02, z - .12), (x, .02, z - .03)] + [(x, y, z + (.02 if y < 8 else 0) + .05 * math.sin(2 * math.pi * 3 * x / GW + y * 2)) for y in ys[1:]] + [(x, 9, -1)]
    k = 4 + len(ys) - 1 + 1
    for i in range(n): faces += [[i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1] for j in range(k - 1)]
    me = bpy.data.meshes.new('soil'); me.from_pydata(verts, [], faces); me.update(); kit._add(bpy.data.objects.new('soil', me), soil)
    # stones in the cut, more of them lower down
    for i in range(46):
        z = -rnd.uniform(.25, 2.7); r = rnd.uniform(.08, .2) * (1 + -z * .32); stone(rnd.uniform(-GW / 2, GW / 2), .03, z, r, mat(rnd.choice(['#9c8a76', '#86766a', '#b09a80', '#75675f', '#a37f63']), .85, wear=.7, scale=2), rnd, .8)
    # roots feeling their way down
    for i in range(15):
        x = rnd.uniform(-GW / 2, GW / 2); p = [(x, .02, -.05)]; a = rnd.uniform(-.5, .5)
        for _ in range(rnd.randint(3, 6)): a += rnd.uniform(-.6, .6); q = p[-1]; p.append((q[0] + math.sin(a) * .3, -.02, q[2] - math.cos(a) * .3))
        for j in range(len(p) - 1): pipe(p[j:j + 2], .04 * (1 - j / len(p)) + .008, mat('#a8835c', .9), bend=.1)
        if len(p) > 3: q = p[2]; pipe([q, (q[0] + .25, 0, q[2] - .12), (q[0] + .38, 0, q[2] - .35)], .014, mat('#a8835c', .9), bend=.1)
    # things people dropped
    ring(-8.6, .02, -1.0, .3, .11, mat('#3a3436', .9)); cyl(4.7, .0, -.95, .13, .34, mat('#c0563c', .5, wear=.8), axis='x'); b = box(9.6, .05, -1.35, .5, .2, .34, mat('#6f8f8a', .5, wear=.9), .04, tilt=24)
    pipe([(-3.4, .1, -4), (-3.4, .1, -1.15), (-2.2, .1, -1.15), (-2.2, .1, -1.6)], .12, mat('#a35f3c', .55, .2, wear=1), bend=.25, flange=True)
    for i in range(64):
        front_ = i < 38; tuft(rnd.uniform(-GW / 2, GW / 2), rnd.uniform(.02, .3) if front_ else rnd.uniform(1, 8.6), .02, rnd.uniform(.55, 1.05) if front_ else rnd.uniform(.4, .8), rnd)
    for i in range(40): stone(rnd.uniform(-GW / 2, GW / 2), rnd.uniform(.1, 8.4), .02, rnd.uniform(.05, .2), rnd=rnd)


def cap():
    """The silo's lid: 408 by 14 world units, over level 1."""
    conc = mat('#9c9080', .85, wear=1); dark = mat('#6a5f56', .85, wear=.7); st = mat('steel_dark', .5, .3, wear=.6)
    for i in range(6):
        x = -16 + i * 6.4; box(x, 1, -1.0, 6.34, 2, .74, conc, .07)
        for k in range(5): cyl(x - 2.4 + k * 1.2, .0, -.38, .055, .1, 'rust', axis='y', bevel=.015)
        box(x, .02, -.72, 5.7, .06, .05, dark, .01)
    box(0, .85, -.28, 38.66, 2, .28, mat('#8a7f70', .85, wear=1), .06); box(0, .9, -1.2, 40.0, 2, .24, st, .04)
    for i in range(14): cyl(-19 + i * 2.92, -.1, -1.08, .06, .06, 'steel', axis='y', bevel=.02)
    for s in (-1, 1): box(s * 19.8, .9, -1.4, .9, 2.1, 1.4, conc, .08)


if __name__ == '__main__':
    out, draft, kw = args(); L = kw.get('layer', 'far'); kit.reset(); random.seed(3); globals()[L](); unparent()
    # what is on the picture: x0 x1, bottom and top, pixels to the unit
    X0, X1, S0, S1, px = dict(far=(-W / 2, W / 2, -.6, 9.8, 30), mid=(-W / 2, W / 2, -.6, 8.6, 30), near=(-W / 2, W / 2, -.4, 5.2, 36), ground=(-GW / 2, GW / 2, -GDEEP, 2.1, 50), cap=(-20.4, 20.4, -1.4, 0.35, 45))[L]
    if L != 'cap': tile(GW if L == 'ground' else W)
    world('#cfe0f2', .8); sun(3.4, '#ffeccb', (50, 0, -36), .25)
    shoot(f'{out}/{L}.png', X0, X1, S0, S1, px * (.5 if draft else 1), int(kw.get('samples', 10 if draft else 40)), exposure=-.05)
    if draft: sys.exit()
    if L == 'ground':
        from PIL import Image; import numpy as np
        im = np.array(Image.open(f'{out}/{L}.png').convert('RGBA')).astype(float); h = im.shape[0]; f = np.clip((h - 1 - np.arange(h)) / (px * 1.0), 0, 1); im[..., 3] *= (f * f * (3 - 2 * f))[:, None]
        Image.fromarray(im.astype('uint8')).save(f'{out}/{L}.png')
    webp(f'{out}/{L}.png', f'{out}/{L if L in ("ground", "cap") else "sky_" + L}.webp')
