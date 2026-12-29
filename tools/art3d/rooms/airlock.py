"""airlock: The Gate. The great round door on the left, the hall where newcomers wait on the right."""
from kit import _add, _mesh
from rooms.things import *

THEME = {1: dict(THEMES['surface'], wall='#9ba2a4', dado='#697278', trim='#3d3f42', floor='#77756f', plan='plates', ceil='#62625f', fill='#ffe3b4'),
         2: dict(THEMES['surface'], wall='#a4bacb', dado='#5a7890', trim='#2c3e4e', floor='#7d858c', plan='plates', ceil='#6a7c8a', fill='#ffe3b4'),
         3: dict(THEMES['surface'], wall='#b7d3e8', dado='#3f7099', trim='#243f58', floor='#8b97a0', plan='tiles', ceil='#7f9db3', fill='#ffe3b4')}
WEAR = {1: .95, 2: .5, 3: .25}
DAY = '#8fd2ff'         # what comes in from outside


def rr(x, z, w, h, r, n=7):
    """Corners rounded: the outline of a door."""
    out = []
    for cx, cz, a0 in ((x + w / 2 - r, z + h - r, 0), (x - w / 2 + r, z + h - r, 90), (x - w / 2 + r, z + r, 180), (x + w / 2 - r, z + r, 270)):
        for i in range(n): a = math.radians(a0 + 90 * i / (n - 1)); out.append((cx + math.cos(a) * r, cz + math.sin(a) * r))
    return out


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


