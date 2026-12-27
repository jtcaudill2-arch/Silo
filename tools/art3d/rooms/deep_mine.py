"""deep_mine: raw rock with teal crystal in it, timber props, a great yellow drill and an ore cart on rails."""
import bpy
import bmesh
from mathutils import Matrix, Vector, noise

import kit
from props import *
from rooms.generator_hall import paint, rivets, stripes, plate, mug, toolbox, coils_of_cable

ROCK = ('#453a4a', '#7e7484', '#b5a49c')         # crease, body, where the light has bleached it
SEAM, GOLD, TEAL = '#a5714a', '#f0b840', '#5fd6c8'


# -------------------------------------------------------------- the rock ---
def lump(p, s=0.8):
    """0 in the cracks between boulders, 1 on top of one."""
    d = noise.voronoi(Vector(p) * s)[0]; h = min(1.0, (d[1] - d[0]) * 2.1); return 1 - (1 - h) ** 2.2


def lerp(a, b, t):
    t = min(1, max(0, t)); return tuple(x + (y - x) * t for x, y in zip(a, b))


def rock_mat():
    if 'rock' in kit._mats: return kit._mats['rock']
    m = bpy.data.materials.new('rock'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = .8
    a = n.new('ShaderNodeVertexColor'); a.layer_name = 'c'; l.new(a.outputs['Color'], b.inputs['Base Color'])
    co = n.new('ShaderNodeTexCoord'); f = n.new('ShaderNodeTexNoise'); f.inputs['Scale'].default_value = 5; f.inputs['Detail'].default_value = 4; bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .25; bp.inputs['Distance'].default_value = .06
    l.new(co.outputs['Object'], f.inputs['Vector']); l.new(f.outputs['Fac'], bp.inputs['Height']); l.new(bp.outputs['Normal'], b.inputs['Normal'])
    kit._mats['rock'] = m; return m


def tint(p, h, floor=False):
    """The colour of the rock at p: dark in the cracks, a rusty seam running through it."""
    c0, c1, c2 = (kit.rgb(c)[:3] for c in (ROCK if not floor else ('#4a3c42', '#7d6f70', '#a5937f')))
    v = noise.noise(Vector(p) * .55) * .5 + .5; c = lerp(c1, c2, (v - .45) * 1.6 + h * .15)
    s = p[2] - 2.0 - .5 * noise.noise(Vector((p[0] * .35, p[1] * .3, 3))) * 2 - .06 * p[0] % 1.2
    if not floor and abs(s) < .28: c = lerp(c, kit.rgb(SEAM)[:3], (1 - abs(s) / .28) * .75)
    return lerp(c0, c, .15 + h * 1.1)


def sheet(nu, nv, at, amp, floor=False, s=.8):
    """A skin of boulders. at(u, v) gives a point and the way it bulges."""
    me = bpy.data.meshes.new('rock'); bm = bmesh.new(); lay = bm.loops.layers.color.new('c'); V, K = [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            p, d = at(i / nu, j / nv); h = lump(p, s); big = noise.noise(Vector(p) * .5) * .5 + .3
            q = Vector(p) + Vector(d) * amp(p) * (h * .55 + big * .8); V.append(bm.verts.new(q)); K.append((*tint(p, h, floor), 1))
    k = nu + 1
    for j in range(nv):
        for i in range(nu):
            a = (j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i); f = bm.faces.new([V[x] for x in a])
            for lp, x in zip(f.loops, a): lp[lay] = [min(1, max(0, c)) ** (1 / 2.2) for c in K[x]]
    bm.to_mesh(me); bm.free(); return kit._add(bpy.data.objects.new('rock', me), rock_mat())


def wall_y(x, z):
    """How far back the rock is at x, z, so a crystal can be seated on it."""
    p = (x, DEPTH + .25, z); return p[1] - .85 * (lump(p) * .55 + (noise.noise(Vector(p) * .5) * .5 + .3) * .8)


def cave(bays, tier):
    """Floor, walls and roof cut out of the rock."""
    W = bays * BAY; Room.w = W; D = DEPTH; g = .14; out = mat(ROCK[0], .9)
    for a in ((W / 2, D + .7, -.4, W + 3, .5, H + 1.2), (-.75, D / 2, -.4, .5, D + 1.4, H + 1.2), (W + .75, D / 2, -.4, .5, D + 1.4, H + 1.2), (W / 2, D / 2, -.6, W + 3, D + 1.4, .3), (W / 2, D / 2, H + .35, W + 3, D + 1.4, .3)): box(*a, out, 0)
    fade = lambda p: .55 * min(1, max(0, p[1] + .05) / .9)
    sheet(round(W / g) + 6, 36, lambda u, v: ((-.3 + u * (W + .6), D + .25, -.2 + v * (H + .5)), (0, -1, 0)), lambda p: .85)
    for s in (0, 1): sheet(34, 36, lambda u, v: ((-.02 if s == 0 else W + .02, -.12 + u * (D + .4), -.2 + v * (H + .5)), (1 if s == 0 else -1, 0, 0)), fade)
    sheet(round(W / .16), 28, lambda u, v: ((-.1 + u * (W + .2), -.12 + v * (D + .4), H + .02), (0, 0, -1)), lambda p: .55 * min(1, max(0, p[1]) / 1.9))
    sheet(round(W / .14), 32, lambda u, v: ((-.1 + u * (W + .2), -.12 + v * (D + .4), -.02), (0, 0, 1)), lambda p: .04 + .22 * max(0, p[1] - 2.6), True, 1.3)
    rnd = random.Random(bays)
    for i in range(bays * 16):
        y = rnd.uniform(2.2, 3.8); r = rnd.uniform(.04, .13); boulder(rnd.uniform(.3, W - .3), y, .02 + .1 * max(0, y - 2.6), r)
    for s in (0, 1):                                              # a way through to the next room, framed in timber
        x = 0.0 if not s else W; d = 1 if not s else -1; tm = mat('wood_dark', .7, wear=.7)
        box(x + d * .30, 1.35, 0, .5, 1.75, 3.0, mat('#2f2129', .9), .08); box(x + d * .46, 1.35, .06, .26, 1.3, 2.7, mat('#7c5a44', .7, wear=.7), .05)
        for yy in (.95, 1.35, 1.75): box(x + d * .59, yy, .1, .02, .03, 2.6, 'ink', 0)
        for z in (.55, 2.1): box(x + d * .6, 1.35, z, .06, 1.25, .14, 'steel_dark', .02)
        for yy in (.52, 2.18): box(x + d * .42, yy, 0, .4, .26, 3.05, tm, .05)
        box(x + d * .42, 1.35, 3.0, .46, 2.15, .3, tm, .05); box(x + d * .64, .9, 1.2, .06, .1, .3, 'brass', .02)
    return W


def boulder(x, y, z, r, seed=None, c=None):
    """One loose stone."""
    seed = x * 7.3 + y * 3.1 if seed is None else seed
    def make(bm):
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r)
        for v in bm.verts: h = lump(v.co / r * .7 + Vector((seed, 0, 0)), 1.1); v.co *= .82 + .3 * h
    o = kit._mesh('stone', make); o.location = (x, y, z + r * .55); o.rotation_euler = (seed, seed * 2, 0); return kit._add(o, mat(c or '#7e7484', .85, wear=1.0, scale=.6 / r))


def crystal(x, y, z, s=.4, n=5, c=TEAL, up=(0, -.5, 1), lit=1.0, seed=0):
    """A spray of six-sided crystals growing the way `up` points."""
    rnd = random.Random(seed + round(x * 11 + z * 5)); m = glow(c, .42 * lit, dark=mixc(c, '#ffffff', .12)); pale = glow('#c9fff6', .75 * lit, dark='#c9fff6'); u = Vector(up).normalized()
    for i in range(n):
        d = (u + Vector((rnd.uniform(-.9, .9), rnd.uniform(-.35, .1), rnd.uniform(-.55, .55))) * (i > 0)).normalized(); L = s * (1.45 if i == 0 else rnd.uniform(.6, 1.05)); r = L * .15
        def make(bm):
            R = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
            bmesh.ops.create_cone(bm, segments=6, radius1=r * .7, radius2=r, depth=L * .72, matrix=R @ Matrix.Translation((0, 0, L * .36)), cap_ends=True); bmesh.ops.create_cone(bm, segments=6, radius1=r, radius2=0, depth=L * .3, matrix=R @ Matrix.Translation((0, 0, L * .87)), cap_ends=True)
        o = kit._mesh('crystal', make); o.location = (x, y, z); kit._add(o, pale if i == 1 else m, smooth=False)


def nugget(x, y, z, r):
    """A knob of gold in the rock."""
    def make(bm):
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
        for v in bm.verts: v.co *= .8 + .45 * lump(v.co / r * .8 + Vector((x * 5, z, 0)), 1.2)
    o = kit._mesh('nugget', make); o.location = (x, y, z); return kit._add(o, mat(GOLD, .25, .5, coat=.3))


def chunk(x, y, z, r=.16, seed=0):
    """A lump of ore: plum rock with a crystal and a fleck of gold."""
    boulder(x, y, z, r, seed or None, '#85788a'); k = round((x + y + z) * 40) % 3
    if k == 0: crystal(x, y - r * .5, z + r * .9, r * 1.3, 3, up=(.2, -.6, 1), lit=.9)
    elif k == 1: nugget(x + r * .3, y - r * .7, z + r * .75, r * .42)


def heap(x, y, z, w, h, r=.18, n=None, seed=2):
    """A pile of ore."""
    rnd = random.Random(seed + round(x * 3)); n = n or round(w * h * 26)
    for i in range(n):
        f = rnd.random() ** 1.3; q = z + h * f; s = w / 2 * (1 - f) ** .8; chunk(x + rnd.uniform(-1, 1) * s, y + rnd.uniform(-.6, .35) * min(s, .7), q - r * .3, r * rnd.uniform(.7, 1.15), i + 1)


def vein(x0, z0, x1, z1, tier, seed=0):
    """Crystal and gold in a line across the back wall."""
    rnd = random.Random(seed + 5); n = max(3, round(abs(x1 - x0) * 1.5)); lit = (.75, 1.0, 1.4)[tier - 1]
    for i in range(n):
        f = (i + .5) / n; x = x0 + (x1 - x0) * f; z = z0 + (z1 - z0) * f + .22 * math.sin(f * 7 + seed)
        crystal(x, wall_y(x, z) + .05, z, rnd.uniform(.32, .52), 5, up=(rnd.uniform(-.6, .6), -.7, rnd.uniform(.4, 1)), lit=lit, seed=i)
        for k in range(2): u, v = x + rnd.uniform(.25, .5) * (1 if k else -1), z + rnd.uniform(-.25, .2); nugget(u, wall_y(u, v), v, rnd.uniform(.07, .14))
    light((x0 + x1) / 2, DEPTH - 1.0, (z0 + z1) / 2, 5 * lit * n ** .5, TEAL, .6, 'POINT')


# ------------------------------------------------------------- made things ---
def props_(x, tier, y=3.55):
    """A pit prop: two posts and a lintel running back into the rock. Timber, or painted steel at the best."""
    if tier == 3:
        m = paint('orange', tier); d = 'steel_dark'
        box(x, y, 0, .34, .12, H, m, .02); [box(x + s * .16, y, 0, .06, .34, H, m, .02) for s in (-1, 1)]; box(x, 2.0, H - .36, .3, 3.6, .34, m, .03)
        rivets([(x, y - .08, z) for z in (.4, .7, 3.2, 3.5, 3.8)], .05, d); box(x, y - .06, 0, .6, .5, .14, d, .03)
    else:
        m = mat('#9a6a40', .75, wear=.8 if tier == 1 else .5); cyl(x, y, 0, .19, H, m, bevel=.03, r2=.17); cyl(x + .02, 2.0, H - .2, .17, 3.7, m, axis='y', bevel=.03)
        for z in (1.0, 2.9): cyl(x, y, z, .205, .1, 'steel_dark' if tier > 1 else mat('#c9b48c', .9), bevel=.02)
        for s in (-1, 1): pipe([(x + s * .12, y - .05, 3.35), (x + s * .75, y - .05, H - .05)], .1, m)


def lintel(x0, x1, tier, y=3.5):
    if tier == 3: box((x0 + x1) / 2, y, H - .4, x1 - x0, .3, .26, paint('orange', tier), .03); return
    m = mat('#8c5e38', .75, wear=.8 if tier == 1 else .5); cyl((x0 + x1) / 2, y, H - .28, .18, x1 - x0, m, axis='x', bevel=.03)


def festoon(x0, x1, tier, y=2.4):
    """Bulbs on a sagging cable."""
    n = max(2, round((x1 - x0) / 1.6)); P = [(x0 + (x1 - x0) * i / (2 * n), y, H - .3 - (.32 if i % 2 else 0)) for i in range(2 * n + 1)]; pipe(P, .025, 'rubber', bend=.5)
    for i in range(n):
        x = x0 + (x1 - x0) * (i + .5) / n; z = H - .52; cyl(x, y, z - .12, .06, .14, 'ink'); ball(x, y, z - .22, .115, glow('#ffd08a', 14)); light(x, y, z - .4, (36, 44, 52)[tier - 1], '#ffd2a0', .35, 'POINT'); mark('lamp', x, y, z - .22, .3, '#ffc873')


def rails(x0, x1, y=1.95, g=.5):
    m = mat('#8c5e38', .8, wear=.8); st = mat('steel', .3, .7, wear=.4)
    for i in range(round((x1 - x0) / .62)): box(x0 + .3 + i * .62, y, 0, .2, g * 2 + .35, .07, m, .02, (i * 37 % 7) - 3)
    for s in (-1, 1): box((x0 + x1) / 2, y + s * g / 2 * 1.3, .07, x1 - x0, .07, .09, st, .015)


def cart(x, tier, y=1.95, c='#c2492e', full=True):
    """An ore tub on four wheels."""
    m = paint(c, tier, dull='#6b5a4a'); d = mat('steel_dark', .45, .4, wear=.5)
    o = slab([(x - .5, .42), (x + .5, .42), (x + .78, 1.12), (x - .78, 1.12)], y - .5, 1.0, m, .06); box(x, y, 1.08, 1.68, 1.12, .1, d, .03)
    for s in (-1, 1): slab([(x + s * .3 - .045, .44), (x + s * .3 + .045, .44), (x + s * .46 + .05, 1.08), (x + s * .46 - .05, 1.08)], y - .55, .06, d, .01)
    box(x, y, .3, 1.15, .7, .14, d, .03)
    for s in (-1, 1):
        for yy in (-.34, .34): cyl(x + s * .36, y + yy, .3, .19, .1, 'steel', axis='y'); cyl(x + s * .36, y + yy - .06, .3, .07, .06, 'brass', axis='y')
    rivets([(x + a * .13, y - .53, .52) for a in range(-3, 4)], .03, 'steel')
    if full: heap(x, y, 1.0, 1.5, .5, .2, 16, 4)


def drill(x, tier, flip=1, y=3.0, s=1.0):
    """The hero: a crawler with a bit as big as a person. x is its middle; it bites to the right, or left with flip=-1."""
    f = flip; am = paint('#f2a92c', tier, dull='#7a5a3c'); d = mat('steel_dark', .4, .4, wear=.45); st = mat('#aab4ba', .25, .7, wear=.3); zc = 1.85
    X = lambda u: x + f * u * s
    # tracks
    L = 2.5 * s; tx = X(-.75)
    slab([(tx - L / 2 + .28, .02), (tx + L / 2 - .28, .02), (tx + L / 2, .3), (tx + L / 2, .52), (tx + L / 2 - .28, .8), (tx - L / 2 + .28, .8), (tx - L / 2, .52), (tx - L / 2, .3)], y - .95, .5, mat('rubber', .7, wear=.3), .12)
    for k in range(5): cyl(tx - L / 2 + .36 + k * (L - .72) / 4, y - .97, .41, .23, .1, st, axis='y'); cyl(tx - L / 2 + .36 + k * (L - .72) / 4, y - 1.03, .41, .08, .06, am, axis='y')
    for k in range(9): box(tx - L / 2 + .3 + k * (L - .6) / 8, y - .72, .78, .12, .5, .07, d, .02)
    # body, engine deck, cab
    box(X(-.8), y, .75, 2.7 * s, 1.5, .95, am, .16); stripes(X(-.8), y - .77, .84, 2.3 * s, .24)
    box(X(-1.45), y, 1.6, 1.15 * s, 1.3, 1.5, am, .18); box(X(-1.45), y, 3.06, 1.3 * s, 1.45, .13, d, .05)
    box(X(-1.42), y - .66, 1.95, .8 * s, .06, .85, mat('#27333a', .3), .08); box(X(-1.42), y - .68, 2.0, .7 * s, .05, .75, glow('#ffdf9c', (.9, 1.2, 1.7)[tier - 1]), .07); box(X(-1.42), y - .71, 2.0, .05, .04, .75, d, .01)
    cyl(X(-1.0), y - .35, 3.2, .1, .16, glow('orange', 6)); mark('blink', X(-1.0), y - .35, 3.28, .12, 'orange'); mark('lamp', X(-1.42), y - .7, 2.4, .5, '#ffdf9c')
    for k in range(4): box(X(-.45 + k * .19), y - .76, 1.22, .09, .05, .36, 'ink', .02)
    pipe([(X(-.35), y + .2, 1.6), (X(-.35), y + .2, 3.1)], .1, d); cyl(X(-.35), y + .2, 2.2, .16, .6, mat('steel', .3, .6, wear=.3)); mark('steam', X(-.35), y + .1, 3.2, .3)
    # arm and chuck
    cyl(X(.35), y, zc, .52 * s, 1.0 * s, am, axis='x', bevel=.08); [cyl(X(q), y, zc, .57 * s, .1, d, axis='x') for q in (.1, .5)]; cyl(X(.92), y, zc, .7 * s, .36, d, axis='x', bevel=.06); cyl(X(1.12), y, zc, .92 * s, .16, st, axis='x')
    for k in range(9): a = k * .7; ball(X(1.0), y - math.sin(a) * .72 * s, zc + math.cos(a) * .72 * s, .06, 'brass')
    pipe([(X(-.6), y - .5, 1.65), (X(-.2), y - .72, 2.35), (X(.4), y - .6, 2.5), (X(.75), y - .5, 2.2)], .05, 'rubber', bend=.4); pipe([(X(-.3), y - .6, 1.2), (X(.6), y - .62, 1.1), (X(.8), y - .5, 1.4)], .09, st)
    # the bit: a cone with a thread cut round it and teeth on the thread
    x0, x1, R = 1.2, 2.75, .86 * s
    o = cyl(X((x0 + x1) / 2), y, zc, R, (x1 - x0) * s, st, axis='x', r2=.05, bevel=.02)
    if f < 0: o.rotation_euler = (0, -math.pi / 2, 0)
    n = 90; T = 3.2; cu = bpy.data.curves.new('thread', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .085 * s; cu.bevel_resolution = 4; sp = cu.splines.new('POLY'); sp.points.add(n)
    for i in range(n + 1):
        t = i / n; r = R * (1 - t) + .05 * t + .02; a = t * T * 2 * math.pi; sp.points[i].co = (X(x0 + (x1 - x0) * t), y - math.cos(a) * r, zc + math.sin(a) * r, 1); sp.points[i].radius = 1.15 - .6 * t
        if i % 5 == 2 and t < .9 and math.cos(a) > -.2: ball(X(x0 + (x1 - x0) * t), y - math.cos(a) * (r + .06), zc + math.sin(a) * (r + .06), .075 * (1.2 - .6 * t), mat('brass', .3, .7))
    kit._add(bpy.data.objects.new('thread', cu), mat('#7d8890', .3, .6), smooth=False)
    light(X(.9), y - 1.4, 3.0, 26, '#ffd9a0', .4, aim=(X(2.6), y, 1.7)); mark('spark', X(2.7), y - .3, zc, .4)
    return X(2.75), zc


def face(x, z, y=3.1, r=1.1, flip=1, seed=1):
    """The rock the drill is eating: a shoulder of the cave coming forward, broken where the bit goes in."""
    rnd = random.Random(seed); k = r / 1.1
    for i, (dx, dy, dz, q) in enumerate(((.75, .3, .55, .85), (1.15, .5, 1.5, .85), (.95, .45, 2.45, .8), (.6, .5, 3.35, .75), (.35, -.15, .35, .5), (.55, -.1, 2.75, .42), (.62, -.3, 1.15, .4), (1.3, -.1, .45, .5))):
        boulder(x + flip * dx * k, y + dy, dz - q * .55, q * (.6 + .4 * k), i * 1.7 + seed, ('#7e7484', '#8c7f8c', '#6f6778')[i % 3])
    for i in range(5): a = -1.2 + i * .6; boulder(x + flip * (.05 + rnd.uniform(0, .2)), y - .35 + rnd.uniform(-.2, .2), z + math.sin(a) * 1.0 * k - .1, rnd.uniform(.12, .2), i + seed, '#b5a49c')
    for i, (dx, dz) in enumerate(((.95, .95), (.85, 0), (.5, 1.35))): crystal(x + flip * dx * k, y - .32 - .1 * (i == 1), z + dz, .5, 6, up=(-flip * .5, -.8, .7), lit=1.1, seed=i)


def mole(x, z, y=DEPTH - .45):
    """Somebody else who digs."""
    ball(x, y + .16, z, .3, mat('#1f151b', .95), sx=1.15, sy=.4); f = mat('#6b4f4a', .85); ball(x, y, z - .06, .19, f, sy=.8, sz=1.05); ball(x, y - .17, z - .07, .1, mat('#a88072', .8), sx=1.1, sz=.8); ball(x, y - .27, z - .04, .04, 'pink')
    for s in (-1, 1): ball(x + s * .075, y - .15, z + .035, .017, 'ink'); ball(x + s * .17, y - .12, z - .2, .06, 'pink', sy=.8)
    dome(x, y, z + .05, .185, mat('amber', .3, coat=.5), .8); cyl(x, y, z + .045, .21, .025, mat('amber', .3, coat=.5)); ball(x, y - .17, z + .12, .04, glow('#fff0c0', 6))


def pick(x, z, y=3.35, rot=18):
    a = math.radians(rot); ux, uz = math.sin(a), math.cos(a); L = 1.1; pipe([(x, y, z), (x + ux * L, y + .15, z + uz * L)], .04, 'wood'); tx, tz = x + ux * L * .95, z + uz * L * .95
    pipe([(tx - uz * .42 - ux * .14, y + .1, tz + ux * .42 - uz * .14), (tx, y + .1, tz + .02), (tx + uz * .42 - ux * .14, y + .1, tz - ux * .42 - uz * .14)], .045, mat('steel', .3, .6), bend=.4)


def helmet(x, z, y=3.35, c='yellow'):
    dome(x, y, z, .2, mat(c, .3, coat=.6), .85); cyl(x, y - .04, z - .01, .245, .03, mat(c, .3, coat=.6)); cyl(x, y - .19, z + .1, .06, .06, glow('#fff0c0', 5), axis='y')


def belt(x0, z0, x1, z1, tier, y=3.15):
    """A sloping belt carrying ore up and away."""
    f = 1 if x1 > x0 else -1; d = mat('steel_dark', .4, .4, wear=.4); am = paint('#f2a92c', tier, dull='#7a5a3c'); L = math.hypot(x1 - x0, z1 - z0); a = math.atan2(z1 - z0, x1 - x0); ux, uz = math.cos(a), math.sin(a)
    P = lambda t, h: (x0 + ux * L * t - uz * h * f, z0 + uz * L * t + ux * h * f)
    slab([P(0, 0), P(1, 0), P(1, .1), P(0, .1)], y - .42, .84, mat('rubber', .7), .02)
    for yy in (y - .5, y + .42): slab([P(0, -.12), P(1, -.12), P(1, .2), P(0, .2)], yy, .08, am, .02)
    for t in (0, 1): px, pz = P(t, 0); cyl(px, y, pz, .19, .95, d, axis='y')
    for t in (.12, .5, .88): px, pz = P(t, -.1); box(px, y - .4, 0, .12, .1, pz, d, .02) if pz > .2 else None; box(px, y + .3, 0, .12, .1, pz, d, .02) if pz > .2 else None
    n = round(L / .42)
    for i in range(n): px, pz = P((i + .5) / n, .1); chunk(px, y - .05, pz, .17 if i % 2 else .21, i * 3 + 1)


def skip(x, z, y=3.1, r=.46):
    """The bucket the belt fills, on its chain to the floors above."""
    m = mat('steel_blue', .4, .4, wear=.6); cyl(x, y, z, r * .8, .8, m, r2=r, bevel=.05)
    for k in (.08, .7): cyl(x, y, z + k, r * (.86 if k < .5 else 1.03), .09, 'steel_dark')
    pipe([(x - r, y, z + .72), (x - r * .8, y, z + 1.35), (x, y, z + 1.6), (x + r * .8, y, z + 1.35), (x + r, y, z + .72)], .035, 'steel', bend=.2); heap(x, y, z + .7, r * 1.7, .3, .16, 9, 2)
    for i in range(int((H - z - 1.6) / .13) + 1): ring(x, y, z + 1.66 + i * .13, .07, .02, 'steel', axis='y' if i % 2 else 'x')


def floodlight(x, y=2.6, z=2.0, aim=(0, 4, 2)):
    for a in (.5, 2.6, 4.7): pipe([(x, y, z - .5), (x + math.cos(a) * .42, y + math.sin(a) * .42, 0)], .03, 'steel_dark')
    cyl(x, y, z - .6, .035, .6, 'steel_dark'); cyl(x, y - .05, z + .1, .26, .22, mat('amber', .4, wear=.3), axis='y'); cyl(x, y - .18, z + .1, .21, .04, glow('#ffe6b0', 9), axis='y'); light(x, y - .4, z + .1, 22, '#ffdc9c', .3, 'POINT'); mark('lamp', x, y - .2, z + .1, .3, '#ffe6b0')


def build(bays, tier):
    W = cave(bays, tier); c1 = '#c2492e'
    if bays == 1:
        drill(2.35, tier, s=.84); face(4.55, 1.85, r=.9); props_(.95, tier); lintel(.5, 5.9, tier); festoon(.3, W - .3, tier); vein(2.6, 3.6, 5.6, 3.0, tier)
        helmet(1.0, 2.35, 3.2); post(1.2, 'tend'); post(2.9, 'hammer'); post(5.0, 'hammer')
        front(chunkpile, 5.55, .35)
    elif bays == 2:
        rails(.3, W - .3); drill(2.75, tier); face(5.35, 1.85); vein(6.6, 3.0, 11.4, 2.3, tier); vein(1.6, 3.2, 3.4, 3.6, tier, 2)
        cart(8.7, tier, c=c1); cart(10.65, tier, c='#3f7f86', full=tier > 1) if tier > 1 else heap(10.9, 3.3, 0, 2.0, 1.1, .24)
        for x in (.95, 6.9, W - .95): props_(x, tier)
        lintel(.5, 6.7, tier); lintel(6.9, W - .5, tier); festoon(.3, 6.5, tier); festoon(6.6, W - .3, tier); mole(9.0, 1.75); pick(11.35, .9, 3.2, -14); helmet(6.9, 2.5, 3.3)
        post(1.25, 'tend'); post(3.4, 'work'); post(5.1, 'hammer'); post(7.6, 'hammer'); post(9.6, 'carry'); post(11.5, 'hammer', flip=True)
        front(chunkpile, 7.0, .3)
    elif bays == 3:
        rails(.3, W - .3); drill(8.75, tier); face(11.5, 1.85); belt(6.1, .75, 3.05, 2.55, tier); skip(2.5, 1.35); heap(6.25, 3.2, 0, 1.3, .7, .22)
        vein(3.6, 3.3, 5.9, 2.7, tier, 3); vein(6.6, 3.5, 9.8, 3.75, tier, 1); vein(13.0, 3.0, 18.0, 2.2, tier); heap(17.6, 3.3, 0, 1.8, 1.0, .24)
        cart(14.3, tier, c=c1); cart(16.25, tier, c='#3f7f86') if tier > 1 else pick(16.4, .7, 3.25, 16)
        for x in (.95, 6.35, 12.95, W - .95): props_(x, tier)
        lintel(.5, 6.2, tier); lintel(6.4, 12.8, tier); lintel(13.0, W - .5, tier)
        for i in range(3): festoon(i * BAY + .3, i * BAY + 6.1, tier)
        mole(15.3, 1.9); helmet(12.95, 2.5, 3.3); floodlight(3.9, 2.6, 1.35) if tier > 1 else None
        post(1.3, 'talk'); post(3.0, 'read'); post(5.2, 'carry', flip=True); post(7.2, 'tend'); post(8.9, 'work'); post(11.2, 'hammer'); post(13.3, 'hammer'); post(15.4, 'carry'); post(17.6, 'hammer', flip=True)
        front(chunkpile, 12.4, .3); front(toolbox, 6.2, .3, 0, 'teal', .9)
    else:
        rails(.3, W - .3); drill(3.3, tier); face(6.0, 1.85); drill(W - 3.3, tier, -1); face(W - 6.0, 1.85, flip=-1, seed=4); belt(8.6, .7, 12.0, 2.45, tier); belt(17.0, .7, 13.6, 2.45, tier); skip(12.8, 1.2, 2.9, .55)
        heap(8.4, 3.2, 0, 1.2, .7, .22); heap(17.2, 3.2, 0, 1.2, .7, .22); vein(7.6, 3.4, 11.4, 3.5, tier, 1); vein(14.2, 3.5, 18.0, 3.3, tier, 2); vein(1.6, 3.2, 3.4, 3.6, tier, 2); vein(22.2, 3.6, 24.0, 3.2, tier, 5)
        cart(10.2, tier, c=c1); cart(15.6, tier, c='#3f7f86')
        for x in (.95, 7.3, 12.8, W - 7.3, W - .95): props_(x, tier)
        for i in range(4): lintel(i * BAY + .4, i * BAY + 6.0, tier); festoon(i * BAY + .3, i * BAY + 6.1, tier)
        mole(9.2, 1.9); helmet(7.3, 2.5, 3.3); pick(18.6, .7, 3.25, 14)
        post(1.3, 'tend'); post(3.6, 'work'); post(5.6, 'hammer'); post(7.7, 'talk'); post(9.3, 'carry'); post(11.3, 'read'); post(14.3, 'read', flip=True); post(16.5, 'carry', flip=True); post(18.0, 'hammer'); post(20.0, 'hammer', flip=True); post(22.0, 'work', flip=True); post(24.3, 'tend', flip=True)
        front(chunkpile, 7.0, .3); front(toolbox, 19.0, .3, 0, 'teal', .9)


def chunkpile(x, y):
    for i, (dx, r) in enumerate(((-.26, .2), (.2, .24), (0, .15), (.45, .13))): chunk(x + dx, y - .04 * i, 0, r, i + 2)
