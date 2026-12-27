"""training_yard: a boxing ring, a punch bag and climbing rope, and targets behind sandbags."""
from props import *

THEME = dict(THEMES['security'], wall='#dcc6a0', dado='#a9402f', trim='#43293a', floor='#bd8a50', plan='boards', ceil='#7a675c')
WEAR = {1: .85, 2: .5, 3: .25}


def rope(pts, r=.045, m='cream'): return pipe(pts, r, mat(m, .75), bend=.12)


def soft(o, k=.12):
    """Let a pad go rounder than a mattress."""
    for e in o.data.attributes['crease_edge'].data: e.value = k
    return o


def dummy(x, y, z, s=1.0, m='#cfa466', heart=True):
    """A stuffed sparring partner, stitched and patched."""
    c = mat(m, .85, wear=.6); r = mat('red', .5, wear=.3)
    cyl(x, y, z, .4 * s, .12, 'steel_dark', bevel=.04); cyl(x, y, z, .06, .8 * s, 'steel')
    ball(x, y, z + 1.25 * s, .42 * s, c, sx=1.0, sy=.75, sz=1.35); ball(x, y, z + 2.06 * s, .29 * s, c)
    for k in (-1, 1):
        o = ball(x + k * .5 * s, y - .1, z + 1.38 * s, .17 * s, c, sz=2.0); o.rotation_euler.y = k * -.75
        ball(x + k * .72 * s, y - .16, z + 1.12 * s, .2 * s, r)
        cyl(x + k * .1 * s, y - .27 * s, z + 2.1 * s, .045 * s, .03, 'ink', axis='y')
    dome(x, y, z + 2.09 * s, .325 * s, mat('teal', .5, wear=.3)); ring(x, y, z + 2.09 * s, .31 * s, .05 * s, mat('teal', .5), axis='z')
    pipe([(x - .1 * s, y - .28 * s, z + 1.92 * s), (x, y - .3 * s, z + 1.89 * s), (x + .1 * s, y - .28 * s, z + 1.92 * s)], .014, 'ink')
    if heart: cyl(x, y - .31 * s, z + 1.35 * s, .2 * s, .04, r, axis='y'); cyl(x, y - .335 * s, z + 1.35 * s, .11 * s, .03, 'cream', axis='y')
    box(x + .18 * s, y - .29 * s, z + .95 * s, .2 * s, .05, .2 * s, 'blue', .02, tilt=12)


def gloves(x, y, z, m='red'):
    """A pair hung up by the laces."""
    for k in (-1, 1): ball(x + k * .12, y, z, .13, mat(m, .3, coat=.6), sz=1.3); ball(x + k * .22, y - .02, z + .03, .06, mat(m, .3, coat=.6)); cyl(x + k * .11, y, z + .13, .095, .1, 'cream'); pipe([(x + k * .11, y, z + .22), (x, y, z + .5)], .015, 'cream')


def boxring(x, tier, w=4.7, y0=2.15, y1=3.85):
    """The hero: a roped ring on a skirted stage, a stuffed opponent waiting in it."""
    wr = WEAR[tier]; d = y1 - y0; y = (y0 + y1) / 2; h = .55
    box(x, y, 0, w, d, h, mat('blue', .7, wear=wr), .05); box(x, y0 - .03, .12, w - .3, .04, .1, mat('cream', .7, wear=wr), .01)
    n = 9
    for i in range(n): cx = x + (i - (n - 1) / 2) * (w - .5) / n; slab([(cx - .1, .37), (cx, .27), (cx + .1, .37), (cx, .47)], y0 - .04, .03, 'yellow', .005)
    box(x, y, h, w + .16, d + .14, .09, mat('#efe0bd', .75, wear=wr), .04); cyl(x, y, h + .085, .62, .012, mat('red', .8, wear=wr), bevel=0); cyl(x, y, h + .09, .5, .012, mat('#efe0bd', .75), bevel=0)
    px, z0 = w / 2 - .16, h + .09
    for sx in (-1, 1):
        for yy, c in ((y0 + .12, 'red' if sx < 0 else 'teal'), (y1 - .12, 'cream')):
            cyl(x + sx * px, yy, z0, .075, 1.7, mat('steel', .3, .5)); ball(x + sx * px, yy, z0 + 1.72, .1, 'brass')
            box(x + sx * (px - .1), yy, z0 + .3, .2, .24, 1.2, mat(c, .4, wear=wr * .6, coat=.3), .08)
    for k, c in enumerate(('blue', 'cream', 'red')):
        z = z0 + .42 + k * .46; a, b = x - px, x + px; f, g = y0 + .12, y1 - .12
        rope([(a, g, z), (b, g, z)], .035, c); rope([(a, f, z), (a, g, z)], .035, c); rope([(b, f, z), (b, g, z)], .035, c)
        rope([(a, f, z), (x, f, z - .04), (b, f, z)], .042, c)
    dummy(x + .1, y + .1, z0, 1.0)
    for k in range(2): box(x - w / 2 + .75, y0 - .22 - .2 * (1 - k), 0, .8, .3, .2 + .2 * k, mat('wood', .5, wear=.5), .03)
    gloves(x + px - .02, y0 - .12, z0 + 1.0); box(x - px + .85, y0 + .06, z0 + .85, .42, .03, .52, mat('mint', .95, wear=.3), .02); box(x - px + .85, y0 + .04, z0 + .93, .42, .02, .06, 'cream', 0); cyl(x - px + .85, y0 + .12, z0 + 1.36, .06, .42, mat('mint', .95), axis='x')
    cyl(x + w * .3, y0 - .3, 0, .17, .3, mat('teal', .4, wear=.4), r2=.22); cyl(x + w * .3, y0 - .3, .27, .19, .02, liquid('sky', .3)); ring(x + w * .3, y0 - .3, .32, .21, .018, 'steel', axis='z')


