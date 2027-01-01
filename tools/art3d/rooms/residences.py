"""residences: a little street indoors. Five houses with pitched roofs, open at the front, round a yard with a long table."""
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


# ---------------------------------------------------------------------------- the street ---
EAVE, TOP, LOFT, YF = 3.02, 4.36, 2.3, 2.2      # where the walls end, the ridge, the attic floor, the front of the houses
WORN = {1: .85, 2: .45, 3: .22}


def pend(x, y, top, drop=.5, tier=2, shade='teal', power=16):
    """A lamp on a cord from any height: a bare bulb to begin with, a shade later."""
    z = top - drop; pipe([(x, y, top), (x, y, z + .1)], .014, 'rubber')
    if tier == 1: cyl(x, y, z + .06, .045, .1, 'steel_dark')
    else: cyl(x, y, z, .23, .17, mat(shade, .35, coat=.5), r2=.07)
    ball(x, y, z, .085, glow('#ffca7a', 14)); light(x, y - .1, z - .12, power, '#ffc478', .3, 'POINT'); mark('lamp', x, y, z, .24, '#ffca7a')


def bunk(x, k, tier, flip=False):
    """Two low beds in a wooden frame. Head to the left, or right when flipped."""
    d = -1 if flip else 1; w = 2.62; y = 3.32; wr = WORN[tier]; wood = mat('wood', .5, wear=wr); dk = mat('wood_dark', .5, wear=.4)
    for sx in (-1, 1):
        for yy in (2.7, 3.92): box(x + sx * w / 2, yy, 0, .15, .15, 1.95 if sx * d < 0 else 1.6, wood, .04); ball(x + sx * w / 2, yy, 2.0 if sx * d < 0 else 1.66, .095, dk)
    for i, z in enumerate((.12, 1.12)):
        c = QUILTS[(k * 2 + i) % 4]
        box(x, y, z, w - .05, 1.24, .1, dk, .02); box(x, 2.68, z - .04, w - .12, .1, .22, wood, .04); box(x - d * w / 2, y, z + .36, .1, 1.1, .2, wood, .04)
        cloth(x, y, z + .1, w - .2, 1.2, mat('cream', .9, wear=wr * .6), .14, .08); cloth(x - d * .95, y - .1, z + .26, .58, .86, mat('white', .9), .1, .14)
        cloth(x + d * .3, y - .02, z + .2, 1.8, 1.3, mat(c[0], .95, wear=wr), .1, .1)
        patchwork(x + d * .3, 2.63, z - .1, 1.74, .4, 8, 2, c, seed=k * 3 + i, wear=wr); bed(x, 3.0, z + .32, flip)
    lx = x + d * (w / 2 + .24)
    for s in (-1, 1): box(lx + s * .15, 2.7, 0, .06, .09, 1.75, wood, .02)
    for j in range(4): cyl(lx, 2.68, .34 + j * .38, .03, .3, dk, axis='x')


def low_bed(x, y, z, k, tier, flip=False, w=2.5):
    """One bed on a low frame: in an attic, or in a child's room."""
    d = -1 if flip else 1; wr = WORN[tier]; wood = mat('wood', .5, wear=wr); c = QUILTS[k % 4]
    box(x, y, z, w, 1.1, .1, 'wood_dark', .02); box(x - d * w / 2, y, z, .1, 1.1, .56, wood, .05); box(x + d * w / 2, y, z, .1, 1.1, .38, wood, .05)
    cloth(x, y, z + .08, w - .12, 1.06, mat('cream', .9, wear=wr * .6), .12, .08); cloth(x - d * (w / 2 - .4), y - .08, z + .2, .55, .8, mat('white', .9), .1, .14)
    cloth(x + d * .28, y, z + .16, w - .9, 1.14, mat(c[0], .95, wear=wr), .1, .1); patchwork(x + d * .28, y - .6, z - .02, w - .95, .28, 8, 2, c, seed=k + 7, wear=wr); bed(x, y - .25, z + .27, flip)


