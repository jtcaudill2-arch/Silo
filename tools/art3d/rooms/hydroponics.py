"""hydroponics: a garden under grow lights: tomatoes, corn, beans on strings, fat lettuces, pumpkins."""
from props import *
from rooms.foundry import ring


# ---------------------------------------------------------------- plants ---
class Patch:
    """Collects leaves, stems and fruit by colour, so a whole bed is a handful of objects."""

    def __init__(self, seed=1):
        self.b = {}; self.r = random.Random(seed)

    def bm(self, c):
        if c not in self.b: self.b[c] = bmesh.new()
        return self.b[c]

    def leaf(self, c, p, az, el, L, w, droop=60, fold=0.3, wave=0.0, n=6, k=0.7):
        """One leaf from p, heading az (radians, seen from above), rising at el degrees and bending over by droop."""
        bm = self.bm(c); e = math.radians(el); p = Vector(p); side = Vector((-math.sin(az), math.cos(az), 0)); rows = []
        for i in range(n + 1):
            t = i / n; ww = w * (math.sin(math.pi * t ** k) + 0.10 * (1 - t)); up = Vector((-math.cos(az) * math.sin(e), -math.sin(az) * math.sin(e), math.cos(e)))
            rows.append([bm.verts.new(p + side * ww * s + up * (abs(s) * fold * ww + wave * abs(s) * math.sin(i * 2.6 + s * 2))) for s in (-1, -.5, 0, .5, 1)])
            p = p + Vector((math.cos(az) * math.cos(e), math.sin(az) * math.cos(e), math.sin(e))) * (L / n); e -= math.radians(droop) / n
        for a, b in zip(rows, rows[1:]):
            for j in range(4): bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))

    def blob(self, c, p, r, sx=1, sy=1, sz=1, ribs=0, seg=18):
        bm = self.bm(c); vs = bmesh.ops.create_uvsphere(bm, u_segments=seg if not ribs else 48, v_segments=12, radius=1)['verts']
        for v in vs:
            q = r
            if ribs: q = r * (1 - 0.13 * (1 - abs(math.cos(math.atan2(v.co.y, v.co.x) * ribs / 2))) * (1 - v.co.z ** 4))
            v.co = Vector((v.co.x * q * sx + p[0], v.co.y * q * sy + p[1], v.co.z * r * sz + p[2]))

    def stem(self, c, pts, r=0.02):
        bm = self.bm(c); rings = []
        for i, p in enumerate(pts):
            p = Vector(p); d = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
            u = d.cross(Vector((0, 1, 0.01))).normalized(); v = d.cross(u); q = r * (1 - 0.5 * i / len(pts))
            rings.append([bm.verts.new(p + (u * math.cos(a) + v * math.sin(a)) * q) for a in (j * math.pi / 3 for j in range(6))])
        for a, b in zip(rings, rings[1:]):
            for j in range(6): bm.faces.new((a[j], a[(j + 1) % 6], b[(j + 1) % 6], b[j]))

    def done(self):
        shine = dict(red=(.22, .7), tomato=(.22, .7), pumpkin=(.4, .3), yellow=(.5, 0), corn=(.4, .2), aubergine=(.2, .8))
        for c, bm in self.b.items():
            me = bpy.data.meshes.new('plants'); bm.to_mesh(me); bm.free()
            rough, coat = shine.get(c, (.5, 0)); _add_plain(bpy.data.objects.new('plants', me), mat(HUES.get(c, c), rough, wear=.45, coat=coat, scale=2.2))
        self.b = {}


HUES = dict(leaf='#76c944', bright='#9bdb52', deep='#3f8f3c', dark='#2f7440', lime='#b9e560', purple='#8d3f6b', wine='#6b2c55', tomato='#e5402c', orange='#ef8a2a',
            pumpkin='#ee8126', corn='#f7ce45', husk='#a5d05a', petal='#fbc02d', seed='#5a3420', berry='#e23a3f', carrot='#f08030', flower='#f6e9f2', pink='#ee8fb4', aubergine='#5b3678', stalk='#5da23f')


def _add_plain(o, m):
    bpy.context.scene.collection.objects.link(o); o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    o['fg'] = Room.fg
    return o


