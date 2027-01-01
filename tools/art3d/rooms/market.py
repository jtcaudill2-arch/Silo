"""market: six stalls under red and yellow stripes: vegetables, pans, cloth, toys, mended things, and a wagon full of books."""
import bpy
from mathutils import Vector

import kit
from props import *
from rooms.cafeteria import awning, basket, bunting, loaf
from rooms.park import Green, lin, limb
from rooms.residences import books, drape, many, wireless

WEAR = {1: .9, 2: .3, 3: .12}
RED, GOLD = {1: '#b4593d', 2: '#d23c2c', 3: '#d8362a'}, {1: '#d2ab62', 2: '#f6c63c', 3: '#ffcb35'}


def balls(items, m, seg=16):
    """Lots of round things as one object: (x, y, z, r) and, if it is not round, how far to stretch it in z."""
    def make(bm):
        for x, y, z, r, *s in items:
            for v in bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)['verts']: v.co = Vector((v.co.x + x, v.co.y + y, v.co.z * (s[0] if s else 1) + z))
    return kit._add(kit._mesh('balls', make), m)


# ------------------------------------------------------------------ canvas ---
def patches(x, w, z, y, tier, seed=0):
    """Where the old canvas has been mended."""
    if tier > 1: return
    r = random.Random(seed + 5)
    for i in range(3): c = r.choice(('#8a9a8c', '#c9a27a', '#a5744f', '#d8c79c')); o = box(x + w * r.uniform(-.38, .38), y + .62, z + .28, .34, .025, .28, mat(c, .95, wear=.6), .01, tilt=r.uniform(-9, 9)); o.rotation_euler.x = -math.radians(66)


def striped(x, w, tier, y0=1.95, z0=2.8, z1=3.62, seed=0):
    """The plain sort of stall roof."""
    awning(x, w, y0, 3.95, z0, z1, (RED[tier], GOLD[tier]), WEAR[tier]); patches(x, w, z0, y0, tier, seed)
    for s in (-1, 1): cyl(x + s * (w / 2 - .06), y0 + .05, 0, .05, z0, mat('wood' if tier < 3 else '#8a3f2c', .5, wear=WEAR[tier]))
    if tier == 3: cyl(x, y0 - .02, z0 - .3, .012, w, 'brass', axis='x'); balls([(x - w / 2 + w * (i + .5) / round(w / .21), y0 - .03, z0 - .33, .035) for i in range(round(w / .21))], mat('brass', .3, .5))


def tent(x, w, d, tier, y=2.85, z0=2.82, z1=4.05, sides=4, flag='red'):
    """A pointed roof in wedges: four sided, or round when it has many."""
    n = 28 if sides > 4 else 0; cs = [mat(RED[tier], .85, wear=WEAR[tier]), mat(GOLD[tier], .85, wear=WEAR[tier])]; P = []
    if n: P = [Vector((x + math.cos(a) * w / 2, y + math.sin(a) * d / 2, z0)) for a in [math.tau * i / n for i in range(n)]]
    else:
        k = round(w / .44) // 2 * 2 + 1; kd = 3; c = [(x - w / 2, y - d / 2), (x + w / 2, y - d / 2), (x + w / 2, y + d / 2), (x - w / 2, y + d / 2)]
        for i, m in enumerate((k, kd, k, kd)): a, b = Vector(c[i]), Vector(c[(i + 1) % 4]); P += [Vector((*(a + (b - a) * j / m), z0)) for j in range(m)]
    top = Vector((x, y, z1)); N = len(P)
    def make(bm):
        for i in range(N):
            a, b = P[i], P[(i + 1) % N]; k = i % 2; rows = []
            for j in range(7):            # hollow a little, as canvas hangs
                t = j / 6; s = 1 - t; rows.append([p.lerp(top, t) + Vector((0, 0, -.26 * math.sin(math.pi * t) * (1 if n else .7))) for p in (a, b)] if j < 6 else [top.copy()])
            V = [[bm.verts.new(p) for p in r] for r in rows]
            for r, q in zip(V, V[1:]): bm.faces.new((r[0], r[1], *([q[1], q[0]] if len(q) > 1 else [q[0]]))).material_index = k
            h = [bm.verts.new(a), bm.verts.new(b)] + [bm.verts.new(b.lerp(a, j / 6) + Vector((0, 0, -.15 - .13 * math.sin(math.pi * j / 6)))) for j in range(7)]; bm.faces.new(h).material_index = k
    o = kit._add(kit._mesh('tent', make), cs[0]); o.data.materials.append(cs[1]); s = o.modifiers.new('t', 'SOLIDIFY'); s.thickness = .03
    pole = mat('wood' if tier < 3 else '#8a3f2c', .5, wear=WEAR[tier])
    if n: cyl(x, y, 0, .07, z1 + .05, pole)
    else: [cyl(x + s * (w / 2 - .06), y - d / 2 + .06, 0, .05, z0, pole) for s in (-1, 1)]
    ball(x, y, z1 + .05, .08, mat('brass', .3, .5)); slab([(x, z1 + .1), (x + .5, z1 + .2), (x, z1 + .32)], y, .02, flag, 0) if z1 < 4 else None


# ------------------------------------------------------------------- tables ---
def counter(x, w, tier, c='#c9763a', y=2.45, h=.92, d=.8):
    """Planks on barrels, then painted boards, then painted boards with a cloth and a gold line."""
    if tier == 1:
        for s in (-1, 1): crate(x + s * (w / 2 - .42), y, 0, .5, rot=s * 5); crate(x + s * (w / 2 - .4), y + .02, .5, .36, '#b98a52', rot=-s * 7)
        for k in range(3): box(x + .03 * k, y - .26 + k * .26, h - .06, w - .05 * k, .25, .07, mat('#b9824c', .7, wear=.9), .015)
        return h + .01
    n = round(w / .34); a = mat(c, .5, wear=WEAR[tier]); b = mat(mixc(c, 'cream', .28), .5, wear=WEAR[tier])
    box(x, y, 0, w, d, h - .08, a, .03); many([(x - w / 2 + (i + .5) * w / n, y - d / 2 - .02, h * .47, w / n - .025, .05, h * .82, 0, i % 2) for i in range(n)], [a, b], .015); box(x, y, h - .08, w + .14, d + .16, .09, mat('wood', .4, wear=.3, coat=.3), .03)
    if tier == 3: box(x, y - d / 2 - .06, h - .2, w + .04, .03, .07, mat('brass', .3, .5), .01); box(x, y - d / 2 - .06, .06, w + .04, .03, .05, mat('brass', .3, .5), .01)
    return h + .01