def flowerbox(x, y, z, w, tier, seed=1):
    """A window box. Not much in it at first."""
    rnd = random.Random(seed); box(x, y, z, w, .24, .2, mat('#8a3f24' if tier == 3 else '#7d4a2c', .55, wear=WORN[tier]), .03); n = round(w / .17)
    for i in range(n):
        px = x - w / 2 + .1 + (w - .2) * i / max(1, n - 1); h = rnd.uniform(.05, .16)
        ball(px, y - .02, z + .2 + h * .4, .1, mat(rnd.choice(['green', 'moss', '#4a8a45']), .7), sz=rnd.uniform(.7, 1.2), sy=.8)
        if tier == 3 or i % 2: ball(px + .03, y - .1, z + .24 + h, .055 if tier < 3 else .075, rnd.choice(['red', 'pink', 'yellow', 'white', 'orange']))


def house(x0, w, tier, roof, paper, k, num):
    """The shell of one house: party walls, an attic floor, and a roof whose tiled edge is what you see from far off."""
    x1, cx, wr = x0 + w, x0 + w / 2, WORN[tier]; D = DEPTH - YF; ym = (YF + DEPTH) / 2; o = .17
    wood = mat({1: '#84664c', 2: '#b9804a', 3: '#f4e6c6'}[tier], .5, wear=wr, coat=.2 * (tier - 1)); dk = mat('wood_dark', .55, wear=wr)
    slab([(x0, 0), (x1, 0), (x1, EAVE), (cx, TOP), (x0, EAVE)], DEPTH - .1, .09, mat(paper, .8, wear=wr), 0)
    # wallpaper stripes, then boards along the foot of the wall
    if tier > 1:
        n = round(w / .4); stripe = mat(mixc(paper, '#fff3d6', .5 if tier == 3 else .35), .8)
        many([(x0 + w * (i + .5) / n, DEPTH - .11, 1.55, .13, .02, 1.5, 0, 0) for i in range(n)], [stripe], 0)
    else:
        for dx, dz, a in ((.3, 1.7, 5), (.36, 1.45, -4)): box(cx + w * dx, DEPTH - .13, dz, .7, .04, .15, mat('wood', .7, wear=.9), .02, tilt=a)
    box(cx, DEPTH - .13, 0, w - .1, .06, .95, mat(mixc('wood', 'rust', .3), .6, wear=wr), .01)
    many([(x0 + .3 + i * .36, DEPTH - .165, .47, .025, .02, .92, 0, 0) for i in range(int((w - .4) / .36))], [mat('wood_dark', .8)], 0)
    # floor, attic floor, walls, corner posts
    box(cx, ym, 0, w - .1, D, .03, mat('#b98048', .5, wear=wr), 0); box(cx, ym, LOFT, w - .1, D, .1, mat(mixc('wood', 'cream', .15), .6, wear=wr), 0)
    for x in (x0 + .07, x1 - .07): box(x, ym, 0, .14, D, EAVE + .05, mat(mixc(paper, 'rust', .22), .8, wear=wr), .02); box(x, YF, 0, .2, .2, EAVE + .02, wood, .04)
    box(cx, YF - .03, LOFT - .06, w + .04, .18, .2, wood, .04)
    for s in (-1, 1): slab([(cx + s * (w / 2 - .1), 1.75), (cx + s * (w / 2 - .1), 2.26), (cx + s * (w / 2 - .5), 2.26)], YF - .02, .1, wood, .02)
    # the roof, and the row of tiles along its front edge
    rise, run = TOP - EAVE, w / 2; a = math.degrees(math.atan2(rise, run)); L = math.hypot(rise, run); T = .15
    for s in (-1, 1):
        ex, ez = cx + s * (run + o), EAVE - o * rise / run
        slab([(cx, TOP - T), (cx, TOP + .06), (ex, ez + .06), (ex, ez - T)], YF - .1, D + .1, mat(mixc(roof, 'wood_dark', .45), .7, wear=wr), .02)
        n = 11; cubes = []; rnd = random.Random(num * 7 + s); tones = [roof, mixc(roof, 'orange', .3), mixc(roof, 'ink', .16)]; LL = L * (run + o) / run
        for i in range(n):
            for row in (0, 1):
                if tier == 1 and rnd.random() < .16: continue
                u = (i + .5 + row * .5) / n
                if u > 1: continue
                px, pz = cx + s * u * (run + o), TOP - u * (run + o) * rise / run
                cubes.append((px - s * 0, YF - .15 - .05 * row, pz + (.07 if row == 0 else -.1), LL / n * .97, .08, .24, s * a + (rnd.uniform(-7, 7) if tier == 1 else 0), rnd.randrange(3)))
        many(cubes, [mat(c, .55, wear=wr, coat=.15 * (tier - 1)) for c in tones], .035)
        if tier == 1 and s == (1 if num % 2 else -1):      # a sheet of tin where the tiles went
            u = .55; o_ = box(cx + s * u * run, YF - .26, TOP - u * rise - .2, .85, .04, .42, mat('steel', .4, .3, wear=.9), .02, tilt=s * a); [cyl(cx + s * u * run + q * .3, YF - .3, TOP - u * rise + .02 - s * q * .3 * rise / run, .03, .04, 'steel_dark', axis='y') for q in (-1, 1)]
    box(cx, YF - .16, TOP - .22, .3, .16, .3, mat(mixc(roof, 'ink', .2), .5, wear=wr), .05)
    # a number, and a lantern on the corner post
    cyl(cx, YF - .06, 3.72, .0 + .19, .05, mat('cream', .4, wear=wr), axis='y'); text(str(num), cx, YF - .1, 3.63, .24, 'wood_dark')
    if tier > 1:
        for x in (x0 + .1 if num % 2 == 0 or tier == 2 else x1 - .1,): box(x, YF - .2, 1.86, .16, .16, .24, glow('#ffc46a', 5), .03); box(x, YF - .2, 2.1, .22, .22, .05, 'brass', .02); box(x, YF - .2, 1.82, .2, .2, .05, 'brass', .02); mark('lamp', x, YF - .3, 1.98, .16, '#ffc46a')
    if tier > 1: flowerbox(cx, YF - .24, LOFT - .12, w * (.66 if tier == 3 else .36), tier, num)
    pend(cx + (.5 if num % 2 else -.5), 2.75, LOFT, .42, tier, ['teal', 'red', 'amber', 'verdigris', 'rust'][num % 5], 17)
    light(cx, 2.45, TOP - .55, 15, '#ffd9a0', .3, 'POINT')
    light(cx, 1.35, 2.75, 42 if tier > 1 else 26, '#ffe3b4', w * .7, aim=(cx, 4.0, .9), size_y=.5)
    if tier == 3:     # lights along the roof, ivy up one corner, a scalloped trim under the attic
        for s in (-1, 1):
            for i in range(6):
                u = (i + .6) / 6.2; ball(cx + s * u * (run + o), YF - .3, TOP - u * (run + o) * rise / run - .27, .065, glow(['#ffe0a0', '#ffc070'][i % 2], 9))
        rnd = random.Random(num); ix = x0 + .06 if num % 2 else x1 - .06
        for i in range(34): iz = 2.9 * (1 - (i / 34) ** 1.25); ball(ix + rnd.uniform(-.13, .13), YF - .12 - rnd.random() * .06, iz, rnd.uniform(.07, .12), mat(['green', 'moss', '#4a8a45', 'leaf'][i % 4], .7), sy=.5, sz=1.2)
        n = round(w / .3); many([(x0 + .2 + (w - .4) * (i + .5) / n, YF - .1, LOFT - .1, .2, .03, .2, 45, 0) for i in range(n)], [mat('cream', .7)], .02)


