"""heat_exchange: a red-hot coil on one side, an ice-blue one on the other, and a stack of plates between them."""
import bpy

import kit
from props import *
from rooms.generator_hall import paint, rivets, stripes, plate, mug, toolbox, extinguisher
from rooms.deep_mine import chunk, heap

LOOK = dict(wall='#b7a08c', dado='#5d4d55', trim='#3b3038', floor='#77706f', plan='plates', ceil='#5a5054', fill='#ffe9d2')
HOT = dict(paint='#dd3f27', lit='#ff5a1f', core='#ffa62e', cap='#8e2f2a', pale='#ffd9a0')
COLD = dict(paint='#2f86d6', lit='#2f9dff', core='#8fe4ff', cap='#27507f', pale='#dff8ff')


def coil(x, tier, k, r=.92, y=2.95, turns=7, z0=.55, z1=3.15):
    """The hero, twice over: a fat spring of pipe round a lit core. k is HOT or COLD."""
    st = (.8, 1.05, 1.35)[tier - 1]; hot = k is HOT; cap = paint(k['cap'], tier); d = mat('steel_dark', .4, .4, wear=.4); tr = mat('brass', .28, .7) if tier == 3 else mat('steel', .3, .5, wear=.4)
    cyl(x, y, 0, r + .28, .2, mat('concrete_dark', .8, wear=.6)); cyl(x, y, .18, r + .16, .3, cap, bevel=.08); cyl(x, y, .46, r + .1, .07, tr)
    cyl(x, y, .5, r * .62, z1 - .35, glow(k['core'], st * (1.35 if hot else 1.2)), bevel=0)
    cu = bpy.data.curves.new('coil', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .125; cu.bevel_resolution = 6; sp = cu.splines.new('POLY'); n = turns * 36; sp.points.add(n)
    for i in range(n + 1): a = i / 36 * 2 * math.pi + math.pi * 1.5; sp.points[i].co = (x + math.cos(a) * r, y - math.sin(a) * r, z0 + .12 + (z1 - z0 - .24) * i / n, 1)
    kit._add(bpy.data.objects.new('coil', cu), glow(k['lit'], .22 * st, dark=k['paint']), smooth=False)
    for q in (0, math.pi, -math.pi / 2): cyl(x + math.cos(q) * (r + .18), y + math.sin(q) * (r + .18), .4, .05, z1 - .2, d)
    cyl(x, y, z1, r + .1, .07, tr); cyl(x, y, z1 + .06, r + .16, .3, cap, bevel=.08); dome(x, y, z1 + .35, r * .8, cap, .35); cyl(x, y, z1 + .5, .2, 1.0, cap)
    rivets([(x + (r + .17) * math.cos(q), y - (r + .17) * math.sin(q), z) for z in (.33, z1 + .21) for q in [i * .35 + .1 for i in range(9)]], .045, tr)
    light(x, y - r - .5, 1.9, (30, 40, 52)[tier - 1], k['lit'] if hot else '#7cc8ff', .7, 'POINT'); light(x, DEPTH - .4, 2.2, (14, 20, 28)[tier - 1], k['lit'] if hot else '#7cc8ff', .5, 'POINT')
    if hot: mark('steam', x + .5, y - .5, z1 + .5, .35); mark('fire', x, y - r * .6, .8, r * .5, 'orange') if tier == 3 else None
    else:                                                         # frost on the cap, icicles under it
        fr = mat('#eefaff', .5, coat=.3); rnd = random.Random(3)
        for i in range(11): a = math.radians(-8 - i * 16.5); ball(x + math.cos(a) * (r + .1), y + math.sin(a) * (r + .1), z1 + .36, rnd.uniform(.12, .2), fr, sz=.55)
        for i in range(9): a = math.radians(-12 - i * 19.5); L = rnd.uniform(.14, .42); cyl(x + math.cos(a) * (r + .15), y + math.sin(a) * (r + .15), z1 + .1 - L, .012, L, glow('#d8f6ff', .5, dark='#d8f6ff'), r2=.055, bevel=0, seg=10)
        mark('steam', x, y - r, .5, .3); mark('drip', x + .4, y - r - .1, z1 - .2, .15, 'sky')


def grade(t):
    """Red at 0, through amber and cream, to blue at 1."""
    s = ('#d63a24', '#e8792f', '#f0b45a', '#efe2c4', '#8cc4e0', '#3f8fd0', '#2c62ab'); q = t * (len(s) - 1); i = min(int(q), len(s) - 2); return mixc(s[i], s[i + 1], q - i)


def plates(x, tier, w=2.2, y=2.9, z=.45, h=2.45):
    """The exchanger: a stack of plates squeezed between two iron ends, hot at the left and cold at the right."""
    fr = paint('cream', tier, dull='#8a7a68'); d = mat('steel_dark', .4, .4, wear=.4); tr = mat('brass', .28, .7) if tier == 3 else mat('steel', .3, .5, wear=.4); n = round(w / .125); D = 1.35
    box(x, y, 0, w + 1.0, D + .3, .26, 'concrete_dark', .05); stripes(x, y - D / 2 - .17, .05, w + .8, .17)
    for i in range(n):
        cx = x - w / 2 + w * (i + .5) / n; t = (i + .5) / n; odd = i % 2; c = grade(t)
        box(cx, y, z + (.06 if odd else 0), w / n * .62, D - (.12 if odd else 0), h - (.12 if odd else 0), mat(c, .35, .15, coat=.3, wear=.25 if tier == 1 else 0), .025)
    box(x, y + .05, z + .1, w, D - .3, h - .2, 'ink', 0)
    for s in (-1, 1):
        ex = x + s * (w / 2 + .17); box(ex, y, .2, .32, D + .2, h + .5, fr, .1)
        rivets([(ex, y - D / 2 - .1, zz) for zz in (.45, .95, 1.55, 2.15, 2.65)], .055, d)
    for zz in (.75, 1.6, 2.55): pipe([(x - w / 2 - .5, y - D / 2 - .02, zz), (x + w / 2 + .5, y - D / 2 - .02, zz)], .05, tr); [cyl(x + s * (w / 2 + .38), y - D / 2 - .02, zz, .11, .12, d, axis='x', seg=6) for s in (-1, 1)]
    pipe([(x - w / 2 - .3, y, z + h + .28), (x + w / 2 + .3, y, z + h + .28)], .09, d)
    # a clock face for each side
    for s, c, a in ((-1, HOT, 65), (1, COLD, -65)):
        gx = x + s * w * .27; cyl(gx, y - .3, z + h + .1, .06, .5, d); cyl(gx, y - .35, z + h + .82, .34, .14, tr, axis='y'); cyl(gx, y - .43, z + h + .82, .285, .03, glow(c['pale'], 1.5), axis='y', bevel=0)
        q = math.radians(a); pipe([(gx, y - .46, z + h + .82), (gx + math.sin(q) * .22, y - .46, z + h + .82 + math.cos(q) * .22)], .022, 'ink'); cyl(gx, y - .46, z + h + .82, .045, .04, c['paint'], axis='y')
    mark('steam', x, y, z + h + .2, .4)


def link(pts, k, tier, r=.17):
    """A lagged pipe in the colour of what is in it, with collars."""
    pipe(pts, r, paint(k['paint'], tier), bend=.4)
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b); ax = max(range(3), key=lambda i: abs(b[i] - a[i]))
        if L < 1.0: continue
        for f in ((.5,) if L < 2.4 else (.3, .7)):
            p = [a[j] + (b[j] - a[j]) * f for j in range(3)]
            if ax == 2: cyl(p[0], p[1], p[2] - .06, r + .07, .12, 'steel')
            else: cyl(*p, r + .07, .12, 'steel', axis='xy'[ax])


