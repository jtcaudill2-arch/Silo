"""radio_room: one enormous wireless in a wall of sets, a lit map of the silos that answer, and a great loop aerial."""
from rooms.things import *

LOOK = {1: dict(wall='#6e84b4', dado='#46587c', trim='#2a2a33', floor='#5f5a58', plan='boards', ceil='#3a4050', fill='#ffc27a'),
        2: dict(wall='#4068a8', dado='#2a4474', trim='#4c3226', floor='#6d4a38', plan='boards', ceil='#33466c', fill='#ffc27a'),
        3: dict(wall='#3a6cba', dado='#264a8a', trim='#6b4028', floor='#8a5434', plan='boards', ceil='#34508a', fill='#ffc27a')}
WEAR = {1: .9, 2: .4, 3: .2}
LIT = '#ffab1c'


def knob(x, y, z, r=.1, m='cream', turn=30):
    cyl(x, y - .05, z, r * 1.25, .03, 'brass', axis='y', bevel=.01); cyl(x, y - .1, z, r, .1, mat(m, .3, coat=.5), axis='y'); a = math.radians(turn); pipe([(x, y - .16, z), (x + math.sin(a) * r * .8, y - .16, z + math.cos(a) * r * .8)], .016, 'ink' if m != 'ink' else 'cream')


def cathedral(x, tier, w=2.3, h=3.35, y=3.55):
    """The great receiver. A half moon of amber glass, a cloth speaker, four fat knobs."""
    wood = mat('#a8622f', .3, wear=.4 if tier == 1 else .15, coat=.5); dk = mat('#5a2f1e', .35, coat=.4); r = w / 2; top = h - r
    arch = lambda r, z0, z1, n=22: [(x - r, z0), (x + r, z0)] + [(x + math.cos(math.pi * k / n) * r, z1 + math.sin(math.pi * k / n) * r) for k in range(n + 1)]
    slab(arch(r, .12, top), y - .4, 1.0, wood, .07); slab(arch(r - .12, .3, top), y - .44, .06, dk, .03)
    box(x, y, 0, w + .2, 1.05, .2, dk, .05)
    ring_ = [(x + math.cos(math.pi * k / 24) * (r + .01), y - .42, top + math.sin(math.pi * k / 24) * (r + .01)) for k in range(24, -1, -1)]; pipe([(x - r - .01, y - .42, .2)] + ring_ + [(x + r + .01, y - .42, .2)], .05, 'brass', .01)
    # the dial
    R = r * .76; c = top + .02; hub = c + .02
    pts = lambda R: [(x + math.cos(math.pi * k / 28) * R, hub + math.sin(math.pi * k / 28) * R) for k in range(29)]
    slab(pts(R + .07), y - .5, .07, 'brass', .02); slab(pts(R), y - .52, .03, glow(LIT, {1: .72, 2: .85, 3: 1.0}[tier], dark='#5d4326'), 0)
    ink = mat('#4a2016', .6)
    for k in range(13):
        a = math.pi * (k + .5) / 13; L = .2 if k % 3 == 0 else .11; pipe([(x + math.cos(a) * R * .93, y - .535, hub + math.sin(a) * R * .93), (x + math.cos(a) * (R * .93 - L), y - .535, hub + math.sin(a) * (R * .93 - L))], .014, ink)
    pipe([(x + math.cos(math.pi * k / 20) * R * .6, y - .535, hub + math.sin(math.pi * k / 20) * R * .6) for k in range(21)], .01, ink, .01)
    a = math.radians(62); pipe([(x, y - .56, hub + .02), (x + math.cos(a) * R * .86, y - .56, hub + math.sin(a) * R * .86)], .025, 'red'); cyl(x, y - .56, hub + .02, .1, .08, 'brass', axis='y')
    light(x, y - 1.0, hub + R * .5, 30, '#ffae4a', .8); mark('screen', x, y - .54, hub + R * .45, R * .8, LIT)
    # speaker cloth behind wooden bars, and the knobs
    z = top - .84; box(x, y - .47, z, w * .7, .04, .66, mat('#d9a860', .95), .02); box(x, y - .485, z - .05, w * .74, .03, .06, 'brass', .01); box(x, y - .485, z + .65, w * .74, .03, .06, 'brass', .01)
    many([(x + (k - 3) * w * .1, y - .5, z + .33, .055, .04, .66, 0, 0) for k in range(7)], [dk], .015)
    for k in range(4): knob(x + (k - 1.5) * w * .19, y - .46, z - .27, .125, ['cream', 'red', 'cream', 'cream'][k], 25 + 50 * k)


