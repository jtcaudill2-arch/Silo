"""sheriffs_office: a big desk under a lamp, and a board of faces joined up with red string."""
from props import *

THEME = dict(THEMES['security'], wall='#7599cc', dado='#8a5632', trim='#4a2c1e', floor='#8f5c36', plan='boards', ceil='#5a5560')
WEAR = {1: .85, 2: .5, 3: .25}
SKIN = ('#e8b48a', '#8a5636', '#c98a5c', '#f0c8a4')


def wood(tier, c='wood'): return mat(c, .42, wear=WEAR[tier], coat=.35)


def star(x, y, z, r, m='brass', t=.06, n=5):
    """A badge."""
    pts = [(x + math.sin(k * math.pi / n) * r * (1 if k % 2 == 0 else .48), z + math.cos(k * math.pi / n) * r * (1 if k % 2 == 0 else .48)) for k in range(2 * n)]
    slab(pts[::-1], y, t, mat(m, .22, .75, coat=.4), .015)
    for k in range(n): a = k * 2 * math.pi / n; ball(x + math.sin(a) * r, y + t / 2, z + math.cos(a) * r, r * .13, mat(m, .22, .75))


def face(x, y, z, k, s=1.0, tilt=0, crossed=False):
    """A pinned picture of somebody."""
    skin = SKIN[k % 4]; hair = ['#3a2a30', '#8c4f2c', '#c9c2b8', '#d8923c', '#2b1a24'][k % 5]; bg = ['mint', 'amber', 'sky', 'cream'][k % 4]
    box(x, y, z, .42 * s, .02, .52 * s, mat('paper', .8), .005, tilt=tilt); box(x, y - .015, z + .1 * s, .35 * s, .015, .38 * s, mat(bg, .8), 0, tilt=tilt)
    slab([(x - .13 * s, z + .1 * s), (x + .13 * s, z + .1 * s), (x + .1 * s, z + .2 * s), (x - .1 * s, z + .2 * s)], y - .035, .015, mat(['red', 'teal', 'plum', 'olive'][(k * 3) % 4], .8), .005)
    cyl(x, y - .035, z + .31 * s, .1 * s, .02, mat(hair, .8), axis='y', bevel=0, seg=24); cyl(x, y - .045, z + .28 * s, .085 * s, .02, mat(skin, .8), axis='y', bevel=0, seg=24)
    for q in (-1, 1): cyl(x + q * .032 * s, y - .06, z + .285 * s, .013 * s, .01, 'ink', axis='y', bevel=0, seg=10)
    if crossed:
        for q in (-1, 1): pipe([(x - .15 * s, y - .06, z + (.28 - q * .15) * s), (x + .15 * s, y - .06, z + (.28 + q * .15) * s)], .014, 'red')
    ball(x, y - .05, z + .49 * s, .032, mat('red', .3, coat=.6))


def board(x, z, w, h, tier, faces, seed=1):
    """The hero: the case, laid out on cork."""
    y = DEPTH - .1; rnd = random.Random(seed)
    box(x, y, z, w, .1, h, wood(tier, 'wood_dark'), .04); box(x, y - .04, z + .08, w - .16, .06, h - .16, mat('#d39a58', .95, wear=.6), .01)
    cols = max(2, round((w - .3) / .72)); rows = max(1, round((h - .2) / .72)); spots = []
    for r in range(rows):
        for c in range(cols):
            spots.append((x + (c - (cols - 1) / 2) * (w - .3) / cols + rnd.uniform(-.05, .05), z + h - .72 - r * .7 + rnd.uniform(-.04, .04)))
    rnd.shuffle(spots); pins = []
    for i, (px, pz) in enumerate(spots):
        t = rnd.uniform(-7, 7)
        if i < faces: face(px, y - .08, pz, i, 1.12 if i else 1.25, t, i == 2); pins.append((px, y - .15, pz + .55))
        elif i % 3 == 0: box(px, y - .08, pz + .1, .4, .02, .3, mat('#f2d36a', .8), .005, tilt=t); [box(px, y - .1, pz + .2 + k * .06, .28 - k * .06, .01, .018, 'ink', 0, tilt=t) for k in range(3)]; pins.append((px, y - .15, pz + .36))
        else: box(px, y - .08, pz, .38, .02, .48, mat('paper', .8), .005, tilt=t); box(px, y - .1, pz + .36, .28, .01, .05, 'red', 0, tilt=t); [box(px, y - .1, pz + .1 + k * .07, .28 - (k == 0) * .1, .01, .016, '#7a6a60', 0, tilt=t) for k in range(3)]; ball(px, y - .12, pz + .44, .03, 'blue')
    for i in range(1, len(pins)): pipe([pins[0] if i % 2 else pins[i - 1], pins[i]], .014, mat('red', .6))
    if pins: ring(pins[0][0], y - .14, pins[0][2] - .22, .33, .02, 'red')


