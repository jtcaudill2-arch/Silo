"""residences: wooden bunks with patchwork quilts, a painted window, and everything that makes it home."""
import kit
from props import *

QUILTS = [('rust', 'cream', 'amber', 'teal'), ('blue', 'cream', 'sky', 'red'), ('plum', 'pink', 'cream', 'amber'), ('green', 'cream', 'mint', 'orange')]


# ------------------------------------------------- soft things, used by other rooms too ---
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


def patchwork(x, y, z, w, h, nx, nz, colors, seed=1, lift=0.03, wear=.5):
    """A quilt hanging over an edge, or tiles on a wall: nx by nz squares facing the glass, foot at z."""
    rnd = random.Random(seed); cw, ch = w / nx, h / nz; last = {}; cubes = []
    for i in range(nx):
        for j in range(nz):
            k = rnd.choice([c for c in range(len(colors)) if c not in (last.get((i - 1, j)), last.get((i, j - 1)))] or [0]); last[i, j] = k
            cubes.append((x - w / 2 + (i + .5) * cw, y - lift / 2, z + (j + .5) * ch, cw * .985, lift, ch * .985, 0, k))
    return many(cubes, [mat(c, .92, wear=wear) for c in colors], .012)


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


def dresser(x, y=3.7, w=1.1, h=.95, m='wood', rows=2, cols=1, knob='brass', d=.8, wear=.5):
    box(x, y, .08, w, d, h - .08, mat(m, .5, wear=wear), .05); box(x, y - .02, h - .06, w + .1, d + .08, .08, mat(mixc(m, 'cream', .15), .4, wear=wear * .7), .03)
    for s in (-1, 1): box(x + s * (w / 2 - .1), y - d / 2 + .1, 0, .1, .1, .1, 'wood_dark', .02)
    dh = (h - .24) / rows; dw = (w - .1) / cols
    for r in range(rows):
        for c in range(cols):
            cx = x - w / 2 + .05 + dw * (c + .5); box(cx, y - d / 2 - .015, .15 + r * dh, dw - .06, .05, dh - .06, mat(mixc(m, 'wood_dark', .35), .5, wear=wear * .7), .025); ball(cx, y - d / 2 - .06, .15 + (r + .47) * dh, .045, knob)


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


