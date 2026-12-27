"""maintenance_bay: a wall of tools over a bench, and a pump up on the lift with its cover off."""
import bmesh
from mathutils import Matrix

import kit
from props import *
from rooms.generator_hall import paint, rivets, stripes, plate, mug, cat, toolbox, spanner, extinguisher, coils_of_cable

LOOK = dict(wall='#c6c4bc', dado='#6b7079', trim='#3a3e47', floor='#7f8083', plan='slab', ceil='#5b5e64', fill='#ffe6bf')


# ------------------------------------------------------------------ tools, flat on the board ---
def rod(x, z, L, r, m, rot, y): a = math.radians(rot); return pipe([(x - math.sin(a) * L / 2, y, z - math.cos(a) * L / 2), (x + math.sin(a) * L / 2, y, z + math.cos(a) * L / 2)], r, m)


def hammer(x, z, y, s=1.0, c='red'):
    rod(x, z, .62 * s, .035 * s, mat('wood', .5), 0, y); rod(x, z - .18 * s, .24 * s, .045 * s, mat(c, .4), 0, y); box(x - .02 * s, y, z + .27 * s, .2 * s, .1, .12 * s, 'steel_dark', .02); cyl(x + .12 * s, y, z + .33 * s, .07 * s, .1 * s, 'chrome', axis='x'); slab([(x - .12 * s, z + .29 * s), (x - .27 * s, z + .25 * s), (x - .12 * s, z + .38 * s)], y - .04, .08, 'steel', .01)


def saw(x, z, y, s=1.0):
    slab([(x - .42 * s, z + .1 * s), (x + .5 * s, z + .1 * s), (x + .5 * s, z + .0 * s), (x - .42 * s, z - .16 * s)], y - .01, .025, mat('chrome', .25, .6), .005); o = mat('orange', .4, coat=.4)
    ring(x - .52 * s, y, z - .02 * s, .13 * s, .045 * s, o); box(x - .42 * s, y, z - .15 * s, .08 * s, .07, .27 * s, o, .02)


def driver(x, z, y, s=1.0, c='amber'):
    rod(x, z + .16 * s, .26 * s, .02 * s, 'chrome', 0, y); cyl(x, y, z - .22 * s, .055 * s, .26 * s, mat(c, .3, coat=.6), bevel=.02); cyl(x, y, z + .02 * s, .035 * s, .03 * s, 'chrome')


def pliers(x, z, y, s=1.0, c='teal'):
    m = mat(c, .4, coat=.4)
    for k in (-1, 1): pipe([(x + k * .13 * s, y, z - .3 * s), (x + k * .1 * s, y, z - .1 * s), (x, y, z + .06 * s)], .038 * s, m, bend=.1); slab([(x, z + .02 * s), (x + k * .08 * s, z + .08 * s), (x + k * .015 * s, z + .27 * s)], y - .03, .06, 'steel', .01)
    cyl(x, y - .03, z + .06 * s, .045 * s, .05, 'chrome', axis='y')


def gear(x, y, z, r, m='steel', n=11, thick=.12):
    """A spare gear, face to the glass."""
    pts = []
    for i in range(n):
        for f, q in ((-.27, .8), (-.17, 1), (.17, 1), (.27, .8)): a = (i + f) / n * 2 * math.pi; pts.append((x + math.cos(a) * r * q, z + math.sin(a) * r * q))
    g = mat(m, .35, .5, wear=.4); slab(pts, y - thick / 2, thick, g, .015); cyl(x, y - thick / 2, z, r * .34, .06, g, axis='y'); cyl(x, y - thick / 2 - .03, z, r * .17, .03, 'ink', axis='y', bevel=0)


def ghost(x, z, L, y, rot=0):
    """The painted outline of a tool somebody has borrowed."""
    m = mat('#8a6a3e', .9); rod(x, z, L * .8, .035, m, rot, y); a = math.radians(rot); cyl(x + math.sin(a) * L * .4, y, z + math.cos(a) * L * .4, .09, .02, m, axis='y', bevel=0)


