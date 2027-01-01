"""station: one track, one platform, and a tunnel at either end that goes to somebody else's silo.

People keep to the glass on every level, so the platform is in front and the track
runs behind it, under the far wall. Whatever stands on the platform is built with
over(), because a train going past has to go past behind it: tools/art3d/extras.py
draws the train, and these things once more by themselves."""
from mathutils import Vector

import bpy

import kit
from props import *
from rooms.airlock import frame
from rooms.things import bundle, cat, globe_lamp, many, suitcase, wash

NIGHT = {1: '#4a6592', 2: '#36599f', 3: '#2d4d99'}       # the far wall
DADO = {1: '#3a4b68', 2: '#294480', 3: '#264284'}
IVORY = {1: '#b9b2a0', 2: '#ead9b4', 3: '#f8e6bd'}
WEAR = {1: .9, 2: .35, 3: .12}
EDGE = 2.28                             # where the platform ends
NEAR, FAR = 2.7, 3.62                   # the two rails
MOUTH = (3.13, .98, 2.3, 1.2)           # the tunnel: middle, half as wide, where it begins to bend, how much higher the crown is


def brass(tier): return mat('#8d7a58' if tier == 1 else 'brass', .3 if tier > 1 else .6, .5 if tier > 1 else .1, wear=.8 if tier == 1 else 0)


def over(make, *a, tag='over', **k):
    """Build something that stands between the train and the glass; 'before' is what hides the top of those again."""
    was = set(bpy.context.scene.objects); r = make(*a, **k)
    for o in set(bpy.context.scene.objects) - was:
        if o.type not in ('LIGHT', 'CAMERA'): o[tag] = True
    return r


# ------------------------------------------------------------- walls and track ---
def arch(d=0.0, n=26):
    """The tunnel mouth as (y, z), from the near foot over the top to the far one, d wider all round."""
    c, w, z, r = MOUTH; return [(c - w - d, 0)] + [(c - math.cos(a) * (w + d), z + math.sin(a) * (r + d)) for a in (math.pi * i / n for i in range(n + 1))] + [(c + w + d, 0)]


def side(s, W, tier, wall, trim):
    """An end wall with a hole in it, a ring of stone round the hole, and a few steps of tunnel."""
    x = W if s else 0.0; q = 1 if s else -1; T = .4
    def turned(o, at): o.rotation_euler.z = math.pi / 2; o.location = (at, 0, 0); return o
    pts = [(-.4, 0)] + [p for p in arch()] + [(DEPTH + .4, 0), (DEPTH + .4, H), (-.4, H)]; turned(slab(pts, 0, T, wall, 0), x + (T if s else 0))
    st = mat(IVORY[tier], .7, wear=WEAR[tier]); a, b = arch(.3), arch(.0); n = len(a) - 1
    for i in range(n):      # the near ones hide the train until it is through
        o = turned(slab([b[i], b[i + 1], a[i + 1], a[i]], 0, .2, st if i % 2 or tier == 1 else mat(mixc(IVORY[tier], '#c98a4a', .35), .7, wear=WEAR[tier]), .02), x - q * .02 + (.2 if not s else 0)); o['over'] = b[i + 1][0] < 2.6
    def make(bm):
        m = arch(.02); rows = [[bm.verts.new((x + q * d, y, z)) for y, z in m] for d in (.05, 1.2, 2.6, 6)]
        for u, v in zip(rows, rows[1:]):
            for i in range(len(m) - 1): bm.faces.new((u[i], u[i + 1], v[i + 1], v[i]))
        bm.faces.new(rows[-1])
    kit._add(kit._mesh('tunnel', make), mat('#3b3a4c', .9, wear=.7), smooth=False); box(x + q * 3, MOUTH[0], -.05, 6, 1.9, .06, mat('#2a2632', .95), 0)
    for d in (.55, 1.5): turned(frame(arch(.03), arch(-.09), 0, .12, mat('#5a586c', .8, wear=.6), .01), x + q * d)
    cyl(x + q * .95, MOUTH[0] + MOUTH[1] - .08, 1.9, .13, .08, glow('#ffc267', 7), axis='y'); light(x + q * .9, MOUTH[0], 1.9, 26, '#ffb964', .25, 'POINT'); mark('lamp', x + q * .3, MOUTH[0] + MOUTH[1] - .1, 1.9, .3, '#ffc267')
    # skirting and a rail up to the stones, on the side people stand
    y1 = MOUTH[0] - MOUTH[1] - .3; box(x - q * .02, y1 / 2 - .2, .1, .04, y1 + .4, 1.3, mat(DADO[tier], .3, coat=.4 if tier > 1 else 0, wear=WEAR[tier]), 0); [box(x - q * .05, y1 / 2, z, .1, y1, h, m, .02) for z, h, m in ((0, .2, trim), (1.35, .1, trim))]