def picture_lamp(x, z, w=.8, power=7):
    """A brass bar lamp leaning over whatever hangs under it."""
    y = DEPTH - .75; pipe([(x, DEPTH, z), (x, y + .1, z + .12), (x, y, z)], .025, 'brass'); q = cyl(x, y, z, .1, w, mat('brass', .25, .7), axis='x'); cyl(x, y - .02, z - .06, .06, w - .12, glow('#ffd58a', 9), axis='x')
    light(x, y - .5, z - .12, power, '#ffdca8', w, size_y=.15, aim=(x, DEPTH, z - 1.2)); mark('lamp', x, y, z - .05, w / 2, '#ffd58a')


def typewriter(x, y, z, m='#2f4a5c'):
    p = mat(m, .35, coat=.4, wear=.3)
    box(x, y, z, .62, .5, .14, p, .05); box(x, y + .1, z + .1, .56, .28, .2, p, .07); cyl(x, y + .12, z + .33, .07, .74, 'rubber', axis='x'); box(x, y + .17, z + .32, .46, .03, .42, mat('paper', .8), .01)
    for k in range(3): box(x, y + .15, z + .5 + k * .07, .3 - k * .05, .01, .015, 'ink', 0)
    for r in range(2):
        for i in range(6): cyl(x - .22 + i * .088, y - .14 - r * .08, z + .15 - r * .03, .03, .03, 'cream', bevel=.008, seg=12)
    for s in (-1, 1): cyl(x + s * .4, y + .12, z + .33, .06, .06, 'brass', axis='x')


def desk_lamp(x, y, z, c='green'):
    """The green glass lamp every office has one of."""
    cyl(x, y, z, .17, .05, 'brass'); cyl(x, y, z + .04, .025, .42, 'brass'); q = cyl(x, y, z + .52, .17, .5, glow('#4fae62', 1.3, dark='#2c6a44'), axis='x', bevel=.06); q.scale = (1, .85, 1)
    cyl(x, y - .02, z + .4, .08, .4, glow('#ffe09a', 8), axis='x'); light(x, y - .2, z + .42, 11, '#ffd07a', .3, 'POINT'); mark('lamp', x, y, z + .42, .35, '#ffd58a')


def phone(x, y, z):
    r = mat('red', .3, coat=.6); box(x, y, z, .34, .3, .14, r, .06); cyl(x, y - .08, z + .15, .09, .04, 'cream'); cyl(x, y + .04, z + .24, .04, .4, r, axis='x')
    for s in (-1, 1): ball(x + s * .19, y + .04, z + .21, .075, r)


def desk(x, tier, y=2.6, w=2.9, badge=True):
    """A desk big enough to hide behind."""
    d = wood(tier); k = wood(tier, 'wood_dark'); h = 1.05
    box(x, y, h - .12, w, 1.1, .13, d, .04)
    for s in (-1, 1): box(x + s * (w / 2 - .45), y, 0, .8, .95, h - .12, k, .04); [box(x + s * (w / 2 - .45), y - .49, .12 + i * .27, .64, .04, .23, d, .02) or box(x + s * (w / 2 - .45), y - .53, .22 + i * .27, .2, .04, .04, 'brass', .01) for i in range(3)]
    box(x, y - .1, .12, w - 1.5, .06, h - .3, d, .02)
    if badge: star(x, y - .19, .52, .24)
    typewriter(x + .25, y - .05, h + .01); desk_lamp(x - w * .33, y + .05, h + .01); phone(x + w * .36, y - .1, h + .01)
    for i, c in enumerate(('cream', '#e0c080', 'cream', 'mint')): box(x - .42, y - .15, h + .01 + i * .045, .42, .5, .04, mat(c, .8), .01, rot=(i * 13) % 17 - 8)
    cyl(x - .72, y - .34, h + .01, .075, .15, mat('blue', .3, coat=.5), seg=20); ring(x - .82, y - .34, h + .08, .045, .015, mat('blue', .3, coat=.5)); mark('steam', x - .72, y - .34, h + .2, .1)