def lettuce(P, x, y, z, s=1.0, kind='green'):
    a, b, c = dict(green=('deep', 'leaf', 'lime'), red=('wine', 'purple', 'leaf'), pale=('leaf', 'bright', 'lime'))[kind]
    q = P.r.random() * 6
    for ring_, (col, n, el, L, w) in enumerate(((a, 7, 22, .42, .17), (b, 6, 48, .38, .17), (c, 5, 74, .32, .13))):
        for i in range(n): P.leaf(col, (x, y, z), q + ring_ * .5 + i * math.tau / n, el, L * s, w * s, 48, .35, .035 * s)
    P.blob(c, (x, y, z + .16 * s), .13 * s)


def tomato(P, x, y, z, h=1.4, fruit=6, cane=True):
    r = P.r
    if cane: P.stem('wood', [(x + .03, y + .05, z), (x + .03, y + .05, z + h * 1.02)], .022)
    P.stem('stalk', [(x + math.sin(i * 1.7) * .04, y, z + h * i / 6) for i in range(7)], .035)
    n = int(h / .1)
    for i in range(n):
        zz = z + .12 + i * (h - .1) / n; az = i * 2.4 + x
        L = (.52 - .2 * i / n)
        P.leaf(r.choice(('leaf', 'deep', 'bright')), (x, y, zz), az, 28, L, .16, 80, .3, .02)
        for sgn in (-.9, .9): P.leaf('deep' if i % 2 else 'leaf', (x + math.cos(az) * L * .3, y + math.sin(az) * L * .3, zz + .08), az + sgn, 12, L * .6, .115, 70, .3)
    for i in range(fruit):
        zz = z + h * (.16 + .66 * i / max(1, fruit - 1)); dx = (.19 if i % 2 else -.19) + r.uniform(-.05, .05); q = r.uniform(.105, .15)
        P.blob(r.choice(('tomato', 'tomato', 'tomato', 'orange')), (x + dx, y - .3 - r.random() * .06, zz), q, sz=.9)
        for k in range(4): P.leaf('dark', (x + dx, y - .33, zz + q * .82), k * 1.57 + .4, 5, .12, .028, 40, 0, n=2)


def corn(P, x, y, z, h=2.6, cobs=2):
    P.stem('stalk', [(x, y, z + h * i / 5) for i in range(6)], .06)
    for i in range(10):
        az = (0 if i % 2 else math.pi) + P.r.uniform(-.5, .5) - (.35 if i % 2 else -.35); zz = z + h * (.05 + .088 * i)
        P.leaf(('leaf', 'deep', 'bright', 'leaf')[(i + int(x * 3)) % 4], (x, y, zz), az, 68 - i, h * (.46 - .016 * i), .125, 122, .4, 0, n=9, k=.5)
    for i in range(7): P.leaf('corn', (x, y, z + h * .95), i * .9, 70, .42, .035, 50, 0, n=4)
    for i in range(cobs):
        s = 1 if i % 2 else -1; bx, bz = x + s * .1, z + h * (.34 + .17 * i)
        for k in range(7): P.blob('corn', (bx + s * (.035 + k * .032), y - .2, bz + .06 + k * .068), .115 - abs(k - 2) * .011, sz=.8, seg=12)
        for d in (-.5, .5, 1.5): P.leaf('husk', (bx, y - .17, bz - .08), (0 if s > 0 else math.pi) - .6 + d * .5 * s, 62, .42, .1, 10, .5)


def beans(P, x, y, z, h, w, n=5, pods=True):
    """A row of climbing beans on strings from a trough up to a bar."""
    r = P.r
    for j in range(n):
        sx = x - w / 2 + w * (j + .5) / n; top = h * r.uniform(.84, 1.0)
        P.stem('paper', [(sx, y, z), (sx, y, z + h)], .012)
        P.stem('stalk', [(sx + math.sin(k * .9 + j) * .06, y + math.cos(k * .9 + j) * .05, z + top * k / 16) for k in range(17)], .022)
        m = int(top / .085)
        for i in range(m):
            zz = z + .1 + i * top / m; az = i * 2.4 + j * 1.3
            P.leaf(r.choice(('leaf', 'bright', 'deep', 'leaf')), (sx, y, zz), az, 32, r.uniform(.34, .48), .21, 95, .25, k=.5)
            if pods and i % 6 == 1:
                px = sx + r.uniform(-.14, .14)
                P.stem('husk', [(px, y - .2, zz + .06), (px + .03, y - .32, zz - .06), (px + .04, y - .34, zz - .2), (px, y - .32, zz - .34)], .04)
            elif pods and i % 7 == 3: P.blob(r.choice(('flower', 'pink')), (sx + r.uniform(-.14, .14), y - .32, zz), .07)


