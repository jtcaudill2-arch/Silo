"""music_hall: a stage under a red curtain and a golden sunburst, a dance floor under a mirror ball, and a bar for lemonade."""
from mathutils import Vector

import kit
from props import *
from rooms.market import balls
from rooms.residences import bulbs, drape, many

WEAR = {1: .95, 2: .35, 3: .12}
GOLD = {1: '#9a7a44', 2: '#d9a63c', 3: '#f0be4a'}
STAGE = (8.95, 11.4, 1.85, .52)         # middle, width, front edge, height


def gold(tier): return mat(GOLD[tier], .32 if tier > 1 else .6, .45 if tier > 1 else .1, wear=WEAR[tier] * .5)


def gem(x, y, z, r, m, thick=.03): slab([(x - r * .62, z), (x, z - r), (x + r * .62, z), (x, z + r)], y, thick, m, .005)


def star(x, y, z, r, m, n=5, inner=.45, thick=.02):
    slab([(x + math.sin(a * math.pi / n) * r * (inner if a % 2 else 1), z + math.cos(a * math.pi / n) * r * (inner if a % 2 else 1)) for a in range(n * 2)], y, thick, m, 0)


def note(x, y, z, s, m):
    """One note, or two holding hands."""
    for d in (-.16, .2): o = ball(x + d * s, y, z, .1 * s, m, sx=1.25, sy=.25, sz=.9); o.rotation_euler.y = -.3
    for d in (-.05, .31): box(x + d * s, y, z, .035 * s, .025, .46 * s, m, .005)
    slab([(x - .07 * s, z + .36 * s), (x + .33 * s, z + .44 * s), (x + .33 * s, z + .55 * s), (x - .07 * s, z + .47 * s)], y - .012, .025, m, 0)


# ------------------------------------------------------------------- cloth ---
def swag(x0, x1, z, drop, y, m, trim=None):
    """One loop of a heavy curtain, caught up at both ends."""
    w = x1 - x0; nu, nv = 30, 16; f = lambda u: .16 + drop * math.sin(math.pi * u) ** .8
    def make(bm):
        g = [[bm.verts.new((x0 + u * w, y - .10 * math.sin(math.pi * u) - .05 * math.sin(v * 17 + 1.2) * math.sin(math.pi * u) - .08 * v, z - v * f(u))) for u in (i / nu for i in range(nu + 1))] for v in (j / nv for j in range(nv + 1))]
        for p, q in zip(g, g[1:]):
            for i in range(nu): bm.faces.new((p[i], q[i], q[i + 1], p[i + 1]))
    kit._add(kit._mesh('swag', make), m)
    if trim: n = round(w / .1); balls([(x0 + w * (i + .5) / n, y - .10 * math.sin(math.pi * (i + .5) / n) - .1, z - f((i + .5) / n) - .03, .045, 1.5) for i in range(n)], trim, 10)


def curtain(tier):
    """Red, down both sides and looped along the top."""
    x, w, y, h = STAGE; red = mat({1: '#a3483c', 2: '#c22e30', 3: '#cf2734'}[tier], .85, wear=WEAR[tier] * .8); dark = mat({1: '#8d3f36', 2: '#a52429', 3: '#b01e2b'}[tier], .85, wear=WEAR[tier] * .8); a, b = x - w / 2 + .1, x + w / 2 - .1; y -= .02
    if tier == 1:           # two old sheets on a rope
        pipe([(a - .2, y, 3.95), (x, y, 3.84), (b + .2, y, 3.95)], .03, mat('#d8c090', .9), bend=3); drape(a, a + 1.7, y, h, 3.88, red, 'l', 6); drape(b - 1.5, b, y, h, 3.88, dark, 'r', 5)
        for px, pz, c, t in ((a + .5, 3.0, '#c98a5a', 6), (a + .75, 1.25, '#8a6a8c', -8), (b - .5, 2.75, '#b9935a', -5)): box(px, y - .09, pz, .36, .02, .32, mat(c, .95, wear=.5), 0, tilt=t)
        return
    drape(a, a + 1.75, y, h, 4.2, red, 'l', 8, .07); drape(b - 1.75, b, y, h, 4.2, red, 'r', 8, .07); n = 6; q = (b - a) / n
    for i in range(n): swag(a + i * q - .06, a + (i + 1) * q + .06, 4.34, .62, y - .1 - .05 * (i % 2), dark if i % 2 else red, gold(tier))
    if tier == 3:
        for i in range(n + 1): px = a + i * q; drape(px - .16, px + .16, y - .24, 3.35, 4.32, red, folds=2, amp=.04); balls([(px + d, y - .27, 3.32, .04, 1.5) for d in (-.11, 0, .11)], gold(3), 10)


