"""things.py - small things several of these places share: cloth, books, mugs, lamps, coats, bags, a stove."""
import kit
from props import *

def drape(x0, x1, y, z0, z1, m, tie=None, folds=None, amp=0.055):
    """A hanging cloth in folds. tie='l' or 'r' gathers it to that side at two thirds down."""
    w = x1 - x0; folds = folds or max(2, round(w / 0.17)); nx, nz = folds * 6, 14

    def make(bm):
        g = []
        for j in range(nz + 1):
            v = j / nz; k = 1.0
            if tie: k = 1 - 0.58 * math.exp(-((v - 0.66) / 0.2) ** 2) - (0.2 if v > 0.66 else 0) * (1 - math.exp(-((v - 0.66) / 0.2) ** 2))
            row = []
            for i in range(nx + 1):
                u = i / nx
                x = x0 + u * w * k if tie == 'l' else x1 - (1 - u) * w * k if tie == 'r' else x0 + u * w
                row.append(bm.verts.new((x, y + amp * math.sin(u * folds * math.tau) * (0.45 + 0.55 * v), z1 - v * (z1 - z0))))
            g.append(row)
        for j in range(nz):
            for i in range(nx): bm.faces.new((g[j][i], g[j + 1][i], g[j + 1][i + 1], g[j][i + 1]))
    o = kit._add(kit._mesh('drape', make), m)
    if tie:
        zt = z1 - 0.66 * (z1 - z0); xt = x0 + w * .2 if tie == 'l' else x1 - w * .2
        ball(xt, y, zt, w * .26, 'brass', sy=.35, sz=.22)
    return o


def many(cubes, mats, bevel=0.015, seg=2):
    """Lots of small blocks as one object. cubes: (x, y, z of the middle, w, d, h, lean in degrees, index into mats)."""
    def make(bm):
        for x, y, z, w, d, h, lean, k in cubes:
            c, s = math.cos(math.radians(lean)), math.sin(math.radians(lean)); vs = []
            for sx, sy, sz in ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)):
                a, b = sx * w / 2, sz * h / 2; vs.append(bm.verts.new((x + a * c + b * s, y + sy * d / 2, z - a * s + b * c)))
            for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
                bm.faces.new([vs[i] for i in f]).material_index = k
    o = kit._add(kit._mesh('many', make), mats[0], bevel, seg)
    for m in mats[1:]: o.data.materials.append(as_mat(m))
    return o

BOOKS = ('rust', 'teal', 'amber', 'navy', 'green', 'plum', 'cream', 'red', 'blue')

def books(x0, x1, y, z, h=0.42, d=0.34, seed=1, colors=BOOKS, lean=True, thick=(.06, .12)):
    """A row of books, spines to the glass, standing on z. One object."""
    rnd = random.Random(seed); x = x0; cubes = []; gold = len(colors)
    while True:
        t = rnd.uniform(*thick); hh = h * rnd.uniform(.72, 1)
        if x + t > x1: break
        a = 0
        if lean and x + t * 4 < x1 and rnd.random() < .1: a = 14; x += hh * .12
        k = rnd.randrange(len(colors)); cubes.append((x + t / 2, y, z + hh / 2, t * .94, d, hh, a, k))
        if t > .08 and not a: cubes.append((x + t / 2, y - d / 2, z + hh * .74, t * .8, .02, .035, 0, gold)); cubes.append((x + t / 2, y - d / 2, z + hh * .2, t * .8, .02, .02, 0, gold))
        x += t + (hh * .16 if a else .004)
    return many(cubes, [mat(c, .6, wear=.4) for c in colors] + [mat('#e8c878', .4)], .01)


def oval(x, y, z, r, h, m, sx=1.0, sy=0.55):
    o = cyl(x, y, z, r, h, m, bevel=.012, seg=56); o.scale = (sx, sy, 1); return o


