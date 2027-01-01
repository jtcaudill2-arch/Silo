"""armory: a lit rack behind a steel gate, a target as tall as a person, and a grinding wheel throwing sparks."""
from mathutils import Matrix

from rooms.things import *

THEME = {1: dict(THEMES['security'], wall='#7d7a76', dado='#5c5450', trim='#38322f', floor='#6a625a', plan='slabs', ceil='#4c4844'),
         2: dict(THEMES['security'], wall='#73818f', dado='#8a332e', trim='#2c343d', floor='#747a82', plan='slabs', ceil='#49525c'),
         3: dict(THEMES['security'], wall='#7f90a0', dado='#9c332d', trim='#2a323c', floor='#8a8f96', plan='tiles', ceil='#525e6a')}
FRAME = {1: '#5d5a56', 2: '#3d4854', 3: '#3a4653'}
WEAR = {1: .85, 2: .45, 3: .2}


# Where a set hangs once somebody has it. The room is drawn with its racks empty; extras.py draws the things.
RACK = dict(x=(5.5, 7.47, 9.44), z=dict(rifles=2.87, magnetic=2.27, autoguns=1.67), s=.74)
STANDS = dict(x=(13.65, 15.05), y=3.45, z=.98)
SHELF = dict(x=(1.12, 1.95, 2.78), y=3.4, z=1.83)


def spin(objs, x, y, deg):
    """Turn a finished thing about its own upright axis."""
    a = math.radians(deg); c, n = math.cos(a), math.sin(a); R = Matrix.Rotation(a, 3, 'Z')
    for o in objs:
        dx, dy = o.location.x - x, o.location.y - y; o.location.x, o.location.y = x + dx * c - dy * n, y + dx * n + dy * c
        o.rotation_euler = (R @ o.rotation_euler.to_matrix()).to_euler()


def rifle(x, y, z, s=1.0, kind=0, flip=False):
    """A long gun side on, fat enough to read from across the silo. x, z is the middle of the receiver."""
    k = -1 if flip else 1; made = []
    wood = mat(['wood', '#8c4f2c', 'olive', '#c08a4a', 'cream'][kind % 5], .4, wear=.35, coat=.4); st = mat('#39424c' if kind != 4 else '#5a6f8a', .32, .4); hi = mat('steel', .3, .5)
    def P(pts, dy, t, m, b=.025): made.append(slab([(px * k * s, pz * s) for px, pz in (pts if k > 0 else pts[::-1])], dy * s, t * s, m, b * s))
    def B(px, pz, l, r, m): made.append(cyl(px * k * s, 0, pz * s, r * s, l * s, m, axis='x', bevel=.01 * s, seg=20))
    P([(-1.0, -.34), (-1.0, .12), (-.3, .16), (-.26, -.06), (-.6, -.16)], -.08, .16, wood, .05); P([(-1.05, -.35), (-1.05, .13), (-.98, .13), (-.98, -.35)], -.09, .18, 'rubber', .02)
    P([(-.32, -.1), (-.36, .18), (.32, .18), (.32, -.08)], -.09, .18, st, .04)
    P([(-.22, -.06), (-.34, -.38), (-.16, -.4), (-.04, -.06)], -.06, .12, wood, .04)
    B(.8, .09, 1.1, .055, st); B(1.32, .09, .14, .08, st)
    if kind % 5 != 3: P([(.32, -.08), (.32, .15), (.92, .13), (.92, -.03)], -.095, .19, wood, .05)
    if kind % 5 == 0: P([(.03, -.06), (.12, -.5), (.32, -.44), (.24, -.06)], -.055, .11, st, .025)
    elif kind % 5 == 1: B(.05, .33, .56, .08, st); B(.32, .33, .08, .105, hi); B(-.22, .33, .08, .1, hi); P([(-.02, .15), (-.02, .28), (.1, .28), (.1, .15)], -.04, .08, st, .01)
    elif kind % 5 == 2: made.append(cyl(.12 * k * s, 0, -.24 * s, .23 * s, .18 * s, st, axis='y', bevel=.03 * s)); made.append(cyl(.12 * k * s, -.1 * s, -.24 * s, .08 * s, .04 * s, hi, axis='y', bevel=.01))
    elif kind % 5 == 3: B(.62, -.05, .75, .06, st); P([(.42, -.15), (.42, .06), (.85, .06), (.85, -.15)], -.105, .21, wood, .05)
    else:
        for i in range(4): B(.45 + i * .16, .09, .06, .1, glow('#6fe0d0', 2.2))
        B(0, .3, .5, .07, st)
    P([(1.16, .12), (1.16, .26), (1.26, .12)], -.02, .04, st, .005)
    for q in made: q.location = (x + q.location.x, y + q.location.y, z + q.location.z)