# ------------------------------------------------------------------- stage ---
def sunburst(x, z, tier, y=4.08):
    """Behind the band: a painted moon on a bedsheet, then gold rays, then gold rays with lamps in them."""
    if tier == 1:
        box(x, y, .7, 4.3, .04, 2.9, mat('#5a6288', .95, wear=.8), .01); pipe([(x - 2.3, y, 3.6), (x + 2.3, y, 3.6)], .035, 'wood'); slab([(x + .5 + math.cos(a) * .52, 2.75 + math.sin(a) * .52) for a in (1.4 + k * 4.41 / 30 for k in range(31))] + [(x + .74 + math.cos(a) * .42, 2.87 + math.sin(a) * .42) for a in (5.27 - k * 3.33 / 24 for k in range(1, 24))], y - .03, .02, mat('#e8d7a0', .9, wear=.5), 0)
        for i, (dx, dz) in enumerate(((-1.6, 3.2), (-1.0, 2.6), (-.5, 3.25), (1.6, 3.15), (1.75, 2.3), (-1.8, 2.1))): star(x + dx, y - .04, dz, .13, mat('#e8d7a0', .9))
        return
    R = 4.7 if tier == 2 else 5.0; n = 17; cs = [glow(c, g, dark=mixc(c, '#4a3a50', .35)) for c, g in ((('#e8b040', .22), ('#6f4aa0', .12)) if tier == 2 else (('#ffc83e', .62), ('#f59a34', .5)))]
    for i in range(n):
        a0, a1 = math.pi * i / n, math.pi * (i + 1) / n; m = (a0 + a1) / 2; q = R * (1 if i % 2 == 0 else .93); P = [(min(13.65, x + math.cos(a) * r * 1.42), min(H - .02, z + math.sin(a) * r)) for a, r in ((a0, .5), (a0, q * .95), (m, q * 1.03), (a1, q * .95), (a1, .5))]
        slab(P, y + .02 * (i % 2), .03, cs[i % 2], 0)
        if tier == 3 and i % 2 == 0:
            for r in (1.7, 2.35, 3.0): zz = z + math.sin(m) * r; zz < 4.0 and ball(x + math.cos(m) * r * 1.42, y - .06, zz, .07, glow('#fff1b8', 6))
    cyl(x, y - .05, z, 1.25, .08, gold(tier), axis='y'); cyl(x, y - .1, z, 1.08, .05, mat('#5a2f80' if tier == 2 else '#6a2f90', .5), axis='y'); note(x - .05, y - .16, z + .36, 1.35, gold(tier))


def stage(tier):
    x, w, y, h = STAGE; m = mat('#8a5a38' if tier == 1 else '#a8683a', .4 if tier > 1 else .75, wear=WEAR[tier], coat=.3 if tier > 1 else 0)
    if tier == 1:           # pallets
        for i in range(8): box(x - w / 2 + w * (i + .5) / 8, y + .6, 0, w / 8 - .05, 1.2, h - .1, mat(('#a87a4e', '#94683f', '#b58a5a')[i % 3], .75, wear=.9), .02); [box(x - w / 2 + w * (i + .5) / 8, y - .02, .06 + k * .17, w / 8 - .1, .04, .09, mat('#7a5638', .8, wear=.8), .01) for k in range(2)]
        box(x, (y + DEPTH) / 2, h - .1, w, DEPTH - y, .1, m, .01); return
    v = mat('#4a2a72' if tier == 2 else '#53268a', .5, wear=WEAR[tier]); g = gold(tier); box(x, (y + DEPTH) / 2, 0, w, DEPTH - y, h - .08, v, .02); box(x, (y + DEPTH) / 2 - .05, h - .08, w + .1, DEPTH - y + .1, .08, m, .02)
    for z in (.03, h - .15): box(x, y - .02, z, w, .05, .05, g, .01)
    n = 15; [gem(x - w / 2 + w * (i + .5) / n, y - .05, h * .47, .13, g) for i in range(n)]
    for i in range(1, 9): box(x, y + (DEPTH - y) * i / 9, h, w, .02, .008, mat('#5a3424', .8), 0)
    n = 9 if tier == 2 else 13
    for i in range(n): px = x - w * .44 + w * .88 * i / (n - 1); o = dome(px, y + .06, h, .15, g, .9); o.rotation_euler.x = .5; ball(px, y + .19, h + .1, .05, glow('#ffe0a0', 8)); mark('lamp', px, y + .15, h + .12, .12, '#ffe0a0')
    light(x, y + .3, h + .1, 60 if tier == 2 else 85, '#ffd9a0', w * .85, size_y=.2, aim=(x, 3.6, 2.6))
    for s in (-1, 1): box(x + s * (w / 2 + .42), y + .05, 0, .62, .4, .2, mat('#a8683a', .5, wear=WEAR[tier]), .02); box(x + s * (w / 2 + .3), y + .05, .2, .38, .4, .16, mat('#a8683a', .5, wear=WEAR[tier]), .02)


def arch(tier):
    """The gold frame round the stage."""
    if tier == 1: return
    x, w, y, h = STAGE; g = gold(tier); v = mat('#4a2a72' if tier == 2 else '#53268a', .5, wear=WEAR[tier])
    for s in (-1, 1):
        px = x + s * (w / 2 + .06); box(px, y - .02, 0, .5, .46, .5, v, .04); box(px, y - .02, .5, .4, .36, 3.4, g if tier == 3 else v, .06); box(px, y - .02, 3.7, .56, .5, .2, g, .05); box(px, y - .02, .48, .56, .5, .12, g, .04); box(px, y - .02, 3.9, .48, .42, .5, v, .04)
        for k in range(3): box(px + (k - 1) * .11, y - .21, .75, .045, .03, 2.8, v if tier == 3 else g, .01)
        gem(px, y - .26, 3.12, .2, mat('#c22e30', .3, coat=.6)) if tier == 3 else None
    if tier == 3: cyl(x, y - .3, 4.0, .42, .1, g, axis='y'); cyl(x, y - .36, 4.0, .34, .05, v, axis='y'); note(x - .03, y - .4, 3.88, .72, glow('#ffd35a', 1.2))