def rug(x, y, r=1.3, colors=('rust', 'cream', 'teal', 'amber'), sx=1.0, sy=.5, wear=.6):
    """A braided oval rug."""
    n = len(colors) * 2 - 1
    for i in range(n): oval(x, y, 0, r * (1 - i / (n + .6)), .02 + i * .007, mat(colors[min(i, 2 * len(colors) - 2 - i) if i >= len(colors) else i], .95, wear=wear), sx, sy)


def cat(x, y, z=0, s=1.0, m='orange', belly='cream', flip=False):
    """Asleep, curled up, tail over the nose."""
    d = -1 if flip else 1; fur = mat(m, .85, wear=.3)
    ball(x, y, z + .2 * s, .34 * s, fur, sx=1.2, sy=.85, sz=.62)
    ball(x - d * .3 * s, y - .16 * s, z + .2 * s, .18 * s, fur, sx=1.05, sz=.9); ball(x - d * .36 * s, y - .3 * s, z + .15 * s, .075 * s, belly, sx=1.2)
    for e in (-.1, .07): cyl(x - d * (.3 + e) * s, y - .14 * s, z + .33 * s, .065 * s, .12 * s, fur, r2=.008, bevel=.004)
    pipe([(x + d * .36 * s, y - .1 * s, z + .1 * s), (x + d * .2 * s, y - .36 * s, z + .07 * s), (x - d * .16 * s, y - .38 * s, z + .07 * s)], .06 * s, fur)
    ball(x - d * .16 * s, y - .38 * s, z + .07 * s, .068 * s, belly)
    for k in range(3): ball(x + d * (.02 + k * .13) * s, y - .02 * s, z + (.4 - k * .02) * s, .05 * s, mat(mixc(m, 'rust', .7), .9), sx=.5, sy=2.6, sz=.35)


def mug(x, y, z, m='red', s=1.0):
    cyl(x, y, z, .075 * s, .16 * s, mat(m, .3, coat=.4), bevel=.015); ring(x + .085 * s, y, z + .08 * s, .05 * s, .016 * s, mat(m, .3, coat=.4)); cyl(x, y, z + .155 * s, .062 * s, .008, 'wood_dark')


def picture(x, z, w=.8, h=.6, kind='hills', frame='wood_dark', y=DEPTH, tilt=0):
    """A framed picture on the back wall, foot at z."""
    box(x, y - .05, z, w, .08, h, mat(frame, .45, wear=.3), .03, tilt=tilt); a, b = w - .16, h - .16; z += .08; f = y - .1
    if kind == 'hills':
        box(x, f, z, a, .03, b, 'sky', 0); ball(x - a * .2, f - .02, z + b * .68, b * .18, 'yellow', sy=.1)
        slab([(x - a / 2, z), (x + a / 2, z), (x + a / 2, z + b * .3), (x + a * .2, z + b * .52), (x, z + b * .28), (x - a * .25, z + b * .6), (x - a / 2, z + b * .3)], f - .04, .02, 'green', 0)
    elif kind == 'face':
        box(x, f, z, a, .03, b, mat('#c9b48a'), 0); ball(x, f - .02, z + b * .56, b * .2, 'pink', sy=.15); ball(x, f - .02, z + b * .68, b * .2, 'wood_dark', sy=.12, sz=.6); dome(x, f - .02, z, b * .34, 'teal', .9)
    elif kind == 'boat':
        box(x, f, z, a, .03, b, 'cream', 0); box(x, f - .02, z, a, .02, b * .32, 'blue', 0)
        slab([(x - a * .3, z + b * .42), (x + a * .3, z + b * .42), (x + a * .2, z + b * .24), (x - a * .2, z + b * .24)], f - .05, .02, 'rust', 0); slab([(x - .02, z + b * .46), (x - .02, z + b * .92), (x + a * .26, z + b * .46)], f - .05, .02, 'red', 0)
    elif kind == 'flower':
        box(x, f, z, a, .03, b, 'paper', 0); cyl(x, f - .02, z + b * .1, .02, b * .5, 'green')
        for k in range(6): ball(x + math.cos(k * 1.047) * b * .16, f - .03, z + b * .66 + math.sin(k * 1.047) * b * .16, b * .1, 'red', sy=.2)
        ball(x, f - .05, z + b * .66, b * .09, 'yellow', sy=.3)


