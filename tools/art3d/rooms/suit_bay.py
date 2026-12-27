"""suit_bay: yellow env-suits in lit lockers, a rack of air, and a bench where they are patched."""
from props import *

THEME = dict(THEMES['surface'], wall='#d6ae62', dado='#80502f', trim='#3b2b2c', floor='#77726a', plan='plates', ceil='#6b5c4c')
WEAR = {1: .9, 2: .5, 3: .25}
SUIT = '#f0b428'


def soft(o, k=.12):
    for e in o.data.attributes['crease_edge'].data: e.value = k
    return o


def helmet(x, y, z, r=.33, band='orange'):
    """A round glass helmet on its collar."""
    cyl(x, y, z, r * .92, .1, mat('steel', .35, .3), bevel=.03); cyl(x, y, z + .08, r * .84, .07, mat(band, .4), bevel=.02)
    ball(x, y, z + .1 + r * .82, r, glass('#e2f4f2', .2)); ball(x, y + .03, z + .1 + r * .8, r * .8, mat('#5d8f96', .4), sy=.6)
    ball(x - r * .42, y - r * .78, z + .1 + r * 1.22, r * .15, glow('#ffffff', 1.4), sx=1, sy=.3, sz=1.5); ball(x + r * .4, y - r * .85, z + .1 + r * .5, r * .08, glow('#ffffff', 1.0), sy=.3)


def suit(x, y, z, c=SUIT, patch=None, s=1.0, helm=False, arms=.1):
    """An env-suit, hung or standing. z is the soles of its boots; it is 2.1 tall without its helmet."""
    m = mat(c, .55, wear=.35, coat=.15); w = mat('cream', .5); d = mat('#3a3f46', .5, coat=.2); st = mat('steel', .35, .3)
    ball(x, y, z + 1.5 * s, .4 * s, m, sx=1.0, sy=.72, sz=1.12); ball(x, y, z + 1.12 * s, .36 * s, m, sx=1.0, sy=.72, sz=.8)
    for k in (-1, 1):
        pipe([(x + k * .17 * s, y, z + 1.05 * s), (x + k * .19 * s, y, z + .22 * s)], .155 * s, m); cyl(x + k * .19 * s, y, z + .3 * s, .17 * s, .08 * s, w, bevel=.02); cyl(x + k * .19 * s, y, z + .06 * s, .15 * s, .24 * s, d, bevel=.05); ball(x + k * .19 * s, y - .1 * s, z + .08 * s, .15 * s, d, sy=1.35, sz=.62)
        pipe([(x + k * .34 * s, y, z + 1.74 * s), (x + k * (.48 + arms * .6) * s, y - .04, z + 1.4 * s), (x + k * (.5 + arms) * s, y - .1, z + .95 * s)], .115 * s, m, bend=.25)
        cyl(x + k * (.5 + arms * .85) * s, y - .08, z + 1.02 * s, .13 * s, .07 * s, w, bevel=.02); ball(x + k * (.5 + arms) * s, y - .11, z + .86 * s, .135 * s, d, sz=1.15)
    cyl(x, y, z + 1.17 * s, .385 * s, .1 * s, mat('leather', .5), bevel=.02).scale.y = .76
    box(x, y - .29 * s, z + 1.38 * s, .36 * s, .12, .26 * s, st, .03); [cyl(x + (k - 1) * .1 * s, y - .29 * s - .07, z + 1.56 * s, .028, .03, glow(q, 2.2), axis='y', seg=12) for k, q in enumerate(('red', 'amber', 'mint'))]; box(x, y - .29 * s - .07, z + 1.42 * s, .26 * s, .02, .07 * s, 'ink', .005)
    cyl(x, y, z + 1.9 * s, .27 * s, .12 * s, st, bevel=.03); cyl(x, y, z + 2.0 * s, .24 * s, .05 * s, mat('orange', .4), bevel=.015)
    pipe([(x + .16 * s, y - .32 * s, z + 1.5 * s), (x + .34 * s, y - .36 * s, z + 1.68 * s), (x + .24 * s, y - .15, z + 1.95 * s)], .035 * s, d)
    if patch: box(x + .2 * s, y - .235 * s, z + 1.02 * s, .2 * s, .05, .17 * s, mat(patch, .7), .02, tilt=12)
    if helm: helmet(x, y, z + 2.02 * s, .33 * s)