def attic(x0, w, tier, k, sleeper, flip=False):
    """Under the roof: a bed, or what people keep who have not much."""
    cx = x0 + w / 2; d = -1 if flip else 1; z = LOFT + .1; y = 3.35
    if sleeper: low_bed(cx + d * .32, y, z, k, tier, flip); return
    box(cx - .75, y, z, .95, .6, .5, mat('leather', .6, wear=.7), .06); box(cx - .75, y - .02, z + .34, .99, .62, .06, 'brass', .02); box(cx - .75, y - .33, z + .27, .14, .04, .14, 'brass', .02)
    crate(cx + .2, y + .1, z, .62, rot=8); crate(cx + .9, y, z, .5, 'amber', rot=-6); ball(cx + .2, y - .1, z + .74, .14, 'red'); cloth(cx - .75, y, z + .5, .7, .5, mat(QUILTS[k % 4][0], .9, wear=.7), .08, .08)


def stove(x, tier, y=3.6):
    """A kitchen range, its flue going out through the roof."""
    m = mat('#4a4450', .4, .2, wear=WORN[tier]); box(x, y, .06, 1.25, .8, .86, m, .06); box(x, y, .92, 1.35, .9, .08, mat('#332e36', .35, .3), .03); box(x, y + .38, 1.0, 1.35, .08, .5, m, .03)
    box(x - .22, y - .42, .3, .62, .05, .4, mat('#5a5360', .4, wear=.3), .04); box(x - .22, y - .455, .38, .36, .03, .2, glow('#ff8a34', 5), .03); box(x - .22, y - .46, .74, .5, .05, .04, 'brass', .01); mark('fire', x - .22, y - .48, .42, .14)
    for q, c in ((.2, 'red'), (.4, 'cream')): cyl(x + q, y - .43, .7, .05, .05, c, axis='y')
    pipe([(x + .3, y + .2, 1.0), (x + .3, y + .2, 3.0), (x + .3, y + .2, H)], .11, mat('steel_dark', .4, .3, wear=.5)); light(x, y - .8, .6, 9, '#ff9a4a', .3, 'POINT')
    cyl(x - .3, y - .05, 1.0, .25, .3, mat('red' if tier > 1 else 'steel', .35, wear=.3, coat=.4)); cyl(x - .3, y - .05, 1.3, .26, .04, 'steel_dark'); ball(x - .3, y - .05, 1.37, .045, 'brass'); mark('steam', x - .3, y - .1, 1.45, .2)
    ball(x + .35, y - .12, 1.14, .16, mat('teal', .3, coat=.5), sz=.85); pipe([(x + .24, y - .12, 1.2), (x + .35, y - .12, 1.4), (x + .46, y - .12, 1.2)], .02, 'wood_dark')