def track(W, tier):
    """Two rails on a bed of stones, from hole to hole."""
    box(W / 2, (EDGE + DEPTH) / 2, 0, W, DEPTH - EDGE, .02, mat('#4a4450', .95, wear=.9, scale=5), 0); r = random.Random(3)
    many([(r.uniform(0, W), r.uniform(EDGE + .1, DEPTH - .1), .03, r.uniform(.06, .13), r.uniform(.06, .12), .06, r.uniform(0, 60), k % 3) for k in range(1500)], [mat('#6b6472', .95), mat('#575062', .95), mat('#857c86', .95)], .012, 1)
    many([(.35 + i * .7, (NEAR + FAR) / 2, .05, .24, FAR - NEAR + .5, .09, (i * 37 % 7 - 3) if tier == 1 else 0, 0) for i in range(int(W / .7) + 1)], [mat('#8f6240' if tier > 1 else '#6e5444', .85, wear=.8)], .015)
    st = mat('#dfe6ee' if tier > 1 else '#a5745a', .25 if tier > 1 else .7, .5 if tier > 1 else 0, wear=.7 if tier == 1 else 0)
    for y in (NEAR, FAR): box(W / 2, y, .08, W + 6, .07, .09, st, .012)


def platform(W, tier):
    """Pale stone, with a line at the edge that says no further."""
    a, b = mat({1: '#8c8680', 2: '#d8c9a8', 3: '#f0e0bb'}[tier], .55, wear=WEAR[tier], coat=.1 if tier == 3 else 0), mat({1: '#827b76', 2: '#b9ab96', 3: '#5f78b4'}[tier], .55, wear=WEAR[tier], coat=.1 if tier == 3 else 0); n = 48; d = EDGE - .3; w = W / n
    many([(w * (i + .5), -.3 + (d + .3) * (j + .5) / 4, .005, w - .03, (d + .3) / 4 - .03, .02, 0, (i + j) % 2) for i in range(n) for j in range(4)], [a, b], .005, 1)
    box(W / 2, EDGE - .15, 0, W, .3, .035, mat(IVORY[tier], .6, wear=WEAR[tier]), .01); many([(.3 + i * .6, EDGE - .17, .04, .54 if tier > 1 else (.5 if i * 7 % 5 else .2), .12, .012, 0, 0) for i in range(64)], [mat('#f2b632' if tier > 1 else '#b8965a', .6)], .003, 1)


def star(x, z, r, y, m):
    slab([(x + math.sin(i * math.pi / 4) * r * (1 if i % 2 == 0 else .3), z + math.cos(i * math.pi / 4) * r * (1 if i % 2 == 0 else .3)) for i in range(8)], y, .02, m, 0)


