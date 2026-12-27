"""munitions: a loading press, brass on a belt, and powder kept behind a blast screen."""
from props import *

THEME = dict(THEMES['production'], wall='#bcae84', dado='#5d6a45', trim='#3a3a2c', floor='#7c7568', ceil='#5f5a48')


def brass(): return mat('brass', .26, .7, coat=.3)


def stripes(x0, x1, z0, z1, y, n):
    """Warning stripes on a plate."""
    box((x0 + x1) / 2, y + .03, z0, x1 - x0, .05, z1 - z0, mat('yellow', .5, wear=.5), .01)
    k = (x1 - x0) / n
    for i in range(n): slab([(x0 + i * k, z0), (x0 + (i + .5) * k, z0), (x0 + (i + 1) * k, z1), (x0 + (i + .5) * k, z1)], y - .005, .02, 'ink', 0)


def round_(x, y, z, r=.11, h=.42, tip='copper'):
    """One round standing on its base."""
    cyl(x, y, z, r * 1.14, .05, brass(), bevel=.015, seg=24); cyl(x, y, z + .05, r, h, brass(), bevel=.01, seg=24)
    if tip: dome(x, y, z + h + .04, r * .86, mat(tip, .3, .4), 2.1)


def belt(x0, x1, y=2.55, z=.92, tips=('copper',), gap=.42, r=.115):
    """A slat belt on legs with finished rounds riding along it."""
    m = mat('#4f7350', .4, wear=.5); w = x1 - x0; x = (x0 + x1) / 2
    box(x, y, z - .24, w, .74, .2, m, .05); box(x, y - .38, z - .15, w, .04, .05, 'yellow', .01); box(x, y, z - .05, w, .58, .06, 'rubber', .02)
    for s in (x0, x1): cyl(s, y, z - .13, .14, .66, 'steel', axis='y')
    n = max(2, round(w / 1.7))
    for i in range(n):
        lx = x0 + .3 + (w - .6) * i / (n - 1)
        box(lx, y, 0, .13, .5, z - .24, 'steel_dark', .03); box(lx, y, 0, .34, .7, .07, 'steel_dark', .02)
    n = int(w / gap)
    for i in range(n): round_(x0 + gap * (i + .5), y - .06, z + .01, r, .4, tips[i % len(tips)])


def press(x, tier, y=3.15, paint='#4f7350', wheel_side=1):
    """The hero: a two-post press with a red flywheel, setting the tip on a big round."""
    wr = {1: .8, 2: .45, 3: .25}[tier]; g = mat(paint, .35, .1, wear=wr, coat=.4); hi = mat(mixc(paint, '#ffffff', .18), .35, .1, wear=wr, coat=.4); red = mat('red', .3, wear=wr * .5, coat=.5)
    box(x, y, 0, 2.5, 1.6, .22, 'steel_dark', .05); box(x, y, .22, 2.15, 1.4, .72, g, .12); box(x, y - .69, .36, 1.5, .06, .42, hi, .05)
    stripes(x - .7, x + .7, .44, .7, y - .75, 5)
    for s in (-1, 1): cyl(x + s * .82, y, .9, .17, 1.75, mat('chrome', .2, .8)); cyl(x + s * .82, y, .92, .25, .16, brass()); cyl(x + s * .82, y, 2.42, .25, .16, brass())
    box(x, y, 2.55, 2.5, 1.45, .92, g, .2); box(x, y - .72, 2.72, 1.05, .06, .56, hi, .06); gauge(x - .24, y - .76, 3.0, .2, -40); gauge(x + .24, y - .76, 3.0, .2, 50)
    cyl(x, y - .1, 2.08, .3, .52, mat('chrome', .2, .8)); cyl(x, y - .1, 1.86, .42, .24, brass(), r2=.36)
    cyl(x, y - .1, .93, .52, .1, mat('steel', .3, .5)); cyl(x, y - .1, 1.02, .4, .08, brass()); round_(x, y - .1, 1.08, .2, .42)
    fx, fy, fz = x + wheel_side * 1.22, y - .92, 2.85
    cyl(fx, fy + .3, fz, .13, .7, 'steel', axis='y'); ring(fx, fy, fz, .62, .1, red); cyl(fx, fy, fz, .19, .22, brass(), axis='y')
    for k in range(4):
        a = k * math.pi / 4 + .3; pipe([(fx - math.cos(a) * .6, fy, fz - math.sin(a) * .6), (fx + math.cos(a) * .6, fy, fz + math.sin(a) * .6)], .045, red)
    cyl(x - .5 * wheel_side, y, 3.45, .16, .55, brass(), r2=.5); cyl(x - .5 * wheel_side, y, 3.96, .52, .05, brass())
    lx = x - wheel_side * 1.18; cyl(lx, y - .5, 1.05, .14, .2, 'steel_dark', axis='y'); pipe([(lx, y - .62, 1.05), (lx - wheel_side * .22, y - .75, 1.85)], .045, 'chrome'); ball(lx - wheel_side * .22, y - .75, 1.92, .12, mat('red', .25, coat=.6))
    if tier == 1: box(x + .75, y - .74, 2.62, .34, .03, .3, mat('steel', .5, .3, wear=.6), .02, tilt=8)      # a riveted patch
    if tier == 3:
        for s in (-1, 1): box(x + s * .72, y - .74, 2.95, .1, .05, .1, glow('mint' if s > 0 else 'amber', 4), .02); mark('blink', x + s * .72, y - .77, 3.0, .06, 'mint' if s > 0 else 'amber')
    light(x, y - 1.3, 1.75, 16, '#ffcf80', .3, 'POINT'); mark('steam', x, y - .3, 1.7, .3)