def great_door(x, tier):
    """The hero: a round door in a steel bulkhead. Two leaves lock into each other, and daylight leaks round the edge."""
    wr = WEAR[tier]; z = 2.1; R = 1.92; hw = 3.3; y0 = 3.35
    steel = mat({1: '#6d7c87', 2: '#6f8696', 3: '#7690a4'}[tier], .42, .3, wear=wr); dk = mat('#33424d', .45, .25, wear=wr); br = mat('brass', .3, .6)
    leaf_m = mat({1: '#c08a34', 2: '#f0ae2e', 3: '#f6b735'}[tier], .38, .1, wear=wr, coat=.3); hi = mat({1: '#cf9c4c', 2: '#f8c452', 3: '#ffd06a'}[tier], .38, .1, wear=wr, coat=.3)
    # the bulkhead: a wall of plate with a round hole in it
    n = 64; inner = circle(x, z, R + .28, n); outer = []
    for px, pz in inner:
        ux, uz = (px - x) / (R + .28), (pz - z) / (R + .28); k = min(hw / max(1e-6, abs(ux)), ((H - .02 - z) if uz > 0 else z) / max(1e-6, abs(uz))); outer.append((x + ux * k, z + uz * k))
    frame(outer, inner, y0, .82, steel, .05)
    frame(circle(x, z, R + .34, n), circle(x, z, R + .06, n), y0 - .22, .5, dk, .07)
    frame(circle(x, z, R + .15, n), circle(x, z, R - .02, n), y0 - .3, .2, mat('yellow', .42, wear=wr, coat=.3) if tier < 3 else br, .04)
    cyl(x, 4.12, z, R + .3, .1, glow(DAY, {1: 2.0, 2: 2.6, 3: 3.4}[tier], dark='#22303c'), axis='y', bevel=0)
    # two leaves, hooked together down the middle
    r = R - .1; seam = [(.0, 1.2), (.0, .62), (.34, .3), (.34, -.3), (.0, -.62), (.0, -1.2)]
    for s in (-1, 1):
        g = .035 * s; top = math.degrees(math.acos(max(-1, min(1, (seam[0][0] + g - .17) / r)))); bot = -math.degrees(math.acos((seam[-1][0] + g - .17) / r))
        mid = [(x + sx - .17 + g, z + sz) for sx, sz in seam]; m = 22
        a, b = (top, 360 + bot) if s < 0 else (top, bot)
        arc = [(x + math.cos(math.radians(a + (b - a) * i / m)) * r, z + math.sin(math.radians(a + (b - a) * i / m)) * r) for i in range(m + 1)]
        slab(arc + mid[::-1], 3.5, .26, leaf_m, .06)
        cx = x + s * .98; cyl(cx, 3.44, z + .5, .52, .16, hi, axis='y', bevel=.05); cyl(cx, 3.36, z + .5, .42, .14, dk, axis='y', bevel=.04); cyl(cx, 3.29, z + .5, .33, .05, glow(DAY, {1: 2.4, 2: 3.2, 3: 4.2}[tier]), axis='y'); ring(cx, 3.28, z + .5, .36, .055, br)
        if tier == 3: ball(cx - .08, 3.26, z + .43, .1, glow('#ffffff', 3), sx=1.6, sy=.1, sz=.6); ball(cx + .06, 3.26, z + .49, .09, glow('#ffffff', 3), sx=1.5, sy=.1, sz=.6)
        else: pipe([(cx - .32, 3.25, z + .5), (cx + .32, 3.25, z + .5)], .025, 'steel_dark'); pipe([(cx, 3.25, z + .18), (cx, 3.25, z + .82)], .025, 'steel_dark')
        light(cx, 3.0, z + .5, 5, DAY, .3, 'POINT')
        slab(rr(cx - s * .02, z - .98, .92, .62, .22), 3.42, .12, hi, .04); [cyl(cx + q * .34, 3.4, z - .68 + w * .2, .045, .05, 'steel', axis='y', bevel=.015) for q in (-1, 1) for w in (-1, 1)]
    # the wheel that locks it
    slab(rr(x, z - .5, 1.05, 1.0, .3), 3.26, .26, dk, .05); wheel(x, 3.24, z, .4 if tier < 3 else .44, 'red'); cyl(x, 3.06, z, .11, .1, br, axis='y')
    for k in range(24):
        a = k * math.tau / 24 + .13; cyl(x + math.cos(a) * (R + .24), y0 - .24, z + math.sin(a) * (R + .24), .055, .06, 'steel' if tier < 3 else br, axis='y', bevel=.02) if z + math.sin(a) * (R + .24) > .12 else None
    for s in (-1, 1):       # four rams hold it shut
        ram(x + s * 2.95, 3.62, x + s * 1.5, 3.1, 2.95, dk); ram(x + s * 2.95, .74, x + s * 1.5, 1.16, 2.95, dk)
        if tier == 1:       # plates bolted over old holes
            box(x + s * 2.85, y0 - .02, 1.75 + s * .12, .62, .06, .8, mat('#9a6a4a', .6, .2, wear=1), .02, tilt=4 * s); [cyl(x + s * 2.85 + a * .22, y0 - .07, 2.13 + s * .12 + b * .28, .04, .04, 'steel', axis='y', bevel=.01) for a in (-1, 1) for b in (-1, 1)]
        else:               # lamps down each side, and braces across the steel
            for k in range(5): box(x + s * 2.72, y0 - .02, 1.6 + k * .24, .3, .06, .14, glow('#ffb03a' if tier == 2 else '#7fe0b0', 3), .02)
            box(x + s * 3.16, y0 - .1, 0, .26, .3, H, mat('#46586a', .4, .3, wear=wr), .05); box(x + s * 2.2, y0 - .06, H - .3, 2.0, .2, .28, mat('#46586a', .4, .3, wear=wr), .04)
        if tier == 3: [cyl(x + s * 3.16, y0 - .27, .35 + k * .62, .06, .05, br, axis='y', bevel=.02) for k in range(7)]
    if tier == 3: [ball(x + math.cos(a) * (R + .24), y0 - .3, z + math.sin(a) * (R + .24), .075, glow('#ffe2a0', 7)) for a in [k * math.tau / 24 + .13 + math.tau / 48 for k in range(24)] if z + math.sin(a) * (R + .24) > .3]
    stripes(x - 1.45, x + 1.45, .02, .2, 2.93, 8); box(x, 3.15, 0, 3.0, .42, .2, dk, .03)
    frame(circle(x, z, r - .02, n), circle(x, z, r - .09, n), 3.46, .05, glow('#ffd88a' if tier == 3 else DAY, {1: .6, 2: 1.2, 3: 2.6}[tier]), 0)
    light(x, 2.5, z, {1: 10, 2: 22, 3: 34}[tier], DAY, 2.6, aim=(x, 0, .5))
    mark('steam', x - 1.9, 2.9, .4, .35); mark('steam', x + 1.9, 2.9, .4, .35)


def low_wall(x, w, tier, y=2.2):
    """What stands before the door: sandbags first, then a proper wall."""
    if tier == 1: sandbags(x, y, max(2, round(w / .68)), 3, seed=round(x)); return
    m = mat('#8c98a1' if tier == 2 else '#7f97aa', .55, .1, wear=WEAR[tier]); box(x, y, 0, w, .5, .86, m, .07); box(x, y, .84, w + .1, .6, .12, mat('#3c4b57', .45, .2, wear=WEAR[tier]) if tier == 2 else mat('brass', .3, .6), .04)
    stripes(x - w / 2 + .08, x + w / 2 - .08, .3, .56, y - .29, round(w / .42))


def pump(x, tier, y=3.45):
    """Air for the whole silo comes through here first."""
    n = {1: 1, 2: 2, 3: 2}[tier]; c = {1: '#8f9aa0', 2: 'cream', 3: 'cream'}[tier]
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * 1.2; tank(cx, y, .5, 2.3, c, .3, 'yellow' if tier < 3 else 'brass', '#58b8f0'); gauge(cx, y - .5, 2.98, .17, -40 + 70 * i); pipe([(cx, y, 2.8), (cx, y, H)], .1, mat('copper', .35, .4, wear=.4))
    if tier == 1: barrel(x + 1.05, 3.3, m='#7a8792'); crate(x + 1.05, 3.4, 1.17, .55, rot=12)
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


