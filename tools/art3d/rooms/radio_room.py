"""radio_room: one enormous wireless with a lit dial, racks of valves either side, a chrome microphone and a pinned map."""
import kit
from props import *
from rooms.residences import books, bulbs, drape, many, mug

LOOK = dict(wall='#8f6044', dado='#6a3f2b', trim='#38222a', floor='#7a4f36', plan='boards', ceil='#54403a', fill='#ffc27a')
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
    c = m or ('#51645f' if tier < 3 else '#4b6a66'); h = .16; rnd = random.Random(seed); tall = dict(dial=.66, meters=.5, valves=.62, speaker=.86, patch=.62, lights=.4, scope=.8, drawer=.4, reels=1.0)
    H0 = sum(tall[k] for k in mods) + .3; box(x, y + .05, 0, w, .8, H0, mat(mixc(c, 'ink', .45), .5, wear=.3), .05)
    for s in (-1, 1): box(x + s * (w / 2 + .01), y - .38, .02, .09, .09, H0 + .03, mat('steel_dark', .4, wear=.3), .02)
    f = y - .36
    for i, k in enumerate(mods):
        q = tall[k]; mid = h + q / 2; face = mat(['#c9b48a', c, mixc(c, 'cream', .25)][(i + seed) % 3], .4, wear=.45 if tier == 1 else .2)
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


def wall_map(x, z, w, h, tier):
    """Where the other silos are, as far as anybody knows. Red thread between the pins."""
    y = DEPTH; box(x, y - .05, z, w + .18, .1, h + .18, mat('wood_dark', .4, coat=.3), .04); g = y - .115; z += .09; box(x, g, z, w, .03, h, mat('#e3cd98', .8, wear=.5), 0)
    blob = [(-.46, .16), (-.3, .06), (-.1, .12), (.08, .04), (.3, .12), (.45, .3), (.42, .55), (.46, .78), (.26, .92), (.02, .86), (-.18, .94), (-.4, .82), (-.44, .5)]; slab([(x + a * w, z + b * h) for a, b in blob], g - .03, .015, mat('#9db07a', .8), 0)
    slab([(x + a * w, z + b * h) for a, b in ((-.22, .55), (-.08, .5), (.02, .62), (-.02, .74), (-.18, .72))], g - .045, .015, mat('#6fa3b0', .7), 0); pipe([(x + a * w, g - .045, z + b * h) for a, b in ((-.02, .6), (.12, .46), (.1, .3), (.2, .1))], .014, mat('#6fa3b0', .7), .06)
    for a, b in ((.24, .62), (.31, .7), (.3, .52)): slab([(x + a * w - .08, z + b * h), (x + a * w + .08, z + b * h), (x + a * w, z + b * h + .14)], g - .05, .01, mat('#7d6248', .8), 0)
    P = [(-.34, .3), (-.3, .72), (.06, .78), (.36, .34), (.0, .24), (.14, .56)] + ([(-.12, .4), (.32, .82)] if tier > 1 else []); c = P[5]
    for i, (a, b) in enumerate(P):
        px, pz = x + a * w, z + b * h; ball(px, g - .09, pz, .05, mat(['red', 'yellow', 'blue'][i % 3], .3, coat=.5))
        if i != 5 and i % 2 == 0 or i == 1: pipe([(px, g - .085, pz), (x + c[0] * w, g - .085, z + c[1] * h)], .01, 'red', 0.01)
    if tier == 3: ball(x + c[0] * w, g - .1, z + c[1] * h, .07, glow('#ff6a4a', 6)); mark('blink', x + c[0] * w, g - .1, z + c[1] * h, .1, 'red')
    # a brass picture lamp
    q = z + h + .3; pipe([(x, y, q - .1), (x, y - .45, q), (x, y - .45, q - .08)], .022, 'brass', .1); cyl(x, y - .45, q - .1, .09, .7, 'brass', axis='x'); cyl(x, y - .47, q - .15, .05, .6, glow('#ffd590', 9), axis='x'); light(x, y - .7, q - .2, 16, '#ffcf8a', w * .6, size_y=.2, aim=(x, y, z + h * .4)); mark('lamp', x, y - .45, q - .15, .35, '#ffd590')