def heavens(W, tier):
    """The upper wall is a night sky, in brass."""
    m = glow('#ffd987', .75, dark='#a48b54') if tier == 3 else mat('#d9b978', .5); r = random.Random(11); y = DEPTH - .05
    for i in range({2: 26, 3: 64}[tier]): x = r.uniform(.6, W - .6); star(x, r.uniform(3.02, 4.2) if i % 3 else r.uniform(1.7, 3.0), r.choice((.05, .05, .07, .1)), y, m)
    if tier == 3:           # figures of our own: a kettle, a fish, a boot
        for x0, z0, k, P in ((3.55, 3.2, .62, ((0, 0), (1.3, 0), (1.5, .75), (1.9, 1.15), (1.35, 1.05), (.95, 1.45), (.45, 1.45), (.1, .95), (0, 0))), (22.0, 3.35, .75, ((0, .5), (.7, 1), (1.6, .8), (2.1, .45), (2.7, .95), (2.7, 0), (2.1, .45), (1.4, .05), (.6, .05), (0, .5))), (32.4, 3.2, .7, ((0, 1.5), (0, .1), (1.7, 0), (1.75, .5), (.85, .75), (.8, 1.5), (0, 1.5)))):
            Q = [(x0 + a * k, y - .01, z0 + b * k) for a, b in P]; [pipe([p, q], .012, glow('#ffd987', .5, dark='#8f7a4c')) for p, q in zip(Q, Q[1:])]; [star(p[0], p[2], .12, y - .03, m) for p in Q[:-1]]


def poster(x, kind, tier, z=1.62, w=1.25, h=1.0):
    """Somewhere worth going, painted by somebody who has been there once."""
    y = DEPTH - .05; f = brass(tier); box(x, y - .02, z, w + .14, .06, h + .14, f, .02); z += .07; y -= .07; X0, X1 = x - w / 2, x + w / 2
    c = lambda q: glow(q, .34 if tier > 1 else .2, dark=mixc(q, '#5a5a66', .5)); sl = lambda pts, q, d: slab([(X0 + a * w, z + b * h) for a, b in pts], y - d, .012, c(q), 0); hill = lambda f_, q, d: sl([(0, 0), (1, 0)] + [(1 - i / 20, f_(1 - i / 20)) for i in range(21)], q, d)
    if kind == 0:           # hills, and the sun going down
        sl(((0, 0), (1, 0), (1, 1), (0, 1)), '#ffb56b', .0); cyl(x + .18, y - .012, z + .52 * h, .23, .01, c('#fff0b0'), axis='y', bevel=0); hill(lambda t: .42 + .16 * math.sin(t * 5), '#d9664a', .024); hill(lambda t: .24 + .1 * math.sin(t * 6 + 2), '#7c3550', .036)
    elif kind == 1:         # a lake with a boat
        sl(((0, 0), (1, 0), (1, 1), (0, 1)), '#a8e0ee', .0); hill(lambda t: .46 + .22 * abs(math.sin(t * 5 + .6)), '#4f8f86', .012); sl(((0, 0), (1, 0), (1, .42), (0, .42)), '#2a7fb0', .024); sl(((.3, .24), (.68, .24), (.6, .13), (.36, .13)), '#c4412f', .036); sl(((.47, .28), (.47, .86), (.7, .3)), '#fff6e0', .036); sl(((.44, .28), (.44, .7), (.3, .3)), '#ffd98c', .036)
    else:                   # a tower under the moon
        sl(((0, 0), (1, 0), (1, 1), (0, 1)), '#3f3a7c', .0); cyl(x - .27, y - .012, z + .72 * h, .16, .01, c('#ffeeb8'), axis='y', bevel=0); hill(lambda t: .2 + .08 * math.sin(t * 7), '#23234f', .024); sl(((.55, .1), (.78, .1), (.74, .74), (.59, .74)), '#e8d3a8', .036); sl(((.55, .74), (.78, .74), (.665, .92)), '#c4412f', .036); sl(((.63, .52), (.7, .52), (.7, .62), (.63, .62)), '#ffb83a', .046)


