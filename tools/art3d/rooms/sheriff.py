"""sheriff: a great brass star, a board of faces joined up with red string, and one cell with nobody in it."""
from rooms.things import *

THEME = {1: dict(THEMES['security'], wall='#5d6880', dado='#6f5644', trim='#3c2e2a', floor='#6f5a4a', plan='boards', ceil='#4d4c55'),
         2: dict(THEMES['security'], wall='#3f588f', dado='#8a5632', trim='#4a2c1e', floor='#87583a', plan='boards', ceil='#4a5270'),
         3: dict(THEMES['security'], wall='#35539a', dado='#95592f', trim='#5a3320', floor='#a0673c', plan='boards', ceil='#4c5a86')}
WEAR = {1: .85, 2: .45, 3: .2}
SKIN = ('#e8b48a', '#8a5636', '#c98a5c', '#f0c8a4')


def wood(tier, c='wood'): return mat(c, .42, wear=WEAR[tier], coat=.35)


def star(x, y, z, r, m='brass', t=.06, n=5):
    """A badge."""
    pts = [(x + math.sin(k * math.pi / n) * r * (1 if k % 2 == 0 else .48), z + math.cos(k * math.pi / n) * r * (1 if k % 2 == 0 else .48)) for k in range(2 * n)]
    slab(pts[::-1], y, t, mat(m, .22, .75, coat=.4), .015)
    for k in range(n): a = k * 2 * math.pi / n; ball(x + math.sin(a) * r, y + t / 2, z + math.cos(a) * r, r * .13, mat(m, .22, .75))


def face(x, y, z, k, s=1.0, tilt=0):
    """A pinned picture of somebody."""
    skin = SKIN[k % 4]; hair = ['#3a2a30', '#8c4f2c', '#c9c2b8', '#d8923c', '#2b1a24'][k % 5]; bg = ['mint', 'amber', 'sky', 'cream'][k % 4]
    box(x, y, z, .42 * s, .02, .52 * s, mat('paper', .8), .005, tilt=tilt); box(x, y - .015, z + .1 * s, .35 * s, .015, .38 * s, mat(bg, .8), 0, tilt=tilt)
    slab([(x - .13 * s, z + .1 * s), (x + .13 * s, z + .1 * s), (x + .1 * s, z + .2 * s), (x - .1 * s, z + .2 * s)], y - .035, .015, mat(['red', 'teal', 'plum', 'olive'][(k * 3) % 4], .8), .005)
    cyl(x, y - .035, z + .31 * s, .1 * s, .02, mat(hair, .8), axis='y', bevel=0, seg=24); cyl(x, y - .045, z + .28 * s, .085 * s, .02, mat(skin, .8), axis='y', bevel=0, seg=24)
    for q in (-1, 1): cyl(x + q * .032 * s, y - .06, z + .285 * s, .013 * s, .01, 'ink', axis='y', bevel=0, seg=10)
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
        if i < faces: face(px, y - .08, pz, i, 1.12 if i else 1.25, t); pins.append((px, y - .15, pz + .55))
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
    for i in range(n): face(x + (i - (n - 1) / 2) * .62, DEPTH - .06, z + (.05 if i % 2 else 0), i + 3, 1.3, (i % 3 - 1) * 4)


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


def panels(W, tier, h=1.9):
    """Wood to shoulder height: planks at first, proper panels once there is a carpenter."""
    n = round(W / 1.2); w = W / n; m = wood(tier, {1: '#7a5f4a', 2: '#9a6038', 3: '#a8652f'}[tier])
    if tier == 1: many([(W * (i + .5) / 48, DEPTH - .05, h / 2, W / 48 - .02, .06, h, (i * 7 % 5 - 2) * .35, i % 2) for i in range(48)], [mat('#7a5f4a', .75, wear=.9), mat('#6d5441', .75, wear=.9)], .012)
    else: many([(w * (i + .5), DEPTH - .1, .3 + (h - .55) / 2 + .08, w - .22, .07, h - .55, 0, 0) for i in range(n)], [m], .03)
    box(W / 2, DEPTH - .1, h, W, .2, .12, wood(tier, 'wood_dark') if tier < 3 else mat('brass', .3, .6), .03)