# ------------------------------------------------------------------------------ the room ---
def bunk(x, k, tier, flip=False):
    """Two beds in a wooden frame. Head to the left, or right when flipped."""
    d = -1 if flip else 1; w = 2.6; y = 3.32; wood = mat('wood', .5, wear={1: .85, 2: .5, 3: .3}[tier]); dk = mat('wood_dark', .5, wear=.4)
    for sx in (-1, 1):
        for yy in (2.7, 3.94):
            box(x + sx * w / 2, yy, 0, .17, .17, 3.15 if sx * d < 0 else 2.75, wood, .04); ball(x + sx * w / 2, yy, 3.24 if sx * d < 0 else 2.84, .12, dk)
    for i, z in enumerate((.38, 1.92)):
        c = QUILTS[(k * 2 + i) % 4]; wr = {1: .8, 2: .45, 3: .25}[tier]
        box(x, y, z, w - .05, 1.24, .1, dk, .02); box(x, 2.68, z - .04, w - .14, .1, .26, wood, .04)
        for zz in (.34, .62): box(x - d * w / 2, y, z + zz, .1, 1.1, .2, wood, .04)
        box(x + d * w / 2, y, z + .34, .1, 1.1, .2, wood, .04)
        cloth(x, y, z + .1, w - .2, 1.2, mat('cream', .9, wear=wr * .6), .16, .1); cloth(x - d * .9, y - .1, z + .3, .62, .86, mat('white', .9), .12, .16)
        cloth(x + d * .32, y - .02, z + .22, 1.75, 1.3, mat(c[0], .95, wear=wr), .12, .12)
        patchwork(x + d * .32, 2.63, z - .06, 1.68, .42, 8, 2, c, seed=k * 3 + i, wear=wr); bed(x, 3.0, z + .33, flip)
    # the ladder at the foot
    lx = x + d * (w / 2 + .3)
    for s in (-1, 1): box(lx + s * .19, 2.72, 0, .07, .1, 2.45, wood, .02)
    for j in range(5): cyl(lx, 2.7, .4 + j * .42, .035, .38, dk, axis='x')
    # a shelf over the top bunk, with something of theirs on it
    box(x, DEPTH - .2, 3.35, 1.9, .36, .07, wood, .02)
    for s in (-1, 1): slab([(x + s * .7 - .03, 3.35), (x + s * .7 + .03, 3.35), (x + s * .7 + .03, 3.12), (x + s * .7 - .03, 3.12)], DEPTH - .3, .28, dk, .01)
    books(x - .85, x - .1, DEPTH - .2, 3.42, .36, .26, seed=k + 5)
    if k % 2: ball(x + .2, DEPTH - .22, 3.55, .13, 'amber'); ball(x + .2, DEPTH - .24, 3.74, .1, 'amber'); [ball(x + .2 + s * .08, DEPTH - .24, 3.82, .035, 'amber') for s in (-1, 1)]; ball(x + .2, DEPTH - .33, 3.72, .04, 'cream')
    else: cyl(x + .2, DEPTH - .2, 3.42, .1, .22, mat('verdigris', .35)); [pipe([(x + .2, DEPTH - .2, 3.6), (x + .2 + q * .1, DEPTH - .22, 3.86)], .012, 'moss') for q in (-1, 0, 1)]; [ball(x + .2 + q * .1, DEPTH - .24, 3.87, .05, c_) for q, c_ in ((-1, 'red'), (0, 'yellow'), (1, 'pink'))]
    box(x + .65, DEPTH - .2, 3.42, .34, .24, .2, mat(['rust', 'blue'][k % 2], .7, wear=.5), .02)
    if tier > 1:      # a reading light for each
        for z in (1.15, 2.72): cyl(x - d * .55, DEPTH - .1, z, .07, .1, 'brass', axis='y'); ball(x - d * .55, DEPTH - .22, z, .09, glow('#ffcf80', 7)); light(x - d * .55, DEPTH - .5, z, 5, '#ffc070', .12, 'POINT')
    if tier == 3:     # and a curtain to draw
        cyl(x, 2.6, 1.86, .025, w, 'brass', axis='x'); drape(x + d * w / 2 - .22, x + d * w / 2 + .1, 2.6, .5, 1.86, mat(c[3], .92, wear=.2), folds=3) if d > 0 else drape(x - w / 2 - .1, x - w / 2 + .22, 2.6, .5, 1.86, mat(c[3], .92, wear=.2), folds=3)


def corner(o, k, tier):
    """Under the window: a chest of drawers, a lamp, the radio. x runs 3.3 to 6.2 in the bay."""
    window(o + 4.62, 1.95, 1.4, 1.2, tier, ['red', 'teal', 'amber', 'plum'][k % 4], k)
    dresser(o + 4.35, 3.72, 1.35, 1.0, rows=3 if tier > 1 else 2, wear=.8 if tier == 1 else .4)
    shade_lamp(o + 4.0, 3.62, 1.0, 1.0); wireless(o + 4.62, 3.62, 1.0, .82, tier=tier)
    locker(o + 5.72, DEPTH - .36, m='verdigris', w=.74, h=2.35)
    box(o + 5.72, DEPTH - .75, 1.35, .24, .02, .3, 'paper', .005); ball(o + 5.72, DEPTH - .77, 1.52, .05, 'red', sy=.2)
    box(o + 5.6, DEPTH - .36, 2.45, .46, .4, .24, mat('leather', .6, wear=.5), .05); cyl(o + 5.93, DEPTH - .4, 2.45, .11, .2, mat('amber', .5))