def tubes(x, y, z, n, w, tier, s=1.0):
    """Glowing valves in a row."""
    for i in range(n):
        q = x - w / 2 + w * (i + .5) / n; cyl(q, y, z, .08 * s, .09 * s, 'ink'); cyl(q, y, z + .08 * s, .07 * s, .22 * s, glass('#f0b060', .22)); dome(q, y, z + .3 * s, .07 * s, glass('#f0b060', .22)); cyl(q, y, z + .1 * s, .032 * s, .2 * s, glow('#ff8f14', 1.7 if tier < 3 else 2.4))
    light(x, y - .3, z + .2, 2.5 + .8 * n, '#ffa038', w * .7, size_y=.2); mark('lamp', x, y, z + .2, w / 2, '#ff9a3a')


def rack(x, mods, tier, w=1.25, y=3.7, seed=0, m=None):
    """A steel frame of sets, bottom to top. mods is a list of names."""
    c = m or {1: '#5b626a', 2: '#4a6488', 3: '#4b6da0'}[tier]; h = .16; rnd = random.Random(seed); tall = dict(dial=.66, meters=.5, valves=.62, speaker=.86, patch=.62, lights=.4, scope=.8, drawer=.4, reels=1.0)
    H0 = sum(tall[k] for k in mods) + .3; box(x, y + .05, 0, w, .8, H0, mat(mixc(c, 'ink', .45), .5, wear=.3), .05)
    for s in (-1, 1): box(x + s * (w / 2 + .01), y - .38, .02, .09, .09, H0 + .03, mat('steel_dark', .4, wear=.3), .02)
    f = y - .36
    for i, k in enumerate(mods):
        q = tall[k]; mid = h + q / 2; face = mat(['#d8c79c' if tier > 1 else '#a89a80', c, mixc(c, 'cream', .3)][(i + seed) % 3], .4, wear=.45 if tier == 1 else .2)
        if k != 'valves': box(x, f, h + .02, w - .1, .1, q - .04, face, .03)
        for s in (-1, 1): ball(x + s * (w / 2 - .11), f - .05, mid + q * .3 * (1 if i % 2 else -1), .022, 'chrome')
        if k == 'dial': box(x - .05, f - .05, h + .24, w * .62, .04, .3, 'ink', .02); box(x - .05, f - .07, h + .27, w * .56, .03, .24, glow(LIT, .9, dark='#5d4326'), .01); many([(x - .05 + (j - 4) * w * .06, f - .09, h + .36 + .02 * (j % 2), .014, .01, .08 + .04 * (j % 2), 0, 0) for j in range(9)], [mat('ink')], 0); box(x + .08, f - .1, h + .27, .025, .015, .24, 'red', 0); [knob(x + j * w * .22, f - .03, h + .13, .065, 'cream', 40 * j) for j in (-1, 0, 1)]
        elif k == 'meters': [gauge(x + (j - 1) * w * .27, f - .03, mid + .03, .14, rnd.randint(-50, 50)) for j in range(3)]
        elif k == 'valves': box(x, f + .06, h + .02, w - .1, .04, q - .04, 'ink', .01); box(x, f - .03, h + .02, w - .1, .22, .06, face, .02); box(x, f - .03, h + q - .08, w - .1, .2, .05, face, .02); tubes(x, f - .02, h + .08, 4, w - .2, tier, 1.15)
        elif k == 'speaker': cyl(x, f - .06, mid, q * .4, .05, 'steel_dark', axis='y'); cyl(x, f - .09, mid, q * .34, .03, mat('#b98a4e', .9), axis='y'); [ring(x, f - .11, mid, q * a, .014, 'steel_dark') for a in (.12, .22, .31)]
        elif k == 'lights':
            for a in range(5):
                for b in range(2): cc = rnd.choice(['amber', 'amber', 'red', 'mint', 'cream']); cyl(x + (a - 2) * w * .15, f - .06, h + .12 + b * .16, .045, .05, glow(cc, 1.9 if cc != 'cream' else .3), axis='y')
            mark('blink', x - w * .3, f - .08, h + .12, .06, 'amber'); mark('blink', x + w * .15, f - .08, h + .28, .06, 'red')
        elif k == 'patch':
            many([(x + (a - 3) * w * .115, f - .055, h + .12 + b * .13, .055, .03, .055, 0, 0) for a in range(7) for b in range(4)], [mat('ink')], .01)
            for j, cc in enumerate(('red', 'yellow', 'teal', 'orange')): a, b = x + (rnd.randint(0, 2) - 3) * w * .115, x + rnd.randint(0, 3) * w * .115; z1, z2 = h + .12 + rnd.randint(1, 3) * .13, h + .12 + rnd.randint(1, 3) * .13; pipe([(a, f - .06, z1), (a, f - .18, z1 - .04), ((a + b) / 2, f - .24, min(z1, z2) - .26 - .05 * j), (b, f - .18, z2 - .04), (b, f - .06, z2)], .024, mat(cc, .5), .12)
        elif k == 'scope': cyl(x, f - .07, mid + .06, .29, .09, 'steel_dark', axis='y'); cyl(x, f - .12, mid + .06, .24, .03, glow('#2f7a5c', .9, dark='#1a2c26'), axis='y'); pipe([(x - .2 + .4 * j / 24, f - .145, mid + .06 + .1 * math.sin(j * .9) * math.sin(math.pi * j / 24)) for j in range(25)], .014, glow('#b8ffcc', 5, dark='#40604e'), .01); mark('screen', x, f - .14, mid + .06, .24, 'mint'); [knob(x + j * w * .16, f - .03, h + .12, .05, 'cream', 50 * j) for j in (-2, -1, 1, 2)]
        elif k == 'drawer': many([(x + s * w * .22, f - .06, mid, w * .4, .04, q * .7, 0, 0) for s in (-1, 1)], [mat(mixc(c, 'cream', .12), .4)], .02); [box(x + s * w * .22, f - .1, mid - .02, .16, .04, .05, 'brass', .01) for s in (-1, 1)]
        elif k == 'reels': reels(x, f - .05, mid + .04, w * .2)
        h += q
    box(x, y + .05, H0 - .02, w + .06, .86, .08, mat('steel_dark', .4), .03); return H0


