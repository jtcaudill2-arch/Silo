"""workshop: a copper coil as tall as a man on its turning frame, and the machine that once dug this silo, opened up for what is inside it."""
import kit
from props import *
from rooms.generator_hall import plate, rivets, stripes
from rooms.things import big_clock, bulb, bulbs, cat, many, mug, wash

WEAR = {1: .9, 2: .4, 3: .12}


def green(tier): return mat(('#6f7d6c', '#2f7a58', '#1f8258')[tier - 1], .4, wear=WEAR[tier], coat=(.1, .3, .4)[tier - 1])
def iron(tier): return mat(('#4b4a4a', '#38403e', '#2f3c39')[tier - 1], .42, .25, wear=WEAR[tier], coat=.25)
def trim(tier): return mat(('#8f9aa3', '#d8b25a', 'brass')[tier - 1], .3, (.3, .3, .65)[tier - 1], wear=WEAR[tier] * .6, coat=.2)
def copper(tier, k=0): return mat((('#a8683f', '#8a5030'), ('#cf7a44', '#a8582e'), ('#e28c50', '#b9642f'))[tier - 1][k], .27, (.45, .7, .8)[tier - 1], wear=(.5, .2, .08)[tier - 1], coat=(.1, .35, .5)[tier - 1])
def mustard(tier): return mat(('#b08a44', '#e0a63a', '#f2b53c')[tier - 1], .36, wear=(1.0, .45, .15)[tier - 1], coat=(.1, .35, .5)[tier - 1])


# ---------------------------------------------------------------- copper ---
def turns(x0, x1, y, z, r, t, m, lean=.0):
    """Wire laid side by side round an axle that runs from left to right: one object."""
    n = max(1, round((x1 - x0) / (t * 2)))
    def make(bm):
        A, B = 56, 8; s = (x1 - x0) / n
        for k in range(n):
            cx = x0 + (k + .5) * s; rows = [[bm.verts.new((cx + t * math.sin(j * math.tau / B) + lean * math.cos(i * math.tau / A), y + math.sin(i * math.tau / A) * (r + t * math.cos(j * math.tau / B)), z + math.cos(i * math.tau / A) * (r + t * math.cos(j * math.tau / B)))) for j in range(B)] for i in range(A)]
            for p, q in zip(rows, rows[1:] + rows[:1]):
                for j in range(B): bm.faces.new((p[j], p[(j + 1) % B], q[(j + 1) % B], q[j]))
    return kit._add(kit._mesh('turns', make), m)


def coil(x, y, z, s=1.0, tier=2, end='cream', lying=False):
    """A finished coil, standing: this is what it is all for."""
    c, e = copper(tier), mat(end, .35, coat=.4, wear=WEAR[tier] * .5); r, h = .2 * s, .44 * s
    if lying:
        for a in (0, h): cyl(x - h / 2 + a, y, z + r * 1.3, r * 1.28, .05 * s, e, axis='x', bevel=.012, seg=28)
        turns(x - h / 2 + .03 * s, x + h / 2 - .03 * s, y, z + r * 1.3, r, .034 * s, c); return
    for a in (0, h - .05 * s): cyl(x, y, z + a, r * 1.28, .05 * s, e, bevel=.012, seg=28)
    cyl(x, y, z, r * .92, h, copper(tier, 1), bevel=0, seg=24); [ring(x, y, z + (.085 + k * .068) * s, r, .034 * s, c, axis='z') for k in range(5)]; cyl(x, y, z + h, .05 * s, .05 * s, 'brass')


def gear(x, y, z, r, m, n=12, t=.14, turn=0.0):
    """Seen square on, its teeth in the light."""
    pts = []
    for i in range(n):
        for f, q in ((0, .84), (.28, .84), (.38, 1), (.66, 1), (.76, .84)): a = (i + f) * math.tau / n + turn; pts.append((math.cos(a) * r * q, math.sin(a) * r * q))
    o = slab(pts, 0, t, m, .02); o.location = (x, y, z); cyl(x, y - .03, z, r * .6, .05, mat('#3a3432', .6), axis='y', bevel=0)
    for k in range(5): a = k * math.tau / 5 + turn; pipe([(x + math.cos(a) * r * .12, y - .05, z + math.sin(a) * r * .12), (x + math.cos(a) * r * .68, y - .05, z + math.sin(a) * r * .68)], r * .085, m)
    cyl(x, y - .07, z, r * .2, .12, 'steel_dark', axis='y'); ring(x, y - .05, z, r * .64, r * .07, m)