# ------------------------------------------------------------- instruments ---
def piano(x, tier, y=2.95):
    """A grand, its lid up. The keys are at the left. x is where the keys begin."""
    z = STAGE[3]; m = mat({1: '#7a4a30', 2: '#7c2d2a', 3: '#f3ead8'}[tier], .5 if tier == 1 else .15, wear=WEAR[tier] * .8, coat=.2 if tier == 1 else .9); i_ = mat({1: '#a5703f', 2: '#c98644', 3: '#fff8ea'}[tier], .5 if tier == 1 else .18, coat=.6); g = gold(max(2, tier))
    top = [(0, -.72), (0, .72), (1.25, .72), (1.85, .62), (2.35, .3), (2.6, -.1), (2.62, -.5), (2.4, -.72)]      # seen from above, then stood up as a box
    def body(z0, z1, k=1.0, dx=0):
        def make(bm):
            lo = [bm.verts.new((x + dx + a * k, y + b, z0)) for a, b in top]; hi = [bm.verts.new((x + dx + a * k, y + b, z1)) for a, b in top]; bm.faces.new(lo); bm.faces.new(hi[::-1])
            for i in range(len(top)): j = (i + 1) % len(top); bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return kit._add(kit._mesh('grand', make), m, .04)
    body(z + .72, z + 1.14); box(x + 1.3, y - .74, z + .74, 2.2, .02, .04, g, .005); box(x + 1.3, y + .1, z + 1.12, 2.1, 1.0, .02, mat('#d9a950', .3, .5), 0); many([(x + .4 + k * .17, y - .1, z + 1.15, .015, 1.0, .015, 0, 0) for k in range(12)], [mat('chrome', .2, .6)], 0)
    for dx, dy in ((.35, -.5), (.35, .5), (2.2, -.2)): cyl(x + dx, y + dy, z, .06, .74, m, r2=.1); cyl(x + dx, y + dy, z, .09, .06, g)
    if tier == 1: box(x + .35, y - .5, z, .3, .3, .26, 'wood', .02)
    cyl(x - .74, y - .5, z, .2, .05, 'steel_dark'); cyl(x - .74, y - .5, z, .05, .4, 'steel_dark'); cyl(x - .74, y - .5, z + .38, .25, .12, mat('#b02a4a', .7, wear=WEAR[tier]), bevel=.05)
    # lid, hinged at the back and seen from below
    L = [(.06, 0), (1.3, 0), (1.95, .12), (2.45, .5), (2.62, 1.0), (2.45, 1.28), (.06, 1.28)]
    o = slab([(x + a, b) for a, b in L][::-1], 0, .05, i_, .02); o.location = (0, y + .7, z + 1.15); o.rotation_euler.x = math.radians(20); pipe([(x + 2.05, y - .55, z + 1.12), (x + 2.2, y + .1, z + 2.05)], .025, g)
    # keys and desk, sticking out to the left
    box(x - .16, y, z + .72, .42, 1.36, .16, m, .03); box(x - .2, y, z + .88, .3, 1.24, .03, 'white', .005); box(x + .04, y, z + 1.1, .06, .9, .42, m, .02); o = box(x + .02, y - .2, z + 1.16, .02, .5, .36, 'paper', 0)
    many([(x - .13, y - .56 + k * .086, z + .925, .17, .045, .03, 0, 0) for k in range(14) if k % 7 not in (2, 6)], [mat('ink', .3)], .003)
    if tier == 3: [cyl(x + .5 + k * .22, y - .45, z + 1.15, .035, .3 - .06 * k, 'cream') or ball(x + .5 + k * .22, y - .45, z + 1.5 - .06 * k, .035, glow('#ffc060', 10), sz=1.6) or mark('fire', x + .5 + k * .22, y - .46, z + 1.5 - .06 * k, .05, 'amber') for k in range(3)]


def bass(x, tier, y=2.75, s=1.0):
    """Bigger than whoever plays it."""
    z = STAGE[3] + .14; m = mat({1: '#a8693a', 2: '#b8642c', 3: '#c8642a'}[tier], .28, wear=WEAR[tier] * .6, coat=.7); d = mat('#4a2a1c', .35, coat=.5); half = [(0, 0), (.3, .02), (.47, .16), (.52, .4), (.44, .62), (.3, .78), (.3, .92), (.4, 1.06), (.42, 1.26), (.32, 1.46), (.14, 1.6), (0, 1.62)]
    P = [Vector((a * s, 0, b * s)) for a, b in half]; pts = []
    for i in range(len(P) - 1): a, b, c, e = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]; pts += [.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t ** 3) for t in (0, .25, .5, .75)]
    pts.append(P[-1]); out = [(x + p.x, z + p.z) for p in pts] + [(x - p.x, z + p.z) for p in pts[::-1][1:-1]]
    slab(out[::-1], y - .14, .28, m, .05); slab([(x + (a - x) * 1.04, z + (b - z) * 1.02 - .015) for a, b in out][::-1], y - .1, .03, d, .01); slab([(x + (a - x) * 1.04, z + (b - z) * 1.02 - .015) for a, b in out][::-1], y + .08, .03, d, .01)
    box(x, y - .18, z + 1.0 * s, .12, .07, 1.45 * s, d, .02); box(x, y - .15, z + 2.4 * s, .12, .12, .22, d, .03); cyl(x, y - .15, z + 2.66 * s, .1, .13, d, axis='x'); [cyl(x + e * .12, y - .15, z + (2.45 + .09 * k) * s, .025, .1, 'brass', axis='x') for k, e in enumerate((-1, 1, -1))]
    box(x, y - .2, z + .62 * s, .3, .05, .12, '#e8cfa0', .01); slab([(x - .06, z + .1), (x + .06, z + .1), (x + .1, z + .48), (x - .1, z + .48)], y - .19, .04, d, .01)
    for k in range(4): pipe([(x - .05 + k * .033, y - .21, z + .46 * s), (x - .06 + k * .04, y - .24, z + .74 * s), (x - .03 + k * .02, y - .22, z + 2.45 * s)], .006, 'chrome')
    for e in (-1, 1): pipe([(x + e * .2, y - .155, z + .5), (x + e * .15, y - .155, z + .58), (x + e * .2, y - .155, z + .74), (x + e * .15, y - .155, z + .8)], .016, 'ink', bend=.06)
    cyl(x, y, STAGE[3], .025, .2, 'steel')