def sunflower(P, x, y, z, h, s=1.0, turn=0.0):
    P.stem('stalk', [(x, y, z), (x + .05, y, z + h * .4), (x - .02, y, z + h * .8), (x, y - .05, z + h), (x, y - .14, z + h + .02)], .05 * s)
    for i in range(int(h / .3)): P.leaf('deep' if i % 2 else 'leaf', (x, y, z + .2 + i * .3), (0 if i % 2 else math.pi) - .4 + (.8 if i % 2 == 0 else 0), 30, .46 * s, .17 * s, 85, .3)
    cx, cy, cz = x, y - .16, z + h + .02
    # petals stand in the picture plane, so the flower looks at us
    for lay, (n, L, c) in enumerate(((15, .36, 'orange'), (15, .32, 'petal'))):
        bm = P.bm(c)
        for i in range(n):
            a = (i + lay * .5) * math.tau / n; d = Vector((math.cos(a), 0, math.sin(a))); u = Vector((-math.sin(a), 0, math.cos(a))); o = Vector((cx, cy - lay * .03, cz)); rows = []
            for k in range(5):
                t = k / 4; ww = .055 * s * (math.sin(math.pi * (t * .9 + .08))); q = o + d * (.13 + L * t) * s + Vector((0, -.05 * math.sin(t * 2.6), 0))
                rows.append([bm.verts.new(q + u * ww * e + Vector((0, .015 * abs(e), 0))) for e in (-1, 0, 1)])
            for g, h2 in zip(rows, rows[1:]):
                for j in range(2): bm.faces.new((g[j], g[j + 1], h2[j + 1], h2[j]))
    P.blob('seed', (cx, cy - .03, cz), .2 * s, sy=.35); P.blob('orange', (cx, cy - .075, cz), .1 * s, sy=.3)


def pumpkin(P, x, y, z, r=.36, c='pumpkin'):
    P.blob(c, (x, y, z + r * .76), r, sz=.78, ribs=10); P.stem('moss', [(x, y, z + r * 1.4), (x + .03, y, z + r * 1.6), (x + .11, y - .02, z + r * 1.78)], .055)


def berries(P, x, y, z, s=1.0):
    for i in range(9): P.leaf(('leaf', 'deep', 'bright')[i % 3], (x, y, z), i * 2.4, 42, .3 * s, .11 * s, 90, .3, .02)
    for i in range(2):
        px, pz = x + (i - .5) * .24 * s, z + (.02 if i % 2 else .1); P.blob('berry', (px, y - .27, pz), .065, sz=1.25); P.blob('bright', (px, y - .27, pz + .07), .04, sz=.4)


def carrots(P, x, y, z, s=1.0):
    for i in range(3):
        px = x + (i - 1) * .17; P.blob('carrot', (px, y - .08, z), .075, sz=1.1)
        for k in range(7): P.leaf('bright' if k % 2 else 'leaf', (px, y - .08, z + .05), k * .9, 74, .34 * s, .035, 45, 0)


# ------------------------------------------------------------- furniture ---
def trough(x, y, z, w, d, tier, h=.42, m=None):
    """A bed of soil. Planks and patches at first, enamel later, a brass lip at the end."""
    if tier == 1:
        for k in range(2): box(x, y, z + k * h / 2, w, d, h / 2 - .012, mat('#d9b98a' if k else '#c9a273', .7, wear=.8), .03)
        for sx in (-1, 1): box(x + sx * (w / 2 - .12), y - d / 2 - .02, z, .16, .06, h, 'steel_dark', .02)
    else:
        box(x, y, z, w, d, h, mat('#f3ecd8', .3, wear=.25 if tier == 2 else .1, coat=.4), .08)
        box(x, y, z + h - .06, w + .06, d + .06, .07, mat('teal', .35, wear=.2) if tier == 2 else mat('brass', .3, .7), .03)
    box(x, y, z + h - .04, w - .14, d - .14, .06, mat('soil', .9, wear=.5), .02)
    return z + h


