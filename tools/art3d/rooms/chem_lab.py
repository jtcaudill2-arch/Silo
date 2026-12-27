"""chem_lab: a giant boiling flask and its copper coil, a fume hood, and shelves of bottles in every colour."""
from props import *
from rooms.foundry import fire, ring

THEME = dict(wall='#c3aed2', dado='#5d437c', trim='#3d2c56', floor='#b9b0bd', plan='tiles', ceil='#80738f', fill='#ffeedd')
RAINBOW = ['#e84a3f', '#f28a2e', '#f7cf3d', '#7fcf45', '#2fc7a8', '#3f9be0', '#8a5fd0', '#e86aa8']


def joined(make, m):
    """One object from a function that fills a bmesh."""
    o = bpy.data.objects.new('j', bpy.data.meshes.new('j')); bm = bmesh.new(); make(bm); bm.to_mesh(o.data); bm.free()
    bpy.context.scene.collection.objects.link(o); o.data.materials.append(as_mat(m))
    for p in o.data.polygons: p.use_smooth = True
    o['fg'] = Room.fg
    return o


def blobs(items, m):
    def make(bm):
        for x, y, z, r in items:
            for v in bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=r)['verts']: v.co += Vector((x, y, z))
    return joined(make, m)


def turned(x, y, z, prof, m, seg=40):
    """A pot thrown on a wheel: prof is [(radius, height), ...] from the bottom up."""
    def make(bm):
        rows = [[bm.verts.new((x + r * math.cos(a), y + r * math.sin(a), z + h)) for a in (i * math.tau / seg for i in range(seg))] for r, h in prof]
        for a, b in zip(rows, rows[1:]):
            for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
        bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])
    return joined(make, m)


