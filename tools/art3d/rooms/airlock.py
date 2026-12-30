"""airlock: The Gate. The great round door on the left, the hall where newcomers wait on the right."""
from kit import _add, _mesh
from rooms.things import *

THEME = {1: dict(THEMES['surface'], wall='#9ba2a4', dado='#697278', trim='#3d3f42', floor='#77756f', plan='plates', ceil='#62625f', fill='#ffe3b4'),
         2: dict(THEMES['surface'], wall='#a4bacb', dado='#5a7890', trim='#2c3e4e', floor='#7d858c', plan='plates', ceil='#6a7c8a', fill='#ffe3b4'),
         3: dict(THEMES['surface'], wall='#b7d3e8', dado='#3f7099', trim='#243f58', floor='#8b97a0', plan='tiles', ceil='#7f9db3', fill='#ffe3b4'),
         4: dict(THEMES['surface'], wall='#cfe0ea', dado='#2f5f8a', trim='#1f3850', floor='#9aa6ae', plan='tiles', ceil='#8fabc0', fill='#ffe3b4')}
WEAR = {1: .95, 2: .5, 3: .25, 4: .1}
DAY = '#8fd2ff'         # what comes in from outside


def frame(a, b, y, d, m, bevel=.05):
    """A solid ring between two outlines, d deep."""
    def make(bm):
        A = [bm.verts.new((x, 0, z)) for x, z in a]; B = [bm.verts.new((x, 0, z)) for x, z in b]; n = len(A)
        fs = [bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i])) for i in range(n)]
        r = bmesh.ops.extrude_face_region(bm, geom=fs); bmesh.ops.translate(bm, vec=(0, d, 0), verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = _mesh('frame', make); o.location = (0, y, 0); return _add(o, m, bevel)


def stripes(x0, x1, z0, z1, y, n):
    """Warning stripes on a plate."""
    box((x0 + x1) / 2, y + .03, z0, x1 - x0, .05, z1 - z0, mat('yellow', .5, wear=.6), .01); k = (x1 - x0) / n
    for i in range(n): slab([(x0 + i * k, z0), (x0 + (i + .5) * k, z0), (x0 + (i + 1) * k, z1), (x0 + (i + .5) * k, z1)], y - .005, .02, 'ink', 0)


def ram(x0, z0, x1, z1, y, m):
    """A hydraulic arm: dark sleeve, bright rod, fat pins."""
    mx, mz = x0 + (x1 - x0) * .56, z0 + (z1 - z0) * .56
    pipe([(x0, y, z0), (mx, y, z0 + (mz - z0))], .15, m); pipe([(mx, y, mz), (x1, y, z1)], .075, mat('chrome', .15, .85))
    pipe([(mx - (x1 - x0) * .05, y, mz - (z1 - z0) * .05), (mx, y, mz)], .18, mat('brass', .3, .6))
    for px, pz, r in ((x0, z0, .24), (x1, z1, .2)): cyl(px, y - .02, pz, r, .34, 'steel_dark', axis='y', bevel=.05); cyl(px, y - .21, pz, r * .5, .06, mat('brass', .3, .6), axis='y')


def beacon(x, z, y=3.3):
    """The alarm lamp, and the horn that goes with it."""
    cyl(x, y, z, .24, .1, 'steel_dark'); dome(x, y, z + .1, .2, glow('#ea3018', 1.3), 1.35); [pipe([(x + a * .2, y - .1, z + .08), (x + a * .14, y - .1, z + .36), (x - a * .02, y - .1, z + .4)], .018, 'steel') for a in (-1, 1)]
    light(x, y - .5, z + .1, 7, '#ff6040', .2, 'POINT'); mark('blink', x, y - .1, z + .22, .26, 'red')


def boots(x, y, m='#3a3f46', s=1.0):
    for k in (-1, 1): cyl(x + k * .15 * s, y, 0, .1 * s, .36 * s, mat(m, .45, coat=.3), r2=.12 * s); ball(x + k * .15 * s - .05, y - .1, .08 * s, .13 * s, mat(m, .45, coat=.3), sx=1.0, sy=1.35, sz=.7); cyl(x + k * .15 * s, y, .32 * s, .13 * s, .05, 'yellow')


def control(x, tier):
    """The box with the two buttons, and a lever for when the buttons do nothing."""
    y = DEPTH - .2; f = mat('#46606a', .4, .2, wear=WEAR[tier]); box(x, y, 1.2, .95, .4, 1.5, f, .06); box(x, y - .21, 2.0, .7, .04, .55, mat('cream', .5, wear=.3), .02); gauge(x - .17, y - .24, 2.28, .13, -50); gauge(x + .17, y - .24, 2.28, .13, 20)
    for k, c in ((-1, '#e8301c'), (1, '#46c878')): cyl(x + k * .2, y - .24, 1.68, .12, .1, glow(c, 1.3), axis='y', bevel=.03); ring(x + k * .2, y - .24, 1.68, .14, .025, 'steel')
    mark('blink', x - .2, y - .3, 1.68, .12, 'red'); pipe([(x - .55, y - .1, 1.45), (x - .62, y - .35, 1.95)], .04, 'chrome'); ball(x - .62, y - .36, 2.02, .1, mat('red', .3, coat=.5)); pipe([(x, y, 2.7), (x, y, H)], .06, 'copper')
    if tier > 1: screen(x, y - .05, 2.85, .62, .44, 'amber' if tier == 2 else 'mint')


def circle(x, z, r, n=48, a0=0):
    return [(x + math.cos(math.radians(a0) + k * math.tau / n) * r, z + math.sin(math.radians(a0) + k * math.tau / n) * r) for k in range(n)]


# ------------------------------------------------------------------ the door ---
# Its four steps, one colour each. The same door hangs in the hall, on the surface (scenes/hatch.py)
# and in a fight (scenes/battle_places.py), so it is built here once, in parts.
DOOR_Z, DOOR_R, BOSS = 2.1, 1.92, .62       # the middle of it above the floor, the hole it fills, and the round lock on the left leaf that the right one closes round
PAINT = {1: '#d4622a', 2: '#b6c6d2', 3: '#1b5236', 4: '#22242b'}
EDGE = {1: '#a3441c', 2: '#98a9b6', 3: '#2f7a50', 4: '#3b3e48'}
PLATE = {1: '#77726c', 2: '#4f6e86', 3: '#98a6a0', 4: '#7c93a6'}     # the wall of steel round it
DARK = {1: '#4a4240', 2: '#2c4254', 3: '#2f4038', 4: '#2b3440'}
RUST = {1: 1.0, 2: .35, 3: .3, 4: .12}


def leaf(x, s, r, z=DOOR_Z, g=.03):
    """Half a round door, seen from the front. s=-1 is the left one, which has the lock on it."""
    top, m = math.sqrt(r * r - g * g), 30; e = math.asin(g / r); b = BOSS if s < 0 else BOSS + 2 * g; q = math.asin(g / b)
    arc = [(x + s * math.sin(e + (math.pi - 2 * e) * i / m) * r, z + math.cos(e + (math.pi - 2 * e) * i / m) * r) for i in range(m + 1)]
    lock = [(x + math.cos(a) * b, z + math.sin(a) * b) for a in [-math.pi / 2 + (-q if s < 0 else q) + (math.pi + (2 * q if s < 0 else -2 * q)) * i / 18 for i in range(19)]]
    return arc + lock


def bolts(points, y, r=.05, m='steel', h=.05):
    for x, z in points: cyl(x, y, z, r, h, m, axis='y', bevel=r * .35)


def patch(x, z, w, h, y, c, tilt=0, wear=1.0):
    """An odd plate over a hole, and the screws somebody had."""
    a = math.radians(tilt); box(x, y - .03, z - h / 2, w, .07, h, mat(c, .6, .15, wear=wear), .025, tilt=tilt)
    bolts([(x + (p * (w / 2 - .09)) * math.cos(a) + (q * (h / 2 - .09)) * math.sin(a), z - (p * (w / 2 - .09)) * math.sin(a) + (q * (h / 2 - .09)) * math.cos(a)) for p in (-1, 1) for q in (-1, 1)], y - .08, .042, 'steel')


def spokes(x, y, z, r, m, t=.06, n=5):
    """A wheel worth turning."""
    ring(x, y, z, r, t, m); cyl(x, y + .02, z, r * .26, .16, m, axis='y', bevel=.03); ball(x, y - .08, z, r * .16, m)
    for k in range(n): a = k * math.tau / n + math.pi / 2; pipe([(x, y, z), (x + math.cos(a) * r, y, z + math.sin(a) * r)], t * .62, m)


def bulkhead(x, rank, how='shut', wide=None):
    """The wall the door hangs in: a round hole in a lot of steel. how: 'shut' with what holds the door and the daylight behind it, 'open' without, for a fight that comes in through the hole, and 'bare', the steel and the rim alone, for the surface."""
    z, R, y0, n = DOOR_Z, DOOR_R, 3.35, 64; hw = {1: 2.9, 2: 3.2, 3: 3.35, 4: 3.5}[rank] if wide is None else wide; wr = RUST[rank]
    steel = mat(PLATE[rank], .45, .25, wear=max(.3, wr)); dk = mat(DARK[rank], .45, .25, wear=max(.25, wr)); br = mat('brass', .28, .6); a0 = .13
    inner = circle(x, z, R + .28, n); outer = []
    for px, pz in inner:
        ux, uz = (px - x) / (R + .28), (pz - z) / (R + .28); k = min(hw / max(1e-6, abs(ux)), ((H - .02 - z) if uz > 0 else z) / max(1e-6, abs(uz))); outer.append((x + ux * k, z + uz * k))
    frame(outer, inner, y0, .82, steel, .05)
    out = .5 + .1 * rank        # every step stands further out into the hall
    frame(circle(x, z, R + .34, n), circle(x, z, R + .06, n), y0 - out + .28, out, dk, .07)
    frame(circle(x, z, R + .17, n), circle(x, z, R - .02, n), y0 - out + .2, .2, {1: mat('#7a4a34', .6, .2, wear=1), 2: mat('yellow', .4, wear=.3, coat=.4), 3: br, 4: mat('#5b6672', .28, .6, wear=.1)}[rank], .04)
    ry = y0 - out + .26
    bolts([p for p in circle(x, z, R + .26, {1: 14, 2: 24, 3: 18, 4: 24}[rank], 7) if p[1] > .12], ry, {1: .05, 2: .05, 3: .085, 4: .06}[rank], {1: 'steel', 2: 'steel', 3: br, 4: 'chrome'}[rank], {1: .05, 2: .05, 3: .12, 4: .06}[rank])
    if how == 'bare': return
    for s in (-1, 1):
        if how == 'open': box(x + s * (hw - .16), y0 - .1, 0, .28, .3, H, dk, .05); box(x + s * 2.2, y0 - .06, H - .3, hw * 2 - 4.4, .2, .28, dk, .04); [box(x + s * 2.62, y0 - .02, 1.66 + k * .26, .3, .06, .15, glow('#ffb03a', 3), .02) for k in range(4)]
        elif rank == 1:         # two thin arms, one of them mended, and plates over old holes
            ram(x + s * 2.6, 3.7, x + s * 1.42, 3.2, 3.0, dk)
            patch(x + s * 2.52, 1.9 + s * .3, .62, .85, y0 - .02, '#9a6a4a' if s < 0 else '#5f7f7a', 5 * s)
        elif rank < 4:          # four, and braces up the steel
            m = dk if rank == 2 else mat('#244636', .4, .3, wear=.3)
            ram(x + s * 2.9, 3.66, x + s * 1.48, 3.14, 2.9, m); ram(x + s * 2.9, .7, x + s * 1.48, 1.12, 2.9, m)
            box(x + s * (hw - .16), y0 - .1, 0, .28, .3, H, dk, .05); box(x + s * 2.2, y0 - .06, H - .3, hw * 2 - 4.4, .2, .28, dk, .04)
            if rank == 2:
                for k in range(4): box(x + s * 2.62, y0 - .02, 1.66 + k * .26, .3, .06, .15, glow('#ffb03a', 3), .02)
            else: bolts([(x + s * (hw - .16), .32 + k * .62) for k in range(7)], y0 - .3, .085, br, .1); [spokes(x + s * 2.56, y0 - .22, zz, .27, br, .045, 4) for zz in (1.8, 2.5)]
        else:                   # where the great bolts go in, and lamps down the steel
            box(x + s * (hw - .2), y0 - .16, 0, .4, .42, H, dk, .06)
            for zz in (z + .64, z - .64): box(x + s * 2.52, y0 - .5, zz - .37, .92, .72, .74, dk, .1); box(x + s * 2.52, y0 - .88, zz - .28, .66, .06, .56, mat('#59697a', .35, .4, wear=.15), .06); stripes(x + s * 2.52 - .3, x + s * 2.52 + .3, zz - .07, zz + .07, y0 - .93, 3)
            for k in range(3): box(x + s * 2.52, y0 - .03, z - .2 + k * .15, .42, .06, .09, glow('#ffd27a', 4), .02)
            for k in range(9): cyl(x + s * (hw - .2), y0 - .39, .3 + k * .48, .05, .05, 'chrome', axis='y', bevel=.015)
    if how == 'open': return
    if rank < 4: cyl(x, 4.12, z, R + .3, .1, glow(DAY, {1: 2.6, 2: 2.8, 3: 2.4}[rank], dark='#22303c'), axis='y', bevel=0); frame(circle(x, z, R - .1, n), circle(x, z, R - .17, n), 3.62, .05, glow(DAY, {1: 1.6, 2: 1.4, 3: .8}[rank]), 0)
    else: cyl(x, 4.12, z, R + .3, .1, 'ink', axis='y', bevel=0)
    stripes(x - 1.45, x + 1.45, .02, .2, 2.72, 8); box(x, 2.94, 0, 3.0, .42, .2, dk, .03)


def leaves(x, rank):
    """The door itself: two halves that close round the lock in the middle. Nothing on one half lies over the other, so that a fight can pull them apart."""
    z, r = DOOR_Z, DOOR_R - {1: .12, 2: .08, 3: .05, 4: .03}[rank]; wr = RUST[rank]; br = mat('brass', .25, .65, coat=.2)
    main = mat(PAINT[rank], {1: .6, 2: .32, 3: .38, 4: .28}[rank], {1: .05, 2: .35, 3: .1, 4: .3}[rank], wear=wr, coat={1: 0, 2: .2, 3: .3, 4: .5}[rank]); hi = mat(EDGE[rank], .42, .15, wear=wr, coat=.2); dk = mat(DARK[rank], .42, .25, wear=wr)
    f = {1: 3.5, 2: 3.42, 3: 3.26, 4: 3.16}[rank]       # its face: each step is thicker than the last
    for s in (-1, 1): slab(leaf(x, s, r), f, 3.78 - f, main, .06 if rank < 3 else .1)
    if rank > 2: cyl(x, 3.8, z, r - .06, .04, 'ink', axis='y', bevel=0)       # no light through the crack: this one shuts
    halves = lambda a, b, y, d, m, bev=.03: [frame_arc(x, z, a, b, y, d, m, s, bev) for s in (-1, 1)]
    # the lock in the middle, and the wheel on it
    cyl(x, f - .04, z, BOSS - .05, .16, dk if rank != 1 else hi, axis='y', bevel=.05)
    if rank == 1:
        spokes(x, f - .2, z, .34, mat('#d8cbb0', .5, wear=.8), .05, 4)
        halves(r, r - .16, f - .05, .08, hi)
        for px, pz, w, h, c, t in ((-1.08, .82, .8, .62, '#8b979c', -9), (-1.02, -.72, .95, .5, '#d3a94e', 6), (1.1, .5, .62, .86, '#4d8a84', 7), (.72, -1.08, .84, .5, '#93999a', -12), (1.28, -.48, .5, .52, '#7d4a34', 14), (.52, 1.22, .6, .42, '#7d4a34', 4)): patch(x + px, z + pz, w, h, f, c, t)
        cyl(x - .62, f - .02, z + 1.42, .2, .06, dk, axis='y', bevel=.02); cyl(x - .62, f - .06, z + 1.42, .14, .04, glow(DAY, 2.6), axis='y')      # one small window, and the other has been a plate for years
    elif rank == 2:
        halves(r, r - .15, f - .06, .1, hi); yl = mat('yellow', .38, wear=.25, coat=.4)
        for zz in (.86, -.86):      # the yellow bars
            w = math.sqrt((r - .16) ** 2 - (abs(zz) + .22) ** 2)
            for s in (-1, 1): box(x + s * (w / 2 + .05), f - .1, z + zz - .22, w - .1, .16, .44, yl, .06); bolts([(x + s * q, z + zz) for q in (.24, w - .16)], f - .2, .07, 'steel_dark')
        for s in (-1, 1): box(x + s * 1.24, f - .04, z - .4, .5, .08, .8, hi, .08)
        spokes(x, f - .24, z, .4, mat('red', .35, coat=.4), .06, 5)
    elif rank == 3:
        halves(r, r - .24, f - .14, .2, hi, .06); halves(r - .5, r - .62, f - .06, .1, hi, .04); bolts([p for p in circle(x, z, r - .12, 20, 9) if abs(p[0] - x) > .12], f - .2, .085, br, .13)
        for s in (-1, 1): cyl(x + s * 1.08, f - .06, z, .37, .14, dk, axis='y', bevel=.04); spokes(x + s * 1.08, f - .22, z, .28, br, .05, 4); [box(x + s * .34, f - .07, z + q * 1.12 - .34, .3, .14, .68, hi, .06) for q in (-1, 1)]
        spokes(x, f - .3, z, .47, br, .075, 6)
    else:
        halves(r, r - .2, f - .16, .22, hi, .06); halves(r - .3, r - .36, f - .05, .08, mat('chrome', .2, .7), .02)
        ch = mat('#c9d2d8', .16, .8)
        for s in (-1, 1):
            for q in (-1, 1):       # the great bolts, shot home into the steel either side
                zz = z + q * .64; cyl(x + s * 1.52, f - .26, zz, .25, 1.6, ch, axis='x', bevel=.06); [cyl(x + s * (1.52 - .6 + k * .52), f - .26, zz, .315, .16, br, axis='x', bevel=.04) for k in (0, 1)]; box(x + s * 1.12, f - .08, zz - .36, .66, .16, .72, hi, .06)
        for k in (-2.5, -1.5, -.5, .5, 1.5, 2.5):       # and a row of lamps over them
            cyl(x + k * .39, f - .06, z + 1.24, .165, .1, hi, axis='y', bevel=.02); ball(x + k * .39, f - .12, z + 1.24, .135, glow('#ffa024', 1.9), sy=.6); cyl(x + k * .39, f - .06, z - 1.24, .1, .1, br, axis='y', bevel=.02)
        spokes(x, f - .26, z, .42, br, .07, 3); cyl(x, f - .16, z, .14, .24, glow('#ff5a34', 2.4), axis='y', bevel=.04)


def frame_arc(x, z, a, b, y, d, m, s, bevel):
    """Half a flat ring, from a to b, on the leaf at side s."""
    n = 28; e = .035; A = [(x + s * max(e, math.sin(math.pi * i / n) * a), z + math.cos(math.pi * i / n) * a) for i in range(n + 1)]; B = [(x + s * max(e, math.sin(math.pi * i / n) * b), z + math.cos(math.pi * i / n) * b) for i in range(n + 1)]
    return slab(A + B[::-1], y, d, m, bevel)


def great_door(x, rank):
    """The hero, and the light that comes in round it: less with every step, for each shuts better than the last."""
    bulkhead(x, rank); leaves(x, rank)
    light(x, 2.4, DOOR_Z, {1: 9, 2: 16, 3: 14, 4: 10}[rank], DAY if rank < 4 else '#ffe2b0', 2.6, aim=(x, 0, .5))
    if rank > 2: light(x - 1.6, 1.2, 3.9, {3: 60, 4: 90}[rank], '#fff0dc', 1.4, aim=(x, 3.3, 1.9))      # dark paint wants a lamp on it
    mark('steam', x - 1.9, 2.9, .4, .35); mark('steam', x + 1.9, 2.9, .4, .35)
    if rank == 4: mark('lamp', x, 3.0, DOOR_Z + 1.24, 1.0, '#ffe2a0'); mark('blink', x, 2.9, DOOR_Z, .16, 'red')


SPOTS = (5.70, 11.31, 14.12)        # x 67, 119 and 145 in the game, where a turret, a trap, sandbags or a watch post can stand
SPOT_Y = 1.85


def ring_mark(x, y=SPOT_Y, wear=.5, seed=0):
    """A ring of paint on the floor: something can stand here. Worn through in places."""
    rnd = random.Random(seed + 3); n = 44; gaps = {rnd.randrange(n) for _ in range(round(wear * 9))}; m = mat('#f2c53d', .65, wear=.5 + wear * .4)
    P = lambda i, a, b: (x + math.cos(i * math.tau / n) * a, y + math.sin(i * math.tau / n) * b)
    def make(bm):
        for i in range(n):
            if i in gaps: continue
            k = rnd.uniform(-.03, .03) * wear; q = [P(i, 1.5 + k, .98 + k), P(i + 1, 1.5 + k, .98 + k), P(i + 1, 1.24, .6), P(i, 1.24, .6)]; bm.faces.new([bm.verts.new((a, b, .02)) for a, b in q])
    return _add(_mesh('ring_mark', make), m)


def pump(x, tier, y=3.45):
    """Air for the whole silo comes through here first."""
    n = {1: 1, 2: 2, 3: 2}[tier]; c = {1: '#8f9aa0', 2: 'cream', 3: 'cream'}[tier]
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * 1.2; tank(cx, y, .5, 2.3, c, .3, 'yellow' if tier < 3 else 'brass', '#58b8f0'); gauge(cx, y - .5, 2.98, .17, -40 + 70 * i); pipe([(cx, y, 2.8), (cx, y, H)], .1, mat('copper', .35, .4, wear=.4))
    if tier == 1: barrel(x - 1.1, 3.3, m='#7a8792'); crate(x - 1.1, 3.4, 1.17, .55, rot=12)
    pipe([(x + n * .45, y - .1, .75), (x + 1.9, y - .1, .75)], .12, mat('copper', .35, .4, wear=.4), flange=True); wheel(x + n * .45 + .42, y - .1, .75, .2)


def booth(x, tier):
    """The guard's hut: a window, a lamp, and a roof although it never rains."""
    y0, y1 = 2.75, 3.95; w = 2.1; h = 3.0; ym = (y0 + y1) / 2
    m = mat({1: '#a08a5a', 2: '#e0a838', 3: '#f0b23a'}[tier], .5, wear=WEAR[tier], coat=.15); d = mat('#34434f', .5, .1, wear=WEAR[tier]); warm = mat('#d9b27a', .8)
    box(x, y1, 0, w, .1, h, warm, .02); [box(x + s * (w / 2 - .06), ym, 0, .12, y1 - y0, h, m, .03) for s in (-1, 1)]
    box(x, y0, 0, w, .12, 1.3, m, .04); box(x, y0, 2.62, w, .12, h - 2.62, m, .04)
    box(x, y0 - .12, 1.28, w + .1, .42, .09, d, .03)
    for s in (-1, 1): box(x + s * (w / 2 - .09), y0, 0, .2, .16, h, d, .03)
    box(x, y0, 1.35, .08, .08, 1.3, d, .02) if tier == 1 else None
    if tier == 1: box(x, ym - .05, h, w + .5, y1 - y0 + .5, .1, mat('#7d6b58', .7, .2, wear=1), .02, tilt=3)
    else: slab([(x - w / 2 - .3, h), (x + w / 2 + .3, h), (x + w / 2 - .1, h + .42), (x - w / 2 + .1, h + .42)], y0 - .22, y1 - y0 + .3, d, .05)
    stripes(x - w / 2 + .12, x + w / 2 - .12, .3, .62, y0 - .09, 6)
    fz = 2.66 if tier == 1 else 3.03; box(x, y0 - (.08 if tier == 1 else .24), fz, 1.25, .04, .32, 'cream', .02); text('GUARD', x, y0 - (.11 if tier == 1 else .27), fz + .07, .25, 'ink', .005)
    ball(x, ym, h - .3, .14, glow('#ffcf80', 12)); light(x, ym - .1, h - .4, 16, '#ffc878', .4); mark('lamp', x, ym, h - .3, .25, '#ffcf80')
    books(x - .8, x - .1, y1 - .2, 2.1, .36, .24, seed=3); box(x - .4, y1 - .2, 2.03, .95, .28, .06, 'wood', .02); mug(x + .55, y0 - .08, 1.37, 'red', 1.2)
    if tier > 1: hat(x + .5, y1 - .25, 2.05, '#33485e', .24); picture(x + .5, 1.5, .4, .34, 'boat', y=y1 - .05)
    if tier == 3: potplant(x - .7, y0 - .12, 1.37, .8, 'orange', seed=4); dome(x, y0 + .3, h + .42, .18, glow('#ffb03a', 3)); mark('blink', x, y0 + .3, h + .52, .22, 'amber')


def welcome(x, tier, w=5.0):
    """The first word anybody reads in here."""
    y = DEPTH - .1; z = 3.32
    if tier == 1:
        for k, (dz, a, c) in enumerate(((0, .8, '#b98a55'), (.36, -.6, '#a87a48'))): box(x + (k - .5) * .16, y, z + dz, w * .86, .08, .35, mat(c, .75, wear=.9), .02, tilt=a)
        text('WELCOME', x, y - .06, z + .12, .66, mat('#f3ead2', .8), .008); [pipe([(x + s * 1.6, y, z + .7), (x + s * 1.75, y, H)], .02, 'cream') for s in (-1, 1)]; return
    f = mat('#2f6f9f' if tier == 2 else '#2b6a9c', .4, wear=WEAR[tier], coat=.3); box(x, y, z - .06, w, .14, .92, mat('yellow', .45, wear=WEAR[tier]) if tier == 2 else mat('brass', .3, .6), .05); box(x, y - .06, z, w - .16, .1, .8, f, .04)
    text('WELCOME', x, y - .13, z + .15, .74, mat('#fff6de', .5) if tier == 2 else glow('#fff0c8', 2.4), .02)
    if tier == 3:
        n = 17; [ball(x + (i - (n - 1) / 2) * (w - .2) / (n - 1), y - .12, z + dz, .055, glow('#ffd27a', 8)) for i in range(n) for dz in (-.02, .82)]; light(x, y - .7, z + .3, 18, '#ffd9a0', w * .7, size_y=.3, aim=(x, DEPTH, z)); mark('lamp', x, y - .1, z + .4, 1.2, '#ffd27a')


def reception(x, tier, y=2.95):
    """The desk with the big book: everybody who comes in is written down in it."""
    w = 4.0; m = mat({1: '#8d7355', 2: '#a8703f', 3: '#8f4f2c'}[tier], .45, wear=WEAR[tier], coat=.25); top = mat('wood_dark' if tier < 3 else '#6b3a24', .35, wear=.3, coat=.4)
    # tags and keys behind it: a bed for everybody
    pw = 3.7; z = 1.55; ph = 1.35; back = DEPTH - .16; box(x, back, z, pw, .24, ph, mat('wood_dark', .55, wear=.5), .03); nx, nz = 9, 3; cw, ch = (pw - .16) / nx, (ph - .14) / nz; rnd = random.Random(5)
    for i in range(nx):
        for j in range(nz):
            cx, cz = x - pw / 2 + .08 + (i + .5) * cw, z + .07 + j * ch; box(cx, back - .1, cz, cw - .06, .06, ch - .06, mat('#e8cf9a', .8), .01)
            if rnd.random() < {1: .4, 2: .75, 3: .9}[tier]: k = rnd.random(); (box(cx, back - .14, cz + .02, cw * .5, .04, ch * .6, mat(rnd.choice(['paper', 'sky', 'amber', 'mint', 'rust']), .8), .01, tilt=rnd.uniform(-8, 8)) if k < .7 else ring(cx, back - .15, cz + ch * .4, .07, .018, 'brass'))
    if tier == 1:
        for s in (-1, 1): barrel(x + s * 1.45, y, m='#6f7d86')
        box(x, y, 1.12, w, 1.0, .1, top, .03); box(x - .1, y - .3, .3, 1.7, .08, .8, mat('#a87a48', .7, wear=.9), .02, tilt=-3)
    else:
        box(x, y, 0, w - .1, .9, 1.06, m, .05); box(x, y, 1.04, w + .14, 1.08, .12, top, .04)
        for i in range(4): box(x + (i - 1.5) * .94, y - .47, .16, .8, .05, .72, mat(mixc({2: '#a8703f', 3: '#8f4f2c'}[tier], 'cream', .16), .45, wear=WEAR[tier]), .03)
        box(x, y - .5, 0, w, .06, .1, mat('brass', .3, .6), .02) if tier == 3 else None
    open_book(x - .1, y - .12, 1.16 if tier > 1 else 1.22, 1.15, 'rust'); zt = 1.16 if tier > 1 else 1.22
    mug(x + 1.1, y - .2, zt, 'teal', 1.2); cyl(x + .82, y - .1, zt, .11, .04, 'ink'); pipe([(x + .82, y - .1, zt + .04), (x + .95, y - .08, zt + .5)], .015, 'cream')
    if tier == 1: cyl(x - 1.3, y, zt, .1, .26, glow('#ffb84e', 4)); cyl(x - 1.3, y, zt + .26, .13, .06, 'steel_dark', r2=.05); light(x - 1.3, y - .2, zt + .4, 14, '#ffb45a', .2, 'POINT'); mark('lamp', x - 1.3, y, zt + .15, .2, '#ffb84e')
    else: green_lamp(x - 1.35, y, zt, 1.15, 14); dome(x + 1.55, y - .2, zt, .13, mat('brass', .2, .7)); ball(x + 1.55, y - .2, zt + .15, .03, 'brass')


def seats(x, tier):
    """Two benches, coats on the pegs behind, and under them everything people brought."""
    m = {1: '#8d7355', 2: 'wood', 3: '#8f4f2c'}[tier]
    for i, cx in enumerate((x - 1.55, x + 1.55)): settle(cx, 1.45, 2.8, m, {1: None, 2: None, 3: '#c8553a'}[tier], back=tier > 1, wear=WEAR[tier])
    y = DEPTH; box(x, y - .06, 2.72, 6.1, .1, .2, mat('wood_dark' if tier < 3 else '#8f4f2c', .5, wear=WEAR[tier]), .03); n = 11
    row = {1: 'c..s..c....', 2: 'c.hs.cc.h.c', 3: 'chcs.hcc.sc'}[tier]; cs = ['#4f6f8f', '#a5623a', '#7c8246', '#8a4a5a', '#c08a3a', '#3f7f78']
    for i in range(n):
        q = x - 2.8 + i * .56; cyl(q, y - .16, 2.8, .035, .2, 'brass', axis='y'); k = row[i]
        if k == 'c': coat(q, 2.76, cs[i % 6], s=1.05)
        elif k == 's': scarf(q, 2.76, ['red', 'teal'][i % 2])
        elif k == 'h': hat(q, y - .26, 2.64, cs[(i + 2) % 6], .27)
    if tier > 1:
        box(x, y - .24, 3.0, 6.1, .44, .07, mat('wood_dark' if tier < 3 else '#8f4f2c', .5, wear=WEAR[tier]), .02); [suitcase(x + dx, y - .26, 3.07, ww, hh, c) for dx, ww, hh, c in ((-2.4, .9, .5, 'leather'), (-1.1, .7, .42, '#4f6f8f'), (.4, .95, .48, '#8a5a3a'), (2.3, .8, .5, '#7c8246'))[:tier + 1]]; bundle(x + 1.45, y - .26, 3.07, .85, 'teal')
    suitcase(x - 2.3, 2.5, 0, .95, .66, 'leather'); suitcase(x + .15, 2.55, 0, .8, .56, '#4f6f8f'); bundle(x + 2.2, 2.4, 0, 1.0, 'rust')


def sun_pipe(x, tier, z=3.35, r=.72):
    """Mirrors all the way up: a round piece of real sky."""
    y = DEPTH - .12; g = {1: 1.4, 2: 2.0, 3: 2.6}[tier]; pipe([(x, y - .05, z + r - .1), (x, y - .05, H)], .3, mat('#5b6f7e', .4, .3, wear=WEAR[tier])); cyl(x, y, z, r, .3, mat('#46586a', .4, .3, wear=WEAR[tier]), axis='y', bevel=.06)
    ring(x, y - .16, z, r - .06, .075, mat('yellow', .4, wear=WEAR[tier]) if tier < 3 else mat('brass', .25, .65)); cyl(x, y - .15, z, r - .1, .04, glow(DAY, g, dark='#2a3c4a'), axis='y', bevel=0)
    for dx, dz, s in ((-.2, .1, 1), (-.02, .16, 1.15), (.18, .08, .9), (.14, -.24, .7), (.28, -.2, .6)): ball(x + dx, y - .17, z + dz, .13 * s, glow('#ffffff', g * 1.2, dark='#4a5a66'), sx=1.5, sy=.08, sz=.75)
    light(x, y - .7, z - .2, 16 + 8 * tier, DAY, 1.0, aim=(x, 1.2, 0)); mark('lamp', x, y - .1, z, r, DAY)


def notices(x, tier, w=2.2, z=1.5, h=1.45):
    """Jobs, beds, a lost cat."""
    y = DEPTH; box(x, y - .05, z, w, .1, h, mat('wood_dark' if tier < 3 else '#8f4f2c', .5, wear=WEAR[tier]), .03); box(x, y - .11, z + .08, w - .16, .03, h - .16, mat('#c08a50', .9, wear=.4), .01)
    k = 3 + tier * 2; rnd = random.Random(8); P = [(-.75, .75), (-.3, .8), (.2, .74), (.68, .82), (-.62, .22), (-.12, .2), (.36, .24), (.76, .2)]
    for i, (dx, dz) in enumerate(P[:k]): note(x + dx * w / 2.2, y - .14, z + .06 + dz * (h - .1) / 1.45, .36, .4, ['paper', 'sky', 'cream', 'yellow', 'mint'][i % 5], rnd.uniform(-7, 7), ['red', 'teal'][i % 2], face=['#e0a880', None, None, '#a86f48', None][i % 5])


def build(bays, rank):
    tier = min(rank, 3)     # the hall is finished with the third step; the fourth is brass and more lamps
    W, t = shell(bays, THEME[rank], tier, beams=False); ribs((0, 4.35, 12.5, 17.6, 20.8, 27.2, 35.3, W), mat(t['trim'], .7, wear=WEAR[rank])); wash({1: 26, 2: 70, 3: 88, 4: 96}[rank], '#f4f2ee')
    box(W / 2, DEPTH - .19, 1.36, W, .03, .09, mat('#c9a040' if tier == 1 else 'yellow', .5, wear=WEAR[rank]) if rank < 4 else mat('brass', .3, .6), .01)
    # the way in: air, the door, its buttons, the guard. The floor in front is for what the player puts there
    pump(2.75, tier); great_door(8.35, rank); [beacon(8.35 + s * 2.35, 3.86, 2.95) for s in (-1, 1)]
    control(13.75, tier); booth(16.4, tier)
    for i, x in enumerate(SPOTS[:tier]): ring_mark(x, wear={1: .9, 2: .45, 3: .15}[tier], seed=i)
    # the hall: desk, benches, a piece of sky, news, a fire
    welcome(24.0, tier); reception(24.0, tier); seats(30.2, tier); sun_pipe(33.9, tier)
    notices(33.9, tier, w=2.3, z=1.54, h=1.08); stove(36.3, tier, 3.2)
    lamps = (2.9, 13.9, 21.0, 27.2, 31.0, 36.4)
    if rank == 1:
        for x in lamps: bulb(x, 1.7, .62, 95)
    elif rank < 4:
        for x in lamps: bell_lamp(x, 1.8, .6, power=95 + 10 * (rank - 2), shade={2: '#e8a93a', 3: '#2b6a9c'}[rank], r=.42 + .04 * (rank - 2))
    else:
        for x in lamps: globe_lamp(x, 1.8, .62, .3, power=112)
    if rank > 2:
        potplant(21.6, 3.4, 0, 2.1, '#2b6a9c', seed=3); armchair(37.0, 1.5, '#c8553a', flip=True); potplant(35.0, 3.6, 0, 1.7, 'amber', seed=5); bulbs(27.4, 33.0, 2.2, 4.1, 13, .25); cat(35.2, 2.2, 0, 1.15)
        runner(24.0, 1.55, 5.0, 1.1, '#2b6a9c', 'amber')
    if rank > 3: runner(30.2, 1.4, 5.8, 1.5, '#a5382e', 'brass'); potplant(27.2, 3.5, 0, 1.9, 'brass', seed=8)

    front(suitcase, 37.3, .2, 0, .8, .5, 'leather' if rank < 3 else '#4f6f8f')
    front(boots, 1.0, .22)
    # who works here, and who has just arrived. Nobody stands where the rings are, nor in the way through the door
    post(16.5, 'read', flip=True); post(23.4, 'work')
    if rank > 1: post(2.2, 'tend')
    if rank > 2: post(27.0, 'carry')
    spot(3.95, 'idle'); spot(21.6, 'idle'); spot(25.4, 'talk', flip=True); spot(28.5, 'sit', 1.35); spot(30.0, 'sit', 1.35); spot(31.5, 'sit', 1.35, flip=True); spot(33.0, 'sit', 1.35, flip=True); spot(34.6, 'read', flip=True); spot(36.95, 'sit', 1.4, flip=True) if rank > 2 else spot(37.0, 'idle', flip=True)