def grow(x, y, z, w, tier, power=42):
    """A grow light in a white tin hood: pink and warm."""
    c = '#ffc4e4'
    slab([(x - w / 2, z), (x + w / 2, z), (x + w / 2 - .16, z + .2), (x - w / 2 + .16, z + .2)], y - .3, .6, mat('teal' if tier == 1 else 'white', .4, wear=.4), .03)
    for dy in ((0,) if tier == 1 else (-.13, .13)): cyl(x, y + dy, z - .015, .06, w - .2, glow(c, 9), axis='x')
    light(x, y - .1, z - .08, power, '#ffd3e6', w - .3, size_y=.4); mark('lamp', x, y - .1, z, w / 2, c)


def hang(x, y, z, w):
    for s in (-1, 1): pipe([(x + s * w * .36, y, z + .2), (x + s * w * .36, y, H)], .018, 'steel')


def rack(x, w, tier, top=2.0):
    """Two shelves of beds with a white board behind them to throw the light back."""
    y = 3.35
    box(x, DEPTH - .12, .3, w, .06, 3.35, mat('#f0ead8', .6, wear=.5 if tier == 1 else .15), .03)
    for s in (-1, 1): 
        for yy in (2.82, 3.9): box(x + s * (w / 2 + .02), yy, 0, .11, .11, 3.62, mat('steel' if tier == 1 else 'white', .4, wear=.4), .03)
    a, b = trough(x, y, .3, w - .06, 1.15, tier), trough(x, y, top - .42, w - .06, 1.0, tier)
    cyl(x, 2.98, top - .46, .055, w - .3, glow('#ffc4e4', 7), axis='x'); light(x, 3.0, top - .52, 15 + 6 * tier, '#ffd3e6', w - .4, size_y=.3); mark('lamp', x, 3, top - .47, w / 2, '#ffc4e4')
    box(x, y, 3.62, w + .16, .16, .1, mat('steel' if tier == 1 else 'white', .4, wear=.4), .03)
    return a, b


def tub(x, y, r, h, tier, m='rust'):
    cyl(x, y, 0, r * .86, h, mat(m, .45, wear=.7 if tier == 1 else .3, coat=.2), r2=r, bevel=.05)
    for k in (.2, .82): cyl(x, y, h * k, r * (.9 + .12 * k), .08, mat('steel_dark' if tier < 3 else 'brass', .35, .5), bevel=.03)
    cyl(x, y, h - .05, r * .92, .06, mat('soil', .9, wear=.5))
    return h


def can(x, y, z, m='teal', s=1.0):
    """A watering can."""
    cyl(x, y, z, .2 * s, .34 * s, mat(m, .35, wear=.3, coat=.4), r2=.17 * s); ring(x - .06 * s, y, z + .36 * s, .16 * s, .025 * s, mat(m, .35))
    pipe([(x + .15 * s, y, z + .08 * s), (x + .34 * s, y, z + .2 * s), (x + .46 * s, y, z + .42 * s)], .035 * s, mat(m, .35)); cyl(x + .47 * s, y, z + .41 * s, .05 * s, .06 * s, 'brass', r2=.09 * s)


def basket(P, x, y, z, kind=0):
    """A hanging basket with something trailing out of it."""
    pipe([(x, y, H), (x, y, z + .28)], .015, 'steel'); dome_ = ball(x, y, z + .12, .27, mat('wood', .8, wear=.6), sz=.72)
    cyl(x, y, z + .13, .285, .06, 'wood_dark')
    for i in range(16): P.leaf(('leaf', 'bright', 'deep')[i % 3], (x, y, z + .18), i * 2.4, 48 if i % 2 else 20, .46 + .12 * (i % 3), .085, 135, .3, n=7)
    for i in range(6): P.blob(('pink', 'berry', 'petal')[kind % 3], (x + math.cos(i * 1.1 + 3) * .3, y - .2 - .05 * (i % 2), z + .3 - .08 * (i % 3)), .06)