def reels(x, y, z, r):
    """Two spools of tape."""
    for s in (-1, 1):
        c = x + s * r * 1.08; cyl(c, y - .03, z, r, .05, mat('#3a2420', .4), axis='y'); cyl(c, y - .07, z, r * 1.02, .02, mat('chrome', .3, .4), axis='y', bevel=.005); [cyl(c + math.cos(a) * r * .55, y - .085, z + math.sin(a) * r * .55, r * .27, .015, mat('#4a2c24', .5), axis='y', bevel=0) for a in (.5, 2.6, 4.7)]; cyl(c, y - .1, z, r * .16, .05, 'red', axis='y', bevel=.01)
    pipe([(x - r * 1.08, y - .07, z - r), (x - r * .4, y - .08, z - r * 1.55), (x + r * .4, y - .08, z - r * 1.55), (x + r * 1.08, y - .07, z - r)], .012, mat('#3a2420', .4), .05); box(x, y - .06, z - r * 1.62, r * .7, .1, r * .3, 'steel_dark', .02)


def microphone(x, y, z, s=1.0):
    """The big chrome one. Lean in and say something."""
    ch = mat('chrome', .16, .7); cyl(x, y, z, .26 * s, .07 * s, 'ink'); cyl(x, y, z + .06 * s, .035 * s, .36 * s, ch); ring(x, y, z + .68 * s, .33 * s, .03 * s, ch); c = z + .68 * s
    o = cyl(x, y, c - .22 * s, .15 * s, .44 * s, ch, bevel=.12 * s); [ring(x, y, c + k * .085 * s, .155 * s, .014 * s, 'steel_dark', axis='z') for k in (-2, -1, 0, 1, 2)]; box(x, y - .15 * s, c - .2 * s, .05 * s, .03, .4 * s, 'ink', .01)
    for a in (.8, 2.35, 3.95, 5.5): pipe([(x + math.cos(a) * .16 * s, y, c + math.sin(a) * .2 * s), (x + math.cos(a) * .32 * s, y, c + math.sin(a) * .32 * s)], .012, ch)