def cage(x, w, tier, y0=3.0, h=3.55, cols=2, sign=None):
    """The hero: rifles on a lit board, behind steel mesh with its gate slid open."""
    f = mat(FRAME[tier], .4, .2, wear=WEAR[tier]); yb = DEPTH - .1
    box(x, yb, .3, w, .1, h - .35, mat('#ecd3a0', .6, wear=WEAR[tier] * .5), .02)
    # three rows of pegs for what has been won, each with its board to write on, and the old pipe guns at the bottom
    for cx in RACK['x']:
        for z in RACK['z'].values(): [cyl(cx + dx, yb - .14, z - .04, .04, .2, 'brass' if tier == 3 else 'steel_dark', axis='y', bevel=.01) for dx in (-.32, .36)]; [ball(cx + dx, yb - .25, z - .04, .06, mat('#a3322c', .4, coat=.4)) for dx in (-.32, .36)]
        rifle(cx, yb - .16, h - 2.35, RACK['s'], 3)
    for z in RACK['z'].values(): box(x + .35, yb - .07, z - .3, w - 1.2, .06, .05, mat('wood', .5, wear=.5), .015)
    for px in (x - w / 2 - .06, x + w / 2 + .06): box(px, (y0 + yb) / 2, 0, .12, yb - y0 + .1, h, f, .03)
    g = x - w / 2 + w * (.12 if cols == 3 else .22)
    for px in (x - w / 2, x + w / 2, g): box(px, y0, 0, .14, .14, h, f, .03)
    box(x, y0, h - .02, w + .36, .22, .3, f, .05); box(x, (y0 + yb) / 2, h + .02, w + .2, yb - y0, .1, f, .02)
    box(x, y0 - .16, h + .02, 3.3, .1, .52, mat({1: '#8a7a66', 2: '#a3322c', 3: '#b5342c'}[tier], .5, wear=WEAR[tier]), .04); text(sign, x, y0 - .24, h + .12, .36, mat('#f4e6c8' if tier > 1 else '#2c2622', .5), .012)
    # the gate, slid back over the first fifth
    mx0, mx1 = x - w / 2 + .05, g - .05; ww = mx1 - mx0; wire = mat('#8a94a0', .35, .4); n = max(3, round(ww / .2))
    for i in range(1, n): cyl(mx0 + ww * i / n, y0, .1, .02, h - .1, wire, bevel=0, seg=8)
    for i in range(1, 8): box((mx0 + mx1) / 2, y0, .1 + i * (h - .1) / 8, ww, .035, .035, wire, 0)
    cyl(g, y0 - .1, 1.75, .09, .06, 'brass', axis='y')
    for i in range(cols): cyl(x + (i - (cols - 1) / 2) * w / cols, y0 + .35, h - .04, .07, w / cols * .6, glow('#ffd88f', 9), axis='x')
    light(x, y0 + .3, h - .1, 20 + 7 * cols, '#ffdca4', w * .8, size_y=.2, aim=(x, yb, 1.6)); mark('lamp', x, y0 + .3, h - .08, w * .35, '#ffd694')


def ammo_box(x, y, z, c='olive', s=1.0, band='yellow'):
    m = mat(c, .45, .1, wear=.5); box(x, y, z, .5 * s, .4, .34 * s, m, .03); box(x, y, z + .3 * s, .54 * s, .43, .07 * s, m, .02)
    box(x, y - .21, z + .1 * s, .36 * s, .02, .1 * s, band, .01); pipe([(x - .13 * s, y, z + .37 * s), (x - .1 * s, y, z + .45 * s), (x + .1 * s, y, z + .45 * s), (x + .13 * s, y, z + .37 * s)], .02, 'steel', bend=.04)


