"""orchard: rows of fruit trees under a painted sunrise, a cart, a ladder with somebody up it, and in the end a cider press and three beehives.

The trunks are white to the knee and the sky is pink, so that nobody takes it for
the Park. By night it is the same place to the last apple: see park.py."""
from mathutils import Vector, noise

import kit
from props import *
from rooms import park
from rooms.market import balls
from rooms.park import Green, cloud, dusk, lerp3, limb, lin, sheet, smooth, stars, vmat
from rooms.things import cat, many

GRASS = ('#4c8f34', '#86bd3e', '#c8e660')
LEAF = ('#33802f', '#6fb53a', '#cdea62')
FAR = ('#5d9a4a', '#8fc25a', '#cfe58a')
BLOOM = ('#e06f93', '#ffc9d6', '#ffffff')
WEAR = {1: .9, 2: .35, 3: .12}
SUN = 29.55                             # where it comes up


def ground(x, y): return smooth(1.35, 4.2, y) * (.5 + .1 * math.sin(x * .5 + 1) + .06 * math.sin(x * 1.13))


def path_edge(x): return 1.36 + .07 * math.sin(x * 1.1 + 2) + .05 * math.sin(x * 2.6)


# ------------------------------------------------------------- land and sky ---
def sky(W, tier):
    """Early morning, all day. At first on old sheets hung from a wire, each mixed by somebody else."""
    night = park.NIGHT; hi, mid, lo, wall = (lin(c) for c in (('#1c1b4c', '#3d2f6c', '#7a4a7c', '#4c4658') if night else ('#ec8ba6', '#fabcaa', '#ffefc6', '#a89a92'))); r = random.Random(7); n = 60; w = 1.92; tint = [r.uniform(-.13, .13) for _ in range(n)]; top = [r.uniform(3.72, 4.12) for _ in range(n)]
    def col(p):
        s = p.x + (p.y if p.x < 1 or p.x > W - 1 else 0) + 5; c = lo.lerp(mid, smooth(.8, 2.35, p.z)).lerp(hi, smooth(2.1, 4.3, p.z))
        d = math.hypot((p.x - SUN) * .8, (p.z - 1.75) * 1.15); c = c.lerp(lin('#fff6d2' if not night else '#8f7fb8'), .75 * smooth(4.2, .6, d))
        if tier == 3 and not night and p.y > DEPTH - .2:      # broad rays, no more than a shade lighter
            a = math.atan2(p.z - 1.75, p.x - SUN); c = c.lerp(lin('#fff3cf'), .3 * smooth(-.12, .12, math.sin(a * 22)) * smooth(13, 1, d))
        if tier == 1:
            k = int(s / w); u = s / w - k; sag = .13 * math.sin(math.pi * u); c = c.lerp(lin('#ffe9c9' if not night else '#6a5aa8'), max(0, tint[k])).lerp(lin('#c25f7c' if not night else '#141338'), max(0, -tint[k])); c = c * (.93 + .09 * math.sin(s * 9.5 + k)) * (1 - .35 * smooth(.03, .0, min(u, 1 - u))); c = (wall * (.8 + .25 * noise.noise(Vector((s * .8, p.z, 3))))).lerp(c, smooth(top[k] - sag + .02, top[k] - sag - .02, p.z))
        return c
    m = vmat({1: .2, 2: .4, 3: .44}[tier], .9); sheet(800, 90, lambda u, v: (u * W, DEPTH - .03, v * H), col, m)
    for s in (0, 1): sheet(90, 90, lambda u, v: (.03 if not s else W - .03, u * DEPTH if s else DEPTH - u * DEPTH, v * H), col, m)
    if tier > 1: sheet(60, 6, lambda u, v: (u * W, DEPTH - v * DEPTH, H - .02), lambda p: hi, m)
    else: pipe([(0, DEPTH - .06, 4.14), (W, DEPTH - .06, 4.14)], .018, 'steel_dark'); many([(w * i + .92 + d, DEPTH - .08, 4.05, .05, .04, .2, 0, 0) for i in range(20) for d in (-.55, .1, .75) if w * i + d < W - 1], [mat('wood', .6)], .01)
    if night: stars(W, tier)
    rising(tier)
    # hills, with more of the same on them
    q = lambda c, s=.3: glow(dusk(c, .76), s if tier > 1 else s * .55, dark=mixc(dusk(c), '#5a5a5a', .3))
    for k, (c, z, a) in enumerate((('#e8a6a0', 1.72, .3), ('#cdb56e', 1.42, .2), ('#93b851', 1.12, .14))):
        f = lambda u: z + a * math.sin(u * .42 + k * 2.3) + a * .5 * math.sin(u * 1.1 + k); d = .06 + k * .025; m = q(c)
        slab([(0, .2), (W, .2)] + [(W * i / 120, f(W * i / 120)) for i in range(120, -1, -1)], DEPTH - d, .02, m, 0)
        for s in (0, 1): o = slab([(0, .0), (DEPTH, .0)] + [(DEPTH * i / 20, f(W + DEPTH * (1 - i / 20) if s else -DEPTH * (1 - i / 20))) for i in range(20, -1, -1)], 0, .02, m, 0); o.rotation_euler.z = math.pi / 2; o.location = (W - d + .02 if s else d, 0, 0)
        if k == 1:              # rows of trees, going over the hill
            dots = [[], []]
            for i in range(66):
                x = .5 + i * (W - 1) / 65
                for j, t in enumerate((.02, -.2, -.42)): e = (x + j * .2, DEPTH - d - .012 - .004 * j, f(x) + t + .06, .115 + .02 * j); dots[(i + j) % 2].append(e)
            for e, c2 in zip(dots, (('#f7c3c6', '#f3a9b6') if tier == 1 else ('#8fae4e', '#7f9f45') if tier == 2 else ('#7f9f45', '#c9744a'))): flat(e, q(c2, .28))