def cabinets(x, n, tier, y=3.65, h=2.1, cols=('#3f5f8f',), top=True):
    """Filing cabinets, one drawer never quite shut."""
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * .84; c = cols[i % len(cols)]; box(cx, y, 0, .8, .8, h, mat(c, .4, .1, wear=WEAR[tier], coat=.2), .04)
        for r in range(4):
            out = .22 if (r, i % 2) == (2, 0) else 0; z = .08 + r * (h - .1) / 4
            box(cx, y - .42 - out / 2, z, .7, .06 + out, (h - .1) / 4 - .06, mat(mixc(c, '#ffffff', .14), .4, .1, wear=WEAR[tier] * .6), .03); box(cx, y - .47 - out, z + .24, .24, .04, .07, 'brass', .02); box(cx, y - .46 - out, z + .35, .22, .02, .08, 'paper', .005)
            if out: [box(cx - .22 + k * .11, y - .45, z + .3, .06, .1, .26, mat(['cream', 'amber', 'red', 'cream', 'mint'][k], .8), .01) for k in range(5)]
        if top and i % 2 == 0: box(cx, y, h, .6, .5, .3, mat('#c79a62', .85, wear=.6), .03); box(cx, y - .26, h + .08, .3, .02, .14, 'paper', .005)
        elif top: potplant(cx, y - .05, h, 1.15, 'rust', seed=3)


def gunrack(x, z=2.3, n=2, w=2.0):
    """Two long guns on pegs, a chain through the guards."""
    y = DEPTH - .16; box(x, y + .06, z, w, .08, .32 + n * .42, mat('wood_dark', .5, wear=.4), .03)
    st = mat('#39424c', .32, .4); wd = mat('#b06a34', .4, coat=.4)
    for i in range(n):
        q = z + .32 + i * .42; k = 1 if i % 2 == 0 else -1
        pts = [(-.82, -.2), (-.82, .08), (-.25, .08), (-.22, -.05), (-.5, -.1)]; slab([(x + a * k, q + b) for a, b in (pts if k > 0 else pts[::-1])], y - .16, .12, wd, .04)
        box(x + k * -.05, y - .1, q - .05, .5, .13, .15, st, .03); cyl(x + k * .5, y - .1, q + .04, .04, .85, st, axis='x'); box(x + k * .42, y - .1, q - .05, .42, .14, .1, wd, .03)
        for s in (-.55, .6): box(x + s * k, y - .1, q - .16, .07, .22, .08, 'brass', .02)


def hatstand(x, y=3.4, coat_=True):
    """A stand with a wide hat and a long navy coat."""
    k = mat('wood_dark', .4, wear=.4, coat=.3); cyl(x, y, 0, .07, 2.75, k); ball(x, y, 2.8, .1, k)
    for a in range(3): t = a * 2.1 + .4; pipe([(x, y, .3), (x + math.cos(t) * .38, y + math.sin(t) * .3, .03)], .05, k)
    for s in (-1, 1): pipe([(x, y, 2.35), (x + s * .24, y - .08, 2.35), (x + s * .32, y - .1, 2.6)], .04, k)
    h = mat('#c08a4e', .8, wear=.2); cyl(x, y, 2.86, .42, .05, h, bevel=.02); cyl(x, y, 2.9, .24, .26, h, r2=.19, bevel=.06); cyl(x, y, 2.91, .25, .08, mat('red', .6), bevel=.01)
    if coat_:
        c = mat('navy', .8, wear=.3); slab([(x + .1, .95), (x + .62, .9), (x + .5, 2.2), (x + .36, 2.42), (x + .2, 2.42), (x + .12, 2.2)], y - .22, .26, c, .09); slab([(x + .14, 1.2), (x + .28, 1.2), (x + .27, 2.1), (x + .18, 2.1)], y - .3, .2, c, .06); ball(x + .42, y - .24, 1.95, .05, 'brass')