def tray(x, y, z, w, d, m='#c9995e', tip=14):
    """A shallow crate, tipped forward to show what is in it."""
    o = [box(x, y, z, w, d, .06, mat(m, .75, wear=.6), .015)] + [box(x, y + s * d / 2, z, w, .05, .2, mat(m, .75, wear=.6), .015) for s in (-1, 1)] + [box(x + s * w / 2, y, z, .05, d, .2, mat(m, .75, wear=.6), .015) for s in (-1, 1)]
    return o


def fill(G, x, y, z, w, d, kind, r):
    """A tray heaped with one thing."""
    tray(x, y, z, w, d); z += .14; at = lambda k: (x + r.uniform(-.5, .5) * (w - .22), y + r.uniform(-.45, .45) * (d - .16), z + k); hump = lambda p: .16 * (1 - (abs(p[0] - x) / w * 1.8) ** 2)
    P = [at(0) for _ in range(int(w * d * {'potato': 95, 'cabbage': 24, 'pumpkin': 15}.get(kind, 75)))]; P = [Vector((a, b, c + hump((a, b, c)) + r.uniform(-.02, .05))) for a, b, c in P]
    if kind in ('tomato', 'apple', 'orange', 'onion', 'potato', 'lemon', 'beet'):
        cs = dict(tomato=('#e0392a', '#ee5a34'), apple=('#d5322f', '#8fc23f'), orange=('#f08a28', '#f6a33a'), onion=('#e2b06a', '#cf8f4a'), potato=('#c99a62', '#b48550'), lemon=('#f7d33c', '#f3c02e'), beet=('#8d2c56', '#a33c66'))[kind]
        for k in (0, 1): balls([(*p, r.uniform(.082, .108), .9) for p in P[k::2]], mat(cs[k], .35, coat=.45))
        if kind in ('tomato', 'apple'): [G.leaf(p + Vector((0, -.03, .09)), Vector((math.cos(q), -.3, .25)).normalized(), Vector((0, -.5, 1)).normalized(), .07, .02, lin('#2f7a34'), lin('#58a83c')) for p in P[::2] for q in (0, 2.1, 4.2)]
    elif kind == 'carrot':
        for i in range(int(w / .095)): cx = x - w / 2 + .08 + i * .095; o = cyl(cx, y - .02, z + .1 + .05 * (i % 2), .05, d * .82, mat('#ef8030' if i % 3 else '#f59a45', .5), axis='y', r2=.012, bevel=.008, seg=12); o.rotation_euler.x = math.radians(82); [G.leaf(Vector((cx, y + d * .3, z + .2)), Vector((r.uniform(-.4, .4), .1, 1)).normalized(), Vector((0, -1, 0)), .26, .025, lin('#3f8f3c'), lin('#8fd04a')) for _ in range(4)]
    elif kind == 'corn':
        for i in range(int(w / .13)): cx = x - w / 2 + .1 + i * .13; o = cyl(cx, y - .03, z + .12 + .04 * (i % 2), .06, d * .7, mat('#f7cc3f', .45), axis='y', r2=.035, bevel=.015, seg=14); [G.leaf(Vector((cx + s * .03, y + d * .35, z + .14)), Vector((s * .35, -1, .1)).normalized(), Vector((s, 0, 1)).normalized(), .36, .05, lin('#6fae3c'), lin('#b9e070')) for s in (-1, 1)]
    elif kind == 'cabbage':
        for i in range(max(2, int(w / .3))):
            for j in range(2): cx, cy, cz = x - w / 2 + .17 + i * .3, y - d * .22 + j * d * .42, z + .1 + .07 * j; ball(cx, cy, cz, .15, mat('#8fcf5a' if (i + j) % 3 else '#a35f8f', .6)); [G.leaf(Vector((cx + math.cos(q) * .06, cy - .08, cz + math.sin(q) * .06)), Vector((math.cos(q), -.5, math.sin(q))).normalized(), Vector((math.cos(q) * .5, -1, math.sin(q) * .5)).normalized(), .17, .1, lin('#5fae44' if (i + j) % 3 else '#7d3f6b'), lin('#c6ea86' if (i + j) % 3 else '#d08ab8')) for q in (.3, 1.4, 2.5, 3.6, 4.7, 5.8)]
    elif kind == 'leek':
        for i in range(int(w / .1)): cx = x - w / 2 + .07 + i * .1; pipe([(cx, y - d * .35, z + .08), (cx, y + d * .3, z + .16)], .035, 'cream'); [G.leaf(Vector((cx, y + d * .2, z + .16)), Vector((r.uniform(-.5, .5), .4, 1)).normalized(), Vector((0, -1, .3)).normalized(), .4, .035, lin('#6fae5c'), lin('#2f7a4a')) for _ in range(3)]


def pumpkins(items):
    for x, y, z, r in items:
        def make(bm):
            for v in bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=14, radius=1)['verts']: q = r * (1 - .13 * (1 - abs(math.cos(math.atan2(v.co.y, v.co.x) * 5))) * (1 - v.co.z ** 4)); v.co = Vector((v.co.x * q + x, v.co.y * q + y, v.co.z * r * .78 + z + r * .76))
        kit._add(kit._mesh('pumpkin', make), mat('#ee8126', .4, wear=.3, coat=.3)); pipe([(x, y, z + r * 1.4), (x + .03, y, z + r * 1.65), (x + .1, y - .02, z + r * 1.78)], .045, 'moss')


def hung_scale(x, z=2.72, y=2.05):
    """A round dial with a pan on chains, for the shopkeeper's thumb."""
    cyl(x, y, z - .3, .2, .12, mat('red', .35, coat=.5), axis='y'); cyl(x, y - .07, z - .3, .165, .02, glow('#fff4da', .8), axis='y'); pipe([(x, y - .09, z - .3), (x + .08, y - .09, z - .2)], .012, 'ink'); pipe([(x, y, z - .1), (x, y, z + .1)], .015, 'steel')
    for s in (-1, 1): pipe([(x, y, z - .5), (x + s * .22, y, z - .82)], .01, 'steel')
    cyl(x, y, z - .9, .16, .09, mat('brass', .3, .5), r2=.25)