def flat(items, m, n=12):
    """Lots of painted discs as one object."""
    def make(bm):
        for x, y, z, r in items: bm.faces.new([bm.verts.new((x + math.cos(a) * r, y, z + math.sin(a) * r)) for a in (-math.tau * i / n for i in range(n))])
    return kit._add(kit._mesh('flat', make), m, smooth=False)


def rising(tier):
    """The sun, half over the hill. By night the same disc is a moon."""
    y = DEPTH - .045; z = 2.0; R = {1: .95, 2: 1.15, 3: 1.3}[tier]; night = park.NIGHT; c = '#ffcf4e' if not night else '#f3ecd0'
    for q, k, s in ((1.42, .42, .5), (1.2, .7, .6)): cyl(SUN, y - .003 * k, z, R * q, .012, glow(mixc('#ffd9a0' if not night else '#51457f', c, k * .6 if not night else k * .25), s * (.8 if tier > 1 else .4), dark='#8a7a70'), axis='y', bevel=0)
    cyl(SUN, y - .008, z, R, .012, glow(c, {1: .55, 2: 1.0, 3: 1.25}[tier] if not night else 1.15, dark='#a08a5a'), axis='y', bevel=0)
    if night: flat([(SUN + a, y - .02, z + b, q) for a, b, q in ((-.45, .3, .2), (.3, .55, .13), (.1, .1, .1), (.55, .05, .16), (-.2, .75, .1))], glow('#d8cfae', .9, dark='#8a8268'), 24)
    light(SUN, 2.9, 2.5, (26, 44, 48)[tier - 1] if not night else 26, '#ffd08a' if not night else '#cfd6ff', 1.6, aim=(SUN, .3, .5)); mark('lamp', SUN, y, z, R, c if not night else '#dfe6ff')


def turf(W, tier, G):
    """Grass in rows, lighter where somebody has mown, and a path of pressed earth along the front."""
    g = [lin(c) for c in GRASS]; earth, earth2 = lin('#c98f6a'), lin('#a86d4e'); bare = {1: .16, 2: -.4, 3: -9}[tier]
    patchy = lambda x, y: noise.noise(Vector((x * .5, y * .9, 14))) < bare - .28
    def col(p):
        n = noise.noise(Vector((p.x * 1.1, p.y * 1.4, 0))); c = lerp3(g, .34 + .2 * n + (.14 if math.sin(p.x * 1.848 + .6) > 0 and tier > 1 else 0) + .1 * p.y / 4); c = c.lerp(earth2, .8) if patchy(p.x, p.y) else c
        return earth.lerp(earth2, .5 + n * .8).lerp(c, smooth(path_edge(p.x) - .07, path_edge(p.x) + .03, p.y))
    sheet(420, 40, lambda u, v: (u * W, v * DEPTH, ground(u * W, v * DEPTH) + .012), col, vmat(0, .9)); r = G.r
    for i in range({1: 4200, 2: 8500, 3: 10500}[tier]):
        x = r.uniform(0, W); y = 1.28 + 2.8 * r.random() ** 1.25
        if y < path_edge(x) - .02 or patchy(x, y): continue
        n = noise.noise(Vector((x * 1.1, y * 1.4, 0))); G.blade(x, y, ground(x, y), r.uniform(.08, .17) * (.8 + .5 * max(0, n)), .022, r.uniform(-.08, .08), lerp3(g, .4 + .2 * n), lerp3(g, .6 + .3 * n + r.uniform(-.15, .3)))
    for i in range(50): x = r.uniform(.3, W - .3); y = r.uniform(.1, 1.2); ball(x, y, .015, r.uniform(.03, .055), mat(r.choice(('#d9a887', '#b98468', '#e9c4a4')), .9), sz=.35)
    pal = [lin(c) for c in BLOOM]
    for i in range({1: 260, 2: 170, 3: 90}[tier]):         # petals come down all day
        x, y = r.uniform(.5, W - .5), r.uniform(.25, 3.4); d = Vector((r.uniform(-1, 1), r.uniform(-1, 1), 0)).normalized(); G.leaf(Vector((x, y, ground(x, y) + (.02 if y < 1.3 else .1))), d, Vector((0, -.5, 1)).normalized(), .11, .05, pal[1], pal[2])