def headphones(x, y, z, s=1.0, hang=True):
    pipe([(x - .17 * s, y, z)] + [(x + math.cos(a) * .19 * s, y, z + .06 * s + math.sin(a) * .22 * s) for a in [math.pi * (1 - k / 10) for k in range(11)]] + [(x + .17 * s, y, z)], .024, 'ink', .01)
    for k in (-1, 1): cyl(x + k * .18 * s, y, z - .04, .12 * s, .1, mat('red', .4), axis='x', bevel=.03); cyl(x + k * .12 * s, y, z - .04, .1 * s, .06, 'ink', axis='x')
    if hang: cyl(x, y + .1, z + .3 * s, .025, .3, 'brass', axis='y')


def desk(x, w, tier, seat=-1, things=('mic', 'lamp', 'log'), y=1.95):
    """The operator's desk. seat: which end the chair is at."""
    m = mat('wood', .35, wear=.4 if tier == 1 else .2, coat=.3); d = mat('wood_dark', .4, wear=.3)
    box(x, y, .84, w, .95, .1, m, .035); box(x - seat * (w / 2 - .3), y, 0, .5, .85, .84, d, .04); box(x + seat * (w / 2 - .08), y, 0, .1, .85, .84, d, .03); box(x, y + .38, .3, w - .2, .05, .54, d, .02)
    for k in range(2): box(x - seat * (w / 2 - .3), y - .43, .12 + k * .36, .4, .04, .3, mat('wood', .4), .02); ball(x - seat * (w / 2 - .3), y - .47, .27 + k * .36, .035, 'brass')
    z = .94; n = len(things)
    for i, k in enumerate(things):
        q = x + seat * (w / 2 - w * (i + .5) / n)
        if k == 'mic': microphone(q, y + .1, z, 1.0)
        elif k == 'lamp':
            cyl(q, y + .15, z, .15, .05, 'brass'); pipe([(q, y + .15, z), (q, y + .15, z + .5), (q - .06 * seat, y, z + .62)], .025, 'brass', .15); o = cyl(q - .02 * seat, y - .02, z + .54, .24, .2, mat('#c8402f', .3, coat=.5), r2=.09); ball(q - .02 * seat, y - .02, z + .55, .1, glow('#ffc873', 12)); light(q, y - .1, z + .5, 14, '#ffc070', .3); mark('lamp', q, y - .05, z + .55, .25, '#ffc873')
        elif k == 'log': box(q, y - .1, z, .46, .34, .04, 'leather', .015); box(q - .11, y - .1, z + .035, .2, .3, .03, 'paper', .01); box(q + .11, y - .1, z + .035, .2, .3, .03, 'paper', .01); mug(q + .32, y + .1, z, 'teal', 1.1)
        elif k == 'key': box(q, y - .15, z, .3, .2, .05, 'wood_dark', .015); pipe([(q - .12, y - .15, z + .1), (q + .08, y - .15, z + .1)], .02, 'brass'); cyl(q + .1, y - .15, z + .09, .05, .05, 'ink'); headphones(q - .02, y + .2, z + .14, 1.1, False)
        elif k == 'set': box(q, y + .1, z, .72, .42, .46, mat('verdigris', .4, wear=.3), .05); box(q - .08, y - .12, z + .22, .4, .03, .16, glow(LIT, .9, dark='#5d4326'), .01); [knob(q + j, y - .1, z + .11, .05, 'cream', 30) for j in (-.2, 0, .2)]; cyl(q + .24, y - .11, z + .3, .07, .03, 'ink', axis='y')