def locker_row(x, n, tier, empty=(), w=1.32, h=3.62):
    """The hero: open lockers, each with its own lamp, a suit and a helmet over it."""
    f = mat('#2f5f6e', .4, .15, wear=WEAR[tier], coat=.25); y0, y1 = 3.0, DEPTH - .06; tw = n * w
    for i in range(n + 1): box(x - tw / 2 + i * w, (y0 + y1) / 2, 0, .12, y1 - y0, h, f, .03)
    box(x, (y0 + y1) / 2, h, tw + .2, y1 - y0 + .1, .16, f, .05); box(x, y0 + .06, h - .26, tw, .1, .28, f, .03); box(x, (y0 + y1) / 2, 0, tw, y1 - y0, .22, f, .03); box(x, y0 - .01, .03, tw, .03, .14, mat('yellow', .5, wear=WEAR[tier]), .01)
    if tier == 3: box(x, y0 - .03, h + .02, tw, .04, .06, glow('#ffb03a', 4), .01); box(x, y0 - .04, .19, tw, .04, .04, glow('#ffb03a', 4), .01)
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * w; off = tier == 1 and i in empty
        box(cx, y1 - .02, .2, w - .1, .06, h - .3, mat('#dfe7da' if not off else '#8f9a94', .6, wear=WEAR[tier] * .5), 0)
        box(cx, y1 - .42, 2.66, w - .12, .75, .06, f, .015)
        cyl(cx, y0 - .02, h - .12, .11, .05, 'cream', axis='y'); cyl(cx, y0 - .05, h - .12, .05, .03, glow('#ff9a3a' if off else '#58d88a', 2), axis='y')
        if off: helmet(cx, y1 - .45, 2.72, .28, 'teal') if i % 2 else cloth(cx, y1 - .4, 2.72, .7, .45, mat('orange', .9), .12, .1); pipe([(cx, y1 - .3, 2.62), (cx, y1 - .3, 2.42), (cx + .12, y1 - .3, 2.36)], .025, 'steel', bend=.06); boots(cx, y1 - .5); continue
        suit(cx, y1 - .5, .24, SUIT if (i + n) % 4 != 2 else '#e8862e', [None, 'teal', None, 'red'][i % 4], 1.06, arms=.0)
        helmet(cx, y1 - .45, 2.72, .3, ['orange', 'teal', 'red'][i % 3])
        cyl(cx, y0 + .2, h - .3, .055, w - .4, glow('#ffe6ae', 7), axis='x'); light(cx, y0 + .1, h - .36, 4, '#ffeec4', w * .7, size_y=.12, aim=(cx, y1, 2.6)); light(cx, y0 + .2, 2.55, 9, '#ffeec4', w * .7, size_y=.12, aim=(cx, y1, 1.0)); mark('lamp', cx, y0 + .2, h - .3, w * .4, '#ffe9b8')


def boots(x, y, m='#3a3f46', s=1.0, z=.22):
    for k in (-1, 1): cyl(x + k * .15 * s, y, z, .1 * s, .36 * s, mat(m, .45, coat=.3), r2=.12 * s); ball(x + k * .15 * s, y - .1, z + .08 * s, .13 * s, mat(m, .45, coat=.3), sy=1.35, sz=.7); cyl(x + k * .15 * s, y, z + .32 * s, .13 * s, .05, 'yellow')