# ------------------------------------------------------------------- trees ---
FRUIT = {'apple': ('#df3327', '#f0603a'), 'pear': ('#e9b52c', '#d2cf4a'), 'peach': ('#f58a3c', '#ee6a5a'), 'plum': ('#8a3f8c', '#a5589c')}


def tree(x, tier, G, kind='apple', s=1.0, y=2.6, back=False):
    """Kept low and round so that all of it can be reached. White to the knee, against the beetles."""
    k = {1: .76, 2: .92, 3: 1.02}[tier] * s; r = random.Random(int(x * 31)); z = ground(x, y) - .06; bark = mat('#8a6248' if not back else '#94705a', .85, wear=.8, scale=1.6); t0 = .13 * k + .02; lean = r.uniform(-.1, .1); zc = {1: 2.5, 2: 2.72, 3: 2.84}[tier] if not back else {1: 2.2, 2: 2.4, 3: 2.5}[tier]
    limb([(x, y, z), (x + lean * .4, y, z + .7), (x + lean, y, zc - .55 * k), (x + lean * .6, y, zc + .3 * k)], t0, t0 * .5, bark); limb([(x, y, z - .03), (x + lean * .22, y, z + .3), (x + lean * .4, y, z + .62)], t0 + .018, t0 + .006, mat('#f3eee0', .9, wear=WEAR[tier] * .6))
    for a, h in ((-1, .42), (1, .3), (-.45, .75), (.55, .7)): limb([(x + lean * .8, y, zc - .75 * k), (x + lean + a * .42 * k, y - .08, zc - .3 * k), (x + lean + a * .85 * k, y - .05, zc + h * k * .8)], t0 * .55, .03, bark, 6)
    cx = x + lean; B = [(-.72, -.02, -.12, .5), (.72, .02, -.06, .5), (0, -.18, .02, .56), (-.4, -.08, .42, .5), (.42, -.06, .46, .5), (0, .1, .74, .46), (-.98, .1, .2, .36), (.98, .1, .24, .36)]
    if tier == 3: B += [(-.62, -.34, -.34, .34), (.5, -.36, -.36, .34), (1.1, 0, -.16, .3), (-1.12, .02, -.14, .3)]
    if tier == 1: B = B[:6]
    B = [(cx + a * k, y + b * k, zc + c * k, q * k * (1 if tier > 1 else .92)) for a, b, c, q in B]; B = [(a, b, min(c, H - .1 - q), q) for a, b, c, q in B]; n = 170 if back else 330
    if tier == 1: G.crown(B, ('#e58aa6', '#ffe3ea', '#ffffff'), n + 160, .17, .075, .2); G.crown([(a + r.uniform(-.2, .2), b - q * .5, c - q * .6, q * .42) for a, b, c, q in B[::2]], LEAF, n, .2, .07, core=False)
    else:
        G.crown(B, FAR if back else LEAF, n, .24, .085)
        P = [b for b in B if b[1] <= y + .1 * k]; m = {2: 7, 3: 3}[tier] if not back else {2: 4, 3: 2}[tier]          # still some blossom on it
        for i in range(m): a, b, c, q = P[(i * 3 + int(x)) % len(P)]; e = r.uniform(-1.1, 1.1); G.crown([(a + math.sin(e) * q * .7, b - q * .75, c + r.uniform(-.1, .7) * q, .17 * k)], BLOOM, 1300, .13, .065, .1, core=False)
        fr = [[], []]
        for i in range({2: 13, 3: 34}[tier] if not back else {2: 5, 3: 14}[tier]):
            a, b, c, q = P[i % len(P)]; d = Vector((r.gauss(0, .8), r.uniform(-1.3, -.5), r.uniform(-1.0, .45))).normalized(); p = Vector((a, b, c)) + d * q * 1.08; fr[i % 3 == 0].append((*p, r.uniform(.088, .112) * (1.12 if tier == 3 else 1), 1.25 if kind == 'pear' else .95))
        for e, c in zip(fr, FRUIT[kind]): e and balls(e, mat(c, .3, coat=.6))
    if tier == 1 and not back: box(x + .32, y - .1, z, .08, .08, 1.75, mat('#a87f55', .8, wear=.8), .02); pipe([(x + .32, y - .16, z + 1.35), (x + .05, y - .16, z + 1.38)], .022, '#d8c090')