def clock(x, z, r=.34):
    y = DEPTH - .08; cyl(x, y, z, r, .12, mat('wood_dark', .4, coat=.3), axis='y'); cyl(x, y - .06, z, r * .85, .03, glow('#fff0cc', .5), axis='y')
    for k in range(12): a = k * math.pi / 6; cyl(x + math.sin(a) * r * .7, y - .09, z + math.cos(a) * r * .7, .02, .02, 'ink', axis='y', bevel=0, seg=8)
    pipe([(x, y - .1, z), (x + r * .3, y - .1, z + r * .3)], .025, 'ink'); pipe([(x, y - .1, z), (x - r * .1, y - .1, z + r * .62)], .018, 'ink')


def wantedwall(x, z, n):
    for i in range(n): face(x + (i - (n - 1) / 2) * .62, DEPTH - .06, z + (.05 if i % 2 else 0), i + 3, 1.3, (i % 3 - 1) * 4, i == 1)


def evidence(x, tier, y=3.6, w=2.6):
    """Shelves of evidence boxes, tagged."""
    rnd = random.Random(round(x)); k = wood(tier, 'wood_dark')
    for s in (-1, 1): box(x + s * w / 2, y, 0, .1, .8, 3.15, k, .02)
    for r in range(4):
        z = .1 + r * .78; box(x, y, z, w, .8, .08, k, .02); px = x - w / 2 + .1
        while px < x + w / 2 - .4:
            s = rnd.choice([.5, .6, .42]); q = rnd.random()
            if q < .7: hh = rnd.uniform(.35, .55); box(px + s / 2, y - .05, z + .08, s, .6, hh, mat(rnd.choice(['#c79a62', '#b98a54', '#d6b07a', '#6f8fbd']), .85, wear=.5), .03); box(px + s / 2, y - .36, z + .16, s * .55, .02, .14, 'paper', .005); box(px + s / 2, y - .37, z + .08 + hh - .07, s * .8, .02, .03, 'red', 0)
            elif q < .85: cyl(px + s / 2, y - .1, z + .08, .15, .42, glass('#cfe6dc', .4)); cyl(px + s / 2, y - .1, z + .08, .12, .2, liquid('amber', .6)); cyl(px + s / 2, y - .1, z + .5, .16, .06, 'steel')
            else: [box(px + .06 + j * .1, y - .05, z + .08, .08, .45, .5, mat(rnd.choice(['red', 'navy', 'teal', 'cream']), .7), .015) for j in range(4)]
            px += s + .06


def hound(x, y, z=0, m='#b0683a'):
    """The office dog, chin on paws."""
    c = mat(m, .8, wear=.2); e = mat('#6d3b24', .8); p = mat('cream', .8)
    ball(x + .28, y + .06, z + .22, .36, c, sx=1.25, sy=.75, sz=.62); ball(x + .52, y + .02, z + .2, .22, c, sz=.9); pipe([(x + .68, y + .05, z + .16), (x + .86, y, z + .08), (x + .74, y - .14, z + .06)], .04, c)
    ball(x - .22, y - .06, z + .25, .19, c, sx=1.05, sz=.9); ball(x - .36, y - .12, z + .17, .12, p, sx=1.25, sz=.8); ball(x - .47, y - .16, z + .2, .045, 'ink')
    for s_ in (-1, 1): o = ball(x - .16 + s_ * .02, y - .06 + s_ * .17, z + .18, .11, e, sx=.8, sy=.4, sz=1.6)
    for dy in (-.18, .02): ball(x - .28, y + dy, z + .06, .075, p, sx=2.1, sz=.8)
    ring(x - .06, y - .02, z + .22, .17, .03, mat('red', .5), axis='x')