def air_tank(x, y, z, c='mint', h=.95, r=.2):
    m = mat(c, .3, wear=.3, coat=.5); cyl(x, y, z, r, h, m, bevel=.05); dome(x, y, z + h, r, m, .8); cyl(x, y, z + h * .62, r + .012, .14, mat('orange' if c != 'orange' else 'cream', .4), bevel=.01)
    cyl(x, y, z + h + r * .7, .055, .14, 'brass'); cyl(x + .06, y, z + h + r * .7 + .1, .045, .2, 'brass', axis='x', seg=16)


def air_rack(x, n, tier, y=3.55):
    """Air, in two rows, with a gauge for each pair and a hose to fill them."""
    w = n * .5 + .2; f = mat('#2f5f6e', .4, .15, wear=WEAR[tier]); rnd = random.Random(7)
    for s in (-1, 1): box(x + s * w / 2, y, 0, .1, .8, 3.3, f, .02)
    for r in range(2):
        z = .22 + r * 1.55; box(x, y, z - .08, w, .8, .1, f, .02); box(x, y - .33, z + .62, w, .06, .1, mat('yellow', .45, wear=WEAR[tier]), .02)
        for i in range(n):
            if tier == 1 and (r, i) in ((1, n - 2), (0, 1)): continue
            air_tank(x + (i - (n - 1) / 2) * .5, y, z + .02, ['mint', 'mint', 'cream', 'mint', 'teal'][(i + r) % 5])
    box(x, y, 3.28, w + .1, .8, .1, f, .03)
    for i in range(max(2, n // 2)): gauge(x + (i - (max(2, n // 2) - 1) / 2) * .55, y - .32, 3.55, .17, rnd.randint(-60, 70))
    pipe([(x - w / 2 + .2, y - .1, 3.55), (x + w / 2 - .1, y - .1, 3.55)], .05, 'brass')
    ring(x + w / 2 + .42, DEPTH - .2, 2.5, .34, .05, 'rubber'); ring(x + w / 2 + .42, DEPTH - .26, 2.5, .27, .05, mat('red', .5)); ring(x + w / 2 + .42, DEPTH - .2, 2.48, .4, .045, 'rubber'); mark('steam', x, y - .4, 3.3, .2)


def sewing(x, y, z, s=1.0):
    """A black and gold machine that has gone through more rubber than cloth."""
    k = mat('#22303a', .22, coat=.8); b = mat('brass', .25, .75)
    box(x, y, z, 1.15 * s, .46 * s, .12 * s, mat('wood', .4, coat=.4), .03); box(x, y, z + .11 * s, 1.05 * s, .38 * s, .08 * s, k, .03)
    box(x + .36 * s, y, z + .18 * s, .22 * s, .26 * s, .46 * s, k, .08); box(x, y, z + .56 * s, .92 * s, .24 * s, .2 * s, k, .09); box(x - .38 * s, y, z + .38 * s, .17 * s, .22 * s, .36 * s, k, .06)
    cyl(x - .38 * s, y, z + .19 * s, .018 * s, .2 * s, 'chrome'); box(x - .38 * s, y, z + .2 * s, .12 * s, .12 * s, .025 * s, 'chrome', .005)
    cyl(x + .52 * s, y, z + .62 * s, .19 * s, .06 * s, k, axis='x', bevel=.02); ring(x + .56 * s, y, z + .62 * s, .17 * s, .025 * s, b, axis='x'); cyl(x + .2 * s, y, z + .76 * s, .055 * s, .16 * s, mat('red', .6)); cyl(x - .02 * s, y, z + .76 * s, .055 * s, .16 * s, mat('teal', .6))
    box(x + .02 * s, y - .125 * s, z + .63 * s, .5 * s, .02, .05 * s, b, .01); ring(x + .36 * s, y - .135 * s, z + .4 * s, .06 * s, .012 * s, b)
    pipe([(x + .2 * s, y, z + .92 * s), (x - .1 * s, y - .02, z + .86 * s), (x - .38 * s, y - .05, z + .74 * s), (x - .38 * s, y - .02, z + .4 * s)], .008, 'red')


def patch_bench(x, w, tier, y=3.2, big=False):
    """The patching bench: machine, a suit under the needle, thread, and rolls of yellow above."""
    f = mat('#2f5f6e', .4, .15, wear=WEAR[tier]); h = 1.05; box(x, y, h - .12, w, .95, .13, mat('wood', .42, wear=.5, coat=.3), .04)
    for s in (-1, 1): box(x + s * (w / 2 - .12), y, 0, .14, .8, h - .12, f, .03)
    box(x + w / 2 - .5, y, .12, .75, .8, h - .24, f, .04); [box(x + w / 2 - .5, y - .42, .2 + k * .25, .62, .04, .2, mat('amber', .45, wear=WEAR[tier]), .02) or ball(x + w / 2 - .5, y - .46, .3 + k * .25, .035, 'brass') for k in range(3)]
    sx = x - w * .12; sewing(sx, y, h, 1.15 if w < 2.4 else 1.3); m = mat(SUIT, .6, wear=.3)
    soft(cloth(sx - .75, y - .1, h - .02, .95, .75, m, .1, .12, 6), .3); slab([(sx - 1.05, h - .5), (sx - .5, h - .62), (sx - .46, h + .06), (sx - 1.1, h + .06)], y - .56, .06, m, .02); box(sx - .78, y - .6, h - .35, .24, .04, .2, 'teal', .02, tilt=8)
    if w > 2.6: helmet(x + w * .36, y, h, .3, 'red')
    # rolls of cloth and reels of thread
    z = 2.62; box(x, DEPTH - .3, z, w, .5, .08, 'wood', .02); [box(x + s * w * .4, DEPTH - .2, z - .2, .07, .3, .22, 'steel_dark', .02) for s in (-1, 1)]
    n = int(w / .4); rnd = random.Random(3)
    for i in range(n):
        cx = x - w / 2 + .24 + i * (w - .4) / max(1, n - 1); c = [SUIT, 'orange', SUIT, 'cream', SUIT, 'teal'][i % 6]; cyl(cx, DEPTH - .32, z + .24, .165, .5, mat(c, .75), axis='y', bevel=.03); cyl(cx, DEPTH - .59, z + .24, .05, .04, 'wood_dark', axis='y')
        if i < n - 1: q = cx + (w - .4) / max(1, n - 1) / 2; cyl(q, DEPTH - .32, z + .52, .165, .5, mat(['orange', SUIT, 'teal', SUIT][i % 4], .75), axis='y', bevel=.03); cyl(q, DEPTH - .59, z + .52, .05, .04, 'wood_dark', axis='y')
    for i in range(int(w / .3)): cx = x - w / 2 + .2 + i * .3; cyl(cx, DEPTH - .16, 1.95, .02, .14, 'steel', axis='y', bevel=0); cyl(cx, DEPTH - .2, 1.98, .07, .22, mat(rnd.choice(['red', 'teal', 'cream', 'orange', 'plum', 'yellow']), .7), bevel=.01, seg=20)
    pipe([(x + w / 2 - .25, y + .3, h), (x + w / 2 - .25, y + .3, h + .75), (sx + .5, y - .15, h + 1.15)], .035, 'brass', bend=.2); cyl(sx + .42, y - .18, h + .98, .22, .2, mat('orange', .35, coat=.5), r2=.08); ball(sx + .42, y - .18, h + 1.0, .1, glow('#ffd58a', 13)); light(sx + .42, y - .25, h + .92, 12, '#ffd08a', .2, 'POINT'); mark('lamp', sx + .42, y - .2, h + 1.0, .22, '#ffd58a')


def test_tube(x, tier, y=3.1):
    """A suit blown up in a glass tube to see where it hisses."""
    f = mat('#2f5f6e', .4, .15, wear=WEAR[tier], coat=.25); cyl(x, y, 0, 1.0, .5, f, bevel=.08); cyl(x, y, .5, .93, .1, mat('yellow', .4, wear=WEAR[tier])); cyl(x, y, 3.42, 1.0, .5, f, bevel=.1); cyl(x, y, 3.34, .93, .1, mat('yellow', .4, wear=WEAR[tier]))
    cyl(x, y, 3.3, .75, .04, glow('#bff5e6', 5)); light(x, y, 3.25, 26, '#c8fff0', .9, aim=(x, y, 0)); cyl(x, y, .6, .78, .02, glow('#6fe0c8', 1.5)); mark('lamp', x, y, 3.3, .7, '#bff5e6'); mark('bubble', x, y - .7, .8, .8, 'mint')
    suit(x, y, .62, SUIT, 'red', 1.0, helm=True, arms=.18); cyl(x, y, .6, .9, 2.75, glass('#c8f0ea', .1)); [cyl(x + s * .88, y - .1, .6, .04, 2.75, 'steel') for s in (-1, 1)]
    pipe([(x + .3, y, 3.9), (x + .3, y, H)], .12, 'brass'); gauge(x - .4, y - .98, .27, .17, 50); wheel(x + .3, y - .96, .27, .17)


def helmet_shelf(x, z, n):
    box(x, DEPTH - .35, z, n * .78, .6, .08, 'wood', .02); [box(x + s * n * .3, DEPTH - .2, z - .2, .07, .3, .22, 'steel_dark', .02) for s in (-1, 1)]
    for i in range(n): helmet(x + (i - (n - 1) / 2) * .76, DEPTH - .38, z + .08, .3, ['red', 'teal', 'orange'][i % 3])


def chest(x, tier, y=3.45):
    """Drawers of gloves and gaskets, boots along the top."""
    box(x, y, 0, 2.3, .85, .95, mat('#2f5f6e', .4, .15, wear=WEAR[tier]), .05); box(x, y, .93, 2.4, .92, .08, mat('wood', .45, wear=.4, coat=.3), .02)
    for i in range(3):
        for k in range(2): box(x + (i - 1) * .74, y - .43, .1 + k * .42, .66, .05, .36, mat('amber', .45, wear=WEAR[tier]), .03); box(x + (i - 1) * .74, y - .47, .27 + k * .42, .22, .04, .06, 'brass', .01)
    boots(x - .7, y, z=1.01, s=1.05); boots(x + .05, y, '#8a4a2c', 1.05, 1.01); air_tank(x + .78, y, 1.01, 'orange', .55, .17)


def outside_map(x, z=1.55):
    """The way there and, in red, the way back."""
    y = DEPTH - .06; box(x, y, z, 2.2, .04, 1.2, mat('#e6d3a0', .85, wear=.4), .01); slab([(x - .9, z + .2), (x - .3, z + .12), (x - .1, z + .5), (x - .5, z + .8), (x - .95, z + .65)], y - .04, .01, mat('#a8b98a', .85), 0); slab([(x + .2, z + .15), (x + .9, z + .2), (x + .95, z + .7), (x + .45, z + .55)], y - .04, .01, mat('#c98f5a', .85), 0)
    pipe([(x - .8, y - .05, z + .95), (x - .2, y - .05, z + .7), (x + .25, y - .05, z + .9), (x + .75, y - .05, z + .45)], .02, 'red', bend=.2); cyl(x + .75, y - .06, z + .45, .06, .03, 'red', axis='y')


def sign(x, z=3.42, w=2.5):
    y = DEPTH - .07; box(x, y, z, w, .07, .46, mat('#2f5f6e', .45, wear=.4), .04); text('CHECK YOUR SEALS', x, y - .05, z + .15, .23, 'cream', .01)


def proud(x):
    """The first suit that ever came home, under its own light."""
    box(x, 3.5, 0, 1.1, .9, .5, mat('wood_dark', .4, coat=.4), .05); box(x, 3.04, .14, .6, .03, .2, 'brass', .02); suit(x, 3.55, .5, '#efe2c4', 'red', 1.0, helm=True, arms=.12); bell_lamp(x, 3.0, .5, power=22, shade='orange', r=.26)


def seat(x, y=.95):
    cyl(x, y, 0, .24, .05, 'steel_dark'); cyl(x, y, 0, .05, .42, 'chrome'); cyl(x, y, .4, .26, .11, mat('orange', .4, coat=.3), bevel=.05)


def build(bays, tier):
    W, t = shell(bays, THEME, tier)
    plan = {1: ['small'], 2: ['lockers', 'benchair'], 3: ['lockers', 'tube', 'benchair'], 4: ['lockers', 'bench', 'tube', 'lockers2']}[bays]
    pipe([(0, DEPTH - .2, 4.12), (W, DEPTH - .2, 4.12)], .08, mat('teal', .35, .3, wear=.4))
    for b, what in enumerate(plan):
        o = b * BAY
        if what == 'small':
            locker_row(2.2, 2, tier); patch_bench(4.55, 1.85, tier); seat(5.0)
            post(1.4, 'idle'); post(3.2, 'talk', flip=False); post(5.0, 'sit', y=.95, flip=True)
        elif what == 'lockers':
            locker_row(o + 3.3, 4, tier, empty=(2,)); front(helmet, o + 5.75, .28, 0, .27, 'teal') if bays > 1 else None; post(o + 1.4, 'idle'); post(o + 3.2, 'talk'); post(o + 4.8, 'talk', flip=True)
        elif what == 'benchair':
            air_rack(o + 1.45, 4, tier); patch_bench(o + 4.35, 2.75, tier); sign(o + 4.35, 3.5); seat(o + 4.95)
            post(o + 1.4, 'idle'); post(o + 3.2, 'idle'); post(o + 4.95, 'sit', y=.95, flip=True)
        elif what == 'bench':
            patch_bench(o + 2.6, 3.2, tier); helmet_shelf(o + 5.25, 2.6, 2); box(o + 5.2, 3.5, 0, 1.3, .8, .8, mat('#2f5f6e', .4, wear=WEAR[tier]), .05); boots(o + 5.2, 3.4, z=.8, s=1.1); seat(o + 3.3); sign(o + 2.6, 3.5)
            post(o + 1.4, 'talk'); post(o + 3.3, 'sit', y=.95, flip=True); post(o + 4.9, 'idle', flip=True)
        elif what == 'tube':
            test_tube(o + 1.95, tier)
            if bays == 4: air_rack(o + 4.35, 4, tier)
            else: helmet_shelf(o + 4.4, 3.0, 3); chest(o + 4.4, tier); outside_map(o + 4.4)
            post(o + 1.45, 'idle'); post(o + 3.2, 'talk', flip=True); post(o + 4.9, 'idle', flip=True)
        else:
            locker_row(o + 2.75, 3, tier, empty=(1,))
            if tier == 3: proud(o + 5.3)
            else: box(o + 5.3, 3.5, 0, 1.0, .9, 1.0, mat('wood', .5, wear=.5), .05); potplant(o + 5.3, 3.45, 1.0, 1.25, 'orange', seed=2)
            post(o + 1.45, 'talk'); post(o + 3.2, 'idle', flip=True); post(o + 4.9, 'idle', flip=True)
        if tier == 3:
            if what in ('small', 'benchair'): bell_lamp(o + 5.4, 2.0, .6, power=26, shade='orange', r=.3)
            elif what == 'bench': bell_lamp(o + 5.2, 2.6, .6, power=26, shade='orange', r=.3)
        if tier > 1 and what in ('bench', 'benchair'): cage_lamp(o + 2.95 if what == 'benchair' else o + .6, 3.6, power=14)
        tube_lamp(o + 3.2, 1.6, 2.2, color='#ffe2ae', power=85)
    for px in range(int(W / .9)): box(.75 + px * .9, 1.75, 0, .55, .1, .012, mat('yellow', .6, wear=.8), 0)