def helmet(x, y, z, m='olive', r=.27):
    p = mat(m, .4, wear=.4, coat=.2); dome(x, y, z, r, p, 1.0); cyl(x, y, z - .01, r * 1.12, .05, p, bevel=.02); box(x, y - r * .98, z + .02, r * 1.3, .05, .06, 'leather', .02)


def armour(x, y, z, c='olive', plate='#8d9a5a', chev='orange', stand=True, face=True):
    """A cuirass and helmet on a stand."""
    p = mat(c, .45, wear=.45, coat=.2); q = mat(plate, .35, .1, wear=.4, coat=.3)
    if stand: cyl(x, y, z, .38, .08, 'steel_dark'); cyl(x, y, z + .05, .06, .95, 'steel')
    b = z + .75
    body = cloth(x, y, b, .92, .62, p, .9, .2)
    slab([(x - .33, b + .42), (x - .36, b + .95), (x - .16, b + .98), (x, b + .9), (x + .16, b + .98), (x + .36, b + .95), (x + .33, b + .42), (x, b + .34)], y - .42, .16, q, .05)
    for k in range(2): slab([(x - .3 + k * .03, b + .31 - k * .17), (x + .3 - k * .03, b + .31 - k * .17), (x + .27 - k * .03, b + .17 - k * .17), (x - .27 + k * .03, b + .17 - k * .17)], y - .4, .12, q, .03)
    slab([(x - .2, b + .74), (x, b + .6), (x + .2, b + .74), (x + .2, b + .84), (x, b + .7), (x - .2, b + .84)], y - .455, .03, chev, .005)
    for s in (-1, 1): ball(x + s * .52, y, b + .93, .22, q, sx=.85, sz=.8); box(x + s * .3, y - .28, b - .02, .2, .14, .2, 'leather', .03)
    cyl(x, y, b + 1.02, .1, .22, 'steel_dark'); helmet(x, y - .02, b + 1.2, c, .3)
    if face: slab([(x - .22, b + 1.02), (x - .25, b + 1.22), (x + .25, b + 1.22), (x + .22, b + 1.02), (x, b + .95)], y - .27, .04, mat('#1d2733', .15, coat=.8), .02)


def grinder(x, y, z, deg=42):
    """Bench grinder: a belly of a motor, a stone wheel under a hood at each end."""
    p = mat('teal', .35, wear=.4, coat=.4); st = mat('#7d828c', .9, wear=.5)
    m = [box(x, y, z, .5, .34, .1, 'steel_dark', .03), ball(x, y, z + .36, .27, p, sx=1.1, sy=.95, sz=.95), box(x, y, z + .06, .2, .24, .2, p, .04), box(x, y - .26, z + .28, .12, .03, .16, 'yellow', .01)]
    for s in (-1, 1):
        m += [cyl(x + s * .38, y - .04, z + .36, .31, .12, st, axis='x', bevel=.03), cyl(x + s * .45, y, z + .36, .1, .04, 'red', axis='x'), cyl(x + s * .47, y, z + .36, .05, .06, 'brass', axis='x'), box(x + s * .38, y - .34, z + .2, .2, .14, .04, 'steel', .01)]
        h = cyl(x + s * .38, y + .13, z + .43, .27, .2, p, axis='x', bevel=.04); m.append(h)
    spin(m, x, y, deg); mark('spark', x + .15, y - .45, z + .3, .25)


def vice(x, y, z):
    r = mat('red', .35, wear=.4, coat=.4); cyl(x, y, z, .16, .1, 'steel_dark'); box(x, y, z + .08, .22, .34, .16, r, .04)
    for s in (-1, 1): box(x + s * .13, y, z + .2, .12, .3, .16, r, .03)
    cyl(x + .35, y, z + .2, .03, .34, 'chrome', axis='x'); cyl(x + .5, y, z + .2, .02, .3, 'chrome')


