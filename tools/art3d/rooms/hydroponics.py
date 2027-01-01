"""hydroponics: one long garden under grow lights. A field of corn, tomatoes, towers of salad, a tractor, an arch of beans."""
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
    c = '#ffdde6'
    slab([(x - w / 2, z), (x + w / 2, z), (x + w / 2 - .16, z + .2), (x - w / 2 + .16, z + .2)], y - .3, .6, mat('teal' if tier == 1 else 'white', .4, wear=.4), .03)
    for dy in ((0,) if tier == 1 else (-.13, .13)): cyl(x, y + dy, z - .015, .06, w - .2, glow(c, 9), axis='x')
    light(x, y - .1, z - .08, power, '#ffeef0', w - .3, size_y=.4); mark('lamp', x, y - .1, z, w / 2, c)


def rack(x, w, tier, top=2.0):
    """Two shelves of beds with a white board behind them to throw the light back."""
    y = 3.35
    board(x, w, tier)
    for s in (-1, 1):
        for yy in (2.82, 3.9): box(x + s * (w / 2 + .02), yy, 0, .11, .11, 3.62, mat('steel' if tier == 1 else 'white', .4, wear=.4), .03)
    a, b = trough(x, y, .3, w - .06, 1.15, tier), trough(x, y, top - .42, w - .06, 1.0, tier)
    cyl(x, 2.98, top - .46, .055, w - .3, glow('#ffdde6', 7), axis='x'); light(x, 3.0, top - .52, 20 + 9 * tier, '#ffeef0', w - .4, size_y=.3); mark('lamp', x, 3, top - .47, w / 2, '#ffdde6')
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


# ------------------------------------------------------------- the big things ---
WORN = {1: .85, 2: .4, 3: .18}


def board(x, w, tier, z=.3, h=3.35):
    """White boards behind a bed, to throw the light back."""
    box(x, DEPTH - .12, z, w, .06, h, mat('#d8d2b4' if tier == 1 else '#fbf6e2', .6, wear=.6 if tier == 1 else .12), .03)


def field(x, w, tier, P):
    """Corn, two rows deep, with pumpkins along the front."""
    board(x, w, tier); z = trough(x, 3.25, 0, w, 1.6, tier, .62); n = round(w / .72)
    for row, (y, k) in enumerate(((3.72, n), (3.2, n - 1))):
        for i in range(k):
            if tier == 1 and (i * 3 + row) % 4 == 0: continue
            px = x - (k - 1) * .36 + i * .72; corn(P, px, y + .08 * (i % 2), z, (2.2, 2.6, 2.75)[tier - 1] + .2 * ((i * 2 + row) % 3) / 2, 1 if tier == 1 else 2)
    k = {1: 4, 2: 7, 3: 9}[tier]
    for i in range(k): pumpkin(P, x - w / 2 + .5 + (w - 1) * i / (k - 1), 2.75, z - .04, (.27, .36, .3, .4, .26)[i % 5] * (.85 if tier == 1 else 1), 'orange' if i % 3 == 1 else 'pumpkin')
    for i in range(round(w / .42)): P.leaf(('leaf', 'deep')[i % 2], (x - w / 2 + .3 + i * .42, 2.82, z), i * 2.1 + 3.4, 40, .5, .17, 95, .3)
    m = 3
    for i in range(m): grow(x + (i - 1) * w / m, 2.95, 3.98, w / m - .25, tier, 34)


def tomatoes(x, w, tier, P):
    """A long rack: tomatoes above, salad below."""
    a, b = rack(x, w, tier); n = round(w / .7)
    for yy in (2.82, 3.9): box(x, yy, 0, .1, .1, 3.62, mat('steel' if tier == 1 else 'white', .4, wear=.4), .03)
    for i in range(n):
        px = x - w / 2 + w * (i + .5) / n
        if tier == 1 and i % 4 == 3: lettuce(P, px, 3.15, b, .8, 'pale')
        else: tomato(P, px, 3.3, b, (.95, 1.28, 1.38)[tier - 1] + .1 * (i % 2), 3 + tier * 2 - (tier > 1))
        if tier == 1 and i % 3 == 1: continue
        lettuce(P, px, 3.0, a, 1.3, ('green', 'red', 'pale')[i % 3])
    for s in (-1, 1): grow(x + s * w / 4, 3.2, 3.74, w / 2 - .2, tier, 36)


