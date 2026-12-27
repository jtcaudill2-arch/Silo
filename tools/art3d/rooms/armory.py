"""armory: a lit gun wall behind a cage, armour on stands, and a counter with a grinder."""
from mathutils import Matrix

from props import *

THEME = dict(THEMES['security'], wall='#86a6cc', dado='#3d5686', trim='#28324e', floor='#6b7080', ceil='#4c5a72')
WEAR = {1: .85, 2: .5, 3: .25}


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
    f = mat('#33466a', .4, .2, wear=WEAR[tier]); yb = DEPTH - .1
    box(x, yb, .3, w, .1, h - .35, mat('#ecd3a0', .6, wear=WEAR[tier] * .5), .02)
    rows = 4; n = 0; s = min(.92, w / cols / 2.55)
    for r in range(rows):
        for c in range(cols):
            z = h - .55 - r * .6; cx = x + (c - (cols - 1) / 2) * (w / cols) - .1 * (1 if r % 2 == 0 else -1); n += 1
            if tier == 1 and (r, c) in ((1, cols - 1),):       # an empty pair of pegs: somebody has it
                for dx in (-.3, .35): cyl(cx + dx, yb - .12, z, .035, .16, 'steel_dark', axis='y')
                continue
            rifle(cx, yb - .16, z, s, 4 if tier == 3 and r == 0 and c == cols - 1 else [0, 1, 3, 2][(r + c * 2) % 4], flip=(r % 2 == 1))
    for px in (x - w / 2 - .06, x + w / 2 + .06): box(px, (y0 + yb) / 2, 0, .12, yb - y0 + .1, h, f, .03)
    g = x - w / 2 + w * .22
    for px in (x - w / 2, x + w / 2, g): box(px, y0, 0, .14, .14, h, f, .03)
    box(x, y0, h - .02, w + .36, .22, .3, f, .05); box(x, (y0 + yb) / 2, h + .02, w + .2, yb - y0, .1, f, .02)
    if sign: text(sign, x, y0 - .13, h + .06, .2, mat('cream', .5))
    # the gate, slid back over the first fifth
    mx0, mx1 = x - w / 2 + .05, g - .05; ww = mx1 - mx0; wire = mat('#6f83a6', .35, .4); n = max(3, round(ww / .2))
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
    f = mat('#4a5c7e', .4, wear=WEAR[tier]); box(x, y, h - .12, w, .8, .13, mat('wood', .4, wear=.5, coat=.3), .04)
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
    box(x, DEPTH - .06, 1.75, w - .1, .08, 1.35, mat('#c9793a', .6, wear=WEAR[tier] * .7), .03)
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


def boxes(x, w, tier, rows=3, seed=1):
    """Heavy racking for ammunition."""
    f = mat('#33466a', .4, wear=WEAR[tier]); h = .2 + rows * .78; y = 3.6; rnd = random.Random(seed)
    for s in (-1, 1): box(x + s * w / 2, y, 0, .1, .8, h + .25, f, .02)
    for r in range(rows):
        z = .18 + r * .78; box(x, y, z, w, .8, .08, f, .02); n = int((w - .1) / .56)
        for i in range(n):
            if rnd.random() < (.18 if tier == 1 else .04): continue
            c = rnd.choice(['olive', 'olive', '#4f6a55', '#8a5a34']); px = x + (i - (n - 1) / 2) * .56; b = rnd.choice(['yellow', 'red', 'orange', 'cream'])
            ammo_box(px, y - .1, z + .08, c, 1, b)
            if rnd.random() < .3: ammo_box(px, y - .1, z + .43, c, .75, b)


SETS = [('olive', '#8d9a5a', 'orange'), ('#7a4030', '#b5654a', 'cream'), ('#3f5272', '#7f95b5', 'yellow'), ('#8a6a3a', '#d0a24a', 'red')]