def shelf_(x, z, w, y=DEPTH - .28, m='wood', wear=.5):
    box(x, y, z, w, .32, .06, mat(m, .5, wear=wear), .02)
    for s in (-1, 1): box(x + s * w * .38, y + .06, z - .16, .05, .2, .16, 'wood_dark', .02)


def washing(x0, x1, y, z, tier, things, sag=.2):
    """A line from roof to roof with the washing on it. things: (what, colour), left to right."""
    f = lambda x: z - sag * (1 - (2 * (x - x0) / (x1 - x0) - 1) ** 2); pipe([(x0 + (x1 - x0) * i / 20, y, f(x0 + (x1 - x0) * i / 20)) for i in range(21)], .016, 'cream', .01)
    size = dict(shirt=.62, sheet=.95, socks=.34, trousers=.42, towel=.5); gap = (x1 - x0 - sum(size[k] for k, _ in things)) / (len(things) + 1); x = x0 + gap
    for kind, c in things:
        m = mat(c, .92, wear=WORN[tier]); ww = size[kind]; t = f(x + ww / 2) + .02
        if kind == 'socks': [slab([(x + q, t), (x + q + .11, t), (x + q + .11, t - .26), (x + q + .2, t - .3), (x + q + .18, t - .38), (x + q, t - .38)], y - .02, .05, m, .02) for q in (0, .2)]
        elif kind == 'shirt': slab([(x + a_, t - b_) for a_, b_ in ((.14, 0), (.24, 0), (.31, .06), (.38, 0), (.48, 0), (.64, .2), (.52, .28), (.47, .22), (.48, .62), (.14, .62), (.15, .22), (.1, .28), (-.02, .2))], y - .02, .05, m, .02)
        elif kind == 'trousers': slab([(x + a_, t - b_) for a_, b_ in ((0, 0), (.38, 0), (.42, .7), (.24, .7), (.19, .22), (.14, .7), (-.04, .7))], y - .02, .05, m, .02)
        else: drape(x, x + ww, y, t - (.62 if kind == 'sheet' else .5), t, m, folds=3 if kind == 'sheet' else 2, amp=.03)
        x += ww + gap