# ------------------------------------------------------------------- stalls ---
def greens(x, tier, G, w=4.3):
    """Whatever came up from the farm this morning, in steps."""
    r = random.Random(3); rows = ((2.15, .42, ('tomato', 'carrot', 'cabbage', 'lemon', 'beet')), (2.62, .8, ('orange', 'leek', 'apple', 'corn', 'potato')), (3.08, 1.18, ('cabbage', 'tomato', 'onion', 'orange', 'cabbage')))
    m = mat('#7f9a4a' if tier > 1 else '#a5774a', .6, wear=WEAR[tier])
    for y, z, kinds in rows[:2 if tier == 1 else 3]:
        box(x, y, 0, w - .1, .46, z, m, .03); n = 4 if tier == 1 else 5; q = (w - .16) / n
        for i in range(n):
            if tier == 1 and (i + int(y * 3)) % 4 == 1: tray(x - w / 2 + .08 + q * (i + .5), y, z, q - .07, .42); continue
            fill(G, x - w / 2 + .08 + q * (i + .5), y, z, q - .07, .42, kinds[i], r)
    if tier > 1: many([(x - w / 2 + .3 + i * .36, 1.91, .22, .3, .03, .34, 0, i % 2) for i in range(11)], [mat('#8fae52', .6), mat('#6f8a3e', .6)], .015)
    pumpkins([(x - w / 2 - .2, 2.0, 0, .3), (x + w / 2 + .15, 2.05, 0, .26)] + ([(x - w / 2 - .5, 2.35, 0, .24), (x + w / 2 + .55, 2.3, 0, .32)] if tier > 1 else []))
    hung_scale(x + .3 * w, 2.7)
    if tier > 1:            # garlic, chillies and onions on strings
        for i, (dx, c) in enumerate(((-.42, '#d5322f'), (-.33, '#f3ead4'), (.44, '#d5322f'))): px = x + dx * w; pipe([(px, 2.1, 2.75), (px, 2.1, 1.75)], .015, 'wood'); balls([(px + (.07 if k % 2 else -.07), 2.05, 1.8 + k * .085, .06, 1.5 if i != 1 else 1) for k in range(10)], mat(c, .4, coat=.4))


def pan(x, y, z, r, c, long=.36):
    """A frying pan on its hook, its face to us."""
    box(x, y, z + r, .055, .04, long, 'steel_dark', .015); cyl(x, y, z, r, .08, mat(c, .28, .45, wear=.15), axis='y'); cyl(x, y - .045, z, r * .82, .02, mat(mixc(c, '#2b1a24', .35), .3, .4), axis='y', bevel=0)


def kettle(x, y, z, c, s=1.0):
    m = mat(c, .25, coat=.7); ball(x, y, z + .2 * s, .24 * s, m, sz=.85); cyl(x, y, z, .17 * s, .06 * s, m); cyl(x, y, z + .37 * s, .11 * s, .04 * s, m); ball(x, y, z + .45 * s, .035 * s, 'ink'); pipe([(x + .17 * s, y, z + .16 * s), (x + .33 * s, y, z + .24 * s), (x + .38 * s, y, z + .38 * s)], .04 * s, m); pipe([(x - .18 * s, y, z + .32 * s), (x - .12 * s, y, z + .62 * s), (x + .12 * s, y, z + .62 * s), (x + .18 * s, y, z + .32 * s)], .025 * s, 'wood_dark', bend=.12)


def pot(x, y, z, r, h, c, lid=True):
    m = mat(c, .28, .3, wear=.15, coat=.4); cyl(x, y, z, r, h, m, bevel=.04); [ring(x + s * (r + .04), y, z + h * .72, .06, .022, 'steel_dark', axis='z') for s in (-1, 1)]
    if lid: dome(x, y, z + h, r * .98, m, .35); ball(x, y, z + h + r * .4, .045, 'wood_dark')


def pans(x, tier, w=3.3):
    """Hung up where they catch the light."""
    z = counter(x, w, tier, '#3f8a86'); n = 6 if tier == 1 else 9; cyl(x, 2.55, 2.66, .03, w - .2, 'steel', axis='x')
    for i in range(n):
        px = x - w / 2 + .32 + i * (w - .64) / (n - 1); c = ('copper', '#d23c2c', 'steel', 'copper', '#3f7fb8', 'copper', '#e9ddc4', 'copper', 'steel')[i % 9]; r = (.24, .17, .2, .15, .22, .18, .16, .23, .19)[i % 9]
        if tier == 1 and i == 2: continue
        pan(px, 2.5, 2.66 - .36 - r, r, c)
    for dx, r, h, c in ((-1.3, .27, .34, 'copper'), (-1.3, .2, .2, '#d23c2c'), (1.28, .24, .3, 'steel')): pot(x + dx, 2.4, z + (.34 if r == .2 else 0), r, h, c, r != .27)
    kettle(x + .55, 2.35, z, 'red' if tier > 1 else 'steel', 1.0); tier > 1 and kettle(x - .55, 2.35, z, '#3f8fb0', .85)
    cyl(x + .0, 2.35, z, .1, .24, mat('cream', .3)); [pipe([(x + d, 2.35, z + .15), (x + d * 2.4, 2.35, z + .58)], .016, 'chrome') or ball(x + d * 2.4, 2.35, z + .6, .05, 'chrome', sy=.5) for d in (-.05, 0, .05)]
    if tier > 1: pot(x - w / 2 - .22, 2.1, 0, .34, .52, 'copper', False); cyl(x + w / 2 + .2, 2.2, 0, .3, .12, mat('steel', .3, .4), r2=.36)


