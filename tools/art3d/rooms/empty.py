"""
empty: a storey nobody has chosen yet, and the unfinished upper half of every young place. Swept and waiting, with
lanterns left on; then the work lamps are lit and it is being built. There are three of them, empty, empty_b and empty_c,
each with other promises standing in it, because there may be seven on the glass of a young silo at once. They stand
over lit rooms: few things, big and quiet, and nothing brighter than what is below.
"""
from mathutils import Vector

import kit
from props import *
from rooms.market import balls
from rooms.park import Green, limb, lin, sheet, vmat
from rooms.residences import many

ORANGE, YELLOW = '#e8842c', '#f2b632'


# ---------------------------------------------------------------- the shell ---
def concrete(W, tier, wall, rib):
    """What the boards left behind: seams, bolt holes and a few damp patches. Then pipes that end in the air."""
    y = DEPTH - .012; many([(W * i / 12, y, H / 2, .035, .02, H, 0, 0) for i in range(1, 12)] + [(W / 2, y, z, W, .02, .03, 0, 0) for z in (1.45, 2.9)], [mat(mixc(wall, '#2a2024', .22), .9)], 0)
    balls([(W * (i + .5) / 12 + dx, y, z, .055) for i in range(12) for dx in (-1.05, 1.05) for z in (.7, 2.15, 3.6)], mat(mixc(wall, '#2a2024', .42), .9), 10)
    for x in (12.8, 25.6): box(x, DEPTH - .2, 0, .62, .4, H, mat(rib, .85, wear=.4 * tier - .2), .05); box(x, DEPTH / 2, H - .24, .62, DEPTH, .24, mat(rib, .85, wear=.4 * tier - .2), .05)
    for z, yy, c, a, b in ((3.98, 3.75, ('#a8705c', '#b57a5c')[tier - 1], 0, 31.0), (3.72, 3.85, ('#96969a', 'steel')[tier - 1], 7.4, W)):
        cyl((a + b) / 2, yy, z, .1, b - a, mat(c, .4, .3, wear=.7), axis='x', bevel=.01); [cyl(k, yy, z, .14, .12, 'steel_dark', axis='x') for k in [a + .1 + (b - a - .2) * i / 5 for i in range(6)]]; [cyl(k, yy, z, .11, .1, '#a8765a', axis='x') for k in (a, b) if 1 < k < W - 1]
    pipe([(37.0, 3.85, 3.72), (37.0, 3.8, 2.6)], .1, mat('steel', .4, .3, wear=.7)); wheel(37.0, 3.62, 2.75, .26, 'red')


def work_lamps(W, tier):
    """One cable, twelve bulbs in cages. The first thing anybody brings down."""
    n = 12; y = 2.2; P = [(W * i / (2 * n), y, H - .12 - (.3 if i % 2 else 0)) for i in range(2 * n + 1)]; limb(P, .028, .028, 'rubber', 4)
    for i in range(n):
        x = W * (i + .5) / n; z = H - .72; cyl(x, y, z + .13, .075, .2, mat(YELLOW, .4, coat=.3)); ball(x, y, z, .12, glow('#ffd88e', 9) if tier > 1 else mat('#c9c4b4', .15, coat=.6), sz=1.25)
        if tier > 1: light(x, y - .25, z - .12, 40, '#ffdcae', .45); mark('lamp', x, y, z, .3, '#ffd88e')
        [ring(x, y, z + d, q, .012, mat(YELLOW, .4), axis='z') for d, q in ((.06, .16), (-.06, .17), (-.17, .1))]; [pipe([(x + math.cos(a) * .1, y + math.sin(a) * .1, z + .13), (x + math.cos(a) * .17, y + math.sin(a) * .17, z), (x + math.cos(a) * .1, y + math.sin(a) * .1, z - .18)], .012, mat(YELLOW, .4), .1) for a in (.3, 1.87, 3.44, 5.0)]