def parlour(o, tier, right=False):
    """An armchair, a standing lamp, and pictures of people who are not here. About 3 wide."""
    armchair(o + 1.05, 2.25, 'teal', .7 if tier == 1 else .3); post(o + 1.12, 'sit', 2.0)
    # standing lamp
    cyl(o + .28, 3.3, 0, .24, .06, 'brass'); cyl(o + .28, 3.3, 0, .035, 2.3, 'brass'); cyl(o + .28, 3.3, 2.2, .4, .42, glow('#ffca80', 2.6), r2=.22); light(o + .34, 2.9, 2.15, 24, '#ffc070', .3, 'POINT'); mark('lamp', o + .28, 3.2, 2.4, .42, '#ffca80')
    # a low cabinet with the big radio
    dresser(o + 2.3, 3.7, 1.25, .85, 'wood', 1, 2, wear=.6 if tier == 1 else .3); wireless(o + 2.12, 3.62, .85, 1.15, 'wood_dark', tier); potplant(o + 2.72, 3.6, .85, .75, 'rust', seed=3)
    for x, z, w, h, q in ((1.02, 2.62, .62, .74, 'face'), (1.86, 2.3, .8, .62, 'hills'), (1.82, 3.05, .56, .6, 'flower'), (2.55, 2.5, .6, .68, 'face')): picture(o + x, z, w, h, q)
    if tier > 1: picture(o + 2.5, 3.32, .72, .52, 'boat')


def washstand(o, tier, x):
    """A basin and a mirror, and at x a table for two."""
    box(o + .75, 3.75, 0, .95, .7, .8, mat('verdigris', .5, wear=.5), .05); box(o + .75, 3.72, .8, 1.05, .8, .12, mat('white', .25, coat=.5), .05); oval(o + .75, 3.68, .9, .33, .03, mat('sky', .2), 1, .8)
    for s in (-1, 1): box(o + .75 + s * .23, 3.38, .1, .4, .04, .6, mat(mixc('verdigris', 'cream', .2), .5, wear=.4), .03); ball(o + .75 + s * .08, 3.34, .42, .035, 'brass')
    pipe([(o + .75, 4.05, .9), (o + .75, 4.05, 1.25), (o + .75, 3.75, 1.25), (o + .75, 3.75, 1.12)], .035, 'chrome', bend=.1)
    f = cyl(o + .75, DEPTH - .05, 2.15, .52, .07, 'brass', axis='y', seg=56); f.scale = (.84, 1.1, 1); f = cyl(o + .75, DEPTH - .1, 2.15, .45, .04, mat('#cfe4e6', .08, .5), axis='y', seg=56); f.scale = (.84, 1.1, 1)
    cage_lamp(o + .75, 3.0, power=14)
    box(o + 1.55, DEPTH - .08, 1.72, .46, .06, .05, 'chrome', .01); drape(o + 1.38, o + 1.72, DEPTH - .13, 1.05, 1.75, mat('pink', .9, wear=.4), folds=3, amp=.03)
    picture(x - .1, 2.3, .9, .66, 'boat')
    # table for two, a game half played
    cyl(x, 2.0, 0, .26, .06, 'steel_dark'); cyl(x, 2.0, 0, .06, .8, 'steel_dark'); cyl(x, 2.0, .8, .5, .08, mat('wood', .45, wear=.5), bevel=.03)
    many([(x - .19 + i * .127, 1.8 + j * .127, .892, .125, .125, .02, 0, (i + j) % 2) for i in range(4) for j in range(4)], [mat('cream'), mat('red')], 0); [cyl(x + dx, 1.8 + dy, .9, .045, .035, c) for dx, dy, c in ((-.06, 0, 'ink'), (.19, .12, 'ink'), (.06, .12, 'white'), (-.19, .25, 'white'))]
    mug(x + .36, 1.85, .88, 'teal')
    for s in (-1, 1): stool(x + s * .88, 1.85, 'rust', .4); post(x + s * .9, 'sit', 1.75, flip=s > 0)
    bell_lamp(x, 2.3, 1.0, power=38, shade='rust', r=.36)