def banner(x, y, i, z=1.75, w=.95, h=2.0):
    a, b = [('orange', 'cream'), ('teal', 'amber'), ('red', 'yellow'), ('amber', 'red')][i % 4]
    slab([(x - w / 2, z + .3), (x, z), (x + w / 2, z + .3), (x + w / 2, z + h), (x - w / 2, z + h)], y - .05, .04, mat(a, .85), .01); cyl(x, y - .06, z + h, .04, w + .16, 'brass', axis='x')
    for k in range(2): slab([(x - w / 2, z + .5 + k * .25), (x, z + .2 + k * .25), (x + w / 2, z + .5 + k * .25), (x + w / 2, z + .62 + k * .25), (x, z + .32 + k * .25), (x - w / 2, z + .62 + k * .25)], y - .08, .03, mat(b, .85), 0)


def display(x, n, tier, first=0, y=3.45):
    """Armour stood on a chest of drawers, a little lamp over each."""
    w = n * 1.4 + .15; h = 1.4; f = mat('#4a6394', .4, wear=WEAR[tier])
    box(x, y, 0, w, 1.0, h, f, .05); box(x, y, h - .04, w + .1, 1.1, .1, mat('wood', .45, wear=.4, coat=.3), .03)
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * 1.4
        for r in range(3): box(cx, y - .5, .14 + r * .41, 1.2, .05, .33, mat('#6480b4', .4, wear=WEAR[tier] * .7), .03); box(cx, y - .55, .28 + r * .41, .34, .05, .06, 'brass', .02)
        armour(cx, y, h - .42, *SETS[(first + i) % 4]); cyl(cx, y, h + .05, .34, .06, 'steel_dark')
        cyl(cx, y - .05, 3.72, .17, .22, mat('brass', .3, .6), r2=.08); cyl(cx, y - .05, 3.93, .02, H - 3.93, 'rubber'); cyl(cx, y - .05, 3.7, .12, .03, glow('#ffd694', 10))
        if tier == 3: box(cx, y - .5, h - .1, 1.2, .06, .05, glow('#ffc060', 5), .01); banner(cx, DEPTH - .05, i + first)
        light(cx, y - .7, 3.6, 15, '#ffd8a0', .25, aim=(cx, y, 1.9)); mark('lamp', cx, y - .05, 3.7, .2, '#ffd694')


def mark_board(x, z=2.55):
    """A shot-up paper target pinned to the wall."""
    y = DEPTH - .07; box(x, y, z, .95, .05, 1.15, mat('paper', .8, wear=.4), .01)
    for r, c in ((.42, 'red'), (.31, 'paper'), (.2, 'red'), (.09, 'yellow')): cyl(x, y - .03 - (.42 - r) * .1, z + .58, r, .03, mat(c, .7), axis='y', bevel=0)
    for dx, dz in ((.05, .62), (-.12, .5), (.2, .8), (.02, .53), (.3, .4)): cyl(x + dx, y - .1, z + dz, .03, .02, 'ink', axis='y', bevel=0)


def cat(x, y, z, m='#e08a3a'):
    """Asleep, nose under tail."""
    f = mat(m, .85); w = mat('cream', .85)
    ball(x, y, z + .15, .3, f, sx=1.15, sy=.8, sz=.58); ball(x - .22, y - .16, z + .15, .16, f, sz=.88); ball(x - .25, y - .27, z + .11, .07, w, sy=.6)
    for s in (-1, 1): cyl(x - .22 + s * .09, y - .15, z + .25, .055, .12, f, r2=.012, bevel=0)
    pipe([(x + .3, y, z + .08), (x + .2, y - .26, z + .07), (x - .08, y - .3, z + .07)], .055, f); ball(x - .1, y - .3, z + .07, .06, w)


def helmets(x, z, w, y=DEPTH - .3):
    """A plank of helmets, painted by their owners."""
    box(x, y, z, w, .5, .08, mat('wood', .5, wear=.5), .02); n = int(w / .62)
    for s in (-1, 1): box(x + s * w * .4, y + .1, z - .2, .07, .3, .22, 'steel_dark', .02)
    for i in range(n): cx = x + (i - (n - 1) / 2) * .62; helmet(cx, y, z + .09, ['olive', '#b5502b', 'cream', 'steel_blue', 'olive'][i % 5], .23); (box(cx, y - .24, z + .16, .09, .03, .09, 'red', .01) if i % 2 else None)


