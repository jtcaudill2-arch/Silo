"""airlock: the one door out, held shut by four rams, and the shower everybody comes home through."""
from kit import _add, _mesh
from props import *

THEME = dict(THEMES['surface'], wall='#7fa8a4', dado='#3f6669', trim='#26393f', floor='#6f6f6c', plan='plates', ceil='#4c5c5e')
WEAR = {1: .95, 2: .5, 3: .25}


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


def blast_door(x, tier):
    """The hero. Nobody has opened it by accident yet."""
    wr = WEAR[tier]; f = mat('#46606a', .4, .25, wear=wr); o = mat('#e07f24', .38, .1, wear=wr, coat=.3); hi = mat('#f2a043', .38, .1, wear=wr, coat=.3); dk = mat('#2c3f48', .45, .2, wear=wr)
    W, Hh = 4.9, 3.95; w, h = 4.0, 3.3
    frame(rr(x, 0, W, Hh, .95), rr(x, .26, w, h, .75), 3.2, 1.0, f, .07)
    frame(rr(x, .16, w + .24, h + .2, .85), rr(x, .26, w, h, .75), 3.14, .1, mat('yellow', .45, wear=wr), .03)
    slab(rr(x, .2, w + .1, h + .1, .75), 3.98, .2, dk, .02)
    if tier == 3: frame(rr(x, .27, w - .01, h - .02, .74), rr(x, .33, w - .13, h - .14, .7), 3.45, .06, glow('#ffc25a', 2.2), 0)
    # two leaves that lock like teeth
    zz = [(0, .1), (0, .95), (.3, 1.25), (.3, 2.35), (0, 2.65), (0, 3.7)]
    def leaf(side):
        k = .03 * side; hw, z0, z1, r = w / 2 - .02, .3, 3.52, .72
        seam = [(x + sx - .15 + k, min(max(sz, z0), z1)) for sx, sz in zz]
        n = 7; arc = lambda cx, cz, a0: [(cx + math.cos(math.radians(a0 + 90 * i / (n - 1))) * r, cz + math.sin(math.radians(a0 + 90 * i / (n - 1))) * r) for i in range(n)]
        if side < 0: return seam + arc(x - hw + r, z1 - r, 90) + arc(x - hw + r, z0 + r, 180)
        return arc(x + hw - r, z0 + r, 270) + arc(x + hw - r, z1 - r, 0) + seam[::-1]
    for s, m in ((-1, o), (1, o)): slab(leaf(s), 3.78, .2, m, .05)
    for s in (-1, 1):          # raised plates, a window each, bolts
        cx = x + s * 1.22 + (.06 if s > 0 else -.06)
        slab(rr(cx, 2.02, 1.0, 1.1, .3), 3.7, .12, hi, .04); slab(rr(cx, .5, 1.0, .74, .25), 3.7, .12, hi, .04)
        cyl(cx, 3.68, 2.57, .4, .14, dk, axis='y', bevel=.04); cyl(cx, 3.6, 2.57, .3, .05, glow('#ffd9a0', 2.6 if tier < 3 else 3.4), axis='y'); ring(cx, 3.6, 2.57, .34, .06, mat('brass', .3, .6))
        pipe([(cx - .3, 3.56, 2.57), (cx + .3, 3.56, 2.57)], .025, 'steel_dark'); pipe([(cx, 3.56, 2.27), (cx, 3.56, 2.87)], .025, 'steel_dark')
        for k in range(4): cyl(cx + (.4 if k % 2 else -.4), 3.68, .6 + (k // 2) * .52, .05, .05, 'steel', axis='y', bevel=.015)
        light(cx, 3.3, 2.57, 5, '#ffcf90', .3, 'POINT')
    stripes(x - w / 2 + .06, x - .2, 1.42, 1.82, 3.72, 5); stripes(x + .24, x + w / 2 - .06, 1.42, 1.82, 3.72, 5)
    box(x + .02, 3.66, 1.3, .62, .2, .64, dk, .06); wheel(x + .02, 3.58, 1.62, .27, 'red')
    for s in (-1, 1): ram(x + s * 2.2, 3.1, x + s * .72, 2.0, 3.12, dk); ram(x + s * 2.2, .62, x + s * .72, 1.24, 3.12, dk)
    for k in range(14):        # bolts round the frame
        a = k / 14 * 2 * math.pi + .22; bx, bz = math.cos(a), math.sin(a); q = max(abs(bx) / 2.22, abs(bz) / 1.76); px, pz = x + bx / q, 1.97 + bz / q
        if pz > .3: cyl(px, 3.18, pz, .07, .06, 'steel', axis='y', bevel=.02)
    slab([(x - 2.3, 0), (x + 2.3, 0), (x + 2.1, .2), (x - 2.1, .2)], 2.62, .62, mat('steel_dark', .5, .2, wear=wr), .03)
    if tier > 1:
        for s in (-1, 1):
            for k in range(5): box(x + s * 2.22, 3.17, 1.42 + k * .25, .16, .05, .13, glow('#ffb03a' if tier == 2 else '#6fe0a0', 3), .02)
    mark('steam', x - 1.9, 3.1, .4, .35); mark('steam', x + 1.9, 3.1, .4, .35)


def beacon(x, z, y=3.3):
    """The alarm lamp, and the horn that goes with it."""
    cyl(x, y, z, .24, .1, 'steel_dark'); dome(x, y, z + .1, .2, glow('#ea3018', 1.3), 1.35); [pipe([(x + a * .2, y - .1, z + .08), (x + a * .14, y - .1, z + .36), (x - a * .02, y - .1, z + .4)], .018, 'steel') for a in (-1, 1)]
    light(x, y - .5, z + .1, 7, '#ff6040', .2, 'POINT'); mark('blink', x, y - .1, z + .22, .26, 'red')


def shower(x, tier):
    """Decontamination: two hoops of nozzles over a tiled tray."""
    wr = WEAR[tier]; p = mat('white', .3, wear=wr * .6, coat=.4); a = mat('mint', .35, wear=wr * .5, coat=.4)
    # tiled wall and tray
    box(x, DEPTH - .06, 0, 3.4, .12, 3.5, mat('#cfe6d8', .3, wear=wr * .5, coat=.4), .02)
    g = mat('#8fb8aa', .8)
    for k in range(1, 9): box(x, DEPTH - .13, k * .39, 3.4, .02, .025, g, 0)
    for k in range(1, 9): box(x - 1.7 + k * .378, DEPTH - .13, 0, .025, .02, 3.5, g, 0)
    for k in range(9): box(x - 1.7 + (k + .5) * .378, DEPTH - .125, 1.95, .35, .03, .36, mat('#2f8f8a' if k % 2 else '#e8a03c', .3, coat=.4), .01)
    box(x, 3.0, 0, 3.4, 2.1, .16, mat('#5f8a88', .4, wear=wr), .04); box(x, 3.0, .15, 3.0, 1.75, .03, mat('#3a4f54', .5), .01)
    for k in range(13): box(x - 1.38 + k * .23, 3.0, .17, .07, 1.7, .035, mat('steel', .35, .4), .01)
    stripes(x - 1.68, x + 1.68, .02, .14, 1.93, 14)
    # the hoops
    for y in (2.35, 3.55):
        pipe([(x - 1.45, y, .1), (x - 1.45, y, 3.45), (x + 1.45, y, 3.45), (x + 1.45, y, .1)], .13, p, bend=.75)
        for s in (-1, 1): cyl(x + s * 1.45, y, .15, .2, .3, mat('yellow', .4, wear=wr)); cyl(x + s * 1.45, y, 1.55, .17, .2, mat('yellow', .4, wear=wr))
        if y < 3:
            for s in (-1, 1):
                for k in range(3): q = cyl(x + s * 1.27, y, 1.05 + k * .75, .09, .16, mat('brass', .3, .6), axis='x', r2=.05); q.rotation_euler.y = -s * math.pi / 2
        for k in range(4): cx = x - .82 + k * .55; cyl(cx, y, 3.12, .16, .14, mat('brass', .3, .6), r2=.06); cyl(cx, y, 3.1, .13, .03, glow('#8ff0dc', 3)); mark('drip', cx, y, 3.05, .15) if y < 3 and k % 2 else None
    for s in (-1, 1): pipe([(x + s * 1.45, 2.35, 3.0), (x + s * 1.45, 3.55, 3.0)], .07, p)
    light(x, 2.9, 3.05, 34, '#a8f0de', 1.8, size_y=.8); mark('steam', x - .5, 2.8, .4, .5); mark('steam', x + .6, 2.8, .4, .5)
    pipe([(x + .55, 3.55, 3.45), (x + .55, 3.55, H)], .12, a)
    # soap, brush, and somebody's duck
    box(x - .75, DEPTH - .3, 1.35, .8, .3, .06, 'steel', .02); ball(x - .95, DEPTH - .32, 1.52, .12, mat('yellow', .35, coat=.5), sx=1.25, sz=.85); ball(x - 1.03, DEPTH - .34, 1.68, .085, mat('yellow', .35, coat=.5)); ball(x - 1.12, DEPTH - .37, 1.67, .035, 'orange', sx=1.4); box(x - .6, DEPTH - .32, 1.41, .22, .16, .1, 'pink', .04)
    pipe([(x + .9, DEPTH - .2, 1.2), (x + .9, DEPTH - .25, 1.75)], .035, 'wood'); cyl(x + .9, DEPTH - .26, 1.72, .12, .1, 'red')


def fluid(x, y, tier, c='teal'):
    """The tank that feeds it."""
    tank(x, y, .52, 2.1, 'cream' if c == 'teal' else 'steel', .3, 'teal', '#46d8c4'); wheel(x, y - .5, 3.0, .16); gauge(x - .02, y - .5, .62, .14, 30)


def bench_boots(x, y=1.0):
    """Somewhere to pull your boots off."""
    w = mat('wood', .45, wear=.5, coat=.3); box(x, y, .4, 1.5, .5, .09, w, .03)
    for s in (-1, 1): box(x + s * .6, y, 0, .1, .42, .4, 'steel_dark', .03)


def boots(x, y, m='#3a3f46', s=1.0):
    for k in (-1, 1): cyl(x + k * .15 * s, y, 0, .1 * s, .36 * s, mat(m, .45, coat=.3), r2=.12 * s); ball(x + k * .15 * s - .05, y - .1, .08 * s, .13 * s, mat(m, .45, coat=.3), sx=1.0, sy=1.35, sz=.7); cyl(x + k * .15 * s, y, .32 * s, .13 * s, .05, 'yellow')


def helmet(x, y, z, r=.3):
    """A round glass helmet on its collar."""
    cyl(x, y, z, r * .85, .12, mat('steel', .35, .3), bevel=.03); ball(x, y, z + .1 + r * .85, r, glass('#e6f6f4', .14)); ring(x, y, z + .12, r * .84, .035, mat('brass', .3, .6), axis='z'); ball(x - r * .4, y - r * .75, z + .1 + r * 1.3, r * .16, glow('#ffffff', 1.0), sx=1, sy=.3, sz=1.4)


def drain(x, y, r=.42):
    cyl(x, y, 0, r, .02, mat('steel', .35, .4, wear=.5), bevel=.01); cyl(x, y, .012, r * .84, .012, 'ink', bevel=0)
    for k in range(5): box(x + (k - 2) * r * .32, y, .016, .05, 2 * r * .84 * math.sqrt(max(.05, 1 - ((k - 2) * .38) ** 2)), .016, mat('steel', .35, .4, wear=.5), 0)


def control(x, tier):
    """The box with the two buttons, and a lever for when the buttons do nothing."""
    y = DEPTH - .2; f = mat('#46606a', .4, .2, wear=WEAR[tier]); box(x, y, 1.2, .95, .4, 1.5, f, .06); box(x, y - .21, 2.0, .7, .04, .55, mat('cream', .5, wear=.3), .02); gauge(x - .17, y - .24, 2.28, .13, -50); gauge(x + .17, y - .24, 2.28, .13, 20)
    for k, c in ((-1, '#e8301c'), (1, '#46c878')): cyl(x + k * .2, y - .24, 1.68, .12, .1, glow(c, 1.3), axis='y', bevel=.03); ring(x + k * .2, y - .24, 1.68, .14, .025, 'steel')
    mark('blink', x - .2, y - .3, 1.68, .12, 'red'); pipe([(x - .55, y - .1, 1.45), (x - .62, y - .35, 1.95)], .04, 'chrome'); ball(x - .62, y - .36, 2.02, .1, mat('red', .3, coat=.5)); pipe([(x, y, 2.7), (x, y, H)], .06, 'copper')
    if tier > 1: screen(x, y - .05, 2.85, .62, .44, 'amber' if tier == 2 else 'mint')


def build(bays, tier):
    W, t = shell(bays, THEME, tier); dx = 3.35 if bays > 1 else 3.2
    blast_door(dx, tier); beacon(dx - 1.45, 3.88); beacon(dx + 1.45, 3.88)
    box(dx, 3.12, 3.62, 1.7, .1, .3, 'ink', .04); text('SURFACE', dx, 3.05, 3.68, .24, glow('#ffc25a', 2.5), .01)
    if bays > 1:
        control(6.42, tier); shower(9.0, tier); fluid(11.35, 3.4, tier)
        pipe([(11.35, 3.4, 3.0), (11.35, 3.4, 3.85), (10.0, 3.4, 3.85), (9.55, 3.55, 3.85)], .1, mat('teal', .35, .3, wear=.4))
        bench_boots(11.4, 1.05); front(boots, 12.15, .3); drain(6.4, 1.5); drain(3.35, 1.5)
        box(6.42, 3.6, 0, 1.15, .7, .5, mat('steel_dark', .5, wear=.5), .05); helmet(6.2, 3.45, .5, .26); helmet(6.72, 3.45, .5, .26)
        # yellow line from the shower to the way in
        for px in range(9): box(1.0 + px * 1.35, 1.72, 0, .8, .1, .012, mat('yellow', .6, wear=.8), 0) if not (2.6 < 1.0 + px * 1.35 < 4.1 or 5.7 < 1.0 + px * 1.35 < 7.1) else None
        post(1.4, 'idle'); post(3.3, 'talk'); post(4.85, 'talk', flip=True); post(8.1, 'idle'); post(9.7, 'read', flip=True); post(11.4, 'sit', y=1.0, flip=True)
    else: post(1.4, 'idle'); post(3.2, 'talk'); post(4.9, 'talk', flip=True)
    pipe([(0, DEPTH - .2, 4.15), (W, DEPTH - .2, 4.15)], .1, mat('copper', .35, .4, wear=.5))
    for b in range(bays): tube_lamp(b * BAY + 3.2 + (b and .2), 1.6, 2.2, color='#ffe4b8', power=95)
    if tier == 1: box(W - .02, 3.1, 1.8, .05, .8, .7, mat('steel', .5, .3, wear=.9), .02)
    if tier == 3 and bays > 1: bell_lamp(11.4, 1.9, .6, power=30, shade='orange', r=.32); bell_lamp(1.1, 1.9, .6, power=30, shade='orange', r=.32)