def on_air(x, z, tier, y=DEPTH - .1):
    box(x, y - .08, z, 1.25, .26, .46, mat('steel_dark', .4, coat=.3), .07); box(x, y - .22, z + .06, 1.1, .03, .34, glow('#d92a18', {1: .8, 2: 1.0, 3: 1.2}[tier], dark='#5c2620'), .03); text('ON AIR', x, y - .25, z + .13, .27, glow('#fff0d8', 5, dark='#a89a88'), .006); light(x, y - .6, z + .2, 7, '#ff6a4a', .8); mark('blink', x, y - .24, z + .23, .55, 'red')


def clocks(x, z, n=3):
    """What time it is in the silos that answer."""
    y = DEPTH
    for i in range(n):
        q = x + (i - (n - 1) / 2) * .66; cyl(q, y - .06, z, .26, .12, 'brass', axis='y'); cyl(q, y - .13, z, .21, .02, 'bone', axis='y'); a, b = .9 + i * 1.9, 2.6 + i * 1.3; pipe([(q, y - .15, z), (q + math.sin(a) * .16, y - .15, z + math.cos(a) * .16)], .014, 'ink'); pipe([(q, y - .15, z), (q + math.sin(b) * .1, y - .15, z + math.cos(b) * .1)], .018, 'ink'); box(q, y - .03, z - .46, .3, .04, .13, 'brass', .02)


def recorder(x, tier, y=3.65):
    """The tape machine. It keeps every word."""
    m = mat('#7a4a34', .35, wear=.3, coat=.3); box(x, y, 0, 1.6, .9, 1.0, m, .06); many([(x + s * .38, y - .46, .5, .68, .05, .76, 0, 0) for s in (-1, 1)], [mat('#6d3727', .4)], .03); o = box(x, y + .12, 1.0, 1.55, .62, 1.18, mat('#c9b48a', .4, wear=.35), .06); reels(x, y - .22, 1.72, .33); [knob(x - .55 + k * .22, y - .19, 1.13, .05, 'ink', 20 * k) for k in range(3)]; gauge(x + .5, y - .2, 1.17, .12, 20); mark('blink', x + .2, y - .22, 1.13, .05, 'red'); cyl(x + .2, y - .21, 1.13, .04, .05, glow('red', 5), axis='y')
    for k in range(4): box(x - .5 + k * .26, y + .1, 2.18, .2, .4, .3 + .03 * (k % 2), ['red', 'cream', 'teal', 'amber'][k], .02)


def panelling(W, tier):
    """Planks, with a rail along the top."""
    n = round(W / .8); many([(W * i / n, DEPTH - .015, 2.9, .04, .03, 2.9, 0, 0) for i in range(1, n)], [mat('#4a2c22', .9)], 0); box(W / 2, DEPTH - .06, 3.95, W, .12, .1, mat('#38222a', .5) if tier < 3 else mat('brass', .3, .5), .03)
    if tier == 3: cyl(W / 2, DEPTH - .16, 1.52, .022, W - .6, glow('#ffa030', 2.6), axis='x')