# ------------------------------------------------------------- what is picked ---
def heap(x, y, z, w, d, kind, h=.22, seed=0, r0=.085):
    """A lot of one fruit, piled up."""
    r = random.Random(seed + 3); P = [[], []]
    for i in range(int(w * d * 95)): a, b = r.uniform(-.5, .5), r.uniform(-.5, .5); P[i % 3 == 0].append((x + a * w, y + b * d, z + h * max(0, 1 - (2 * a) ** 2) * max(0, 1 - (1.4 * b) ** 2) + r.uniform(-.03, .05), r.uniform(.85, 1.1) * r0, 1.2 if kind == 'pear' else .95))
    for e, c in zip(P, FRUIT[kind]): balls(e, mat(c, .32, coat=.55))


def bushel(x, y, kind='apple', z=None, s=1.0, full=True):
    """A round basket of split wood."""
    z = ground(x, y) if z is None else z; m = mat('#c8955a', .8, wear=.5); cyl(x, y, z, .25 * s, .38 * s, m, r2=.34 * s, bevel=.02)
    for k in (.06, .2, .36): o = ring(x, y, z + k * s, (.262 + .08 * k / .36) * s, .022 * s, mat('#a87440', .8, wear=.4), axis='z')
    for e in (-1, 1): ring(x + e * .35 * s, y, z + .4 * s, .08 * s, .018 * s, 'wood_dark', axis='y')
    if full: heap(x, y, z + .37 * s, .52 * s, .5 * s, kind, .15 * s, int(x * 9), .08)


def box_of(x, y, z, kind, w=.95, d=.6, h=.3, rot=0, full=True):
    """A slatted crate."""
    m = mat('#d0a066', .75, wear=.6); box(x, y, z, w, d, .05, m, .01, rot)
    for s in (-1, 1):
        for k in range(2): box(x, y + s * d / 2, z + .04 + k * .14, w, .035, .11, m, .01, rot)
        box(x + s * w / 2, y, z, .035, d, h, m, .01, rot)
    if full: heap(x, y, z + h - .08, w - .16, d - .14, kind, .12, int(x * 7 + z * 5), .08)


def ladder(x, y, tier):
    """Wide at the foot, narrow at the top, with one leg behind. z of the rung to stand on is 1.12."""
    m = mat('#d9a35c' if tier < 3 else '#e8b05e', .6, wear=WEAR[tier]); h = 3.0; z = ground(x, y + .2); y0, y1 = y - .05, y + .35
    for s in (-1, 1): pipe([(x + s * .48, y0, 0), (x + s * .16, y1, h)], .05, m)
    for k in range(8): t = (k + .75) / 8.2; cyl(x, y0 + (y1 - y0) * t, h * t, .036, (.96 - .64 * t), m, axis='x')
    pipe([(x + .1, y1, h - .1), (x + .75, y + 1.15, z)], .045, m)