def on_air(x, z, tier, y=DEPTH - .1):
    box(x, y - .08, z, 1.25, .26, .46, mat('steel_dark', .4, coat=.3), .07); box(x, y - .22, z + .06, 1.1, .03, .34, glow('#d92a18', {1: .8, 2: 1.0, 3: 1.2}[tier], dark='#5c2620'), .03); text('ON AIR', x, y - .25, z + .13, .27, glow('#fff0d8', 5, dark='#a89a88'), .006); light(x, y - .6, z + .2, 7, '#ff6a4a', .8); mark('blink', x, y - .24, z + .23, .55, 'red')


def aerial(x, tier, y=3.6, z=3.3):
    """The lead in from the surface: a mast, china insulators, a coil."""
    cyl(x, y, z, .16, .12, 'ink'); [cyl(x, y, z + .12 + k * .13, .13 - .015 * k, .11, mat('cream', .2, coat=.6), bevel=.04) for k in range(4)]; cyl(x, y, z + .6, .03, H - z - .6, 'copper'); ball(x, y, z + .7, .07, 'copper'); mark('spark', x, y, z + .72, .1, 'amber')


def clocks(x, z, n=3):
    """What time it is in the silos that answer."""
    y = DEPTH
    for i in range(n):
        q = x + (i - (n - 1) / 2) * .66; cyl(q, y - .06, z, .26, .12, 'brass', axis='y'); cyl(q, y - .13, z, .21, .02, 'bone', axis='y'); a, b = .9 + i * 1.9, 2.6 + i * 1.3; pipe([(q, y - .15, z), (q + math.sin(a) * .16, y - .15, z + math.cos(a) * .16)], .014, 'ink'); pipe([(q, y - .15, z), (q + math.sin(b) * .1, y - .15, z + math.cos(b) * .1)], .018, 'ink'); box(q, y - .03, z - .46, .3, .04, .13, 'brass', .02)


def recorder(x, tier, y=3.65):
    """The tape machine. It keeps every word."""
    m = mat('#8a4a34', .35, wear=.3, coat=.3); box(x, y, 0, 1.6, .9, 1.0, m, .06); many([(x + s * .38, y - .46, .5, .68, .05, .76, 0, 0) for s in (-1, 1)], [mat('#6d3727', .4)], .03); o = box(x, y + .12, 1.0, 1.55, .62, 1.18, mat('#c9b48a', .4, wear=.35), .06); reels(x, y - .22, 1.72, .33); [knob(x - .55 + k * .22, y - .19, 1.13, .05, 'ink', 20 * k) for k in range(3)]; gauge(x + .5, y - .2, 1.17, .12, 20); mark('blink', x + .2, y - .22, 1.13, .05, 'red'); cyl(x + .2, y - .21, 1.13, .04, .05, glow('red', 5), axis='y')
    for k in range(4): box(x - .5 + k * .26, y + .1, 2.18, .2, .4, .3 + .03 * (k % 2), ['red', 'cream', 'teal', 'amber'][k], .02)


def panelling(W, tier):
    """Planks, with a rail along the top."""
    n = round(W / .8); many([(W * i / n, DEPTH - .015, 2.9, .04, .03, 2.9, 0, 0) for i in range(1, n)], [mat('#4a2c22', .9)], 0); box(W / 2, DEPTH - .06, 3.95, W, .12, .1, mat('#38222a', .5) if tier < 3 else mat('brass', .3, .5), .03)
    if tier == 3: cyl(W / 2, DEPTH - .16, 1.52, .022, W - .6, glow('#ffa030', 2.6), axis='x')