def bag(x, y=2.5, z=1.3, h=1.55, r=.42, m='red'):
    """The punch bag, on four chains."""
    c = mat(m, .38, wear=.5, coat=.35)
    cyl(x, y, z, r, h, c, bevel=.12)
    for k in (.16, .5, .84): cyl(x, y, z + h * k - .05, r + .015, .1, mat('cream', .6, wear=.4), bevel=.02)
    box(x - .12, y - r + .01, z + h * .58, .34, .05, .26, mat('steel', .7, wear=.4), .02, tilt=9)
    for a in range(4): t = a * math.pi / 2 + .6; pipe([(x + math.cos(t) * r * .75, y + math.sin(t) * r * .75, z + h - .03), (x, y, z + h + .5)], .02, 'steel')
    ring(x, y, z + h + .55, .07, .025, 'steel'); pipe([(x, y, z + h + .6), (x, y, H)], .03, 'steel_dark'); cyl(x, y, H - .1, .22, .1, 'steel_dark')


def climbing(x, y=2.9):
    """A knotted rope from the ceiling to a mat."""
    cyl(x, y, H - .12, .2, .12, 'steel_dark'); pipe([(x, y, H), (x + .03, y, 2.4), (x - .03, y, .35)], .065, mat('#d8b070', .9, wear=.5), bend=.6)
    for k in range(6): ball(x + (.02 if k % 2 else -.02), y, .7 + k * .6, .13, mat('#c99a58', .9, wear=.5), sz=.85)
    box(x, y, 0, 1.9, 1.3, .16, mat('blue', .6, wear=.5), .07); box(x, y - .66, .05, 1.7, .03, .05, 'cream', .01)


def wallbars(x, w, z1=3.75):
    """Gym bars up the wall, rubbed pale by hands."""
    y = DEPTH - .22; m = mat('wood', .45, wear=.4, coat=.3)
    n = max(2, round(w / 1.1) + 1)
    for i in range(n): box(x - w / 2 + w * i / (n - 1), y, 0, .12, .3, z1, m, .03)
    k = int((z1 - .4) / .32)
    for i in range(k): cyl(x, y - .1, .4 + i * .32, .05, w, mat('#e0b06a', .4, coat=.3), axis='x', seg=16)


def weights(x, y=3.3):
    """A rack of dumbbells and a long bar with fat plates."""
    f = mat('steel_dark', .4, wear=.4)
    for s in (-1, 1): slab([(x + s * .95 - .06, 0), (x + s * .95 + .06, 0), (x + s * .95 + .06, 1.15), (x + s * .95 - .06, 1.15)], y - .3, .6, f, .03)
    for k in range(2):
        box(x, y - .12 + k * .22, .3 + k * .5, 1.8, .4, .07, f, .02)
        for i in range(4):
            cx = x - .66 + i * .44; c = mat(['red', 'yellow', 'teal', 'blue'][(i + k) % 4], .4, coat=.3)
            for s in (-1, 1): cyl(cx, y - .12 + k * .22 + s * .14, .5 + k * .5, .15, .1, c, axis='y', bevel=.03, seg=20)
            cyl(cx, y - .12 + k * .22, .5 + k * .5, .045, .3, 'chrome', axis='y')
    cyl(x, y - .1, 1.32, .035, 2.7, 'chrome', axis='x')
    for s in (-1, 1): cyl(x + s * 1.1, y - .1, 1.32, .38, .1, mat('red', .4, wear=.4), axis='x', bevel=.03); cyl(x + s * 1.22, y - .1, 1.32, .28, .1, mat('yellow', .4, wear=.4), axis='x', bevel=.03)