def wireless(x, y, z, s=1.0, m='wood', tier=1):
    """A little round-shouldered radio."""
    w, h = .74 * s, .5 * s; pts = [(x - w / 2, z), (x + w / 2, z)] + [(x + math.cos(a) * w / 2 * (1 if abs(math.cos(a)) > .99 else .98), z + h * .5 + math.sin(a) * h * .5) for a in [math.pi * k / 14 for k in range(15)]]
    slab(pts, y - .15 * s, .32 * s, mat(m, .35, coat=.4), .03)
    box(x - .14 * s, y - .16 * s, z + .1 * s, .32 * s, .03, .28 * s, mat('#d8b878', .9), .05)
    for k in range(4): box(x - .14 * s, y - .185 * s, z + (.13 + k * .065) * s, .3 * s, .015, .014, 'wood_dark', 0)
    cyl(x + .18 * s, y - .16 * s, z + .29 * s, .1 * s, .03, glow('#ffc46a', 2.6), axis='y'); pipe([(x + .18 * s, y - .185 * s, z + .29 * s), (x + .22 * s, y - .185 * s, z + .36 * s)], .009, 'red')
    for k in (-1, 1): cyl(x + (.18 + k * .06) * s, y - .17 * s, z + .11 * s, .035 * s, .05, 'brass', axis='y')
    pipe([(x + .25 * s, y, z + h * .8), (x + .42 * s, y, z + h * 1.9)], .012, 'chrome')


def bulbs(x0, x1, y, z, n=9, sag=.28, colors=('#ffd27a', '#ff9a6a', '#ffd27a', '#9fe0c0'), g=7):
    """A string of little lights."""
    P = [(x0 + (x1 - x0) * i / 24, y, z - sag * (1 - (2 * i / 24 - 1) ** 2)) for i in range(25)]; pipe(P, .014, 'rubber', bend=.01)
    for i in range(n):
        u = (i + .5) / n; x = x0 + (x1 - x0) * u; zz = z - sag * (1 - (2 * u - 1) ** 2)
        cyl(x, y, zz - .07, .025, .07, 'steel_dark'); ball(x, y, zz - .11, .055, glow(colors[i % len(colors)], g), sz=1.2)


def shade_lamp(x, y, z, s=1.0, m='#ffd08a', base='brass', power=9, g=2.8):
    """A bedside lamp."""
    cyl(x, y, z, .13 * s, .05 * s, base); ball(x, y, z + .14 * s, .1 * s, base); cyl(x, y, z + .1 * s, .025 * s, .26 * s, base); cyl(x, y, z + .32 * s, .27 * s, .28 * s, glow(m, g), r2=.15 * s)
    light(x, y - .35 * s, z + .55 * s, power, '#ffc070', .25, 'POINT'); mark('lamp', x, y - .1, z + .45 * s, .3 * s, m)


def armchair(x, y, m='teal', wear=.5, flip=False):
    """Fat and low, seen side on, its back to the left. The seat is 0.5 high."""
    d = -1 if flip else 1; a = mat(m, .85, wear=wear); hi = mat(mixc(m, 'cream', .14), .88, wear=wear)
    for sx in (-1, 1):
        for sy in (-1, 1): cyl(x + sx * .42, y + sy * .38, 0, .05, .12, 'wood_dark')
    box(x, y, .1, 1.1, 1.0, .26, a, .09); box(x + d * .08, y - .02, .32, .92, .72, .2, hi, .09)
    b = box(x - d * .46, y, .3, .3, 1.0, 1.05, a, .13); b.rotation_euler.y = math.radians(-9 * d)
    for sy in (-1, 1): box(x + d * .06, y + sy * .44, .14, 1.0, .22, .58 if sy > 0 else .34, a, .1)
    b = box(x - d * .24, y - .02, .52, .16, .5, .42, mat('amber', .9, wear=.3), .07); b.rotation_euler.y = math.radians(-16 * d)