def keg(x, y, z, r=.37, band='red'):
    """A powder keg lying on its side, head to the glass."""
    w = mat('wood', .55, wear=.6)
    cyl(x, y, z, r, .95, w, axis='y', bevel=.06)
    for dy in (-.4, 0): cyl(x, y + dy, z, r + .03, .09, mat(band, .4, wear=.3), axis='y', bevel=.02)
    cyl(x, y - .485, z, r * .78, .03, mat('wood_dark', .6, wear=.5), axis='y'); cyl(x + r * .1, y - .52, z - r * .1, .08, .06, brass(), axis='y')
    slab([(x - .13, z + .12), (x, z - .01), (x + .13, z + .12), (x, z + .25)], y - .52, .02, 'yellow', 0)


def powder(x, tier, cols=3):
    """Kegs on a rack, and the blast screen that stands between them and the bench."""
    w = cols * .92 + .16
    for s in (-1, 1): box(x + s * w / 2, 3.35, 0, .12, .9, 3.0, 'steel_dark', .03)
    for i in range(3):
        box(x, 3.35, .2 + i * .95, w, .9, .08, 'steel_dark', .02)
        for c in range(cols):
            if tier == 1 and (i, c) == (2, cols - 1): cyl(x + w / 2 - .5, 3.3, 2.18, .3, .5, mat('red', .35, wear=.5)); cyl(x + w / 2 - .5, 3.3, 2.68, .25, .02, 'soil'); continue
            keg(x + (c - (cols - 1) / 2) * .92, 3.35, .7 + i * .95, .4, ['red', 'red', 'amber'][(i + c) % 3])
    sw = w + .2; y = 2.4
    f = mat('steel_blue', .4, .2, wear=.6)
    box(x, y, .06, sw, .16, .78, f, .04); stripes(x - sw / 2 + .12, x + sw / 2 - .12, .22, .54, y - .13, cols * 2 + 1)
    box(x, y, 1.62, sw, .16, .13, f, .04)
    for s in (-1, 0, 1): box(x + s * (sw / 2 - .07), y, .8, .13, .16, .9, f, .03)
    for s in (-1, 1): box(x + s * sw * .4, y, 0, .3, .8, .09, 'steel_dark', .03)
    box(x, y, .82, sw - .2, .03, .82, glass('#dff0e4', .1), 0)
    for s in (-1, 1): slab([(x + s * sw / 4 - .2, .9), (x + s * sw / 4 - .1, .9), (x + s * sw / 4 + .2, 1.55), (x + s * sw / 4 + .1, 1.55)], y - .04, .01, glass('#ffffff', .45), 0)
    light(x, 2.62, 1.5, 14, '#ffd9a0', sw * .8, size_y=.2, aim=(x, 3.4, 1.0))


