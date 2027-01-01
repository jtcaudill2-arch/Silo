"""park: a meadow under a painted sky: an old oak with swings, a round sun, a pond with a red bridge, a willow and a cherry tree.

By night it is the same place to the last blade of grass, so that the one picture
can turn slowly into the other: the paint goes dark and has stars in it, the sun
becomes the moon, and the lamps are all the light there is."""
import bpy
from mathutils import Vector, noise

import kit
from props import *
from rooms.deep_mine import boulder

GRASS = ('#2f7a34', '#58a83c', '#9bd45a')
OAK, WILLOW, CHERRY = ('#1f6334', '#469a3c', '#a4d957'), ('#3f8a3c', '#86bf48', '#d3ea7c'), ('#c2507e', '#f08fb4', '#ffd9e4')
POND = (26.1, 2.72, 3.5, 1.12)          # middle x, middle y, half width, half depth


NIGHT = False                           # set by build


# ------------------------------------------------------------ coloured skins ---
def dusk(c, t=.72):
    """A colour of the painted wall, as it looks at this hour."""
    return mixc(c, '#101a44', t) if NIGHT else c


def lin(c): return Vector(rgb(c)[:3])


def lerp3(p, t):
    """Along three colours, dark to light."""
    t = min(1, max(0, t)) * 2; a, b = (p[0], p[1]) if t < 1 else (p[1], p[2]); return a.lerp(b, t % 1 if t < 2 else 1)