def soft(o, k=.12):
    """Let a pad go rounder than a mattress."""
    for e in o.data.attributes['crease_edge'].data: e.value = k
    return o


def sandbags(x, y, n, rows, seed=0):
    """A wall of sandbags."""
    rnd = random.Random(seed)
    for r in range(rows):
        k = n - r % 2
        for i in range(k):
            cx, cy = x + (i - (k - 1) / 2) * .68 + rnd.uniform(-.03, .03), y + rnd.uniform(-.03, .03)
            soft(cloth(cx, cy, r * .24, .86, .62, mat(rnd.choice(['#c9ac78', '#b8965f', '#d8c08c']), .95, wear=.6), .18, .2, rnd.uniform(-6, 6)), .1)
            cyl(cx + .36, cy - .02, r * .24 + .19, .05, .12, 'rust', axis='x', bevel=.02, seg=12)


def trophies(x, z, n=3):
    """Cups, all won against each other."""
    y = DEPTH - .28; b = mat('brass', .2, .75, coat=.4); box(x, y, z, n * .5 + .1, .42, .07, mat('wood', .5, wear=.4), .02); [box(x + s * n * .19, y + .1, z - .18, .07, .26, .2, 'steel_dark', .02) for s in (-1, 1)]
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * .5; k = [1.0, 1.25, .85][i % 3]; box(cx, y, z + .07, .2 * k, .2, .08, 'wood_dark', .02); cyl(cx, y, z + .14, .035, .14 * k, b); cyl(cx, y, z + .14 + .13 * k, .06 * k, .24 * k, b, r2=.15 * k)
        for s in (-1, 1): ring(cx + s * .15 * k, y, z + .14 + .26 * k, .07 * k, .018, b)


def lamp_arm(x, z, y=3.5, power=11):
    """A brass picture lamp leaning out from the top of a case."""
    pipe([(x, y + .2, z), (x, y - .1, z + .24), (x, y - .42, z + .16)], .024, 'brass', .14); cyl(x, y - .42, z + .09, .1, .52, mat('brass', .3, .5), axis='x'); cyl(x, y - .45, z + .05, .055, .44, glow('#ffd590', 10), axis='x'); light(x, y - .75, z, power, '#ffc97e', .5, aim=(x, y + .1, z - 1.6)); mark('lamp', x, y - .45, z + .05, .28, '#ffd590')


def typewriter(x, y, z):
    m = mat('#2f4a48', .3, coat=.5); box(x, y, z, .6, .5, .14, m, .04); box(x, y + .1, z + .1, .56, .28, .2, m, .06); cyl(x, y + .12, z + .36, .06, .68, 'ink', axis='x'); [ball(x + s * .36, y + .12, z + .36, .05, 'ink') for s in (-1, 1)]; slab([(x - .19, z + .36), (x + .19, z + .36), (x + .19, z + .72), (x - .19, z + .72)], y + .1, .01, 'paper', 0)
    many([(x + (i - 3) * .075, y - .2 + j * .07, z + .16 + j * .03, .05, .04, .03, 0, 0) for i in range(7) for j in range(3)], [mat('cream', .4)], .008)


def green_lamp(x, y, z, s=1.0, power=20):
    """The reading lamp. The one light everybody remembers."""
    b = mat('brass', .25, .6); cyl(x, y, z, .17 * s, .05 * s, b); cyl(x, y, z, .028 * s, .5 * s, b); pipe([(x - .3 * s, y, z + .5 * s), (x + .3 * s, y, z + .5 * s)], .02 * s, b)
    def make(bm):       # half a tube, open below
        n = 12; L = .36 * s; r = .17 * s; rows = [[bm.verts.new((e * L, -math.cos(math.pi * k / n) * r, math.sin(math.pi * k / n) * r * .85)) for k in range(n + 1)] for e in (-1, 1)]
        for k in range(n): bm.faces.new((rows[0][k], rows[1][k], rows[1][k + 1], rows[0][k + 1]))
        for e in rows: bm.faces.new(e)
    o = kit._add(kit._mesh('shade', make), glow('#0f9a4a', .45, dark='#1f5a40')); o.location = (x, y - .02, z + .48 * s); d = o.modifiers.new('t', 'SOLIDIFY'); d.thickness = .02
    cyl(x, y - .06, z + .46 * s, .05 * s, .56 * s, glow('#ffe0a0', 12), axis='x'); light(x, y - .05, z + .42 * s, power, '#ffd08a', .6, size_y=.2); light(x, y - .5, z + .5 * s, 4, '#7fe0a8', .4, 'POINT'); mark('lamp', x, y - .1, z + .52 * s, .36 * s, '#58d090')