def counter(x, w, tier, y=2.35, h=1.0, grind=True):
    """The issue counter: thick wooden top, boxes stowed under it."""
    f = mat(FRAME[tier], .4, wear=WEAR[tier]); box(x, y, h - .12, w, .8, .13, mat('wood', .4, wear=.5, coat=.3), .04)
    for s in (-1, 1): box(x + s * (w / 2 - .1), y, 0, .14, .66, h - .12, f, .03)
    box(x, y + .26, 0, w - .2, .08, h - .12, f, .02); box(x, y, .08, w - .25, .6, .07, f, .02)
    n = int((w - .3) / .56); rnd = random.Random(round(w * 7))
    for i in range(n): ammo_box(x + (i - (n - 1) / 2) * .57, y - .04, .15, rnd.choice(['olive', 'olive', '#7a5a3a', '#4f6a55']), 1, rnd.choice(['yellow', 'red', 'cream']))
    if grind: grinder(x + w / 2 - .62, y, h + .01)
    if w > 2: cloth(x - w * .16, y - .05, h, 1.3, .55, mat('teal', .95), .03, .02); rifle(x - w * .16 - .05, y - .1, h + .16, .62, 0)


def bench(x, w, tier):
    """The smith's bench: grinder, vice and tools on a board."""
    counter(x, w, tier, y=3.3, h=1.05, grind=False)
    grinder(x + w * .28, 3.25, 1.06); vice(x - w * .32, 3.2, 1.06)
    box(x, DEPTH - .06, 1.75, w - .1, .08, 1.35, mat({1: '#8d6a48', 2: '#c9793a', 3: '#d6853e'}[tier], .6, wear=WEAR[tier] * .7), .03)
    rnd = random.Random(2); y = DEPTH - .16; st = mat('chrome', .3, .6)
    n = int(w / .42)
    for i in range(n):
        px = x - w / 2 + .3 + i * (w - .5) / (n - 1); k = i % 5; c = mat(['red', 'teal', 'yellow'][i % 3], .4)
        if k == 0: box(px, y, 2.05, .07, .06, .5, mat('wood', .5), .02); box(px, y - .02, 2.5, .3, .1, .13, st, .03)
        elif k == 1: cyl(px, y, 2.1, .035, .55, st); ring(px, y, 2.72, .09, .035, st); ring(px, y, 2.05, .07, .03, st)
        elif k == 2: cyl(px, y, 2.1, .06, .26, c); cyl(px, y, 2.36, .02, .34, st)
        elif k == 3: 
            for s in (-1, 1): pipe([(px + s * .1, y, 2.05), (px + s * .06, y, 2.4), (px - s * .03, y, 2.7)], .03, c if s else st)
        else: ring(px, y, 2.45, .16, .035, c); cyl(px, y, 2.05, .03, .26, st)
    rifle(x + .05, 3.22, 1.22, .55, 1)


def boxes(x, w, tier, rows=3, seed=1, free=None):
    """Heavy racking for ammunition. Nothing on the shelf called free."""
    f = mat(FRAME[tier], .4, wear=WEAR[tier]); h = .2 + rows * .78; y = 3.6; rnd = random.Random(seed)
    for s in (-1, 1): box(x + s * w / 2, y, 0, .1, .8, h + .25, f, .02)
    for r in range(rows):
        z = .18 + r * .78; box(x, y, z, w, .8, .08, f, .02); n = int((w - .1) / .56)
        for i in range(n):
            if r == free or rnd.random() < (.18 if tier == 1 else .04): continue
            c = rnd.choice(['olive', 'olive', '#4f6a55', '#8a5a34']); px = x + (i - (n - 1) / 2) * .56; b = rnd.choice(['yellow', 'red', 'orange', 'cream'])
            ammo_box(px, y - .1, z + .08, c, 1, b)
            if rnd.random() < .3 and r + 1 != free: ammo_box(px, y - .1, z + .43, c, .75, b)


SETS = [('#7a2f2a', '#b5483a', 'cream'), ('#46525f', '#8c9caa', 'yellow'), ('olive', '#8d9a5a', 'orange'), ('#8a6a3a', '#d0a24a', 'red')]