def booth(x, tier):
    """Quilted walls, a window and the good microphone: this is where the whole silo is spoken to."""
    y = DEPTH; w = 2.5; pad = mat({1: '#6d4a52', 2: '#8a3f5c', 3: '#a03f60'}[tier], .9, wear=.3); pad2 = mat({1: '#5f4048', 2: '#78344f', 3: '#8a3452'}[tier], .9, wear=.3); s = .5
    many([(x + (i - 2) * s, y - .06, 1.6 + j * s, s - .02, .14, s - .02, 0, (i + j) % 2) for i in range(5) for j in range(5)], [pad, pad2], .07, 3)
    box(x, y - .1, 1.24, w + .14, .16, .1, 'brass', .02); box(x, y - .1, 3.87, w + .14, .16, .1, 'brass', .02); [box(x + k * (w / 2 + .03), y - .1, 1.24, .1, .16, 2.7, 'brass', .02) for k in (-1, 1)]
    text('SILO', x, y - .2, 3.1, .42, glow('#ffd48a', {1: 1.2, 2: 3, 3: 5}[tier], dark='#b09a70'), .03); text('RADIO', x, y - .2, 2.66, .36, glow('#ffd48a', {1: 1.2, 2: 3, 3: 5}[tier], dark='#b09a70'), .03); light(x, y - .8, 3.0, 9, '#ffc070', 1.4)
    cyl(x - .1, 2.4, 0, .3, .06, 'ink'); cyl(x - .1, 2.4, 0, .035, 1.25, 'chrome'); microphone(x - .1, 2.4, 1.2, 1.35)


def silo_map(x, tier, w=5.6, h=2.35, z=1.6):
    """Every silo anybody has ever heard from, with a light for the ones that still answer."""
    y = DEPTH; fr = mat({1: 'steel_dark', 2: '#6b4028', 3: 'brass'}[tier], .4, 0 if tier < 3 else .5, wear=WEAR[tier]); box(x, y - .07, z, w, .14, h, fr, .05); f = y - .15; box(x, f, z + .12, w - .24, .03, h - .24, glow({1: '#1b3656', 2: '#16467c', 3: '#17509a'}[tier], {1: .5, 2: .8, 3: 1.1}[tier], dark='#16202e'), .01)
    a, b = w - .3, h - .3; X = lambda u: x + a * u; Z = lambda v: z + .15 + b * v; f -= .025; land = glow({1: '#2f5f7c', 2: '#2f78a8', 3: '#3088c4'}[tier], {1: .5, 2: .8, 3: 1.0}[tier], dark='#22323f')
    slab([(X(u), Z(v)) for u, v in ((-.46, .2), (-.36, .06), (-.2, .13), (-.06, .04), (.1, .16), (.2, .06), (.36, .12), (.46, .32), (.42, .6), (.46, .82), (.3, .94), (.14, .84), (-.04, .95), (-.24, .86), (-.42, .92), (-.45, .56))], f, .015, land, 0)
    grid = glow('#7fc4e8', .5, dark='#2c4250'); [box(X(-.4 + k * .2), f - .015, Z(0), .012, .008, b, grid, 0) for k in range(5)]; [box(x, f - .015, Z(v), a, .008, .012, grid, 0) for v in (.25, .5, .75)]
    home = (.02, .46); P = [(-.38, .3), (-.3, .74), (-.16, .42), (.1, .8), (.24, .3), (.34, .66), (.4, .4), (-.06, .16)]; on = {1: 2, 2: 5, 3: 8}[tier]
    for i, (u, v) in enumerate(P):
        px, pz = X(u), Z(v); lit = i < on
        if lit: pipe([(X(home[0]), f - .03, Z(home[1])), ((X(home[0]) + px) / 2, f - .03, (Z(home[1]) + pz) / 2 + .22), (px, f - .03, pz)], .016, glow('#ffb84a', 1.6, dark='#5a4630'), .9)
        box(px, f - .03, pz - .11, .16, .03, .2, glow('#ffd27a', 2.6) if lit else mat('#33506a', .6), .03); dome(px, f - .03, pz + .08, .08, glow('#ffd27a', 2.6) if lit else mat('#33506a', .6)); mark('blink', px, f - .06, pz, .13, 'amber') if lit and i % 2 else None
    px, pz = X(home[0]), Z(home[1]); cyl(px, f - .04, pz, .17, .03, glow('#ff6a4a', 2.6), axis='y'); [ring(px, f - .05, pz, r, .014, glow('#ff9a6a', 1.8)) for r in (.26, .38)]; mark('blink', px, f - .07, pz, .3, 'red')
    light(x, y - 1.0, z + h * .5, {1: 6, 2: 13, 3: 20}[tier], '#7fc4ff', w * .7, size_y=1.2, aim=(x, 0, .8)); mark('screen', x, f, z + h / 2, w * .4, 'sky')