def drums(x, tier, y=3.05):
    """A big one with the band's star on it, and everything else within reach."""
    z = STAGE[3]; c = mat({1: '#8a7a4a', 2: '#c22e30', 3: '#8a3fc0'}[tier], .3, wear=WEAR[tier] * .5, coat=.7); rim = 'chrome' if tier < 3 else 'brass'; skin_ = mat('#f4ead2', .6, wear=.4 if tier == 1 else 0)
    cyl(x, y, z + .56, .55, .5, c, axis='y', bevel=.02); cyl(x, y - .26, z + .56, .5, .02, skin_, axis='y'); ring(x, y - .26, z + .56, .53, .04, rim); star(x, y - .285, z + .56, .34, gold(max(2, tier)))
    for s in (-1, 1): cyl(x + s * .33, y, z + 1.14, .24, .3, c, bevel=.02); cyl(x + s * .33, y, z + 1.44, .235, .015, skin_); ring(x + s * .33, y, z + 1.43, .24, .025, rim, axis='z')
    cyl(x + .88, y - .1, z + .28, .3, .46, c, bevel=.02); cyl(x + .88, y - .1, z + .74, .29, .015, skin_); ring(x + .88, y - .1, z + .73, .3, .028, rim, axis='z'); [pipe([(x + .88 + a, y - .1, z), (x + .88 + a, y - .1, z + .5)], .02, 'steel') for a in (-.3, .3)]
    cyl(x - .85, y - .15, z + .6, .27, .2, c, bevel=.02); cyl(x - .85, y - .15, z + .8, .26, .015, skin_); ring(x - .85, y - .15, z + .79, .27, .025, rim, axis='z'); cyl(x - .85, y - .15, z, .03, .6, 'steel')
    for dx, h, r, t in (((-1.0, 1.62, .36, 9),) if tier == 1 else ((-1.0, 1.72, .36, 9), (1.0, 1.85, .42, -11))): pipe([(x + dx, y + .2, z), (x + dx, y + .2, z + h)], .022, 'steel'); o = cyl(x + dx, y + .2, z + h, r, .03, mat('brass', .2, .7), r2=r * .3, bevel=.008); o.rotation_euler.y = math.radians(t); ball(x + dx, y + .2, z + h + .05, .035, 'steel')


def horn(x, y, z, r, tier, flip=False, m=None):
    """The mouth of a gramophone: a brass morning glory."""
    m = m or (mat('brass', .22, .7) if tier > 1 else mat('copper', .45, .4, wear=.7)); d = -1 if flip else 1; n = 48
    mid = lambda t: Vector((d * r * .95 * t ** 1.5, -r * 1.0 * t ** 1.7, r * 1.05 * t ** .85))
    def make(bm):
        rows = []
        for j in range(17):
            t = j / 16; c = mid(t); a = (mid(min(1, t + .03)) - mid(max(0, t - .03))).normalized(); u = a.cross(Vector((0, 0, 1))).normalized(); v = u.cross(a); q = r * (.08 + .92 * t ** 2.4)
            rows.append([bm.verts.new(c + (u * math.cos(b) + v * math.sin(b)) * q * (1 + .07 * t ** 5 * math.cos(b * 8))) for b in (math.tau * i / n for i in range(n))])
        for p, q in zip(rows, rows[1:]):
            for i in range(n): bm.faces.new((p[i], p[(i + 1) % n], q[(i + 1) % n], q[i]))
    o = kit._add(kit._mesh('horn', make), m); o.location = (x, y, z); s = o.modifiers.new('t', 'SOLIDIFY'); s.thickness = .02; return o


def gramophone(x, tier, y=2.75):
    """It plays when the band sits down."""
    t = 'wood' if tier < 3 else '#7a3f8f'; box(x, y, 0, .95, .7, .95, mat(t, .4, wear=WEAR[tier], coat=.4), .04); box(x, y - .36, .14, .75, .03, .64, mat(mixc(t, 'cream', .22), .5, wear=WEAR[tier] * .6), .02); box(x, y - .02, .95, 1.05, .8, .06, mat('wood_dark', .4, coat=.4), .02); ball(x, y - .4, .5, .04, 'brass')
    box(x, y, 1.01, .66, .56, .24, mat('#8a4f2c', .3, coat=.6, wear=WEAR[tier] * .5), .03); cyl(x - .02, y - .04, 1.25, .26, .035, 'ink'); cyl(x - .02, y - .04, 1.285, .09, .01, 'red', bevel=0); pipe([(x + .33, y, 1.12), (x + .48, y - .02, 1.12), (x + .48, y - .02, 1.28)], .02, 'brass', bend=.04)
    pipe([(x - .02, y - .02, 1.3), (x + .12, y + .2, 1.36), (x + .1, y + .24, 1.62)], .045, 'brass', bend=.12); horn(x + .1, y + .22, 1.6, .62, tier, True)