def far_wall(W, tier):
    """Tiles below, night above, and between them what there is to look at while waiting."""
    y = DEPTH; b = brass(tier); n = int(W / .48); r = random.Random(5); gone = lambda i, j: tier == 1 and math.sin(i * .35) + r.random() * 1.6 > 1.35
    many([(W * (i + .5 * (j % 2) + .25) / n, y - .06, .2 + j * .235 + .11, W / n - .025, .05, .21, 0, (i * 5 + j * 3) % 7 == 0) for i in range(n) for j in range(5) if not gone(i, j)], [mat(DADO[tier], .22 if tier > 1 else .6, coat=.6 if tier > 1 else 0, wear=WEAR[tier] * .5), mat(mixc(DADO[tier], '#5f83c8', .35), .22 if tier > 1 else .6, coat=.6 if tier > 1 else 0)], .012, 2)
    box(W / 2, y - .06, 1.38, W, .1, .1, b, .02)
    if tier > 1:
        many([(.24 + i * .32, y - .06, 1.32, .15, .05, .06, 0, 0) for i in range(120)], [mat(IVORY[tier], .4)], .01); box(W / 2, y - .05, 2.92, W, .08, .06, b, .02); heavens(W, tier)
    P = ((6.0, 0), (14.45, 1), (25.4, 2), (32.9, 0)) if tier == 3 else ((6.0, 0), (25.4, 2), (32.9, 1)) if tier == 2 else ((25.4, 2),)
    for x, k in P: poster(x, k, tier)


# ------------------------------------------------------ what stands on the platform ---
def column(x, tier, y=2.12):
    """Iron, with a bracket to either side."""
    m = mat({1: '#5a606c', 2: '#e8dcc0', 3: '#fff0cf'}[tier], .45, wear=WEAR[tier], coat=.2); b = brass(tier)
    if tier == 1: box(x, y, 0, .3, .26, H, mat('#7d6248', .8, wear=.9), .03); [pipe([(x + s * .1, y, 3.3), (x + s * .75, y, H - .02)], .07, mat('#6d5540', .85, wear=.8)) for s in (-1, 1)]; return
    cyl(x, y, 0, .24, .3, m); cyl(x, y, .28, .19, .06, b); cyl(x, y, .3, .115, 3.4, m, r2=.095); cyl(x, y, 3.0, .15, .06, b); cyl(x, y, 3.62, .15, .14, m, r2=.24); box(x, y, 3.76, .5, .4, .1, b, .03); box(x, y, 3.84, .34, .3, H - 3.84, m, .03)
    for s in (-1, 1):
        pipe([(x + s * .1, y, 3.12), (x + s * .3, y, 3.7), (x + s * .85, y, 4.26)], .045, b, .5)
        if tier == 3: ring(x + s * .34, y, 4.0, .17, .03, b)


def beam(W, tier, y=2.12):
    """Along the top of the columns."""
    if tier > 1: box(W / 2, y, 4.24, W, .26, .16, mat(DADO[tier], .4, coat=.3), .02); box(W / 2, y - .1, 4.2, W, .1, .05, brass(tier), .01)


def seat(x, tier, y=1.72, w=2.3):
    """Somewhere to wait. The seat is 0.5 high."""
    if tier == 1:
        box(x, y, .42, w, .5, .08, mat('#94704e', .8, wear=.9), .02); [box(x + s * .8, y, 0, .5, .42, .42, mat('#a07d58', .8, wear=.8), .02) for s in (-1, 1)]; [box(x + s * .8, y - .215, .12, .52, .02, .06, 'wood_dark', .005) for s in (-1, 1)]; return
    m = mat('#a4552f' if tier == 2 else '#b6432f', .35, wear=WEAR[tier] * .6, coat=.4); b = brass(tier)
    for k in range(4): box(x, y - .2 + k * .135, .45, w, .12, .05, m, .015)
    for k in range(3): box(x, y + .28 + k * .025, .62 + k * .17, w, .05, .14, m, .015)
    for s in (-1, 1): X = x + s * (w / 2 - .12); pipe([(X, y - .24, 0), (X, y - .2, .44), (X, y + .24, .44), (X, y + .36, 1.12)], .035, b, .1); pipe([(X, y + .2, .44), (X, y + .3, 0)], .035, b); pipe([(X, y - .22, .46), (X, y - .26, .78), (X, y + .3, .8)], .03, b, .1)