def long_table(x, w, tier, y=1.95):
    """Where the whole street eats."""
    h = .95; wr = WORN[tier]; wood = mat('wood', .45, wear=wr)
    for s in (-1, 1): box(x + s * (w / 2 - .4), y, 0, .14, .7, h - .08, 'wood_dark', .03); box(x + s * (w / 2 - .4), y, 0, .2, .9, .08, 'wood_dark', .03)
    box(x, y, h - .1, w, 1.0, .1, wood, .03)
    if tier > 1: drape(x - .62, x + .62, y - .51, h - .36, h - .01, mat('red' if tier == 2 else 'teal', .9, wear=.3), folds=5, amp=.015); box(x, y, h - .01, 1.24, 1.02, .02, mat('red' if tier == 2 else 'teal', .9, wear=.3), 0)
    box(x, y + .85, .44, w * .86, .32, .08, wood, .03); [box(x + s * w * .34, y + .85, 0, .1, .28, .44, 'wood_dark', .02) for s in (-1, 1)]
    for i, q in enumerate((-.4, -.2, .2, .4)):
        px = x + q * w; cyl(px, y - .2, h, .19, .03, mat(['cream', 'mint', 'cream', 'sky'][i], .3, coat=.4), r2=.22)
        if tier > 1 or i % 2: ball(px, y - .2, h + .05, .11, mat(['orange', 'leaf', 'amber', 'red'][i], .6), sz=.5)
        mug(px + .3, y - .28, h, ['teal', 'red', 'amber', 'blue'][i])
    if tier == 1: cyl(x, y, h, .2, .24, mat('steel', .4, .3, wear=.8)); mark('steam', x, y, h + .3, .2)
    else:
        cyl(x - .22, y + .05, h, .24, .28, mat('copper', .3, .4)); cyl(x - .22, y + .05, h + .26, .21, .03, 'orange'); mark('steam', x - .22, y, h + .35, .24)
        cyl(x + .32, y + .1, h, .08, .24, mat('sky', .25, coat=.5)); [(pipe([(x + .32, y + .1, h + .2), (x + .32 + q, y + .06, h + .5 - abs(q) * .4)], .012, 'moss'), ball(x + .32 + q, y + .04, h + .52 - abs(q) * .4, .07, c)) for q, c in ((-.16, 'red'), (0, 'yellow'), (.16, 'pink'))]
    if tier == 3: cloth(x - w * .3, y + .2, h, .5, .24, mat('#d99a4e', .8), .1, .12); basket_(x + w * .3, y + .24, h)
    for s in (-1, 1): box(x + s * (w / 2 + .42), y - .15, .42, .5, .5, .08, wood, .03); [box(x + s * (w / 2 + .42) + a * .18, y - .15 + b * .18, 0, .07, .07, .42, 'wood_dark', .02) for a in (-1, 1) for b in (-1, 1)]


def basket_(x, y, z):
    cyl(x, y, z, .2, .16, mat('#c99a5a', .8, wear=.5), r2=.25); [ball(x + math.cos(a * 1.6) * .11, y + math.sin(a * 1.6) * .1, z + .2, .09, ['red', 'amber', 'leaf', 'orange'][a]) for a in range(4)]


def pump(x, tier, y=3.55):
    """The yard's tap over a stone trough."""
    st = mat('#b9ab95', .8, wear=WORN[tier]); box(x, y, 0, 1.5, .8, .62, st, .08); box(x, y, .56, 1.24, .56, .07, liquid('#7fd0e0', .5), .02)
    p = mat('teal' if tier > 1 else 'steel', .35, .2, wear=WORN[tier]); cyl(x + .45, y + .34, .3, .1, 1.35, p); dome(x + .45, y + .34, 1.65, .13, p); pipe([(x + .45, y + .3, 1.4), (x + .1, y + .1, 1.4), (x + .1, y + .1, 1.16)], .055, p, .12); pipe([(x + .45, y + .3, 1.6), (x + .85, y + .2, 1.85)], .035, 'brass')
    mark('drip', x + .1, y + .05, 1.1)