# ------------------------------------------------------------------ bays ---
def bay_tomatoes(o, tier, P, flip=False):
    X = (lambda d: o + BAY - d) if flip else (lambda d: o + d)
    x, w = X(2.35), 3.5
    a, b = rack(x, w, tier)
    n = 5
    for i in range(n):
        px = x - w / 2 + w * (i + .5) / n
        if tier == 1 and i == 3: lettuce(P, px, 3.15, b, .8, 'pale'); continue
        tomato(P, px, 3.3, b, (1.0, 1.28, 1.38)[tier - 1] + .1 * (i % 2), 4 + tier)
    for i in range(5):
        px = x - w / 2 + w * (i + .5) / 5
        if tier == 1 and i == 1: continue
        lettuce(P, px, 3.0, a, 1.35, ('green', 'red', 'pale', 'green', 'red')[i])
    grow(x, 3.2, 3.72, w - .2, tier, 46)
    # corn in a tub, tall enough to touch the lights
    cx = X(5.05); h = tub(cx, 3.2, .78, .8, tier, 'rust')
    for i, (dx, dy) in enumerate(((-.34, .1), (.36, .15), (.02, -.3))[:2 + (tier > 1)]): corn(P, cx + dx, 3.2 + dy, h, 2.35 + .22 * (i % 2) + .08 * tier, 2)
    for i in range(6): P.leaf('leaf', (cx, 3.2, h), i * 1.05 + .3, 30, .55, .12, 90, .3)
    pumpkin(P, X(4.35), 2.35, 0, .3); 
    if tier > 1: pumpkin(P, X(4.0), 2.75, 0, .22, 'orange')
    bell_lamp(X(5.0), 1.9, .55, power=48, shade='rust' if tier < 3 else 'brass', r=.36)


def bay_beans(o, tier, P, flip=False):
    X = (lambda d: o + BAY - d) if flip else (lambda d: o + d)
    x, w = X(4.45), 3.0
    box(x, DEPTH - .12, .3, w + .2, .06, 3.35, mat('#f0ead8', .6, wear=.5 if tier == 1 else .15), .03)
    z = trough(x, 3.3, .22, w, 1.0, tier, .5)
    beans(P, x, 3.35, z, 2.85, w - .3, 5 if tier == 1 else 6)
    for s in (-1, 1): box(x + s * (w / 2 - .02), 3.35, .2, .1, .1, 3.45, mat('wood', .7, wear=.5), .03)
    box(x, 3.35, 3.6, w + .16, .12, .1, mat('wood', .7, wear=.5), .03)
    for i in range(4 if tier > 1 else 3): lettuce(P, x - w / 2 + .45 + i * .7, 2.98, z, .72, ('pale', 'red')[i % 2])
    grow(x, 3.0, 3.86, w - .3, tier, 44)
    # a mixing tank for the feed, and seedlings on a stand
    tx = X(1.15); tank(tx, 3.3, .58, 1.75, 'verdigris' if tier < 3 else 'teal', z=.35, window='green', band='steel_dark' if tier == 1 else 'brass')
    gauge(tx + .0, 2.68, 2.0, .17, -40); pipe([(tx, 3.3, 2.3), (tx, 3.3, 3.45), (X(2.7), 3.6, 3.45), (X(2.7), 3.6, 1.0), (X(3.05), 3.5, .55)], .075, mat('copper', .35, .5, wear=.3))
    wheel(X(2.05), 3.62, 3.45, .17, 'red')
    box(X(2.25), 3.1, 0, .85, .8, .72, mat('wood', .7, wear=.7), .05); box(X(2.25), 3.1, .72, .95, .9, .08, mat('wood_dark', .6, wear=.4), .03)
    if tier == 1: carrots(P, X(2.25), 3.05, .84, .9); can(X(2.05), 2.9, .8, 'red', .0001)
    else: pumpkin(P, X(2.28), 3.1, .8, .34)
    for i in range(2): P.leaf('leaf', (X(2.3), 3.1, .82), i * 2 + 3.6, 20, .4, .1, 60, .3)
    bell_lamp(X(1.6), 1.9, .55, power=46, shade='teal' if tier < 3 else 'brass', r=.36)