def big_clock(x, z=3.0, r=.5):
    y = DEPTH; cyl(x, y - .07, z, r, .14, mat('#6e4327', .35, coat=.5), axis='y'); ring(x, y - .15, z, r * .9, .035, 'brass'); cyl(x, y - .15, z, r * .84, .03, glow('#f6e6c2', .5, dark='#8f8878'), axis='y'); [box(x + math.sin(a) * r * .68, y - .175, z + math.cos(a) * r * .68 - .03, .03, .01, .06, 'ink', 0) for a in [k * math.pi / 6 for k in range(12)]]; pipe([(x, y - .19, z), (x - r * .3, y - .19, z + r * .28)], .02, 'ink'); pipe([(x, y - .19, z), (x + r * .12, y - .19, z + r * .62)], .015, 'ink')


def chandelier(x, y=1.9, z=3.55, r=.62):
    """Eight candles that never burn down."""
    b = mat('brass', .22, .65); cyl(x, y, z, .025, H - z, b); ball(x, y, z + .02, .1, b); cyl(x, y, H - .06, .15, .06, b); ring(x, y, z - .02, r, .03, b, axis='z')
    for k in range(8):
        a = k * math.pi / 4 + .2; px, py = x + math.cos(a) * r, y + math.sin(a) * r * .9; pipe([(x, y, z), (x + math.cos(a) * r * .5, y + math.sin(a) * r * .5, z - .12), (px, py, z)], .016, b, .1); cyl(px, py, z, .05, .04, b); cyl(px, py, z + .03, .026, .14, 'cream'); ball(px, py, z + .21, .042, glow('#ffa51e', 1.25), sz=1.8)
    light(x, y, z - .1, 85, '#ffcf8a', 1.2); mark('lamp', x, y, z + .2, r, '#ffc766')


# --------------------------------------------------------------- lamps ---
def bulb(x, y=1.9, drop=.7, power=70, color='#ffc878', r=.13):
    """A bare bulb on a flex: what there is before anybody has painted a shade."""
    z = H - drop; pipe([(x, y, H), (x + .02, y, z + .22)], .022, 'rubber'); cyl(x, y, z + .1, .055, .15, 'brass'); ball(x, y, z, r, glow(color, 15), sz=1.15)
    light(x, y, z - .15, power, color, .5); mark('lamp', x, y, z, .3, color)


def globe_lamp(x, y=1.9, drop=.75, r=.27, power=80, color='#ffe0ae', rod='brass'):
    """A white glass ball on a rod."""
    z = H - drop; cyl(x, y, z, .025, drop, rod); cyl(x, y, H - .05, .14, .05, rod); cyl(x, y, z + r * .8, r * .42, .1, rod); ball(x, y, z, r, glow(color, 3.2)); light(x, y, z - r - .05, power, color, .7); mark('lamp', x, y, z, r * 1.3, color)


# ----------------------------------------------------- what people carry in ---
def coat(x, z, c='#66723e', y=DEPTH - .16, s=1.0, belt=True):
    """A coat on a hook. z is the hook."""
    m = mat(c, .92, wear=.35); slab([(x - .1 * s, z), (x + .1 * s, z), (x + .22 * s, z - .12 * s), (x + .2 * s, z - .6 * s), (x + .27 * s, z - 1.15 * s), (x - .27 * s, z - 1.15 * s), (x - .2 * s, z - .6 * s), (x - .22 * s, z - .12 * s)], y - .16, .16, m, .05)
    for k in (-1, 1): pipe([(x + k * .19 * s, y - .1, z - .13 * s), (x + k * .28 * s, y - .16, z - .45 * s), (x + k * .26 * s, y - .18, z - .82 * s)], .075 * s, m, .15)
    if belt: box(x, y - .18, z - .66 * s, .44 * s, .05, .08, 'leather', .015); box(x, y - .21, z - .66 * s, .08, .03, .08, 'brass', .01)
    for j in range(2): ball(x + .03, y - .18, z - (.27 + j * .17) * s, .022, 'brass')