def horse(x, y=2.9):
    """A vaulting horse."""
    for k in range(3): w = 1.7 - k * .14; box(x, y, .05 + k * .32, w, .85 - k * .1, .3, mat('#c98f4e', .5, wear=.5), .03); box(x, y - .42 + k * .05, .13 + k * .32, .4, .03, .1, 'wood_dark', .02)
    cloth(x, y, 1.0, 1.4, .75, mat('leather', .45, wear=.4, coat=.3), .16, .16)


def medballs(x, y=3.0):
    for dx, dy, r, c in ((0, 0, .3, '#a5623a'), (.52, .1, .26, 'teal'), (.24, .16, .24, 'cream')):
        z = r if c != 'cream' else .62; ball(x + dx, y + dy, z, r, mat(c, .55, wear=.5)); ring(x + dx, y + dy, z, r * .99, .018, 'ink', axis='x')


def bull(x, y, z, r=.55, holes=5, seed=0):
    """A round target."""
    for k, c in enumerate(('red', 'cream', 'red', 'cream', 'yellow')): cyl(x, y - k * .015, z, r * (1 - k * .2), .06, mat(c, .75, wear=.3), axis='y', bevel=.01)
    rnd = random.Random(seed)
    for i in range(holes): a = rnd.uniform(0, 6.3); q = rnd.uniform(.1, .8) * r; cyl(x + math.cos(a) * q, y - .1, z + math.sin(a) * q, .035, .02, 'ink', axis='y', bevel=0)


def sandbags(x, y, n, rows, seed=0):
    """A wall of sandbags."""
    rnd = random.Random(seed)
    for r in range(rows):
        k = n - r % 2
        for i in range(k):
            cx, cy = x + (i - (k - 1) / 2) * .68 + rnd.uniform(-.03, .03), y + rnd.uniform(-.03, .03)
            soft(cloth(cx, cy, r * .24, .86, .62, mat(rnd.choice(['#c9ac78', '#b8965f', '#d8c08c']), .95, wear=.6), .18, .2, rnd.uniform(-6, 6)), .1)
            cyl(cx + .36, cy - .02, r * .24 + .19, .05, .12, 'rust', axis='x', bevel=.02, seg=12)


def range_(x, w, tier):
    """The shooting lane: straw at the back, targets on a rail, sandbags at the line."""
    st = mat('#e0b148', .95, wear=.9)
    n = max(2, round(w / 1.15)); bw = w / n
    for r in range(2):
        for i in range(n):
            cx = x + (i - (n - 1) / 2) * bw; box(cx, 3.7, r * .62, bw - .04, .8, .6, st, .1)
            for s in (-.25, .25): box(cx + s * bw, 3.7, r * .62 - .005, .05, .83, .615, 'rust', .02)
    box(x, 3.4, 3.72, w + .1, .1, .1, 'steel_dark', .02)
    for s in (-1, 1): pipe([(x + s * w * .45, 3.4, 3.75), (x + s * w * .45, 3.4, H)], .04, 'steel_dark')
    m = 2 if w < 3 else 3
    for i in range(m):
        cx = x + (i - (m - 1) / 2) * w / m
        if i == 1 and m == 3 or (m == 2 and i == 1):       # a plywood shape between the bulls
            slab([(cx - .42, 1.75), (cx + .42, 1.75), (cx + .45, 2.5), (cx + .2, 2.68), (cx + .24, 3.0), (cx + .12, 3.2), (cx - .12, 3.2), (cx - .24, 3.0), (cx - .2, 2.68), (cx - .45, 2.5)], 3.4, .06, mat('teal', .7, wear=.6), .02)
            cyl(cx, 3.36, 2.25, .24, .05, 'cream', axis='y'); cyl(cx, 3.33, 2.25, .12, .05, 'red', axis='y')
            for dx, dz in ((.05, 2.33), (-.2, 2.1), (.27, 2.45), (0, 2.95)): cyl(cx + dx, 3.32, dz, .035, .03, 'ink', axis='y', bevel=0)
        else: bull(cx, 3.4, 2.65, .58, 6, i)
        for s in (-.2, .2): pipe([(cx + s, 3.4, 3.15), (cx + s, 3.4, 3.74)], .018, 'steel')
    k = max(3, int(w / .72)); sandbags(x, 2.45, k, 3, round(x))
    light(x, 2.7, 3.9, 34, '#fff0c8', w * .8, size_y=.2, aim=(x, 3.5, 2.2))