def cart(x, tier, y=2.55):
    """Two big wheels and a week's picking."""
    c = {1: '#a9794c', 2: '#e9dcc0', 3: '#fff3dc'}[tier]; m = mat(c, .5, wear=WEAR[tier], coat=.2); rim = mat({1: '#8a6240', 2: '#d9583c', 3: '#e2512f'}[tier], .4, wear=WEAR[tier], coat=.3); w = 2.9; z = .82
    box(x, y, z, w, 1.1, .1, m, .02)
    for s in (-1, 1): [box(x, y + s * .56, z + .08 + k * .2, w + .1, .05, .17, m if k == 0 or tier == 1 else rim, .015) for k in range(2)]; o = box(x + s * (w / 2 + .02), y, z + .05, .05, 1.1, .42, m, .015)
    for s in (-1, 1): ring(x + .1, y + s * .7, .66, .6, .055, rim); cyl(x + .1, y + s * .7, .66, .13, .16, 'brass' if tier == 3 else 'steel_dark', axis='y'); [pipe([(x + .1 - math.cos(a) * .58, y + s * .7, .66 - math.sin(a) * .58), (x + .1 + math.cos(a) * .58, y + s * .7, .66 + math.sin(a) * .58)], .032, rim) for a in (k * math.pi / 5 for k in range(5))]
    for s in (-1, 1): pipe([(x - w / 2, y + s * .4, z + .05), (x - w / 2 - .8, y + s * .34, z + .12), (x - w / 2 - 1.15, y + s * .3, z + .3)], .045, m, .2)
    pipe([(x - w / 2 - 1.15, y - .3, z + .3), (x - w / 2 - 1.15, y + .3, z + .3)], .045, m); pipe([(x - w / 2 - .3, y, z), (x - w / 2 - .36, y, 0)], .045, m)
    if tier == 1: heap(x - .55, y, z + .16, 1.2, .8, 'apple', .12, 2); [bushel(x + .75, y, 'apple', z + .1, .95, False)]; return
    heap(x - .62, y, z + .32, 1.45, .95, 'apple', .34 if tier == 2 else .5, 2, .1); heap(x + .74, y, z + .32, 1.2, .95, 'pear', .28 if tier == 2 else .42, 5, .1); box(x + .1, y, z + .1, .05, 1.0, .5, m, .01)


def press(x, tier, y=2.95):
    """Two posts, a great wooden screw and a tub: first only a table to sort on, then a small press, then this."""
    wd = mat({1: '#8a6746', 2: '#9c6638', 3: '#a4642f'}[tier], .55, wear=WEAR[tier], coat=.15); ir = mat('steel_dark' if tier < 3 else 'brass', .3, .5)
    if tier == 1:
        for s in (-1, 1): cyl(x + s * .95, y, ground(x, y) - .1, .24, .72, mat('#8f7a5c', .8, wear=.9)); [ring(x + s * .95, y, ground(x, y) + k, .245, .02, 'steel_dark', axis='z') for k in (.08, .45)]
        z = ground(x, y) + .62; [box(x, y - .32 + k * .32, z, 2.7, .3, .07, wd, .015) for k in range(3)]; box_of(x - .7, y, z + .07, 'apple'); bushel(x + .75, y, 'apple', z + .07, .8, False); return
    k = 1 if tier == 3 else .86; z = ground(x, y) - .04; w = 1.12 * k; h = 3.3 * k
    box(x, y, z, 3.1 * k, 1.1, .26, wd, .04)
    for s in (-1, 1): box(x + s * w, y, z + .2, .3 * k, .42, h - .2, wd, .04)
    box(x, y, z + h - .1, 3.0 * k, .5, .42 * k, wd, .06); [cyl(x + s * w, y - .24, z + h + .1 * k, .08, .05, ir, axis='y') for s in (-1, 1)]
    cyl(x, y, z + 1.45 * k, .15 * k, h - 1.2 * k, mat('#e0ae6c', .6, wear=.2)); many([(x, y - .15 * k, z + 1.6 * k + j * .12, .3 * k, .03, .035, 14, 0) for j in range(int((h - 1.6 * k) / .12))], [mat('#a87440', .7)], .005)
    pipe([(x - 1.05 * k, y - .3, z + 2.02 * k), (x + 1.05 * k, y - .1, z + 2.02 * k)], .055, wd); [ball(x + s * 1.05 * k, y - .2 - s * .1, z + 2.02 * k, .09, ir) for s in (-1, 1)]; cyl(x, y, z + 1.9 * k, .25 * k, .24 * k, wd)
    # the tub: slats with juice between them, and the spout
    R = .74 * k; cyl(x, y, z + .26, R + .2, .14, wd, bevel=.03); cyl(x, y, z + .38, R - .06, .82 * k, mat('#d98a2c', .4, coat=.4)); n = 22; [box(x + math.cos(a) * R, y + math.sin(a) * R, z + .38, .15 * k, .06, .92 * k, mat('#dca05c' if i % 2 else '#cf924e', .6, wear=.3), .015, rot=math.degrees(a) + 90) for i, a in enumerate(math.tau * i / n for i in range(n))]
    for q in (.52, 1.12 * k): ring(x, y, z + q, R + .05, .035, ir, axis='z')
    cyl(x, y, z + 1.24 * k, R - .08, .16, wd, bevel=.03); heap(x, y, z + 1.36 * k, 1.0 * k, .9 * k, 'apple', .1, 4, .08)
    pipe([(x + R * .6, y - R * .75, z + .34), (x + R * .85, y - R * 1.05, z + .3)], .06, ir); j = liquid('#ffb02e', .9); pipe([(x + R * .87, y - R * 1.07, z + .28), (x + R * .92, y - R * 1.12, z - .02)], .035, j); mark('drip', x + R * .9, y - R * 1.1, z + .2, .1, '#ffb02e')
    q = x + R * .95; b = y - R * 1.2; cyl(q, b, 0, .26, .3, wd, r2=.3); cyl(q, b, .26, .27, .03, j)