def loop_aerial(x, tier, y=3.0, z=2.42, R=1.55):
    """The ear of the silo: eight sides of wood with half a mile of copper wound round it. It turns."""
    wd = mat({1: '#7d6448', 2: 'wood', 3: '#9a5a30'}[tier], .4, wear=WEAR[tier], coat=.3); cu = mat('copper', .3, .5); P = lambda r: [(x + math.sin(math.pi / 8 + k * math.pi / 4) * r, z + math.cos(math.pi / 8 + k * math.pi / 4) * r) for k in range(9)]
    for i, r in enumerate((R, R * .9, R * .8, R * .7)[:2 + tier]): p = P(r); pipe([(a, y - .06, b) for a, b in p], .035, cu, .04)
    for k in range(2): a = math.pi / 8 + math.pi / 4 + k * math.pi / 2; pipe([(x - math.sin(a) * R * 1.06, y, z - math.cos(a) * R * 1.06), (x + math.sin(a) * R * 1.06, y, z + math.cos(a) * R * 1.06)], .055, wd)
    for a, b in P(R)[:8]: cyl(a, y - .08, b, .09, .16, mat('cream', .25, coat=.5), axis='y', bevel=.03)
    cyl(x, y - .1, z, .24, .16, 'brass', axis='y', bevel=.04); ball(x, y - .2, z, .1, glow('#ffb84a', 3)); cyl(x, y, 0, .5, .16, 'steel_dark'); cyl(x, y, .1, .36, .62, mat('#3a5278' if tier > 1 else '#5b626a', .4, wear=WEAR[tier]), r2=.28); cyl(x, y, .5, .07, z - R - .4, 'brass'); wheel(x, y - .36, .46, .17); mark('spark', x, y, z + R, .12, 'amber')
    pipe([(x - .1, y + .1, .8), (x - .7, y + .4, 1.0), (x - 1.1, DEPTH - .2, 2.6), (x - 1.1, DEPTH - .2, 4.0)], .025, 'rubber', .3)


def lead_in(x0, x1, z=4.16, y=3.3):
    """The wire from the aerial to the big set, on china knobs."""
    n = max(2, round((x1 - x0) / 3.1)); s = (x1 - x0) / n
    for i in range(n + 1): cyl(x0 + s * i, y, z - .02, .075, H - z + .02, mat('cream', .25, coat=.5), bevel=.03)
    for i in range(n): a = x0 + s * i; pipe([(a + s * k / 8, y, z - .16 * (1 - (k / 4 - 1) ** 2)) for k in range(9)], .022, mat('copper', .3, .5), .01)


def stars(W):
    """Gold stars painted on the dark, for whoever sits up at night."""
    rnd = random.Random(21); y = DEPTH - .02; m = glow('#f0c860', .7, dark='#6a5a34')
    for i in range(80):
        x = W * (i + rnd.random()) / 80; z = rnd.uniform(1.8, 4.25); r = rnd.choice((.05, .06, .08, .12)); slab([(x + math.sin(k * math.pi / 4) * r * (1 if k % 2 == 0 else .38), z + math.cos(k * math.pi / 4) * r * (1 if k % 2 == 0 else .38)) for k in range(8)], y - .012, .02, m, 0)