def bay_towers(o, tier, P, flip=False):
    """White pipes standing up, a plant in every pocket, and a potting bench."""
    X = (lambda d: o + BAY - d) if flip else (lambda d: o + d)
    n = 4; w = 3.5; x = X(2.5)
    box(x, DEPTH - .12, .3, w + .2, .06, 3.35, mat('#8fb7a0', .6, wear=.5), .03)
    z = trough(x, 3.35, .12, w, .95, tier, .42)
    for i in range(n):
        px = x - w / 2 + .48 + i * (w - .96) / (n - 1)
        cyl(px, 3.4, z - .1, .17, 3.05, mat('#f6f1e2', .3, wear=.35 if tier == 1 else .1, coat=.5), bevel=.05); cyl(px, 3.4, z + 2.93, .2, .1, mat('teal' if tier < 3 else 'brass', .35, .2))
        for k in range(6):
            zz = z + .25 + k * .47; s = -1 if (k + i) % 2 else 1
            for q, dx in ((0, s * .13), (1, -s * .05)):
                cyl(px + dx, 3.2 - .03 * q, zz + q * .2, .075, .1, mat('#e8dfc8', .4), r2=.1, bevel=.02)
                kind = (i + k // 2) % 4
                if kind == 3 and tier > 1: berries(P, px + dx * 1.5, 3.12, zz + .1 + q * .2, .8)
                elif not (tier == 1 and (i * 5 + k * 3 + q) % 9 == 0): lettuce(P, px + dx * 1.7, 3.1, zz + .08 + q * .2, .58, ('pale', 'red', 'green', 'pale')[kind])
    pipe([(x - w / 2 + .3, 3.55, z + 3.05), (x + w / 2 - .3, 3.55, z + 3.05), (X(5.9), 3.75, z + 3.05), (X(5.9), 3.75, .2)], .07, mat('teal', .35, .3))
    grow(x, 2.95, 3.9, w - .3, tier, 46); mark('drip', x, 3.1, 1.0, .5)
    # potting bench under a shelf of seedlings
    bx = X(5.15); table(bx, 3.35, 1.5, .85, 1.05, 'wood')
    for i in range(3):
        px = bx - .5 + i * .42; cyl(px, 3.2, 1.05, .13, .22, mat('rust', .7, wear=.4), r2=.17)
        for k in range(7): P.leaf('bright', (px, 3.2, 1.27), k * .9, 60, .24, .06, 70, .2)
    can(bx + .5 * (-1 if flip else 1) - .1, 3.4, 1.05, 'red', .95)
    box(bx, 3.95, 2.35, 1.5, .4, .07, mat('wood_dark', .6), .02)
    for i in range(4):
        px = bx - .54 + i * .36; box(px, 3.92, 2.42, .28, .28, .2, mat(('teal', 'cream', 'amber', 'rust')[i], .6, wear=.4), .03)
        for k in range(8): P.leaf(('bright', 'leaf')[k % 2], (px, 3.92, 2.62), k * .8, 62, .3 + .1 * (i % 2), .05, 80, .2)
    pumpkin(P, bx - .3, 3.2, 0, .32); pumpkin(P, bx + .32, 3.0, 0, .24, 'orange')
    bell_lamp(bx - .1, 1.9, .6, power=46, shade='amber' if tier < 3 else 'brass', r=.36)


def bay_field(o, tier, P, flip=False):
    """A bed of corn and pumpkins the width of the bay."""
    x, w = o + 3.2, 5.3
    box(x, DEPTH - .12, .3, w, .06, 3.35, mat('#f0ead8', .6, wear=.5 if tier == 1 else .15), .03)
    z = trough(x, 3.3, 0, w, 1.35, tier, .62)
    for i in range(7 if tier > 1 else 6): corn(P, x - w / 2 + .5 + i * (4.3 / (6 if tier > 1 else 5)), 3.55 - .22 * (i % 2), z, 2.45 + .22 * ((i * 2) % 3) / 2, 2)
    for i, (dx, r) in enumerate(((-2.1, .28), (-1.0, .36), (.35, .27), (1.45, .38), (2.25, .24))): pumpkin(P, x + dx, 2.93, z - .04, r, 'orange' if i % 2 else 'pumpkin')
    for i in range(10): P.leaf(('leaf', 'deep')[i % 2], (x - 2.4 + i * .52, 2.95, z), i * 2.1 + 3.4, 40, .5, .17, 95, .3)
    grow(x - 1.35, 3.0, 3.86, 2.3, tier, 36); grow(x + 1.35, 3.0, 3.86, 2.3, tier, 36)


def harvest(P, x, y, s=.62):
    """A crate of what came off the plants this morning."""
    crate(x, y, 0, s, '#c99a62')
    for i, (c, dx, dy, r) in enumerate((('tomato', -.17, -.1, .12), ('tomato', .02, -.14, .13), ('orange', .18, -.08, .11), ('corn', -.1, .1, .12), ('aubergine', .14, .1, .13), ('tomato', 0, .02, .12))):
        P.blob(c, (x + dx * s / .62, y + dy * s / .62, s + .04 + .05 * (i % 2)), r * s / .62, sx=1.5 if c == 'aubergine' else 1)
    for i in range(6): P.leaf('bright' if i % 2 else 'leaf', (x + .1, y + .12, s), i * 1.1, 58, .34, .07, 60)


def hat(x, z):
    """Somebody's straw hat on its hook."""
    m = mat('#e8c06a', .8, wear=.4); y = DEPTH - .1
    cyl(x, y - .05, z, .3, .05, m, axis='y', bevel=.02); ball(x, y - .1, z, .17, m, sy=.9); ring(x, y - .1, z, .17, .03, 'red')


def seeds(x, z, k=0):
    """A poster of a very proud vegetable."""
    y = DEPTH - .03
    box(x, y, z, .74, .04, .95, mat('paper', .8, wear=.3), .01); box(x, y - .03, z + .06, .64, .02, .83, mat(('#e9b86a', '#9ccbb4', '#e8a08a')[k % 3], .8), .01)
    c = ('tomato', 'pumpkin', 'aubergine')[k % 3]; ball(x, y - .05, z + .42, .22, mat(HUES[c], .6), sy=.12, sz=(.95, .8, 1.15)[k % 3])
    for i in range(3): q = ball(x + (i - 1) * .08, y - .07, z + .67, .1, mat('leaf', .6), sx=.35, sy=.2); q.rotation_euler.y = (i - 1) * .7
    box(x, y - .05, z + .11, .44, .01, .06, 'ink', 0)


def build(bays, tier):
    W, t = shell(bays, dict(THEMES['life'], wall='#c3d2ae', dado='#4f8a72', floor='#93a092', fill='#fff0cf'), tier)
    plan = {1: 'T', 2: 'TB', 3: 'TVB', 4: 'BTVF'}[bays]
    for b, k in enumerate(plan):
        o = b * BAY; P = Patch(b * 7 + tier)
        dict(T=bay_tomatoes, B=bay_beans, V=bay_towers, F=bay_field)[k](o, tier, P, flip=bays == 4 and k == 'B')
        if tier == 3:
            for i in range(2): sunflower(P, o + (5.85 if k != 'B' else 2.45) + (.0 if i else -.5), 2.62 if k != 'B' else 3.7, 0, 1.55 + .5 * i, .9)
        if tier > 1:
            for i, dx in enumerate(dict(T=(4.35, 5.75), B=(1.2,), V=(4.7, 5.6), F=())[k]):
                if tier == 3 or i == 0: basket(P, o + (BAY - dx if bays == 4 and k == 'B' else dx), 3.1, 3.0 - .2 * i, i + b)
        dict(T=lambda: hat(o + 5.9, 3.1), B=lambda: seeds(o + (.62 if bays != 4 else 5.75), 2.65, 1), V=lambda: hat(o + 5.9, 3.0), F=lambda: None)[k]()
        # a crate of the crop at the glass, by the wall
        was, Room.fg = Room.fg, True; Q = Patch(b)
        if b == bays - 1: harvest(Q, W - .62, .2, .58)
        elif b == 0 and tier > 1: harvest(Q, .62, .2, .5)
        Q.done(); Room.fg = was
        P.done()
        light(o + 3.2, 1.2, H - .3, 46, '#fff0cc', 3.4, size_y=.6)
        post(o + 1.3, 'tend'); post(o + 3.1, 'tend', flip=k != 'B'); post(o + 5.0, 'read', flip=b % 2 == 0)
        mark('drip', o + 2.4, 2.8, 1.6, .2)