def hoist(x0, x1, x):
    """A rail along the ceiling and one very big round hanging from it."""
    a = mat('amber', .4, wear=.4)
    box((x0 + x1) / 2, 2.9, 3.98, x1 - x0, .12, .2, a, .03); box((x0 + x1) / 2, 2.9, 3.94, x1 - x0, .28, .05, a, .02)
    box(x, 2.9, 3.68, .42, .34, .26, mat('steel_dark', .4, wear=.3), .05); ring(x, 2.9, 3.58, .1, .035, 'steel')
    cyl(x, 2.9, 2.42, .27, .06, brass()); cyl(x, 2.9, 2.48, .235, .58, brass()); dome(x, 2.9, 3.05, .215, mat('red', .3, coat=.4), 1.7)
    for z in (2.62, 2.92): cyl(x, 2.9, z, .26, .05, 'leather')
    for s in (-1, 1): pipe([(x + s * .26, 2.9, 2.64), (x + s * .24, 2.9, 3.2), (x, 2.9, 3.55)], .022, 'ink')


def filler(x, tier, y=3.1):
    """A turntable of rounds under a glass hopper of powder."""
    p = mat('red', .35, .1, wear={1: .7, 2: .4, 3: .25}[tier], coat=.4)
    cyl(x, y, 0, 1.0, .25, 'steel_dark'); cyl(x, y, .22, .75, .75, p, bevel=.1); cyl(x, y, .95, 1.12, .14, mat('steel', .3, .5)); cyl(x, y, .9, 1.15, .07, brass())
    for k in range(12):
        a = k * math.pi / 6 + .2; round_(x + math.cos(a) * .92, y + math.sin(a) * .8, 1.09, .11, .36)
    cyl(x, y, 1.05, .16, 1.0, mat('chrome', .2, .8)); cyl(x, y, 1.85, .7, .12, p, bevel=.04)
    for k in range(6):
        a = k * math.pi / 3 + .5; cyl(x + math.cos(a) * .55, y + math.sin(a) * .5, 1.6, .035, .3, brass(), r2=.08)
    cyl(x, y, 1.95, .28, .4, brass(), r2=.62)
    cyl(x, y, 2.35, .56, .55, liquid('#e8a03c', .5)); cyl(x, y, 2.33, .62, 1.15, glass('#e8f4ee', .16)); cyl(x, y, 3.45, .68, .12, brass()); cyl(x, y, 2.3, .66, .08, brass())
    dome(x, y, 3.55, .5, p, .5)
    pipe([(x, y, 3.7), (x, y, H)], .14, mat('steel', .3, .5)); box(x, y - .78, .4, .5, .06, .34, 'cream', .04); gauge(x, y - .82, .57, .13, 20)


def tumbler(x, tier, y=3.05):
    """An open copper drum, tipped to the glass, rolling cases until they shine."""
    p = mat('amber', .4, wear={1: .7, 2: .4, 3: .25}[tier], coat=.3); c = mat('copper', .3, .6, wear=.4); z = 2.2
    box(x, y, 0, 2.6, 1.5, .2, 'steel_dark')
    for s in (-1, 1): slab([(x + s * 1.22 - .25, .2), (x + s * 1.22 + .25, .2), (x + s * 1.22 + .14, z + .3), (x + s * 1.22 - .14, z + .3)], y - .2, .5, p, .06); cyl(x + s * 1.22, y - .32, z, .24, .3, brass(), axis='y')
    A = math.radians(74); fy, fz = -math.sin(A), math.cos(A)          # where the mouth looks
    def disc(r, d, h, m): q = cyl(x, y + fy * d, z + fz * d, r, h, m, axis='y', bevel=.03); q.rotation_euler.x = A; return q
    disc(1.0, -.2, 1.1, c); disc(.62, .36, .05, 'ink')
    for r, d, k, m in ((1.0, .32, .08, brass()), (.64, .38, .09, brass()), (1.02, -.1, .05, brass())): q = ring(x, y + fy * d, z + fz * d, r, k, m); q.rotation_euler.x = A
    rnd = random.Random(5)
    for k in range(11):
        u = (k - 5) * .1; q = cyl(x + u, y + fy * .44, z - .42 + abs(u) * .5 + (k % 3) * .12, .085, .36, brass(), seg=20); q.rotation_euler = (rnd.uniform(-.6, .4), rnd.uniform(-1.3, 1.3), 0)
    light(x, y - 1.5, z + .3, 9, '#ffd080', .2, 'POINT'); mark('spark', x, y - .8, z - .1, .3)
    box(x, y - .55, .2, 1.7, .7, .5, mat('wood', .6, wear=.6), .04)
    for k in range(13):
        q = cyl(x - .72 + k * .12, y - .6 + (k % 3) * .1, .62, .08, .34, brass(), seg=20); q.rotation_euler = (rnd.uniform(-.5, .5), rnd.uniform(-1.4, 1.4), 0)