def banner(x, y, i, z=1.75, w=.95, h=2.0):
    a, b = [('#a3322c', 'cream'), ('#3f4d5c', 'amber'), ('#a3322c', 'amber'), ('amber', 'red')][i % 4]
    slab([(x - w / 2, z + .3), (x, z), (x + w / 2, z + .3), (x + w / 2, z + h), (x - w / 2, z + h)], y - .05, .04, mat(a, .85), .01); cyl(x, y - .06, z + h, .04, w + .16, 'brass', axis='x')
    for k in range(2): slab([(x - w / 2, z + .5 + k * .25), (x, z + .2 + k * .25), (x + w / 2, z + .5 + k * .25), (x + w / 2, z + .62 + k * .25), (x, z + .32 + k * .25), (x - w / 2, z + .62 + k * .25)], y - .08, .03, mat(b, .85), 0)


def display(x, n, tier, first=0, y=3.45):
    """Stands for armour on a chest of drawers, a little lamp over each."""
    w = n * 1.4 + .15; h = 1.4; f = mat(FRAME[tier], .4, wear=WEAR[tier]); g = mat({1: '#7a7268', 2: '#94403a', 3: '#a83c34'}[tier], .4, wear=WEAR[tier] * .7)
    box(x, y, 0, w, 1.0, h, f, .05); box(x, y, h - .04, w + .1, 1.1, .1, mat('wood', .45, wear=.4, coat=.3), .03)
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * 1.4
        for r in range(3): box(cx, y - .5, .14 + r * .41, 1.2, .05, .33, g, .03); box(cx, y - .55, .28 + r * .41, .34, .05, .06, 'brass', .02)
        cyl(cx, y, h + .05, .34, .06, 'steel_dark'); cyl(cx, y, h + .05, .055, 1.3, 'steel'); pipe([(cx - .42, y, h + 1.02), (cx, y, h + 1.14), (cx + .42, y, h + 1.02)], .06, mat('wood', .5, wear=.4), .2); ball(cx, y, h + 1.4, .13, mat('wood', .5, wear=.4), sz=1.2)
        cyl(cx, y - .05, 3.72, .17, .22, mat('brass', .3, .6), r2=.08); cyl(cx, y - .05, 3.93, .02, H - 3.93, 'rubber'); cyl(cx, y - .05, 3.7, .12, .03, glow('#ffd694', 10))
        if tier > 1: banner(cx, DEPTH - .05, i + first)
        light(cx, y - .7, 3.6, 15, '#ffd8a0', .25, aim=(cx, y, 1.9)); mark('lamp', cx, y - .05, 3.7, .2, '#ffd694')


def helmets(x, z, w, y=DEPTH - .3):
    """A plank of helmets, painted by their owners."""
    box(x, y, z, w, .5, .08, mat('wood', .5, wear=.5), .02); n = int(w / .62)
    for s in (-1, 1): box(x + s * w * .4, y + .1, z - .2, .07, .3, .22, 'steel_dark', .02)
    for i in range(n): cx = x + (i - (n - 1) / 2) * .62; helmet(cx, y, z + .09, ['olive', '#b5352b', 'cream', 'steel_blue', '#d99a3c'][i % 5], .23); (box(cx, y - .24, z + .16, .09, .03, .09, 'red', .01) if i % 2 else None)