def thermometer(x, k, z=1.75, h=1.55, y=DEPTH - .08):
    """Tall enough to read from the door."""
    f = .82 if k is HOT else .24; box(x, y, z, .5, .1, h, mat('white', .35, coat=.4, wear=.2), .12); g = glow(k['lit'], 2.2)
    cyl(x - .06, y - .07, z + .2, .15, .1, g, axis='y'); box(x - .06, y - .07, z + .22, .09, .05, h - .4, mat('#cfd6d6', .3), .04); box(x - .06, y - .1, z + .22, .07, .05, (h - .44) * f, g, .03)
    for i in range(6): box(x + .11, y - .06, z + .45 + i * (h - .7) / 5, .12 if i % 2 else .07, .02, .025, 'ink', 0)


def hopper(x, tier, y=3.0):
    """Ore goes in here."""
    m = paint('#c2592e', tier); d = mat('steel_dark', .4, .4, wear=.45)
    slab([(x - .3, 1.35), (x + .3, 1.35), (x + .95, 2.5), (x - .95, 2.5)], y - .75, 1.5, m, .06); box(x, y, 2.46, 2.06, 1.62, .14, d, .04); heap(x, y - .1, 2.4, 1.7, .55, .23, 15, 3)
    for sx in (-1, 1): [box(x + sx * .8, y + yy, 0, .13, .13, 2.45, d, .02) for yy in (-.62, .62)]
    box(x, y, .3, 1.1, 1.0, 1.08, mat('steel', .35, .4, wear=.5), .08); stripes(x, y - .53, .42, .95, .2); wheel(x, y - .5, .98, .24); cyl(x + .8, y - .45, .85, .22, .6, m, axis='x')