def scoreboard(x, z=2.7):
    """Rounds and points in little bulbs."""
    y = DEPTH - .14; box(x, y, z, 1.9, .24, .85, mat('#3a2a3a', .5, wear=.4), .06); g = glow('#ffc04a', 4)
    text('ROUND 3', x, y - .13, z + .5, .27, 'cream')
    for i in range(10): cyl(x - .72 + i * .16, y - .14, z + .22, .05, .05, g if i < 7 else mat('#6d4a3a', .5), axis='y', bevel=.01)
    mark('blink', x + .24, y - .16, z + .22, .06, 'amber')


def bunting(x0, x1, z=3.85, y=2.6):
    n = int((x1 - x0) / .42); pipe([(x0, y, z + .15), ((x0 + x1) / 2, y, z - .15), (x1, y, z + .15)], .015, 'cream', bend=3)
    for i in range(n):
        u = (i + .5) / n; cx = x0 + (x1 - x0) * u; zz = z + .12 - .24 * (1 - abs(2 * u - 1)); slab([(cx - .15, zz), (cx, zz - .3), (cx + .15, zz)], y, .02, mat(['red', 'cream', 'teal', 'yellow'][i % 4], .8), 0)


def bell(x, z=2.6):
    y = DEPTH - .1; box(x, y, z - .1, .5, .1, .7, 'wood_dark', .03); q = dome(x, y - .06, z + .25, .22, mat('brass', .22, .8)); q.rotation_euler.x = math.pi / 2; cyl(x, y - .3, z + .25, .04, .05, 'steel', axis='y')


def trophies(x, z, n=3):
    """Cups, all won against each other."""
    y = DEPTH - .28; b = mat('brass', .2, .75, coat=.4); box(x, y, z, n * .5 + .1, .42, .07, mat('wood', .5, wear=.4), .02); [box(x + s * n * .19, y + .1, z - .18, .07, .26, .2, 'steel_dark', .02) for s in (-1, 1)]
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * .5; k = [1.0, 1.25, .85][i % 3]; box(cx, y, z + .07, .2 * k, .2, .08, 'wood_dark', .02); cyl(cx, y, z + .14, .035, .14 * k, b); cyl(cx, y, z + .14 + .13 * k, .06 * k, .24 * k, b, r2=.15 * k)
        for s in (-1, 1): ring(cx + s * .15 * k, y, z + .14 + .26 * k, .07 * k, .018, b)


def belt_(x, z):
    """The title belt, framed."""
    y = DEPTH - .06; b = mat('brass', .2, .75, coat=.4); box(x, y, z, 1.7, .1, .8, mat('wood_dark', .4, coat=.3), .04); box(x, y - .05, z + .07, 1.56, .03, .66, mat('navy', .8), 0)
    box(x, y - .08, z + .26, 1.4, .04, .26, mat('red', .5), .02); cyl(x, y - .11, z + .39, .28, .05, b, axis='y'); slab([(x + math.sin(k * math.pi / 5) * (.2 if k % 2 == 0 else .09), z + .39 + math.cos(k * math.pi / 5) * (.2 if k % 2 == 0 else .09)) for k in range(10)][::-1], y - .17, .03, mat('cream', .4), .005)
    for s in (-1, 1): cyl(x + s * .46, y - .1, z + .39, .12, .04, b, axis='y')


def speedball(x, z=2.35):
    """A leather teardrop under a wooden drum."""
    y = DEPTH - .5; box(x, DEPTH - .1, z + .3, .3, .16, .9, 'wood_dark', .03); cyl(x, y, z + .95, .46, .12, mat('wood', .45, wear=.4, coat=.3)); pipe([(x, DEPTH - .1, z + .4), (x, y + .1, z + .9)], .04, 'steel_dark')
    cyl(x, y, z + .85, .03, .12, 'steel'); ball(x, y, z + .5, .2, mat('#8a4a2c', .35, coat=.5), sz=1.25); cyl(x, y, z + .66, .1, .22, mat('#8a4a2c', .35, coat=.5), r2=.03)


def plate(s, x, z, w, h=.72):
    y = DEPTH - .06; box(x, y, z, w, .08, h, 'wood_dark', .03); text(s, x, y - .07, z + h - .3, .25, 'cream', .01)