def case_box(x, y, z=0):
    """Old cases nobody has opened since the lights went."""
    box(x, y, z, .8, .5, .42, mat('#c79a62', .85, wear=.6), .03); box(x, y - .255, z + .12, .34, .02, .16, 'paper', .005)
    for k, c in enumerate(('cream', 'amber', 'cream', 'mint', 'red')): box(x - .28 + k * .14, y + .02, z + .2, .08, .4, .34 + (k % 2) * .05, mat(c, .8), .01, tilt=[0, 3, -4, 0, 5][k])


def fishtank(x, y, z, w=.95):
    """Somebody brought their fish down with them."""
    box(x, y, z, w + .1, .46, .08, 'wood_dark', .02); box(x, y, z + .06, w, .4, .5, liquid('#4fc3c0', .9), .02); box(x, y, z + .55, w + .08, .46, .08, 'wood_dark', .02)
    for k, (dx, dz, c) in enumerate(((-.25, .3, 'orange'), (.2, .4, 'yellow'), (.05, .2, 'orange'))): ball(x + dx, y - .22, z + dz, .06, glow(c, .8), sx=1.4, sy=.3); slab([(x + dx - .06, z + dz), (x + dx - .15, z + dz + .06), (x + dx - .15, z + dz - .06)], y - .225, .01, glow(c, .8), 0)
    for dx in (-.36, .36): pipe([(x + dx, y - .2, z + .08), (x + dx + .04, y - .2, z + .25), (x + dx - .02, y - .2, z + .42)], .022, 'leaf')
    light(x, y - .5, z + .4, 5, '#8fe6e0', .4, 'POINT'); mark('bubble', x, y - .22, z + .12, .35, 'mint')


def radio(x, y, z):
    box(x, y, z, .8, .4, .5, mat('wood', .35, coat=.5), .08); cyl(x - .17, y - .21, z + .26, .16, .03, '#5a3a28', axis='y'); [box(x - .17, y - .235, z + .15 + k * .07, .26, .01, .02, 'brass', 0) for k in range(4)]
    box(x + .2, y - .21, z + .28, .26, .03, .12, glow('#ffc04a', 3), .01); [cyl(x + .12 + k * .16, y - .22, z + .13, .045, .06, 'cream', axis='y') for k in range(2)]; mark('blink', x + .2, y - .23, z + .34, .08, 'amber')