def ammo_crate(x, y, z=0, w=1.0, d=.7, h=.5, m='olive', band='red', open_=False):
    c = mat(m, .6, wear=.6)
    box(x, y, z, w, d, h, c, .04)
    for s in (-.32, .32): box(x + s * w, y, z - .005, .12, d + .06, h + .03, mat(band, .45, wear=.4), .02)
    box(x, y - d / 2 - .02, z + h * .4, .22, .05, .08, 'brass', .02)
    if open_:
        box(x, y, z + h - .02, w - .12, d - .12, .03, 'soil', 0)
        for i in range(4):
            for j in range(2): round_(x - w * .33 + i * w * .22, y - .14 + j * .26, z + h - .16, .08, .2)
    else: box(x, y, z + h - .1, w + .05, d + .05, .12, mat(mixc(m, '#ffffff', .12), .6, wear=.5), .03)


def buckets(x, z=2.75, n=3):
    """Red sand buckets on hooks."""
    box(x, DEPTH - .1, z + .5, n * .5, .1, .12, 'wood_dark', .02)
    for i in range(n):
        bx = x + (i - (n - 1) / 2) * .5
        cyl(bx, DEPTH - .32, z, .15, .32, mat('red', .35, wear=.4, coat=.3), r2=.2); cyl(bx, DEPTH - .32, z + .31, .18, .02, 'amber'); ring(bx, DEPTH - .32, z + .34, .19, .018, 'steel', axis='y')


def wall_shelf(x, z, w, y=DEPTH - .3, seed=0, tins=False):
    """A plank with rounds, or tins of primers, lined up along it."""
    rnd = random.Random(seed); box(x, y, z, w, .5, .08, mat('wood', .6, wear=.6), .02)
    for s in (-1, 1): box(x + s * w * .38, y + .1, z - .2, .07, .3, .22, 'steel_dark', .02)
    px = x - w / 2 + .16
    while px < x + w / 2 - .1:
        if tins: s = rnd.choice([.13, .16]); cyl(px, y, z + .08, s, rnd.choice([.28, .36, .22]), mat(rnd.choice(['red', 'cream', 'teal', 'amber', 'olive']), .4, wear=.3)); px += s * 2 + .07
        else: s = [.08, .1, .13][min(2, int((px - x + w / 2) / w * 3))]; round_(px, y, z + .08, s, s * 3.2, rnd.choice(['copper', 'copper', 'steel', 'red'])); px += s * 2 + .1


def poster(x, z, kind=0, w=.62, h=.82, tilt=2):
    """A printed warning: a round, or a match struck out."""
    y = DEPTH - .06
    box(x, y, z, w, .03, h, mat(['cream', '#e9cf8c'][kind % 2], .8, wear=.4), 0, tilt=tilt); box(x, y - .02, z + .06, w - .12, .02, .16, mat(['red', 'teal'][kind % 2], .7), 0, tilt=tilt)
    if kind % 2: round_(x, y - .1, z + .28, .09, .24)
    else: pipe([(x - .13, y - .04, z + .34), (x + .06, y - .04, z + .56)], .028, 'wood'); ball(x + .08, y - .05, z + .6, .06, 'orange', sz=1.5); ring(x, y - .06, z + .5, .2, .03, 'red')


def cabinet(x, z=2.45, w=.95, h=1.1):
    """A lit cabinet of primers and powders in jars."""
    y = DEPTH - .2; f = mat('wood', .5, wear=.5)
    box(x, y, z, w, .36, h, f, .05); box(x, y - .17, z + .08, w - .16, .04, h - .16, glow('#ffc968', 1.1), .02)
    rnd = random.Random(round(x * 3))
    for k in (0, 1):
        zz = z + .1 + k * (h - .16) / 2; box(x, y - .26, zz - .03, w - .14, .2, .05, 'wood_dark', .01)
        for i in range(3): cyl(x + (i - 1) * .25, y - .27, zz + .02, .085, .24, mat(rnd.choice(['red', 'teal', 'copper', 'cream']), .3, coat=.4)); cyl(x + (i - 1) * .25, y - .27, zz + .26, .06, .05, brass(), bevel=.01)
    light(x, y - .6, z + h * .6, 5, '#ffc060', .3, 'POINT')