def tickets(x, tier, y=2.02):
    """The office is one window wide. At first it is a crate and a board."""
    if tier == 1:
        box(x, y, 0, 1.9, .5, .95, mat('#9a7550', .85, wear=.9), .03); [box(x, y - .26, .14 + k * .27, 1.9, .03, .03, 'wood_dark', .005) for k in range(3)]; box(x, y, .95, 2.1, .6, .06, mat('#ab8660', .8, wear=.8), .02)
        for s in (-1, 1): box(x + s * .95, y + .1, 0, .09, .09, 3.0, mat('#7d6248', .85, wear=.9), .01)
        box(x, y + .06, 2.58, 2.15, .06, .5, mat('#c9b48a', .8, wear=.7), .02, tilt=-2); text('TICKETS', x, y + .01, 2.71, .36, '#33425c', .01); box(x - .5, y, 1.01, .5, .3, .03, 'paper', .005); cyl(x + .55, y, 1.01, .07, .16, 'red'); return
    w = 3.0; m = mat('#8e3b2c' if tier == 2 else '#a5392b', .4, wear=WEAR[tier] * .7, coat=.4); c = mat(IVORY[tier], .45, wear=WEAR[tier] * .5); b = brass(tier); d = .5; g = y - d / 2
    box(x, y, 0, w + .1, d + .1, .16, 'wood_dark', .03); box(x, y, .14, w, d, .98, m, .03); [box(x + (k - 1.5) * .72, g - .01, .3, .56, .03, .62, mat(mixc('#a5392b', '#2a1a20', .25), .4, coat=.3), .02) for k in range(4)]
    box(x, y + .16, 1.12, w, .12, 1.3, mat('#4a2a24', .8), .0); box(x, y + .08, 1.14, w - .3, .02, 1.24, glow('#f0b265', .8 if tier == 3 else .65, dark='#4d4236'), 0); [box(x + k * .42, y + .06, 2.0, .3, .05, .22, mat(q, .6), .01) for k, q in ((-.6, '#a5392b'), (0, '#2f7a78'), (.6, '#a5392b'))]
    for s in (-1, 1): box(x + s * (w / 2 - .09), y, 1.1, .18, d, 1.36, c, .02)
    for s in (-1, 1): box(x + s * .62, g + .06, 1.1, .1, .1, 1.36, c, .02)
    # what is inside: racks of tickets left and right, somebody's cup and a stamp in the middle
    for s in (-1, 1): many([(x + s * 1.0 + (i - 2) * .115, y - .02, 1.3 + j * .24, .085, .05, .16, 0, (i + j + (s > 0)) % 4) for i in range(5) for j in range(4)], [mat(q, .7) for q in ('cream', 'pink', 'mint', 'amber')], .005)
    pipe([(x - .5, g + .08, 1.62), (x + .5, g + .08, 1.62)], .018, b); [pipe([(x - .4 + k * .2, g + .08, 1.2), (x - .4 + k * .2, g + .08, 1.62)], .014, b) for k in range(5)]
    box(x, y - .06, 1.1, w + .12, d + .22, .08, mat('#c98a4c', .35, coat=.4), .03); cyl(x + .3, g - .02, 1.18, .055, .11, 'cream'); dome(x - .3, g - .04, 1.18, .08, b, .7); ball(x - .3, g - .04, 1.25, .02, b)
    # the roof and the board
    box(x, y, 2.44, w + .24, d + .2, .1, b, .03); o = slab([(x - w / 2 - .05, 2.54), (x + w / 2 + .05, 2.54), (x + w / 2 - .05, 3.0), (x - w / 2 + .05, 3.0)], g, d - .1, mat(DADO[tier], .35, coat=.4), .02); text('TICKETS', x, g - .02, 2.63, .36, '#ffe3a0' if tier == 2 else glow('#ffdf98', 1.1, dark='#b89c60'), .015)
    if tier == 3: slab([(x - .7, 3.0), (x + .7, 3.0)] + [(x + .7 * math.cos(a), 3.0 + .38 * math.sin(a)) for a in (math.pi * i / 16 for i in range(1, 16))], g + .06, .3, m, .02); star(x, 3.17, .15, g + .04, b)
    light(x, g - .45, 2.3, 16, '#ffd795', .8, aim=(x, y - .4, .8)); mark('lamp', x, g, 1.85, .7, '#ffd795')