def crib(x, y, tier):
    m = mat('cream' if tier > 1 else 'wood', .5, wear=WORN[tier])
    for s in (-1, 1): box(x + s * .55, y, .1, .08, .62, .72, m, .03); box(x, y + s * .3, .72, 1.1, .06, .07, m, .02); [box(x + (i - 3) * .15, y + s * .3, .22, .035, .035, .5, m, .01) for i in range(7)]
    box(x, y, .2, 1.05, .56, .08, 'wood_dark', .02); cloth(x, y, .28, 1.0, .54, mat('sky', .9), .1, .1); cloth(x - .3, y, .4, .3, .4, mat('white', .9), .06, .08)
    for s in (-1, 1): pipe([(x + s * .5 - .22, y, .06), (x + s * .5, y, .02), (x + s * .5 + .22, y, .06)], .04, 'wood_dark') if s < 0 else pipe([(x + s * .5 - .22, y, .06), (x + s * .5, y, .02), (x + s * .5 + .22, y, .06)], .04, 'wood_dark')


def drawings(x, z, n=3):
    """Children's pictures, pinned up."""
    for k in range(n):
        c = ['red', 'blue', 'green', 'orange'][k % 4]; px = x + (k - (n - 1) / 2) * .42; pz = z + .05 * (k % 2); box(px, DEPTH - .13, pz, .34, .02, .4, 'paper', 0, tilt=5 - 5 * (k % 3))
        if k % 3 == 0: ball(px, DEPTH - .15, pz + .22, .09, c, sy=.1)
        elif k % 3 == 1: slab([(px - .1, pz + .18), (px + .1, pz + .18), (px, pz + .32)], DEPTH - .16, .02, 'red', 0); box(px, DEPTH - .16, pz + .08, .16, .02, .1, c, 0)
        else: [ball(px + math.cos(a * 1.26) * .07, DEPTH - .15, pz + .2 + math.sin(a * 1.26) * .07, .045, c, sy=.1) for a in range(5)]