def show_round(x, y=3.5, z=0):
    """The first one off the line, polished and kept on a plinth."""
    box(x, y, z, .8, .7, .3, mat('wood_dark', .4), .05); box(x, y - .36, z + .08, .4, .03, .14, brass(), .01)
    round_(x, y, z + .3, .27, 1.15, 'red'); cyl(x, y, z + 1.0, .285, .1, 'teal', bevel=.02); cyl(x, y - .29, z + 1.05, .11, .04, 'cream', axis='y'); cyl(x, y - .32, z + 1.05, .06, .03, brass(), axis='y')


def dressing(o, b, bays, tier, what):
    """What each step of repair adds."""
    if tier == 1:
        for x, z, w, h, r in ((o + 5.0, 1.75, .7, .5, 4), (o + 2.7, 3.35, .6, .42, -5)): box(x, DEPTH - .02, z, w, .05, h, mat('steel', .6, .3, wear=.9), .02, tilt=r)
    else:
        for x0, x1 in ((o + .7, o + 5.7),): box((x0 + x1) / 2, 1.62, 0, x1 - x0, .09, .014, mat('yellow', .6, wear=.6), 0)
        pipe([(o, DEPTH - .22, 3.72), (o + BAY, DEPTH - .22, 3.72)], .05, mat('copper', .3, .6))
        cage_lamp(o + {'press': 3.62, 'fill': 4.35, 'tumble': 1.75, 'powder': 2.3}[what], 3.3, power=18)
    if tier == 3:
        bell_lamp(o + {'press': 4.75, 'fill': 5.4, 'tumble': 5.4, 'powder': 5.4}[what], 2.3, .62, power=26, shade='red', r=.32)


def build(bays, tier):
    W, t = shell(bays, THEME, tier)
    plan = {1: ['press'], 2: ['press', 'powder'], 3: ['press', 'fill', 'powder'], 4: ['press', 'fill', 'tumble', 'powder']}[bays]
    pipe([(0, DEPTH - .3, 4.06), (W, DEPTH - .3, 4.06)], .07, mat('red', .35, wear=.4))
    for i in range(bays * 2): cyl(W * (i + .5) / bays / 2, DEPTH - .3, 3.88, .09, .14, brass(), r2=.04)
    for b, what in enumerate(plan):
        o = b * BAY
        if what == 'press':
            press(o + 2.05, tier)
            wall_shelf(o + 4.75, 2.62, 1.75, seed=2); wall_shelf(o + 4.75, 3.32, 1.75, seed=5, tins=True)
            belt(o + 3.4, o + 5.6 if bays == 1 else W - BAY + 1.0 if bays == 2 else o + BAY + 1.9)
            ammo_crate(o + 4.5, 3.55, 0, 1.3, .7, .55, 'olive', 'red')
            if tier == 3 and bays > 1: show_round(o + .72, 3.7)
            if bays == 1: front(ammo_crate, 5.55, .22, 0, .85, .45, .45)
            post(o + 1.3, 'work'); post(o + 3.05, 'hammer', flip=True); post(o + 4.85, 'work')
        elif what == 'fill':
            filler(o + 3.2, tier); belt(o + 4.5, o + BAY + (1.4 if bays == 3 else 1.6), tips=('copper', 'copper', 'red'))
            (poster if tier == 1 else lambda x, z, k: cabinet(x, z))(o + .95, 2.55, 1); buckets(o + 5.25, 2.75, 3)
            post(o + 1.6, 'tend'); post(o + 3.4, 'read'); post(o + 5.0, 'work', flip=True)
        elif what == 'tumble':
            tumbler(o + 3.2, tier); wall_shelf(o + 5.4, 2.7, 1.3, seed=8); wall_shelf(o + 5.4, 3.35, 1.3, seed=3, tins=True); poster(o + 1.0, 2.6, 0)
            post(o + 1.45, 'work'); post(o + 3.4, 'tend'); post(o + 5.2, 'carry')
        else:
            powder(o + 4.05, tier); hoist(o + .2, o + 2.5, o + 1.55)
            poster(o + .55, 2.5, 0) if bays == 2 else cabinet(o + .62)
            ammo_crate(o + 1.55, 3.4, 0, 1.3, .8, .55, 'olive', 'red'); ammo_crate(o + 1.5, 3.4, .56, 1.2, .8, .5, 'olive', 'yellow', open_=True)
            post(o + 1.5, 'carry'); post(o + 3.3, 'read'); post(o + 5.1, 'work', flip=True)
        dressing(o, b, bays, tier, what)
        tube_lamp(o + 3.2, 1.7, 2.4, color='#ffd08a', power=85)