def signal(x, tier, y=2.1, go=True, flip=False):
    """Red over green on a post, and a little hood over each."""
    m = mat('#262b3c', .4, wear=WEAR[tier] * .6, coat=.3); z = 2.35; cyl(x, y, 0, .15, .16, m); cyl(x, y, .1, .055, z, mat(IVORY[tier], .5, wear=WEAR[tier])); [cyl(x, y, .5 + k * .5, .058, .18, mat('#c2412f', .5, wear=WEAR[tier])) for k in range(4 if tier > 1 else 2)]
    box(x, y, z, .46, .3, .98, m, .1); on, off = ('#5cf08a', '#5c2420') if go else ('#ff5a45', '#1f4a34')
    for k, c in ((.72, off if go else on), (.28, on if go else off)):
        lit = c == on; cyl(x, y - .17, z + k, .165, .05, 'ink', axis='y'); cyl(x, y - .2, z + k, .135, .04, glow(c, 4 if lit else .15), axis='y'); pipe([(x - .17, y - .24, z + k + .06), (x, y - .27, z + k + .21), (x + .17, y - .24, z + k + .06)], .03, m, .3)
        if lit: mark('blink' if tier == 1 else 'lamp', x, y - .2, z + k, .2, c); light(x, y - .5, z + k, 4, c, .15, 'POINT')
    ball(x, y, z + 1.02, .07, brass(tier))


def clock(x, tier, y=2.05, z=3.28):
    """Hung over the platform so that nobody has an excuse."""
    b = brass(tier); r = {1: .4, 2: .5, 3: .58}[tier]; z = 3.45 if tier == 1 else z; pipe([(x, y, H), (x, y, z + r)], .04, b); cyl(x, y, z, r, .28, b, axis='y', bevel=.05); f = y - .16; cyl(x, f, z, r * .86, .05, glow('#fff0cc', .85 if tier > 1 else .35, dark='#8f8878'), axis='y', bevel=0)
    for k in range(12): a = k * math.pi / 6; box(x + math.sin(a) * r * .7, f - .035, z + math.cos(a) * r * .7 - .04, .035 if k % 3 else .055, .015, .08, 'ink', 0)
    pipe([(x, f - .05, z), (x - r * .32, f - .05, z + r * .22)], .028, 'ink'); pipe([(x, f - .055, z), (x + r * .1, f - .055, z + r * .62)], .02, 'ink'); cyl(x, f - .065, z, .05, .03, 'red', axis='y')
    if tier == 3: [pipe([(x + s * r * .8, y, z + r * .75), (x + s * .75, y, z + 1.0), (x + s * .3, y, H)], .025, b, .3) for s in (-1, 1)]
    mark('lamp', x, y - .2, z, r, '#fff0cc')


def board(x, tier, y=2.05, z=3.3):
    """What comes next. There is only the one."""
    b = brass(tier); w = 2.9; [pipe([(x + s * 1.1, y, H), (x + s * 1.1, y, z + .4)], .025, b) for s in (-1, 1)]; box(x, y, z - .28, w, .2, .8, b, .05); box(x, y - .1, z - .21, w - .14, .03, .66, 'ink', .01)
    text('NEXT TRAIN', x, y - .125, z + .12, .25, glow('#ffd27a', 1.2, dark='#6b5a34'), .005); text('SOON', x, y - .125, z - .15, .25, glow('#8ff0a8', 1.2, dark='#345a40'), .005); mark('screen', x, y - .12, z + .1, .5, '#ffd27a')


def trolley(x, tier, y=1.78):
    """Everybody brings too much."""
    b = brass(tier) if tier > 1 else mat('steel_dark', .5); w = 1.9; box(x, y, .3, w, .75, .08, mat('#a5392b' if tier > 1 else '#80624a', .5, wear=WEAR[tier]), .02)
    for s in (-1, 1): [(cyl(x + s * .68, y + e * .34, .17, .16, .07, 'rubber', axis='y'), cyl(x + s * .68, y + e * .34 - .04, .17, .07, .03, b, axis='y')) for e in (-1, 1)]
    if tier > 1: pipe([(x - .92, y - .3, .36), (x - .92, y - .3, 1.75), (x + .92, y - .3, 1.75), (x + .92, y - .3, .36)], .035, b, .5); pipe([(x - .92, y + .3, .36), (x - .92, y + .3, 1.75), (x + .92, y + .3, 1.75), (x + .92, y + .3, .36)], .035, b, .5)
    suitcase(x - .38, y, .38, 1.0, .52, 'leather', 0, 'cream'); suitcase(x + .5, y, .38, .7, .72, '#2f7a78', 0, 'amber')
    if tier > 1: suitcase(x - .4, y, .91, .85, .4, '#d59a3a', 0, 'cream'); cyl(x + .5, y, 1.11, .26, .26, mat('#e08a94', .6), bevel=.03); cyl(x + .5, y, 1.3, .275, .07, mat('#c96a78', .6))
    if tier == 3: bundle(x - .4, y, 1.33, .85, '#4f8f86')
    if tier == 1: bundle(x - .35, y, .92, .9, '#8a5a6c')