def winder(x0, x1, tier, y=2.75, z=2.02, R=1.72):
    """The landmark: two wheels as tall as the room, an axle between them, and copper going on turn by turn."""
    g, ir, tr = green(tier), iron(tier), trim(tier); mid = (x0 + x1) / 2; f = {1: '#8a5f3a', 2: '#c8402f', 3: '#d2452f'}[tier]; fl = mat(f, .36, wear=WEAR[tier], coat=.3)
    box(mid, y, 0, x1 - x0 + 1.5, 2.0, .2, mat('concrete_dark', .8, wear=.6), .05); stripes(mid, y - 1.03, .03, x1 - x0 + 1.3, .15)
    for x in (x0 - .42, x1 + .42):       # the frame: a foot, a post, a bearing
        box(x, y, .2, .42, 1.9, .26, ir, .06); box(x, y, .4, .34, .8, z - .5, g, .07); cyl(x, y, z, .4, .44, g, axis='x', bevel=.08); cyl(x, y, z, .17, .62, tr, axis='x')
        for s in (-1, 1): pipe([(x, y + s * .85, .42), (x, y + s * .2, z - .35)], .09, g)
    cyl(mid, y, z, .14, x1 - x0 + 1.3, 'chrome', axis='x'); inner = {1: .78, 2: .98, 3: 1.06}[tier]; cyl(mid, y, z, inner - .1, x1 - x0, mat('#8a5f3a' if tier == 1 else '#6d3a22', .7, wear=.6), axis='x', bevel=0)
    for x, s in ((x0, -1), (x1, 1)):
        ring(x, y, z, R - .12, .13, fl, axis='x'); cyl(x, y, z, R - .2, .09, mat(mixc(f, '#2a1a18', .35), .5, wear=WEAR[tier]), axis='x', bevel=.02, seg=64); cyl(x, y, z, .42, .3, tr, axis='x', bevel=.05)
        for k in range(8): a = k * math.pi / 4 + .2; pipe([(x + s * .07, y + math.cos(a) * .3, z + math.sin(a) * .3), (x + s * .07, y + math.cos(a) * (R - .2), z + math.sin(a) * (R - .2))], .075, fl)
        rivets([(x, y + math.cos(a) * (R + .0), z + math.sin(a) * (R + .0)) for a in (k * math.tau / 16 for k in range(16))], .045, tr)
    # how far they have got: a third, most of it, and a second layer over the first
    L = x1 - x0 - .2; a = x0 + .1; t = .085; end = {1: a + L * .42, 2: a + L * .99, 3: a + L * .99}[tier]; turns(a, end, y, z, inner, t, copper(tier))
    top = inner + t * 1.75
    if tier > 1: turns(a + t, a + L * {2: .5, 3: .985}[tier], y, z, top, t, copper(tier))
    if tier == 3: turns(a + 2 * t, a + L * .78, y, z, top + t * 1.75, t, copper(tier))
    at = {1: end, 2: a + L * .5, 3: a + L * .78}[tier]; r = {1: inner, 2: top, 3: top + t * 1.75}[tier]
    # the hand that lays the wire: a carriage on a screw along the front
    zc = .98; yf = y - 1.28; cyl(mid, yf, zc, .05, x1 - x0 + 1.1, 'chrome', axis='x'); cyl(mid, yf, zc - .2, .035, x1 - x0 + 1.1, 'steel', axis='x')
    for x in (x0 - .5, x1 + .5): box(x, yf + .12, .2, .18, .4, .98, ir, .03)
    box(at, yf - .02, zc - .3, .5, .34, .46, mat('teal' if tier == 1 else '#f2c53d', .35, wear=WEAR[tier], coat=.4), .06); cyl(at, yf - .05, zc + .3, .15, .1, tr, axis='y'); ring(at, yf - .05, zc + .3, .15, .03, 'steel'); pipe([(at, yf - .02, zc + .1), (at, yf - .02, zc + .3)], .05, 'steel')
    w = copper(tier); pipe([(at, yf - .03, zc + .44), (at, y - r * .8, z - r * .55)], .04, w); pipe([(x0 - 1.35, yf + .1, 2.2), (x0 - .55, yf - .02, 1.5), (at - .12, yf - .05, zc + .44)], .035, w, .2)
    mark('spark', at, y - r - .1, z - .3, .25, '#ffc27a'); mark('blink', at, yf - .2, zc, .07, 'amber')
    # what turns it: somebody's arm, and then a motor
    gx = x1 + 1.5
    if tier == 1:
        pipe([(x1 + .6, y, z), (gx - .5, y, z), (gx - .5, y - .5, z - .62), (gx, y - .5, z - .62)], .07, 'steel', .08); cyl(gx + .15, y - .5, z - .62, .09, .42, 'wood', axis='x')
    else:
        box(gx + .12, y + .1, .0, 1.5, 1.5, .34, ir, .05); cyl(gx + .1, y + .2, .98, .56, 1.25, g, axis='x', bevel=.1); [cyl(gx - .3 + k * .2, y + .2, .98, .6, .07, g, axis='x', bevel=.02) for k in range(5)]; [cyl(gx + .1 + s * .66, y + .2, .98, .4, .14, tr, axis='x') for s in (-1, 1)]
        gear(x1 + .95, y - .5, z + .3, .8, tr if tier == 3 else mat('#d8b25a', .35, .3), 14); gear(x1 + 1.98, y - .5, z - .32, .52, copper(tier), 10, turn=.16); box(x1 + 1.9, y + .2, .3, .3, .5, 1.4, g, .05)
        gauge(gx + .75, y - .5, 1.0, .22, 30); mark('steam', gx + .5, y, 1.7, .2)