def mic(x, tier, y=2.15):
    z = STAGE[3]; cyl(x, y, z, .19, .05, 'steel_dark'); cyl(x, y, z, .022, 1.42, 'chrome'); m = mat('chrome', .2, .7) if tier < 3 else gold(3); box(x, y, z + 1.42, .17, .13, .27, m, .05); [box(x, y - .068, z + 1.47 + k * .06, .13, .012, .018, 'ink', 0) for k in range(4)]


# -------------------------------------------------------------- dance floor ---
def dance_floor(x, w, tier, y0=.12, y1=3.0):
    """Squares that have been polished by feet."""
    n = round(w / .8); k = 4; a, b = ('#8a6a52', '#6d5468') if tier == 1 else ('#f0dfc0', '#6a42a0'); s = w / n; d = (y1 - y0) / k
    many([(x - w / 2 + (i + .5) * s, y0 + (j + .5) * d, .008, s - .02, d - .02, .016, 0, (i + j) % 2) for i in range(n) for j in range(k)], [mat(a, .25 if tier > 1 else .7, wear=WEAR[tier], coat=.5 if tier > 1 else 0), mat(b, .25 if tier > 1 else .7, wear=WEAR[tier], coat=.5 if tier > 1 else 0)], 0)
    if tier > 1: [box(x, y, 0, w + .12, .06, .025, gold(tier), .005) for y in (y0 - .03, y1 + .03)]; [box(x + e * (w / 2 + .03), (y0 + y1) / 2, 0, .06, y1 - y0, .025, gold(tier), .005) for e in (-1, 1)]


def mirror_ball(x, tier, y=2.1):
    """A hundred little mirrors. The first one was made of saucepan lids."""
    r = {1: .27, 2: .56, 3: .68}[tier]; z = {1: 3.5, 2: 3.4, 3: 3.32}[tier]; cyl(x, y, z + r, .02, H - z - r, 'chrome'); cyl(x, y, z + r - .02, .09, .08, 'chrome'); ball(x, y, z, r * .94, mat('#5f5a78', .4, .5)); rnd = random.Random(4); n = {1: 7, 2: 13, 3: 15}[tier]
    cs = [mat('#cfd3ea', .12, .85), mat('#a9a4d6', .12, .85), glow('#fff6dc', 2.2, dark='#8f8ea8'), glow('#cbb8ff', 1.2, dark='#7a749a')]
    def make(bm):
        for j in range(n):
            a0, a1 = -math.pi / 2 + math.pi * j / n, -math.pi / 2 + math.pi * (j + 1) / n; m = max(3, round(2 * n * math.cos((a0 + a1) / 2)))
            for i in range(m):
                b0, b1 = math.tau * i / m, math.tau * (i + 1) / m; q = r * 1.01; e = .9; am, bm_ = (a0 + a1) / 2, (b0 + b1) / 2; t = rnd.uniform(-.05, .05)
                P = [(am + (a - am) * e, bm_ + (b - bm_) * e, k) for a, b, k in ((a0, b0, 1), (a0, b1, 1), (a1, b1, 1 + t), (a1, b0, 1 + t))]; bm.faces.new([bm.verts.new((math.cos(a) * math.sin(b) * q * k, -math.cos(a) * math.cos(b) * q * k, math.sin(a) * q * k)) for a, b, k in P]).material_index = rnd.choice((0, 0, 0, 1, 1, 2, 3)) if tier > 1 else rnd.choice((0, 1, 1))
    o = kit._add(kit._mesh('mirrors', make), cs[0], smooth=False); [o.data.materials.append(c) for c in cs[1:]]; o.location = (x, y, z); mark('blink', x - r * .3, y - r, z + r * .3, r * .5, '#fff6dc')
    if tier == 1: return
    light(x, y - .4, z, 26 if tier == 2 else 36, '#dcc8ff', .5, 'POINT'); spots = {0: [], 1: [], 2: []}      # what it throws on the wall
    for ringi in range(4 if tier == 2 else 6):
        for i in range(15): a = i * math.tau / 15 + ringi * .37; q = 1.05 + ringi * .62; px, pz = x + math.cos(a) * q * 1.35, z - .35 + math.sin(a) * q * .8; 1.35 < pz < 4.1 and abs(px - x) < 5.2 and spots[(i + ringi) % 3].append((px, pz, .075 + .012 * ringi, a))
    for k, c in enumerate(('#ffeeb8', '#e6ccff', '#ffc8dc')):
        def make(bm):
            for px, pz, s, a in spots[k]: bm.faces.new([bm.verts.new((px + math.cos(b) * s * 1.35 * math.cos(a) - math.sin(b) * s * math.sin(a), DEPTH - .06, pz + math.cos(b) * s * 1.35 * math.sin(a) + math.sin(b) * s * math.cos(a))) for b in (math.tau * i / 12 for i in range(12))])
        kit._add(kit._mesh('spots', make), glow(c, 1.0 if tier == 2 else 1.4, dark='#5a4a78'))


def fan_light(x, z, tier, y=DEPTH - .1):
    """A wall lamp opened like a hand of cards."""
    g = gold(tier); c = '#ffd890'
    for i in range(5): a = math.pi * (i + .5) / 5; b = .28; slab([(x, z), (x + math.cos(a - b) * .42, z + math.sin(a - b) * .42), (x + math.cos(a) * .5, z + math.sin(a) * .5), (x + math.cos(a + b) * .42, z + math.sin(a + b) * .42)], y - .06 - .01 * (i % 2), .03, glow(c if i % 2 == 0 else '#ffb95a', 1.6 if tier == 3 else 1.2, dark='#a08a6a'), .004)
    ball(x, y - .08, z, .09, g); slab([(x - .07, z), (x + .07, z), (x, z - .3)], y - .08, .04, g, .01); light(x, y - .5, z + .2, 11 if tier == 2 else 15, '#ffcf80', .3, 'POINT'); mark('lamp', x, y - .1, z + .2, .4, c)