def snow(x, y, z, r, m):
    """A six-armed snowflake, flat to the glass."""
    for k in range(3): a = k * math.pi / 3 + math.pi / 6; pipe([(x - math.cos(a) * r, y, z - math.sin(a) * r), (x + math.cos(a) * r, y, z + math.sin(a) * r)], r * .1, m)
    for k in range(6):
        a = k * math.pi / 3 + math.pi / 6; px, pz = x + math.cos(a) * r * .6, z + math.sin(a) * r * .6
        for s in (-1, 1): pipe([(px, y, pz), (px + math.cos(a + s * .9) * r * .32, y, pz + math.sin(a + s * .9) * r * .32)], r * .08, m)


def flask(x, y, z, s=1.0):
    """A drum of coolant: pale blue, red cap, a snowflake."""
    m = mat('#55b9d4', .3, coat=.5); cyl(x, y, z, .36 * s, .85 * s, m, bevel=.09 * s); cyl(x, y, z + .06 * s, .37 * s, .12 * s, '#2c6f93', bevel=.03); cyl(x, y, z + .84 * s, .16 * s, .09 * s, 'steel'); cyl(x, y, z + .91 * s, .12 * s, .1 * s, mat('red', .35, coat=.4)); snow(x, y - .375 * s, z + .48 * s, .19 * s, 'white')


def store(x, tier, cols=3, y=3.45):
    """Racked drums of coolant, the point of the whole room."""
    d = mat('steel_blue', .4, .3, wear=.4); w = cols * .8 + .15; rows = (2, 3, 3)[tier - 1]
    for sx in (-1, 1): [box(x + sx * w / 2, y + yy, 0, .1, .1, rows * 1.13 + .1, d, .02) for yy in (-.4, .4)]
    for j in range(rows):
        box(x, y, .12 + j * 1.13, w, .9, .09, d, .02)
        for i in range(cols):
            if tier == 1 and (i, j) == (cols - 1, 1): continue
            flask(x + (i - (cols - 1) / 2) * .8, y - .02, .21 + j * 1.13)
    light(x, y - 1.2, 2.0, 7, '#9fdcff', .6, 'POINT')


def drums(x, y):
    flask(x, y, 0, .62); flask(x + .5, y + .05, 0, .62)


def tally(x, tier, z=2.1, y=DEPTH - .1):
    """A board of two dials and a row of lamps, red to blue."""
    box(x, y, z, 1.9, .14, 1.0, mat('steel_blue', .4, wear=.4), .06); gauge(x - .5, y - .05, z + .6, .26, 60); gauge(x + .5, y - .05, z + .6, .26, -60)
    for i in range(7): cyl(x - .6 + i * .2, y - .1, z + .17, .055, .06, glow(grade(i / 6), 3.5), axis='y')
    mark('blink', x - .6, y - .13, z + .17, .06, 'red'); mark('blink', x + .6, y - .13, z + .17, .06, 'blue')


def overhead(W, tier, mid):
    """Two mains under the ceiling, red until the exchanger and blue after it."""
    for a, b, k in ((0, mid - .15, HOT), (mid + .15, W, COLD)):
        for z, r in ((4.0, .12), (3.66, .08)): pipe([(a, 3.85, z), (b, 3.85, z)], r, mat(k['paint'], .4, .1, wear=.4))
        for i in range(max(1, round((b - a) / 1.5))): cyl(a + .7 + i * 1.5, 3.85, 4.0, .17, .1, 'steel', axis='x') if a + .7 + i * 1.5 < b else None
    for z, r in ((4.0, .2), (3.66, .15)): cyl(mid, 3.85, z, r, .4, 'brass', axis='x')