def build(bays, tier):
    W, t = shell(bays, THEME, tier)
    plan = {1: ['small'], 2: ['desk', 'files'], 3: ['desk', 'files', 'evidence'], 4: ['desk', 'files', 'deputy', 'evidence']}[bays]
    pipe([(0, DEPTH - .2, 4.1), (W, DEPTH - .2, 4.1)], .07, mat('copper', .35, .5, wear=.4))
    for b, what in enumerate(plan):
        o = b * BAY
        if what == 'small':
            board(2.75, 2.05, 2.5, 1.65, tier, 4, 2); picture_lamp(2.75, 3.92, 1.6); desk(2.8, tier, y=2.75, w=2.6); cabinets(4.85, 1, tier, top=tier == 1); hatstand(1.05, 3.5, False)
            if tier > 1: radio(4.85, 3.6, 2.1); star(4.85, DEPTH - .12, 3.4, .36, t=.08)
            front(hound if tier > 1 else case_box, 5.3 if tier > 1 else 5.5, .3)
            post(1.4, 'read'); post(3.15, 'talk', flip=True); post(4.75, 'work', flip=True)
        elif what == 'desk':
            board(o + 3.1, 2.0, 3.4, 1.72, tier, 5, 2); picture_lamp(o + 2.2, 3.94, 1.1); picture_lamp(o + 4.0, 3.94, 1.1); desk(o + 3.1, tier, y=2.75, w=3.2); hatstand(o + .95, 3.4)
            clock(o + 5.45, 3.2) if bays < 4 else star(o + 5.45, DEPTH - .12, 3.1, .5, t=.08)
            cabinets(o + 5.35, 1, tier, h=1.6, cols=('#4d7a6a',), top=False); radio(o + 5.35, 3.6, 1.6)
            if b == 0: front(hound if tier > 1 else case_box, o + 5.55, .3)
            post(o + 1.35, 'read'); post(o + 3.1, 'work'); post(o + 4.85, 'talk', flip=True)
        elif what == 'files':
            cabinets(o + 2.05, 3, tier, top=tier < 3, cols=('#3f5f8f', '#3f5f8f', '#4d7a6a')); gunrack(o + 4.7, 2.35, 3 if tier > 1 else 2)
            box(o + 4.75, 3.35, 0, 2.2, .9, .12, wood(tier, 'wood_dark'), .03); box(o + 4.75, 3.45, .4, 2.2, .75, .14, wood(tier), .04); box(o + 4.75, 3.85, .5, 2.2, .1, .85, wood(tier), .04)
            for s in (-1, 1): box(o + 4.75 + s * 1.0, 3.45, 0, .12, .7, .42, wood(tier, 'wood_dark'), .03)
            cloth(o + 4.3, 3.4, .53, .9, .6, mat('navy', .9), .1, .08)
            if tier == 3: fishtank(o + 2.05, 3.55, 2.1)
            post(o + 1.45, 'tend'); post(o + 3.2, 'read'); post(o + 4.95, 'talk', flip=True)
        elif what == 'deputy':
            desk(o + 3.0, tier, y=2.8, w=2.6, badge=False); wantedwall(o + 2.6, 2.6, 4); picture_lamp(o + 2.6, 3.75, 1.6); hatstand(o + 5.45)
            if tier > 1: fishtank(o + .85, 3.6, 1.2); box(o + .85, 3.6, 0, 1.2, .7, 1.2, wood(tier), .05)
            post(o + 1.45, 'work'); post(o + 3.2, 'read', flip=True); post(o + 4.95, 'talk', flip=True)
        else:
            evidence(o + 2.35, tier); star(o + 4.95, DEPTH - .12, 3.05, .62, 'brass', .1); box(o + 4.95, 3.6, 0, 1.3, .7, 1.0, wood(tier), .05); [box(o + 4.95, 3.23, .1 + k * .42, 1.1, .04, .36, wood(tier, 'wood_dark'), .02) or ball(o + 4.95, 3.18, .28 + k * .42, .05, 'brass') for k in range(2)]
            potplant(o + 5.3, 3.55, 1.0, 1.0, 'teal', seed=2); cyl(o + 4.65, 3.5, 1.0, .16, .5, mat('brass', .3, .7)); dome(o + 4.65, 3.5, 1.5, .16, mat('brass', .3, .7))
            post(o + 1.45, 'carry'); post(o + 3.2, 'tend', flip=True); post(o + 4.95, 'read', flip=True)
        if tier == 1: [box(o + dx, DEPTH - .04, z, .22, .06, 1.1, mat('wood', .8, wear=.9), .02, tilt=a) for dx, z, a in ((.55, 2.0, 82), (.62, 2.25, 97))] if b else None
        elif what in ('files', 'evidence'): cage_lamp(o + .55, 3.0, power=16, color='#ffc27a')
        if tier == 3: box(o + 3.2, DEPTH - .1, 1.47, BAY - .4, .06, .05, 'brass', .01); bell_lamp(o + 1.3, 2.3, .55, color='#ffd394', power=22, shade='#2f6a58', r=.3); bell_lamp(o + 5.1, 2.3, .55, color='#ffd394', power=22, shade='#2f6a58', r=.3)
        rug = mat(['plum', 'navy', '#8a3a30', 'navy'][b % 4], .95)
        cloth(o + 3.2, 1.35, 0, 3.6, 1.3, rug, .03, .02); cloth(o + 3.2, 1.35, .015, 3.1, .95, mat('#d9a85a', .95), .03, .02); cloth(o + 3.2, 1.35, .025, 2.8, .75, rug, .03, .02)
        bell_lamp(o + 3.2, 1.9, .55, color='#ffd394', power=95, shade='#2f6a58', r=.42)
