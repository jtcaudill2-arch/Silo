"""recycling: a yellow crusher with iron teeth under a hopper of scrap, a belt, coloured bins and baled cubes."""
from props import *
from rooms.foundry import ring

THEME = dict(wall='#aed2e6', dado='#4d7ba0', trim='#2c4158', floor='#8d9296', plan='plates', ceil='#5b666e', fill='#fff0dc')
W1 = {1: .9, 2: .35, 3: .12}
JUNK = ['#c8402f', '#3f7fb8', '#8f9aa3', '#c0693c', '#efe2c4', '#2f9b8f', '#f0a53a', '#5f7d92', '#b5502b', '#c9d2d6']


def yellow(tier):
    return mat('#f2b72c', .35, wear=W1[tier], coat=.35)


def joined(make, m, bevel=0):
    o = bpy.data.objects.new('j', bpy.data.meshes.new('j')); bm = bmesh.new(); make(bm); bm.to_mesh(o.data); bm.free()
    bpy.context.scene.collection.objects.link(o); o.data.materials.append(as_mat(m)); o['fg'] = Room.fg
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 2
    return o


def toothed(x, y, z, r, d, m, n=9, turn=0.0):
    """A crusher roller, end on: a wheel of blunt teeth, its hub, its bolts."""
    pts = []
    for i in range(n):
        for f, q in ((.0, .74), (.30, .74), (.42, 1.0), (.62, 1.0), (.80, .74)): a = (i + f) * math.tau / n + turn; pts.append((x + math.cos(a) * r * q, z + math.sin(a) * r * q))
    slab(pts, y - d / 2, d, m, .035); cyl(x, y - d / 2 - .03, z, r * .5, .08, mat('steel', .35, .4), axis='y'); cyl(x, y - d / 2 - .09, z, r * .22, .1, 'brass', axis='y')
    for k in range(5): a = k * math.tau / 5 + turn; ball(x + math.cos(a) * r * .37, y - d / 2 - .07, z + math.sin(a) * r * .37, .035, 'steel_dark')