# How each of the three is painted while it waits, and while it is being built: wall, trim, floor, ceiling.
WAITS = {'a': ('#b09aa0', '#967e84', '#9c8d90', '#8a787e'), 'b': ('#b8a08a', '#9c8470', '#a29080', '#8e7a68'), 'c': ('#a8aa98', '#8e927e', '#9a978a', '#82846f')}
BUILT = {'a': ('#a5a0a4', '#a09a98', '#a19a90', '#928e8e'), 'b': ('#b0a596', '#a3998a', '#a69a8a', '#969084'), 'c': ('#a3aa9c', '#969c8e', '#a19e90', '#8c9086')}
def hall(bays, tier, which):
    """What all three of them have: the shell, the cable along it, and nothing else."""
    wall, trim, floor, ceil = (WAITS, BUILT)[tier - 1][which]; W, _ = shell(bays, dict(wall=wall, dado=trim, trim=trim, floor=floor, plan='plates', ceil=ceil, fill='#fff4e6'), 3, dado=0, panels=False, beams=False)
    concrete(W, tier, wall, mixc(wall, '#fff4e0', .12)); work_lamps(W, tier)
    for b in range(bays): light(b * BAY + 3.2, 1.0, H - .2, (12, 26)[tier - 1], ('#ffd9a8', '#fff2e2')[tier - 1], 3.0, size_y=.8)
    return W


def ladder(x, y, h, foot=.75, c=ORANGE):
    """Leaning on the wall, its top at h."""
    m = mat(c, .45, wear=.5, coat=.3); n = round(h / .36)
    for s in (-1, 1): pipe([(x + s * .27, y - foot, 0), (x + s * .24, y, h)], .05, m)
    for k in range(1, n): t = k / n; cyl(x, y - foot * (1 - t), h * t, .034, .5, m, axis='x', seg=14)


def bucket(x, y, z, c, full=None):
    cyl(x, y, z, .15, .32, mat(c, .4, .1, wear=.4, coat=.2), r2=.2, bevel=.01); full and cyl(x, y, z + .3, .18, .02, mat(full, .3), bevel=0); pipe([(x - .19, y, z + .3), (x - .1, y - .12, z + .12), (x + .1, y - .12, z + .12), (x + .19, y, z + .3)], .012, 'steel', .1)


# ------------------------------------------------------------- 1: waiting ---
def sheeted(x, y, w, d, top, hem=.3, stripe='#86a8c4', folds=13, seed=0):
    """Furniture under a dust sheet. top(u) is how high it stands, for u from -1 at its left end to 1; the sheet stops at hem."""
    rnd = random.Random(seed); ph = [rnd.uniform(0, math.tau) for _ in range(3)]; A, B = 200, 22
    def make(bm):
        rows = []
        for j in range(B + 1):
            t = j / B; fall = min(1, t / .6); cap = max(0, (t - .6) / .4)      # up the side, then over the top
            row = []
            for i in range(A):
                a = i * math.tau / A; c, q = math.cos(a), math.sin(a); k = (abs(c) ** 5 + abs(q) ** 5) ** -.2; f = folds * a + .5 * math.sin(3 * a + ph[1]) + ph[0]; wave = math.sin(f) + .35 * math.sin(2 * f + 1); k *= (1 + (.1 + .055 * wave) * (1 - fall) ** 1.1 + .008 * wave * (1 - cap)) * (1 - cap ** 1.7 * .985)
                u = max(-1, min(1, c * k)); h = top(u); foot = hem + .035 * math.sin(2 * f)
                row.append(bm.verts.new((x + c * k * w / 2, y + q * k * d / 2, foot + (h - foot) * (fall * .94 if not cap else .94 + .06 * math.sin(cap * math.pi / 2)))))
            rows.append(row)
        for j, (a, b) in enumerate(zip(rows, rows[1:])):
            for i in range(A): bm.faces.new((a[i], a[(i + 1) % A], b[(i + 1) % A], b[i])).material_index = int(j == 1)
        bm.faces.new(rows[-1])
    o = kit._add(kit._mesh('sheeted', make), mat('#efe9dc', .95, wear=.12)); o.data.materials.append(mat(stripe, .95)); return o


def legs(x, y, w, d, h=.42, m='#7a4a2c'):
    """What shows under the sheet: it is only a chair."""
    box(x, y, h - .1, w * .86, d * .8, .12, mat(m, .5, wear=.3), .02); [cyl(x + sx * w * .36, y + sy * d * .3, 0, .05, h, mat(m, .5, wear=.3), r2=.075, bevel=.01) for sx in (-1, 1) for sy in (-1, 1)]