def build(bays, tier):
    look = dict(kit.THEMES['civic'], wall=('#cdb596', '#f7dfae', '#ffefc6')[tier - 1], dado=('#a5795a', '#d39c62', '#e0b070')[tier - 1], trim='#8a5a38', floor=('#94704e', '#b98750', '#c8935a')[tier - 1], ceil=('#a5896a', '#e8c48e', '#f3d6a0')[tier - 1])
    W, t = shell(bays, look, tier, dado=.95, beams=False); wr = WORN[tier]
    if tier == 3: best(W, ('#f6e2b4', '#d08a46'))
    for x in (.14, W - .14): box(x, DEPTH - .16, 0, .28, .32, H, mat(t['trim'], .6, wear=wr), .05)
    R = {1: ('#8f5a45', '#a06a45', '#85503f'), 2: ('#b5482b', '#cf7a34', '#a03e30'), 3: ('#b8431f', '#d9822c', '#a5382a')}[tier]
    # x, width, roof, wallpaper, quilt, bunk at the right?, whether somebody sleeps in the attic
    pale = [mixc(c, '#c0a888', .55) if tier == 1 else c for c in ('#fbdc98', '#f8c9a4', '#fdf0cc', '#fbd9a0', '#f9e2b0')]
    street = [(.75, 4.75, R[0], pale[0], 0, False, tier > 1), (12.15, 4.95, R[1], pale[1], 1, True, True),
              (21.3, 4.85, R[2], pale[2], 2, True, True), (26.55, 5.75, R[0], pale[3], 3, False, tier > 2), (32.75, 4.85, R[1], pale[4], 4, True, tier > 1)]
    for i, (x0, w, roof, paper, k, right, up) in enumerate(street):
        house(x0, w, tier, roof, paper, k, i + 1); attic(x0, w, tier, k + 1, up, right)
        bunk(x0 + (w - 1.55 if right else 1.55), k, tier, right)
    # 1: the kitchen
    stove(4.55, tier); shelf_(3.95 if tier > 1 else 4.1, 1.95, .8, wear=wr); [cyl(3.68 + i * .24, DEPTH - .28, 2.01, .08, .17, mat(c, .3, coat=.4)) for i, c in enumerate(('red', 'cream', 'teal'))]
    # 2: the parlour
    dresser(12.95, 3.75, 1.1, .8, 'wood', 1, 2, wear=wr); wireless(12.95, 3.68, .8, 1.0, 'wood_dark', tier); armchair(13.05, 2.55, 'teal', wr); picture(12.72, 1.62, .5, .56, 'face'); picture(13.35, 1.62, .55, .5, 'boat' if tier > 1 else 'hills')
    # 3: washing and a mirror
    box(22.15, 3.7, 0, .95, .7, .78, mat('verdigris', .5, wear=wr), .05); box(22.15, 3.66, .78, 1.05, .8, .12, mat('white', .25, wear=wr * .5, coat=.5), .05); oval(22.15, 3.62, .88, .33, .03, mat('sky', .2), 1, .8)
    pipe([(22.15, 4.05, .9), (22.15, 4.05, 1.2), (22.15, 3.72, 1.2), (22.15, 3.72, 1.08)], .035, 'chrome', bend=.1); mark('drip', 22.15, 3.7, 1.05)
    for r, h, m in ((.4, .07, 'brass'), (.33, .04, mat('#cfe4e6', .08, .5))): f = cyl(22.15, DEPTH - .13 - (h < .05) * .05, 1.72, r, h, m, axis='y', seg=56); f.scale = (.85, 1.1, 1)
    box(22.86, DEPTH - .2, 1.62, .4, .06, .05, 'chrome', .01); drape(22.72, 23.0, DEPTH - .24, .98, 1.64, mat('pink', .9, wear=wr), folds=2, amp=.03)
    # 4: the children's room
    x = 30.9
    if tier < 3: crib(x, 3.3, tier)
    else: low_bed(x - .1, 3.4, .04, 2, tier, True, 2.15)
    shelf_(x, 1.62, 1.7, wear=wr); books(x - .8, x - .1, DEPTH - .28, 1.68, .34, .24, seed=5); drawings(x + .05, 1.14, 3 if tier > 1 else 2)
    ball(x + .15, DEPTH - .3, 1.8, .12, 'amber'); ball(x + .15, DEPTH - .32, 1.97, .09, 'amber'); [ball(x + .15 + s * .07, DEPTH - .32, 2.05, .035, 'amber') for s in (-1, 1)]
    for q, c in enumerate(('red', 'yellow', 'blue')): box(x + .45 + (q % 2) * .2, DEPTH - .3, 1.68 + (.17 if q == 2 else 0), .17, .17, .17, c, .03, 8 * q)
    # 5: a table under the lamp, and music
    dresser(33.65, 3.7, 1.15, .9, rows=2, wear=wr); shade_lamp(33.4, 3.6, .9, .9); potplant(33.95, 3.6, .9, .6, 'teal', seed=6)
    gx = 34.35; g = mat('orange', .3, wear=wr * .5, coat=.5)
    for r, z in ((.24, 1.3), (.18, 1.62)): cyl(gx, DEPTH - .2, z, r, .1, g, axis='y')
    cyl(gx, DEPTH - .26, 1.5, .08, .03, 'ink', axis='y'); box(gx, DEPTH - .25, 1.62, .08, .05, .55, 'wood_dark', .02); picture(33.5, 1.62, .6, .5, 'flower')
    # the yard
    x = 8.85
    long_table(x, 3.5, tier); pump(6.75, tier); window(x + .15, 1.42, 1.8, 1.12, tier, 'red', 0)
    dresser(11.3, 3.7, 1.15, 1.0, rows=2, cols=1, wear=wr); shelf_(11.25, 1.75, 1.1, wear=wr)
    for i, c in enumerate(('cream', 'teal', 'cream')): cyl(10.95 + i * .32, DEPTH - .2, 1.96, .14, .04, mat(c, .3, coat=.5), axis='y')
    potplant(11.3, 3.6, 1.0, .8, 'rust', seed=3)
    washing(5.6, 12.05, 3.0, 3.86, tier, [('socks', 'teal'), ('shirt', 'sky'), ('towel', 'cream'), ('trousers', 'steel_blue'), ('shirt', 'white'), ('socks', 'pink'), ('shirt', 'rust')] if tier == 1 else [('socks', 'teal'), ('shirt', 'sky'), ('sheet', 'cream'), ('trousers', 'steel_blue'), ('shirt', 'white'), ('towel', 'mint'), ('socks', 'pink'), ('shirt', 'amber')])
    for q in (26.35, 32.52): pipe([(q, 2.35, EAVE - .1), (q, 2.35, .1)], .07, mat('verdigris' if tier > 1 else 'steel', .4, wear=wr)); cyl(q, 2.3, EAVE - .32, .08, .24, mat('verdigris' if tier > 1 else 'steel', .4, wear=wr), r2=.17); cyl(q, YF - .26, 2.86, .15, .08, 'brass' if tier > 1 else 'steel_dark', axis='y')
    if tier > 1:
        bulbs(5.6, 12.1, 2.4, 4.3, 13, .2, g=9)
        rug(3.4, 1.72, 1.0, ('rust', 'cream', 'teal', 'amber')); rug(14.6, 1.72, 1.0, ('teal', 'cream', 'rust', 'amber')); rug(29.6, 1.72, 1.1, ('blue', 'cream', 'red', 'amber')); cat(24.6, 1.8, .02, .9)
    if tier == 3:
        for q in (6.12, 11.5):      # street lamps
            cyl(q, 2.3, 0, .17, .12, 'brass'); cyl(q, 2.3, 0, .05, 2.5, mat('#2f6a62', .4, coat=.4)); cyl(q, 2.3, 2.45, .1, .08, 'brass'); ball(q, 2.3, 2.72, .21, glow('#ffd58a', 4)); cyl(q, 2.3, 2.89, .15, .1, 'brass', r2=.03); light(q, 2.0, 2.72, 16, '#ffcf80', .25, 'POINT'); mark('lamp', q, 2.2, 2.72, .3, '#ffd58a')
        rug(23.4, 1.72, .9, ('amber', 'cream', 'rust', 'teal')); rug(35.3, 1.72, 1.0, ('plum', 'cream', 'amber', 'rust'))
        for q in (17.0, 26.4, 32.55): potplant(q, 2.0, 0, 1.0, 'teal', seed=round(q))
    bell_lamp(x, 1.8, .95, power=60, shade='red' if tier > 1 else 'steel_dark')
    for q in (3.2, 14.6, 23.7, 29.4, 35.2): light(q, .9, H - .2, (26, 44, 56)[tier - 1], '#ffe6bc', 2.6, aim=(q, 4.0, 1.6))
    # who looks after it all
    P = [(.75, 'carry', 1), (4.55, 'work', 1), (8.0, 'work', 1), (16.15, 'hammer', 1), (22.2, 'work', 1), (27.65, 'tend', 1), (31.75, 'tend', 1), (35.65, 'work', 1),
         (3.0, 'read', 2), (14.5, 'tend', 2), (26.1, 'carry', 2), (37.25, 'work', 2), (9.9, 'work', 3), (12.15, 'read', 3), (23.8, 'tend', 3), (33.35, 'carry', 3)]
    for q, a, least in P:
        if tier >= least: post(q, a, 1.35, flip=q in (9.9, 26.1, 37.25))
    S = [(x - 2.17, 'sit', 1.55, 0, 1), (x + 2.17, 'sit', 1.55, 1, 1), (13.05, 'sit', 2.2, 0, 1), (28.6, 'talk', .75, 0, 1), (30.3, 'talk', .75, 1, 1), (24.85, 'idle', .75, 1, 1), (34.1, 'idle', .75, 0, 1), (2.3, 'idle', .75, 0, 1),
         (6.05, 'idle', .75, 0, 2), (37.8, 'idle', .75, 1, 3)]
    for q, a, yy, f, least in S:
        if tier >= least: spot(q, a, yy, flip=bool(f))
    slip = mat('pink', .9)
    for s in (0, .2): front(ball, 1.0 + s, .4 + s * .4, .07, .15, slip, sx=.6, sy=1.3, sz=.5)
    front(potplant, W - .5, .3, 0, 1.0 if tier > 1 else .8, 'teal', seed=2)