def target(x, tier, z=2.62, r=1.36, y=DEPTH - .2):
    """The big round one, straw at the back and paint at the front. Nobody has moved it in years."""
    cyl(x, y, z, r + .1, .3, mat({1: '#a8895a', 2: '#c99f5c', 3: '#dab068'}[tier], .95, wear=.4), axis='y', bevel=.08); red = {1: '#8a4038', 2: '#b8352c', 3: '#c8382e'}[tier]; pale = {1: '#c9bca2', 2: '#efe2c6', 3: '#f8edd6'}[tier]
    for k, (f, c) in enumerate(((1, red), (.8, pale), (.6, red), (.4, pale), (.2, '#f0b83c'))): cyl(x, y - .16 - k * .012, z, r * f, .03, mat(c, .75, wear=.5 if tier == 1 else .1), axis='y', bevel=0, seg=64)
    if tier == 1: slab([(x - .95, z - .5), (x - .35, z - .62), (x - .3, z - .2), (x - .9, z - .1)], y - .26, .03, mat('#b98a54', .9), .01); [cyl(x + a, y - .28, z + b, .035, .03, 'steel', axis='y') for a, b in ((-.88, -.45), (-.4, -.55), (-.36, -.26), (-.85, -.16))]
    for a, b, c in ((.1, .06, '#3f8fa8'), (-.3, .5, '#f0b83c'), (.62, -.28, '#3f8fa8'))[:2 if tier == 1 else 3]:
        pipe([(x + a, y - .18, z + b), (x + a + .12, y - .85, z + b + .16)], .025, 'wood')
        for s in (-1, 1): slab([(x + a + .1, z + b + .13), (x + a + .1 + s * .13, z + b + .2 + .06 * s), (x + a + .15 + s * .13, z + b + .34 + .06 * s), (x + a + .15, z + b + .24)][::s], y - .8, .02, mat(c, .7), 0)
    for s in (-1, 1): pipe([(x + s * r * .55, y, z + r * .9), (x + s * r * .55, y, H - .1)], .035, 'steel_dark')
    light(x, y - 1.6, z + .9, {1: 9, 2: 20, 3: 26}[tier], '#ffe6b8', .7, aim=(x, y, z))


def wheel_stone(x, tier, y=2.75, r=.98):
    """The great grinding wheel, with somebody's pride in every edge it makes."""
    f = mat(FRAME[tier], .4, .2, wear=WEAR[tier]); st = mat({1: '#8b8378', 2: '#a59d90', 3: '#b3aa9b'}[tier], .95, wear=.5); z = 1.5; red = mat({1: '#7a4a40', 2: '#a8342c', 3: '#b83a30'}[tier], .4, wear=WEAR[tier], coat=.3)
    for dy in (-.3, .3):
        for s in (-1, 1): pipe([(x + s * .75, y + dy, .05), (x, y + dy, z)], .075, f)
        cyl(x, y + dy * 1.25, z, .17, .12, red, axis='y')
    box(x, y, .02, 1.9, .9, .12, f, .03); cyl(x, y, z, r, .34, st, axis='y', bevel=.06, seg=56); ring(x, y - .175, z, r * .62, .03, f)
    cyl(x, y - .36, z, .1, .3, 'brass', axis='y'); pipe([(x - 1.12, y, z - .25), (x - 1.12, y, z + .5), (x - .6, y, z + 1.12), (x + .1, y, z + 1.2)], .1, red, bend=.4)
    box(x + 1.25, y, z - .22, .75, .5, .1, f, .03); box(x + 1.45, y, 0, .14, .3, z - .2, f, .03); pipe([(x + r * .98, y - .1, z + .02), (x + 1.9, y - .16, z + .1)], .045, mat('chrome', .25, .7)); box(x + 1.95, y - .16, z + .06, .4, .1, .12, 'wood', .03)
    if tier > 1:
        rnd = random.Random(8); g = glow('#ff9a30', 3)
        for k in range(14 if tier == 2 else 20): a = rnd.uniform(-.1, 1.25); q = rnd.uniform(.12, 1.1); px = x + r * 1.0 + math.cos(a) * q * .75; pz = z + .1 + math.sin(a) * q; pipe([(px, y - .34, pz), (px + math.cos(a) * .2, y - .34, pz + math.sin(a) * .2)], .015, g)
        light(x + r + .3, y - .7, z + .3, 10, '#ffb04a', .3, 'POINT')
    mark('spark', x + r + .1, y - .34, z + .1, .4)