def looking_glass(x, tier, w=1.5, z0=1.4, z1=3.15):
    """Tall mirrors in gold, so the hall looks twice as full. At first only drawn on the wall, to show where they will go."""
    y = DEPTH; r = w / 2; A = [math.pi * k / 18 for k in range(19)]; P = lambda q: [(x + r * q, z0 + (1 - q) * r)] + [(x + math.cos(a) * r * q, z1 - r * .25 + math.sin(a) * r * .8 * q) for a in A] + [(x - r * q, z0 + (1 - q) * r)]
    if tier == 1:
        pipe([(a, y - .03, b) for a, b in P(1)] + [(x + r, y - .03, z0)], .022, mat('#e8dcc4', .95), .02); x < 25 and slab(P(.86)[::-1], y - .12, .04, mat('#9a93b4', .3, .5, wear=.8), .01); return
    slab(P(1)[::-1], y - .1, .1, gold(tier), .03); p = P(.88); o = slab(p[::-1], y - .13, .03, glow('#c4aef0', .4, dark='#4a4070'), 0)
    for d, ww in ((-.28, .16), (.02, .07)): slab([(x + (d - .22) * w, z0 + .35), (x + (d - .22 + ww) * w, z0 + .35), (x + (d + .2 + ww) * w, z1 - .2), (x + (d + .2) * w, z1 - .2)], y - .15, .01, glow('#f0e8ff', .5, dark='#5a5080'), 0)


def sofa(x, w, tier, y=3.55):
    """Velvet, buttoned, the length of the wall."""
    m = mat({1: '#8a5a6a', 2: '#b02a4a', 3: '#c0264e'}[tier], .85, wear=WEAR[tier] * .7); n = round(w / .55)
    if tier == 1: box(x, y, .42, w, .5, .08, mat('wood', .7, wear=.9), .02); [crate(x + s * w * .4, y, 0, .42) for s in (-1, 0, 1)]; return
    box(x, y, .1, w, .75, .34, m, .08); box(x, y - .03, .4, w, .72, .16, mat(mixc('#c0264e', 'cream', .12), .85), .07); box(x, y, 0, w - .1, .6, .1, gold(tier), .02)
    for i in range(n): cx = x - w / 2 + w * (i + .5) / n; box(cx, y + .3, .5, w / n - .02, .24, .8, m, .1); ball(cx, y + .17, 1.02, .03, gold(tier))
    box(x, y + .32, 1.3, w + .05, .26, .06, gold(tier), .025)


# ------------------------------------------------------------- tables and bar ---
def little_table(x, tier, y=1.95):
    """Room for two glasses and four elbows."""
    if tier == 1: barrel(x, y, 0, .4, .85, 'wood'); z = .87
    else: cyl(x, y, 0, .3, .05, 'steel_dark'); cyl(x, y, 0, .05, .85, gold(tier)); z = .9; cloth_ = mat('#f0e2c8' if tier == 2 else '#fff4e0', .9); cyl(x, y, z - .04, .56, .05, cloth_); cyl(x, y, z - .3, .6, .28, mat('#7a3f9f' if tier == 2 else '#8a34b8', .9), r2=.56); z += .01
    ball(x, y, z + .13, .1, glow('#ffc46a', 3.5), sz=1.2); cyl(x, y, z, .09, .05, 'brass'); light(x, y - .3, z + .35, 9, '#ffbe6a', .2, 'POINT'); mark('lamp', x, y, z + .13, .16, '#ffc46a')
    for d, c in ((-.32, '#f7c33c'), (.32, '#ef6f5a')): cyl(x + d, y - .1, z, .055, .2, glow(c, .35, dark=c), r2=.075, bevel=.01); pipe([(x + d, y - .1, z + .1), (x + d + .06, y - .1, z + .33)], .01, 'white')
    for s in (-1, 1): sx = x + s * .86; stool(sx, 1.42, '#b02a4a' if tier > 1 else 'wood', .4)


def bottle(x, y, z, c, h, r=.075, lit=.5): cyl(x, y, z, r, h * .62, glow(c, lit, dark=c), bevel=.02, seg=18); cyl(x, y, z + h * .6, r, h * .14, glow(c, lit, dark=c), r2=.028, bevel=0, seg=18); cyl(x, y, z + h * .72, .028, h * .24, glow(c, lit, dark=c), bevel=.005, seg=12); cyl(x, y, z + h * .94, .034, .04, 'brass', seg=12)