def build(bays, tier):
    W, t = shell(bays, LOOK, tier, panels=False); panelling(W, tier)
    if bays == 1:
        cathedral(2.95, tier, 2.2, 3.4); rack(1.1, ['drawer', 'dial', 'valves', 'meters', 'lights'], tier, 1.25, seed=1); aerial(1.1, tier, z=2.95)
        rack(4.75, ['speaker', 'patch', 'valves', 'dial'], tier, 1.2, seed=2); on_air(4.85, 3.4, tier); headphones(5.75, DEPTH - .16, 2.0, 1.1)
        desk(2.9, 1.7, tier, -1, ('mic', 'log')); chair(1.55, 1.9, 'red', 90); post(1.6, 'type', 1.1); post(3.95, 'read', flip=True); post(5.35, 'work', flip=True)
    elif bays == 2:
        rack(1.1, ['drawer', 'patch', 'valves', 'dial', 'lights'], tier, 1.3, seed=1); cathedral(3.0, tier, 2.3, 3.45); rack(4.85, ['speaker', 'meters', 'valves', 'dial', 'lights'], tier, 1.25, seed=2); aerial(1.1, tier, z=3.1); on_air(4.95, 3.55, tier)
        desk(3.35, 2.3, tier, -1, ('mic', 'lamp', 'log')); chair(1.75, 1.9, 'red', 90); post(1.8, 'type', 1.1); post(3.7, 'read'); post(5.2, 'work', flip=True)
        wall_map(8.85, 1.75, 2.3, 1.6, tier); recorder(11.5, tier); clocks(11.5, 3.35, 3) if tier > 1 else clocks(11.5, 3.35, 2); box(7.35, 3.7, 0, .9, .8, 1.3, mat('wood', .4, wear=.4), .05); [box(7.35, 3.28, .1 + k * .4, .74, .05, .34, mat('wood_dark', .4), .02) for k in range(3)]; [ball(7.35, 3.24, .27 + k * .4, .04, 'brass') for k in range(3)]; tubes(7.35, 3.6, 1.32, 3, .8, tier, 1.5)
        desk(9.6, 1.9, tier, 1, ('key', 'set')); chair(11.0, 1.9, 'teal', -90); post(10.95, 'type', 1.1, flip=True); post(7.5, 'talk'); post(9.4, 'read')
    elif bays == 3:
        wall_map(2.75, 1.75, 2.4, 1.65, tier); recorder(5.1, tier); clocks(5.1, 3.35, 3); box(.95, 3.7, 0, .9, .8, 1.3, mat('wood', .4, wear=.4), .05); tubes(.95, 3.6, 1.32, 3, .8, tier, 1.5)
        desk(3.4, 1.9, tier, -1, ('key', 'set')); chair(2.05, 1.9, 'teal', 90); post(2.1, 'type', 1.1); post(3.9, 'read'); post(5.4, 'work')
        rack(7.35, ['drawer', 'patch', 'valves', 'dial', 'lights'], tier, 1.35, seed=1); cathedral(9.45, tier, 2.6, 3.7); rack(11.55, ['speaker', 'meters', 'valves', 'dial', 'lights'], tier, 1.35, seed=2); aerial(7.35, tier, z=3.1); on_air(11.6, 3.55, tier)
        desk(9.9, 2.6, tier, -1, ('mic', 'lamp', 'log')); chair(8.15, 1.9, 'red', 90); post(8.2, 'type', 1.1); post(9.95, 'read'); post(11.5, 'work')
        rack(13.75, ['drawer', 'scope', 'valves', 'meters', 'lights'], tier, 1.35, seed=4); rack(15.2, ['speaker', 'dial', 'patch', 'valves'], tier, 1.35, seed=3); booth(17.35, tier); post(13.9, 'tend'); post(15.4, 'work', flip=True); post(17.5, 'talk', flip=True)
    else:
        wall_map(2.75, 1.75, 2.4, 1.65, tier); recorder(5.1, tier); clocks(5.1, 3.35, 3); box(.95, 3.7, 0, .9, .8, 1.3, mat('wood', .4, wear=.4), .05); tubes(.95, 3.6, 1.32, 3, .8, tier, 1.5)
        desk(3.4, 1.9, tier, -1, ('key', 'set')); chair(2.05, 1.9, 'teal', 90); post(2.1, 'type', 1.1); post(3.9, 'read'); post(5.4, 'work')
        rack(7.2, ['drawer', 'patch', 'valves', 'dial', 'lights'], tier, 1.3, seed=1); cathedral(9.2, tier, 2.5, 3.7); rack(11.2, ['speaker', 'meters', 'valves', 'dial', 'lights'], tier, 1.3, seed=2); aerial(7.2, tier, z=3.1); on_air(11.25, 3.55, tier)
        desk(9.3, 2.3, tier, -1, ('mic', 'lamp', 'log')); chair(7.7, 1.9, 'red', 90); post(7.75, 'type', 1.1); post(9.6, 'read'); post(11.3, 'work', flip=True)
        rack(13.65, ['drawer', 'reels', 'dial', 'valves'], tier, 1.3, seed=5); rack(15.05, ['speaker', 'patch', 'scope', 'lights'], tier, 1.3, seed=3); rack(16.45, ['drawer', 'dial', 'valves', 'meters', 'lights'], tier, 1.3, seed=4); post(14.3, 'tend'); post(15.9, 'work'); post(17.5, 'read', flip=True); shelf(18.15, w=1.5, h=2.7, seed=5)
        booth(21.3, tier); recorder(23.8, tier); aerial(18.15, tier, z=2.8); post(19.2, 'idle'); post(21.7, 'talk', flip=True); post(24.0, 'work', flip=True)
    if tier == 3:       # spares, lit, along the tops of the racks
        for q, z in {1: ((4.75, 3.02),), 2: ((4.85, 2.92),), 3: ((11.55, 3.0), (13.75, 3.2), (15.2, 3.1)), 4: ((11.2, 2.98), (13.65, 3.05), (15.05, 3.05), (16.45, 2.95))}[bays]: tubes(q, 3.6, z, 4, 1.0, tier, 1.2)
    for b in range(bays):
        q = b * BAY + (3.2 if bays % 2 or b % 2 == 0 else 3.4); bell_lamp(q, 1.75, .62, '#ffb961', 58, 'brass' if tier == 3 else 'orange', .4); light(q, 1.0, H - .3, 30, '#ffcf9a', 2.4)