def cloths(x, tier, w=3.5):
    """Everything here was once a curtain."""
    cs = ('#c8402f', '#2f8fa0', '#f0b23a', '#7a4f9a', '#e9dcc0', '#4f9a56', '#e0708a'); z = counter(x, w, tier, '#8a4f7a'); n = 5 if tier == 1 else 7
    cyl(x, 3.3, 2.72, .03, w - .1, 'wood_dark', axis='x')
    for i in range(n):
        a = x - w / 2 + .1 + i * (w - .2) / n; c = mat(cs[i % 7] if tier > 1 else mixc(cs[i % 7], '#a5947c', .35), .92, wear=WEAR[tier]); drape(a, a + (w - .2) / n * .94, 3.25 - .1 * (i % 2), .95 + .2 * (i % 3), 2.72, c, folds=3, amp=.04)
        if i % 2 == 0 and tier > 1: many([(a + (w - .2) / n * .47, 3.17, 1.35 + .22 * k + .2 * (i % 3) * .3, (w - .2) / n * .9, .03, .05, 0, 0) for k in range(5)], [mat(mixc(cs[i % 7], 'cream', .6), .9)], 0)
    r = random.Random(2)                 # bolts lying on the counter, ends to us
    k = 0
    for row in range(1 if tier == 1 else 2):
        for i in range(int((w - .5) / .3) - row): c = cs[(k * 3 + 1) % 7]; cx = x - w / 2 + .38 + (i + row * .5) * .3; zz = z + .14 + row * .25; k += 1; cyl(cx, 2.42, zz, .14, .74, mat(c, .92, wear=WEAR[tier] * .6), axis='y', bevel=.03, seg=24); ring(cx, 2.04, zz, .075, .012, mat(mixc(c, '#2b1a24', .4), .9)); cyl(cx, 2.04, zz, .03, .02, 'wood', axis='y', bevel=0)
    if tier > 1:          # a dressmaker's stand in a good coat
        q = x + w / 2 + .32; cyl(q, 2.3, 0, .22, .05, 'wood_dark'); cyl(q, 2.3, 0, .035, 1.0, 'wood_dark'); cyl(q, 2.3, .85, .3, .5, mat('#2f8fa0', .85), r2=.2, bevel=.06); ball(q, 2.3, 1.6, .25, mat('#2f8fa0', .85), sy=.75, sz=1.15); cyl(q, 2.3, 1.85, .07, .12, 'cream'); ball(q, 2.3, 2.0, .06, 'wood'); box(q, 2.1, 1.28, .5, .06, .08, 'brass', .02); [ball(q, 2.1, 1.45 + k * .13, .025, 'brass') for k in range(3)]


def bear(x, y, z, s=1.0, c='#c98f4a'):
    m = mat(c, .9, wear=.2); b = mat(mixc(c, 'cream', .6), .9); ball(x, y, z + .2 * s, .19 * s, m, sz=1.05); ball(x, y - .1 * s, z + .2 * s, .12 * s, b); ball(x, y - .02 * s, z + .48 * s, .15 * s, m); ball(x, y - .14 * s, z + .45 * s, .065 * s, b, sx=1.1); ball(x, y - .2 * s, z + .47 * s, .022 * s, 'ink')
    for d in (-1, 1): ball(x + d * .11 * s, y, z + .6 * s, .055 * s, m); ball(x + d * .05 * s, y - .15 * s, z + .51 * s, .017 * s, 'ink'); ball(x + d * .19 * s, y - .06 * s, z + .26 * s, .07 * s, m, sz=1.5); ball(x + d * .13 * s, y - .16 * s, z + .06 * s, .08 * s, m, sy=1.3)
    box(x, y - .1 * s, z + .33 * s, .18 * s, .1 * s, .05 * s, 'red', .02)


def horse(x, y, z, s=1.0, c='#d23c2c'):
    """Wooden, on wheels."""
    m = mat(c, .4, coat=.4); box(x, y, z + .06 * s, .62 * s, .24 * s, .05 * s, 'wood', .015); [cyl(x + d * .22 * s, y - .13 * s, z + .06 * s, .065 * s, .04, 'yellow', axis='y') for d in (-1, 1)]
    for d in (-.17, .17): box(x + d * s, y, z + .1 * s, .07 * s, .14 * s, .24 * s, m, .02)
    box(x, y, z + .3 * s, .5 * s, .18 * s, .2 * s, m, .07); o = box(x + .22 * s, y, z + .42 * s, .13 * s, .14 * s, .34 * s, m, .05); o.rotation_euler.y = .35; box(x + .35 * s, y, z + .66 * s, .27 * s, .13 * s, .13 * s, m, .05); o = box(x + .17 * s, y, z + .5 * s, .05 * s, .06 * s, .3 * s, 'cream', .02); o.rotation_euler.y = .35; pipe([(x - .24 * s, y, z + .46 * s), (x - .36 * s, y, z + .36 * s), (x - .36 * s, y, z + .2 * s)], .03 * s, 'cream', bend=.08); box(x, y, z + .47 * s, .2 * s, .2 * s, .06 * s, 'yellow', .02); ball(x + .37 * s, y - .07 * s, z + .75 * s, .018 * s, 'ink')


def pinwheel(x, y, z, r=.26, cs=('red', 'yellow')):
    pipe([(x, y + .03, z - .75), (x, y + .03, z)], .018, 'wood')
    for k in range(6): a = k * math.pi / 3 + .3; d = Vector((math.cos(a), math.sin(a))); n = Vector((-d.y, d.x)); c = Vector((x, z)); slab([tuple(c), tuple(c + d * r), tuple(c + d * r * .72 + n * r * .42)], y - .005 * k, .012, mat(cs[k % 2], .6), 0)
    ball(x, y - .05, z, .035, 'cream')


def balloons(x, y, z, n=9, z0=.9):
    r = random.Random(8); cs = ('red', 'yellow', '#3f8fc8', '#5fae4c', 'orange', 'pink')
    for i in range(n): a = i * 2.4; q = .13 * math.sqrt(i) * 1.45; bx, bz = x + math.cos(a) * q * 1.15, z + math.sin(a) * q; by = y - .02 * i; ball(bx, by, bz, .2, mat(cs[i % 6], .22, coat=.8), sz=1.15); cyl(bx, by, bz - .26, .03, .04, mat(cs[i % 6], .3), r2=.01, bevel=0); pipe([(bx, by, bz - .24), (x + (bx - x) * .3, y, (z + z0) / 2 + .2), (x, y, z0)], .007, 'cream', bend=.3)


