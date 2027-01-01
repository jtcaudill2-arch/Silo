"""recycling: a hill of scrap, an old car on the end of a crane, a belt up to iron teeth, a press that makes cubes and a kiln that drinks them."""
import bmesh
from props import *
from rooms.foundry import ring, turned, flames
from rooms.residences import many

W1 = {1: .95, 2: .4, 3: .12}
JUNK = ['#c8402f', '#3f7fb8', '#8f9aa3', '#c0693c', '#efe2c4', '#2f9b8f', '#f0a53a', '#5f7d92', '#b5502b', '#c9d2d6']


def orange(tier):
    return mat(('#b9602f', '#e2702a', '#ea7426')[tier - 1], .38, wear=W1[tier], coat=.3)


def steel(tier):
    return mat(('#59606a', '#4a5866', '#435466')[tier - 1], .42, .3, wear=W1[tier] * .7, coat=.15)


def shine(tier): return mat('brass' if tier == 3 else 'chrome', .28, .6, wear=(.5, .2, .1)[tier - 1])


def hazard(x, y, z, w, h, tier):
    """Slanted black on a painted beam."""
    n = max(2, round(w / (h * 1.5)))
    for i in range(n): a = x - w / 2 + (i + .15) * w / n; slab([(a, z), (a + h * .55, z), (a + h * 1.05, z + h), (a + h * .5, z + h)], y - .03, .03, 'ink', .004)


def joined(make, m, bevel=0):
    o = bpy.data.objects.new('j', bpy.data.meshes.new('j')); bm = bmesh.new(); make(bm); bm.to_mesh(o.data); bm.free()
    bpy.context.scene.collection.objects.link(o); o.data.materials.append(as_mat(m)); o['fg'] = Room.fg
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 2
    return o


def toothed(x, y, z, r, d, m, n=9, turn=0.0):
    """A crusher roller, end on: a wheel of blunt teeth, its hub, its bolts."""
    pts = []
    for i in range(n):
        for f, q in ((.0, .74), (.30, .74), (.42, 1.0), (.62, 1.0), (.80, .74)): a = (i + f) * math.tau / n + turn; pts.append((x + math.cos(a) * r * q, z + math.sin(a) * r * q))
    slab(pts, y - d / 2, d, m, .035); cyl(x, y - d / 2 - .03, z, r * .5, .08, mat('steel', .35, .4), axis='y'); cyl(x, y - d / 2 - .09, z, r * .22, .1, 'brass', axis='y')
    for k in range(5): a = k * math.tau / 5 + turn; ball(x + math.cos(a) * r * .37, y - d / 2 - .07, z + math.sin(a) * r * .37, .035, 'steel_dark')