def booth(x, tier):
    """Quilted walls, a window and the good microphone: this is where the whole silo is spoken to."""
    y = DEPTH; w = 2.5; pad = mat('#b4553a', .9, wear=.3); pad2 = mat('#9c4632', .9, wear=.3); s = .5
    many([(x + (i - 2) * s, y - .06, 1.6 + j * s, s - .02, .14, s - .02, 0, (i + j) % 2) for i in range(5) for j in range(5)], [pad, pad2], .07, 3)
    box(x, y - .1, 1.24, w + .14, .16, .1, 'brass', .02); box(x, y - .1, 3.87, w + .14, .16, .1, 'brass', .02); [box(x + k * (w / 2 + .03), y - .1, 1.24, .1, .16, 2.7, 'brass', .02) for k in (-1, 1)]
    text('SILO', x, y - .2, 3.1, .42, glow('#ffd48a', {1: 1.2, 2: 3, 3: 5}[tier], dark='#b09a70'), .03); text('RADIO', x, y - .2, 2.66, .36, glow('#ffd48a', {1: 1.2, 2: 3, 3: 5}[tier], dark='#b09a70'), .03); light(x, y - .8, 3.0, 9, '#ffc070', 1.4)
    cyl(x - .1, 2.4, 0, .3, .06, 'ink'); cyl(x - .1, 2.4, 0, .035, 1.25, 'chrome'); microphone(x - .1, 2.4, 1.2, 1.35)