def dresser(x, y, w=2.2, d=1.0, h=2.15):
    """Half covered, and already somebody's."""
    m = mat('#9a5f38', .45, wear=.3, coat=.3); box(x, y, .16, w, d, h - .2, m, .05); [cyl(x + s * w * .4, y - d * .3, 0, .07, .18, m, r2=.09) for s in (-1, 1)]
    for i in range(3):
        for s in (-1, 1): box(x + s * w * .245, y - d / 2 - .01, .3 + i * .44, w * .44, .05, .38, mat('#b57646', .42, wear=.3, coat=.3), .03); ball(x + s * w * .245, y - d / 2 - .06, .49 + i * .44, .05, 'brass')
    sheeted(x, y, w * 1.16, d * 1.3, lambda u: h + .1 + .42 * math.exp(-((u + .35) / .22) ** 2) + .24 * math.exp(-((u - .45) / .2) ** 2), 1.28, folds=15, seed=4)


def step(u, a, b): t = min(1, max(0, (u - a) / (b - a))); return t * t * (3 - 2 * t)
def armchair(x, y=3.0): legs(x, y, 2.1, 1.4); sheeted(x, y, 2.15, 1.5, lambda u: 1.95 - 1.0 * step(u, -.52, -.2) + .3 * step(u, .62, .76), seed=7)
def sofa(x, y=3.0): legs(x, y, 4.0, 1.5); sheeted(x, y, 4.1, 1.55, lambda u: 1.3 + .22 * step(abs(u), .74, .84) + .1 * math.cos(u * math.pi * 2.2), folds=23, seed=2)


def lantern_(x, y, z=0, power=170):
    """Somebody left it on, so that whoever comes next finds the way."""
    m = mat('#d9a441', .35, .3, wear=.3, coat=.3); cyl(x, y, z, .2, .12, m); cyl(x, y, z + .12, .15, .05, m); cyl(x, y, z + .17, .135, .34, glow('#ffc46a', 7), bevel=.03); cyl(x, y, z + .5, .19, .1, m, r2=.1); ring(x, y, z + .7, .13, .018, 'steel_dark'); [pipe([(x + math.cos(a) * .16, y + math.sin(a) * .16, z + .14), (x + math.cos(a) * .16, y + math.sin(a) * .16, z + .52)], .014, m) for a in (.6, 2.2, 3.8, 5.4)]
    light(x, y - .25, z + .55, power, '#ffb45e', .3, 'POINT'); light(x, y + .55, z + .9, power * .5, '#ffb45e', .2, 'POINT'); mark('lamp', x, y, z + .34, .55, '#ffc46a')


def boards(x, y, w, rows, n=4, z=0, seed=1):
    """Planks, squared up by somebody who cares."""
    rnd = random.Random(seed); many([(x + s * w * .34, y, z + .06, .2, n * .33, .12, 0, 3) for s in (-1, 1)] + [(x + rnd.uniform(-.05, .05), y + (i - (n - 1) / 2) * .32, z + .18 + j * .13, w, .29, .115, 0, (i + j) % 3) for i in range(n) for j in range(rows)], [mat(c, .75, wear=.4) for c in ('#c99c68', '#b98a56', '#d6ac78', '#7a5638')], .012)


def rolls(x, y=3.55):
    """Carpets, rolled up and stood on end. They will want unrolling."""
    for a, h, r, c in ((-.42, 2.5, .24, '#b5533c'), (.1, 2.85, .27, '#3f8a86'), (.62, 2.25, .23, '#d9a24a')):
        o = cyl(x + a, y, 0, r, h, mat(c, .95, wear=.3), bevel=.03); o.rotation_euler.y = math.radians(a * 3); [cyl(x + a + math.radians(a * 3) * (h * k - h / 2) , y, h * k, r + .012, .07, mat('#efe2c4', .9), bevel=.01) for k in (.22, .8)]; cyl(x + a, y, h, r * .5, .015, mat(mixc(c, '#2a1a1a', .5), .95), bevel=0)