def coil(x, y, z, r, h, turns, t, m):
    cu = bpy.data.curves.new('coil', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = t; cu.bevel_resolution = 4; n = turns * 18; sp = cu.splines.new('POLY'); sp.points.add(n)
    for i in range(n + 1):
        a = i * math.tau / 18; sp.points[i].co = (x + math.cos(a) * r, y + math.sin(a) * r, z + h * i / n, 1)
    return _add_c(bpy.data.objects.new('coil', cu), m)


def _add_c(o, m):
    bpy.context.scene.collection.objects.link(o); o.data.materials.append(as_mat(m)); o['fg'] = Room.fg
    return o


GL = '#e6f4f2'


def cone_flask(x, y, z, s, c, fill=.55, glowy=1.0):
    k = .30 * s; h = .62 * s; r = lambda f: k * (1 - .74 * f)
    turned(x, y, z + .015, [(r(0) * .93, 0), (r(fill) * .93, h * fill)], liquid(c, glowy), 28)
    turned(x, y, z, [(k * .96, 0), (k, .02), (r(1), h), (r(1), h + .2 * s), (r(1) * 1.35, h + .22 * s)], glass(GL, .16), 28)


def round_flask(x, y, z, s, c, fill=.62, glowy=1.0, neck=.42):
    r = .28 * s; n = 14; pr = [(math.sin(math.pi * i / n) * r * .94, r - math.cos(math.pi * i / n) * r * .94) for i in range(1, n + 1) if i / n <= fill + .02]
    turned(x, y, z, [(r * .12, r * .06)] + pr, liquid(c, glowy), 32)
    turned(x, y, z, [(math.sin(math.pi * i / n) * r, r - math.cos(math.pi * i / n) * r) for i in range(1, n - 1)] + [(r * .3, r * 2 + neck * s), (r * .42, r * 2 + (neck + .02) * s)], glass(GL, .16), 32)


def bottle(x, y, z, s, c, kind=0, lit=.9):
    """Four shapes of bottle: tall, square, squat, jug."""
    m = liquid(c, lit); w = .115 * s
    if kind == 1: box(x, y, z, .24 * s, .22 * s, .36 * s, m, .04); cyl(x, y, z + .36 * s, .05 * s, .08 * s, m); box(x, y - .115 * s, z + .1 * s, .17 * s, .01, .14 * s, 'cream', 0)
    elif kind == 2: turned(x, y, z, [(w * 1.2, 0), (w * 1.35, .04 * s), (w * 1.35, .2 * s), (w * .6, .3 * s), (w * .6, .36 * s)], m, 24)
    elif kind == 3: turned(x, y, z, [(w * 1.1, 0), (w * 1.2, .05 * s), (w * 1.1, .3 * s), (w * .45, .46 * s), (w * .45, .56 * s)], m, 24)
    else: turned(x, y, z, [(w * .9, 0), (w, .03 * s), (w, .4 * s), (w * .5, .48 * s), (w * .5, .56 * s)], m, 24); box(x, y - w * .98, z + .12 * s, .13 * s, .012, .16 * s, 'cream', 0)
    top = {0: .56, 1: .44, 2: .36, 3: .56}[kind] * s; cyl(x, y, z + top, .062 * s, .07 * s, 'ink' if kind % 2 else '#a8703f', seg=16)


def bottles(x, z, w, tier, seed=1, rows=1, gap=.62, y=DEPTH - .28):
    """A lit shelf of stock bottles, in the order of the rainbow because somebody cared."""
    rnd = random.Random(seed)
    for r in range(rows):
        zz = z + r * gap; box(x, y, zz, w, .46, .07, mat('wood_dark' if tier == 1 else 'white', .5, wear=.4), .02)
        for s in (-1, 1): box(x + s * (w / 2 - .12), DEPTH - .1, zz - .16, .06, .18, .18, 'brass', .02)
        if tier > 1: cyl(x, DEPTH - .1, zz + .13, .03, w - .2, glow('#fff0dc', 5), axis='x')
        n = int(w / .27)
        for i in range(n):
            if tier == 1 and (i * 7 + r * 3 + seed) % 6 == 0: continue
            bottle(x - w / 2 + .18 + i * (w - .36) / max(1, n - 1), y - .03 * (i % 2), zz + .07, .9 * rnd.uniform(.88, 1.06) * (gap / .62), RAINBOW[(i + r * 3 + seed) % 8], (i + r) % 4)
    light(x, y - .4, z + rows * gap, 8, '#fff0e0', w, size_y=.2)


def flame(x, y, z, s=1.0, c='#5fb8ff'):
    cyl(x, y, z, .13 * s, .06, 'steel_dark'); cyl(x, y, z + .05, .05 * s, .16 * s, 'brass')
    turned(x, y, z + .2 * s, [(.05 * s, 0), (.1 * s, .09 * s), (.06 * s, .24 * s), (.005, .4 * s)], fire(c, 1.6), 18); mark('fire', x, y, z + .35 * s, .15 * s, c)


def cabinet(x, y, w, d, h, tier, m='#8a6fb0', top='#2f2a3a', doors=None):
    """Lab bench: cupboards under a dark top."""
    box(x, y, .1, w, d, h - .18, mat(m if tier > 1 else mixc(m, '#8b8a86', .25), .45, wear={1: .8, 2: .35, 3: .15}[tier]), .04); box(x, y + .05, 0, w - .1, d - .1, .1, 'ink', 0)
    box(x, y - .03, h - .08, w + .08, d + .1, .09, mat(top, .25, coat=.5), .03); n = doors or max(1, round(w / .75))
    for i in range(n):
        px = x - w / 2 + w * (i + .5) / n; box(px, y - d / 2 - .02, .2, w / n - .1, .04, h - .42, mat(mixc(m, '#ffffff', .16), .4, wear=.4 if tier == 1 else .1), .02); box(px, y - d / 2 - .055, h - .36, .2, .03, .04, 'brass' if tier == 3 else 'chrome', .01)


def giant(x, tier, c='#25cfc0', out='#ff5fa0', y=3.0, r=.86, mirror=1, col=1.95):
    """The hero: a flask as big as a person on a ring stand, a copper swan neck, a coil in a tall glass."""
    z = 1.62; n = 20; s = mirror; copper = mat('copper', .25, .6, wear=.4 if tier == 1 else .1, coat=.3); metal = mat('steel_dark' if tier < 3 else 'brass', .35, .5)
    # burner drum
    cyl(x, y, 0, .62, .5, mat('rust' if tier == 1 else 'red', .4, wear=.6 if tier == 1 else .2, coat=.3), bevel=.06); cyl(x, y, .5, .46, .08, 'steel_dark')
    for k in range(5):
        fx, fy, h = x - .36 + k * .18, y - .3 - .12 * (1 - abs(k - 2) / 2), .3 + .12 * (k % 2)
        turned(fx, fy, .57, [(.05, 0), (.1, .08), (.07, h * .55), (.004, h)], fire('#ff7212', 1.2), 16); turned(fx, fy - .07, .57, [(.02, 0), (.05, .05), (.035, h * .35), (.003, h * .6)], fire('#ffd24a', 1.5), 12)
    mark('fire', x, y - .4, .68, .4, '#ffb347'); light(x, y - .8, .7, 10, '#ff9a4a', .5)
    for k in range(3): cyl(x - .3 + k * .3, y - .6, .26, .06, .06, 'chrome', axis='y')
    # stand
    for a in (.7, 2.45, 3.75, 5.65): pipe([(x + math.cos(a) * .92, y + math.sin(a) * .7, 0), (x + math.cos(a) * .66, y + math.sin(a) * .6, 1.08)], .05, metal)
    ring(x, y, 1.1, .68, .06, metal, axis='z')
    # flask
    ball_ = [(math.sin(math.pi * i / n) * r, z - math.cos(math.pi * i / n) * r) for i in range(1, n)]
    turned(x, y, 0, [(rr * .95, z + (h - z) * .95) for rr, h in ball_ if h < z + r * .42], liquid(c, 1.15), 56)
    neck = [(.2, z + r + .55), (.2, z + r + .75), (.25, z + r + .77)]; turned(x, y, 0, [q for q in ball_ if q[1] < z + r * .93] + neck, glass(GL, .13), 56)
    rnd = random.Random(int(x * 10)); pale = mixc(c, '#ffffff', .6)
    def on(a, h, q): k = math.sqrt(max(.01, 1 - (h / r) ** 2)) * r * .95; return (x + math.cos(a) * (k - q * .5), y + math.sin(a) * (k - q * .5), z + h * .95, q)
    blobs([on(math.radians(rnd.uniform(212, 328)), -r * .62 + r * 1.0 * i / 15, .03 + .045 * rnd.random() + .03 * i / 15) for i in range(15)], liquid(pale, 1.6))
    blobs([(x + math.cos(i * .785) * r * .72, y + math.sin(i * .785) * r * .72, z + r * .42, .1 + .04 * (i % 3)) for i in range(8)] + [(x + math.cos(i * 1.57) * r * .35, y + math.sin(i * 1.57) * r * .35, z + r * .44, .15) for i in range(4)], liquid(pale, 1.0))
    for a, w, h0, h1 in ((222, .09, -.05, .55), (231, .03, .1, .5)):      # a shine on the glass
        pts = [(x + math.cos(math.radians(a)) * math.cos(e) * (r + .012), y + math.sin(math.radians(a)) * math.cos(e) * (r + .012), z + math.sin(e) * (r + .012)) for e in (h0 + (h1 - h0) * i / 6 for i in range(7))]
        pipe(pts, w / 2, glass('#ffffff', .55), .02)
    light(x, y - 1.25, z, 12, c, 1.0); mark('bubble', x, y - r * .8, z, r * .7, pale)
    # swan neck, condenser, receiver
    top = z + r + .72; cx = x + s * col; cyl(x, y, top - .06, .26, .16, mat('cream', .5) if tier == 1 else 'brass')
    pipe([(x, y, top), (x, y, top + .5), (cx, y, top + .5), (cx, y, 2.75)], .11, copper, bend=.4)
    cyl(cx, y, .95, .5, .12, metal, seg=48); cyl(cx, y, 2.72, .5, .12, metal, seg=48); cyl(cx, y, 1.05, .42, 1.3, liquid('#8f7ae8' if tier < 3 else '#6f8cf0', .8), bevel=.01, seg=48)
    coil(cx, y, 1.12, .43, 1.62, 7, .055, copper); cyl(cx, y, 1.05, .48, 1.7, glass(GL, .10), bevel=.01, seg=48)
    box(cx - .27, y - .4, 1.15, .05, .02, 1.45, glass('#ffffff', .5), .005)
    for a in (.8, 2.35, 3.9, 5.5): cyl(cx + math.cos(a) * .44, y + math.sin(a) * .44, 0, .045, .98, metal, seg=16)
    pipe([(cx, y - .3, 1.0), (cx, y - .35, .82), (cx + s * .1, y - .62, .76), (cx + s * .1, y - .62, .58)], .05, copper, bend=.12); cone_flask(cx + s * .1, y - .62, .02, .95, out, .7, 1.5); mark('drip', cx + s * .1, y - .62, .55, .1, out)
    gauge(cx, y - .52, 2.8, .14, -30); wheel(x + s * col * .5, y - .05, top + .5, .16, 'red')


def hood(x, tier, y=3.35, w=2.0):
    """A fume cupboard: something green is going on in there, and it stays in there."""
    m = mat('cream' if tier < 3 else 'white', .4, wear={1: .75, 2: .3, 3: .1}[tier], coat=.2); d = 1.35; f = y - d / 2
    cabinet(x, y, w, d, 1.02, tier, '#e0b64a')
    box(x, y + d / 2 - .05, 1.02, w, .1, 1.6, m, .03); box(x, y + d / 2 - .12, 1.1, w - .3, .03, 1.42, glow('#dff58e', 1.5), .02)
    for s in (-1, 1): box(x + s * (w / 2 - .06), y, 1.02, .12, d, 1.6, m, .03)
    box(x, y, 2.58, w + .06, d + .06, .5, m, .08); slab([(x - .7, 3.05), (x + .7, 3.05), (x + .28, 3.45), (x - .28, 3.45)], y - .45, .9, m, .05)
    cyl(x, y, 3.4, .27, 1.0, mat('steel', .35, .4, wear=.4)); cyl(x, y, 3.8, .31, .1, 'steel_dark')
    round_flask(x - .32, y - .02, 1.42, 1.5, '#7fe03c', .6, 2.0); ring(x - .32, y - .02, 1.42, .2, .025, 'steel_dark', axis='z'); flame(x - .32, y - .02, 1.06, .9)
    for a in (0, 2.1, 4.2): pipe([(x - .32 + math.cos(a) * .25, y + math.sin(a) * .25, 1.05), (x - .32 + math.cos(a) * .2, y + math.sin(a) * .2, 1.42)], .018, 'steel_dark')
    cone_flask(x + .3, y - .1, 1.07, 1.15, '#ff9a2e', .6, 1.5); cone_flask(x + .66, y + .1, 1.07, .85, '#ff5fa0', .7, 1.4)
    pipe([(x - .32, y, 2.36), (x - .32, y, 2.5), (x + .3, y - .1, 2.5), (x + .3, y - .1, 1.7)], .025, glass('#ffffff', .6), bend=.12)
    box(x, f + .02, 1.95, w - .24, .04, .62, glass('#dcf2ea', .22), .01); box(x, f, 1.9, w - .22, .07, .07, 'steel_dark', .02); box(x, f - .04, 1.92, .5, .05, .05, 'chrome', .02)
    for k in range(4): cyl(x - .54 + k * .2, f - .05, 2.83, .055, .05, glow(['mint', 'mint', 'amber', 'red'][k], 3.5), axis='y')
    gauge(x + .5, f - .02, 2.83, .15, 20); mark('blink', x + .06, f - .07, 2.83, .06, 'red'); mark('bubble', x - .32, y - .4, 1.75, .3, '#d6f58a'); mark('steam', x - .3, y - .2, 2.3, .25)
    light(x, y - .3, 2.5, 14, '#d9f28a', 1.2)


def glassware(x, y, z, tier, w=2.2, seed=0):
    """What is on a bench: racks of tubes, flasks, a mug that is not to be drunk from."""
    n = 6; rx = x - w / 2 + .5; box(rx, y - .05, z, .78, .24, .05, 'wood', .01); box(rx, y - .05, z + .27, .78, .24, .04, 'wood', .01)
    for s in (-1, 1): box(rx + s * .37, y - .05, z, .05, .24, .3, 'wood', .01)
    for i in range(n): c = RAINBOW[(i + seed) % 8]; cyl(rx - .3 + i * .12, y - .05, z + .06, .042, .16 + .16 * ((i * 3 + seed) % 4) / 3, liquid(c, 1.5), seg=14); cyl(rx - .3 + i * .12, y - .05, z + .06, .047, .44, glass(GL, .2), seg=14)
    cone_flask(x - .05, y - .05, z, .95, RAINBOW[(seed + 5) % 8], .6, 1.4); round_flask(x + .42, y + .05, z + .06, 1.0, RAINBOW[(seed + 1) % 8], .6, 1.4, .3); ring(x + .42, y + .05, z + .05, .14, .03, 'wood_dark', axis='z')
    mx = x + w / 2 - .32; cyl(mx, y - .15, z, .12, .24, mat('white', .3, coat=.5)); ring(mx + .13, y - .15, z + .12, .07, .022, mat('white', .3)); cyl(mx, y - .15, z + .225, .1, .02, '#6b4030'); box(mx, y - .275, z + .07, .15, .012, .1, 'red', 0)


def scope(x, y, z, s=1.0):
    """A small microscope."""
    box(x, y, z, .34 * s, .4 * s, .07 * s, 'ink', .03); box(x + .1 * s, y, z + .05 * s, .09 * s, .14 * s, .42 * s, 'chrome', .03); box(x - .02 * s, y, z + .2 * s, .3 * s, .26 * s, .04 * s, 'ink', .01); cyl(x - .06 * s, y, z + .3 * s, .06 * s, .4 * s, 'brass'); cyl(x - .06 * s, y, z + .7 * s, .075 * s, .06 * s, 'ink')


def molecule(x, y, z, s=1.0, lit=False):
    """A model somebody hung from the ceiling."""
    pts = [(0, 0, 'red', .2), (.42, .2, '#f7cf3d', .15), (-.4, .22, '#3f9be0', .15), (.1, -.44, '#7fcf45', .16), (.82, -.08, '#e86aa8', .13), (-.78, -.06, '#f28a2e', .13), (-.52, .6, 'white', .1), (.5, .58, 'white', .1)]
    pipe([(x, y, H), (x, y, z)], .012, 'steel')
    for a, b in ((0, 1), (0, 2), (0, 3), (1, 4), (2, 5), (2, 6), (1, 7)): pipe([(x + pts[a][0] * s, y, z + pts[a][1] * s), (x + pts[b][0] * s, y - .02, z + pts[b][1] * s)], .035 * s, 'chrome')
    for i, (px, pz, c, r) in enumerate(pts): ball(x + px * s, y, z + pz * s, r * s, liquid(c, .9) if lit else mat(c, .25, coat=.6))


def chart(x, z, w=1.15, h=.85):
    """A chart of coloured squares."""
    y = DEPTH - .03; box(x, y, z, w, .04, h, 'cream', .01)
    sq = w / 11; shape = ['#........#', '##....####', '##....####', '##########', '##########', '..######..']
    for j, row in enumerate(shape):
        for i, q in enumerate(row):
            if q == '#': box(x - w / 2 + sq * (i + 1), y - .025, z + h - .13 - (j + .5) * sq * 1.12, sq * .84, .012, sq * .92, mat(RAINBOW[(i // 2 + j // 3 * 3) % 8], .7), 0)


def filterpress(x, tier, y=3.25, w=2.6):
    """Plates screwed up tight: this is where the air filters come from."""
    m = mat('teal', .4, wear={1: .8, 2: .3, 3: .12}[tier], coat=.3); n = 9
    for s in (-1, 1): box(x + s * w / 2, y, 0, .28, 1.0, 1.75, m, .07); cyl(x, y + s * .36, 1.3, .06, w, 'chrome', axis='x')
    for i in range(n): cyl(x - w / 2 + .38 + i * .2, y, 1.15, .52 if i % 2 else .46, .15, mat('cream' if i % 2 else '#f28a2e', .5, wear=.4), axis='x', bevel=.03)
    cyl(x + w * .27, y, 1.15, .5, .14, m, axis='x', bevel=.04); cyl(x + w * .4, y, 1.15, .09, .6, 'chrome', axis='x'); o = ring(x + w / 2 + .3, y, 1.15, .42, .055, mat('red', .3, coat=.4), axis='x'); cyl(x + w / 2 + .2, y, 1.15, .07, .3, 'chrome', axis='x')
    for k in range(3): a = k * math.pi / 3; pipe([(x + w / 2 + .3, y - math.cos(a) * .42, 1.15 - math.sin(a) * .42), (x + w / 2 + .3, y + math.cos(a) * .42, 1.15 + math.sin(a) * .42)], .03, mat('red', .3))
    box(x - .1, y, .12, w - .5, .85, .1, 'steel', .03); box(x - .1, y, .2, w - .6, .75, .03, liquid('#b48af0', .8), .01); mark('drip', x - .3, y - .4, .6, .3, '#b48af0')
    pipe([(x - w / 2, y, 1.75), (x - w / 2, y, H)], .1, mat('copper', .3, .6, wear=.3)); gauge(x - w / 2, y - .52, 1.45, .16, 40)


def cartridges(x, y, tier, n=3):
    """Finished filters, stacked."""
    for r in range(n):
        for i in range(n - r):
            px = x + (i - (n - r - 1) / 2) * .5; z = .24 + r * .42; cyl(px, y, z, .23, .7, mat('#f1efe8', .5, wear=.3), axis='y'); cyl(px, y - .36, z, .2, .04, 'steel_dark', axis='y'); cyl(px, y - .38, z, .1, .04, mat('#f28a2e', .4), axis='y')
            ring(px, y - .3, z, .235, .025, mat('#f28a2e', .4))


def carboys(x, tier, n=3, y=3.45):
    """Big jars of the raw stuff on a low trolley."""
    w = .78 * n; box(x, y, .22, w + .1, .95, .1, mat('wood', .6, wear=.6), .03)
    for i in range(n):
        px = x - w / 2 + .39 + i * .78; c = RAINBOW[(i * 3 + 4) % 8]
        turned(px, y, .33, [(.26, 0), (.33, .06), (.34, .5), (.22, .78), (.1, .9), (.1, 1.02)], liquid(c, .75), 36); turned(px, y, .33, [(.28, 0), (.355, .05), (.365, .52), (.24, .82), (.115, .93), (.115, 1.15), (.14, 1.17)], glass(GL, .15), 36); cyl(px, y, 1.45, .1, .13, 'wood')
        box(px, y - .37, .55, .3, .02, .22, 'cream', .01)
    for s in (-1, 1): cyl(x + s * (w / 2 - .12), y - .42, .12, .12, .08, 'rubber', axis='y')


def bench_bay(x, w, tier, seed, rows=2):
    cabinet(x, 3.45, w, 1.0, 1.05, tier); glassware(x - w * .5 + 1.1, 3.35, 1.06, tier, 2.1, seed)
    if w > 2.9: scope(x + w / 2 - .5, 3.35, 1.06, 1.15)
    bottles(x, 2.5, w - .1, tier, seed, rows, .64)


def build(bays, tier):
    W, t = shell(bays, THEME, tier); o = BAY; d = tier == 3
    if bays == 1:
        hood(1.45, tier, w=1.75); giant(3.55, tier, col=1.72, r=.82)
        if tier > 1: chart(4.45, 2.6, .9, .66)
    elif bays == 2:
        hood(1.6, tier); bench_bay(4.45, 3.3, tier, 1, 2 if tier > 1 else 1); giant(o + 1.75, tier, col=2.0); carboys(o + 5.15, tier, 2); bottles(o + 5.25, 2.35, 1.6, tier, 3, 1 if tier == 1 else 2, .64)
        if tier == 1: molecule(4.6, 3.3, 3.6, .55)
        else: molecule(o + 5.0, 2.3, 3.85, .5, d)
    elif bays == 3:
        bench_bay(2.1, 3.0, tier, 1); hood(4.85, tier)
        giant(o + 1.75, tier, col=2.0); molecule(o + 5.25, 3.0, 3.35, .75, d); cartridges(o + 5.3, 3.4, tier)
        filterpress(2 * o + 1.85, tier); chart(2 * o + 1.9, 2.55, 1.5, 1.05); carboys(2 * o + 4.75, tier, 2 if tier == 1 else 2); bottles(2 * o + 4.8, 2.35, 1.9, tier, 3, 2, .64)
    else:
        hood(1.6, tier); bench_bay(4.45, 3.3, tier, 1)
        giant(o + 1.75, tier, col=2.0); carboys(o + 5.1, tier, 2); molecule(o + 5.1, 3.1, 3.2, .75, d)
        filterpress(2 * o + 1.95, tier); chart(2 * o + 1.9, 2.55, 1.5, 1.05); cartridges(2 * o + 5.0, 3.3, tier); bottles(2 * o + 4.95, 2.35, 1.9, tier, 3, 2, .64)
        bench_bay(3 * o + 1.45, 2.3, tier, 6); giant(3 * o + 4.95, tier, '#f7b52f', '#7fcf45', mirror=-1, col=1.75)
    for b in range(bays):
        x = b * BAY; tube_lamp(x + 3.2, 1.5, 2.6, color='#fff0da', power=72)
        if d: cage_lamp(x + (.55 if b else 2.6), 3.75, '#ff9adf', 14)
        post(x + (1.35 if bays > 1 else 1.1), 'work'); post(x + (3.1 if bays > 1 else 2.45), 'tend'); post(x + 4.95, 'read', flip=True)
    front(stool, W - .65, .25, 'violet', .55)