def bar(x, tier, w=3.7):
    """Lemonade, ginger beer, and one bottle nobody has ever opened."""
    y = 3.0; g = gold(tier); cs = ('#f7c33c', '#ef5a4a', '#5fc0a0', '#f08a34', '#8f6ae0', '#5aa8e8')
    if tier == 1:
        for s in (-1, 0, 1): barrel(x + s * (w / 2 - .5), y, 0, .38, .9, ('teal', 'rust', 'wood')[s + 1])
        box(x, y, .92, w, .8, .1, mat('#a87a4e', .7, wear=.9), .02); z = 1.02; box(x, 3.98, 2.0, w - .6, .36, .07, mat('wood', .7, wear=.9), .02); [box(x + s * (w / 2 - .6), 4.05, 1.72, .08, .26, .28, 'wood_dark', .02) for s in (-1, 1)]
        for i, dx in enumerate((-1.2, -.75, -.3, .55, 1.1)): bottle(x + dx, 3.95, 2.07, cs[i], (.55, .7, .5, .62, .72)[i], lit=.15)
        cyl(x - .9, y - .1, z, .16, .34, glass('#f3e2a0', .4)); cyl(x - .9, y - .1, z + .02, .14, .24, liquid('#f7c33c', .3)); [cyl(x + .4 + k * .22, y - .1, z, .055, .16, mat('cream', .3)) for k in range(4)]; return
    v = mat('#4a2a72' if tier == 2 else '#53268a', .35, wear=WEAR[tier], coat=.4); box(x, y, 0, w, .8, .95, v, .05); n = 7
    for i in range(n): cx = x - w / 2 + w * (i + .5) / n; box(cx, y - .41, .16, w / n - .1, .04, .66, mat('#6a42a0' if tier == 2 else '#7a3cc0', .35, coat=.4), .03); gem(cx, y - .45, .5, .17, g)
    box(x, y - .04, .95, w + .2, 1.0, .1, mat('#e8d8c0', .2, coat=.7), .03); box(x, y - .55, .97, w + .2, .03, .06, g, .01); cyl(x, y - .56, .22, .035, w, g, axis='x'); z = 1.05
    # the wall of bottles, lit from behind
    box(x, 4.08, 1.35, w - .1, .12, 2.1, v, .03); back = glow('#ffb84a' if tier == 2 else '#ffc85a', .55 if tier == 2 else 1.1, dark='#5a4438'); box(x, 4.0, 1.45, w - .3, .05, 1.85, back, 0)
    for k in range(3): box(x, 3.86, 1.45 + k * .6, w - .2, .34, .05, g, .012)
    for s in (-1, 1): box(x + s * (w / 2 - .06), 3.86, 1.35, .14, .4, 2.2, g, .03)
    r = random.Random(7)
    for k in range(3):
        for i in range(12): px = x - w / 2 + .3 + i * (w - .6) / 11; (k * 5 + i * 3) % 7 == 0 or bottle(px, 3.84, 1.5 + k * .6, cs[(i * 5 + k * 2) % 6], r.uniform(.38, .5), .065, .25)
    slab([(x + math.cos(a) * (w / 2 + .05), 3.5 + math.sin(a) * .62) for a in [math.pi * k / 24 for k in range(25)]], 3.98, .12, g, .02); slab([(x + math.cos(a) * (w / 2 - .12), 3.53 + math.sin(a) * .5) for a in [math.pi * k / 24 for k in range(25)]], 3.95, .05, v, .01); note(x - .08, 3.92, 3.66, .55, glow('#ffd35a', 1.0))
    cyl(x - 1.2, y - .1, z, .22, .06, 'brass'); cyl(x - 1.2, y - .1, z + .05, .19, .42, glass('#f8ecc0', .3)); cyl(x - 1.2, y - .1, z + .06, .17, .32, liquid('#f7c33c', .4)); dome(x - 1.2, y - .1, z + .47, .2, 'brass', .5); [cyl(x - .65 + k * .17, y - .05 - .08 * (k % 2), z, .05, .17, glass('#e8f0f4', .4), r2=.065) for k in range(4)]
    cyl(x + .75, y - .05, z, .24, .03, 'white'); balls([(x + .75 + math.cos(k * 1.26) * .12, y - .05 + math.sin(k * 1.26) * .1, z + .08, .075) for k in range(5)] + [(x + .75, y - .05, z + .19, .075)], mat('#d98a4a', .6)); potplant(x + 1.45, y, z, .8, '#7a3f9f', seed=5)
    if tier == 3: [cyl(x + s * 1.75, y - .1, z, .03, .5, g) or ball(x + s * 1.75, y - .1, z + .6, .13, glow('#ffe0a0', 5)) for s in (-1,)]


# ------------------------------------------------------------------ the hall ---
def walls(W, tier):
    """Violet and gold: stripes, then a pattern of little fans."""
    y = DEPTH; g = gold(tier)
    if tier == 1:           # the paint ran out
        r = random.Random(6)
        for i in range(9): px, pz = r.uniform(1, W - 1), r.uniform(1.9, 3.6); n = 11; s = r.uniform(.3, .65); slab([(px + math.cos(k * math.tau / n) * s * 1.5 * r.uniform(.7, 1.1), pz + math.sin(k * math.tau / n) * s * .7 * r.uniform(.7, 1.1)) for k in range(n)], y - .02 - i * .004, .02, mat('#8f8894', .9, wear=1), 0)
        for x, z, t in ((16.3, 2.7, 4), (30.6, 3.2, -5), (2.6, 3.4, 3)): box(x, y - .03, z, .5, .02, .66, mat('#d8c79c', .9, wear=.6), 0, tilt=t); note(x - .05, y - .06, z + .24, .6, mat('#7a3f5a', .9))
        return
    n = round(W / .5); many([(W * (i + .5) / n, y - .012, 2.95, .24, .02, 2.9, 0, 0) for i in range(n)], [mat('#8a66c4' if tier == 2 else '#9a60e0', .75)], 0); box(W / 2, y - .12, 1.36, W, .1, .06, g, .015); box(W / 2, y - .06, 4.12, W, .1, .1, g, .02)
    if tier == 3: G = [(W * (i + .5) / n, 1.9 + .6 * j + .3 * (i % 2)) for i in range(n) for j in range(4)]; many([(x, y - .03, z, .09, .012, .09, 45, 0) for x, z in G], [g], 0)