def build(bays, tier):
    W, t = shell(bays, LOOK, tier); p = (60, 70, 82)[tier - 1]
    warm = lambda x, w=1.8: tube_lamp(x, 1.6, w, color='#ffcf96', power=p); cool = lambda x, w=1.8: tube_lamp(x, 1.6, w, color='#d8eeff', power=p)
    if bays == 1:
        overhead(W, tier, 3.2); coil(1.55, tier, HOT, .6, 3.0, 8); plates(3.2, tier, .95); coil(4.85, tier, COLD, .6, 3.0, 8); tube_lamp(3.2, 1.6, 2.4, power=p)
        post(1.1, 'work'); post(2.42, 'read'); post(5.3, 'tend', flip=True)
    elif bays == 2:
        overhead(W, tier, 6.4); coil(2.15, tier, HOT); plates(4.85, tier, 1.9); coil(8.7, tier, COLD); store(11.1, tier, 2)
        link([(2.9, 2.6, 1.05), (3.9, 2.6, 1.05)], HOT, tier); link([(5.9, 3.0, .95), (7.9, 3.0, .95)], COLD, tier); thermometer(6.9, COLD, 1.75)
        warm(3.0, 2.2); cool(9.6, 2.2); post(1.15, 'work'); post(3.5, 'read'); post(5.1, 'tend', flip=True); post(7.7, 'tend'); post(9.4, 'read', flip=True); post(11.2, 'carry')
        front(heap, 1.0, .3, 0, .8, .3, .17, 5, 3); front(drums, 10.0, .3)
    elif bays == 3:
        overhead(W, tier, 9.6); hopper(1.75, tier); coil(4.65, tier, HOT); plates(9.6, tier, 3.1); coil(14.55, tier, COLD); store(17.35, tier, 3 if tier > 1 else 2)
        link([(5.4, 2.7, 1.05), (7.9, 2.7, 1.05)], HOT, tier); link([(11.3, 2.7, 1.05), (13.8, 2.7, 1.05)], COLD, tier); thermometer(6.95, HOT); thermometer(12.25, COLD)
        warm(3.2, 2.2); tube_lamp(9.6, 1.6, 2.4, power=p); cool(15.9, 2.2)
        post(1.2, 'read'); post(3.2, 'work'); post(5.6, 'tend', flip=True); post(7.2, 'work'); post(9.6, 'read'); post(12.0, 'work', flip=True); post(13.4, 'tend'); post(15.9, 'read', flip=True); post(17.6, 'carry')
        front(heap, 2.4, .3, 0, .9, .3, .17, 6, 3); front(drums, 16.4, .3)
    else:
        overhead(W, tier, 12.8); hopper(1.75, tier); coil(4.45, tier, HOT, .86); plates(7.75, tier, 2.2); coil(11.0, tier, COLD, .8); tally(12.8, tier, y=DEPTH - .42)
        coil(14.6, tier, HOT, .8); plates(17.85, tier, 2.2); coil(21.1, tier, COLD, .86); store(23.85, tier, 3 if tier > 1 else 2)
        for a, b, k in ((5.2, 6.4, HOT), (9.1, 10.3, COLD), (15.3, 16.5, HOT), (19.2, 20.4, COLD)): link([(a, 2.7, 1.05), (b, 2.7, 1.05)], k, tier)
        warm(3.2, 2.2); tube_lamp(9.3, 1.6, 2.4, power=p); tube_lamp(16.3, 1.6, 2.4, power=p); cool(22.4, 2.2)
        post(1.2, 'read'); post(3.1, 'work'); post(5.9, 'tend', flip=True); post(7.3, 'work'); post(9.5, 'read'); post(11.4, 'tend', flip=True); post(14.2, 'tend'); post(16.1, 'read'); post(18.0, 'work', flip=True); post(19.8, 'tend'); post(22.3, 'talk', flip=True); post(24.2, 'carry')
        front(heap, 2.4, .3, 0, .9, .3, .17, 6, 3); front(drums, 22.9, .3)