def toys(x, tier):
    """The busiest stall by a long way."""
    if tier == 1:           # a cloth on a trestle under half a parasol
        z = counter(x, 2.7, 1, y=2.4); bear(x - .85, 2.35, z, 1.0); horse(x + .05, 2.3, z, 1.0, 'teal'); ball(x + .85, 2.35, z + .17, .17, mat('red', .4)); pinwheel(x + 1.35, 2.1, 1.7); balloons(x - 1.55, 2.2, 3.05, 3); return
    z = 0
    for k, (r, h) in enumerate(((1.62, .5), (1.2, .92), (.75, 1.32))): cyl(x, 2.95, 0, r, h, mat(('#e9dcc0', '#3f8fb0', '#e9dcc0')[k], .5, wear=WEAR[tier]), bevel=.04, seg=56).scale.y = .62; cyl(x, 2.95, h - .07, r + .02, .07, mat('red' if k % 2 == 0 else 'yellow', .5), seg=56, bevel=.02).scale.y = .62
    f = lambda r, d: 2.95 - .62 * math.sqrt(max(0, r * r - d * d)) + .17
    for d, r, h, q in ((-1.25, 1.62, .5, 'b'), (-.62, 1.62, .5, 'k'), (.05, 1.62, .5, 'h'), (.72, 1.62, .5, 'd'), (1.28, 1.62, .5, 'o'), (-.85, 1.2, .92, 'h2'), (-.2, 1.2, .92, 'b2'), (.4, 1.2, .92, 't'), (.9, 1.2, .92, 'o2'), (-.4, .75, 1.32, 't2'), (.0, .75, 1.32, 'b3'), (.4, .75, 1.32, 'k')):
        px, py = x + d, f(r, d)
        if q[0] == 'b': bear(px, py, h, (.95, .8, .95)[len(q) - 1 + (q == 'b3')] if q != 'b3' else .95, {'b': '#c98f4a', 'b2': '#f0e2c8', 'b3': '#8a5a3a'}[q])
        elif q[0] == 'h': horse(px, py, h, .85 if q == 'h' else .75, 'red' if q == 'h2' else 'teal')
        elif q[0] == 'o': ball(px, py, h + .17, .17, mat('red' if q == 'o' else '#3f8fc8', .3, coat=.5)); ring(px, py, h + .17, .165, .02, 'cream', axis='z')
        elif q == 'd': cyl(px, py, h, .2, .24, mat('yellow', .5)); [cyl(px, py, h + e, .21, .04, 'red', bevel=.01) for e in (0, .2)]; [pipe([(px + s * .14, py - .1, h + .27), (px - s * .1, py, h + .33)], .014, 'wood') for s in (-1, 1)]
        elif q[0] == 'k': many([(px - .1, py, h + .09, .18, .18, .18, 0, 0), (px + .1, py, h + .09, .18, .18, .18, 0, 1), (px, py, h + .27, .18, .18, .18, 0, 2)], [mat('red', .5), mat('yellow', .5), mat('teal', .5)], .02)
        else: m = mat('#3f8fc8' if q == 't' else 'green', .4, coat=.4); box(px, py, h + .06, .42, .18, .12, m, .03); box(px - .1, py, h + .15, .16, .18, .16, m, .03); cyl(px + .1, py, h + .16, .04, .12, 'ink'); [cyl(px + e, py - .1, h + .06, .06, .03, 'yellow', axis='y') for e in (-.13, .02, .15)]
    for dx, c in ((-1.72, ('red', 'yellow')), (1.75, ('teal', 'cream'))): pinwheel(x + dx, 2.1, 1.95, .27, c); cyl(x + dx, 2.13, 0, .045, 1.3, 'wood'); cyl(x + dx, 2.13, 0, .2, .3, mat('teal', .5, wear=.3), r2=.24)


def mended(x, tier, w=3.3):
    """It was broken when it came in. It was probably you."""
    z = counter(x, w, tier, '#4f6f8f'); m = mat('wood', .6, wear=WEAR[tier]); n = 1 if tier == 1 else 2
    for k in range(n): box(x, 3.65, 1.62 + k * .58, w - .2, .4, .06, m, .02)
    for s in (-1, 1): box(x + s * (w / 2 - .12), 3.65, 0, .08, .4, 2.75, m, .02)
    def clock(cx, cy, cz, c, s=1.0): cyl(cx, cy, cz + .2 * s, .19 * s, .14 * s, mat(c, .35, coat=.5), axis='y'); cyl(cx, cy - .08 * s, cz + .2 * s, .155 * s, .02, glow('#fff4da', .8), axis='y'); pipe([(cx, cy - .1 * s, cz + .2 * s), (cx + .06 * s, cy - .1 * s, cz + .28 * s)], .012, 'ink'); pipe([(cx, cy - .1 * s, cz + .2 * s), (cx - .08 * s, cy - .1 * s, cz + .22 * s)], .012, 'ink'); [ball(cx + d * .11 * s, cy, cz + .4 * s, .05 * s, 'brass') for d in (-1, 1)]
    def lamp(cx, cy, cz, c): cyl(cx, cy, cz, .11, .04, 'brass'); cyl(cx, cy, cz, .02, .28, 'brass'); cyl(cx, cy, cz + .24, .19, .2, glow(c, 2.2), r2=.1); mark('lamp', cx, cy, cz + .34, .2, c)
    def toaster(cx, cy, cz): box(cx, cy, cz, .4, .22, .27, mat('chrome', .2, .7), .06); box(cx, cy, cz + .22, .26, .08, .14, mat('#c98540', .7), .02); box(cx + .22, cy, cz + .12, .05, .05, .03, 'ink', .01)
    def fan_(cx, cy, cz): cyl(cx, cy, cz, .13, .05, 'teal'); cyl(cx, cy, cz, .03, .25, 'teal'); ring(cx, cy - .06, cz + .36, .19, .016, 'chrome'); [ball(cx + math.cos(a) * .09, cy - .05, cz + .36 + math.sin(a) * .09, .08, mat('teal', .3), sy=.15) for a in (.5, 2.6, 4.7)]; ball(cx, cy - .08, cz + .36, .035, 'brass')
    wireless(x - 1.05, 2.35, z, 1.05, 'wood' if tier < 3 else 'red', tier); clock(x - .35, 2.35, z, 'red', 1.0); toaster(x + .3, 2.35, z); lamp(x + 1.2, 2.35, z, '#ffcf80')
    fan_(x - 1.1, 3.6, 1.68); clock(x - .5, 3.6, 1.68, 'teal', .9); wireless(x + .2, 3.6, 1.68, .8, 'teal', 1); box(x + 1.0, 3.6, 1.68, .5, .3, .34, mat('amber', .4, coat=.4), .05); cyl(x + 1.0, 3.43, 1.85, .1, .03, 'ink', axis='y')
    if n == 2: lamp(x - 1.05, 3.6, 2.26, '#ffb870'); toaster(x - .4, 3.6, 2.26); clock(x + .25, 3.6, 2.26, 'yellow', .95); fan_(x + 1.0, 3.6, 2.26)
    # a bicycle, nearly finished
    bx, by = x - w / 2 - .55, 2.35; c = mat('teal' if tier > 1 else 'rust', .35, wear=WEAR[tier], coat=.4)
    for d in (-.42, .42):
        ring(bx + d, by, .38, .34, .035, 'rubber'); [pipe([(bx + d - math.cos(a) * .33, by, .38 - math.sin(a) * .33), (bx + d + math.cos(a) * .33, by, .38 + math.sin(a) * .33)], .007, 'chrome') for a in (0, .8, 1.57, 2.36)]
    for p in (((-.42, .38), (-.2, .82), (.28, .82), (.42, .38)), ((-.42, .38), (.0, .36), (.28, .8)), ((.0, .36), (-.24, .98)), ((.42, .38), (.24, 1.1), (.42, 1.14))): pipe([(bx + a, by, b) for a, b in p], .028, c, bend=.04)
    box(bx - .26, by, .97, .26, .12, .06, 'leather', .02); front_basket = cyl(bx + .5, by, .9, .13, .22, mat('#c08a4a', .9, wear=.5), r2=.17)