def sprout(x, y, G, s=1.0):
    """It came up through the crack all by itself."""
    limb([(x - .5, y, .005), (x - .15, y - .06, .01), (x + .2, y + .04, .01), (x + .6, y - .03, .005)], .02, .012, mat('#4c4a48', .9)); limb([(x, y, 0), (x + .03 * s, y, .3 * s), (x - .02 * s, y, .62 * s)], .024, .014, mat('#5f9a3c', .7)); a, b = lin('#3f8a34'), lin('#a4d957')
    for d, z in ((-1, .22), (1, .32), (-1, .44), (1, .5)): G.leaf(Vector((x, y, z * s)), Vector((d * .8, -.15, .55)).normalized(), Vector((0, -1, .3)), .34 * s, .09 * s, a, b)
    for k in range(6): t = k * math.tau / 6; G.leaf(Vector((x - .02 * s, y - .02, .66 * s)), Vector((math.cos(t), -.1, math.sin(t))), Vector((0, -1, 0)), .15 * s, .05 * s, lin('#f0a830'), lin('#ffd95a'))
    ball(x - .02 * s, y - .04, .66 * s, .05 * s, 'rust')


# ----------------------------------------------------------- 2: being built ---
def first_coat(x0, x1, c='#e8cd9c'):
    """As far as the brush has got: a warm wall, and its edge."""
    c = lin(c); y = DEPTH - .05; low = lambda x: .12 + .1 * math.sin(x * 2.1) * (x > x1 - 2.5) + 2.1 * step(x, x1 - 2.2, x1)
    sheet(160, 4, lambda u, v: (x0 + (x1 - x0) * u, y, 4.3 - (1 - v) * (4.3 - low(x0 + (x1 - x0) * u))), lambda p: c * (1 + .03 * math.sin(p.x * 9)), vmat(.05, .85))


def doorway(x, y=3.3):
    """Timber, upright and plumb: where the next room begins."""
    m = mat('#cfa26c', .7, wear=.35); many([(x + d, y, 1.75, .17, .26, 3.5, 0, 0) for d in (-2.3, -1.15, 1.15, 2.3)] + [(x, y, 3.58, 4.77, .28, .17, 0, 0), (x - 1.72, y, 1.6, 1.0, .22, .15, 0, 0), (x + 1.72, y, 1.6, 1.0, .22, .15, 0, 0), (x, y, 2.75, 2.15, .24, .17, 0, 0), (x - 1.72, y, .09, 1.3, .28, .17, 0, 0), (x + 1.72, y, .09, 1.3, .28, .17, 0, 0), (x, y, 3.17, .15, .22, .68, 0, 0)], [m], .012)


def scaffold(x0, n, w=3.15, y0=2.3, y1=3.5, z=1.52):
    """Poles, planks and clamps, with somebody on top."""
    m = mat(YELLOW, .4, .1, wear=.4, coat=.3); s = 'steel'; x1 = x0 + n * w
    for i in range(n + 1): x = x0 + i * w; [cyl(x, y, 0, .055, 3.95 if y > 3 else 2.62, m) and cyl(x, y, 0, .13, .04, 'steel_dark') for y in (y0, y1)]; [cyl(x, (y0 + y1) / 2, q, .035, y1 - y0, s, axis='y') for q in (z - .06, 2.5)]; [box(x, y0, q, .15, .15, .13, 'steel_dark', .02) for q in (z - .12, 2.44)]
    for y, q in ((y0, z - .07), (y0, 2.52), (y1, 2.52), (y1, 3.6), (y0, .3)): cyl((x0 + x1) / 2, y, q, .04, x1 - x0 + .3, s if q != 2.52 else m, axis='x')
    for i in range(n): a, b = x0 + i * w, x0 + (i + 1) * w; i % 2 == 0 and pipe([(a, y1 + .05, .3), (b, y1 + .05, z - .1)], .03, s)
    for k in range(4): [box(x0 + (i + .5) * w + .03 * k, y0 + .15 + k * (y1 - y0 - .3) / 3, z, w + .12, .3, .07, mat(('#c99a5c', '#b88748', '#d6aa6c')[(i + k) % 3], .75, wear=.7), .01) for i in range(n)]