def cooler(x, y=3.5):
    """Water, and a stack of paper cups."""
    box(x, y, 0, .55, .55, 1.15, mat('cream', .4, wear=.4), .06); cyl(x, y, 1.15, .22, .12, mat('sky', .3)); cyl(x, y, 1.25, .25, .6, liquid('sky', .35), bevel=.06); cyl(x, y, 1.22, .27, .68, glass('#d6f0f4', .2), bevel=.06); cyl(x - .1, y - .3, .8, .04, .1, 'red', axis='y'); cyl(x + .1, y - .3, .8, .04, .1, 'blue', axis='y'); mark('bubble', x, y - .25, 1.3, .3, 'sky')


def build(bays, tier):
    W, t = shell(bays, THEME, tier)
    plan = {1: ['small'], 2: ['ring', 'bagrange'], 3: ['ring', 'gym', 'range'], 4: ['ring', 'gym', 'climb', 'range']}[bays]
    box(W / 2, 1.75, 0, W - .6, .07, .014, mat('cream', .8, wear=.7), 0)
    for b, what in enumerate(plan):
        o = b * BAY; lamp = True
        if what == 'small':
            bag(1.95, 2.6); range_(4.25, 2.3, tier); gloves(1.05, DEPTH - .2, 2.75, 'teal'); box(1.95, 2.8, 0, 1.7, 1.3, .16, mat('blue', .6, wear=.5), .07); box(1.95, 2.14, .05, 1.5, .03, .05, 'cream', .01)
            front(ball, 5.72, .25, .24, .24, mat('teal', .55, wear=.5)); front(ring, 5.72, .25, .24, .238, .02, 'cream', axis='x')
            post(1.35, 'work'); post(3.05, 'hammer', flip=True); post(4.7, 'work')
            if tier > 1: wallbars(1.95, 1.7)
        elif what == 'ring':
            boxring(o + 3.1, tier); scoreboard(o + 1.55 if bays > 1 else 3); bell(o + 5.15, 2.95)
            if tier > 1: trophies(o + 4.05, 3.0)
            post(o + 1.35, 'work'); post(o + 3.2, 'talk', flip=True); post(o + 4.85, 'hammer', flip=True)
        elif what == 'bagrange':
            wallbars(o + 1.25, 1.7); bag(o + 1.35, 2.6); range_(o + 4.2, 2.9, tier)
            post(o + 1.95, 'hammer', flip=True); post(o + 3.5, 'work'); post(o + 5.0, 'read')
        elif what == 'gym':
            wallbars(o + 4.9, 1.9); weights(o + 2.0); bag(o + 4.0, 2.6); medballs(o + 5.2, 3.2); speedball(o + .8)
            belt_(o + 2.35, 2.65) if tier == 3 else plate('DRILL', o + 2.3, 2.75, 1.5, .55) if bays == 3 else trophies(o + 2.3, 2.6)
            post(o + 1.4, 'tend'); post(o + 3.2, 'work'); post(o + 4.9, 'hammer', flip=True)
        elif what == 'climb':
            wallbars(o + 1.7, 2.1); climbing(o + 2.0, 2.8); horse(o + 4.3, 3.2); cooler(o + 5.65); box(o + 4.4, DEPTH - .06, 2.5, 1.6, .08, .85, 'wood_dark', .03); text('DRILL', o + 4.4, DEPTH - .13, 2.75, .46, 'cream')
            post(o + 1.45, 'tend'); post(o + 3.2, 'idle'); post(o + 4.95, 'talk', flip=True)
        else:
            range_(o + 3.55, 3.9, tier); plate('BREATHE\nOUT', o + .85, 2.65, 1.2); box(o + .85, 3.3, 0, .8, .7, .6, mat('olive', .5, wear=.5), .05); box(o + .85, 3.3, .6, .7, .6, .35, mat('#8a5a34', .5, wear=.5), .04)
            post(o + 1.45, 'work'); post(o + 3.2, 'work'); post(o + 4.95, 'read', flip=True)
        if tier == 1:
            for x, z, w, h, a in ((o + 3.0, 1.75, .6, .42, 4), (o + 3.05, 3.5, .5, .38, -6)): box(x, DEPTH - .02, z, w, .05, h, mat('#b98a5a', .8, wear=.9), .02, tilt=a)
        else: box(o + 3.2, DEPTH - .1, 1.47, BAY - .4, .05, .08, mat('yellow', .5, wear=WEAR[tier]), .01)
        if tier == 3: bunting(o + .5, o + 5.9)
        bell_lamp(o + 1.9, 1.9, .62, color='#ffdc9a', power=52, shade='teal', r=.4); bell_lamp(o + 4.5, 1.9, .62, color='#ffdc9a', power=52, shade='teal', r=.4)