def wagon(x, tier, w=3.9):
    """A caravan with one side open, and books where the beds were."""
    c = {1: '#8a7a5c', 2: '#2f7f78', 3: '#24786f'}[tier]; m = mat(c, .45, wear=WEAR[tier], coat=.3); y = 3.05; d = 1.3; z0 = .72; h = 1.95; trim = mat(GOLD[tier], .4, wear=WEAR[tier], coat=.3); red = mat(RED[tier], .45, wear=WEAR[tier], coat=.3)
    box(x, y, z0 - .12, w + .1, d, .16, mat('wood_dark', .6), .03); box(x, y + d / 2 - .05, z0, w, .1, h, m, .03); [box(x + s * (w / 2 - .05), y, z0, .12, d, h, m, .03) for s in (-1, 1)]; box(x, y - d / 2 + .02, z0, w, .1, .34, m, .03); box(x, y - d / 2 - .04, z0 + .3, w + .1, .3, .07, trim, .02)
    many([(x + (i - 4) * .4, y - d / 2 - .045, z0 + .15, .3, .02, .16, 0, 0) for i in range(9)], [trim if tier > 1 else mat('#a89468', .6)], .02)
    A = [math.pi * k / 24 for k in range(25)]; R = w / 2 + .22; arch = lambda q, dz=0: [(x + math.cos(a) * R * q, z0 + h + dz + math.sin(a) * .82 * q) for a in A]
    slab(arch(1) + arch(.9)[::-1], y - d / 2 - .3, d + .4, red, .02); slab(arch(.9), y - d / 2 + .02, .05, m, .01)
    n = 13                        # a scalloped edge to the roof
    for i in range(n if tier > 1 else 0): a = math.pi * (i + .5) / n; q = ball(x + math.cos(a) * R * .97, y - d / 2 - .28, z0 + h + math.sin(a) * .8 - .02, .13, trim if i % 2 else red, sy=.25)
    text('BOOKS', x, y - d / 2 - .02, z0 + h + .17, .42, trim if tier > 1 else mat('#e6d6b2', .8), .02)
    for s in (-1, 1):             # wheels
        for yy in (y - d / 2 - .1,): wx = x + s * (w / 2 - .75); ring(wx, yy, .42, .38, .055, red); [pipe([(wx - math.cos(a) * .36, yy, .42 - math.sin(a) * .36), (wx + math.cos(a) * .36, yy, .42 + math.sin(a) * .36)], .028, trim) for a in [k * math.pi / 5 for k in range(5)]]; cyl(wx, yy, .42, .09, .12, 'brass', axis='y')
    for k in range(3): z = z0 + .42 + k * .52; box(x, y + .25, z, w - .2, .5, .05, 'wood', .015); r = random.Random(k + tier); a = x - w / 2 + .2
    for k in range(3):
        z = z0 + .47 + k * .52; e = x + w / 2 - (1.2 if tier == 1 and k == 2 else .22); books(x - w / 2 + .18, x - .1, y + .12, z, .42, .34, seed=k * 7 + 3, thick=(.07, .13)); books(x + .1, e, y + .12, z, .42, .34, seed=k * 5 + 11, thick=(.07, .13))
    cyl(x, y - d / 2 + .1, z0 + h - .08, .04, w - .5, glow('#ffd98a', 8), axis='x'); light(x, y - d / 2 - .1, z0 + h - .12, 18, '#ffcf80', w - .8, size_y=.2, aim=(x, y + .4, 1.4)); mark('lamp', x, y - d / 2 + .1, z0 + h - .08, 1.2, '#ffd98a')
    for i in range(3): box(x + w / 2 + .28, y - .75 + i * .0, i * .2, .7 - i * .0, .34 + .0, .2, mat('wood', .6, wear=.5), .02) if i == 0 else None
    books(x - w / 2 + .3, x + .2, y - d / 2 - .06, z0 + .37, .3, .24, seed=21, thick=(.06, .1))
    if tier > 1: cyl(x + w * .3, y + .3, z0 + h + .55, .09, .5, 'steel_dark'); cyl(x + w * .3, y + .3, z0 + h + 1.0, .16, .06, 'steel_dark')