def rack(x, tier, w=3.0, y=DEPTH - .5, h=3.25):
    """Coils that are done, the small ones at the top."""
    m = mat(('#7a5436', '#8a5a34', '#9a6236')[tier - 1], .55, wear=WEAR[tier], coat=.15); z = (.3, 1.36, 2.36)
    for s in (-1, 1): box(x + s * w / 2, y, 0, .14, .8, h, m, .03)
    for q in (*z, h): box(x, y, q - .1, w, .8, .1, m, .02)
    box(x, y + .36, 0, w, .05, h, mat('#3f2a20', .8), 0); have = {1: ((0, 1), (1,), (2,)), 2: ((0, 1, 2), (0, 1, 2, 3), (0, 1, 2, 4)), 3: ((0, 1, 2), (0, 1, 2, 3), (0, 1, 2, 3, 4))}[tier]
    for row, (n, s) in enumerate(((3, 1.72), (4, 1.42), (5, 1.15))):
        for i in have[row]: coil(x - w / 2 + (i + .5) * w / n, y - .12, z[row], s, tier, ('cream', 'red', 'teal')[(i + row) % 3] if tier > 1 else 'cream')
        if tier == 3: cyl(x, y - .36, (*z[1:], h)[row] - .14, .035, w - .3, glow('#ffd9a0', 6), axis='x', bevel=0); light(x, y - .6, (*z[1:], h)[row] - .16, 9, '#ffd09a', w * .8, size_y=.2)
    if tier == 1: crate(x + .55, y - .1, z[1], .6); crate(x - .7, y - .1, z[2], .5, m='#c99c62')


def drum(x, y, z, r, c, tier):
    """A drum of wire, its flat face to the glass."""
    w = mat(('#9a7448', '#c08c52', '#cf9a5c')[tier - 1], .6, wear=WEAR[tier]); d = .7; col = copper(tier) if c == 'copper' else mat(c, .5, wear=.3)
    for k in (0, d): cyl(x, y + k, z, r, .09, w, axis='y', bevel=.02, seg=48)
    cyl(x, y + d / 2, z, r * .8, d, col, axis='y', bevel=0); ring(x, y - .055, z, r * .9, .03, w); cyl(x, y - .05, z, r * .3, .05, mat('wood_dark', .6), axis='y'); cyl(x, y - .08, z, r * .11, .05, 'steel', axis='y')
    for k in range(6): a = k * math.pi / 3; box(x + math.cos(a) * r * .6, y - .05, z + math.sin(a) * r * .6 - .04, .09, .03, .09, col, .02)