def barrels(x, y, tier):
    """What becomes of the apples nobody would eat."""
    z = ground(x, y); wd = mat('#96602f', .55, wear=.3)
    for dx, dz in ((-.46, 0), (.46, 0), (0, .8)):
        for s, r0, r1 in ((-1, .36, .45), (1, .45, .36)): cyl(x + dx, y + s * .27, z + .45 + dz, r0, .54, wd, axis='y', r2=r1, bevel=.01)
        for k in (-.42, -.18, .18, .42): cyl(x + dx, y + k, z + .45 + dz, .46 - .16 * abs(k), .06, 'steel_dark', axis='y', bevel=.01)
        cyl(x + dx, y - .55, z + .45 + dz, .32, .04, mat('#d39a5c', .6, wear=.3), axis='y'); cyl(x + dx, y - .6, z + .3 + dz, .035, .12, 'brass', axis='y')


def skep(x, y, z, s=1.0, c='#f0b63e'):
    """A hive of plaited straw, with a door the size of a bee."""
    for i in range(8): t = i / 7.4; q = .46 * math.sqrt(max(.02, 1 - t ** 2.3)); ring(x, y, z + .07 + i * .098 * s, q * s, .062 * s, mat(c if i % 2 else mixc(c, '#c07a24', .3), .8, wear=.3), axis='z')
    ball(x, y, z + .32 * s, .43 * s, mat(mixc(c, '#c07a24', .3), .8), sz=1.05); cyl(x, y - .47 * s, z + .16 * s, .095 * s, .1, 'ink', axis='y', bevel=.01); ball(x, y, z + .84 * s, .07 * s, mat(c, .8))


def hives(x, y=2.75):
    """Three of them on a painted bench, and whoever is at home."""
    z = ground(x, y); m = mat('#eaf2e8', .45, wear=.15, coat=.3); box(x, y, z + .42, 3.0, .85, .1, m, .03); [box(x + s * 1.2, y + e * .3, z - .1, .12, .12, .54, m, .02) for s in (-1, 1) for e in (-1, 1)]
    for i, (dx, s, c) in enumerate(((-.98, .98, '#f2ba42'), (0, 1.12, '#f6c552'), (.98, .98, '#edb03a'))): skep(x + dx, y, z + .52, s, c)
    r = random.Random(6); w = glow('#fffaf0', .5)
    for i in range(13): bx, by, bz = x + r.uniform(-1.8, 1.9), y - r.uniform(.5, 1.0), z + r.uniform(.8, 2.4); ball(bx, by, bz, .05, mat('#ffcb2e', .5), sx=1.4); ball(bx + .012, by, bz, .052, 'ink', sx=.4); [ball(bx - .01 + e * .035, by, bz + .065, .038, w, sx=.6, sy=.4) for e in (-1, 1)]


# --------------------------------------------------------------- the rest of it ---
def fence(W, tier, y=3.92):
    """White pickets all along the back. Two wires before that."""
    if tier == 1:
        for i in range(16): x = 1.2 + i * 2.4; box(x, y, ground(x, y) - .1, .1, .1, .95, mat('#9a7a58', .85, wear=.9), .02, tilt=(-5, 4, 0)[i % 3])
        for h in (.42, .74): pipe([(.2 + i * 1.2, y - .06, ground(.2 + i * 1.2, y) + h - .05 * (i % 2)) for i in range(32)], .014, 'steel_dark', .05)
        return
    m = mat('#fff8ea', .55, wear=WEAR[tier] * .5); n = int(W / .27); many([(.2 + i * .27, y - .05, ground(.2 + i * .27, y) + .34, .15, .05, .82, 0, 0) for i in range(n)], [m], .02); many([(.2 + i * .27, y - .05, ground(.2 + i * .27, y) + .76, .105, .045, .105, 45, 0) for i in range(n)], [m], .01)
    for h in (.2, .54): pipe([(i * .8, y, ground(i * .8, y) + h) for i in range(49)], .035, m, .02)