def junk(x, y, z, kind, s=1.0, turn=0.0, c=None):
    """One thing somebody threw away."""
    kind %= 9; c = c or JUNK[(kind * 3 + int(x * 7)) % 10]; m = mat(c, .4, .15, wear=.7); o = []
    if kind == 0: o = [cyl(x, y, z - .12 * s, .1 * s, .26 * s, m), cyl(x, y, z + .13 * s, .09 * s, .02, 'chrome')]
    elif kind == 1: o = [ring(x, y, z, .19 * s, .075 * s, 'rubber'), cyl(x, y, z, .12 * s, .06, 'steel', axis='y')]
    elif kind == 2:
        q = slab([(math.cos(i * math.tau / 32) * .2 * s * (1 if (i // 2) % 2 else .76), math.sin(i * math.tau / 32) * .2 * s * (1 if (i // 2) % 2 else .76)) for i in range(32)], 0, .09, mat('copper', .35, .5, wear=.5), .01); q.location = (x, y - .05, z); o = [q, cyl(x, y - .07, z, .07 * s, .04, 'ink', axis='y')]
    elif kind == 3: o = [box(x, y, z - .13 * s, .36 * s, .2 * s, .26 * s, mat('chrome', .25, .4, wear=.4), .06), box(x, y, z + .125 * s, .24 * s, .05, .02, 'ink', .005), box(x + .19 * s, y, z, .04, .06, .08, 'ink', .01)]
    elif kind == 4: q = pipe([(-.26 * s, 0, 0), (.1 * s, 0, 0), (.1 * s, 0, .22 * s)], .055 * s, m, bend=.12); q.location = (x, y, z); q.rotation_euler.y = turn; o = []
    elif kind == 5: q = box(x, y, z - .1 * s, .46 * s, .04, .3 * s, m, .01); o = [q]
    elif kind == 6:
        o = [box(x, y, z - .15 * s, .4 * s, .28 * s, .32 * s, mat('wood_dark', .5, wear=.5), .04), box(x - .04 * s, y - .145 * s, z - .1 * s, .26 * s, .02, .22 * s, mat('#8fb7a8', .2, coat=.8), .03)]
    elif kind == 7:
        for i in range(5): ring(x, y, z - .14 * s + i * .065 * s, .08 * s, .016 * s, 'chrome', axis='z').rotation_euler.x += .2
    else: o = [cyl(x, y, z - .1 * s, .15 * s, .2 * s, m, r2=.19 * s), ring(x, y, z + .1 * s, .19 * s, .015, m, axis='z')]
    if turn and kind != 4:
        for q in o: q.rotation_euler.y += turn if q.rotation_euler.x == 0 else 0
    return o


def heap(x, y, z, w, h, seed=1, n=16, s=1.25, d=.6):
    """A pile, biggest at the bottom."""
    rnd = random.Random(seed); g = mat('#8b7f86', .7, .2, wear=.9)
    ball(x, y + .1, z, 1, g, sx=w * .5, sy=d, sz=h * .72)
    for i in range(n):
        f = (i + .5) / n; a = rnd.uniform(-1, 1); px = x + a * w * .47 * (1 - f * .85); pz = z + h * (f * .95) * (1 - .25 * abs(a)) + .06; junk(px, y - d * (.85 - .75 * f) - rnd.random() * .06, pz, i * 5 + seed, s * rnd.uniform(.85, 1.2), rnd.uniform(-.6, .6))


def bale(x, y, z, s=.95, seed=1, rot=0):
    """A cube of what used to be other things, strapped."""
    rnd = random.Random(seed); box(x, y, z, s * .94, s * .94, s * .94, mat('#77707a', .5, .3, wear=.9), .05, rot); by = {}
    for f in 'fts':
        for i in range(30): by.setdefault(rnd.choice(JUNK), []).append((f, rnd.uniform(-.36, .36) * s, rnd.uniform(.12, .86) * s, rnd.random(), rnd.uniform(.16, .4) * s, rnd.uniform(.12, .3) * s))
    for c, cells in by.items():
        def make(bm):
            for f, u, v, k, w1, w2 in cells:
                e = .03 + .07 * k
                c0, dim = {'f': ((u, -s * .47, v), (w1, e, w2)), 't': ((u, -s / 2 + v, s * .94), (w1, w2, e)), 's': (((s * .47) * (1 if x < Room.w / 2 else -1), u, v), (e, w1, w2))}[f]
                t = rnd.uniform(-.5, .5)
                for vv in bmesh.ops.create_cube(bm, size=1)['verts']:
                    p = Vector((vv.co.x * dim[0], vv.co.y * dim[1], vv.co.z * dim[2]))
                    if f == 'f': p = Vector((p.x * math.cos(t) - p.z * math.sin(t), p.y, p.x * math.sin(t) + p.z * math.cos(t)))
                    vv.co = p + Vector(c0)
        o = joined(make, mat(c, .4, .2, wear=.6), .018); o.location = (x, y, z); o.rotation_euler.z = math.radians(rot)
    for f in (-.24, .24): box(x + f * s, y, z - .005, .06, s * 1.08, s * 1.04, 'ink', .01, rot)


def crusher(x, tier, y=3.1, seed=3):
    """The hero: feed it anything."""
    Y, k = yellow(tier), mat('#38343c', .45, wear=.5); w = 2.7; f = y - .72
    # legs and body, with a hole through it where the teeth are
    for s in (-1, 1):
        box(x + s * 1.12, y, 0, .34, 1.4, 1.2, k, .06); box(x + s * 1.12, f - .02, 1.1, .5, .3, 1.55, Y, .07); box(x + s * 1.12, y + .2, 1.1, .5, 1.0, 1.55, Y, .07)
        for q in range(4): z = 1.22 + q * .37; slab([(x + s * 1.12 - .2, z), (x + s * 1.12 + .2, z + .2), (x + s * 1.12 + .2, z + .36), (x + s * 1.12 - .2, z + .16)], f - .19, .03, 'ink', .004)
    box(x, y, 1.02, w, 1.5, .26, Y, .07); box(x, y + .55, 1.2, w - .6, .2, 1.4, mat('#241d24', .8), 0); box(x, y, 2.5, w + .06, 1.55, .2, Y, .07)
    toothed(x - .47, y - .32, 1.86, .56, .5, mat('steel_blue', .35, .4, wear=.5), turn=.1); toothed(x + .47, y - .32, 1.86, .56, .5, mat('steel_blue', .35, .4, wear=.5), turn=.45)
    light(x, f - .1, 2.4, 6, '#ffcf80', .8)
    for i, (dx, dz, q) in enumerate(((-.1, 2.38, 3), (.17, 2.36, 0), (0, 2.0, 5))): junk(x + dx, y - .45, dz, q, .8, .4)
    # hopper
    def cone(bm):
        a = [(-1.02, -.55), (1.02, -.55), (1.02, .6), (-1.02, .6)]; b = [(-1.55, -.95), (1.55, -.95), (1.55, .85), (-1.55, .85)]
        lo, hi = [bm.verts.new((px, py, 2.68)) for px, py in a], [bm.verts.new((px, py, 3.4)) for px, py in b]
        for i in range(4): bm.faces.new((lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]))
    o = joined(cone, Y); o.location = (x, y, 0); q = o.modifiers.new('s', 'SOLIDIFY'); q.thickness = .09
    for dy, d in ((-.95, .12), (.85, .12)): box(x, y + dy, 3.34, 3.24, d, .13, k, .04)
    for dx in (-1.55, 1.55): box(x + dx, y - .05, 3.34, .12, 1.9, .13, k, .04)
    heap(x, y - .1, 3.3, 2.7, .72, seed, 20, 1.45, .55)
    light(x, y - 1.0, H - .12, 16, '#fff0dc', 2.2, size_y=.4, aim=(x, y, 3.3))
    text('SCRAP', x, y - .87, 2.9, .34, 'ink', .012).rotation_euler.x += .5
    # beacon, buttons, chute
    cyl(x + 1.12, f, 2.7, .12, .08, 'steel_dark'); ball(x + 1.12, f, 2.84, .12, glow('#ff8a2a', 5)); mark('blink', x + 1.12, f - .05, 2.86, .13, '#ff8a2a'); mark('spark', x, f, 1.86, .3, '#ffd27a')
    box(x, f - .03, 1.1, 1.3, .06, .13, 'cream', .02)
    for i, c in enumerate(('red', 'mint', 'amber')): cyl(x - .3 + i * .3, f - .07, 1.165, .05, .06, glow(c, 3), axis='y')
    slab([(x - .75, 1.05), (x + .75, 1.05), (x + .4, .55), (x - .4, .55)], y - .6, 1.0, mat('steel', .4, .3, wear=.6), .03)


def belt(x0, x1, tier, y=2.95, z0=.78, z1=None, items=True, seed=1, gap=.5):
    """A belt, flat or climbing, with scrap riding on it."""
    z1 = z0 if z1 is None else z1; Y = yellow(tier) if tier > 1 else mat('steel_blue', .45, wear=.8); L = math.hypot(x1 - x0, z1 - z0); a = math.atan2(z1 - z0, x1 - x0); cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    for h, d, m, up in ((.2, .95, Y, -.16), (.07, .74, mat('rubber', .8), .02)): o = box(cx, y, cz + up - h / 2, L, d, h, m, .04); o.rotation_euler.y = -a
    for ex, ez in ((x0, z0), (x1, z1)): cyl(ex, y, ez - .08, .17, .92, 'steel', axis='y')
    n = int(L / .34)
    for i in range(n): t = (i + .5) / n; cyl(x0 + (x1 - x0) * t, y - .49, z0 + (z1 - z0) * t - .15, .055, .04, 'chrome', axis='y', bevel=.01, seg=18)
    m = max(2, round(L / 1.7))
    for i in range(m):
        t = (i + .35) / (m - .3) if z1 != z0 else (i + .5) / m; lx, lz = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t - .24
        for dy in (-.36, .36): box(lx, y + dy, 0, .11, .11, max(.05, lz), 'steel_dark', .02)
    if items:
        c = int(L / gap)
        for i in range(c): t = (i + .6) / c; junk(x0 + (x1 - x0) * t, y - .08 + .1 * (i % 2), z0 + (z1 - z0) * t + .17, i * 4 + seed, 1.0, -a * .8 + (i % 3 - 1) * .2)


def bins(x, tier, colors=('red', 'blue', 'green'), y=3.45, w=.92, h=1.25):
    """Sorting bins, a colour for each sort and a picture for people in a hurry."""
    for i, c in enumerate(colors):
        px = x + (i - (len(colors) - 1) / 2) * (w + .07); m = mat(c, .38, wear=W1[tier] * .8, coat=.3)
        slab([(px - w * .42, .16), (px + w * .42, .16), (px + w * .5, h), (px - w * .5, h)], y - .42, .84, m, .05); box(px, y, h - .04, w + .06, .94, .1, mat(mixc(c, '#1d1a22', .35), .45, wear=.4), .04)
        for s in (-1, 1): cyl(px + s * w * .3, y - .38, .1, .1, .08, 'rubber', axis='y')
        q = y - .455; box(px, q, .5, .5, .02, .46, 'cream', .02); ic = mat(mixc(c, '#1d1a22', .3), .6)
        k = i + (0 if colors[0] == 'red' else 1)
        if k % 4 == 0: cyl(px, q - .02, .73, .15, .02, ic, axis='y'); cyl(px, q - .035, .73, .065, .02, 'cream', axis='y')
        elif k % 4 == 1: box(px, q - .02, .57, .14, .02, .2, ic, .02); box(px, q - .02, .76, .06, .02, .12, ic, .01)
        elif k % 4 == 2: box(px, q - .02, .6, .22, .02, .26, ic, .01); [box(px, q - .035, .67 + j * .06, .14, .02, .02, 'cream', 0) for j in range(3)]
        else: slab([(px + .03, .9), (px - .11, .7), (px - .01, .7), (px - .04, .56), (px + .11, .76), (px + .01, .76)], q - .03, .02, ic, 0)
        rnd = random.Random(i * 3 + 2)
        for j in range(5): junk(px - .28 + j * .14, y - .16 + .12 * (j % 2), h + .1 + .07 * (j % 2), {0: (2, 4, 7, 2, 1), 1: (0, 0, 8, 0, 0), 2: (5, 6, 5, 5, 3), 3: (7, 3, 6, 2, 7)}[k % 4][j], .95, rnd.uniform(-.6, .6), {0: 'copper', 1: ('teal', 'mint')[j % 2], 2: 'paper', 3: 'steel'}[k % 4])


def magnet(x, y, x0, x1, tier, z=3.72, drop=.72):
    """A crane magnet with its lunch still on it."""
    m = yellow(tier); box((x0 + x1) / 2, y, z, x1 - x0, .3, .08, m, .02); box((x0 + x1) / 2, y, z + .07, x1 - x0, .09, .26, m, .01); box((x0 + x1) / 2, y, z + .31, x1 - x0, .3, .08, m, .02)
    box(x, y - .02, z - .26, .62, .46, .3, mat('steel_blue', .4, wear=.4), .06)
    for s in (-1, 1): cyl(x + s * .2, y - .22, z + .1, .09, .06, 'steel', axis='y'); pipe([(x + s * .1, y, z - .2), (x + s * .02, y, z - drop + .12)], .025, 'ink')
    zz = z - drop; cyl(x, y, zz, .12, .16, 'steel'); cyl(x, y, zz - .22, .52, .24, mat('red', .35, wear=W1[tier] * .7, coat=.4), bevel=.07); cyl(x, y, zz - .28, .47, .08, 'steel')
    for i, (dx, q, t) in enumerate(((-.34, 2, .3), (-.12, 0, .9), (.12, 4, .5), (.34, 7, -.4), (.0, 8, 2.8), (.26, 0, -.8), (-.26, 4, 1.8))): junk(x + dx, y - .2 - .04 * (i % 2), zz - .42 - .1 * (i % 3), q, .95, t)
    mark('blink', x + .22, y - .28, z - .12, .06, 'mint'); cyl(x + .22, y - .26, z - .12, .05, .05, glow('mint', 4), axis='y')


def baler(x, tier, y=3.1):
    """Squeezes it square."""
    b, Y = mat('#2f7fae', .38, wear=W1[tier], coat=.3), yellow(tier); f = y - .62
    for s in (-1, 1): box(x + s * .8, y, 0, .3, 1.25, 3.0, b, .07); cyl(x + s * .8, f - .02, 1.6, .06, 2.2, 'chrome')
    box(x, y, 2.75, 1.95, 1.3, .5, b, .1); box(x, y, 0, 1.95, 1.3, .36, 'steel_dark', .06); box(x, y + .52, .3, 1.4, .12, 2.5, mat('#28303a', .7), 0)
    cyl(x, y, 1.95, .26, .9, 'chrome'); cyl(x, y, 2.55, .34, .26, 'steel_dark'); box(x, y, 1.62, 1.26, 1.1, .34, Y, .06)
    for q in range(4): slab([(x - .56 + q * .3, 1.68), (x - .42 + q * .3, 1.68), (x - .3 + q * .3, 1.9), (x - .44 + q * .3, 1.9)], y - .58, .03, 'ink', .003)
    bale(x, y - .05, .37, 1.05, 11); box(x, f - .06, 2.86, 1.0, .05, .28, 'cream', .03); text('BALER', x, f - .09, 2.91, .22, 'ink', .008); gauge(x - .72, f - .04, 3.0, .13, 60); ball(x + .72, f - .05, 3.0, .08, glow('red', 4)); mark('blink', x + .72, f - .1, 3.0, .08, 'red')
    pipe([(x + .3, y, 3.2), (x + .3, y, 3.75), (x + 1.2, y + .4, 3.75), (x + 1.2, y + .4, .2)], .06, 'rubber')


def saved(x, z, tier, w=1.9):
    """The shelf of things nobody had the heart to crush."""
    y = DEPTH - .28; box(x, y, z, w, .5, .07, mat('wood', .6, wear=.5), .02); box(x, y - .26, z - .2, .8, .03, .2, 'cream', .01); text('KEEP', x, y - .285, z - .165, .16, 'red', .005)
    for s in (-1, 1): box(x + s * (w / 2 - .12), DEPTH - .1, z - .2, .06, .2, .2, 'steel_dark', .02)
    b = mat('#b67a45', .95, wear=.5); q = mat('#e0b684', .95); bx = x - w / 2 + .38; zz = z + .07       # the bear
    ball(bx, y, zz + .2, .19, b, sz=1.05); ball(bx, y - .16, zz + .19, .1, q, sy=.5); ball(bx, y - .04, zz + .5, .165, b); ball(bx, y - .19, zz + .46, .07, q); ball(bx, y - .255, zz + .48, .025, 'ink')
    for s in (-1, 1): ball(bx + s * .13, y - .02, zz + .63, .06, b); ball(bx + s * .06, y - .19, zz + .54, .018, 'ink'); ball(bx + s * .18, y - .08, zz + .27, .07, b, sz=1.5); ball(bx + s * .13, y - .2, zz + .07, .085, b, sy=1.3)
    cx = x + .02; box(cx, y, zz, .3, .22, .06, 'wood_dark', .02); cyl(cx, y, zz + .28, .21, .16, 'brass', axis='y'); cyl(cx, y - .09, zz + .28, .17, .02, 'white', axis='y'); pipe([(cx, y - .11, zz + .4), (cx, y - .11, zz + .28), (cx + .09, y - .11, zz + .24)], .012, 'ink', bend=.01)
    for s in (-1, 1): ball(cx + s * .12, y, zz + .5, .065, 'brass', sz=.7)
    gx = x + w / 2 - .4; box(gx, y, zz, .4, .36, .16, 'wood', .03); cyl(gx, y, zz + .16, .16, .03, 'ink'); o = cyl(gx + .06, y - .02, zz + .5, .05, .34, 'brass', r2=.24, axis='x', bevel=.01); o.rotation_euler = (0, math.radians(-55), math.radians(-50)); pipe([(gx + .12, y + .1, zz + .16), (gx + .14, y + .1, zz + .36), (gx + .0, y + .04, zz + .42)], .025, 'brass')


def tyres(x, y, n=3):
    for i in range(n): ring(x + (.04 if i % 2 else -.03), y, .15 + i * .26, .36, .15, mat('#35323a', .8, wear=.4), axis='z')


def dog(x, y, z=0):
    """Made on somebody's lunch breaks. Answers to Rusty."""
    m, c = mat('copper', .3, .5, wear=.3), mat('teal', .35, wear=.3, coat=.3); cyl(x, y, z + .42, .15, .42, c, axis='x', bevel=.04)
    for k in (-.12, .12): cyl(x + k, y, z + .42, .165, .04, 'brass', axis='x')
    for dx in (-.16, .16):
        for dy in (-.09, .09): cyl(x + dx, y + dy, z, .035, .34, 'chrome', seg=14); cyl(x + dx, y + dy, z, .055, .05, 'ink', seg=14)
    pipe([(x + .18, y, z + .46), (x + .28, y, z + .62)], .05, 'chrome'); box(x + .32, y, z + .58, .24, .2, .2, m, .05); box(x + .46, y, z + .59, .14, .14, .1, m, .03); ball(x + .54, y, z + .67, .035, 'ink')
    for dy in (-.08, .08): ball(x + .34, y + dy - .03, z + .72, .035, glow('#ffe08a', 1.6)); o = box(x + .26, y + dy * 1.2, z + .74, .05, .07, .16, 'red', .02); o.rotation_euler.y = -.4
    for i in range(5): ring(x - .25 - i * .025, y, z + .5 + i * .05, .045, .012, 'chrome', axis='z')
    ball(x - .38, y, z + .77, .045, 'red')


def build(bays, tier):
    W, t = shell(bays, THEME, tier); o = BAY; d = tier == 3
    if bays == 1:
        crusher(2.15, tier); bins(4.95, tier, ('red', 'blue')); magnet(4.95, 3.0, 4.05, 6.1, tier, 3.8, .6)
    elif bays == 2:
        belt(.45, 1.95, tier, z0=.7, z1=2.9, y=3.2, gap=.42); crusher(3.35, tier); belt(4.0, 7.9, tier, seed=2); magnet(6.55, 2.95, 5.2, 7.9, tier)
        baler(9.0, tier); bins(11.35, tier, ('red', 'blue')); saved(11.3, 2.75, tier)
        if tier > 1: bale(5.55, 3.7, 0, .8, 5)
    elif bays == 3:
        belt(.45, 1.95, tier, z0=.7, z1=2.9, y=3.2, gap=.42); crusher(3.35, tier); belt(4.0, 8.4, tier, seed=2); magnet(6.6, 2.95, 5.2, 8.6, tier)
        baler(9.5, tier); bale(11.15, 3.25, 0, .92, 5, 4); bale(11.95, 3.4, 0, .84, 7, -5) if tier > 1 else tyres(12.0, 3.2); bale(11.45, 3.4, .93, .84, 8, 8)
        bins(2 * o + 2.0, tier, ('red', 'blue', 'green')); saved(2 * o + 2.0, 2.75, tier, 2.3); heap(2 * o + 4.85, 3.35, 0, 2.3, 1.75, 4, 34, 1.4, .8); magnet(2 * o + 4.8, 3.1, 2 * o + 3.6, 3 * o - .3, tier, 3.75, .62)
    else:
        bins(1.9, tier, ('red', 'blue', 'green')); saved(1.9, 2.75, tier, 2.3); heap(4.75, 3.35, 0, 2.2, 1.5, 4, 30, 1.4, .7)
        belt(4.9, 7.55, tier, z0=.8, z1=2.95, y=3.3, gap=.45); crusher(o + 2.55, tier); belt(o + 3.2, 2 * o + 1.6, tier, seed=2); magnet(o + 5.6, 2.95, o + 4.4, 2 * o + 1.6, tier)
        baler(2 * o + 2.7, tier); bale(2 * o + 4.4, 3.25, 0, .92, 5, 4); bale(2 * o + 5.3, 3.4, 0, .88, 7, -5); bale(2 * o + 4.8, 3.4, .93, .84, 8, 8)
        bins(3 * o + 2.0, tier, ('yellow', 'orange', 'teal')); heap(3 * o + 4.7, 3.35, 0, 2.4, 1.7, 9, 34, 1.4, .8); magnet(3 * o + 4.4, 3.1, 3 * o + .4, W - .3, tier, 3.75, .62)
    for b in range(bays):
        x = b * BAY
        bell_lamp(x + (1.6 if bays > 1 else .75), 1.5, .45, power=60, shade='blue' if tier < 3 else 'brass', r=.38); bell_lamp(x + (4.7 if bays > 1 else 3.85), 1.5, .45, power=60, shade='blue' if tier < 3 else 'brass', r=.38)
        light(x + 3.2, 1.0, H - .25, (14, 24, 34)[tier - 1], '#eaf4ff', 3.6, size_y=.6)
        post(x + 1.25, 'work'); post(x + 3.05, 'read' if b % 2 == 0 else 'work', flip=b % 2 == 1); post(x + 4.85, 'carry' if b % 2 == 0 else 'tend')
    front(tyres, W - .62, .3, 2)
    if d: front(dog, .62, .28)