def barrier(x, tier, y=1.95, a=58):
    """The striped arm, up. Come in."""
    d = mat('#34434f', .45, .15, wear=WEAR[tier]); box(x, y, 0, .5, .5, 1.05, d, .06); box(x, y - .26, .42, .34, .04, .4, mat('yellow', .45, wear=WEAR[tier]), .02); L = 2.9; ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a)); n = 7
    for i in range(n):
        u0, u1 = L * i / n, L * (i + 1) / n; pipe([(x + ca * u0, y - .33, .95 + sa * u0), (x + ca * u1, y - .33, .95 + sa * u1)],   .115, mat('red' if i % 2 == 0 else 'white', .4, wear=WEAR[tier] * .6))
    pipe([(x, y - .33, .95), (x - ca * .5, y - .33, .95 - sa * .5)], .06, 'steel_dark'); box(x - ca * .5, y - .33, .95 - sa * .5 - .16, .34, .26, .32, d, .05)
    cyl(x, y - .33, .95, .17, .12, mat('brass', .3, .6), axis='y'); cyl(x + ca * L, y - .33, .95 + sa * L, .1, .06, glow('#ff4a2a', 2.5), axis='y'); mark('blink', x + ca * L, y - .35, .95 + sa * L, .14, 'red')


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


def build(bays, tier):
    W, t = shell(bays, THEME[tier], tier, beams=False); ribs((0, 5.0, 12.9, 17.6, 20.8, 27.2, 35.3, W), mat(t['trim'], .7, wear=WEAR[tier])); wash({1: 26, 2: 70, 3: 88}[tier], '#f4f2ee')
    box(W / 2, DEPTH - .19, 1.36, W, .03, .09, mat('#c9a040' if tier == 1 else 'yellow', .5, wear=WEAR[tier]), .01)
    # the way in: pump, door, wall, barrier, guard
    pump(3.2, tier); great_door(8.35, tier); [beacon(8.35 + s * 2.35, 3.86, 3.05) for s in (-1, 1)]
    low_wall(5.5, 1.5, tier); low_wall(11.2, 1.5, tier); control(12.55, tier); booth(15.6, tier); barrier(13.0, tier)
    # the hall: desk, benches, a piece of sky, news, a fire
    welcome(24.0, tier); reception(24.0, tier); seats(30.2, tier); sun_pipe(33.9, tier)
    notices(33.9, tier, w=2.3, z=1.54, h=1.08); stove(36.3, tier, 3.2)
    if tier == 1:
        for x in (3.2, 12.9, 21.0, 27.2, 31.0, 36.4): bulb(x, 1.7, .62, 95)
    elif tier == 2:
        for x in (3.2, 12.9, 21.0, 27.2, 31.0, 36.4): bell_lamp(x, 1.8, .6, power=95, shade='#e8a93a', r=.42)
    else:
        for x in (3.2, 12.9, 21.0, 27.2, 31.0, 36.4): bell_lamp(x, 1.8, .62, power=105, shade='#2b6a9c', r=.46)
        potplant(21.6, 3.4, 0, 2.1, '#2b6a9c', seed=3); armchair(37.0, 1.5, '#c8553a', flip=True); potplant(35.0, 3.6, 0, 1.7, 'amber', seed=5); bulbs(27.4, 33.0, 2.2, 4.1, 13, .25); runner(24.0, 1.55, 5.0, 1.1, '#2b6a9c', 'amber'); cat(35.2, 2.2, 0, 1.15)
    
    front(suitcase, 37.3, .2, 0, .8, .5, 'leather') if tier < 3 else front(suitcase, 37.3, .2, 0, .8, .5, '#4f6f8f')
    front(boots, 1.0, .22)
    for px in (5.2, 6.4, 7.6, 8.8, 10.0, 11.2): box(px, 1.6, 0, .7, .12, .012, mat('yellow', .6, wear=.8), 0)
    # who works here, and who has just arrived
    post(15.5, 'read', flip=True); post(23.4, 'work')
    if tier > 1: post(12.0, 'tend')
    if tier > 2: post(26.9, 'carry')
    spot(4.9, 'talk'); spot(6.6, 'talk', flip=True); spot(10.6, 'idle'); spot(1.9, 'idle')
    spot(21.6, 'idle'); spot(25.4, 'talk', flip=True); spot(28.5, 'sit', 1.35); spot(30.0, 'sit', 1.35); spot(31.5, 'sit', 1.35, flip=True); spot(33.0, 'sit', 1.35, flip=True); spot(34.6, 'read', flip=True); spot(36.95, 'sit', 1.4, flip=True) if tier == 3 else spot(37.0, 'idle', flip=True)