def bench(x, tier, y=1.72):
    """A log sawn down the middle, then a proper seat. 0.5 high."""
    if tier == 1:
        o = cyl(x, y, .33, .3, 2.0, mat('#a0754c', .8, wear=.8), axis='x', bevel=.03); o.scale.x = .62; box(x, y, .44, 1.96, .5, .05, mat('#d6a873', .7, wear=.6), .02); [cyl(x + s * .7, y, 0, .16, .3, mat('#8a6242', .85, wear=.8)) for s in (-1, 1)]; return
    m = mat('#fff3dc' if tier == 3 else '#d9a566', .45, wear=WEAR[tier] * .6, coat=.25); [box(x, y - .17 + k * .17, .45, 2.1, .15, .055, m, .02) for k in range(3)]
    for s in (-1, 1): box(x + s * .85, y, 0, .1, .48, .46, m, .02); box(x + s * .85, y + .3, .1, .09, .07, 1.05, m, .02)
    for k in range(2): box(x, y + .27, .72 + k * .22, 2.1, .05, .15, m, .02)


def lamp(x, tier, y=1.75, drop=.5):
    """Over the path, for when the paint goes dark."""
    n = park.NIGHT; c = '#ffcf86' if n else '#ffe6bc'; z = H - drop
    if tier == 1: pipe([(x, y, H), (x, y, z + .2)], .022, 'rubber'); cyl(x, y, z + .1, .055, .15, 'brass'); ball(x, y, z, .13, glow(c, 13), sz=1.15); light(x, y, z - .15, 95 if n else 52, c, .5); mark('lamp', x, y, z, .3, c); return
    s = mat('#f7efe0' if tier == 2 else '#d9502f', .35, wear=.1, coat=.5); pipe([(x, y, H), (x, y, z + .26)], .025, 'rubber'); cyl(x, y, z, .4, .28, s, r2=.1); cyl(x, y, z + .27, .1, .1, 'brass'); ball(x, y, z + .02, .15, glow(c, 13)); light(x, y, z - .1, (120 if n else 42), c, .6); mark('lamp', x, y, z, .4, c)


def lantern(x, y, z, c='#ffb347', s=1.0):
    """A glass jar with a candle in it, hung in a tree."""
    pipe([(x, y, z + .5 * s), (x, y, z + .2 * s)], .012, 'steel_dark'); cyl(x, y, z - .14 * s, .12 * s, .3 * s, glow('#ffdf9a' if not park.NIGHT else c, 1.6 if not park.NIGHT else 4), bevel=.04); [cyl(x, y, z + d * s, .1 * s, .05 * s, 'brass', bevel=.01) for d in (.15, -.18)]; park.NIGHT and light(x, y - .35, z, 34, c, .3, 'POINT'); mark('lamp', x, y, z, .2 * s, c)


def bunch(G, x, y, c, n=5, seed=0):
    """A few flowers that came up by themselves."""
    r = random.Random(seed + int(x * 13)); g = [lin(q) for q in GRASS]; a, b = lin(c), lin(mixc(c, '#ffffff', .4)); F = Vector((0, -1, .2)).normalized()
    for i in range(n):
        px, py = x + r.uniform(-.35, .35), y + r.uniform(-.15, .15); z = ground(px, py); h = r.uniform(.2, .36); G.blade(px, py, z, h, .018, .02, g[0], g[1])
        for k in range(7): q = k * math.tau / 7; G.leaf(Vector((px, py - .04, z + h)), Vector((math.cos(q), 0, math.sin(q))), F, .12, .045, a, b)
        G.leaf(Vector((px - .035, py - .06, z + h)), Vector((1, 0, 0)), F, .08, .04, lin('#f0b030'), lin('#ffd24a'))


# ------------------------------------------------------------------- the level ---
FRONT = ((5.1, 'apple', 1.0), (8.3, 'pear', 1.0), (11.55, 'apple', 1.0), (23.1, 'apple', 1.0), (26.35, 'peach', .96), (33.15, 'apple', 1.0), (36.35, 'pear', .92))