def nursery(o, tier):
    """Shelves of books and toys, a drawing at child height, a guitar."""
    x = o + .95; box(x, DEPTH - .06, 0, 1.6, .1, 2.35, mat('wood_dark', .6), .02)
    for s in (-1, 1): box(x + s * .8, DEPTH - .3, 0, .09, .55, 2.4, mat('wood', .5, wear=.6), .02)
    for i, z in enumerate((.08, .66, 1.24, 1.82, 2.36)): box(x, DEPTH - .3, z, 1.62, .55, .07, mat('wood', .5, wear=.5), .02)
    books(x - .72, x + .2, DEPTH - .3, .73, .42, seed=3); books(x - .2, x + .72, DEPTH - .3, 1.31, .42, seed=9); books(x - .72, x + .5, DEPTH - .3, 1.89, .38, seed=14)
    for k, c in enumerate(('red', 'yellow', 'blue')): box(x + .3 + (k % 2) * .24, DEPTH - .4, .73 + (.2 if k == 2 else 0), .2, .2, .2, c, .03, 8 * k)
    ball(x - .5, DEPTH - .35, 1.46, .15, mat('red', .4)); box(x, DEPTH - .4, .15, 1.3, .35, .34, mat('amber', .8, wear=.5), .06); box(x, DEPTH - .6, .26, .3, .03, .1, 'wood_dark', .02)
    potplant(x + .4, DEPTH - .3, 2.43, .8, 'teal', seed=6); cat(x - .32, DEPTH - .32, 2.43, .8, '#8d8a90', 'white')
    gx = o + 2.45; g = mat('orange', .3, coat=.5)      # guitar
    for r, z in ((.3, 1.75), (.23, 2.15)): c = cyl(gx, DEPTH - .1, z, r, .12, g, axis='y')
    cyl(gx, DEPTH - .17, 2.0, .1, .03, 'ink', axis='y'); box(gx, DEPTH - .16, 2.2, .1, .06, .85, 'wood_dark', .02); box(gx, DEPTH - .16, 3.02, .17, .06, .22, 'wood_dark', .03)
    for k, c in enumerate(('red', 'blue', 'green')): box(gx - .3 + k * .28, DEPTH - .02, 1.3 - .06 * (k % 2), .24, .02, .3, 'paper', 0, tilt=4 - 4 * k); ball(gx - .3 + k * .28, DEPTH - .04, 1.45 - .06 * (k % 2), .07, c, sy=.1)


def build(bays, tier):
    W, t = shell(bays, 'civic', tier)
    if tier > 1:      # wallpaper
        pale = mat(mixc(t['wall'], '#fff0cc', .45), .8); n = round(W / .42)
        many([(W * (i + .5) / n, DEPTH - .012, 2.93, .13, .02, 2.9, 0, 0) for i in range(n)], [pale], 0)
    else:             # a crack, boarded over
        for dz, r in ((0, 4), (.24, -3)): box(3.55, DEPTH - .03, 2.75 + dz, .95, .05, .17, mat('wood', .7, wear=.9), .02, tilt=r)
    plan = {1: 'A', 2: 'AB', 3: 'ACB', 4: 'ACDB'}[bays]
    for b, kind in enumerate(plan):
        o = b * BAY
        if kind == 'A':
            bunk(o + 1.75, 0, tier); corner(o, 0, tier); rug(o + 4.35, 1.75, 1.35, ('rust', 'cream', 'teal', 'amber')); bell_lamp(o + 3.35, 2.0, .7, power=78)
            if tier > 1: cat(o + 5.0, 2.3, .03, 1.0)
        elif kind == 'B':
            bunk(o + 4.65, 1, tier, True); parlour(o + .35, tier); rug(o + 1.9, 1.6, 1.4, ('teal', 'cream', 'rust', 'amber')); bell_lamp(o + 3.0, 2.0, .7, power=78)
        elif kind == 'C':
            bunk(o + 1.75, 2, tier); at = 4.5 if bays == 4 else 5.4    # with four bays the stair may stand by the rib, so the table keeps clear
            washstand(o + (4.8 if bays == 4 else 3.2), tier, o + at)
            oval(o + at, 1.75, 0, 1.15, .03, mat('olive', .95, wear=.6), 1, .5)
        else:
            nursery(o + .3, tier); bunk(o + 4.7, 3, tier, True); rug(o + 1.7, 1.75, 1.2, ('blue', 'cream', 'red', 'amber')); bell_lamp(o + 2.9, 2.0, .7, power=78)
        if tier == 3: bulbs(o + .3, o + BAY - .3, 3.3, H - .32, 11)
        light(o + 3.2, 1.4, H - .3, 26, '#ffd9a0', 2.4)
    slip = mat('pink', .9)
    for s in (0, .2): front(ball, 2.5 + s, .5 + s * .4, .07, .15, slip, sx=.6, sy=1.3, sz=.5)
    if bays > 1: front(potplant, W - .45, .3, 0, 1.0, 'teal', seed=2)