def chests(x, tier, y=3.35, tall=3, seed=1):
    """Wooden crates with rope handles, stacked by somebody careful."""
    rnd = random.Random(seed); z = 0
    for k in range(tall):
        w = 1.75 - k * .28; h = .74 - k * .05; dx = rnd.uniform(-.1, .1); c = mat({1: '#8a6d4c', 2: '#b5824a', 3: '#c48c4c'}[tier], .8, wear=WEAR[tier]); d = mat({1: '#5f4c3a', 2: '#7f3430', 3: '#96362f'}[tier], .6, wear=WEAR[tier])
        box(x + dx, y, z, w, .95, h, c, .03); [box(x + dx + s * (w / 2 - .12), y - .02, z, .16, .98, h + .02, d, .02) for s in (-1, 1)]; box(x + dx, y - .48, z + h * .44, w - .3, .04, .035, d, 0)
        pipe([(x + dx - .22, y - .5, z + h * .72), (x + dx - .16, y - .56, z + h * .56), (x + dx + .16, y - .56, z + h * .56), (x + dx + .22, y - .5, z + h * .72)], .03, '#d9c08c', bend=.08); z += h
    return z


def build(bays, tier):
    W, t = shell(bays, THEME[tier], tier, beams=False); ribs((0, 11.75, 17.4, 20.8, 29.45, W), mat(t['trim'], .6, wear=WEAR[tier])); wash({1: 48, 2: 64, 3: 78}[tier], '#fff0dc')
    pipe([(0, DEPTH - .22, 4.2), (W, DEPTH - .22, 4.2)], .08, mat('#a3322c' if tier > 1 else '#6a5a50', .4, wear=.4))
    # the stores: ammunition, the gate, the armour
    boxes(1.95, 2.7, tier, 3 if tier == 1 else 4, 3, free=2); cage(7.6, 6.9, tier, h=3.42, cols=3, sign='SIGN IT OUT'); counter(9.0, 3.4, tier, y=2.1, grind=False)
    open_book(9.75, 1.95, 1.0, 1.0); mug(10.35, 1.9, 1.0, 'cream', 1.2); display(14.35, 2, tier)
    # the workshop: the wheel, the bench, the target
    wheel_stone(22.9, tier); bench(27.1, 3.7, tier); helmets(27.1, 3.3, 3.2 if tier > 1 else 2.0); target(32.0, tier); top = chests(35.6, tier, tall=2 if tier == 1 else 3)
    if tier > 1:
        cat(35.6, 3.2, top); mug(26.5, 3.0, 1.06, 'cream', 1.2); box(W / 2, 1.58, 0, W - .8, .09, .014, mat('amber', .6, wear=.6), 0)
        for x in (4.0, 11.75, 21.4, 25.0, 29.45, 34.4): bell_lamp(x, 1.8, .58, '#ffe0ac', 84 if tier == 2 else 92, '#a3322c' if tier == 2 else 'brass', .44)
    else:
        for x in (3.4, 11.75, 16.6, 21.4, 25.0, 29.45, 34.4): bulb(x, 1.8, .6, 78)
    if tier == 3:
        best(W, ('#f4e6cc', '#b8392c'), fringe='#b8392c')
        box(W / 2, DEPTH - .1, 1.5, W, .08, .07, 'brass', .01); [ball(32.0 + math.cos(a) * 1.56, DEPTH - .3, 2.62 + math.sin(a) * 1.56, .055, glow('#ffd88a', 9)) for a in [k * math.tau / 26 for k in range(26)]]
        potplant(12.15, 3.4, 0, 1.9, 'brass', seed=4); potplant(30.1, 3.5, 0, 1.7, 'brass', seed=6); banner(24.75, DEPTH - .05, 1, w=.8, h=1.9); banner(34.35, DEPTH - .05, 0, z=2.1, w=.8, h=1.7)
        runner(9.0, 1.2, 3.8, .9, '#8a2f2a', 'amber')
    front(ammo_box, 1.0, .3, 0, '#7a3a30', 1.5); front(ammo_box, 37.3, .3, 0, 'olive', 1.5)
    post(3.6, 'tend', flip=True); post(7.2, 'work'); post(10.9, 'read', flip=True); post(14.4, 'tend'); post(25.0, 'work', flip=True); post(26.7, 'hammer'); post(33.7, 'idle', flip=True); post(35.2, 'carry')
    if tier > 1: post(5.4, 'read'); post(16.3, 'read', flip=True); post(21.45, 'tend'); post(28.5, 'work', flip=True)
    if tier > 2: post(1.8, 'carry'); post(12.6, 'work', flip=True); post(30.1, 'read'); post(36.9, 'tend', flip=True)