def great_star(x, tier, z=2.98, r=.98):
    """The badge on the wall. It can be seen from the stairs, which is the idea."""
    y = DEPTH - .1; cyl(x, y, z, r + .3, .16, wood(tier, 'wood_dark'), axis='y', bevel=.05); ring(x, y - .1, z, r + .2, .05, mat('brass', .3, .6) if tier > 1 else 'steel_dark'); cyl(x, y - .1, z, r + .14, .03, mat({1: '#4a4a55', 2: '#22365c', 3: '#1f3d78'}[tier], .6), axis='y')
    m = {1: '#a88a4a', 2: '#d9a53c', 3: '#f0b83c'}[tier]; t = .16
    pts = [(x + math.sin(k * math.pi / 5) * r * (1 if k % 2 == 0 else .46), z + math.cos(k * math.pi / 5) * r * (1 if k % 2 == 0 else .46)) for k in range(10)]; slab(pts[::-1], y - .3, t, mat(m, .3, .35, wear=.7 if tier == 1 else .1, coat=.4), .05)
    for k in range(5): a = k * math.tau / 5; ball(x + math.sin(a) * r * .96, y - .24, z + math.cos(a) * r * .96, r * .13, mat(m, .3, .35, coat=.4))
    ring(x, y - .31, z, r * .3, .03, mat(m, .3, .35)); cyl(x, y - .31, z, r * .24, .03, mat('#22365c' if tier > 1 else '#4a4a55', .5), axis='y')
    if tier == 3: [ball(x + math.cos(a) * (r + .2), y - .14, z + math.sin(a) * (r + .2), .05, glow('#ffd88a', 8)) for a in [k * math.tau / 20 for k in range(20)]]
    light(x, y - 1.2, z + .9, {1: 4, 2: 12, 3: 20}[tier], '#ffe0a0', .8, aim=(x, y, z))


def lockup(x0, x1, tier):
    """The one cell. The door stands open, the bed is made, and there is nobody in it."""
    w = x1 - x0; x = (x0 + x1) / 2; yb = 2.55; h = 3.2; fr = mat({1: '#6a6560', 2: '#2f4a7a', 3: '#2b4c8a'}[tier], .4, .15, wear=WEAR[tier], coat=.3); st = mat('#b9c6d0' if tier > 1 else '#9a8d80', .28, .6); warm = mat({1: '#a89a80', 2: '#dcbf90', 3: '#eed3a0'}[tier], .85, wear=WEAR[tier])
    box(x, DEPTH - .14, 0, w, .08, h, warm, 0); [box(s, (yb + DEPTH) / 2, 0, .18, DEPTH - yb + .16, h, fr, .03) for s in (x0, x1)]; [box(s, (yb + DEPTH) / 2 + .1, 0, .02, DEPTH - yb - .1, h, warm, 0) for s in (x0 + .1, x1 - .1)]
    box(x, yb, h, w + .34, .34, .5, fr, .07); box(x, yb, 0, w, .22, .14, fr, .04)
    # inside: a made bed, a shelf, a painted window, a plant
    bw = 2.7; bx = x0 + bw / 2 + .25; box(bx, 3.6, .42, bw, 1.0, .1, 'steel_dark', .03); [box(bx + s * (bw / 2 - .1), 3.6, 0, .1, .9, .44, 'steel_dark', .02) for s in (-1, 1)]; cloth(bx, 3.6, .5, bw - .1, .98, mat('#e6dcc4', .95), .16, .06); cloth(bx - bw / 2 + .42, 3.56, .68, .6, .76, mat('white', .95), .13, .11); cloth(bx + .4, 3.56, .64, bw - 1.0, 1.04, mat({1: '#8a7a5a', 2: '#b8392c', 3: '#c8402f'}[tier], .95, wear=.3), .1, .05)
    picture(bx - .1, 1.75, 1.2, .85, 'hills', 'wood_dark' if tier < 3 else 'brass', y=DEPTH - .17)
    if tier > 1: box(bx + 1.9, 3.65, 0, .7, .6, .7, wood(tier), .04); mug(bx + 1.75, 3.45, .7, 'teal', 1.1); potplant(bx + 2.05, 3.6, .7, .95, 'amber', seed=2)
    else: cyl(x1 - 1.6, 3.6, 0, .2, .44, mat('steel', .4, .4, wear=.4), r2=.24)
    cyl(x, 3.4, h - .1, .2, .1, 'steel_dark'); ball(x, 3.4, h - .14, .15, glow('#ffc878', 12), sz=.8); light(x, 3.2, h - .3, {1: 26, 2: 42, 3: 52}[tier], '#ffc67a', .5); mark('lamp', x, 3.4, h - .16, .3, '#ffc878')
    # bars, and the gate standing open
    g0 = x1 - 1.45; box((x0 + g0) / 2, yb, 1.6, g0 - x0, .1, .1, fr, .02); n = round((g0 - x0) / .32); [cyl(x0 + (g0 - x0) * i / n, yb, .1, .05, h - .06, st, bevel=0, seg=14) for i in range(1, n)]; box(g0, yb, 0, .16, .2, h, fr, .03)
    a = math.radians(62); L = 1.3; ux, uy = -math.cos(a), -math.sin(a); hx = x1 - .06; P = lambda u: (hx + ux * u, yb - .1 + uy * u)
    for u in (0, L): cyl(*P(u), .16, .07, h - .3, fr, bevel=.01)
    for z in (.2, 1.6, h - .2): pipe([(*P(0), z), (*P(L), z)], .06, fr)
    [cyl(*P(L * k / 5), .2, .042, h - .4, st, bevel=0, seg=14) for k in range(1, 5)]; q = P(L - .16); box(q[0], q[1], 1.35, .26, .2, .4, mat('brass', .3, .6), .04, rot=62)
    # the sign over it
    box(x, yb - .2, h + .06, 1.9, .08, .4, 'cream' if tier < 3 else mat('brass', .3, .5), .03); text('VACANT', x, yb - .26, h + .14, .31, mat('#2f7a4a' if tier < 3 else '#3a2418', .6), .008); cyl(x + 1.3, yb - .2, h + .26, .1, .06, glow('#4fd07a', 2.0), axis='y'); mark('blink', x + 1.3, yb - .24, h + .26, .11, 'mint')