def flowers(x, tier, y=2.0):
    """A tub of something red, because it is a platform and there has to be one."""
    cyl(x, y, 0, .34, .42, mat(DADO[tier], .4, coat=.4), r2=.42); ring(x, y, .42, .42, .035, brass(tier), axis='z'); cyl(x, y, .38, .39, .04, 'soil'); r = random.Random(int(x * 7))
    for i in range(15): a = i * 2.4; q = .1 + .3 * r.random(); ball(x + math.cos(a) * q, y + math.sin(a) * q * .8, .56 + .2 * r.random(), .15, mat(('leaf', 'green', 'moss')[i % 3], .6))
    for i in range(13): a = i * 2.4 + .5; q = .1 + .32 * r.random(); ball(x + math.cos(a) * q, y - .08 + math.sin(a) * q * .7, .74 + .16 * r.random(), .085, mat(('#e2402f', '#ff6a4f', '#fff0dc')[i % 3], .5))


def tea(x, tier, y=1.85):
    """An urn on two wheels. Free to anybody who has come a long way."""
    b = brass(3); m = mat('#2f8f86', .4, coat=.4); box(x, y, .34, 1.5, .7, .72, m, .05); box(x, y - .36, .44, 1.2, .02, .5, mat(IVORY[3], .5), .01); text('TEA', x, y - .375, .56, .3, '#a5392b', .006); box(x, y, 1.06, 1.66, .82, .07, mat('#c98a4c', .35, coat=.4), .02)
    ring(x - .4, y - .38, .28, .25, .035, b); cyl(x - .4, y - .38, .28, .06, .08, b, axis='y'); [pipe([(x - .4 - math.cos(a) * .24, y - .38, .28 - math.sin(a) * .24), (x - .4 + math.cos(a) * .24, y - .38, .28 + math.sin(a) * .24)], .015, b) for a in (0, math.pi / 3, 2 * math.pi / 3)]; box(x + .55, y - .25, 0, .08, .08, .36, 'wood_dark', .01)
    cyl(x - .35, y, 1.13, .22, .5, b, r2=.24); dome(x - .35, y, 1.63, .24, b, .6); ball(x - .35, y, 1.82, .05, 'ink'); pipe([(x - .35, y - .22, 1.27), (x - .35, y - .36, 1.27), (x - .35, y - .36, 1.2)], .025, b, .04); mark('steam', x - .35, y, 1.88, .1)
    for i in range(4): cyl(x + .1 + (i % 2) * .22, y - .1 + (i // 2) * .2, 1.13, .07, .1, 'white', r2=.085)
    for i in range(5): ball(x + .62, y - .16 + i * .08, 1.18 + (i % 2) * .05, .08, mat('#e0a050', .6))
    for s in (-1, 1): cyl(x + s * .74, y + .3, 1.1, .03, 1.15, b)
    box(x, y + .02, 2.2, 1.8, .95, .05, mat(IVORY[3], .6), .02); many([(x - .78 + i * .26, y - .46, 2.13, .26, .03, .2, 0, i % 2) for i in range(7)], [mat('#c2412f', .6), mat('#fff3dc', .6)], .01)


# ------------------------------------------------------------------- the level ---
def build(bays, tier):
    look = dict(wall=NIGHT[tier], dado=DADO[tier], trim='#4b4a58' if tier == 1 else '#8a5a34', floor='#6f6a6c', plan='', ceil={1: '#5d6472', 2: '#3b5288', 3: '#2c4684'}[tier], fill='#fff0dc'); W, _ = shell(bays, look, tier, dado=0, panels=False, beams=False, doors=False)
    for o in list(bpy.context.scene.objects):       # the end walls are made again, with a tunnel in each
        if o.type == 'MESH' and (o.location.x < 0 or o.location.x > W): bpy.data.objects.remove(o)
    wall = mat(NIGHT[tier], .7, wear=WEAR[tier]); trim = brass(tier) if tier > 1 else mat('#4b4a58', .8, wear=.8); [side(s, W, tier, wall, trim) for s in (0, 1)]
    track(W, tier); platform(W, tier); far_wall(W, tier); wash({1: 18, 2: 20, 3: 24}[tier], '#cfdcff' if tier > 1 else '#e6dccb')
    if tier == 3: over(best, W, None, tag='before')
    # on the platform, from the left
    over(beam, W, tier); [over(column, x, tier) for x in ((7.75, 13.45, 24.55, 30.35) if tier > 1 else (7.75, 24.55, 30.35))]
    over(signal, 2.0, tier, go=False); over(signal, 36.4, tier, go=True); over(seat, 5.1, tier); over(seat, 27.45, tier); tier > 1 and over(seat, 33.1, tier)
    over(tickets, 10.6, tier); over(trolley, 15.95, tier); over(clock, 22.4, tier)
    if tier > 1: over(board, 27.45, tier)
    if tier == 1: over(crate, 33.2, 1.8, 0, .85); over(crate, 34.0, 1.9, 0, .7, rot=12); over(suitcase, 32.3, 1.75, 0, .8, .55, '#5f6f58')
    else: over(suitcase, 29.0, 1.75, 0, .8, .58, '#2f7a78'); over(suitcase, 3.55, 1.75, 0, .7, .5, '#d59a3a')
    if tier == 3: over(flowers, 8.55, 3); over(flowers, 31.2, 3); over(tea, 22.95, 3); over(cat, 34.75, 1.7, 0, .9)
    for x in (4.6, 10.6, 15.6, 22.4, 27.45, 33.6):
        if tier == 1: over(cord, x) if x not in (22.4,) else None
        elif x not in (22.4, 27.45, 10.6): over(globe_lamp, x, 1.7, .72, .25, 90, '#ffe2b0')
        light(x, 1.4, H - .3, {1: 44, 2: 42, 3: 46}[tier], '#ffe2b0', 1.2)
    for b in range(bays): light(b * BAY + 3.2, 1.0, H - .1, {1: 48, 2: 54, 3: 60}[tier], '#ffeeda', 3.4, size_y=1.0)
    # the clerk, whoever carries, whoever has the flag; and for a bigger crew the rest
    for x, a, f in ((12.35, 'read', 1), (17.2, 'carry', 0), (35.0, 'idle', 1), (8.7, 'work', 0), (24.35, 'work' if tier == 3 else 'read', 1), (30.0, 'carry', 1), (3.1, 'idle', 0), (28.9, 'read', 1))[:{1: 4, 2: 6, 3: 8}[tier]]: post(x, a, .75, flip=bool(f))
    for x, f in ((4.4, 0), (5.8, 1), (26.75, 0), (28.15, 1)) + (((32.4, 0), (33.8, 1)) if tier > 1 else ()): spot(x, 'sit', 1.45, flip=bool(f))
    for x, a, f in ((9.95, 'idle', 0), (13.35, 'talk', 0), (14.75, 'talk', 1), (21.7, 'idle', 0), (30.9, 'idle', 0)): spot(x, a, .55, flip=bool(f))


def cord(x, y=1.7):
    """A bulb on a wire."""
    z = H - .5; pipe([(x, y, H), (x, y, z + .2)], .02, 'rubber'); cyl(x, y, z + .08, .055, .15, 'brass'); ball(x, y, z, .13, glow('#ffdca0', 12), sz=1.15); mark('lamp', x, y, z, .3, '#ffdca0')