def balance(x, tier, y=2.95):
    """The town scale. Nobody argues with it."""
    b = mat('wood', .6, wear=.9) if tier == 1 else mat('brass', .25, .65, wear=.1); base = mat('#8a4f3a' if tier < 3 else '#7a2f2c', .5, wear=WEAR[tier], coat=.2)
    box(x, y, 0, 1.3, .9, .36, base, .05); box(x, y, .36, 1.0, .7, .3, base, .05); tier > 1 and box(x, y - .37, .43, .62, .03, .16, 'brass', .01)
    cyl(x, y, .66, .13, 2.35, b, r2=.08); tier > 1 and [ring(x, y, z, .13, .035, b, axis='z') for z in (.9, 1.8, 2.7)]; ball(x, y, 3.1, .15, b); tier == 3 and (cyl(x, y, 3.2, .04, .3, b, r2=.01), ball(x, y, 3.3, .07, b))
    o = pipe([(x - 1.02, y - .1, 2.86), (x - .5, y - .1, 2.98), (x, y - .1, 2.94), (x + .5, y - .1, 2.98), (x + 1.02, y - .1, 2.98)], .06, b, bend=.25)
    for s, top, drop in ((-1, 2.86, 1.35), (1, 2.98, 1.1)):
        px = x + s * 1.02; z = top - drop; [pipe([(px, y - .1, top), (px + d * .32, y - .1 + e, z + .06)], .011, b) for d, e in ((-1, 0), (1, 0), (0, -.25))]; cyl(px, y - .1, z, .18, .1, b, r2=.38); ball(px, y - .1, top, .08, b)
        if s < 0: [soft(cloth(px + d, y - .12, z + .08 + e, .42, .36, mat(c, .95, wear=.5), .16, .16)) for d, e, c in ((0, 0, '#d8c193'), (.04, .24, '#c9ab74'))]
        else: [cyl(px + d, y - .14, z + .09, r, r * 2.1, mat('steel_dark', .35, .5), bevel=.03) or ball(px + d, y - .14, z + .12 + r * 2.1, r * .4, 'steel_dark') for d, r in ((-.16, .1), (.07, .13))]


def soft(o, k=.12):
    for e in o.data.attributes['crease_edge'].data: e.value = k
    return o


def flowers(x, tier, G, y=2.5):
    """Buckets of them, on a barrow, with a parasol from the second year on."""
    r = G.r; cs = ('#e8486a', '#ffd24a', '#fff4e4', '#b78be0', '#f08a3a'); n = {1: 2, 2: 5, 3: 7}[tier]
    for i in range(n):
        px, py, z = (x + (-.55, 0, .55, -.3, .3, -.85, .85)[i], y + (0, -.05, 0, .5, .5, .45, .45)[i], (0, 0, 0, .5, .5, .3, .3)[i]); z and box(px, py, 0, .5, .45, z, 'wood', .03); cyl(px, py, z, .17, .4, mat(('steel', 'teal', 'steel_blue')[i % 3], .4, .3, wear=.4), r2=.22)
        for k in range(15 if tier > 1 else 9):
            a = k * 2.4; d = .06 * math.sqrt(k); q = Vector((px + math.cos(a) * d * 1.1, py - .05 + math.sin(a) * d * .8, z + .62 + r.uniform(-.06, .16))); c = lin(cs[(i * 2 + (k % 5 == 0)) % 5]); G.leaf(Vector((px, py, z + .35)), (q - Vector((px, py, z + .35))).normalized(), Vector((0, -1, 0)), .3, .03, lin('#2f7a34'), lin('#58a83c'))
            for j in range(6): b = j * 1.047 + k; G.leaf(q, Vector((math.cos(b), -.1, math.sin(b))).normalized(), Vector((0, -1, .2)).normalized(), .1, .045, c * .75, c)


# ------------------------------------------------------------------ the hall ---
def arcade(W, tier):
    """Round arches along the back, shadowy inside, so the stripes stand out."""
    y = DEPTH; n = 9; stone = mat('#e8c48c' if tier > 1 else '#cbb08a', .8, wear=WEAR[tier]); dark = mat({1: '#6f6a62', 2: '#3f6d74', 3: '#2f6470'}[tier], .85, wear=WEAR[tier] * .8); brick = [mat(c, .8, wear=.5) for c in (('#b8644a', '#c97a55') if tier > 1 else ('#a08a78', '#947a68'))]
    for i in range(n):
        x = W * (i + .5) / n; r = 1.62; z = 2.32; pts = [(x + r, .0)] + [(x + math.cos(a) * r, z + math.sin(a) * r * .94) for a in [math.pi * k / 24 for k in range(25)]] + [(x - r, 0)]
        slab(pts[::-1], y - .03, .02, dark, 0); K = 15
        for k in range(K):
            a0, a1 = math.pi * k / K + .012, math.pi * (k + 1) / K - .012; slab([(x + math.cos(a) * r * q, z + math.sin(a) * r * .94 * (q if q == 1 else 1.13)) for a, q in ((a0, 1), (a1, 1), (a1, 1.12), (a0, 1.12))], y - .1, .1, brick[k % 2], .012)
        if tier == 3:          # coloured glass in the top of each, with the lamps of the next hall behind it
            cs = ('#ffcf5a', '#ff9a45', '#ffe49a', '#f2683e', '#ffe49a', '#ff9a45', '#ffcf5a'); e = lambda a, q: (x + math.cos(a) * r * q, z + math.sin(a) * r * .94 * q)
            for k in range(7): a0, a1 = math.pi * k / 7 + .02, math.pi * (k + 1) / 7 - .02; slab([e(a0, .34), e(a0, .97), e((a0 + a1) / 2, .97), e(a1, .97), e(a1, .34)], y - .05, .02, glow(cs[k], .8, dark=mixc(cs[k], '#4a4a50', .5)), 0)
            slab([e(math.pi * k / 16, .3) for k in range(17)], y - .05, .02, glow('#7fd0c0', .7, dark='#4a6a66'), 0); box(x, y - .06, z - .08, r * 2, .08, .09, 'brass', .02)
        px = W * i / n
        if i: box(px, y - .1, 0, .46, .22, 2.3, stone, .03); box(px, y - .12, 2.22, .56, .28, .14, stone, .03); box(px, y - .12, 0, .56, .28, .5, mat('#a5583f' if tier > 1 else '#8f7c6a', .8, wear=.5), .03)


def orange_tree(x, y, G, s=1.0):
    """Clipped round, in a painted tub."""
    box(x, y, 0, .66, .6, .55, mat('teal', .45, wear=.15, coat=.3), .04); box(x, y, .5, .72, .66, .08, mat('brass', .3, .5), .02); limb([(x, y, .5), (x + .02, y, 1.1), (x, y, 1.7)], .06, .05, mat('#7a5638', .8)); G.crown([(x, y, 2.05, .56 * s)], ('#1f6334', '#469a3c', '#a4d957'), 420, .15, .055)
    r = G.r; balls([(x + r.uniform(-.38, .38), y - .5 * s + .1 * abs(k - 4) / 4, 1.72 + .08 * k, .07) for k in range(9)], mat('#f58a24', .35, coat=.5))


