"""holding_cells: barred cells across the back, a heavy door, and a guard with the keys."""
from props import *

THEME = dict(THEMES['security'], wall='#a3b9ba', dado='#59687a', trim='#2d3340', floor='#74767c', ceil='#585e68')
WEAR = {1: .9, 2: .5, 3: .25}
YB = 2.75       # where the bars stand


def paint(tier): return mat('#e0a030', .4, .1, wear=WEAR[tier] * .8, coat=.3)
def bar_steel(): return mat('#b9c6d0', .28, .6)


def cot(x, y, z, w, blanket, tier, made=True):
    """A cot hung from the wall on two chains."""
    f = mat('steel_dark', .4, wear=.4); box(x, y, z, w, 1.05, .1, f, .03); cloth(x, y, z + .09, w - .1, .98, mat('#d8cdb4', .95), .14, .06)
    cloth(x - w / 2 + .38, y, z + .24, .55, .75, mat('white', .95), .12, .1); b = mat(blanket, .95, wear=.3)
    if made: cloth(x + .32, y - .04, z + .2, w - .95, 1.08, b, .1, .05); box(x - .12, y - .57, z + .12, .1, .03, .14, 'cream', .01)
    else: ball(x + .4, y - .05, z + .32, .36, b, sx=1.5, sy=1.1, sz=.5); cloth(x + w / 2 - .5, y - .3, z - .05, .7, .5, b, .3, .1, 12)
    for s in (-1, 1): pipe([(x + s * (w / 2 - .05), y - .5, z + .08), (x + s * (w / 2 - .05), DEPTH - .12, z + 1.0)], .022, 'steel')