def hat(x, y, z, c='#a5623a', r=.25):
    cyl(x, y, z, r, .03, mat(c, .85), bevel=.01); dome(x, y, z + .02, r * .62, mat(c, .85), .95); cyl(x, y, z + .03, r * .64, .06, 'wood_dark', bevel=.01)


def scarf(x, z, c='red', y=DEPTH - .2):
    drape(x - .13, x + .13, y, z - .95, z, mat(c, .95), folds=2, amp=.03); box(x, y - .02, z - .97, .26, .05, .07, 'cream', .01)


def suitcase(x, y, z=0, w=.9, h=.6, c='leather', rot=0, tag='cream'):
    """Everything somebody owns, and a strap round it."""
    m = mat(c, .6, wear=.6); box(x, y, z, w, .32, h, m, .06, rot); ring(x, y, z + h + .02, .1, .025, 'wood_dark')
    for s in (-1, 1): box(x + s * w * .28, y, z - .003, .09, .345, h + .012, mat('#c9a06a', .7), .01, rot)
    box(x + .06, y - .17, z + h * .3, .16, .02, .11, tag, .005, rot)


def bundle(x, y, z=0, s=1.0, c='teal'):
    """A bedroll on a string."""
    cyl(x, y, z + .2 * s, .2 * s, .8 * s, mat(c, .95, wear=.5), axis='x', bevel=.06); [cyl(x + k * .22 * s, y, z + .2 * s, .207 * s, .05, 'cream', axis='x', bevel=.01) for k in (-1, 1)]; [cyl(x + k * .402 * s, y, z + .2 * s, .1 * s, .01, 'cream', axis='x', bevel=0) for k in (-1, 1)]


def settle(x, y, w=2.6, m='wood', cushion=None, back=True, h=.5, wear=.5):
    """A long bench. The seat is 0.5 high."""
    k = mat(m, .5, wear=wear, coat=.15); box(x, y, h - .1, w, .56, .1, k, .035)
    for s in (-1, 1): box(x + s * (w / 2 - .16), y, 0, .1, .5, h - .08, 'steel_dark', .03)
    if back:
        for z in (.72, .96): box(x, y + .3, z, w, .06, .17, k, .03)
        for s in (-1, 1): box(x + s * (w / 2 - .16), y + .32, h - .1, .09, .06, .74, 'steel_dark', .02)
    if cushion:
        n = max(1, round(w / .9)); [soft(cloth(x + (i - (n - 1) / 2) * w / n, y, h - .02, w / n - .06, .52, mat(cushion if i % 2 == 0 else mixc(cushion, 'cream', .35), .95), .05, .06), .35) for i in range(n)]


# --------------------------------------------------------------- on the walls ---
def note(x, y, z, w=.3, h=.38, c='paper', tilt=0, pin='red', lines=3, face=None):
    """A sheet pinned to a board: lines of writing, or a face."""
    box(x, y, z, w, .015, h, mat(c, .9), .004, tilt=tilt); ball(x, y - .02, z + h - .04, .03, pin)
    if face: ball(x, y - .012, z + h * .5, w * .22, face, sy=.08); ball(x, y - .01, z + h * .63, w * .23, 'wood_dark', sy=.07, sz=.6); dome(x, y - .012, z + h * .1, w * .34, 'teal', .7)
    else:
        for i in range(lines): box(x - (w * .06 if i == lines - 1 else 0), y - .012, z + h * (.7 - i * .18), w * (.68 if i < lines - 1 else .5), .006, .022, mat('#8a7a70', .9), 0, tilt=tilt)