def lantern(x, y, z, c='#ff9524', s=1.0, power=13):
    """Paper, ribbed, warm."""
    pipe([(x, y, H), (x, y, z + .2 * s)], .012, 'rubber'); ball(x, y, z, .2 * s, glow(c, .32, dark=mixc(c, '#5a3a30', .25)), sz=.92); [cyl(x, y, z + d * s, .1 * s, .035 * s, 'wood_dark', bevel=.01) for d in (.165, -.2)]; pipe([(x, y, z - .2 * s), (x, y, z - .36 * s)], .018 * s, 'red')
    power and light(x, y - .3, z - .1, power, c, .3, 'POINT'); mark('lamp', x, y, z, .2 * s, c)


def bulb(x, y=1.9, drop=.62):
    pipe([(x, y, H), (x, y, H - drop + .1)], .014, 'rubber'); cyl(x, y, H - drop + .06, .04, .1, 'steel_dark'); ball(x, y, H - drop, .1, glow('#ffd58a', 11), sz=1.2); light(x, y - .1, H - drop - .15, 48, '#ffcf88', .5); mark('lamp', x, y, H - drop, .25, '#ffd58a')


def strings(x0, x1, y, z, sag, n):
    f = lambda u: z - sag * (1 - (2 * u - 1) ** 2); pipe([(x0 + (x1 - x0) * i / 24, y, f(i / 24)) for i in range(25)], .012, 'rubber', bend=.01)
    for i in range(n): u = (i + .5) / n; cyl(x0 + (x1 - x0) * u, y, f(u) - .06, .02, .05, 'steel_dark'); ball(x0 + (x1 - x0) * u, y, f(u) - .1, .055, glow('#ffd071', 8), sz=1.2)


def build(bays, tier):
    look = dict(wall={1: '#c9ae88', 2: '#eac88f', 3: '#fbe2b4'}[tier], dado='#a5583f', trim='#7a4432', floor={1: '#a08c76', 2: '#b99a78', 3: '#e9cfa2'}[tier], plan='tiles', ceil='#a87a5a' if tier > 1 else '#8d7666', fill='#ffdca4')
    W, _ = shell(bays, look, tier, dado=0, panels=False, beams=tier > 1); G = Green(tier); arcade(W, tier)
    if tier == 3: best(W, ('#fbe8c0', '#d06a4a'))
    # left: the vegetables, the pans, the town scale, the cloth
    greens(4.75, tier, G); striped(4.75, 4.8, tier); pans(9.35, tier); tent(9.35, 3.9, 2.0, tier, 2.95, 2.82, 3.98); balance(12.25, tier); cloths(15.05, tier); striped(15.05, 3.9, tier, seed=3)
    # right: toys in the round, mended things, the book wagon, flowers
    toys(23.2, tier); tent(23.2, 4.3 if tier > 1 else 2.9, 2.7 if tier > 1 else 1.8, tier, 2.95 if tier > 1 else 2.7, 2.78, 4.12 if tier > 1 else 3.7, sides=16); tier > 1 and balloons(20.95, 2.3, 3.35, 9)
    mended(28.1, tier); striped(28.1, 3.7, tier, seed=6); wagon(32.7, tier); flowers(36.15, tier, G)
    if tier > 1:
        box(12.25, 1.9, 3.42, 2.05, .1, .54, mat('#a5342c', .5, wear=WEAR[tier], coat=.3), .05); box(12.25, 1.86, 3.47, 1.95, .05, .44, mat('#c23a2e', .5, wear=WEAR[tier]), .03); text('MARKET', 12.25, 1.81, 3.56, .4, glow('#ffcf45', 1.3 if tier == 3 else .6, dark='#c9a050'), .02); [pipe([(12.25 + d, 1.9, 3.9), (12.25 + d, 1.9, H)], .018, 'steel_dark') for d in (-.8, .8)]
        for a, b in ((.4, 7.0), (7.0, 11.0), (13.5, 19.2), (19.2, 25.6), (25.6, 30.5), (34.8, 38.0)): strings(a, b, 2.0, 4.3, .32, round((b - a) * 1.7))
        for x in (2.05, 7.1, 17.6, 20.0, 25.95, 30.3) if tier == 2 else (2.05, 17.6, 20.0): lantern(x, 2.05, 3.42, ('#ff9524', '#f2542e')[int(x) % 2], 1.0)
    else: [bulb(x) for x in (2.4, 7.2, 12.2, 17.4, 20.6, 25.7, 30.3, 36.0)]
    if tier == 3:
        for a, b in ((.4, 12.8), (13.4, 25.0), (25.6, 38.0)): bunting(a, b, 4.24, 3.4, .22)
        for k in range(26):    # a line of small lanterns the whole length of the hall
            x = 1.2 + k * 1.44; 11.0 < x < 13.5 or lantern(x, 1.55, 4.02 - .12 * math.sin(k * 1.9), ('#ffc02e', '#ff9524', '#f2542e')[k % 3], .74, 0)
        for x in (7.15, 25.75, 30.25, 34.95): basket(x, 1.95, 3.0)
        orange_tree(1.75, 3.4, G); orange_tree(18.6, 3.5, G); orange_tree(20.3, 3.5, G)
    G.done()
    for b in range(bays): light(b * BAY + 3.2, 1.2, H - .25, {1: 48, 2: 72, 3: 84}[tier], '#ffe6bc', 3.0, size_y=.7)
    front(crate, .62, .3, 0, .5); [front(loaf, .5 + k * .2, .22 + .12 * (k % 2), .5, .8, 20 * k) for k in range(2)]; tier > 1 and front(potplant, W - .5, .3, 0, .95, 'rust', seed=2)
    # stallholders, then their customers
    for x, a, f in ((3.95, 'talk', 1), (9.1, 'talk', 1), (28.2, 'hammer', 1), (31.4, 'read', 0), (15.6, 'talk', 1), (21.4, 'talk', 0), (12.25, 'read', 0), (36.35, 'tend', 0))[:{1: 4, 2: 6, 3: 8}[tier]]: post(x, a, 1.55, flip=bool(f))
    for x, a, f in ((2.25, 'talk', 0), (5.65, 'carry', 0), (7.4, 'talk', 0), (10.7, 'idle', 1), (13.9, 'talk', 0), (17.15, 'carry', 1), (23.1, 'talk', 1), (24.7, 'idle', 1), (26.5, 'talk', 0), (29.8, 'carry', 0), (33.1, 'talk', 1), (34.75, 'read', 1)): spot(x, a, .65, flip=bool(f))