def chandelier(x, y=1.9, z=3.72, r=.62):
    """Drops of glass on two gold hoops."""
    g = gold(3); cyl(x, y, z, .025, H - z, g); ring(x, y, z, r, .035, g, axis='z'); ring(x, y, z + .28, r * .55, .03, g, axis='z'); [pipe([(x + math.cos(a) * r, y + math.sin(a) * r, z), (x + math.cos(a) * r * .55, y + math.sin(a) * r * .55, z + .28), (x, y, z + .5)], .014, g, .05) for a in (k * math.pi / 3 for k in range(6))]
    balls([(x + math.cos(a) * r, y + math.sin(a) * r, z - .12, .05, 1.7) for a in (k * math.tau / 14 for k in range(14))] + [(x + math.cos(a) * r * .5, y + math.sin(a) * r * .5, z - .26, .055, 1.8) for a in (k * math.tau / 8 for k in range(8))] + [(x, y, z - .42, .09, 1.4)], glow('#fff0cc', 1.6, dark='#8f86a8')); light(x, y, z - .3, 46, '#ffe2b0', .8); mark('lamp', x, y, z - .1, r, '#fff0cc')


def build(bays, tier):
    look = dict(wall={1: '#8273a0', 2: '#7a55b4', 3: '#8a4fd0'}[tier], dado={1: '#5d5072', 2: '#533488', 3: '#5c2c9c'}[tier], trim={1: '#5d4a4c', 2: '#3a2460', 3: '#3d1c6a'}[tier], floor={1: '#80604c', 2: '#9a5f3c', 3: '#a9643a'}[tier], plan='boards', ceil={1: '#5d5468', 2: '#4a3370', 3: '#55308a'}[tier], fill='#ffe0c0')
    W, _ = shell(bays, look, tier, panels=False, beams=tier == 1); walls(W, tier); x, w, y, h = STAGE
    if tier == 3: best(W, ('#f6dff2', '#7f45c4'), band='#f7dcf0', fringe='#c23f8e')
    # left: the stage and the band
    stage(tier); sunburst(x, 1.55 if tier > 1 else 0, tier); arch(tier); curtain(tier); piano(5.45, tier); bass(8.85, tier); mic(10.1, tier); drums(11.65, tier); gramophone(16.15, tier)
    if tier > 1: fan_light(2.1, 2.75, tier); fan_light(16.3, 3.2, tier)
    # right: the dance floor, then the bar and a table
    X = 25.25; dance_floor(X, 8.6, tier); mirror_ball(X, tier); sofa(X, 7.4, tier); bar(34.3, tier); little_table(31.4, tier)
    for d in (-2.7, 0, 2.7): looking_glass(X + d, tier)
    if tier > 1:
        for d in (-4.05, -1.35, 1.35, 4.05): fan_light(X + d, 2.7, tier)
        bulbs(20.9, X - .3, 1.9, 4.3, 11, .3, ('#ffd27a', '#ffd27a', '#e6b0ff')); bulbs(X + .3, 30.0, 1.9, 4.3, 11, .3, ('#ffd27a', '#ffd27a', '#e6b0ff'))
    else:
        for a, b in ((16.6, 20.9), (20.9, 25.2), (25.2, 29.6), (29.6, 34.0), (34.0, 37.8)): bulbs(a, b, 1.9, 4.2, 8, .45, ('#ffd27a',), 9)
        bell_lamp(6.9, 2.2, .55, power=60, shade='steel', r=.34); bell_lamp(11.0, 2.2, .55, power=60, shade='steel', r=.34); bell_lamp(2.0, 1.9, .6, power=40, shade='steel', r=.32)
    if tier == 3: chandelier(1.95); chandelier(17.0); chandelier(31.2); [potplant(px, 3.6, 0, 2.0, '#8a34b8', seed=k) for k, px in enumerate((2.2, 36.6))]
    # spotlights on the band, and light for everybody else
    for px, c in ((6.2, '#ffe6c0'), (9.0, '#ffd9f0'), (11.8, '#ffe6c0')): light(px, .9, H - .15, {1: 50, 2: 90, 3: 105}[tier], c, .9, aim=(px, 2.9, 1.2))
    for b in range(bays): light(b * BAY + 3.2, 1.1, H - .2, {1: 48, 2: 74, 3: 88}[tier], '#ffe6d2', 3.0, size_y=.7)
    front(potplant, W - .5, .3, 0, .95, 'rust' if tier < 3 else '#8a34b8', seed=2); front(crate, .55, .28, 0, .45)
    # the band and the bar, then the company
    z = STAGE[3]
    for px, a, yy, zz, f in ((4.75, 'type', 2.35, z, 0), (8.05, 'tend', 2.05, z, 0), (33.85, 'work', 1.6, 0, 0), (9.7, 'talk', 1.98, z, 0), (13.05, 'hammer', 2.1, z, 1), (36.9, 'carry', 1.1, 0, 1), (11.3, 'read', 2.0, z, 0), (15.35, 'work', 1.35, 0, 0))[:{1: 4, 2: 6, 3: 8}[tier]]: post(px, a, yy, zz, bool(f))
    for a in (21.45, 24.5, 27.55): spot(a, 'dance', .7); spot(a + 1.5, 'dance', .7, flip=True)
    spot(30.56, 'sit', 1.28); spot(32.24, 'sit', 1.28, flip=True); spot(1.5, 'talk', .65); spot(3.2, 'talk', .65, flip=True); spot(17.1, 'idle', .65, flip=True); spot(35.4, 'talk', .65, flip=True)