def pegboard(x, w, tier, z=1.8, h=1.9):
    """The back wall of the shop: amber board, every tool in its place, or most of them."""
    y = DEPTH - .16; f = y - .1; box(x, y + .02, z, w, .12, h, mat('#eeb457' if tier > 1 else '#d3a35c', .7, wear=(.8, .4, .2)[tier - 1]), .03)
    for zz in (z - .04, z + h - .04): box(x, y - .02, zz, w + .12, .2, .09, 'steel_dark', .02)
    for s in (-1, 1): box(x + s * w / 2, y - .02, z, .09, .2, h, 'steel_dark', .02)
    nx, nz = round(w / .21), round(h / .21); hole = mat('#8b6230', .9)
    def make(bm):
        for i in range(1, nx):
            for j in range(1, nz): bmesh.ops.create_circle(bm, cap_ends=True, segments=8, radius=.018, matrix=Matrix.Translation((x - w / 2 + i * w / nx, y - .045, z + j * h / nz)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    kit._add(kit._mesh('holes', make), hole, smooth=False)
    L, R, top, low = x - w / 2, x + w / 2, z + h * .69, z + h * .25; wide = w > 2.8
    for i in range(3): spanner(L + .3 + i * .31, f - .02, top - i * .04, 1.02 - i * .16, 'chrome')           # a family of spanners
    hammer(L + 1.38, top - .03, f, 1.45)
    if wide: hammer(L + 1.88, top - .03, f, 1.3, 'teal') if tier > 1 else ghost(L + 1.88, top, .9, y - .05)
    saw(R - .52, top + .16, f, .8)
    for i, c in enumerate(('red', 'amber', 'teal', 'blue')[:4 if wide else 3]): driver(L + .26 + i * .25, low + .02, f, 1.2, c) if not (tier == 1 and i == 1) else ghost(L + .26 + i * .25, low, .6, y - .05)
    pliers(L + (1.42 if wide else 1.17), low, f, 1.3, 'red'); gear(R - .4, f, low + .06, .32, 'brass')
    if wide: pliers(L + 1.88, low, f, 1.2) if tier > 1 else ghost(L + 1.88, low, .6, y - .05); ring(R - 1.0, f, low + .04, .17, .06, mat('ink', .6))
    light(x, y - 1.9, z + h + .1, 12 * w, '#ffe0b0', w * .7, aim=(x, y, z + h * .5))


def bench(x, w, tier, y=3.45, things=0):
    """Timber top, steel legs, drawers, a vice and whatever was left on it."""
    d = mat('steel_dark', .4, .3, wear=.4); s = paint('#7b8794', tier); box(x, y, .98, w, 1.0, .14, mat('wood', .5, wear=(.8, .5, .3)[tier - 1]), .04)
    for q in (-1, 1): box(x + q * (w / 2 - .4), y + .02, 0, .7, .85, .98, s, .05)
    for q in (-1, 1):
        for j in range(3): box(x + q * (w / 2 - .4), y - .42, .1 + j * .29, .58, .05, .24, mat('amber' if j == 2 else mixc('#7b8794', '#ffffff', .2), .4, wear=.3), .02); box(x + q * (w / 2 - .4), y - .46, .2 + j * .29, .22, .04, .04, 'chrome', .01)
    box(x, y + .1, .16, w - 1.5, .6, .06, d, .01) if w > 2 else None
    vx = x + w / 2 - .35; b = mat('blue', .35, .1, coat=.4); box(vx, y - .3, 1.12, .3, .3, .16, b, .03); box(vx - .1, y - .3, 1.24, .13, .34, .2, b, .03); box(vx + .14, y - .3, 1.24, .11, .34, .2, b, .03); cyl(vx + .28, y - .3, 1.33, .03, .34, 'chrome', axis='x'); cyl(vx + .42, y - .3, 1.33, .018, .26, 'chrome', axis='y')
    mark('spark', vx, y - .45, 1.45, .15)
    r = mat('#d95f45', .95); cloth(x + .1, y - .4, 1.1, .5, .34, r, .05, .03, 14); slab([(x - .12, .78), (x + .02, .72), (x + .18, .8), (x + .3, .74), (x + .32, 1.12), (x - .12, 1.12)], y - .56, .05, r, .02)
    mug(x - w / 2 + .3, y - .25, 1.12, 'mint'); cyl(x - w / 2 + .62, y - .1, 1.12, .12, .2, mat('copper', .3, .6)); pipe([(x - w / 2 + .62, y - .1, 1.3), (x - w / 2 + .62, y - .1, 1.42), (x - w / 2 + .86, y - .2, 1.56)], .02, mat('copper', .3, .6), bend=.06)
    if things: gear(x - .28, y - .1, 1.32, .2, 'steel')


def scissor(x, tier, top=1.15, w=1.75, y=2.95):
    """The lift."""
    a = paint('#f0a53a', tier); d = mat('steel_dark', .4, .4, wear=.4); box(x, y, 0, w, 1.35, .16, d, .04); L = math.hypot(w - .3, top - .32); q = math.degrees(math.atan2(top - .32, w - .3))
    for yy in (y - .55, y + .5):
        for s in (-1, 1): box(x, yy + s * .035, (top + .06) / 2 - .05, L, .07, .13, a, .02, tilt=s * q)
        cyl(x, yy - .06, (top + .08) / 2 + .02, .09, .12, 'chrome', axis='y')
    pipe([(x - w * .3, y, .16), (x + w * .16, y, top - .14)], .09, 'chrome'); pipe([(x - w * .3, y, .16), (x - w * .05, y, .16 + (top - .3) * .54)], .13, d)
    box(x, y, top - .12, w + .12, 1.45, .2, a, .05); stripes(x, y - .74, top - .1, w, .16)


def pump_on(x, tier, z=1.23, y=2.9, c='#2f9b8f'):
    """The job in hand: a big teal pump, cover off, its impeller showing."""
    m = paint(c, tier); d = mat('steel_dark', .4, .4, wear=.4); st = mat('steel', .28, .6, wear=.2); r = .66; cz = z + r + .16
    for s in (-1, 1): box(x - .15 + s * .4, y, z, .22, .8, .32, d, .03)
    cyl(x - .15, y, cz, r, .62, m, axis='y', bevel=.12); slab([(x - .15 - r, cz), (x - .15 - r, cz + r + .28), (x - .15 - r + .5, cz + r + .28), (x - .15 - .1, cz + .4)], y - .24, .5, m, .06); box(x - .15 - r + .25, y, cz + r + .24, .66, .62, .13, d, .03)
    cyl(x - .15, y - .3, cz, r * .74, .06, 'ink', axis='y'); cyl(x - .15, y - .33, cz, r * .2, .16, mat('brass', .28, .7), axis='y')
    for k in range(6): a = k * math.pi / 3; pipe([(x - .15 + math.cos(a) * r * .16, y - .35, cz + math.sin(a) * r * .16), (x - .15 + math.cos(a + .45) * r * .48, y - .35, cz + math.sin(a + .45) * r * .48), (x - .15 + math.cos(a + .55) * r * .68, y - .35, cz + math.sin(a + .55) * r * .68)], .055, mat('brass', .28, .7), bend=.15)
    ring(x - .15, y - .31, cz, r * .8, .05, st); rivets([(x - .15 + math.cos(a) * r * .9, y - .32, cz + math.sin(a) * r * .9) for a in [k * math.pi / 5 for k in range(10)]], .045, 'brass')
    mark('drip', x - .15, y - .5, z + .1, .15)
    cyl(x + .62, y + .05, cz - .08, .4, .6, paint('#8b949c', tier), axis='x', bevel=.08); [cyl(x + .44 + k * .13, y + .05, cz - .08, .44, .05, d, axis='x') for k in range(4)]


def motor_on(x, tier, z=1.23, y=2.9):
    """Another job: a red motor on its side, windings out."""
    m = paint('#c8402f', tier); d = mat('steel_dark', .4, .4, wear=.4); cz = z + .68; box(x, y, z, 1.3, .9, .2, d, .03); cyl(x - .1, y, cz, .54, 1.05, m, axis='x', bevel=.1)
    for k in range(6): cyl(x - .5 + k * .16, y, cz, .58, .05, m, axis='x')
    cyl(x + .55, y, cz, .44, .2, mat('#f0a254', .3, .45), axis='x', bevel=.05); cyl(x + .8, y, cz, .1, .5, 'chrome', axis='x'); box(x - .1, y - .1, cz + .5, .42, .4, .24, d, .04); pipe([(x - .1, y - .2, cz + .7), (x - .1, y - .3, cz + .95), (x + .35, y - .45, cz + .8), (x + .5, y - .5, cz + .5)], .03, 'red', bend=.15)


def hoist(x, tier, drop=1.0, x0=None, x1=None, y=2.7, load=None):
    """A beam across the roof, and a hook on a chain."""
    a = paint('#f0a53a', tier); d = mat('steel_dark', .4, .4, wear=.4)
    if x0 is not None: box((x0 + x1) / 2, y, H - .46, x1 - x0, .34, .06, a, .01); box((x0 + x1) / 2, y, H - .42, x1 - x0, .08, .34, a, .01); box((x0 + x1) / 2, y, H - .1, x1 - x0, .34, .06, a, .01)
    box(x, y, H - .8, .46, .42, .38, d, .06); stripes(x, y - .22, H - .72, .4, .13); z = H - .8 - drop
    for i in range(int(drop / .115)): ring(x, y, H - .84 - i * .115, .06, .02, 'steel', axis='y' if i % 2 else 'x')
    cyl(x, y, z - .08, .1, .16, 'red'); pipe([(x, y, z - .05), (x, y, z - .2), (x + .14, y, z - .3), (x + .02, y, z - .44), (x - .13, y, z - .32)], .035, 'chrome', bend=.1)


def rotor(x, z, y=2.75, r=.76):
    """A turbine wheel hanging from the hoist, waiting for its blades to be trued."""
    st = mat('#b4bec4', .25, .6, wear=.2); br = mat('brass', .28, .7); n = 12
    for k in (-1, 1): pipe([(x, y, 3.0), (x + k * .2, y, z + .2), (x + k * .16, y, z)], .035, mat('orange', .8), bend=.1)
    for k in range(n):
        a = k * 2 * math.pi / n; p = [(.22, -.16), (.55, -.17), (.98, -.08), (1.0, .14), (.6, .15), (.22, .2)]
        slab([(x + r * u * math.cos(a + v), z + r * u * math.sin(a + v)) for u, v in p], y - .1 + .06 * (k % 2), .07, st, .015)
    ring(x, y, z, r * .62, .035, br); cyl(x, y - .02, z, r * .3, .36, br, axis='y', bevel=.05); cyl(x, y - .22, z, r * .12, .1, 'steel_dark', axis='y')


def spares(x, w, tier, seed=3, top=True):
    """Racking for spare parts: wheels, gears, elbows, tins, a coil of hose."""
    def fill(px, y, z, i, rnd, gap):
        if i == 3 and not top: return 9
        k = rnd.choice('gwtbpc')
        if k == 'g': r = min(.24, gap * .45); gear(px + .15, y - .15, z + r, r, rnd.choice(['steel', 'brass', 'rust'])); return .56
        if k == 'w': wheel(px + .14, y - .1, z + .24, .2, rnd.choice(['red', 'teal', 'amber'])); return .52
        if k == 't': [cyl(px + .02 + j * .24, y - .12, z, .105, .26, mat(rnd.choice(['red', 'amber', 'mint', 'cream']), .35, coat=.3), bevel=.02) for j in range(2)]; return .52
        if k == 'p': [cyl(px + .1, y, z + .09 + (j // 2) * .15, .075, .62, mat('copper', .3, .6), axis='y') if j < 3 else None for j in range(4)]; cyl(px + .27, y, z + .09, .075, .62, mat('copper', .3, .6), axis='y'); return .5
        if k == 'c': ring(px + .15, y - .12, z + .22, .16, .06, mat('ink', .6)); return .5
        box(px + .12, y, z, .4, .5, min(gap, .36), mat(rnd.choice(['amber', 'steel_blue', 'amber', 'rust']), .5, wear=.5), .04); box(px + .12, y - .26, z + .1, .22, .02, .12, 'cream', .01); return .5
    shelf(x, w=w, h=2.75, rows=4, m='steel_dark', fill=fill, seed=seed)


def chest(x, tier, y=1.95, s=1.0, z=0):
    """The red tool trolley."""
    m = paint('#c8402f', tier); d = mat('steel_dark', .4, .4, wear=.4)
    for a in (-.36, .36): cyl(x + a * s, y - .2, .1, .1, .07, 'rubber', axis='y'); cyl(x + a * s, y + .2, .1, .1, .07, 'rubber', axis='y')
    box(x, y, .18, 1.0 * s, .6, .82, m, .05); box(x, y, 1.0, 1.06 * s, .66, .06, d, .02)
    for j in range(4): box(x, y - .3, .24 + j * .19, .88 * s, .04, .155, mat(mixc('#c8402f', '#ffffff', .12), .35, coat=.3), .015); box(x, y - .33, .33 + j * .19, .5 * s, .03, .03, 'chrome', .01)
    pipe([(x + .53 * s, y - .2, .9), (x + .66 * s, y - .2, .95), (x + .66 * s, y + .2, .95), (x + .53 * s, y + .2, .9)], .025, 'chrome', bend=.05)


def pillar_drill(x, tier, y=3.2):
    """A drill press."""
    m = paint('#7b8794', tier); d = mat('steel_dark', .4, .4, wear=.4); box(x, y, 0, .9, .9, .5, d, .05); cyl(x, y + .2, .5, .1, 2.3, 'chrome'); box(x, y - .08, 1.2, .72, .7, .1, d, .03); box(x, y, 2.1, .6, 1.0, .75, m, .12); box(x, y - .52, 2.25, .34, .05, .4, 'amber', .02)
    cyl(x, y - .25, 1.85, .11, .3, 'steel'); cyl(x, y - .25, 1.52, .035, .34, 'chrome'); box(x - .05, y - .2, 1.3, .3, .3, .09, 'brass', .01); [pipe([(x + .32, y - .2, 2.35), (x + .5, y - .2 + math.cos(a) * .3, 2.35 + math.sin(a) * .3)], .022, 'chrome') for a in (.4, 2.5, 4.6)]; mark('spark', x, y - .3, 1.45, .2)


def wireless(x, y, z):
    """The radio that is always on."""
    box(x, y, z, .56, .24, .36, mat('teal', .4, coat=.4), .07); cyl(x - .13, y - .13, z + .18, .11, .03, 'cream', axis='y'); box(x + .13, y - .13, z + .19, .2, .02, .09, glow('#ffd07a', 3), .01); [cyl(x + .07 + i * .12, y - .13, z + .09, .032, .03, 'brass', axis='y') for i in range(2)]; pipe([(x + .22, y, z + .34), (x + .38, y, z + .72)], .012, 'chrome')


def build(bays, tier):
    W, t = shell(bays, LOOK, tier); p = (100, 110, 120)[tier - 1]; lamp = lambda x, d=.62: bell_lamp(x, 1.75, d, shade='amber', power=p * (1 if bays < 3 else .7), color='#ffd292')
    pipe([(0, 3.95, 4.05), (W, 3.95, 4.05)], .09, mat('steel', .35, .4, wear=.4)); pipe([(0, 3.98, 3.82), (W, 3.98, 3.82)], .05, mat('amber', .4, wear=.4))
    if bays == 1:
        pegboard(2.35, 2.5, tier); bench(2.4, 2.6, tier); scissor(4.75, tier, w=1.45); pump_on(4.75, tier); hoist(4.75, tier, .25, 0, W) if tier > 1 else None
        lamp(2.6, .34); lamp(4.75, .34) if tier == 1 else tube_lamp(5.0, 1.4, 1.3, color='#ffdca4', power=60); post(1.7, 'work'); post(3.3, 'hammer'); post(5.4, 'tend', flip=True)
    elif bays == 2:
        pegboard(2.55, 3.0, tier); bench(2.6, 3.0, tier, things=1); scissor(5.2, tier, w=1.6); pump_on(5.2, tier)
        spares(8.15, 2.3, tier, top=False); scissor(10.75, tier, .75, 1.6); motor_on(10.75, tier, .83); hoist(10.6, tier, .35, 6.6, W); chest(9.35, tier, 2.5) if tier > 1 else crate(9.5, 2.9, 0, .8)
        plate('REPAIRS', 6.4, DEPTH - .4, 2.95, .2, 'amber'); wireless(7.75, 3.6, 2.82); cat(8.7, 3.6, 2.8, s=1.05); lamp(2.6, .34); lamp(5.0, .34); lamp(9.0, .34)
        post(1.3, 'work'); post(2.7, 'hammer'); post(4.1, 'tend'); post(7.7, 'read'); post(9.3, 'tend'); post(11.9, 'work', flip=True)
        front(toolbox, 7.0, .3, 0, 'amber', .85)
    elif bays == 3:
        pegboard(2.75, 3.2, tier); bench(2.8, 3.2, tier, things=1); scissor(5.55, tier, w=1.7); pump_on(5.55, tier); hoist(9.6, tier, .12, 6.6, 12.6, 2.75); rotor(9.6, 2.1); spares(7.75, 1.7, tier, top=False); spares(11.5, 1.8, tier, 8, False); cat(11.5, 3.6, 2.8, s=1.1)
        scissor(14.4, tier, .75, 1.7); motor_on(14.4, tier, .83); pillar_drill(16.6, tier); coils_of_cable(17.8, 2.6); extinguisher(13.4, 1.6); plate('REPAIRS', 15.5, DEPTH - .06, 3.05, .24, 'amber'); chest(12.75, tier, 2.6)
        crate(17.85, 3.4, 0, .8); wireless(7.7, 3.6, 2.82)
        for x in (2.8, 5.55, 8.0, 11.2, 14.4, 16.9): lamp(x, .34)
        post(1.6, 'work'); post(3.1, 'hammer'); post(4.5, 'tend'); post(7.2, 'read'); post(8.6, 'tend'); post(11.4, 'carry'); post(13.0, 'hammer'); post(16.2, 'work'); post(17.7, 'talk', flip=True)
        front(toolbox, 6.6, .3, 0, 'amber', .85)
    else:
        pegboard(2.75, 3.2, tier); bench(2.8, 3.2, tier, things=1); scissor(5.6, tier, w=1.7); pump_on(5.6, tier); spares(8.0, 2.0, tier, top=False); hoist(10.2, tier, .12, 6.6, 19.0, 2.75); rotor(10.2, 2.1); chest(11.6, tier, 2.8)
        pillar_drill(13.9, tier); spares(16.0, 2.0, tier, 8, False); cat(16.0, 3.6, 2.8, s=1.1); scissor(18.3, tier, .75, 1.7); motor_on(18.3, tier, .83); pegboard(22.1, 3.2, tier); bench(22.1, 3.2, tier); crate(24.45, 3.3, 0, .8); wireless(8.0, 3.6, 2.82)
        plate('REPAIRS', 12.8, DEPTH - .4, 2.75, .26, 'amber'); extinguisher(19.75, 1.6)
        for x in (2.8, 5.6, 8.4, 12.0, 14.0, 16.2, 18.4, 22.1): lamp(x, .34)
        post(1.6, 'work'); post(3.1, 'hammer'); post(4.5, 'tend'); post(7.6, 'read'); post(9.1, 'tend'); post(11.5, 'carry', flip=True); post(14.4, 'work', flip=True); post(15.8, 'read'); post(17.1, 'hammer'); post(19.7, 'talk', flip=True); post(21.3, 'work'); post(23.2, 'hammer', flip=True)
        front(toolbox, 6.7, .3, 0, 'amber', .85); front(toolbox, 20.4, .3, 0, 'red', .85)