def keyboard_(x, z):
    """The ring of keys on its hook."""
    y = DEPTH - .12; b = mat('brass', .25, .75, coat=.3); box(x, y, z + .2, .9, .08, .3, 'wood_dark', .03); cyl(x, y - .12, z + .3, .04, .2, 'steel', axis='y'); ring(x, y - .16, z, .3, .035, b)
    for i, a in enumerate((-.7, -.25, .2, .65)): px, pz = x + math.sin(a) * .3, z - math.cos(a) * .3; pipe([(px, y - .18, pz), (px + math.sin(a * .5) * .4, y - .18, pz - .4)], .026, b if i % 2 else 'steel'); box(px + math.sin(a * .5) * .34 + .05, y - .18, pz - .4, .1, .03, .08, b if i % 2 else 'steel', .005)


def build(bays, tier):
    W, t = shell(bays, THEME[tier], tier, dado=0, panels=False, beams=False); ribs((0, 11.6, 17.6, 20.8, W), mat(t['trim'], .6, wear=WEAR[tier])); wash({1: 54, 2: 62, 3: 78}[tier], '#ffefd6'); panels(W, tier)
    if tier == 3: best(W, ('#f2e4c6', '#4a68b0'))
    # the sheriff's side: files, the board, the desk, the star
    cabinets(2.9, 3 if tier > 1 else 2, tier, cols=('#3f5f8f', '#4d7a6a', '#3f5f8f') if tier > 1 else ('#6a7078', '#7a6a58')); hatstand(5.05, 3.45)
    board(8.1, 2.12, 5.2, 1.86, tier, {1: 4, 2: 6, 3: 7}[tier], 2); [picture_lamp(8.1 + s, 4.1, 1.2, 8) for s in ((-1.5, 1.5) if tier > 1 else ())]
    desk(8.1, tier, y=2.5, w=3.5); great_star(14.4, tier); settle(14.5, 1.5, 3.0, {1: '#7a5f4a', 2: 'wood', 3: '#95592f'}[tier], {1: None, 2: None, 3: '#c8402f'}[tier], back=tier > 1, wear=WEAR[tier])
    # the deputy's side: evidence, a smaller desk, the cell
    evidence(23.3, tier, w=3.6); desk(27.15, tier, y=2.6, w=2.5, badge=False); keyboard_(28.4, 2.95); clock(26.6, 3.2, .42); lockup(29.7, 35.3, tier)
    if tier == 1:
        case_box(12.0, 3.4); case_box(36.6, 3.3)
        for x in (3.0, 8.1, 12.2, 21.4, 27.0, 36.2): bulb(x, 1.8, .6, 88)
    else:
        hound(11.75, 2.0); evidence(37.0, tier, w=1.9) if tier == 3 else cabinets(36.9, 2, tier, cols=('#4d7a6a', '#3f5f8f'))
        for x in (4.0, 8.1, 12.2, 21.4, 27.0, 36.6): bell_lamp(x, 1.8, .58, '#ffd394', 92 if tier == 2 else 102, '#2f7a5a' if tier == 2 else 'brass', .44)
        runner(8.1, 1.5, 4.4, 1.0, '#8a3a30', 'amber')
    if tier == 2: wantedwall(36.9, 2.85, 2)
    if tier == 3:
        n = 64; many([(W * (i + .5) / n, DEPTH - .012, (2.0 + H) / 2, W / n * .5, .024, H - 2.0, 0, 0) for i in range(n)], [mat('#3f62b4', .8)], 0); box(W / 2, DEPTH - .06, 4.12, W, .1, .08, mat('brass', .3, .5), .02)
        [picture(x_, 2.55, .72, .92, k, 'brass') for x_, k in ((12.45, 'face'), (16.6, 'face'))]
        fishtank(2.9, 3.55, 2.1); runner(27.0, 1.5, 3.6, 1.0, '#8a3a30', 'amber'); potplant(12.1, 3.5, 0, 1.9, 'brass', seed=4); potplant(21.0, 3.3, 0, 1.6, 'brass', seed=6)
    front(case_box, 1.05, .28) if tier < 3 else front(potplant, 1.0, .28, 0, .85, 'brass', seed=3)
    post(7.3, 'talk'); post(5.6, 'read', flip=False); post(24.0, 'tend', flip=True); post(28.5, 'idle')
    if tier > 1: post(2.6, 'work'); post(26.6, 'work')
    if tier > 2: post(11.2, 'carry', flip=True); post(37.2, 'tend', flip=True)
    spot(9.0, 'talk', flip=True); spot(13.6, 'sit', 1.4)