def reels(x, tier, y=2.9):
    """Where the wire comes from."""
    r = .76; A = [(-.82, r, 'copper', 1), (.78, r, '#2f8f86', 1), (-.02, r * 2.68, '#cf4634', 2)]
    for dx, z, c, least in A: tier >= least and drum(x + dx, y, z, r, c, tier)
    for s in (-1, 1): slab([(x + s * 1.95, 0), (x + s * 1.5, 0), (x + s * 1.48, .34)][::s], y + .1, .5, 'wood', .02)


# ------------------------------------------------------- the old machine ---
def digger(x, tier, y=2.95):
    """It dug this place, and then it stood in a corner for years. x is the middle of its body, and its nose points right."""
    b, ir, tr = mustard(tier), iron(tier), trim(tier); z = 2.0; R = 1.32; a0, a1, o0, o1 = x - 2.75, x + 2.45, x - 1.55, x + 1.5; yf = y - R
    # tracks
    for s in (1, -1):
        q = y + s * .98; n = 26; L = 2.1; r = .46
        P = [(x - L + math.cos(t) * r, .5 + math.sin(t) * r) for t in [math.pi / 2 + math.pi * k / 10 for k in range(11)]] + [(x + L + math.cos(t) * r, .5 + math.sin(t) * r) for t in [-math.pi / 2 + math.pi * k / 10 for k in range(11)]]
        slab(P, q - .26, .52, mat('#2c2a2c', .8, wear=.4), .04); many([(x - L + 2 * L * (k + .5) / 15, q, h, .2, .6, .09, 0, 0) for k in range(15) for h in (.06, .96)], [mat('#3f3c3e', .6, .2, wear=.5)], .015)
        if s < 0:
            for k in range(5): w = x - L + k * L / 2; rr = .36 if k in (0, 4) else .27; cyl(w, q - .28, .46 if k in (0, 4) else .38, rr, .1, b if k in (0, 4) else 'steel', axis='y', bevel=.03); cyl(w, q - .35, .46 if k in (0, 4) else .38, rr * .4, .08, tr, axis='y')
    box(x, y, .8, 4.7, 1.7, .22, ir, .04)
    # the body: a barrel with its side taken out
    for c0, c1 in ((a0, o0), (o1, a1)): cyl((c0 + c1) / 2, y, z, R, c1 - c0, b, axis='x', bevel=.1, seg=64)
    def skin(t0, t1, m):
        def make(bm):
            n = 24; rows = [[bm.verts.new((px, y - math.cos(t0 + (t1 - t0) * k / n) * rr, z + math.sin(t0 + (t1 - t0) * k / n) * rr)) for k in range(n + 1)] for px, rr in ((o0 - .02, R), (o1 + .02, R), (o1 + .02, R - .12), (o0 - .02, R - .12))]
            for i in range(4):
                for k in range(n): bm.faces.new((rows[i][k], rows[(i + 1) % 4][k], rows[(i + 1) % 4][k + 1], rows[i][k + 1]))
            bm.faces.new([w[0] for w in rows]); bm.faces.new([w[-1] for w in rows][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return kit._add(kit._mesh('skin', make), m)
    skin(math.radians(40), math.radians(215), b); skin(math.radians(-65), math.radians(-34), b); box((o0 + o1) / 2, y + .55, z - 1.0, o1 - o0, .1, 2.0, mat('#3a2c28', .8), 0)
    for q in (o0 - .06, o1 + .06): ring(q, y, z, R + .02, .075, tr, axis='x')
    for q in (a0 + .55, a1 - .45): ring(q, y, z, R + .01, .05, ir, axis='x')
    rivets([(q, y - math.cos(t) * (R + .07), z + math.sin(t) * (R + .07)) for q in (o0 - .06, o1 + .06) for t in [math.radians(d) for d in range(-60, 91, 15)]], .04, 'steel' if tier < 3 else 'cream')
    # inside: copper, wheels, and the wires somebody has begun to sort
    fi = y - .62; turns(o0 + .25, o0 + 1.42, y - .1, z - .02, .58, .06, copper(max(2, tier))); [cyl(q, y - .1, z - .02, .74, .09, mat('red', .4, wear=WEAR[tier]), axis='x', bevel=.02) for q in (o0 + .2, o0 + 1.47)]; cyl(x, y - .1, z - .02, .11, o1 - o0, 'chrome', axis='x')
    gear(o1 - .78, fi, z + .12, .56, mat('#d8b25a', .3, .5), 12); gear(o1 - .3, fi + .02, z - .5, .34, mat('steel', .3, .5), 9, turn=.2)
    for k, c in enumerate(('red', 'yellow', 'mint')): pipe([(o0 + .3 + k * .12, fi + .1, z + .9), (o0 + .5 + k * .2, fi - .1, z + .66 - k * .05), (x + .3 + k * .1, fi - .1, z + .7 - k * .07), (x + .55 + k * .16, fi + .05, z + .95)], .03, c, .15)
    light(x, y - R - .5, z + .2, (22, 30, 38)[tier - 1], '#ffc98a', .6, 'POINT'); ball(o0 + .18, fi + .05, z + .74, .08, glow('#ffe0a0', 9)); mark('lamp', o0 + .2, fi, z + .74, .25, '#ffd08a'); mark('spark', o1 - .5, fi - .1, z - .25, .2)
    # the nose
    n0, n1 = a1, a1 + 2.75; m = mat(('#8a8f92', '#aab4ba', '#c9d2d6')[tier - 1], .3, .5, wear=WEAR[tier], coat=.2); cyl(n0 + .1, y, z, R - .02, .24, ir, axis='x', bevel=.05, seg=64); cyl((n0 + n1) / 2 + .1, y, z, R - .12, n1 - n0, m, axis='x', r2=.06, bevel=.01, seg=64)
    P = [(n0 + .25 + (n1 - n0 - .35) * k / 90, y - math.cos(k * math.tau / 26) * ((R - .1) * (1 - k / 92) + .03), z + math.sin(k * math.tau / 26) * ((R - .1) * (1 - k / 92) + .03)) for k in range(91)]; pipe(P, .085, tr if tier == 3 else mat('#d2452f', .4, wear=WEAR[tier]), .01)
    # tail, chimney, the little glass house for whoever drove it
    cyl(a0 - .05, y, z, R - .25, .2, ir, axis='x', bevel=.05); cyl(a0 + .45, y + .1, z + R - .12, .17, .62, ir, bevel=.03); cyl(a0 + .45, y + .1, z + R + .42, .22, .1, tr)
    dome(x - .1, y, z + R - .16, .66, mat('#a9dce0', .15, coat=.7), .85); ring(x - .1, y, z + R - .08, .66, .07, tr, axis='z'); [pipe([(x - .1 + math.cos(t) * .67, y + math.sin(t) * .67, z + R - .1), (x - .1 + math.cos(t) * .4, y + math.sin(t) * .4, z + R + .3), (x - .1, y, z + R + .42)], .035, tr, .3) for t in (-2.6, -1.57, -.54)]
    for q in (a1 - .2,): cyl(q, yf + .02, z + .55, .2, .16, tr, axis='y'); cyl(q, yf - .07, z + .55, .15, .04, glow('#ffe6b0', (1.5, 5, 9)[tier - 1]), axis='y'); mark('lamp', q, yf - .1, z + .55, .3, '#ffe0a8')
    plate('OLD DIGGER' if tier > 1 else 'DIGGER', a0 + .62, yf - .04, z - .2, .17 if tier > 1 else .2, 'cream') if tier == 1 else None


def chain(x, y, z1, z0, s=.05, m='steel'):
    n = max(1, int((z1 - z0) / (s * 2.4)))
    for i in range(n): o = ring(x, y, z1 - (i + .5) * (z1 - z0) / n, s, s * .36, m, axis='y' if i % 2 else 'x'); o.scale = (1, 1.45, 1)


def hoist(x0, x1, x, tier, y=2.0, z=3.95):
    """A beam over the whole job, and a hook."""
    m = mat(('#7a5a44', '#c8402f', '#d2452f')[tier - 1], .4, wear=WEAR[tier], coat=.25); box((x0 + x1) / 2, y, z, x1 - x0, .3, .08, m, .02); box((x0 + x1) / 2, y, z + .08, x1 - x0, .09, .22, m, .01); box((x0 + x1) / 2, y, z + .3, x1 - x0, .3, .08, m, .02)
    box(x, y, z - .32, .52, .44, .34, mat('#f2c53d', .4, wear=WEAR[tier], coat=.3), .07); chain(x, y, z - .32, z - .8); ring(x, y, z - .92, .1, .035, 'steel_dark')
    if tier > 1: coil(x, y, z - 1.62, 1.3, tier, 'red')


# ------------------------------------------------------------- the parts ---
def bins(x, tier, w=2.9, y=DEPTH - .5, h=3.3):
    """Every part has found its own kind."""
    m = mat(('#6a5a4c', '#3f4a48', '#37443f')[tier - 1], .5, wear=WEAR[tier]); rows, n = 5, 5; cs = (('#8a6a4c',) * 5 if tier == 1 else ('#d2452f', '#f0a53a', '#efe2c4', '#2f9b8f', '#3f7fb8'))
    for s in (-1, 1): box(x + s * w / 2, y, 0, .1, .8, h, m, .02)
    for r in range(rows + 1): box(x, y, .12 + r * (h - .2) / rows, w, .8, .06, m, .01)
    box(x, y + .38, 0, w, .04, h, mat('#2e2a28', .8), 0); rnd = random.Random(4); cubes, lips, bits = [], [], []
    for r in range(rows):
        z = .18 + r * (h - .2) / rows
        for i in range(n):
            if tier == 1 and (i + r * 2) % 4 in (1, 3): continue
            cx = x - w / 2 + (i + .5) * w / n; cubes.append((cx, y - .1, z + .15, w / n - .07, .7, .3, 0, r if tier > 1 else 0)); lips.append((cx, y - .46, z + .13, .2, .02, .09, 0, 0))
            for k in range(3): bits.append((cx + (k - 1) * .14, y - .3 + rnd.uniform(-.05, .05), z + .33, .11, .14, rnd.uniform(.08, .16), rnd.uniform(-30, 30), rnd.randrange(4)))
    many(cubes, [mat(c, .45, wear=WEAR[tier], coat=.2) for c in cs], .03); many(lips, [mat('cream', .6)], 0); many(bits, [copper(tier), mat('steel', .3, .5), mat('brass', .3, .5), mat('#4b555e', .4, .3)], .02)
    if tier > 1: coil(x - .9, y - .1, h - .02, 1.15, tier, 'red'); coil(x - .25, y - .1, h - .02, 1.0, tier, 'cream'); gear(x + .75, y - .1, h + .42, .38, mat('#d8b25a', .3, .5), 10)
    else: crate(x + .5, y - .05, h - .02, .7)


def pegboard(x, z, w, h, tier):
    """Every tool has its outline painted behind it, and one is missing."""
    y = DEPTH - .06; box(x, y, z, w, .06, h, mat(('#b89a6c', '#f0dcb0', '#f6e6bf')[tier - 1], .75, wear=WEAR[tier]), .02); [box(x, y - .02, q, w + .1, .1, .08, 'wood_dark', .02) for q in (z - .05, z + h - .03)]
    f = y - .1; n = int(w / .42); ink = mat('#4a3a48', .9); red, st, wd = mat('red', .35, coat=.4), mat('chrome', .3, .4), mat('wood', .5, wear=.3); zt = z + h * .5; s = h / 1.05
    for i in range(n):
        px = x - w / 2 + (i + .5) * w / n; k = ('spanner', 'hammer', 'saw', 'driver', 'spanner', 'hammer', 'driver')[i % 7]
        for back in (True, False):
            if not back and i == 2 and tier < 3: continue
            g = .035 if back else 0; q = y - .035 if back else f
            if k == 'spanner': pipe([(px, q, zt - .3 * s), (px, q, zt + .24 * s)], .036 + g, ink if back else st); ring(px, q, zt + .31 * s, .075 + g * .3, .036 + g, ink if back else st); ring(px, q, zt - .34 * s, .055 + g * .3, .03 + g, ink if back else st)
            elif k == 'hammer': pipe([(px, q, zt - .38 * s), (px, q, zt + .3 * s)], .036 + g, ink if back else wd); box(px, q, zt + .22 * s - g, .3 + g * 2, .03 if back else .11, .15 + g * 2, ink if back else 'steel_dark', .02)
            elif k == 'saw': slab([(px - .1 - g, zt + .2 * s), (px + .13 + g, zt + .2 * s), (px + .05 + g, zt - .4 * s - g), (px - .04 - g, zt - .4 * s - g)], q, .02, ink if back else st, 0); box(px, q, zt + .18 * s - g, .28 + 2 * g, .02 if back else .07, .2 + 2 * g, ink if back else red, .04)
            else: pipe([(px, q, zt - .38 * s), (px, q, zt + .05)], .02 + g, ink if back else st); cyl(px, q, zt + .02, .055 + g, .3 * s, ink if back else mat(('amber', 'blue', 'red')[i % 3], .3, coat=.5), bevel=.03)


def vice(x, y, z, m='blue', s=1.0):
    m = mat(m, .35, wear=.4, coat=.4); box(x, y, z, .4 * s, .34 * s, .1 * s, m, .03); box(x - .05 * s, y, z + .08 * s, .26 * s, .26 * s, .2 * s, m, .04); box(x - .1 * s, y, z + .24 * s, .16 * s, .4 * s, .2 * s, m, .04); box(x + .17 * s, y, z + .2 * s, .14 * s, .4 * s, .24 * s, m, .04)
    for dx in (-.01, .09): box(x + dx * s, y, z + .36 * s, .03, .38 * s, .1 * s, 'chrome', .01)
    cyl(x + .34 * s, y, z + .28 * s, .035 * s, .34 * s, 'chrome', axis='x'); pipe([(x + .47 * s, y - .02, z + .1 * s), (x + .47 * s, y - .02, z + .46 * s)], .022 * s, 'chrome')


def robot(x, y, z):
    """Half built, already pleased to be here."""
    t = mat('#4fb3a4', .3, coat=.5, wear=.2); box(x, y, z + .1, .3, .24, .3, t, .05); box(x, y, z + .46, .36, .26, .25, t, .06); cyl(x, y, z + .4, .06, .07, 'chrome')
    for s in (-1, 1): cyl(x + s * .08, y - .135, z + .6, .055, .03, glow('#ffd860', 2.2), axis='y'); box(x + s * .09, y, z, .1, .2, .11, 'steel_dark', .02); cyl(x + s * .2, y, z + .58, .05, .05, 'red', axis='x')
    box(x, y - .13, z + .5, .14, .01, .025, 'ink', 0); cyl(x, y, z + .7, .012, .14, 'chrome'); ball(x, y, z + .86, .04, glow('red', 3)); pipe([(x - .15, y, z + .34), (x - .3, y - .02, z + .3), (x - .34, y - .04, z + .46)], .03, 'chrome', bend=.06); ball(x - .34, y - .04, z + .5, .05, 'red'); mark('blink', x, y - .05, z + .86, .05, 'red')


def bench(x, tier, w=3.1, y=3.4):
    """A slab of oak that has been hit a great deal, and two lamps pulled down over it."""
    box(x, y, .9, w, 1.05, .16, mat('#b67c46', .55, wear=.9 if tier == 1 else .4), .04); n = 3; cw = w - .5
    if tier == 1: [barrel(x + s * (w / 2 - .5), y, 0, .38, .9, 'rust') for s in (-1, 1)]
    else:
        for s in (-1, 1): box(x + s * (w / 2 - .16), y, 0, .2, .9, .9, mat('wood_dark', .6, wear=.5), .04)
        for i in range(n):
            for k in range(2): box(x - cw / 2 + cw * (i + .5) / n, y - .42, .14 + k * .38, cw / n - .05, .1, .34, mat(('red', 'amber', 'teal')[i], .4, wear=WEAR[tier], coat=.2), .03); box(x - cw / 2 + cw * (i + .5) / n, y - .49, .3 + k * .38, .2, .04, .05, 'chrome', .01)
    vice(x - w / 2 + .5, y - .28, 1.06, 'blue' if tier < 3 else 'red', 1.2); coil(x - .25, y - .15, 1.06, 1.1, tier, 'cream', lying=True); mug(x + .3, y - .3, 1.06, 'cream', 1.3)
    if tier == 3: robot(x + .68, y - .12, 1.06)
    ox = x + w / 2 - .42; box(ox, y, 1.06, .62, .36, .3, mat('red', .35, wear=WEAR[tier], coat=.4), .05); box(ox, y, 1.34, .66, .4, .08, mat('red', .35, coat=.4), .03); pipe([(ox - .2, y, 1.4), (ox - .2, y, 1.54), (ox + .2, y, 1.54), (ox + .2, y, 1.4)], .025, 'chrome', bend=.06)
    for s in (-1, 1):
        if tier > 1 or s < 0: bell_lamp(x + s * .8, y - .75, 1.72, '#ffd08a', (26, 30, 36)[tier - 1], ('steel_dark', '#c8402f', 'copper')[tier - 1], .36)


def build(bays, tier):
    look = dict(wall=('#8c9684', '#2f7556', '#d6ecd2')[tier - 1], dado=('#5d5348', '#7a4a30', '#2c8560')[tier - 1], trim=('#463f3a', '#4a2f26', '#4f2f22')[tier - 1], floor=('#7c7a74', '#b08a62', '#d0a878')[tier - 1], plan=('plates', 'boards', 'tiles')[tier - 1], ceil=('#5f625a', '#335a48', '#8fbf9e')[tier - 1], fill='#ffe2b4')
    W, t = shell(bays, look, tier, dado=1.15, beams=False, panels=tier < 3); tr = trim(tier)
    if tier == 3: best(W, ('#f4e4c0', '#2f8a62'))
    for x in (.14, 5.05, 14.0, 21.3, 30.5, W - .14): box(x, DEPTH - .16, 0, .28, .32, H, mat(look['trim'], .5, wear=WEAR[tier]), .05); box(x, DEPTH / 2, H - .24, .28, DEPTH, .24, mat(look['trim'], .5, wear=WEAR[tier]), .05)
    if tier > 1: cyl(W / 2, DEPTH - .2, 1.32, .06, W - .3, copper(tier), axis='x', bevel=0); cyl(W / 2, 3.9, 4.1, .1, W - .3, copper(tier), axis='x', bevel=0); [cyl(1.5 + i * 2.95, 3.9, 4.1, .14, .1, tr, axis='x') for i in range(13)]
    # left: copper
    rack(3.2, tier); winder(6.7, 11.2, tier); reels(15.75, tier)
    if tier > 1: plate('MIND YOUR SLEEVES', 15.75, DEPTH - .1, 3.3 if tier == 3 else 3.3, .2, 'cream')
    # right: the old machine and what comes out of it
    hoist(21.6, 33.6, 29.3, tier); digger(24.75, tier); bins(32.2, tier); bench(35.65, tier); pegboard(35.65, 2.0, 3.0, 1.1, tier)
    for x in (2.0, 8.95, 14.9, 19.2, 23.3, 29.6, 33.9) if tier > 1 else (4.4, 13.1, 23.3, 31.2):
        if tier == 1: bulb(x, 1.7, .62, 62)
        else: bell_lamp(x, 1.5, .55, '#ffd190', (0, 52, 60)[tier - 1], ('', '#c8402f', 'copper')[tier - 1], .46)
    wash((34, 46, 56)[tier - 1], '#fff0d8', 6, 1.2); light(8.95, .6, H - .3, (26, 34, 44)[tier - 1], '#ffd9a8', 2.6, size_y=.5, aim=(8.95, 2.6, 1.8)); light(25.5, .6, H - .3, (26, 34, 44)[tier - 1], '#ffe2b8', 2.6, size_y=.5, aim=(25.5, 2.6, 1.8))
    if tier == 3:
        bulbs(.4, 17.4, 1.0, H - .12, 17, .3, ('#ffd27a',)); bulbs(21.0, W - .4, 1.0, H - .12, 17, .3, ('#ffd27a',)); potplant(13.55, 3.5, 0, 1.3, 'brass'); potplant(20.95, 3.6, 0, 1.3, 'brass', seed=3); potplant(37.55, 2.7, 0, 1.0, 'brass', seed=5); cat(28.9, 1.8, 0, .9); big_clock(18.1, 3.05, .55)
    front(crate, W - .7, .3, 0, .5, 'wood'); front(coil, W - .7, .28, .5, 1.0, tier, 'red')
    A = [(2.9, 'tend', 1, 0), (6.6, 'work', 1, 0), (9.9, 'tend', 1, 1), (13.1, 'work', 1, 1), (23.9, 'tend', 1, 0), (26.9, 'hammer', 1, 1), (31.9, 'carry', 1, 0), (35.6, 'work', 1, 1),
         (8.2, 'read', 2, 0), (15.6, 'carry', 2, 1), (33.8, 'tend', 2, 1), (29.6, 'work', 2, 1), (4.7, 'carry', 3, 1), (11.5, 'tend', 3, 1), (22.2, 'read', 3, 0), (37.2, 'hammer', 3, 1)]
    for x, a, least, f in A:
        if tier >= least: post(x, a, flip=bool(f))