def vmat(shine=0.0, rough=.7):
    """A surface that takes its colour from its points. shine: how much it lights itself, as a painted sky must."""
    key = ('vmat', shine, rough)
    if key in kit._mats: return kit._mats[key]
    m = bpy.data.materials.new('v'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = rough
    a = n.new('ShaderNodeVertexColor'); a.layer_name = 'c'; l.new(a.outputs['Color'], b.inputs['Base Color'])
    if shine: l.new(a.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = shine; kit.GLOWS.append((b, shine))
    kit._mats[key] = m; return m


class Green:
    """Collects leaves, blades and petals with a colour at every point, and makes one object of them."""

    def __init__(self, seed=1): self.v, self.f, self.c, self.r = [], [], [], random.Random(seed)

    def leaf(self, p, d, n, L, w, c0, c1):
        """A flat leaf from p along d, facing n."""
        s = d.cross(n); k = len(self.v)
        self.v += [p, p + d * L * .35 + s * w, p + d * L * .78 + s * w * .62, p + d * L, p + d * L * .78 - s * w * .62, p + d * L * .35 - s * w]
        self.c += [c0, c0.lerp(c1, .4), c1, c1, c1, c0.lerp(c1, .4)]; self.f.append(tuple(range(k, k + 6)))

    def blade(self, x, y, z, h, w, lean, c0, c1):
        k = len(self.v); self.v += [Vector((x - w, y, z)), Vector((x + w, y, z)), Vector((x + w * .7 + lean * .4, y, z + h * .55)), Vector((x + lean, y - .02, z + h)), Vector((x - w * .7 + lean * .4, y, z + h * .55))]
        m = c0.lerp(c1, .6); self.c += [c0, c0, m, c1, m]; self.f.append((k, k + 1, k + 2, k + 3, k + 4))

    def crown(self, blobs, pal, n=330, L=.26, w=.085, hang=.7, core=True):
        """Leaves laid like scales over a heap of balls (x, y, z, r). Lighter on top and to the left."""
        pal = [lin(c) for c in pal]; r = self.r; lo = min(b[2] - b[3] for b in blobs); hi = max(b[2] + b[3] for b in blobs); up = Vector((-.45, -.55, .7))
        for x, y, z, q in blobs:
            if core: ball(x, y, z, q * .93, mat('#' + ''.join(f'{round(255 * (v * .8) ** (1 / 2.2)):02x}' for v in pal[0]), .8))
            for i in range(int(n * q * q)):
                d = Vector((r.gauss(0, 1), r.gauss(-.5, 1), r.gauss(0, 1))).normalized()
                if d.y > .45: continue
                p = Vector((x, y, z)) + d * q * r.uniform(.9, 1.08); nn = (d + Vector((r.uniform(-.35, .35), r.uniform(-.35, .35), r.uniform(-.35, .35)))).normalized()
                t = Vector((r.uniform(-.8, .8), 0, -hang)); t = (t - nn * t.dot(nn)).normalized(); v = .26 * (p.z - lo) / (hi - lo) + .4 * max(0, d.dot(up)) + r.uniform(0, .3); c = lerp3(pal, v)
                self.leaf(p, t, nn, L * r.uniform(.75, 1.2), w * r.uniform(.8, 1.2), c * .82, c)

    def done(self, m=None): return skin(self.v, self.f, self.c, m or vmat()) if self.v else None


def skin(v, f, c, m):
    me = bpy.data.meshes.new('skin'); me.from_pydata(v, [], f); a = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', [k for p in c for k in (p[0], p[1], p[2], 1)]); me.update(); return kit._add(bpy.data.objects.new('skin', me), m)


def sheet(nu, nv, at, col, m):
    """A grid of points: at(u, v) says where and col(point) what colour."""
    v = [Vector(at(i / nu, j / nv)) for j in range(nv + 1) for i in range(nu + 1)]; k = nu + 1
    return skin(v, [(j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i) for j in range(nv) for i in range(nu)], [col(p) for p in v], m)


def limb(pts, r0, r1, m, n=8):
    """A branch through these points, thinner towards the end."""
    P = [Vector(p) for p in pts]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; path = []
    for a, b, c, d in zip(P, P[1:], P[2:], P[3:]):
        for i in range(n): t = i / n; path.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    path.append(P[-2]); cu = bpy.data.curves.new('limb', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 1; cu.bevel_resolution = 5; cu.use_fill_caps = True; sp = cu.splines.new('POLY'); sp.points.add(len(path) - 1)
    for i, p in enumerate(path): sp.points[i].co = (*p, 1); sp.points[i].radius = r0 + (r1 - r0) * i / (len(path) - 1)
    return kit._add(bpy.data.objects.new('limb', cu), m, smooth=False)


# ------------------------------------------------------------- land and sky ---
def smooth(a, b, x): t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)


def shore(x, y):
    """Under 1 inside the pond."""
    a = math.atan2(y - POND[1], (x - POND[0]) / 3); return math.hypot((x - POND[0]) / POND[2], (y - POND[1]) / POND[3]) * (1 + .06 * math.sin(a * 3 + 1))


def land(x, y):
    """How high the grass is. It climbs towards the wall, so there is more of it to see."""
    s = smooth(1.3, 4.2, y); hill = s * (.72 + .26 * math.sin(x * .42 + .6) + .16 * math.sin(x * .93 + 2)); flat = max(0, .27 * (y - 1.45)); q = smooth(1.75, 1.0, shore(x, y))
    return hill * (1 - q) + flat * q


def path_edge(x): return 1.32 + .07 * math.sin(x * 1.3) + .05 * math.sin(x * 2.9 + 1)


def meadow(W, tier, G):
    """Turf, a sandy path along the front, and every blade of grass."""
    g = [lin(c) for c in GRASS]; sand, sand2, soil = lin('#e3c795'), lin('#c9a873'), lin('#7d5a3c'); bare = {1: .2, 2: -.32, 3: -9}[tier]
    def patchy(x, y): return noise.noise(Vector((x * .55, y * .9, 4))) < bare - .28
    def col(p):
        n = noise.noise(Vector((p.x * 1.1, p.y * 1.4, 0))); q = smooth(path_edge(p.x) - .07, path_edge(p.x) + .03, p.y)
        c = lerp3(g, .28 + .3 * n + .12 * p.y / 4); c = c.lerp(soil, .8) if patchy(p.x, p.y) else c
        if shore(p.x, p.y) < 1.04: c = lin('#5d6a4a')
        return sand.lerp(sand2, .5 + n * .7).lerp(c, q)
    def at(u, v):
        x, y = u * W, v * DEPTH; s = shore(x, y); return x, y, land(x, y) + .012 - .22 * smooth(1.05, .8, s)
    sheet(420, 46, at, col, vmat(0, .9)); r = G.r
    for i in range({1: 5200, 2: 10500, 3: 12500}[tier]):
        x = r.uniform(0, W); y = 1.24 + 2.9 * r.random() ** 1.25
        if y < path_edge(x) - .02 or shore(x, y) < 1.05 or patchy(x, y): continue
        n = noise.noise(Vector((x * 1.1, y * 1.4, 0))); c = lerp3(g, .55 + .35 * n + r.uniform(-.15, .3)); h = r.uniform(.09, .2) * (1.15 if tier == 3 else 1) * (.8 + .5 * max(0, n))
        G.blade(x, y, land(x, y), h, .022, r.uniform(-.08, .08), lerp3(g, .35 + .3 * n), c)
    for i in range(60):     # pebbles on the path
        x = r.uniform(.3, W - .3); y = r.uniform(.1, 1.2); ball(x, y, .015, r.uniform(.03, .06), mat(r.choice(('#cdb58a', '#b9a27c', '#efdcb4')), .9), sz=.35)


def cloud(x, z, s, y=DEPTH - .05, m=None):
    """Flat and fluffy, cut along the bottom like a stage cloud."""
    puffs = ((-.95, .16, .34), (-.5, .34, .46), (.08, .42, .58), (.62, .3, .42), (1.0, .14, .3)); n = 64; top = []
    for i in range(n + 1):
        u = -1.3 + 2.6 * i / n; h = max([b + math.sqrt(max(0, q * q - (u - a) ** 2)) for a, b, q in puffs if abs(u - a) < q] or [0]); top.append((x + u * s, z + max(0, h) * s * .8))
    top = [p for i, p in enumerate(top) if not (0 < i < n and p[1] <= z + .001)]
    slab([(x + (a - x) * 1.0 + s * .16, b + (.12 * s if b > z + .001 else 0)) for a, b in top][::-1], y + .012, .01, glow(dusk('#d3ecf6'), .4, dark=dusk('#a9bac4', .86)), 0)
    slab(top[::-1], y, .01, m or glow(dusk('#fffaf0', .62), .42, dark=dusk('#c9d4d8', .84)), 0)


def sky(W, tier):
    """Everything above the grass is paint. At first only as far as the roller would reach."""
    hi, mid, lo, wall = (lin(c) for c in (('#141d4e', '#24316e', '#4a4f8c', '#5c5a70') if NIGHT else ('#6fc0e8', '#a5daf0', '#e6f3e4', '#a8a196'))); r = random.Random(5); reach = [r.uniform(2.75, 3.75) for _ in range(200)]
    def col(p):
        s = p.x + (p.y if p.x < 1 or p.x > W - 1 else 0); c = lo.lerp(mid, smooth(.7, 2.4, p.z)).lerp(hi, smooth(2.2, 4.4, p.z))
        if tier == 1:
            k = int(s / .42) % 200; top = reach[k] + .25 * math.sin(s * .7); edge = noise.noise(Vector((s * 9, p.z * 2, 1))) * .22; q = smooth(top + edge + .05, top + edge - .05, p.z); q *= 1 - .3 * max(0, noise.noise(Vector((s * 1.4, p.z * 1.1, 7))))
            c = (wall * (.86 + .25 * noise.noise(Vector((s * .8, p.z, 3))))).lerp(c, q)
        return c
    m = vmat({1: .2, 2: .42, 3: .5}[tier], .9)
    sheet(800, 90, lambda u, v: (u * W, DEPTH - .03, v * H), col, m)
    for s in (0, 1): sheet(90, 90, lambda u, v: (.03 if not s else W - .03, u * DEPTH if s else DEPTH - u * DEPTH, v * H), col, m)
    if tier > 1: sheet(60, 6, lambda u, v: (u * W, DEPTH - v * DEPTH, H - .02), lambda p: hi, m)
    if NIGHT: stars(W, tier)
    # far hills, near hills
    for k, (c, z, a) in enumerate((('#9ccbbd', 1.55, .32), ('#86c07c', 1.2, .24))):
        top = lambda q: z + a * math.sin(q * .5 + k * 2) + a * .6 * math.sin(q * 1.16 + k); m = glow(dusk(c, .78), .3 if tier > 1 else .16, dark=mixc(dusk(c), '#5a6a62', .3)); d = .06 + k * .03
        slab([(0, .3), (W, .3)] + [(W * i / 120, top(W * i / 120)) for i in range(120, -1, -1)], DEPTH - d, .02, m, 0)
        for s in (0, 1): o = slab([(0, .0), (DEPTH, .0)] + [(DEPTH * i / 20, top(W + DEPTH * (1 - i / 20) if s else -DEPTH * (1 - i / 20))) for i in range(20, -1, -1)], 0, .02, m, 0); o.rotation_euler.z = math.pi / 2; o.location = (W - d + .02 if s else d, 0, 0)


def stars(W, tier):
    """Painted ones, that shine a little: a few big ones with points, and many small."""
    r = random.Random(3); n = {1: 26, 2: 90, 3: 150}[tier]
    for i in range(n):
        x = W * (i + r.uniform(.1, .9)) / n; z = r.uniform(2.2 if tier > 1 else 2.0, H - .15 if tier > 1 else 3.1); big = i % 5 == 0; q = r.uniform(.11, .16) if big else r.uniform(.03, .055); m = glow('#fff2c8' if big else '#dfe6ff', 1.6 if big else 1.1)
        slab([(x + math.cos(k * math.pi / 4) * q * (1 if k % 2 == 0 else .36), z + math.sin(k * math.pi / 4) * q * (1 if k % 2 == 0 else .36)) for k in range(8)], DEPTH - .05, .01, m, 0)


def painted(W, tier):
    """What else is on the wall: clouds, a mill on a hill, and later a rainbow and a balloon."""
    f = DEPTH - .13; g = lambda c, s=.32: glow(dusk(c, .66), s, dark=mixc(dusk(c), '#5a5a60', .3))
    for x, z, s in ((1.9, 3.1, .62), (11.9, 3.35, .5), (15.5, 2.75, .62), (22.4, 3.15, .8), (27.4, 3.4, .5), (36.9, 3.25, .6))[:: 2 if tier == 1 else 1]: cloud(x, z - (.4 if tier == 1 else 0), s)
    x, z = 16.95, 1.72; slab([(x - .24, z), (x + .24, z), (x + .15, z + .8), (x - .15, z + .8)], f, .02, g('#f7ecd4'), 0); slab([(x - .2, z + .8), (x + .2, z + .8), (x, z + 1.06)], f - .01, .02, g('red'), 0); box(x, f - .02, z, .12, .02, .24, g('wood_dark'), 0)
    for k in range(4): a = .5 + k * math.pi / 2; d = Vector((math.cos(a), math.sin(a))); n = Vector((-d.y, d.x)); c = Vector((x, z + .78)); slab([tuple(c + d * .08), tuple(c + d * .62), tuple(c + d * .62 + n * .17), tuple(c + d * .08 + n * .1)], f - .04, .015, g('wood'), 0)
    if tier < 3: return
    cx, cz = POND[0] + .5, .55
    for k, c in enumerate(('#f39a92', '#f7bd7c', '#fbe58c', '#a9dc9c', '#93cdee', '#bda9e0')):
        R = 3.62 - k * .15; A = [math.pi * i / 60 for i in range(61)]; slab([(cx + math.cos(a) * R * 1.12, cz + math.sin(a) * R) for a in A] + [(cx + math.cos(a) * (R - .155) * 1.12, cz + math.sin(a) * (R - .155)) for a in A[::-1]], DEPTH - .055, .012, g(c, .5), 0)
    # a striped balloon
    x, z = 31.6, 3.12
    for k, (w, c) in enumerate(((.46, 'red'), (.3, 'cream'), (.13, 'red'))): cyl(x, f - .01 * k, z, .46, .02, g(c), axis='y', bevel=0).scale.x = w / .46; slab([(x - w * .93, z - .16), (x + w * .93, z - .16), (x + w * .28, z - .62), (x - w * .28, z - .62)], f - .01 * k - .012, .02, g(c), 0)
    box(x, f, z - .86, .2, .02, .16, g('wood'), 0); [pipe([(x + s * .09, f, z - .7), (x + s * .12, f, z - .6)], .01, 'wood_dark') for s in (-1, 1)]


def sun(x, tier, y=3.2, z=3.36):
    """The sun. A tin dish and a big bulb before anybody could make a better one."""
    c = '#ffd75e'
    if NIGHT: moon(x, tier, y, z); return
    if tier == 1:
        cyl(x, y, z + .3, .03, H - z - .3, 'steel_dark'); cyl(x, y + .1, z, .62, .16, mat('steel', .4, .4, wear=.7), axis='y', bevel=.06); cyl(x, y + .02, z, .54, .04, mat('#d9c27a', .5, wear=.6), axis='y'); ball(x, y - .08, z, .3, glow('#ffe09a', 7)); light(x, y - .5, z, 90, '#ffe2a4', 1.0, aim=(x, .5, .5)); mark('lamp', x, y - .1, z, .5, c); return
    R = .62 if tier == 2 else .7
    for s in (-1, 1): pipe([(x + s * .3, y, H), (x + s * .3, y, z + .4)], .022, 'brass')
    if tier == 3:
        for k in range(16): a = k * math.pi / 8; q = R + (.42 if k % 2 == 0 else .24); d = .13; slab([(x + math.cos(a - d) * (R + .05), z + math.sin(a - d) * (R + .05)), (x + math.cos(a + d) * (R + .05), z + math.sin(a + d) * (R + .05)), (x + math.cos(a) * q, z + math.sin(a) * q)], y + .02, .05, glow('#f5b93c', .7, dark='brass'), .01)
    cyl(x, y + .05, z, R + .07, .12, mat('brass', .28, .6), axis='y', bevel=.04); ball(x, y, z, R, glow('#ffc526', .95, dark='#b89a50'), sy=.32); ball(x - .06, y - .14, z + .07, R * .66, glow('#ffe27a', 1.0, dark='#b89a50'), sy=.2)
    light(x, y - .6, z, 190 if tier == 2 else 230, '#ffe9ae', 1.6, aim=(x, .4, .3)); mark('lamp', x, y - .2, z, R, c)


def moon(x, tier, y, z):
    """The same lamp, turned down and turned round: a crescent on a dark disc."""
    R = {1: .54, 2: .62, 3: .7}[tier]; c = '#fff1cc'
    if tier == 1: cyl(x, y, z + .3, .03, H - z - .3, 'steel_dark'); cyl(x, y + .1, z, .62, .16, mat('steel', .4, .4, wear=.7), axis='y', bevel=.06)
    else:
        for s in (-1, 1): pipe([(x + s * .3, y, H), (x + s * .3, y, z + .4)], .022, 'brass')
        cyl(x, y + .05, z, R + .07, .12, mat('brass', .28, .6), axis='y', bevel=.04)
    if tier == 3:
        for k in range(16): a = k * math.pi / 8; q = R + (.42 if k % 2 == 0 else .24); d = .13; slab([(x + math.cos(a - d) * (R + .05), z + math.sin(a - d) * (R + .05)), (x + math.cos(a + d) * (R + .05), z + math.sin(a + d) * (R + .05)), (x + math.cos(a) * q, z + math.sin(a) * q)], y + .02, .05, mat('#7a6a4a', .4, .4), .01)
    cyl(x, y - .04, z, R, .05, glow('#2c3a78', .5), axis='y', bevel=.02)
    A = [-1.75 + 3.5 * i / 40 for i in range(41)]; far = [(-math.cos(a) * R * .93, math.sin(a) * R * .93) for a in A]; near = [(-math.cos(a) * R * .93 * .42, math.sin(a) * R * .93) for a in A[::-1]]
    slab([(x + a, z + b) for a, b in far + near], y - .1, .04, glow(c, 1.5), 0)
    light(x, y - .6, z, 46, '#c9d6ff', 1.4, aim=(x, .4, .3)); mark('lamp', x - R * .3, y - .2, z, R * .7, '#dfe6ff')


# ------------------------------------------------------------------- trees ---
def oak(x, tier, G, y=3.0):
    """The old tree. Its long arm holds the swings."""
    m = mat('#8a5c3a', .85, wear=.9, scale=1.6); z = land(x, y) - .1; s = {1: .74, 2: .94, 3: 1.0}[tier]; k = {1: .24, 2: .36, 3: .4}[tier]
    limb([(x, y, z), (x - .06, y, z + 1.0), (x + .04, y, z + 1.9), (x - .1, y + .1, 3.7)], k, k * .5, m)
    for a in range(5): q = a * 1.3 + .4; limb([(x + math.cos(q) * k * 2.3, y + math.sin(q) * k * 1.6 - .05, land(x + math.cos(q) * k * 2, y + math.sin(q) * k * 1.4 - .05) - .06), (x + math.cos(q) * k * .9, y + math.sin(q) * k * .7, z + .3), (x, y, z + 1.0)], k * .2, k * .5, m)
    limb([(x, y, z + 1.5), (x - .8 * s, y - .1, 2.85), (x - 1.7 * s, y, 3.5)], k * .6, .07, m); limb([(x, y, z + 1.7), (x + .5, y + .2, 2.95), (x + 1.0, y + .2, 3.8)], k * .5, .08, m)
    limb([(x, y, z + 1.45), (x + .8, y - .5, 2.72), (x + 2.2, y - 1.25, 3.08), (x + 4.35, y - 1.5, 3.2)], k * .62, .09, m)
    cyl(x - .02, y - k * .98, 1.45, k * .32, .1, 'wood_dark', axis='y'); ring(x - .02, y - k * 1.04, 1.45, k * .34, .035, m)      # an owl could live there
    if tier == 3: ball(x - .02, y - k * 1.15, 1.44, .1, mat('#b98a5a', .8), sz=1.15); [ball(x - .02 + e * .045, y - k * 1.15 - .09, 1.48, .032, 'yellow') or ball(x - .02 + e * .045, y - k * 1.15 - .12, 1.48, .014, 'ink') for e in (-1, 1)]
    B = [(-2.6, .1, 3.1, .74), (-1.75, -.3, 3.4, .86), (-.75, -.1, 3.62, .94), (.35, -.45, 3.6, .96), (1.4, -.1, 3.55, .86), (2.4, -.4, 3.68, .7), (3.3, -.7, 3.62, .56), (-3.15, .3, 2.8, .42), (-.9, .5, 3.2, .8), (1.0, .5, 3.2, .7)]
    if tier == 1: B = [(-1.35, .1, 3.3, .6), (-.6, -.3, 3.62, .7), (.4, -.3, 3.66, .7), (1.3, 0, 3.45, .56), (0, .4, 3.2, .55), (3.0, -1.0, 3.5, .34)]
    if tier == 3: B += [(-3.5, -.1, 3.1, .52), (4.15, -1.0, 3.6, .46), (-2.3, -.6, 2.85, .48), (-1.3, -.7, 3.05, .5)]
    G.crown([(x + a, y + b, c, r) for a, b, c, r in B], OAK, 330 if tier > 1 else 270)


def swing(x, tier, y=1.42, top=3.12, tilt=0):
    """A plank on two ropes."""
    for s in (-1, 1): pipe([(x + s * .34, y, .5), (x + s * .34, y + .05, top)], .022, mat('#e8d2a0', .9)); ring(x + s * .34, y + .05, top + .03, .09, .025, mat('#e8d2a0', .9), axis='x')
    box(x, y, .43, .86, .34, .07, mat('wood' if tier < 3 else 'red', .5, wear=.8 if tier == 1 else .2), .025)


def willow(x, tier, G, y=3.05):
    """Hangs its hair in the pond."""
    m = mat('#7c6244', .85, wear=.9, scale=1.6); z = land(x, y) - .1; s = {1: .55, 2: .92, 3: 1.05}[tier]; r = G.r; pal = [lin(c) for c in WILLOW]; k = .3 * s
    limb([(x + .15, y, z), (x, y, z + 1.0), (x - .3 * s, y - .05, z + 2.0), (x - .5 * s, y - .05, 3.6)], k, k * .45, m); limb([(x, y, z + 1.2), (x + .6 * s, y, 2.9), (x + 1.0 * s, y, 3.7)], k * .6, .06, m); limb([(x - .2, y, z + 1.7), (x - 1.2 * s, y - .3, 3.3), (x - 2.0 * s, y - .3, 3.8)], k * .55, .06, m)
    G.crown([(x + a * s, y + b, c + (1 - s) * -.2, q * (.6 + .4 * s)) for a, b, c, q in ((-1.65, -.1, 3.55, .56), (-.75, -.1, 3.78, .66), (.3, 0, 3.78, .66), (1.2, .1, 3.55, .54))], WILLOW, 300, .22, .05)
    for i in range({1: 70, 2: 190, 3: 260}[tier]):
        a = r.uniform(0, math.tau); q = math.sqrt(r.random()) * 2.35 * s; px, py = x - .15 * s + math.cos(a) * q, y - .1 + math.sin(a) * q * .5; out = q / (2.35 * s)
        top = 3.95 - .7 * out ** 2 - (1 - s) * .3; low = max(land(px, min(4, py)) + .25, r.uniform(1.15, 2.3) - .35 * out + (1 - s) * .9); sway = r.uniform(-.16, .16) + .22 * math.cos(a) * out; n = int((top - low) / .085); c0 = lerp3(pal, r.uniform(.15, .95) - (.25 if math.sin(a) > .3 else 0))
        for j in range(n):
            t = j / n; p = Vector((px + sway * math.sin(t * 2.2), py, top - (top - low) * t)); d = Vector((.62 if j % 2 else -.62, -.12, -.8)).normalized(); c = c0 * (.8 + .4 * t); G.leaf(p, d, Vector((0, -1, .1)).normalized(), .17, .03, c * .85, c)


def cherry(x, tier, G, y=3.1):
    """In flower all year. Nobody has told it."""
    m = mat('#6d4650', .8, wear=.7, scale=1.6); z = land(x, y) - .1; s = {1: .56, 2: .9, 3: 1.0}[tier]; k = .24 * s + .02
    limb([(x, y, z), (x + .12, y, z + .8), (x - .1, y, z + 1.6), (x - .05, y, 3.6)], k, k * .5, m)
    for a, b, c in ((-1.3, -.2, 3.1), (1.35, -.2, 3.2), (.7, .2, 3.8), (-.7, .1, 3.75)): limb([(x, y, z + 1.2), (x + a * .5 * s, y + b * .5, 2.35 + (c - 3.1) * .4), (x + a * s, y + b, c)], k * .55, .05, m)
    B = ((-1.7, 0, 2.9, .56), (-1.0, -.3, 3.28, .74), (0, -.3, 3.62, .8), (1.0, -.25, 3.38, .76), (1.75, 0, 2.98, .56), (0, .4, 3.15, .66)) + (((-2.2, -.1, 3.15, .42), (2.25, 0, 3.3, .42), (.55, -.6, 3.0, .4), (-.6, -.65, 3.1, .4)) if tier == 3 else ())
    G.crown([(x + a * s, y + b, 3.5 + (c - 3.5) * s + (1 - s) * .1, q * (.5 + .5 * s)) for a, b, c, q in B], CHERRY, 460, .17, .075, .2)
    pal = [lin(c) for c in CHERRY]
    for i in range({1: 12, 2: 110, 3: 190}[tier]):       # petals on the grass
        px, py = x + G.r.gauss(0, 1.3), G.r.uniform(.5, 3.6); d = Vector((G.r.uniform(-1, 1), G.r.uniform(-1, 1), 0)).normalized(); G.leaf(Vector((px, py, max(.02, land(px, py) + .1 * (py > 1.35)))), d, Vector((0, -.5, 1)).normalized(), .1, .045, pal[1], pal[2])


# ----------------------------------------------------------------- flowers ---
def flower(G, x, y, h, kind, c, z=None):
    """0 daisy, 1 tulip, 2 a tall spike, 3 a round head on a long stalk."""
    r = G.r; z = land(x, y) if z is None else z; g = [lin(q) for q in GRASS]; G.blade(x, y, z, h, .02, r.uniform(-.05, .05), g[0], g[1]); tx = x + r.uniform(-.03, .03)
    for s in (-1, 1): G.leaf(Vector((x, y - .01, z + h * .1)), Vector((s * .6, -.1, .8)).normalized(), Vector((0, -1, 0)), h * .55, .04 + h * .03, g[0], g[1 + (r.random() > .5)])
    a, b = lin(c), lin(mixc(c, '#ffffff', .35)); F = Vector((0, -1, .15)).normalized()
    if kind == 0:
        for k in range(8): q = k * math.pi / 4; G.leaf(Vector((tx, y - .05, z + h)), Vector((math.cos(q), 0, math.sin(q))), F, .15, .05, a, b)
        for k in range(3): q = k * 2.1; G.leaf(Vector((tx - math.cos(q) * .045, y - .07, z + h - math.sin(q) * .045)), Vector((math.cos(q), 0, math.sin(q))), F, .09, .045, lin('#e09a2a'), lin('#ffd24a'))
    elif kind == 1:
        for q in (-.42, .42, 0): G.leaf(Vector((tx + q * .1, y - .04 - .02 * (q == 0), z + h - .06)), Vector((math.sin(q), 0, math.cos(q))), F, .27, .08, a * .8, b if q == 0 else a)
    elif kind == 2:
        for k in range(int(h * 13)): t = k / (h * 13); G.leaf(Vector((tx + (.05 if k % 2 else -.05) * (1.3 - t), y - .04, z + h * (.35 + .66 * t))), Vector((.7 if k % 2 else -.7, 0, -.35)).normalized(), F, .15 * (1.15 - t * .7), .055 * (1.2 - t * .7), b, a)
    else:
        for k in range(16): q = k * 2.4; d = math.sqrt(k / 16) * .15; G.leaf(Vector((tx + math.cos(q) * d, y - .1 + d * .4, z + h + math.sin(q) * d)), Vector((math.cos(q), 0, math.sin(q))), F, .09, .045, a, b)


def bed_of(G, x0, x1, tier, colors, y=1.62, kinds=(1, 0, 3), tall=0.0, edge=True):
    """A flower bed along the path, with a stone or brick edge and the tall ones at the back."""
    r = G.r; w = x1 - x0; m = {1: .55, 2: 1.0, 3: 1.35}[tier]
    if edge:
        n = round(w / .3)
        for i in range(n + 1): q = x0 + w * i / n; box(q, y - .22, 0, .25, .16, .13 + .03 * (i % 2), mat(('#b9a58c', '#a8927a', '#c9b89e')[i % 3] if tier < 3 else ('#f0e6d2', '#dfd2ba')[i % 2], .85, wear=.6), .04, r.uniform(-7, 7))
    slab([(x0, 0), (x1, 0), (x1, .11), (x0, .11)], y - .16, .75, mat('soil', .95, wear=.6), .03)
    for row, (dy, h) in enumerate(((.5, .72 + tall), (.24, .5 + tall * .5), (0, .32))):
        n = int(w * 3.1 * m)
        for i in range(n):
            x = x0 + .1 + (w - .2) * (i + r.uniform(.2, .8)) / n; k = int((x - x0) / w * len(colors) * 1.999 + row) % len(colors); flower(G, x, y + dy, h * r.uniform(.8, 1.2), kinds[(row + k) % len(kinds)] if not (tall and row == 0) else 2, colors[k], .1)


# ------------------------------------------------------------------- water ---
def pond(tier, G):
    """Deep enough for ducks."""
    X, Y, rx, ry = POND; r = G.r; c0, c1, c2 = lin('#2f8fb0'), lin('#5cc0d6'), lin('#c5eef2')
    if tier == 1: c0, c1, c2 = lin('#4a8a8e'), lin('#7db3ae'), lin('#b9d8cc')
    if NIGHT: c0, c1, c2 = lin('#1c3a6a'), lin('#2f5c8c'), lin('#8fb4d8')
    def col(p): n = noise.noise(Vector((p.x * .9, p.y * 5, 2))); return c2.lerp(c1, smooth(1.0, .72, shore(p.x, p.y))).lerp(c0, smooth(.05, .5, n) * .7).lerp(c2, .8 * smooth(.28, .4, noise.noise(Vector((p.x * 1.2, p.y * 9, 9)))))
    sheet(90, 26, lambda u, v: (X + (u - .5) * rx * 2.1, Y + (v - .5) * ry * 2.1, max(0, .27 * (Y + (v - .5) * ry * 2.1 - 1.45)) - .03), col, vmat(.22, .12))
    n = 34 if tier > 1 else 24
    for i in range(n):
        a = math.tau * i / n; x, y = X + math.cos(a) * rx * 1.03, Y + math.sin(a) * ry * 1.05
        if math.sin(a) < -.2 and i % 3 == 1 and tier == 1: continue
        boulder(x, y, land(x, y) - .03, r.uniform(.15, .27), i, ('#a89f98', '#8f8790', '#bdb3a4')[i % 3])
    if tier > 1:
        for x, y, s, f in ((23.9, 2.15, .24, 1), (24.5, 2.4, .18, 0), (28.7, 2.3, .22, 1), (28.1, 2.05, .17, 0), (25.3, 2.0, .16, 0))[:3 if tier == 2 else 5]:
            z = .27 * (y - 1.45); o = cyl(x, y, z, s, .025, mat('#5fae4c', .5), bevel=.01); o.scale.y = .8
            if f: [G.leaf(Vector((x, y, z + .06)), Vector((math.cos(q) * .8, -.2, .65)).normalized(), Vector((0, -1, .2)).normalized(), .2, .06, lin('#e8709a'), lin('#ffe3ec')) for q in (0, .6, 1.2, 1.9, 2.5, 3.14)]
        for i in range(10 if tier == 2 else 18): x = X + rx * (.86 if i % 2 else -.98) + r.uniform(-.35, .35); y = r.uniform(2.9, 3.4); h = r.uniform(.9, 1.35); G.blade(x, y, land(x, y) - .1, h, .03, r.uniform(-.2, .2), lin(GRASS[0]), lin(GRASS[1])); (i % 3 == 0) and (cyl(x, y, land(x, y) + h * .72, .05, .26, mat('#7a4a2c', .9), bevel=.03), pipe([(x, y, land(x, y)), (x, y, land(x, y) + h * .75)], .016, mat('green')))
        duck(24.9, 2.15, 1); duck(25.75, 1.95, 1, .62, '#f0c84a'); tier == 3 and (duck(26.3, 2.0, 1, .62, '#f0c84a'), duck(28.2, 2.75, -1, 1, '#b98a5a', 'green'))
    mark('bubble', X - .5, 2.0, .15, .3, 'sky')


def duck(x, y, d=1, s=1.0, m='#fbf6ea', head=None):
    z = .27 * (y - 1.45) + .02; b = mat(m, .7); ball(x, y, z + .1 * s, .24 * s, b, sx=1.25, sy=.8, sz=.68); cyl(x - d * .3 * s, y, z + .2 * s, .1 * s, .16 * s, b, r2=.01).rotation_euler.y = -d * .9
    ball(x + d * .22 * s, y, z + .38 * s, .14 * s, mat(head or m, .6)); limb([(x + d * .15 * s, y, z + .1 * s), (x + d * .2 * s, y, z + .34 * s)], .1 * s, .09 * s, mat(head or m, .6)); ball(x + d * .37 * s, y, z + .36 * s, .07 * s, mat('orange', .5), sx=1.4, sz=.5); ball(x + d * .25 * s, y - .12 * s, z + .42 * s, .025 * s, 'ink')


def bridge(tier, x=26.6, y=2.62, L=4.5):
    """Up, over and down again. Planks on two logs before it was painted."""
    red = mat('#cf4630', .4, wear=.3 if tier == 2 else .1, coat=.4) if tier > 1 else mat('wood', .7, wear=.9); deck = mat('wood' if tier < 3 else '#c98a52', .6, wear=.8 if tier == 1 else .3); up = {1: .35, 2: .92, 3: 1.02}[tier]; base = .22; n = 23
    f = lambda t: base + up * math.sin(math.pi * t) ** (.9 if tier > 1 else .7)
    P = lambda dy, dz: [(x - L / 2 + L * i / 24, y + dy, f(i / 24) + dz) for i in range(25)]
    for dy in (-.48, .48): pipe(P(dy, -.06), .1, red, bend=.02)
    for i in range(n):
        t = (i + .5) / n; a = math.atan2(f(t + .02) - f(t - .02), L * .04); o = box(x - L / 2 + L * t, y, f(t), L / n * .93, 1.0, .07, deck, .015); o.rotation_euler.y = -a
    m = 8 if tier > 1 else 4
    for dy in (-.5, .5):
        for i in range(m + 1): t = i / m; h = .62 + .1 * (i % m == 0); q = x - L / 2 + L * t; box(q, y + dy, f(t) - .1, .1 if i % m else .16, .1 if i % m else .16, h + .1, red, .025); (i % m == 0 and tier > 1) and ball(q, y + dy, f(t) + h + .06, .11, mat('brass', .3, .5) if tier == 3 else red)
        if tier > 1: pipe(P(dy, .58), .05, red, bend=.02); pipe(P(dy, .32), .03, red, bend=.02)
        else: pipe([(px, py, pz - .1 * abs(math.sin(i / 24 * math.pi * 4))) for i, (px, py, pz) in enumerate(P(dy, .56))], .022, mat('#e8d2a0', .9), bend=.02)
    if tier == 3:           # paper lanterns at both ends
        for s in (-1, 1): q = x + s * (L / 2 + .02); pipe([(q, y - .5, .9), (q, y - .5, 1.75), (q + s * .28, y - .5, 1.8)], .03, red, bend=.12); ball(q + s * .28, y - .5, 1.55, .17, glow('#ffb65a', 3), sz=1.15); light(q + s * .28, y - .8, 1.5, 30 if NIGHT else 7, '#ffb65a', .2, 'POINT'); mark('lamp', q + s * .28, y - .5, 1.55, .2, '#ffb65a')


def falls(tier, x=23.05, y=3.55):
    """Where the water comes in: a pipe through the wall, and later a proper waterfall."""
    if tier == 1:
        pipe([(x, DEPTH, 1.75), (x, y - .05, 1.75), (x, y - .1, 1.55)], .13, mat('rust', .5, .3, wear=.8), bend=.15, flange=True); pipe([(x, y - .1, 1.5), (x + .02, y - .18, 1.0), (x + .03, y - .2, .5)], .07, glow('#bfe8ee', .35, dark='#5f8a90')); mark('drip', x, y - .15, 1.45, .3); return
    r = random.Random(9); top = 1.75 if tier == 2 else 2.25; c = ('#a39a96', '#8a828c', '#bab0a2')
    for i in range(26 if tier == 2 else 36):
        t = i / (25 if tier == 2 else 35); z = t * top; w = 1.05 - .5 * t; s = -1 if i % 2 else 1; boulder(x + s * r.uniform(.42, w + .15), y + r.uniform(-.1, .35) + .1 * t, z + .1, r.uniform(.26, .42), i, c[i % 3])
    for k in range(4): boulder(x + (k - 1.5) * .3, y + .3, top - .1, .36, k + 40, c[k % 3])
    w0, w1, w2 = (lin(dusk(c, .5)) for c in ('#7fcde0', '#c9f0f5', '#ffffff'))
    for (z1, z0, yy, ww) in (((top + .02, .42, y - .12, .3),) if tier == 2 else ((top + .02, 1.3, y - .02, .32), (1.32, .42, y - .28, .42))): sheet(26, 30, lambda u, v: (x + (u - .5) * 2 * ww * (1 + .12 * v), yy - .22 * math.sin(min(1, v * 1.6) * 1.57), z1 - (z1 - z0) * v), lambda p: w0.lerp(w1, .5 + .9 * noise.noise(Vector((p.x * 9, 1, p.z * .8)))).lerp(w2, smooth(.1, .45, noise.noise(Vector((p.x * 14, 5, p.z * 1.2))))), vmat(.35, .15))
    for k in range(9): ball(x - .45 + k * .11, y - .42 - .05 * (k % 2), .5, .1 + .03 * (k % 3), glow(dusk('#ffffff', .45), .4, dark='#9fb8bc'), sz=.7)
    mark('steam', x, y - .4, .6, .3)


# --------------------------------------------------------------- furniture ---
def bench(x, tier, y=1.62, w=2.5):
    """Slats on iron feet. The seat is 0.5 high. A plank on two crates to begin with."""
    m = mat('#c98a4a' if tier < 3 else '#d9543a', .5, wear={1: .9, 2: .35, 3: .1}[tier], coat=.2)
    if tier == 1:
        for s in (-1, 1): crate(x + s * (w / 2 - .35), y, .0, .42, rot=s * 4)
        box(x, y, .43, w, .5, .07, m, .02); return
    f = mat('#2f4a40' if tier == 2 else 'brass', .4, .4)
    for s in (-1, 0, 1): q = x + s * (w / 2 - .2); pipe([(q, y - .3, 0), (q, y - .22, .44), (q, y + .24, .44), (q, y + .36, 1.12)], .04, f, bend=.1); pipe([(q, y + .24, .44), (q, y + .34, 0)], .04, f); s and pipe([(q, y - .24, .44), (q, y - .28, .72), (q, y + .28, .74)], .035, f, bend=.12)
    for k in range(3): box(x, y - .2 + k * .19, .46, w, .16, .055, m, .02)
    for k in range(3): o = box(x, y + .28 + k * .035, .62 + k * .19, w, .05, .15, m, .02); o.rotation_euler.x = math.radians(-9)


def lamp_post(x, tier, y=1.75):
    z = land(x, y)
    if tier == 1: box(x, y, z - .05, .13, .13, 2.75, mat('wood', .7, wear=.9), .02); pipe([(x, y, 2.7), (x + .4, y - .05, 2.72)], .03, 'steel_dark'); pipe([(x + .4, y - .05, 2.72), (x + .4, y - .05, 2.5)], .014, 'rubber'); ball(x + .4, y - .05, 2.42, .11, glow('#ffd58a', 10), sz=1.2); light(x + .4, y - .3, 2.4, 130 if NIGHT else 16, '#ffd58a', .2, 'POINT'); mark('lamp', x + .4, y - .05, 2.42, .25, '#ffd58a'); return
    m = mat('#27493f', .4, .3, coat=.3) if tier == 2 else mat('#1f5a4a', .35, .3, coat=.4); cyl(x, y, z - .02, .2, .22, m, r2=.13); cyl(x, y, z + .2, .055, 2.35, m); ring(x, y, z + .75, .08, .03, m if tier == 2 else 'brass', axis='z')
    heads = ((0, 2.95),) if tier == 2 else ((-.36, 2.8), (.36, 2.8), (0, 3.12))
    for dx, h in heads:
        if dx: pipe([(x, y, 2.35), (x + dx, y, 2.42), (x + dx, y, h - .2)], .035, m, bend=.2)
        else: cyl(x, y, 2.5, .04, h - 2.65, m)
        cyl(x + dx, y, h - .22, .06, .06, 'brass', r2=.12); ball(x + dx, y, h, .19 if tier == 2 else .17, glow('#fff0c4', 4.5)); cyl(x + dx, y, h + .15, .1, .05, 'brass', r2=.03); mark('lamp', x + dx, y, h, .2, '#fff0c4')
    light(x, y - .5, 2.8, (26 if tier == 2 else 34) * (6 if NIGHT else 1), '#ffd58a' if NIGHT else '#ffe6b0', .3, 'POINT')
    if tier == 3:           # a basket of flowers on each
        for s in (-1, 1): pipe([(x, y, 2.05), (x + s * .42, y - .02, 2.1)], .02, 'brass'); ball(x + s * .42, y - .02, 1.86, .17, mat('wood_dark', .9), sz=.7); [ball(x + s * .42 + math.cos(k * 1.3) * .16, y - .1 + .06 * math.sin(k), 1.98 - .06 * (k % 3), .075, mat(('red', 'pink', 'yellow', 'leaf')[k % 4], .6)) for k in range(9)]


def fountain(x, tier, y=2.35):
    """A tap and a trough, then a bird bath, then a fountain."""
    z = land(x, y) - .05; st = mat('#d9cdb8' if tier == 3 else '#b9ae9e', .75, wear=.5)
    if tier == 1:
        box(x + .1, y, z, 1.5, .55, .45, mat('steel', .45, .4, wear=.8), .05); box(x + .1, y, z + .41, 1.36, .42, .03, liquid('#6fb6c4', .4), 0); box(x - .75, y + .1, z, .14, .14, 1.35, mat('wood', .7, wear=.9), .02); pipe([(x - .75, y, z + 1.1), (x - .45, y, z + 1.12), (x - .45, y, z + .9)], .04, 'copper', bend=.08); wheel(x - .72, y - .02, z + 1.12, .11, 'red'); mark('drip', x - .45, y, z + .9, .2); return
    water = glow(dusk('#c4eef6', .4), .5, dark='#5f8a90')
    if tier == 2:
        cyl(x, y, z, .3, .12, st); cyl(x, y, z + .1, .12, .75, st, r2=.09); cyl(x, y, z + .82, .1, .16, st, r2=.5); cyl(x, y, z + .95, .43, .03, liquid('#7fd0e0', .5)); bird(x + .3, y - .1, z + 1.0, 'blue'); return
    cyl(x, y, z - .1, 1.12, .52, st, bevel=.05); ring(x, y, z + .42, 1.08, .09, st, axis='z'); cyl(x, y, z + .3, .98, .06, liquid('#7fd8ea', .7)); cyl(x, y, z + .3, .16, .75, st, r2=.11); cyl(x, y, z + 1.0, .1, .16, st, r2=.62); cyl(x, y, z + 1.12, .55, .05, liquid('#a8e6f0', .8)); cyl(x, y, z + 1.1, .08, .42, st); cyl(x, y, z + 1.48, .06, .1, st, r2=.3); cyl(x, y, z + 1.55, .25, .04, liquid('#a8e6f0', .8))
    for k in range(10): a = k * math.tau / 10 + .2; q = math.cos(a), math.sin(a); pipe([(x + q[0] * .57, y + q[1] * .57, z + 1.15), (x + q[0] * .72, y + q[1] * .7, z + 1.1), (x + q[0] * .8, y + q[1] * .78, z + .36)], .028, water, bend=.15)
    for k in range(7): a = k * math.tau / 7; q = math.cos(a), math.sin(a); pipe([(x, y, z + 1.6), (x + q[0] * .14, y + q[1] * .14, z + 2.15), (x + q[0] * .32, y + q[1] * .3, z + 1.95), (x + q[0] * .4, y + q[1] * .36, z + 1.18)], .022, water, bend=.4)
    mark('bubble', x, y - .9, z + .4, .5, 'sky'); mark('steam', x, y, z + 1.9, .2)


def bird(x, y, z, c='red', s=1.0, d=1):
    m = mat(c, .6); ball(x, y, z + .1 * s, .11 * s, m, sx=1.25); ball(x + d * .1 * s, y, z + .2 * s, .075 * s, m); ball(x + d * .02 * s, y - .06 * s, z + .07 * s, .07 * s, 'cream'); cyl(x + d * .19 * s, y, z + .2 * s, .025 * s, .07 * s, 'amber', axis='x'); box(x - d * .2 * s, y, z + .09 * s, .18 * s, .06 * s, .035 * s, m, .01, tilt=d * -20); ball(x + d * .13 * s, y - .06 * s, z + .22 * s, .014 * s, 'ink')


def blanket(x, y=1.98, w=1.7):
    """Lunch on the grass."""
    n = 7; r = [lin('#d94a36'), lin('#f0a08c'), lin('#fff4de')]
    sheet(56, 28, lambda u, v: (x + (u - .5) * w + (v - .5) * .3, y + (v - .5) * 1.0, land(x, y) + .03 + (v - .5) * .42), lambda p: r[(int((p.x - x + 9) / (w / n)) % 2) + (int((p.y - y + 9) / .16) % 2)], vmat(0, .95))
    z = land(x, y) + .1; b = mat('#c08a4a', .85, wear=.6); box(x - .35, y + .15, z + .02, .62, .4, .32, b, .05); box(x - .35, y + .13, z + .34, .66, .44, .07, mat('#a87236', .85, wear=.6), .03); pipe([(x - .6, y + .1, z + .3), (x - .55, y + .1, z + .66), (x - .15, y + .1, z + .66), (x - .1, y + .1, z + .3)], .03, b, bend=.15)
    cyl(x + .28, y - .1, z - .06, .2, .03, 'white'); ball(x + .22, y - .1, z + .03, .08, mat('red', .3, coat=.5)); ball(x + .36, y - .1, z + .02, .075, mat('leaf', .3, coat=.5)); cyl(x + .55, y + .2, z, .06, .26, mat('teal', .3, coat=.5)); cyl(x + .55, y + .2, z + .26, .03, .08, 'wood')


def ivy(G, W, tier):
    """Climbing round the doors."""
    r = G.r; g = [lin(c) for c in OAK]
    for s in (0, 1):
        for i in range({1: 0, 2: 170, 3: 420}[tier]):
            a = r.random(); y, z = (r.choice((.42, 2.3)) + r.gauss(0, .1), r.uniform(.2, 3.05)) if a < .6 else (r.uniform(.3, 2.4), 3.08 + max(-.2, min(.2, r.gauss(0, .12)))); x = .22 + r.uniform(0, .1); x = x if s == 0 else W - x; n = Vector((1 if s == 0 else -1, -.5, .3)).normalized(); q = r.uniform(0, math.tau); d = Vector((0, math.cos(q), math.sin(q))); d = (d - n * d.dot(n)).normalized(); G.leaf(Vector((x, y, z)), d, n, .2, .075, g[0], lerp3(g, r.uniform(.3, 1)))


def paint_corner(x):
    """Still painting: a ladder, a bucket of sky and the roller."""
    m = mat('wood', .7, wear=.8); y0, y1 = 2.75, 4.05
    for s in (-1, 1): pipe([(x + s * .3, y0, land(x, y0)), (x + s * .24, y1, 3.35)], .05, m)
    for k in range(8): t = (k + .8) / 8.6; cyl(x, y0 + (y1 - y0) * t, land(x, y0) + (3.35 - land(x, y0)) * t, .035, .54, m, axis='x')
    z = land(x + .85, 2.4); cyl(x + .85, 2.4, z, .2, .36, mat('steel', .4, .4, wear=.5), r2=.23); cyl(x + .85, 2.4, z + .33, .2, .03, mat('#8fd0ec', .4)); pipe([(x + .62, 2.4, z + .34), (x + .85, 2.4, z + .62), (x + 1.08, 2.4, z + .34)], .012, 'steel_dark', bend=.2); [box(x + .85 + d, 2.17, z + .16, .05, .02, .2, '#8fd0ec', .01) for d in (-.08, .05)]
    pipe([(x + 1.35, 2.6, z), (x + 1.2, 3.9, 2.3)], .025, 'wood'); cyl(x + 1.2, 3.95, 2.42, .09, .42, mat('#8fd0ec', .9), axis='x', bevel=.03)


def can(x, y, z, m='red', s=1.0):
    """A watering can."""
    m = mat(m, .35, wear=.3, coat=.4); cyl(x, y, z, .2 * s, .34 * s, m, r2=.17 * s); ring(x - .16 * s, y, z + .28 * s, .15 * s, .025 * s, m); pipe([(x + .15 * s, y, z + .08 * s), (x + .34 * s, y, z + .2 * s), (x + .46 * s, y, z + .42 * s)], .035 * s, m); cyl(x + .47 * s, y, z + .41 * s, .05 * s, .06 * s, 'brass', r2=.09 * s)


def barrow(x, y=1.75):
    """A wheelbarrow of turf and seedlings."""
    m = mat('#3f9a6e', .4, wear=.5, coat=.3); slab([(x - .5, .42), (x + .42, .42), (x + .68, .82), (x - .62, .82)], y - .3, .6, m, .04); box(x + .02, y, .79, 1.1, .5, .06, 'soil', .02); cyl(x + .72, y, .22, .22, .1, 'rubber', axis='y'); cyl(x + .72, y - .02, .22, .1, .12, 'amber', axis='y')
    for s in (-1, 1): pipe([(x + .72, y + s * .1, .22), (x + .2, y + s * .2, .4), (x - 1.15, y + s * .28, .74)], .035, 'wood', bend=.1); pipe([(x - .4, y + s * .22, .45), (x - .5, y + s * .24, 0)], .035, 'steel_dark')


def lights_across(x0, x1, y, z, sag=.35, n=12):
    """Little warm lamps on a wire."""
    f = lambda u: z - sag * (1 - (2 * u - 1) ** 2); pipe([(x0 + (x1 - x0) * i / 24, y, f(i / 24)) for i in range(25)], .012, 'rubber', bend=.01)
    for i in range(n): u = (i + .5) / n; x = x0 + (x1 - x0) * u; cyl(x, y, f(u) - .06, .022, .06, 'steel_dark'); ball(x, y, f(u) - .1, .055, glow('#ffe08a', 6), sz=1.2)


# -------------------------------------------------------------- the level ---
def build(bays, tier, night=False):
    global NIGHT
    NIGHT = night
    look = dict(wall='#a8a196', dado='#4f9a56', trim='#2f6b48', floor='#6d5138', plan='', ceil='#9c978e' if tier == 1 else '#9ad2ec', fill='#fff3d8')
    W, _ = shell(bays, look, tier, dado=0, panels=False, beams=False); G = Green(tier); B = ('#e8486a', '#ffd24a', '#fff4e4', '#f08a3a', '#b78be0')
    sky(W, tier); painted(W, tier); meadow(W, tier, G); ivy(G, W, tier)
    # left: the oak and its swings, then the sun over the flowers
    oak(6.9, tier, G); swing(9.35, tier); tier > 1 and swing(10.75, tier, 1.5, 3.14); bench(4.6, tier); sun(13.7, tier); fountain(13.75, tier); lamp_post(12.0, tier)
    bed_of(G, 1.5, 2.9, tier, B[1:4], 1.75, (0, 1), .5 if tier > 1 else 0); bed_of(G, 15.3, 17.5, tier, B, 1.7, (1, 0, 3), .45 if tier > 1 else 0)
    # right: the pond, its bridge and willow, then the roses and the cherry tree
    lamp_post(21.9, tier); pond(tier, G); falls(tier); bridge(tier); willow(30.7, tier, G); cherry(34.6, tier, G); bench(33.7, tier)
    bed_of(G, 35.6, 37.0, tier, B[::2], 1.75, (1, 3), .5 if tier > 1 else 0)
    if tier == 1: paint_corner(15.9); barrow(31.2, 1.7); [flower(G, 21 + i * .23, 1.9 + .3 * (i % 3), .3, 0, '#fff4e4') for i in range(5)]
    else:
        bed_of(G, 20.7, 21.55, tier, B[2:], 1.75, (3, 1), .3); blanket(31.3) if tier == 3 else barrow(31.4, 1.7)
        for i in range({2: 60, 3: 170}[tier]): x = G.r.uniform(1, W - 1); y = G.r.uniform(1.6, 3.6); shore(x, y) > 1.15 and flower(G, x, y, G.r.uniform(.16, .28), G.r.choice((0, 0, 3)), G.r.choice(('#fffaf0', '#ffd24a', '#f59ab4', '#fffaf0')))
        bird(24.7, 2.1, 1.55, 'red'); can(16.9, 1.35, 0, 'red', .9)
    if tier == 3:
        for a, b in ((.9, 5.2), (32.6, 37.6)): lights_across(a, b, 2.2, 4.3, .5, 13); NIGHT and light((a + b) / 2, 1.6, 3.6, 60, '#ffca7a', 3)
        bird(9.9, 1.95, 3.26, 'blue'); bird(6.0, 2.6, 2.95, 'red', d=-1)
    if tier == 3: garland(W)
    G.done()
    for b in range(bays): light(b * BAY + 3.2, 1.3, H - .1, *((17, '#8fa8ea') if NIGHT else ({1: 62, 2: 78, 3: 84}[tier], '#fff4d6')), 3.4, size_y=1.0)
    front(can, .55, .22, 0, 'teal' if tier > 1 else 'steel', .85); tier > 1 and front(potplant, W - .5, .3, 0, 1.0, 'rust', seed=2)
    # gardeners, then everybody else
    for x, a, f in ((2.1, 'tend', 0), (12.4, 'carry', 0), (31.35, 'work', 1), (36.2, 'tend', 0), (21.2, 'tend', 0), (25.7, 'work', 0), (7.5, 'tend', 1), (22.7, 'read', 0))[:{1: 4, 2: 6, 3: 8}[tier]]: post(x, a, .85, flip=bool(f))
    for x, a, f in ((3.75, 'sit', 0), (5.45, 'sit', 1), (32.85, 'sit', 0), (34.55, 'sit', 1)): spot(x, a, 1.38, flip=bool(f))
    spot(9.35, 'sit', 1.3)
    for x, a, f in ((14.95, 'talk', 0), (16.65, 'talk', 1), (28.0, 'talk', 0), (29.7, 'talk', 1), (24.2, 'idle', 1), (10.88, 'idle', 1)): spot(x, a, .7, flip=bool(f))