def mug(x, y, z, c='red'):
    cyl(x, y, z, .075, .16, mat(c, .3, coat=.5), seg=20, bevel=.015); ring(x + .09, y, z + .08, .045, .015, mat(c, .3, coat=.5)); mark('steam', x, y, z + .2, .1)


def heavy(x, y, z=0):
    """A tripod gun, pointed at nothing."""
    st = mat('#39424c', .35, .4)
    for a in (-.9, .1, 1.0): pipe([(x, y, z + 1.05), (x + math.sin(a) * .7, y - math.cos(a) * .45, z)], .06, 'steel_dark')
    box(x - .1, y, z + 1.0, 1.0, .34, .4, mat('olive', .4, wear=.5), .06); cyl(x + .85, y, z + 1.22, .11, 1.0, st, axis='x'); cyl(x + 1.4, y, z + 1.22, .15, .14, st, axis='x')
    for k in range(5): cyl(x + .5 + k * .16, y, z + 1.22, .14, .05, st, axis='x')
    ammo_box(x - .1, y - .35, z + 1.05, 'olive', .8)
    for s in (-1, 1): box(x - .68, y + s * .12, z + 1.12, .1, .06, .3, 'wood', .03)


def build(bays, tier):
    W, t = shell(bays, THEME, tier)
    plan = {1: ['small'], 2: ['cage', 'armour'], 3: ['cage', 'bench', 'armour'], 4: ['cage', 'bench', 'store', 'armour']}[bays]
    for y, z, r, c in ((DEPTH - .25, 4.12, .1, 'steel_blue'),): pipe([(0, y, z), (W, y, z)], r, mat(c, .35, .4, wear=.4))
    if tier > 1: box(W / 2, 1.62, 0, W - .8, .09, .014, mat('yellow', .6, wear=.6), 0); box(W / 2, 1.8, 0, W - .8, .04, .014, mat('yellow', .6, wear=.6), 0)
    for b, what in enumerate(plan):
        o = b * BAY
        if what == 'small':
            cage(2.45, 2.75, tier, cols=1, sign='SIGN IT OUT'); counter(2.55, 2.6, tier); display(4.85, 1, tier)
            post(1.45, 'work'); post(3.15, 'hammer', flip=True); post(4.95, 'read', flip=True)
        elif what == 'cage':
            cage(o + 2.95, 4.3, tier, sign='SIGN IT OUT'); counter(o + 3.0, 4.0, tier); mark_board(o + 5.75, 2.35)
            for k in range(2): ammo_box(o + 5.75, 3.5, k * .4, ['olive', '#8a5a34'][k], 1.3, 'yellow')
            cat(o + 5.75, 3.45, .9) if tier > 1 else helmet(o + 5.75, 3.4, .92, '#b5502b', .26); mug(o + 1.35, 2.2, 1.01)
            post(o + 1.3, 'work'); post(o + 3.1, 'work'); post(o + 4.8, 'hammer', flip=True)
        elif what == 'bench':
            bench(o + 3.2, 3.9, tier); helmets(o + 3.2, 3.32, 3.2); mug(o + 2.55, 3.05, 1.06, 'cream'); post(o + 1.5, 'hammer'); post(o + 3.2, 'work'); post(o + 4.9, 'work', flip=True)
        elif what == 'store':
            boxes(o + 2.3, 2.9, tier, 4, 3); heavy(o + 4.75, 3.2); mark_board(o + 5.0, 2.45)
            post(o + 1.4, 'carry'); post(o + 3.2, 'tend', flip=True); post(o + 5.0, 'read', flip=True)
        else:
            boxes(o + .95, 1.25, tier, 3, 5); helmets(o + .95, 3.05, 1.25); display(o + 3.75, 3, tier)
            post(o + 1.4, 'read'); post(o + 3.1, 'work'); post(o + 4.9, 'talk', flip=True)
        if tier > 1: cage_lamp(o + {'small': 3.95, 'cage': 5.3, 'bench': .7, 'store': 4.1, 'armour': .95}[what], 3.45, power=14)
        tube_lamp(o + 3.2, 1.6, 2.2, color='#ffe6c4', power=115)