def build(bays, tier, night=False):
    park.NIGHT = night
    look = dict(wall='#a89a92', dado='#c9705c', trim='#8f4a3e', floor='#7d5a42', plan='', ceil='#9c938c' if tier == 1 else '#f3a0a8', fill='#fff0dc'); W, _ = shell(bays, look, tier, dado=0, panels=False, beams=False); G = Green(tier)
    sky(W, tier); turf(W, tier, G); fence(W, tier)
    if tier > 1: [cloud(x, z, s, m=glow(dusk('#fff1ea', .62), .42, dark=dusk('#c9b8b8', .84))) for x, z, s in ((3.2, 3.45, .62), (14.9, 3.3, .7), (20.3, 3.55, .55), (24.6, 3.7, .5), (34.9, 3.55, .62))]
    # the back row first, then the front one between
    for x in (3.5, 6.75, 10.0, 13.2, 21.4, 24.75, 34.75) if tier > 1 else (6.75, 10.0, 24.75, 34.75): tree(x, tier, G, 'apple', .72, 3.6, True)
    for x, k, s in FRONT: tree(x, tier, G, k, s)
    press(14.75, tier); cart(29.6, tier); ladder(9.55, 2.0, tier); bench(6.65, tier); bench(24.75, tier)
    tier > 1 and bench(34.75, tier)
    if tier == 3: hives(2.35); barrels(16.95, 3.3, tier); cat(31.6, 1.8, ground(31.6, 1.8), 1.0)
    else: box_of(2.1, 2.6, ground(2.1, 2.6), 'apple', full=tier == 2); box_of(2.2, 2.6, ground(2.1, 2.6) + .3, 'apple', rot=6, full=False) if tier == 1 else (box_of(2.0, 2.6, ground(2.1, 2.6) + .3, 'apple', rot=-4), box_of(3.05, 2.8, ground(3.05, 2.8), 'pear'))
    for x, y, k, full in ((10.55, 1.7, 'pear', tier > 1), (12.6, 1.75, 'apple', True), (32.3, 1.72, 'apple', tier > 1), (22.0, 1.75, 'apple', True), (8.05, 1.68, 'pear', True), (27.0, 1.72, 'peach', True), (36.9, 1.7, 'pear', True))[:{1: 4, 2: 6, 3: 7}[tier]]: (tier < 3 or x != 32.3) and bushel(x, y, k, full=full, s=.95)
    if tier > 1:
        for i, (x, y) in enumerate(((1.0, 1.75), (4.2, 1.8), (13.1, 1.9), (17.6, 2.1), (19.6, 2.3), (20.9, 1.85), (28.0, 1.8), (20.2, 1.7), (37.7, 2.0), (18.6, 3.0), (16.2, 1.7))[:: 2 if tier == 2 else 1]): bunch(G, x, y, ('#fffaf0', '#f78fa8', '#ffd24a')[i % 3], 6)
    if tier == 3: [lantern(x, y, z) for x, y, z in ((4.0, 1.95, 2.2), (6.3, 1.95, 2.35), (12.7, 1.95, 2.25), (22.05, 1.95, 2.3), (24.3, 1.95, 2.35), (27.45, 1.95, 2.25), (31.95, 1.95, 2.3), (34.3, 1.95, 2.3))]
    if tier == 3: garland(W)
    G.done()
    for x in (1.6, 6.7, 13.3, 19.2, 24.7, 30.6, 36.9): lamp(x, tier)
    for b in range(bays): light(b * BAY + 3.2, 1.3, H - .1, *((16, '#a08fe0') if night else ({1: 58, 2: 62, 3: 58}[tier], '#fff2e2')), 3.4, size_y=1.0)
    front(bushel, .62, .24, 'apple', 0, .72, tier > 1); front(box_of, 37.65, .26, 0, 'apple' if tier < 3 else 'pear', .8, .42, .28, 0, tier > 1)
    # pickers, one of them up the ladder; carriers; and whoever sorts, presses and minds the bees
    P = ((9.55, 'tend', 0, 1.9, 1.12), (5.05, 'tend', 0, .8, 0), (13.3, 'work', 0, .9, 0), (22.8, 'tend', 1, .8, 0), (30.2, 'work', 1, .9, 0), (32.9, 'tend', 0, .8, 0), (11.6, 'carry', 0, .8, 0), (27.1, 'carry', 0, .8, 0),
         (2.3, 'work', 0, .8, 0), (36.4, 'tend', 1, .8, 0), (16.2, 'read', 1, .8, 0), (21.3, 'carry', 1, .8, 0), (3.7, 'read', 1, .8, 0), (28.6, 'work', 0, .9, 0), (12.45, 'tend', 1, .8, 0), (17.25, 'idle', 1, .8, 0))
    for x, a, f, y, z in P[:{1: 8, 2: 12, 3: 16}[tier]]: post(x, a, y, z, flip=bool(f))
    for x, f in ((6.0, 0), (7.3, 1), (24.1, 0), (25.4, 1)) + (((34.1, 0), (35.4, 1)) if tier > 1 else ()): spot(x, 'sit', 1.45, flip=bool(f))
    spot(31.55, 'idle', .7, flip=True)