def junk(x, y, z, kind, s=1.0, turn=0.0, c=None):
    """One thing somebody threw away."""
    kind %= 9; c = c or JUNK[(kind * 3 + int(x * 7)) % 10]; m = mat(c, .4, .15, wear=.7); o = []
    if kind == 0: o = [cyl(x, y, z - .12 * s, .1 * s, .26 * s, m), cyl(x, y, z + .13 * s, .09 * s, .02, 'chrome')]
    elif kind == 1: o = [ring(x, y, z, .19 * s, .075 * s, 'rubber'), cyl(x, y, z, .12 * s, .06, 'steel', axis='y')]
    elif kind == 2:
        q = slab([(math.cos(i * math.tau / 32) * .2 * s * (1 if (i // 2) % 2 else .76), math.sin(i * math.tau / 32) * .2 * s * (1 if (i // 2) % 2 else .76)) for i in range(32)], 0, .09, mat('copper', .35, .5, wear=.5), .01); q.location = (x, y - .05, z); o = [q, cyl(x, y - .07, z, .07 * s, .04, 'ink', axis='y')]
    elif kind == 3: o = [box(x, y, z - .13 * s, .36 * s, .2 * s, .26 * s, mat('chrome', .25, .4, wear=.4), .06), box(x, y, z + .125 * s, .24 * s, .05, .02, 'ink', .005), box(x + .19 * s, y, z, .04, .06, .08, 'ink', .01)]
    elif kind == 4: q = pipe([(-.26 * s, 0, 0), (.1 * s, 0, 0), (.1 * s, 0, .22 * s)], .055 * s, m, bend=.12); q.location = (x, y, z); q.rotation_euler.y = turn; o = []
    elif kind == 5: q = box(x, y, z - .1 * s, .46 * s, .04, .3 * s, m, .01); o = [q]
    elif kind == 6:
        o = [box(x, y, z - .15 * s, .4 * s, .28 * s, .32 * s, mat('wood_dark', .5, wear=.5), .04), box(x - .04 * s, y - .145 * s, z - .1 * s, .26 * s, .02, .22 * s, mat('#8fb7a8', .2, coat=.8), .03)]
    elif kind == 7:
        for i in range(5): ring(x, y, z - .14 * s + i * .065 * s, .08 * s, .016 * s, 'chrome', axis='z').rotation_euler.x += .2
    else: o = [cyl(x, y, z - .1 * s, .15 * s, .2 * s, m, r2=.19 * s), ring(x, y, z + .1 * s, .19 * s, .015, m, axis='z')]
    if turn and kind != 4:
        for q in o: q.rotation_euler.y += turn if q.rotation_euler.x == 0 else 0
    return o


def washer(x, y, z, s=1.0, tilt=0, c='#efe6d2'):
    a = math.radians(tilt); q = lambda u, w: (x + (u * math.cos(a) + w * math.sin(a)) * s, z + (w * math.cos(a) - u * math.sin(a)) * s)
    box(x, y, z - .5 * s, 1.0 * s, .8 * s, 1.0 * s, mat(c, .35, wear=.6, coat=.3), .1, tilt=tilt); px, pz = q(0, -.06)
    ring(px, y - .42 * s, pz, .3 * s, .06 * s, 'chrome'); cyl(px, y - .4 * s, pz, .27 * s, .06, mat('#33505e', .15, coat=.8), axis='y')
    for u in (-.3, -.1): px, pz = q(u, .38); cyl(px, y - .42 * s, pz, .055 * s, .06, 'red', axis='y')
    px, pz = q(.25, .34); box(px, y - .42 * s, pz, .3 * s, .04, .09 * s, 'steel_dark', .01, tilt=tilt)


def fridge(x, y, z, s=1.0, tilt=0, c='#79b9ad'):
    a = math.radians(tilt); q = lambda u, w: (x + (u * math.cos(a) + w * math.sin(a)) * s, z + (w * math.cos(a) - u * math.sin(a)) * s); m = mat(c, .3, wear=.5, coat=.5)
    for w, h in ((-.42, 1.02), (.5, .72)): px, pz = q(0, w); box(px, y, pz - h * s / 2, .92 * s, .75 * s, h * s, m, .13, tilt=tilt); px, pz = q(-.32, w); box(px, y - .42 * s, pz - .16 * s, .07 * s, .09, .32 * s, 'chrome', .03, tilt=tilt)


def tub(x, y, z, s=1.0, tilt=0):
    """A bath on its lion feet, some way from the nearest bathroom."""
    a = math.radians(tilt); q = lambda u, w: (x + (u * math.cos(a) + w * math.sin(a)) * s, z + (w * math.cos(a) - u * math.sin(a)) * s)
    slab([q(*p) for p in ((-.78, .3), (-.66, -.1), (-.45, -.28), (.45, -.28), (.66, -.1), (.78, .3))], y - .4 * s, .8 * s, mat('cream', .25, wear=.45, coat=.6), .12)
    px, pz = q(0, .33); box(px, y, pz - .04 * s, 1.72 * s, .92 * s, .09 * s, mat('cream', .25, wear=.3, coat=.6), .04, tilt=tilt)
    for u in (-.42, .42): px, pz = q(u, -.36); ball(px, y - .3 * s, pz, .09 * s, 'brass')


def bicycle(x, y, z, s=1.0, tilt=0, c='red'):
    a = math.radians(tilt); q = lambda u, w: (x + (u * math.cos(a) + w * math.sin(a)) * s, y, z + (w * math.cos(a) - u * math.sin(a)) * s); L = lambda m, r, *p: pipe([q(*k) for k in p], r * s, m, .02)
    for u in (-.55, .55):
        cx, _, cz = q(u, 0); ring(cx, y, cz, .4 * s, .035 * s, 'rubber'); ring(cx, y, cz, .35 * s, .018 * s, 'chrome')
        for k in range(4): b = k * math.pi / 4 + a; pipe([(cx + math.cos(b) * .35 * s, y, cz + math.sin(b) * .35 * s), (cx - math.cos(b) * .35 * s, y, cz - math.sin(b) * .35 * s)], .009 * s, 'chrome')
    m = mat(c, .35, coat=.4); L(m, .035, (-.55, 0), (-.2, .5), (.4, .5), (0, .02), (-.55, 0)); L(m, .035, (-.24, .62), (0, .02)); L(m, .035, (.55, 0), (.38, .66)); L('chrome', .025, (.38, .66), (.3, .76), (.52, .76)); cx, _, cz = q(-.25, .66); box(cx, y, cz - .03, .26 * s, .12, .07 * s, 'ink', .03, tilt=tilt)


def cog(x, y, z, r, m, n=10, turn=0.0, d=.2):
    pts = []
    for i in range(n):
        for f, q in ((0, .8), (.42, .8), (.5, 1), (.88, 1)): a = (i + f) * math.tau / n + turn; pts.append((x + math.cos(a) * r * q, z + math.sin(a) * r * q))
    slab(pts, y - d / 2, d, m, .03); ring(x, y - d / 2 - .01, z, r * .5, r * .07, 'steel_dark'); cyl(x, y - d / 2, z, r * .2, .1, 'ink', axis='y')


def hill(x, y, w, h, seed=1, n=70, s=1.7):
    """Everything the city did not want, in one place."""
    rnd = random.Random(seed); g = mat('#6a6a72', .7, .2, wear=.9); top = lambda u: h * (1 - abs(u) ** 1.9)
    ball(x, y + .45, 0, 1, g, sx=w * .47, sy=.7, sz=h * .8)
    for i in range(8): u = -.85 + i * .243; ball(x + u * w * .46, y + .2, top(u) * .33, .5, g, sx=1.2, sy=.8, sz=max(.5, top(u)))
    for i in range(n):
        u = rnd.uniform(-1, 1); t = top(u); v = rnd.random() ** .8; pz = max(.16, t * v); f = min(1, pz / h)
        junk(x + u * w * .5, y - .5 * (1 - f) - .3 + rnd.random() * .1, pz, i * 5 + seed, s * rnd.uniform(.75, 1.2), rnd.uniform(-.7, .7))


def old_car(x, z, tier, y=2.55, tilt=5):
    """It did a great many miles and is owed a rest. x, z: the middle of its roof."""
    a = math.radians(tilt); q = lambda u, w: (x + u * math.cos(a) + (w - 1.5) * math.sin(a), z + (w - 1.5) * math.cos(a) - u * math.sin(a)); at = lambda pts: [q(*k) for k in pts]
    c = ('#5d8f8c', '#2f9b93', '#27a097')[tier - 1]; m = mat(c, .3, wear=(.8, .4, .15)[tier - 1], coat=.5); cr = mat('cream', .3, wear=.4, coat=.4); gl = mat('#23424c', .12, coat=.9)
    slab(at([(-1.42, .3), (-1.46, .58), (-1.34, .8), (-1.0, .92), (1.0, .92), (1.34, .84), (1.48, .6), (1.46, .3)]), y - .62, 1.24, m, .13); slab(at([(-1.08, .86), (-.8, 1.34), (-.56, 1.47), (.36, 1.47), (.6, 1.34), (.94, .86)]), y - .52, 1.04, cr, .12)
    for pts in ([(-.88, .92), (-.66, 1.3), (-.5, 1.36), (-.12, 1.36), (-.12, .92)], [(0, .92), (0, 1.36), (.32, 1.36), (.48, 1.28), (.74, .92)]): slab(at(pts), y - .56, .06, gl, .03)
    slab(at([(-.62, 1.0), (-.44, 1.3), (-.36, 1.3), (-.54, 1.0)]), y - .575, .02, mat('#8fc4c6', .2), 0); slab(at([(-1.36, .56), (-1.36, .64), (1.38, .64), (1.38, .56)]), y - .66, .05, cr, .01); slab(at([(-.04, .36), (-.04, .88), (-.02, .88), (-.02, .36)]), y - .64, .03, 'ink', 0)
    bx, bz = q(.16, .74); box(bx, y - .66, bz, .2, .05, .05, 'chrome', .02, tilt=tilt)
    for u in (-.84, .86):
        wx, wz = q(u, .3); cyl(wx, y - .5, wz, .42, .3, 'ink', axis='y'); cyl(wx, y - .56, wz, .34, .3, mat('#37333c', .8, wear=.4), axis='y', bevel=.08); cyl(wx, y - .72, wz, .2, .04, shine(tier), axis='y'); ball(wx, y - .74, wz, .07, 'chrome', sy=.5)
    for u, k in ((-1.5, .34), (1.5, .34)): bx, bz = q(u, k); cyl(bx, y, bz, .075, 1.2, 'chrome', axis='y')
    bx, bz = q(1.4, .72); ball(bx, y - .46, bz, .15, glow('#fff0c0', 2.5), sx=.8); ring(bx, y - .5, bz, .14, .03, 'chrome')
    if tier == 1: slab(at([(-1.2, .4), (-1.28, .72), (-1.0, .78), (-1.06, .46)]), y - .65, .03, mat('rust', .8, wear=.9), .01); slab(at([(.98, .68), (1.1, .84), (1.3, .7), (1.2, .52)]), y - .65, .03, mat('rust', .8, wear=.9), .01)


def crane(x0, x1, tier, y=2.6, z=3.92):
    """The rail a crane runs along, the length of a half."""
    m = orange(tier); L = x1 - x0; c = (x0 + x1) / 2; box(c, y, z, L, .34, .09, m, .02); box(c, y, z + .08, L, .1, .26, m, .01); box(c, y, z + .32, L, .34, .09, m, .02)
    for i in range(round(L / 1.1)): box(x0 + .55 + i * L / round(L / 1.1), y - .07, z + .09, .06, .06, .24, steel(tier), .01)


def trolley(x, tier, z, y=2.6, w=.34):
    """What hangs from it: a box on wheels, and ropes down to z."""
    box(x, y - .04, 3.62, .95, .56, .32, steel(tier), .07); [cyl(x + s * .3, y - .26, 4.0, .13, .08, 'chrome', axis='y') for s in (-1, 1)]; cyl(x + .3, y - .34, 3.78, .05, .05, glow('mint', 4), axis='y'); mark('blink', x + .3, y - .36, 3.78, .06, 'mint')
    for s in (-1, 1): pipe([(x + s * w / 2, y, 3.65), (x + s * w / 2, y, z)], .03, 'ink')


def hook(x, tier, z, y=2.6):
    """The hook, as big as a boy. z: the inside of its bend."""
    o = orange(tier); box(x, y, z + .62, .5, .34, .42, o, .09); hazard(x, y - .18, z + .7, .44, .22, tier); cyl(x, y, z + .42, .08, .25, 'chrome');
    pipe([(x, y, z + .5)] + [(x + math.sin(d) * r + .0, y, z + .16 + math.cos(d) * r) for d, r in [(math.radians(k), .27) for k in range(20, 250, 23)]], .085, shine(tier) if tier == 3 else 'steel', .05)


def press(x, tier, y=3.1):
    """Two columns, two rams and nowhere to go."""
    o, st = orange(tier), steel(tier); f = y - .75
    box(x, y, 0, 3.7, 1.6, .42, st, .08)
    for s in (-1, 1): box(x + s * 1.5, y, .3, .62, 1.4, 2.7, o, .1); hazard(x + s * 1.5, f + .04, .55, .5, .3, tier); [ball(x + s * 1.5 + e, f + .04, z, .05, 'chrome') for e in (-.2, .2) for z in (1.15, 2.6)]
    box(x, y, 2.9, 3.75, 1.55, .86, o, .14); box(x, y + .6, .4, 2.5, .12, 2.6, mat('#2d2a33', .7), 0); light(x, f - .3, 2.6, 16, '#ffd09a', .8, aim=(x, y, .8))
    for s in (-1, 1): cyl(x + s * .62, y - .1, 2.05, .2, .95, 'chrome'); cyl(x + s * .62, y - .1, 2.72, .3, .24, st)
    box(x, y - .05, 1.72, 2.3, 1.25, .4, st, .07); box(x, f + .02, 1.76, 2.2, .05, .3, mat('yellow', .4, wear=W1[tier]), .02); hazard(x, f - .01, 1.77, 2.1, .28, tier); bale(x, y - .05, .42, 1.28, 11)
    box(x, f - .07, 3.08, 1.7, .05, .46, 'cream', .04); text('PRESS', x, f - .11, 3.17, .4, 'ink', .012); gauge(x - 1.3, f - .05, 3.32, .24, 50); ball(x + 1.3, f - .05, 3.32, .15, glow('#ff5a3a', 4)); ring(x + 1.3, f - .04, 3.32, .16, .035, 'chrome'); mark('blink', x + 1.3, f - .14, 3.32, .2, '#ff5a3a')
    for s in (-1, 1): cyl(x + s * .75, y, 3.7, .34, .5, st); pipe([(x + s * .75, y - .2, 4.0), (x + s * 1.9, y - .1, 4.0), (x + s * 1.95, y, 3.2), (x + s * 1.84, y, .5)], .07, 'rubber' if tier < 3 else 'copper')
    mark('steam', x, f, 1.95, .5)


def kiln(x, tier, y=3.1, s=1.0):
    """A brick bottle with a fire in the bottom. In go the cubes, out come bars."""
    bk = ('#8f4a34', '#a9502f', '#b9562f')[tier - 1]; st = steel(tier); tr = shine(tier) if tier > 1 else mat('rust', .5, .2, wear=.8)
    prof = [(1.86, 0), (1.92, .3), (1.92, 1.3), (1.78, 1.9), (1.44, 2.5), (1.02, 3.05), (.78, 3.6), (.74, 4.4)]
    rad = lambda z: next(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) for a, b in zip(prof, prof[1:]) if a[1] <= z <= b[1]); o = turned(prof, mat(bk, .85, wear=.6)); o.location = (x, y, 0)
    cols = [mat(bk, .85, wear=.5), mat(mixc(bk, '#2b1a24', .22), .85, wear=.5), mat(mixc(bk, '#ffb070', .2), .85, wear=.4)]; rnd = random.Random(4); cells = [[], [], []]
    for j in range(20):
        z = .03 + j * .218; n = round(rad(z) * math.pi / .4)
        for i in range(n + 1):
            a = math.pi * (i + (j % 2) * .5) / n
            if abs(math.cos(a) * rad(z)) > .98 or z > 1.98: cells[rnd.choice((0, 0, 1, 2))].append((a, math.pi / n * .46, z, min(4.39, z + .19)))
    for m, cc in zip(cols, cells):
        def make(bm):
            for a, d, lo, hi in cc:
                v = [bm.verts.new((x - math.cos(a + e * d) * (rad(z) + k), y - math.sin(a + e * d) * (rad(z) + k), z)) for k in (-.04, .045) for z in (lo, hi) for e in (-1, 1)]
                for q in ((4, 5, 7, 6), (0, 2, 3, 1), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)): bm.faces.new([v[g] for g in q])
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        joined(make, m, .018)
    for z in (2.02, 3.1, 3.95): cyl(x, y, z, rad(z) + .07, .15, tr, r2=rad(min(4.4, z + .15)) + .07, bevel=.03, seg=56)
    # the mouth
    f = y - 1.9; A = [i * math.pi / 18 for i in range(19)]; arch = lambda r, zb, zc: [(x + math.cos(t) * r, zc + math.sin(t) * r) for t in A] + [(x - r, zb), (x + r, zb)]
    slab(arch(1.02, .1, 1.0), f - .02, .5, st, .05); slab(arch(.82, .32, 1.0), f - .07, .06, glow('#c42a08', (.55, .75, .85)[tier - 1], dark='#2a1a1c'), .01)
    flames(x, f - .12, .34, 1.45, (1.0, 1.25, 1.35)[tier - 1], 6, 4); [ball(x + math.cos(t) * .92, f - .05, 1.0 + math.sin(t) * .92, .05, 'steel') for t in A[1:-1:2]]; box(x, f - .12, .22, 1.9, .3, .14, tr, .03)
    light(x, f - .7, 1.1, (46, 60, 72)[tier - 1], '#ff7a30', 1.0, aim=(x, -1, .4)); light(x, f - .8, 2.3, 18, '#ff8a3a', .8, 'POINT'); mark('fire', x, f - .14, .85, .62, '#ff8a2a'); mark('lamp', x, f - .2, 1.0, 1.2, '#ff7a30'); mark('steam', x, y - .6, 4.2, .4)
    gauge(x, y - rad(2.6) - .06, 2.62, .27, 60); cyl(x, y - rad(2.6) + .06, 2.62, .34, .2, tr, axis='y')


def bars(x, y, tier):
    """What it was all for: clean bars, still warm at the bottom."""
    c = [mat('#e8924a', .22, .75, wear=.1), mat('#d9dee2', .2, .75, wear=.1)]; box(x, y, 0, 1.7, .9, .16, 'wood', .03)
    for j, n in enumerate((4, 3, 2) if tier == 1 else (4, 3, 2, 1)):
        for i in range(n): slab([(x + (i - (n - 1) / 2) * .4 - .19, .17 + j * .25), (x + (i - (n - 1) / 2) * .4 + .19, .17 + j * .25), (x + (i - (n - 1) / 2) * .4 + .13, .4 + j * .25), (x + (i - (n - 1) / 2) * .4 - .13, .4 + j * .25)], y - .4, .8, c[(i + j) % 2], .03)


def tin_flower(x, y, h, c, seed=0):
    """Spoons, a cog and a tin can. Never needs watering."""
    cyl(x, y, 0, .2, .4, mat('#c9d2d6', .3, .5), r2=.23); cyl(x, y, .1, .226, .2, mat(c, .4)); pipe([(x, y, .35), (x + .05, y, h * .6), (x, y, h)], .035, mat('leaf', .4)); m = mat(c, .3, .2, coat=.5)
    for s, z in ((-1, .45), (1, .62)): ball(x + s * .2, y, h * z, .2, mat('leaf', .35, .2), sy=.2, sz=.45)
    for k in range(9): a = k * math.tau / 9 + seed; q = ball(x + math.cos(a) * .27, y - .03, h + math.sin(a) * .27, .15, m, sy=.25, sz=.62); q.rotation_euler.y = -a
    cog(x, y - .1, h, .17, mat('brass', .3, .6), 8, .2, .08)


def bale(x, y, z, s=.95, seed=1, rot=0):
    """A cube of what used to be other things, strapped."""
    rnd = random.Random(seed); box(x, y, z, s * .94, s * .94, s * .94, mat('#77707a', .5, .3, wear=.9), .05, rot); by = {}
    for f in 'fts':
        for i in range(30): by.setdefault(rnd.choice(JUNK), []).append((f, rnd.uniform(-.36, .36) * s, rnd.uniform(.12, .86) * s, rnd.random(), rnd.uniform(.16, .4) * s, rnd.uniform(.12, .3) * s))
    for c, cells in by.items():
        def make(bm):
            for f, u, v, k, w1, w2 in cells:
                e = .03 + .07 * k
                c0, dim = {'f': ((u, -s * .47, v), (w1, e, w2)), 't': ((u, -s / 2 + v, s * .94), (w1, w2, e)), 's': (((s * .47) * (1 if x < Room.w / 2 else -1), u, v), (e, w1, w2))}[f]
                t = rnd.uniform(-.5, .5)
                for vv in bmesh.ops.create_cube(bm, size=1)['verts']:
                    p = Vector((vv.co.x * dim[0], vv.co.y * dim[1], vv.co.z * dim[2]))
                    if f == 'f': p = Vector((p.x * math.cos(t) - p.z * math.sin(t), p.y, p.x * math.sin(t) + p.z * math.cos(t)))
                    vv.co = p + Vector(c0)
        o = joined(make, mat(c, .4, .2, wear=.6), .018); o.location = (x, y, z); o.rotation_euler.z = math.radians(rot)
    for f in (-.24, .24): box(x + f * s, y, z - .005, .06, s * 1.08, s * 1.04, 'ink', .01, rot)


def heap(x, y, z, w, h, seed=1, n=16, s=1.25, d=.6):
    """A pile, biggest at the bottom."""
    rnd = random.Random(seed); g = mat('#8b7f86', .7, .2, wear=.9)
    ball(x, y + .1, z, 1, g, sx=w * .5, sy=d, sz=h * .72)
    for i in range(n):
        f = (i + .5) / n; a = rnd.uniform(-1, 1); px = x + a * w * .47 * (1 - f * .85); pz = z + h * (f * .95) * (1 - .25 * abs(a)) + .06; junk(px, y - d * (.85 - .75 * f) - rnd.random() * .06, pz, i * 5 + seed, s * rnd.uniform(.85, 1.2), rnd.uniform(-.6, .6))


def crusher(x, tier, y=3.1, seed=3):
    """The hero: feed it anything."""
    Y, k = orange(tier), steel(tier); w = 2.7; f = y - .72
    # legs and body, with a hole through it where the teeth are
    for s in (-1, 1):
        box(x + s * 1.12, y, 0, .34, 1.4, 1.2, k, .06); box(x + s * 1.12, f - .02, 1.1, .5, .3, 1.55, Y, .07); box(x + s * 1.12, y + .2, 1.1, .5, 1.0, 1.55, Y, .07)
        for q in range(4): z = 1.22 + q * .37; slab([(x + s * 1.12 - .2, z), (x + s * 1.12 + .2, z + .2), (x + s * 1.12 + .2, z + .36), (x + s * 1.12 - .2, z + .16)], f - .19, .03, 'ink', .004)
    box(x, y, 1.02, w, 1.5, .26, Y, .07); box(x, y + .55, 1.2, w - .6, .2, 1.4, mat('#241d24', .8), 0); box(x, y, 2.5, w + .06, 1.55, .2, Y, .07)
    toothed(x - .47, y - .32, 1.86, .56, .5, mat('steel_blue', .35, .4, wear=.5), turn=.1); toothed(x + .47, y - .32, 1.86, .56, .5, mat('steel_blue', .35, .4, wear=.5), turn=.45)
    light(x, f - .1, 2.4, 6, '#ffcf80', .8)
    for i, (dx, dz, q) in enumerate(((-.1, 2.38, 3), (.17, 2.36, 0), (0, 2.0, 5))): junk(x + dx, y - .45, dz, q, .8, .4)
    # hopper
    def cone(bm):
        a = [(-1.02, -.55), (1.02, -.55), (1.02, .6), (-1.02, .6)]; b = [(-1.55, -.95), (1.55, -.95), (1.55, .85), (-1.55, .85)]
        lo, hi = [bm.verts.new((px, py, 2.68)) for px, py in a], [bm.verts.new((px, py, 3.4)) for px, py in b]
        for i in range(4): bm.faces.new((lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]))
    o = joined(cone, Y); o.location = (x, y, 0); q = o.modifiers.new('s', 'SOLIDIFY'); q.thickness = .09
    for dy, d in ((-.95, .12), (.85, .12)): box(x, y + dy, 3.34, 3.24, d, .13, k, .04)
    for dx in (-1.55, 1.55): box(x + dx, y - .05, 3.34, .12, 1.9, .13, k, .04)
    heap(x, y - .1, 3.3, 2.7, .72, seed, 20, 1.45, .55)
    light(x, y - 1.0, H - .12, 16, '#fff0dc', 2.2, size_y=.4, aim=(x, y, 3.3))
    text('SCRAP', x, y - .87, 2.9, .34, 'ink', .012).rotation_euler.x += .5
    # beacon, buttons, chute
    cyl(x + 1.12, f, 2.7, .12, .08, 'steel_dark'); ball(x + 1.12, f, 2.84, .12, glow('#ff8a2a', 5)); mark('blink', x + 1.12, f - .05, 2.86, .13, '#ff8a2a'); mark('spark', x, f, 1.86, .3, '#ffd27a')
    box(x, f - .03, 1.1, 1.3, .06, .13, 'cream', .02)
    for i, c in enumerate(('red', 'mint', 'amber')): cyl(x - .3 + i * .3, f - .07, 1.165, .05, .06, glow(c, 3), axis='y')
    slab([(x - .75, 1.05), (x + .75, 1.05), (x + .4, .55), (x - .4, .55)], y - .6, 1.0, mat('steel', .4, .3, wear=.6), .03)


def belt(x0, x1, tier, y=2.95, z0=.78, z1=None, items=True, seed=1, gap=.5):
    """A belt, flat or climbing, with scrap riding on it."""
    z1 = z0 if z1 is None else z1; Y = orange(tier) if tier > 1 else mat('steel_blue', .45, wear=.8); L = math.hypot(x1 - x0, z1 - z0); a = math.atan2(z1 - z0, x1 - x0); cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    for h, d, m, up in ((.2, .95, Y, -.16), (.07, .74, mat('rubber', .8), .02)): o = box(cx, y, cz + up - h / 2, L, d, h, m, .04); o.rotation_euler.y = -a
    for ex, ez in ((x0, z0), (x1, z1)): cyl(ex, y, ez - .08, .17, .92, 'steel', axis='y')
    n = int(L / .34)
    for i in range(n): t = (i + .5) / n; cyl(x0 + (x1 - x0) * t, y - .49, z0 + (z1 - z0) * t - .15, .055, .04, 'chrome', axis='y', bevel=.01, seg=18)
    m = max(2, round(L / 1.7))
    for i in range(m):
        t = (i + .35) / (m - .3) if z1 != z0 else (i + .5) / m; lx, lz = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t - .24
        for dy in (-.36, .36): box(lx, y + dy, 0, .11, .11, max(.05, lz), 'steel_dark', .02)
    if items:
        c = int(L / gap)
        for i in range(c): t = (i + .6) / c; junk(x0 + (x1 - x0) * t, y - .08 + .1 * (i % 2), z0 + (z1 - z0) * t + .22, i * 4 + seed, 1.3, -a * .8 + (i % 3 - 1) * .2)


def saved(x, z, tier, w=1.9):
    """The shelf of things nobody had the heart to crush."""
    y = DEPTH - .28; box(x, y, z, w, .5, .07, mat('wood', .6, wear=.5), .02); box(x, y - .26, z - .2, .8, .03, .2, 'cream', .01); text('KEEP', x, y - .285, z - .165, .16, 'red', .005)
    for s in (-1, 1): box(x + s * (w / 2 - .12), DEPTH - .1, z - .2, .06, .2, .2, 'steel_dark', .02)
    b = mat('#b67a45', .95, wear=.5); q = mat('#e0b684', .95); bx = x - w / 2 + .38; zz = z + .07       # the bear
    ball(bx, y, zz + .2, .19, b, sz=1.05); ball(bx, y - .16, zz + .19, .1, q, sy=.5); ball(bx, y - .04, zz + .5, .165, b); ball(bx, y - .19, zz + .46, .07, q); ball(bx, y - .255, zz + .48, .025, 'ink')
    for s in (-1, 1): ball(bx + s * .13, y - .02, zz + .63, .06, b); ball(bx + s * .06, y - .19, zz + .54, .018, 'ink'); ball(bx + s * .18, y - .08, zz + .27, .07, b, sz=1.5); ball(bx + s * .13, y - .2, zz + .07, .085, b, sy=1.3)
    cx = x + .02; box(cx, y, zz, .3, .22, .06, 'wood_dark', .02); cyl(cx, y, zz + .28, .21, .16, 'brass', axis='y'); cyl(cx, y - .09, zz + .28, .17, .02, 'white', axis='y'); pipe([(cx, y - .11, zz + .4), (cx, y - .11, zz + .28), (cx + .09, y - .11, zz + .24)], .012, 'ink', bend=.01)
    for s in (-1, 1): ball(cx + s * .12, y, zz + .5, .065, 'brass', sz=.7)
    gx = x + w / 2 - .4; box(gx, y, zz, .4, .36, .16, 'wood', .03); cyl(gx, y, zz + .16, .16, .03, 'ink'); o = cyl(gx + .06, y - .02, zz + .5, .05, .34, 'brass', r2=.24, axis='x', bevel=.01); o.rotation_euler = (0, math.radians(-55), math.radians(-50)); pipe([(gx + .12, y + .1, zz + .16), (gx + .14, y + .1, zz + .36), (gx + .0, y + .04, zz + .42)], .025, 'brass')


def tyres(x, y, n=3):
    for i in range(n): ring(x + (.04 if i % 2 else -.03), y, .15 + i * .26, .36, .15, mat('#35323a', .8, wear=.4), axis='z')


def dog(x, y, z=0):
    """Made on somebody's lunch breaks. Answers to Rusty."""
    m, c = mat('copper', .3, .5, wear=.3), mat('teal', .35, wear=.3, coat=.3); cyl(x, y, z + .42, .15, .42, c, axis='x', bevel=.04)
    for k in (-.12, .12): cyl(x + k, y, z + .42, .165, .04, 'brass', axis='x')
    for dx in (-.16, .16):
        for dy in (-.09, .09): cyl(x + dx, y + dy, z, .035, .34, 'chrome', seg=14); cyl(x + dx, y + dy, z, .055, .05, 'ink', seg=14)
    pipe([(x + .18, y, z + .46), (x + .28, y, z + .62)], .05, 'chrome'); box(x + .32, y, z + .58, .24, .2, .2, m, .05); box(x + .46, y, z + .59, .14, .14, .1, m, .03); ball(x + .54, y, z + .67, .035, 'ink')
    for dy in (-.08, .08): ball(x + .34, y + dy - .03, z + .72, .035, glow('#ffe08a', 1.6)); o = box(x + .26, y + dy * 1.2, z + .74, .05, .07, .16, 'red', .02); o.rotation_euler.y = -.4
    for i in range(5): ring(x - .25 - i * .025, y, z + .5 + i * .05, .045, .012, 'chrome', axis='z')
    ball(x - .38, y, z + .77, .045, 'red')


def build(bays, tier):
    look = dict(wall=('#858f96', '#9db3c1', '#f4e6c2')[tier - 1], dado=('#7a4a34', '#b2552a', '#c25c28')[tier - 1], trim=('#4a3a38', '#3a3f4a', '#3a4350')[tier - 1], floor=('#6d6a69', '#7d7f82', '#8a8a88')[tier - 1], plan='plates', ceil=('#474a50', '#525d68', '#9fc4bc')[tier - 1], fill='#ffe6c8')
    W, t = shell(bays, look, tier, dado=1.05, beams=False); n = round(W / .3)
    if tier == 3: best(W, ('#efe3cc', '#c9622c'))
    # wavy steel sheets; in the first years they do not match
    many([(W * (i + .5) / n, DEPTH - .03, (H + 1.05) / 2, .14, .08, H - 1.05, 0, i // 4 % 2 if tier == 3 else 0) for i in range(n)], [mat(c, .5, .15, wear=(.8, .4, .15)[tier - 1]) for c in (look['wall'], '#7cc4b8')], .03)  # and in the end somebody has painted them
    if tier == 3: many([(W * (i + 2) / n, DEPTH - .005, (H + 1.05) / 2, W * 4 / n, .03, H - 1.05, 0, 0) for i in range(4, n, 8)], [mat('#7cc4b8', .5, .15, wear=.15)], 0)
    for x, w in ((2.7, 1.9), (12.6, 1.7), (26.6, 1.9), (35.6, 1.5)) if tier == 1 else (): many([(x - w / 2 + (i + .5) * w / 6, DEPTH - .08, 2.55 + .5 * (x > 20), w / 9, .08, 1.7, 0, 0) for i in range(6)], [mat('rust', .7, .1, wear=.9)], .03); box(x, DEPTH - .06, 1.7 + .5 * (x > 20), w, .05, 1.7, mat('rust', .7, .1, wear=.9), .01)
    for x in (.14, 13.0, W - 9.9, W - .14): box(x, DEPTH - .16, 0, .3, .32, H, steel(tier), .05)
    crane(.3, 17.6, tier); crane(20.6, W - .3, tier)
    # left: the hill, a car on its way to it, and the climb to the teeth
    hill(4.75, 3.2, 6.0, 2.75, 4, (110, 130, 130)[tier - 1])
    fridge(3.25, 2.75, 1.02, 1.15, -14); washer(6.35, 2.55, .62, 1.12, 12); tub(4.95, 2.95, 2.62, 1.15, -9); bicycle(4.85, 2.35, 1.42, 1.05, -8, 'red'); ring(2.25, 2.45, .5, .4, .17, 'rubber'); cog(5.95, 2.7, 1.72, .5, orange(tier), 10, .2); cyl(7.4, 2.75, 1.0, .42, .8, mat('blue', .35, wear=.6, coat=.3), axis='y', bevel=.06); ring(7.4, 2.34, 1.0, .36, .03, 'steel'); junk(6.95, 2.6, 1.72, 6, 2.0, .2); cog(4.15, 2.3, .55, .42, mat('copper', .35, .5, wear=.4), 9, .5)
    old_car(9.55, 3.2, tier); trolley(9.55, tier, 3.5); cyl(9.55, 2.6, 3.24, .7, .24, mat('red', .35, wear=W1[tier] * .7, coat=.4), bevel=.07); cyl(9.55, 2.6, 3.17, .62, .1, 'steel'); cyl(9.55, 2.6, 3.46, .16, .2, 'steel')
    belt(10.4, 14.35, tier, z0=.62, z1=3.55, y=3.3, gap=.55); crusher(15.35, tier)
    # right: squeezed, stacked, lifted, melted, and shining
    press(23.35, tier)
    for bx, bz, k in ((26.1, 0, 5), (27.1, 0, 7), (28.1, 0, 8), (26.6, .95, 9), (27.6, .95, 12))[:5 if tier > 1 else 4]: bale(bx, 3.35, bz, .92, k, (k % 3 - 1) * 4)
    if tier == 3: saved(26.9, 2.72, tier, 2.2)
    trolley(29.95, tier, 3.4, w=.3); hook(29.95, tier, 2.72); bale(29.95, 2.6, 1.42, .98, 21, 6)
    for s in (-1, 1): pipe([(29.95 + s * .5, 2.6, 2.32), (29.95, 2.6, 2.7)], .035, 'rubber')
    kiln(33.2, tier); bars(35.95, 2.8, tier)
    if tier == 3:
        for x, h, c, k in ((1.55, 1.7, '#ef7a3a', 0), (2.05, 1.35, '#f2c14a', 1), (7.95, 1.5, '#e2554a', 2), (12.1, 1.55, '#f2c14a', .5), (25.35, 1.75, '#f2c14a', .3), (W - 1.15, 1.75, '#e2554a', 0), (W - .65, 1.35, '#f2c14a', 1)): tin_flower(x, 1.9 if x not in (12.1, 25.35) else 2.3, h, c, k)
        for x in [1.1 + i * .82 for i in range(20)] + [21.4 + i * .82 for i in range(20)]: ball(x, 2.35, 3.84, .06, glow('#ffdf9a', 8))
        front(dog, 2.35, .3)
    for x in (1.7, 7.6, 12.3, 25.4, 31.2, 36.4) if tier > 1 else (1.7, 12.3, 25.4, 36.4): bell_lamp(x, 1.5, .55, power=(48, 56, 64)[tier - 1], shade='steel_dark' if tier == 1 else 'orange' if tier == 2 else 'brass')
    for x in (4.6, 9.6, 15.0, 23.4, 28.4, 34.0): light(x, .9, H - .25, (34, 44, 54)[tier - 1], '#ffe9cf', 3.2, size_y=.6, aim=(x, 3.8, 1.6))
    front(tyres, W - .62 if tier < 3 else .62, .3, 2)
    A = [(3.3, 'work', 1), (7.3, 'carry', 1), (12.3, 'work', 1), (15.4, 'tend', 1), (23.4, 'work', 1), (26.7, 'carry', 1), (31.2, 'read', 1), (36.2, 'hammer', 1),
         (1.6, 'read', 2), (13.9, 'tend', 2), (25.1, 'tend', 2), (28.4, 'work', 2), (5.3, 'work', 3), (17.0, 'read', 3), (21.7, 'read', 3), (34.7, 'tend', 3)]
    for x, a, least in A:
        if tier >= least: post(x, a, flip=x in (3.3, 15.4, 25.1, 26.7, 36.2, 34.7))