def tally(x, z, n):
    """Days, scratched in fives."""
    k = mat('#5d5347', .9)
    for i in range(n):
        g, r = divmod(i, 5); cx = x + (g % 3) * .4; cz = z - (g // 3) * .34
        if r < 4: box(cx + r * .07, DEPTH - .13, cz, .022, .02, .22, k, 0)
        else: pipe([(cx - .05, DEPTH - .14, cz + .04), (cx + .27, DEPTH - .14, cz + .19)], .012, k)


def cell(x0, x1, num, tier, kind=0, door='r'):
    """The hero: one cell, warm behind its bars."""
    w = x1 - x0; x = (x0 + x1) / 2; m = paint(tier); st = bar_steel(); h = 3.25
    wall = mat(['#c8b48e', '#b9b59a', '#c9a98a', '#b7b3a2'][kind % 4], .85, wear=WEAR[tier]); side = mat('#77828e', .7, wear=WEAR[tier])
    box(x, DEPTH - .09, 0, w, .08, h, wall, 0); box(x, DEPTH - .12, 0, w, .06, .9, mat('#8a6f58', .85, wear=WEAR[tier]), 0)
    for s in (x0, x1): box(s, (YB + DEPTH) / 2, 0, .16, DEPTH - YB + .12, h, side, .03)
    cx = x - .15 if door == 'r' else x + .15
    cot(cx, 3.6, .62, w - .75, ['orange', 'teal', 'plum', 'olive'][kind % 4], tier, kind % 3 != 1)
    # each one lived in differently
    if kind % 4 == 0: tally(x - w * .28, 2.35, 13); cyl(x1 - .42, 3.55, 0, .19, .42, mat('steel', .4, .4, wear=.4), r2=.23)
    elif kind % 4 == 1:
        box(x - .1, DEPTH - .13, 1.85, .95, .02, .72, mat('sky', .8, wear=.3), .005, tilt=3); ball(x + .15, DEPTH - .15, 2.35, .1, 'yellow', sy=.1); slab([(x - .55, 1.9), (x + .35, 1.86), (x + .1, 2.2), (x - .1, 2.05), (x - .3, 2.3)], DEPTH - .16, .01, mat('green', .8), 0)
        potplant(x1 - .42, 3.45, 0, 1.1, 'amber', seed=1)
    elif kind % 4 == 2:      # a way out, half dug, badly hidden
        cyl(x1 - .62, DEPTH - .13, 1.5, .3, .03, 'ink', axis='y', bevel=0); box(x1 - .82, DEPTH - .17, 1.3, .52, .02, .75, mat('paper', .8, wear=.4), .005, tilt=-14); cyl(x1 - .78, DEPTH - .19, 1.72, .13, .01, 'red', axis='y', bevel=0)
        ball(x1 - .5, 3.4, .03, .32, 'soil', sz=.5); ball(x1 - .3, 3.25, .02, .2, 'soil', sz=.5)
    else:
        for k, c in enumerate(('red', 'teal', 'cream', 'amber', 'navy')): box(x - .4 + k * .13, DEPTH - .25, 2.09, .1, .22, .36 + (k % 2) * .06, mat(c, .7), .01, tilt=0 if k < 4 else 14)
        box(x - .1, DEPTH - .25, 2.02, 1.0, .3, .07, 'wood', .02); tally(x - .3, 1.62, 5)
    # a lamp in a cage on the ceiling of it
    cyl(x, 3.45, h - .12, .2, .12, 'steel_dark'); ball(x, 3.45, h - .16, .15, glow('#ffc878', 12), sz=.8); light(x, 3.3, h - .3, 30, '#ffc67a', .4); mark('lamp', x, 3.45, h - .18, .3, '#ffc878')
    # the front: sill, lintel, bars and the gate
    box(x, YB, 0, w, .2, .14, m, .04); box(x, YB, h - .05, w + .12, .3, .38, m, .06); box(x, YB, 1.52, w, .1, .12, m, .02)
    n = max(5, round(w / .285))
    for i in range(1, n): cyl(x0 + w * i / n, YB, .1, .048, h - .1, st, bevel=0, seg=14)
    g0, g1 = (x1 - 1.22, x1 - .08) if door == 'r' else (x0 + .08, x0 + 1.22)
    for gx in (g0, g1): box(gx, YB - .1, .14, .11, .12, h - .26, m, .03)
    for gz in (.14, 1.46, h - .3): box((g0 + g1) / 2, YB - .1, gz, g1 - g0, .12, .12, m, .03)
    lx = g0 + .12 if door == 'r' else g1 - .12; box(lx, YB - .18, 1.3, .3, .16, .42, mat('steel_dark', .35, .3, wear=.3), .04); cyl(lx, YB - .28, 1.56, .06, .04, 'brass', axis='y'); box(lx, YB - .28, 1.4, .035, .03, .12, 'ink', .005)
    # number and its little light
    cyl(x, YB - .17, h + .14, .2, .05, mat('cream', .5), axis='y'); text(str(num), x, YB - .21, h + .035, .29, 'ink', .01)
    c = 'red' if kind % 3 != 1 else 'mint'; cyl(x + .42, YB - .17, h + .14, .08, .06, glow('#e8301c' if c == 'red' else '#4fd07a', 1.4), axis='y'); mark('blink', x + .42, YB - .2, h + .14, .08, c)


def heavy_door(x, tier, sign=True):
    """The door everything here depends on."""
    y = DEPTH - .06; f = mat('#3b4454', .4, .2, wear=WEAR[tier]); p = mat('#5f7f98', .35, .2, wear=WEAR[tier], coat=.3); m = paint(tier); w = 1.75; h = 3.0
    box(x, y, 0, w + .55, .3, h + .28, f, .1); box(x, y - .16, .08, w, .24, h - .1, p, .12); box(x, y - .3, .28, w - .4, .05, .95, mat(mixc('#5f7f98', '#ffffff', .12), .35, .2, wear=WEAR[tier]), .06); box(x, y - .3, 1.95, w - .4, .05, .8, mat(mixc('#5f7f98', '#ffffff', .12), .35, .2, wear=WEAR[tier]), .06)
    for z in (.55, 1.55, 2.55): cyl(x - w / 2 - .02, y - .26, z - .17, .1, .34, 'steel_dark'); box(x - w / 2 + .32, y - .33, z - .07, .62, .06, .14, 'steel_dark', .02)
    box(x, y - .34, 2.2, .7, .06, .26, 'steel_dark', .04); box(x, y - .38, 2.25, .56, .04, .15, glow('#ffd28a', 3), .02)
    for zz in (1.36, 1.72): cyl(x + .15, y - .4, zz, .07, 1.7, mat('chrome', .2, .7), axis='x'); [box(x + .15 + s * .45, y - .36, zz - .12, .16, .12, .24, m, .03) for s in (-1, 1)]
    wheel(x + .05, y - .36, 1.54, .32)
    for i in range(6): cyl(x + (-1 if i % 2 else 1) * (w / 2 + .16), y - .18, .35 + (i // 2) * 1.2, .05, .06, 'steel', axis='y', bevel=.01)
    if sign: cyl(x, y - .22, h + .5, .17, .2, 'steel_dark', axis='y'); ball(x, y - .36, h + .5, .16, glow('#e8301c', 1.1)); light(x, y - .8, h + .5, 5, '#ff7050', .2, 'POINT'); mark('blink', x, y - .4, h + .5, .2, 'red')


def keys(x, z, s=1.0, y=DEPTH - .1):
    """A ring of keys as big as a dinner plate."""
    b = mat('brass', .25, .75, coat=.3); box(x, y, z + .2 * s, .62 * s, .08, .3 * s, 'wood_dark', .03); cyl(x, y - .12, z + .3 * s, .04, .2, 'steel', axis='y')
    ring(x, y - .16, z, .3 * s, .035 * s, b)
    for i, a in enumerate((-.7, -.25, .2, .65)):
        px, pz = x + math.sin(a) * .3 * s, z - math.cos(a) * .3 * s; ln = (.42 + .08 * (i % 2)) * s; dx, dz = math.sin(a * .5), -math.cos(a * .5); c = b if i % 2 else mat('steel', .3, .6)
        ring(px + dx * .05, y - .18 - i * .01, pz + dz * .05, .075 * s, .025 * s, c); pipe([(px + dx * .1, y - .18 - i * .01, pz + dz * .1), (px + dx * ln, y - .18 - i * .01, pz + dz * ln)], .025 * s, c)
        for k in (.72, .92): box(px + dx * ln * k + .05 * s, y - .18 - i * .01, pz + dz * ln * k - .02, .1 * s, .03, .045 * s, c, .005)


def guard_chair(x, y, face=0):
    """Low, hard and somehow comfortable, with a cushion."""
    w = mat('wood', .45, wear=.4, coat=.3); box(x, y, .4, .66, .62, .08, w, .03); cloth(x, y, .46, .58, .54, mat('teal', .95), .05, .04)
    for sx in (-1, 1):
        for sy in (-1, 1): box(x + sx * .26, y + sy * .24, 0, .08, .08, .42 if sy < 0 else 1.3, w, .02)
    for z in (.72, .98, 1.2): box(x, y + .25, z, .56, .05, .13, w, .02)


def table_(x, y, tier, w=1.5):
    """Log book, lamp, mug, and a game of draughts nobody has finished."""
    table(x, y, w, .8, 1.02); cyl(x - w * .32, y + .1, 1.02, .15, .05, 'brass'); pipe([(x - w * .32, y + .1, 1.05), (x - w * .34, y + .1, 1.5), (x - w * .2, y - .05, 1.62)], .03, 'brass', bend=.15)
    q = cyl(x - w * .16, y - .08, 1.46, .2, .2, mat('red', .35, coat=.5), r2=.08); ball(x - w * .16, y - .08, 1.48, .09, glow('#ffd58a', 12)); light(x - w * .16, y - .12, 1.42, 9, '#ffcf86', .2, 'POINT'); mark('lamp', x - w * .16, y - .1, 1.46, .2, '#ffd58a')
    box(x + .12, y - .15, 1.02, .46, .34, .05, mat('red', .7), .01, rot=8); box(x + .12, y - .15, 1.065, .42, .3, .03, 'paper', .005, rot=8)
    cyl(x + w * .38, y - .1, 1.02, .08, .16, mat('cream', .3, coat=.5), seg=20); ring(x + w * .38 + .09, y - .1, 1.1, .045, .015, mat('cream', .3)); mark('steam', x + w * .38, y - .1, 1.22, .1)


def solitary(x, tier):
    """The seventh door: solid, with a slot, and a tray on the floor."""
    p = mat('#7a4a40', .4, .1, wear=WEAR[tier], coat=.2); y = DEPTH - .06; box(x, y, 0, 1.8, .24, 3.0, mat('#3b4454', .4, .2, wear=WEAR[tier]), .08); box(x, y - .14, .06, 1.35, .16, 2.75, p, .08)
    box(x, y - .24, 2.0, .62, .06, .34, 'steel_dark', .04); [box(x - .2 + k * .1, y - .28, 2.04, .03, .03, .26, 'steel', 0) for k in range(5)]; box(x, y - .24, .75, .72, .06, .22, 'steel_dark', .04); box(x + .48, y - .24, 1.3, .12, .12, .4, 'brass', .03)
    for z in (.4, 1.4, 2.4): box(x, y - .23, z, 1.2, .03, .09, 'steel_dark', .02)
    box(x, 3.55, 0, .7, .45, .05, 'steel', .02); cyl(x - .15, 3.55, .05, .14, .08, 'cream', r2=.17); cyl(x + .2, 3.55, .05, .06, .15, 'teal')


def sink(x, tier):
    y = DEPTH - .4; box(x, y, .95, .9, .6, .26, mat('white', .25, wear=WEAR[tier] * .4, coat=.6), .1); box(x, y - .03, 1.19, .62, .36, .03, mat('#6f8088', .3), .02); pipe([(x, y, .95), (x, y, .45), (x, DEPTH, .45)], .06, 'steel', bend=.15); pipe([(x, DEPTH - .1, 1.6), (x, y - .05, 1.6), (x, y - .05, 1.42)], .035, 'chrome', bend=.1); mark('drip', x, y - .05, 1.4, .15)
    box(x, DEPTH - .08, 1.85, .72, .06, .9, 'steel_dark', .04); box(x, DEPTH - .12, 1.91, .6, .03, .78, mat('#dff0f2', .08, .9), .02)


def notice(x, z, tier):
    y = DEPTH - .06; box(x, y, z, 1.3, .06, .7, mat('wood_dark', .5, wear=.4), .03); text('KEEP\nBEHIND\nTHE LINE', x, y - .05, z + .49, .19, 'cream', .01)


def camera(x, z, flip=1):
    """An eye on a bracket."""
    y = DEPTH - .1; pipe([(x, y, z + .25), (x, y - .35, z + .25), (x, y - .35, z + .1)], .04, 'steel_dark', bend=.1); q = box(x + flip * .06, y - .42, z - .12, .5, .24, .24, mat('white', .35, coat=.4), .06, tilt=flip * 16); cyl(x + flip * .3, y - .42, z - .07, .08, .12, 'ink', axis='x'); cyl(x - flip * .1, y - .56, z + .04, .03, .03, glow('#e8301c', 2.4), axis='y'); mark('blink', x - flip * .1, y - .57, z + .04, .06, 'red')


def desk_(x, y, tier, w):
    """The guard's table, or once there is money for it, a console that watches every cell."""
    if tier < 3: return table_(x, y, tier, w)
    console(x, y + .1, w + .1, 'steel_blue', 2 if w > 1.5 else 1, 'mint', 1.1); cyl(x + w * .42, y - .2, 1.0, .08, .16, mat('cream', .3, coat=.5), seg=20); mark('steam', x + w * .42, y - .2, 1.2, .1)


def build(bays, tier):
    W, t = shell(bays, THEME, tier)
    for z, r, c in ((4.12, .09, 'steel_blue'), (3.88, .05, 'copper')): pipe([(0, DEPTH - .2, z), (W, DEPTH - .2, z)], r, mat(c, .35, .4, wear=.4))
    # the line nobody is to cross
    n = round(W / .55); y0 = 1.8; box(W / 2, y0 + .02, 0, W - .5, .2, .012, mat('yellow', .6, wear=.7), 0)
    for i in range(n):
        cx = .3 + (W - .6) * (i + .5) / n; o = box(cx, y0 + .02, 0, .2, .2, .016, mat('ink', .7), 0); o.data.vertices.foreach_set('co', [v for p in [(q.co.x + (.09 if q.co.y > 0 else -.09), q.co.y, q.co.z) for q in o.data.vertices] for v in p])
    if bays == 1:
        cell(.75, 3.55, 1, tier, 0); heavy_door(4.72, tier); keys(3.86, 2.95, .85, y=2.75)
        post(1.4, 'talk'); post(3.05, 'read', flip=True); post(4.75, 'idle', flip=True)
    elif bays == 2:
        cell(.75, 3.55, 1, tier, 0); cell(3.6, 6.2, 2, tier, 1); o = BAY
        heavy_door(o + 1.55, tier); keys(o + 3.05, 2.75, 1.0); desk_(o + 3.0, 2.7, tier, 1.3); cell(o + 3.75, o + 5.75, 3, tier, 2)
        guard_chair(o + 1.95, 1.0); post(1.4, 'talk'); post(3.1, 'read'); post(4.8, 'tend'); post(o + 1.95, 'sit', y=.95); post(o + 3.4, 'work'); post(o + 5.0, 'talk', flip=True)
    elif bays == 3:
        cell(.75, 3.55, 1, tier, 0); cell(3.6, 6.2, 2, tier, 1); o = BAY
        notice(o + .95, 2.75, tier); heavy_door(o + 2.75, tier); keys(o + 4.55, 2.8, 1.15); desk_(o + 4.75, 2.8, tier, 1.7); guard_chair(o + 5.0, 1.0)
        cell(2 * BAY + .2, 2 * BAY + 2.95, 3, tier, 2, 'l'); cell(2 * BAY + 3.0, 2 * BAY + 5.65, 4, tier, 3, 'l')
        post(1.4, 'talk'); post(3.1, 'read'); post(4.8, 'talk', flip=True); post(o + 1.4, 'idle'); post(o + 3.2, 'read'); post(o + 5.0, 'sit', y=.95, flip=True); post(2 * BAY + 1.4, 'talk'); post(2 * BAY + 3.2, 'read', flip=True); post(2 * BAY + 5.0, 'talk', flip=True)
    else:
        cell(.75, 3.55, 1, tier, 0); cell(3.6, 6.2, 2, tier, 1); o = BAY
        notice(o + .95, 2.75, tier); heavy_door(o + 2.75, tier); keys(o + 4.55, 2.8, 1.15); desk_(o + 4.75, 2.8, tier, 1.7); guard_chair(o + 2.7, 1.0)
        cell(2 * BAY + .2, 2 * BAY + 2.95, 3, tier, 2, 'l'); cell(2 * BAY + 3.0, 2 * BAY + 5.9, 4, tier, 3, 'l'); q = 3 * BAY
        solitary(q + 1.4, tier); sink(q + 2.95, tier); cell(q + 3.65, q + 5.7, 5, tier, 1)
        post(1.4, 'talk'); post(3.1, 'read'); post(4.8, 'talk', flip=True); post(o + 1.2, 'idle'); post(o + 2.7, 'sit', y=.95); post(o + 4.4, 'read'); post(2 * BAY + 1.6, 'talk'); post(2 * BAY + 3.2, 'read', flip=True); post(2 * BAY + 5.0, 'talk', flip=True); post(q + 1.4, 'read'); post(q + 3.0, 'carry'); post(q + 4.9, 'talk')
    if tier > 1:
        if bays == 2: camera(BAY + .4, 3.35)
        elif bays > 2: camera(BAY + .5, 3.75)
        else: camera(3.85, 3.6)
    if tier == 1:
        box(W - .02, 3.1, 1.75, .05, .9, .7, mat('steel', .5, .3, wear=.9), .02); box(W - 1.0 if bays == 1 else BAY + 1.0, DEPTH - .02, 1.6, .5, .05, .4, mat('steel', .5, .3, wear=.9), .02, tilt=6)
    for b in range(bays):
        tube_lamp(b * BAY + 3.2, 1.6, 2.0, color='#ffe8c8', power=92 if tier < 3 else 110)
        if tier == 3 and b == 1: bell_lamp(b * BAY + (4.75 if bays > 2 else 3.0), 2.4, .7, power=30, shade='red', r=.32)