def build(bays, tier):
    W, t = shell(bays, LOOK[tier], tier, panels=False, beams=False); ribs((0, 13.7, 17.6, 20.8, W), mat(t['trim'], .6, wear=WEAR[tier])); wash({1: 50, 2: 42, 3: 54}[tier], '#ffe9cc'); panelling(W, tier)
    if tier == 3: best(W, ('#f2e2c0', '#3f6fb8'))
    # the wall of sets, with the great receiver in the middle of it
    L = ['drawer', 'patch', 'valves', 'dial', 'lights']; full = tier > 1
    for x, mods, sd in ((2.5, L, 1), (3.95, ['speaker', 'meters', 'valves', 'scope'], 5), (5.4, ['drawer', 'reels', 'dial', 'valves'], 4), (11.3, ['speaker', 'patch', 'dial', 'valves'], 2), (12.75, ['drawer', 'scope', 'valves', 'meters', 'lights'], 3)):
        if not full and x in (3.95, 12.75): continue
        z = rack(x, mods if full else mods[:4], tier, 1.36, seed=sd)
        if tier == 3: tubes(x, 3.6, z + .06, 4, 1.05, tier, 1.25)
    if not full: shelf(4.0, w=1.3, h=2.5, seed=5); crate(12.6, 3.4, 0, .9, '#6d5a48'); crate(12.7, 3.5, .9, .6, '#7d6448', 10)
    cathedral(8.35, tier, 3.5, 4.02, 3.4); desk(8.75, 2.7, tier, -1, ('mic', 'lamp', 'log')); chair(7.0, 1.9, 'red', 90); on_air(12.0, 3.68, tier)
    booth(15.7, tier)
    # the other side: the tape machine, the map, the ear
    recorder(22.6, tier); clocks(22.6, 3.35, 3 if tier > 1 else 2); silo_map(28.3, tier)
    desk(28.0, 2.6, tier, -1, ('key', 'set')); chair(26.35, 1.9, 'teal', 90)
    if full: rack(32.55, ['speaker', 'dial', 'patch', 'valves'], tier, 1.36, seed=3)
    else: barrel(32.5, 3.4, m='#5b626a')
    loop_aerial(35.35, tier); lead_in(10.6, 35.2) if full else lead_in(29.0, 35.2)
    if tier == 1:
        for x in (4.0, 10.6, 21.4, 25.2, 32.4): bulb(x, 1.8, .6, 84)
    else:
        for x in (4.7, 10.55, 13.7, 21.0, 24.9, 31.7): bell_lamp(x, 1.75, .62, '#ffb961', 66 if tier == 2 else 72, '#c8402f' if tier == 2 else 'brass', .42)
    if tier == 3:
        stars(W); bulbs(21.2, 25.2, 2.6, 4.2, 9, .2, ('#ffc46a', '#ffd89a')); potplant(1.2, 3.4, 0, 1.9, 'brass', seed=2); potplant(24.3, 3.5, 0, 1.7, 'brass', seed=6); potplant(37.6, 3.2, 0, 1.6, 'brass', seed=4); rug(8.6, 1.5, 2.6, ('#a03f60', 'amber', '#223c70', 'cream'), 1.0, .32); rug(28.2, 1.5, 2.6, ('#a03f60', 'amber', '#223c70', 'cream'), 1.0, .32); cat(33.4, 2.3, 0, 1.1, '#4a4450', 'cream')
        tubes(32.55, 3.6, 2.98, 4, 1.05, tier, 1.25)
    front(crate, 1.0, .22, s=.5, m='wood' if tier > 1 else '#7d6448')
    post(7.05, 'type', 1.1); post(11.4, 'tend'); post(26.4, 'type', 1.1); post(33.9, 'tend')
    if tier > 1: post(3.4, 'work'); post(29.6, 'read', flip=True)
    if tier > 2: post(1.8, 'carry'); post(21.6, 'work')
    spot(14.75, 'talk'); spot(16.45, 'talk', flip=True)