def stove(x, tier, y=3.25, m='#3a3a40', kettle=True):
    """Fat, black and always lit. The best seat in the room is next to it."""
    ir = mat(m, .45, .3, wear=.35); br = mat('brass' if tier > 1 else 'steel_dark', .3, .6)
    for a in (.8, 2.35, 3.95, 5.5): cyl(x + math.cos(a) * .42, y + math.sin(a) * .36, 0, .05, .34, ir, r2=.09)
    cyl(x, y, .28, .52, .12, ir, bevel=.04); ball(x, y, .98, .64, ir, sz=1.0); cyl(x, y, 1.48, .42, .12, ir, r2=.48, bevel=.03); cyl(x, y, 1.6, .54, .08, ir, bevel=.03)
    for z in (.62, 1.34): ring(x, y, z, .56 if z < 1 else .52, .035, br, axis='z')
    box(x, y - .6, .7, .56, .12, .5, ir, .06); box(x, y - .67, .77, .42, .03, .36, glow('#ff8a2a', {1: 3, 2: 4, 3: 5}[tier], dark='#3a2018'), .03); [box(x + (k - 1.5) * .11, y - .7, .77, .035, .03, .36, ir, .008) for k in range(4)]; ball(x + .33, y - .68, .95, .045, br)
    light(x, y - 1.0, .9, 34, '#ff8a3a', .4, 'POINT'); mark('fire', x, y - .7, .9, .22, '#ff8a2a')
    pipe([(x + .05, y + .15, 1.6), (x + .05, y + .15, 3.4), (x + .05, y + .15, H)], .17, ir); [cyl(x + .05, y + .15, z, .2, .07, br) for z in (1.95, 2.85, 3.7)]
    if not kettle: return
    k = mat('#c2492f' if tier < 3 else 'copper', .25, 0 if tier < 3 else .6, coat=.6); cyl(x - .16, y - .16, 1.68, .22, .24, k, r2=.17, bevel=.05); dome(x - .16, y - .16, 1.92, .16, k, .45); ball(x - .16, y - .16, 2.0, .035, 'ink'); pipe([(x - .34, y - .16, 1.78), (x - .5, y - .16, 1.92)], .035, k); pipe([(x - .32, y - .16, 1.98), (x - .28, y - .16, 2.18), (x - .04, y - .16, 2.18), (x, y - .16, 1.98)], .018, 'ink', .08); mark('steam', x - .5, y - .16, 1.95, .14)


def runner(x, y, w, d, c='rust', edge='amber'):
    """A long flat rug."""
    box(x, y, 0, w, d, .02, mat(edge, .95, wear=.5), .008); box(x, y, .012, w - .16, d - .16, .014, mat(c, .95, wear=.5), .005)
    n = int(w / .5); [box(x - w / 2 + (i + .5) * w / n, y, .02, .16, .16, .01, mat(edge, .95), 0, rot=45) for i in range(n)]


def open_book(x, y, z, s=1.0, m='rust'):
    """A great ledger lying open."""
    box(x, y, z, 1.0 * s, .7 * s, .05, mat(m, .7), .015)
    for k in (-1, 1):
        o = box(x + k * .235 * s, y, z + .06 * s, .47 * s, .64 * s, .09 * s, 'paper', .03); o.rotation_euler.y = math.radians(-5 * k)
        for i in range(5): box(x + k * .24 * s, y + (.2 - i * .1) * s, z + (.155 if True else 0) * s, .32 * s, .02, .008, mat('#8a7a70', .9), 0)
    box(x + .02 * s, y - .36 * s, z + .02, .07 * s, .12, .02, 'red', .004)


# ----------------------------------------------------------- a whole level ---
def ribs(xs, m, y=DEPTH - .16, w=.28):
    """Posts up the back wall and beams over the ceiling, put where nothing hangs behind them."""
    for x in xs:
        x = min(max(x, .14), Room.w - .14); box(x, y, 0, w, .32, H, m, .05); box(x, DEPTH / 2, H - .26, w, DEPTH, .26, m, .05)