def towers(x, w, tier, P):
    """White pipes standing in a trough, a plant in every pocket."""
    n = 6; board(x, w, tier); z = trough(x, 3.35, .1, w, .95, tier, .42)
    for i in range(n):
        px = x - w / 2 + .5 + i * (w - 1) / (n - 1)
        cyl(px, 3.4, z - .1, .18, 3.05, mat('#e6dfc6' if tier == 1 else '#fbf8ec', .3, wear=.5 if tier == 1 else .1, coat=.5), bevel=.05); cyl(px, 3.4, z + 2.93, .21, .1, mat('teal' if tier < 3 else 'brass', .35, .2))
        for k in range(6):
            zz = z + .22 + k * .47; s = -1 if (k + i) % 2 else 1
            for q, dx in ((0, s * .14), (1, -s * .06)):
                cyl(px + dx, 3.2 - .03 * q, zz + q * .2, .08, .1, mat('#e8dfc8', .4), r2=.105, bevel=.02); kind = (i + k // 2) % 4
                if tier == 1 and (i * 5 + k * 3 + q) % 5 < 2: continue
                if kind == 3 and tier > 1: berries(P, px + dx * 1.5, 3.12, zz + .1 + q * .2, .85)
                else: lettuce(P, px + dx * 1.7, 3.1, zz + .08 + q * .2, .66 if tier > 1 else .56, ('pale', 'red', 'green', 'pale')[kind])
    pipe([(x - w / 2 + .3, 3.55, z + 3.05), (x + w / 2 - .3, 3.55, z + 3.05)], .07, mat('teal', .35, .3)); mark('drip', x - 1.2, 3.1, 1.2, .3)
    for s in (-1, 1): grow(x + s * w / 4, 2.95, 3.96, w / 2 - .25, tier, 36)


def arch(x, w, tier, P, h=3.86):
    """A tunnel of climbing beans: hoops, and leaves all the way over."""
    r = P.r; m = mat({1: 'wood', 2: 'white', 3: 'brass'}[tier], .45, .3 if tier == 3 else 0, wear=WORN[tier])
    at = lambda t, k=1.0: (x + math.cos(t) * w / 2 * k, h * k * max(0, math.sin(t)) ** .72)
    for y in (2.55, 3.25, 3.95): pipe([(at(math.pi * i / 30)[0], y, at(math.pi * i / 30)[1]) for i in range(31)], .055, m, .02)
    for i in range(2, 15): q = at(math.pi * i / 16); pipe([(q[0], 2.5, q[1]), (q[0], 4.0, q[1])], .03, m)
    n = {1: 70, 2: 170, 3: 200}[tier]
    for y, frac in ((2.5, 1.0), (2.75, .5), (3.9, .4)):
        for i in range(round(n * frac)):
            t = math.pi * (i + r.random() * .8) / (n * frac); px, pz = at(t, r.uniform(.9, 1.05))
            if tier == 1 and .9 < t < 1.5: continue
            P.leaf(r.choice(('leaf', 'bright', 'deep', 'leaf', 'dark')), (px, y - r.random() * .12, pz + .05), r.uniform(0, 6.3), r.uniform(5, 60), r.uniform(.38, .56), .25, 95, .25, k=.5)
            if y < 2.6 and i % (9 if tier == 1 else 7) == 1 and pz > .7:
                P.stem('husk', [(px, y - .15, pz), (px + .03, y - .22, pz - .16), (px + .05, y - .22, pz - .34), (px + .01, y - .2, pz - .52)], .05)
            elif y < 2.6 and tier > 1 and i % 6 == 3: P.blob('berry' if tier == 3 else 'flower', (px, y - .28, pz), .075 if tier < 3 else .09)
    # what grows in its shade
    board(x, w - 1.5, tier, .3, 2.6); z = trough(x, 3.55, 0, w - 1.3, .9, tier, .5); k = 5
    for i in range(k):
        px = x + (i - 2) * (w - 2) / k
        if tier == 1 and i == 1: continue
        (lettuce(P, px, 3.4, z, 1.35, ('green', 'red', 'pale')[i % 3]) if i % 2 == 0 else carrots(P, px, 3.3, z, 1.1))
    if tier > 1: [sunflower(P, x + s * .95, 3.75, z, 1.3 + .15 * (s > 0), .85) for s in (-1, 1)]
    if tier == 3: sunflower(P, x, 3.6, z, 1.68, 1.0)
    grow(x, 3.3, 3.05, 2.2, tier, 32); [pipe([(x + s * .8, 3.3, 3.25), (x + s * .8, 3.3, at(math.pi / 2 - s * .35)[1])], .018, 'steel') for s in (-1, 1)]


def tyre(x, y, z, r, d, hub='amber', wear=.3):
    cyl(x, y, z, r, d, mat('rubber', .8, wear=.4), axis='y', bevel=.08); n = round(r * 22)
    for i in range(n): a = i * math.tau / n; b = box(x + math.cos(a) * r, y, z + math.sin(a) * r - .05, .1, d * 1.02, .1, mat('rubber', .85), .03); b.rotation_euler.y = -a
    cyl(x, y - d / 2, z, r * .56, .06, mat(hub, .4, wear=wear, coat=.3), axis='y'); cyl(x, y - d / 2 - .04, z, r * .2, .08, mat('steel', .35, .4), axis='y'); [cyl(x + math.cos(k * 1.257) * r * .38, y - d / 2 - .04, z + math.sin(k * 1.257) * r * .38, .035, .04, 'steel_dark', axis='y') for k in range(5)]


def tractor(x, tier, y=2.75):
    """The pride of the farm, when it goes. Nose to the right, 2.9 long."""
    wr = WORN[tier]; red = mat({1: '#a5583c', 2: '#d9492c', 3: '#e2452a'}[tier], .35, wear=wr, coat=(tier - 1) * .35); dk = mat('#3d3a40', .5, .2, wear=wr); trim = mat('cream' if tier < 3 else 'brass', .35, .5 if tier == 3 else 0, wear=wr * .6)
    box(x + .2, y, .5, 2.2, .55, .3, dk, .06)
    bon = box(x + .72, y, .78, 1.35, .74, .62, red, .14); box(x + .72, y - .375, 1.0, 1.1, .02, .08, trim, .01); [box(x + .5 + i * .16, y - .38, 1.12, .07, .03, .16, dk, .01) for i in range(5)]
    box(x + 1.42, y, .74, .1, .7, .66, trim, .05); [box(x + 1.48, y + (i - 2) * .12, .8, .02, .05, .54, dk, .01) for i in range(5)]
    for s in (-1, 1): cyl(x + 1.45, y + s * .36, 1.24, .11, .1, trim, axis='x'); ball(x + 1.52, y + s * .36, 1.24, .085, glow('#fff0c0', 5) if tier > 1 else mat('white', .3), sx=.5)
    cyl(x + .95, y + .1, 1.38, .055, .7, dk); cyl(x + .95, y + .1, 2.06, .07, .1, dk, r2=.09)
    if tier > 1: mark('steam', x + .95, y, 2.2, .18)
    box(x - .75, y, .72, .75, .8, .12, dk, .04); box(x - .78, y, .84, .5, .56, .14, mat('leather', .6, wear=wr), .06); b = box(x - 1.04, y, .9, .13, .56, .52, mat('leather', .6, wear=wr), .05); b.rotation_euler.y = math.radians(-12)
    pipe([(x + .08, y, 1.3), (x - .22, y, 1.62)], .035, 'steel'); o = ring(x - .24, y, 1.64, .23, .03, 'ink', axis='x'); o.rotation_euler.y += math.radians(38)
    # mudguard, wheels
    pts = [(math.cos(a) * 1.0, math.sin(a) * 1.0) for a in [math.radians(20 + 12 * i) for i in range(12)]]; inn = [(px * .86, pz * .86) for px, pz in pts[::-1]]
    slab([(x - .72 + px, .74 + pz) for px, pz in pts + inn], y - .66, .34, red, .03)
    tyre(x - .72, y - .5, .8, .8, .38, 'amber' if tier > 1 else '#9a7a4a', wr); tyre(x - .72, y + .5, .8, .8, .38)
    if tier == 1: crate(x + 1.0, y - .32, 0, .42); tyre(x + 1.75, y - .75, .4, .4, .22, '#9a7a4a', wr)
    else: tyre(x + 1.0, y - .42, .42, .42, .26, 'amber'); tyre(x + 1.0, y + .42, .42, .42, .26)


def trailer(x, tier, P, y=2.75):
    """A cart with the harvest on it."""
    wd = mat('wood' if tier < 3 else '#c98a4a', .6, wear=WORN[tier]); box(x, y, .52, 1.75, .95, .1, 'wood_dark', .03)
    for k in range(2): box(x, y - .47, .64 + k * .22, 1.75, .07, .18, wd, .02); box(x, y + .47, .64 + k * .22, 1.75, .07, .18, wd, .02)
    for s in (-1, 1): box(x + s * .86, y, .6, .07, .95, .46, wd, .02)
    pipe([(x + .85, y, .5), (x + 1.35, y, .5)], .045, 'steel_dark'); tyre(x, y - .55, .36, .36, .2, 'amber' if tier > 1 else '#9a7a4a', WORN[tier])
    if tier == 1:
        for i in range(3): pumpkin(P, x - .5 + i * .5, y - .1, .62, .28)
        return
    for i, (dx, dz, r_, c) in enumerate(((-.58, 0, .32, 'pumpkin'), (0, .02, .36, 'orange'), (.56, 0, .31, 'pumpkin'), (-.3, .4, .29, 'orange'), (.3, .42, .31, 'pumpkin'), (0, .8, .26, 'orange'))[:4 if tier == 2 else 6]): pumpkin(P, x + dx, y - .12 + .1 * (i % 2), .64 + dz, r_, c)
    for i in range(7): P.leaf('leaf' if i % 2 else 'bright', (x - .8 + i * .27, y - .42, .98), i * 1.7, 30, .4, .12, 110, .3)


def garland(x0, x1, P, y=2.5, z=4.34):
    """A vine that has found its own way along the ceiling, with little lamps in it."""
    r = P.r; n = round((x1 - x0) / .11); f = lambda x: z - .13 * abs(math.sin((x - x0) * .75))
    for i in range(n):
        x = x0 + (x1 - x0) * i / n; P.leaf(r.choice(('leaf', 'deep', 'bright', 'dark')), (x, y + r.random() * .2, f(x) + .06), r.uniform(0, 6.3), r.uniform(-30, 30), r.uniform(.26, .4), .13, 90, .25, n=5, k=.5)
        if i % 9 == 4: ball(x, y - .12, f(x) - .16, .06, glow('#ffe0a0', 9))


def handtools(x, z=1.5, n=3):
    """Fork, spade and hoe on the wall."""
    y = DEPTH - .14; box(x, y + .06, z + 1.35, n * .42 + .2, .06, .1, 'wood_dark', .02)
    for i in range(n):
        px = x + (i - (n - 1) / 2) * .42; box(px, y - .04, z + .35, .05, .05, 1.15, 'wood', .02); m = mat('steel', .35, .4)
        if i == 0: box(px, y - .04, z + .3, .3, .05, .06, m, .02); [box(px + (k - 1.5) * .08, y - .04, z - .05, .03, .04, .36, m, .01) for k in range(4)]
        elif i == 1: slab([(px - .13, z + .38), (px + .13, z + .38), (px + .12, z + .08), (px, z - .05), (px - .12, z + .08)], y - .06, .04, m, .02); box(px, y - .04, z + 1.46, .2, .05, .05, 'wood_dark', .02)
        else: box(px + .06, y - .04, z + .32, .3, .05, .09, m, .02)


def feed(x, tier, y=3.3):
    """The tank that feeds every bed."""
    m = {1: 'steel', 2: 'teal', 3: 'teal'}[tier]; tank(x, y, .82, 2.05, m, z=.32, window='green', band='steel_dark' if tier == 1 else 'brass'); gauge(x + .5, y - .72, 2.0, .17, -40)
    cyl(x, y, 2.75, .13, H - 2.75, mat('copper' if tier < 3 else 'brass', .35, .5, wear=.3)); wheel(x, y - .2, 3.35, .24, 'red')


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


def build(bays, tier):
    look = dict(THEMES['life'], wall=('#bcc09c', '#eaeac6', '#f6f3d4')[tier - 1], dado=('#6f8a64', '#5f9d5c', '#62ab58')[tier - 1], trim=('#4a5f48', '#2f6a45', '#2f7a48')[tier - 1], floor=('#8f907c', '#b5bd9c', '#d6d8b4')[tier - 1], ceil=('#7c8268', '#a9b78c', '#c3d09c')[tier - 1])
    W, t = shell(bays, look, tier, dado=1.1, beams=False)
    if tier == 3: best(W, ('#f4efcf', '#5fae54'))
    for x in (.14, W - .14): box(x, DEPTH - .16, 0, .28, .32, H, mat(t['trim'], .6, wear=.4), .05)
    P = Patch(7 + tier)
    # one pipe feeds the whole floor
    main = mat({1: 'steel', 2: 'teal', 3: 'copper'}[tier], .35, .4, wear=WORN[tier]); pipe([(.2, 3.85, 4.2), (W - .2, 3.85, 4.2)], .1, main); [cyl(x, 3.85, 4.2, .15, .12, main, axis='x') for x in range(2, 38, 3)]
    field(4.95, 6.9, tier, P); feed(9.75, tier); tomatoes(14.05, 5.9, tier, P)
    towers(23.85, 5.0, tier, P); arch(34.4, 5.7, tier, P)
    trailer(27.55, tier, P); tractor(29.95, tier)
    box(28.8, 3.95, 2.35, 1.9, .4, .07, mat('wood_dark', .6), .02)
    for i in range(5 if tier > 1 else 3):
        px = 28.08 + i * .36; box(px, 3.92, 2.42, .28, .28, .2, mat(('teal', 'cream', 'amber', 'rust', 'mint')[i], .6, wear=.4), .03)
        for k in range(8): P.leaf(('bright', 'leaf')[k % 2], (px, 3.92, 2.62), k * .8, 62, .32 + .1 * (i % 2), .05, 80, .2)
    handtools(30.65, 1.75); hat(27.3, 2.75)
    for i, x in enumerate((8.75, 10.9, 27.2, 31.1)):
        if tier == 3 or (tier == 2 and i % 2 == 0): basket(P, x, 3.0, 3.05 - .12 * (i % 2), i)
    for x, c in ((9.75, 'rust'), (28.4, 'amber'), (30.6, 'rust')): bell_lamp(x, 1.8, .6, power=52, shade=c if tier < 3 else 'brass', r=.38)
    if tier == 3:
        garland(1.2, 17.2, P); garland(21.2, 37.2, P)
        for i, (x, h) in enumerate(((1.0, 2.2), (8.6, 2.0), (10.95, 1.9), (17.2, 2.1), (26.55, 2.1), (37.45, 2.3))): tub(x, 2.55, .3, .42, 3, 'rust'); sunflower(P, x, 2.55, .42, h, 1.0)
    was, Room.fg = Room.fg, True; Q = Patch(3); harvest(Q, .7, .2, .52)
    if tier > 1: harvest(Q, W - .7, .2, .58)
    Q.done(); Room.fg = was; P.done()
    for x in (3.4, 8.6, 14.0, 23.8, 29.0, 34.6): light(x, 1.2, H - .3, 44 if tier > 1 else 30, '#fff4d8', 3.4, size_y=.6)
    A = [(2.2, 'tend', 1), (6.4, 'tend', 1), (9.8, 'read', 1), (13.0, 'tend', 1), (22.6, 'tend', 1), (26.3, 'carry', 1), (31.4, 'hammer', 1), (34.6, 'work', 1),
         (4.3, 'carry', 2), (15.6, 'tend', 2), (24.6, 'tend', 2), (36.6, 'tend', 2), (8.1, 'work', 3), (17.1, 'carry', 3), (28.6, 'read', 3), (33.0, 'tend', 3)]
    for x, a, least in A:
        if tier >= least: post(x, a, flip=x in (6.4, 15.6, 24.6, 31.4, 36.6))