def blueprint(x, z=1.6, w=2.9, h=1.75):
    """The plan of this very level, stair and all."""
    y = DEPTH - .1; box(x, y, z, w, .03, h, mat('#2f62a8', .8, wear=.3), .005, tilt=-1.2); m = mat('#e6eefa', .9); f = lambda pts, r=.02: pipe([(x + a * w, y - .04, z + b * h + a * w * .02) for a, b in pts], r, m, .01)
    f([(-.42, .3), (-.42, .72), (.42, .72), (.42, .3), (-.42, .3)], .028); [f([(a, .3), (a, .72)]) for a in (-.14, .16)]; ring(x + .01 * w, y - .04, z + .51 * h, .2, .02, m); ring(x + .01 * w, y - .04, z + .51 * h, .1, .02, m); f([(-.36, .36), (-.36, .5), (-.24, .5), (-.24, .36)]); f([(.24, .36), (.24, .56), (.36, .56), (.36, .36)]); f([(-.42, .2), (.42, .2)], .012); f([(-.42, .85), (-.05, .85)], .024); f([(-.42, .16), (-.42, .24)], .012); f([(.42, .16), (.42, .24)], .012)
    [box(x + s * w * .46, y - .03, z + h - .12 - s * .03, .16, .03, .1, YELLOW, .005) for s in (-1, 1)]


def plan_table(x, y=2.7):
    """Two trestles, a door for a table, and paper everywhere."""
    [pipe([(x + s * .75 + a, y + b, 0), (x + s * .75, y + b, .95)], .035, 'wood') for s in (-1, 1) for a in (-.22, .22) for b in (-.3, .3)]; box(x, y, .95, 2.3, .95, .07, mat('#c99a5c', .7, wear=.6), .015)
    for i, (a, c) in enumerate(((-.7, '#3a72bc'), (-.55, 'paper'), (-.35, '#3a72bc'))): cyl(x + .1 + a * .3, y + .1 + i * .16, 1.08 + (i == 1) * .1, .065, 1.1, mat(c, .8), axis='x', bevel=.005)
    o = box(x - .5, y - .2, 1.02, .85, .55, .015, mat('#3a72bc', .8), 0); o.rotation_euler.x = .22; o.location.z += .08; cyl(x + .85, y - .1, 1.02, .09, .2, mat('red', .35, coat=.4)); [pipe([(x + .85 + k * .02, y - .1, 1.1), (x + .85 + k * .07, y - .1, 1.45)], .016, c) for k, c in ((-1, 'yellow'), (0, 'teal'), (1, 'wood'))]
    ball(x + .45, y - .2, 1.13, .17, mat(YELLOW, .3, coat=.5), sz=.75); cyl(x + .45, y - .2, 1.03, .22, .03, mat(YELLOW, .3, coat=.5))


def build(bays, tier):
    hall(bays, tier, 'a'); G = Green(3)
    if tier == 1:
        dresser(4.3, 3.4); sofa(8.6); crate(12.0, 2.9, 0, .8); lantern_(12.0, 2.85, .82); ladder(15.3, 4.1, 3.7, c='#c9884e')
        boards(25.0, 3.0, 6.0, 5); blueprint(30.9, 1.5, 3.9, 2.1); crate(29.7, 3.0, 0, .7, m='#c99c62'); lantern_(29.7, 2.9, .72); armchair(33.2); rolls(36.3); [bucket(21.45 + i * .42, 2.4, 0, c) for i, c in enumerate(('#c9ced2', '#c9ced2'))]; sprout(16.9, 1.7, G, 1.0)
    else:
        first_coat(.6, 12.9); scaffold(3.4, 2); boards(6.6, 2.85, 4.6, 2, 3, seed=3); [bucket(x, 2.7, z, c, p) for x, z, c, p in ((10.35, 0, 'steel', '#f0dcb2'), (10.85, 0, 'white', '#f0dcb2'), (8.3, 1.6, 'steel', '#f0dcb2'))]; armchair(12.6); ladder(15.6, 4.1, 3.7, c='#c9884e')
        doorway(24.4); blueprint(30.9, 1.72, 3.5, 1.9); plan_table(30.7); crate(34.2, 3.2, 0, .95, m='#c99c62'); crate(34.25, 3.2, .95, .7); rolls(36.3)
        for x, a, y, z, f in ((4.9, 'hammer', 2.75, 1.6, 0), (8.9, 'tend', 2.75, 1.6, 0), (22.9, 'hammer', .8, 0, 0), (30.5, 'read', .8, 0, 0), (13.9, 'work', .8, 0, 1), (34.3, 'carry', .8, 0, 1), (7.0, 'carry', .75, 0, 0), (26.0, 'tend', .8, 0, 1)): post(x, a, y, z, bool(f))
    G.done()