def wash(power, color='#fff0d8', n=6, y=1.3, z=H - .3):
    """Soft light down the whole hall, so that no stretch of it is dull."""
    s = Room.w / n; [light(s * (i + .5), y, z, power, color, s * .8, size_y=1.6) for i in range(n)]


def window(x, z, w=1.5, h=1.2, tier=1, cloth_='red', scene=0):
    """There is no outdoors down here, so somebody painted one and hung curtains on it."""
    y = DEPTH; g = {1: .55, 2: 1.0, 3: 1.5}[tier]; f = y - .09
    box(x, y - .05, z - .06, w + .2, .1, h + .12, mat('wood_dark', .5, wear=.4), .03)
    box(x, f, z, w, .04, h, glow(['#8fd0ec', '#f5b06a', '#8fd0ec', '#7fb8d8'][scene % 4], g, dark='#5f8fa8'), 0)
    ball(x + w * .2, f, z + h * .7, h * .13, glow('#ffe58a', g * 1.8, dark='#c9b060'), sy=.12)
    for cx, cz in ((-.22, .76), (-.12, .8), (-.3, .73)): ball(x + w * cx, f - .01, z + h * cz, h * .08, glow('#fff6e2', g, dark='#a8b4ba'), sx=1.5, sy=.15, sz=.7)
    hills = [(-.5, .32), (-.3, .52), (-.12, .36), (.1, .56), (.3, .38), (.5, .5)]
    slab([(x - w / 2, z), (x + w / 2, z)] + [(x + w * a, z + h * b) for a, b in reversed(hills)], f - .035, .02, glow('#7fae7a', g * .7, dark='#4c6f58'), 0)
    slab([(x - w / 2, z), (x + w / 2, z), (x + w / 2, z + h * .2), (x + w * .15, z + h * .34), (x - w * .2, z + h * .2), (x - w / 2, z + h * .3)], f - .05, .02, glow('#5fa04a', g * .7, dark='#3c6238'), 0)
    if scene % 2 == 0: box(x - w * .16, f - .06, z + h * .24, w * .13, .02, h * .13, glow('#f3e6c8', g * .7, dark='#8a8474'), 0); slab([(x - w * .25, z + h * .36), (x - w * .07, z + h * .36), (x - w * .16, z + h * .47)], f - .08, .02, glow('#c8402f', g * .7, dark='#6b2c26'), 0)
    for k in (-1, 1): ball(x + w * (.3 if k > 0 else -.38), f - .06, z + h * .36, h * .1, glow('#3f8a3f', g * .6, dark='#2b5230'), sy=.2, sz=1.25)
    fr = mat('cream' if tier > 1 else '#cbb890', .45, wear=.4)
    for dx in (-1, 0, 1): box(x + dx * w / 2, f - .1, z - .03, .09 if dx else .055, .08, h + .06, fr, .02)
    for dz in (0, .5, 1): box(x, f - .1, z + dz * h - .04, w + .1, .08, .09 if dz != .5 else .055, fr, .02)
    box(x, f - .17, z - .12, w + .34, .3, .08, fr, .025)
    cyl(x, f - .2, z + h + .16, .03, w + .7, 'brass', axis='x')
    for s in (-1, 1): ball(x + s * (w / 2 + .36), f - .2, z + h + .16, .06, 'brass')
    c = mat(cloth_, .92, wear=.45)
    drape(x - w / 2 - .3, x - w * .1, f - .2, z - .22, z + h + .15, c, 'l'); drape(x + w * .1, x + w / 2 + .3, f - .2, z - .22, z + h + .15, c, 'r')
    drape(x - w / 2 - .3, x + w / 2 + .3, f - .27, z + h - .06, z + h + .17, mat(mixc(cloth_, 'cream', .18), .92, wear=.4), folds=round(w * 7), amp=.03)
    if tier > 1: light(x, f - .7, z + h * .5, 10 * tier, '#d8ecff', w * .8, aim=(x, 0, .6))
