"""archive: bookcases to the ceiling with a ladder on a rail, a reading desk under a green lamp, drawers and drawers of cards."""
import kit
from props import *
from rooms.residences import armchair, books, cat, many, mug, oval, rug

LOOK = dict(wall='#4f7562', dado='#6e4327', trim='#472a22', floor='#8f5f3b', plan='boards', ceil='#6a5140', fill='#ffd9a0')
OLD = ('rust', 'teal', '#c98f35', 'navy', 'moss', 'plum', '#d9c496', '#a83a2c', 'steel_blue')


def lamp_arm(x, z, y=3.5, power=11):
    """A brass picture lamp leaning out from the top of a case."""
    pipe([(x, y + .2, z), (x, y - .1, z + .24), (x, y - .42, z + .16)], .024, 'brass', .14); cyl(x, y - .42, z + .09, .1, .52, mat('brass', .3, .5), axis='x'); cyl(x, y - .45, z + .05, .055, .44, glow('#ffd590', 10), axis='x'); light(x, y - .75, z, power, '#ffc97e', .5, aim=(x, y + .1, z - 1.6)); mark('lamp', x, y - .45, z + .05, .28, '#ffd590')


def bundle(x, y, z, s, k):
    """What is kept between the books: boxes, tins, rolled maps, a skull, a bottle ship, a clock."""
    if k == 0: box(x, y, z, .46 * s, .4, .32 * s, mat('#b98f5a', .7, wear=.5), .02); box(x, y - .21, z + .1 * s, .16, .02, .11, 'paper', .005); box(x, y, z + .27 * s, .5 * s, .44, .07, mat('#a37a48', .7), .02)
    elif k == 1: [cyl(x + dx * s, y, z + (.07 + dz) * s, .065 * s, .42, mat(c, .8), axis='y') for dx, dz, c in ((-.14, 0, 'paper'), (0, 0, 'cream'), (.14, 0, 'paper'), (-.07, .12, 'cream'), (.07, .12, 'paper'))]
    elif k == 2: b = mat('bone', .5); ball(x, y - .02, z + .2 * s, .16 * s, b, sx=1.0, sy=1.1); box(x, y - .1, z, .17 * s, .18, .12 * s, b, .03); [ball(x + d * .065 * s, y - .17, z + .19 * s, .045 * s, 'ink', sy=.5) for d in (-1, 1)]
    elif k == 3: cyl(x, y - .02, z + .17 * s, .12 * s, .42 * s, glass('#cfe8e4', .25), axis='x', bevel=.04); cyl(x + .27 * s, y - .02, z + .17 * s, .04 * s, .13 * s, mat('#b98a4e'), axis='x'); box(x, y - .02, z, .3 * s, .2, .05, 'wood_dark', .01); slab([(x - .14 * s, z + .15 * s), (x + .12 * s, z + .15 * s), (x + .07 * s, z + .09 * s), (x - .1 * s, z + .09 * s)], y - .04, .05, 'rust', .005); slab([(x - .06 * s, z + .16 * s), (x + .08 * s, z + .16 * s), (x, z + .27 * s)], y - .03, .02, 'white', 0)
    elif k == 4: box(x, y, z, .36 * s, .22, .2 * s, 'wood', .03); slab([(x + math.cos(a) * .18 * s, z + .18 * s + math.sin(a) * .18 * s) for a in [math.pi * i / 12 for i in range(13)]], y - .11, .22, 'wood', .02); cyl(x, y - .12, z + .2 * s, .12 * s, .03, 'bone', axis='y'); pipe([(x, y - .145, z + .2 * s), (x, y - .145, z + .29 * s)], .01, 'ink'); pipe([(x, y - .145, z + .2 * s), (x + .05 * s, y - .145, z + .17 * s)], .01, 'ink')
    elif k == 5: [box(x, y, z + i * .09 * s, (.4 - .02 * i) * s, .32, .08 * s, mat(OLD[(i * 3 + 1) % 9], .6), .015, 5 * (-1) ** i) for i in range(3)]


def bookcase(x, w, tier, h=3.55, rows=6, seed=1, y=3.78, lamps=True, odd=True):
    """Oak, floor to ceiling, crowned and lit from the top."""
    oak = mat('#9c6236', .4, wear={1: .6, 2: .35, 3: .2}[tier], coat=.3); dk = mat('#5a3422', .45, coat=.3); rnd = random.Random(seed * 7 + rows); z0 = .32; gap = (h - z0 - .1) / rows
    box(x, y, 0, w + .1, .82, z0, oak, .04); box(x, y + .32, z0, w, .06, h - z0, mat('#4a2a1e', .7), 0); box(x, y - .4, .08, w - .2, .04, .16, dk, .02)
    for s in (-1, 1): box(x + s * (w / 2 - .05), y, z0, .11, .74, h - z0, oak, .025); box(x + s * (w / 2 - .05), y - .38, z0 + .1, .05, .03, h - z0 - .3, dk, .01)
    box(x, y - .02, h - .06, w + .18, .9, .13, oak, .04); box(x, y - .02, h + .07, w + .06, .84, .08, dk, .03)
    if w > 2.3: box(x, y, z0, .09, .72, h - z0, oak, .02)
    cols = [(x - w / 2 + .13, x - .07), (x + .07, x + w / 2 - .13)] if w > 2.3 else [(x - w / 2 + .13, x + w / 2 - .13)]
    for r in range(rows):
        z = z0 + r * gap; box(x, y, z, w - .1, .7, .06, oak, .015)
        for c, (a, b) in enumerate(cols):
            k = rnd.random(); hh = gap - .13; q = b
            if odd and (k < .38): q = b - .56; bundle(b - .27, y - .08, z + .06, min(1.0, hh / .4), rnd.choice([0, 1, 0, 5, 2, 3, 4] if r < 4 else [0, 1, 0]))
            elif odd and k < .55: a += .56; bundle(a - .27, y - .08, z + .06, min(1.0, hh / .4), rnd.choice([0, 1, 5, 4, 0]))
            books(a, q, y - .08, z + .06, hh, .42, seed=seed * 31 + r * 5 + c, colors=OLD, thick=(.065, .13))
        if r in (1, 3): [box((a + b) / 2, y - .365, z + .005, .26, .02, .06, 'brass', .005) for a, b in cols]
    if lamps: [lamp_arm(x + dx, h + .12) for dx in ((-w / 4, w / 4) if w > 3 else (0,))]


def ladder(x, x0, x1, tier, z=3.2, lean=.28):
    """It runs along a brass rail. Do not ride it. Everybody rides it."""
    y = 3.22; cyl((x0 + x1) / 2, y, z, .035, x1 - x0, mat('brass', .25, .6), axis='x'); [pipe([(q, y, z), (q, y + .2, z)], .03, 'brass') for q in (x0 + .05, (x0 + x1) / 2, x1 - .05)]
    m = mat('#a86a34', .45, wear=.35, coat=.2); foot = 2.55
    for s in (-1, 1):
        o = pipe([(x + s * .27 + lean, foot, .1), (x + s * .25, y - .06, z + .12)], .05, m); ball(x + s * .27 + lean, foot, .09, .09, 'rubber', sx=.6); cyl(x + s * .25, y - .04, z + .02, .08, .07, 'brass', axis='x')
    for k in range(8):
        u = (k + .7) / 8.4; cyl(x + lean * (1 - u), foot + (y - .06 - foot) * u, .1 + (z + .02) * u, .034, .54, m, axis='x')


def card_index(x, tier, cols=5, rows=5, y=3.75, top='globe'):
    """Every person who ever lived here has a card. Nobody has read them all."""
    w = cols * .36 + .16; h = rows * .27 + .34; m = mat('#a56b3a', .4, wear=.4 if tier == 1 else .2, coat=.3); box(x, y, 0, w, .82, h, m, .04); box(x, y - .02, h - .02, w + .12, .92, .08, mat('#5a3422', .4, coat=.4), .03)
    many([(x + (i - (cols - 1) / 2) * .36, y - .42, .3 + j * .27, .32, .05, .23, 0, (i * 2 + j * 3) % 5 == 0) for i in range(cols) for j in range(rows)], [mat('#c08448', .45, wear=.3), mat('#8f5a30', .45, wear=.3)], .015)
    many([(x + (i - (cols - 1) / 2) * .36, y - .455, .33 + j * .27, .15, .02, .08, 0, 0) for i in range(cols) for j in range(rows)] + [(x + (i - (cols - 1) / 2) * .36, y - .47, .235 + j * .27, .07, .04, .03, 0, 1) for i in range(cols) for j in range(rows)], [mat('paper'), mat('brass', .3, .5)], .005)
    q, r = x + .36 * (cols // 2 - (cols - 1) / 2 + .0), .3 + .27 * (rows - 2)      # one is open
    box(q, y - .62, r - .115, .32, .4, .23, m, .015); [box(q, y - .74 + k * .07, r - .02, .26, .02, .17, 'paper', 0) for k in range(5)]
    z = h + .06
    if top == 'globe': brass_globe(x - w * .18, y, z, .9); bundle(x + w * .3, y - .05, z, .95, 5)
    elif top == 'type': typewriter(x - w * .12, y - .08, z); books(x + w * .2, x + w * .45, y, z, .4, seed=6, colors=OLD, lean=False)
    elif top == 'cat': cat(x + w * .12, y - .05, z, .95, '#5a5560', 'white'); cyl(x - w * .32, y, z, .11, .24, mat('teal', .3, coat=.5), r2=.08); [pipe([(x - w * .32, y, z + .2), (x - w * .32 + d, y, z + .62)], .02, '#d9b070') or ball(x - w * .32 + d, y, z + .66, .05, '#e8c88a', sz=1.8) for d in (-.1, 0, .1)]


def brass_globe(x, y, z, s=1.0):
    """The world in old browns, in a brass ring."""
    cyl(x, y, z, .24 * s, .07 * s, 'wood_dark'); cyl(x, y, z, .04 * s, .24 * s, 'brass'); c = z + .62 * s; r = .39 * s; ball(x, y, c, r, mat('#4f8f95', .3, coat=.5))
    for a, b, q in ((-.5, .35, .34), (-.3, -.35, .3), (.25, .45, .4), (.42, .1, .34), (.15, -.2, .28), (-.1, .8, .2)):
        yy = -math.sqrt(max(.02, 1 - a * a - b * b)); o = ball(x + a * r * .97, y + yy * r * .97, c + b * r * .97, r * q, mat('#e0b468', .6)); o.scale = (1, .35, .8); o.rotation_euler = (0, 0, math.atan2(a, -yy))
    o = ring(x, y, c, r * 1.14, .025 * s, 'brass'); o.rotation_euler.y = .4; ring(x, y, c, r * 1.16, .02 * s, 'brass', axis='z')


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


def reading_desk(x, w, tier, seat=-1, y=1.95, lamp=0.0):
    """A long desk with leather let into the top. seat: which end the chair is at."""
    m = mat('#94592f', .35, wear=.4 if tier == 1 else .2, coat=.4); dk = mat('#5a3422', .4, coat=.3); box(x, y, .82, w, 1.0, .11, m, .035); box(x, y - .02, .915, w - .24, .78, .02, mat('#2f6b52', .6), .005)
    for s in (-1, 1): box(x + s * (w / 2 - .26), y, .04, .42 if s != seat else .12, .86, .78, m if s != seat else dk, .04)
    e = x - seat * (w / 2 - .26); [box(e, y - .44, .12 + k * .24, .34, .04, .2, dk, .015) for k in range(3)]; [ball(e, y - .48, .22 + k * .24, .028, 'brass') for k in range(3)]
    z = .935; green_lamp(x + lamp, y + .16, z, 1.0)
    # a big book lying open, a pile, a magnifying glass, ink
    q = x + seat * (w / 2 - .42)
    box(q, y - .16, z, .62, .44, .04, 'leather', .01)
    for s in (-1, 1): o = box(q + s * .145, y - .16, z + .03, .27, .4, .045, 'paper', .015); o.rotation_euler.y = math.radians(7 * s); many([(q + s * .145, y - .28 + k * .06, z + .085, .2, .012, .004, 0, 0) for k in range(5)], [mat('#8a7a68')], 0)
    f = x - seat * (w / 2 - .4); [box(f, y + .02, z + i * .095, .46 - .03 * i, .34, .085, mat(OLD[c], .6, wear=.3), .015, r) for i, (c, r) in enumerate(((7, 4), (1, -6), (2, 9), (3, -3)))]
    ring(f + seat * .46, y - .24, z + .02, .09, .014, 'brass', axis='z'); pipe([(f + seat * .54, y - .3, z + .02), (f + seat * .66, y - .4, z + .02)], .016, 'wood_dark')
    cyl(x + lamp - seat * .3, y - .2, z, .055, .09, mat('navy', .2, coat=.6)); pipe([(x + lamp - seat * .3, y - .2, z + .06), (x + lamp - seat * .22, y - .16, z + .42)], .012, 'white')
    chair(x + seat * (w / 2 + .3), y - .05, '#8a3f2c', 90 if seat < 0 else -90)


def reader(x, tier, y=2.75, flip=False):
    """The film reader: a hooded screen, lit amber from below."""
    m = mat('#56707a', .4, wear=.35); box(x, y, 0, 1.15, .85, .92, mat('#94592f', .4, wear=.3), .05); box(x, y + .1, .92, 1.0, .7, .24, m, .05); box(x, y + .14, 1.1, 1.05, .62, .92, m, .08); box(x, y - .2, 1.2, .86, .06, .7, 'ink', .03); box(x, y - .23, 1.24, .78, .03, .62, glow('#ffcf7a', {1: 1.7, 2: 2.3, 3: 2.8}[tier], dark='#5d4a30'), .02)
    many([(x - .19, y - .25, 1.74 - k * .075, .3 - .06 * (k % 3), .01, .022, 0, 0) for k in range(6)], [mat('#5a3a20')], 0); box(x + .17, y - .25, 1.45, .26, .01, .28, mat('#7a5430'), 0); slab([(x + .06, 1.46), (x + .28, 1.46), (x + .28, 1.52), (x + .2, 1.6), (x + .12, 1.53)], y - .265, .01, mat('#c89a5a'), 0)
    for s in (-1, 1): cyl(x + s * .28, y - .12, 1.17, .13, .04, 'chrome', axis='z'); cyl(x + s * .28, y - .12, 1.17, .04, .08, 'ink')
    mark('screen', x, y - .24, 1.55, .4, '#ffcf7a'); light(x, y - .7, 1.5, 12, '#ffc56a', .6)


def relic(x, tier, y=3.5):
    """Under glass: a little red motor car, from when there were roads."""
    box(x, y, 0, 1.5, .9, 1.02, mat('#6e4327', .4, wear=.3, coat=.3), .05); box(x, y - .46, .22, 1.2, .03, .56, mat('#8f5a30', .45), .02); box(x, y - .49, .42, .6, .02, .16, 'brass', .01); box(x, y, 1.02, 1.56, .96, .06, 'brass', .02)
    r = mat('red', .22, coat=.8); z = 1.12; box(x, y, z + .1, 1.12, .42, .24, r, .09); box(x + .04, y, z + .3, .58, .38, .24, r, .09); box(x + .04, y - .2, z + .34, .46, .02, .14, mat('navy', .1), .02); [cyl(x + s * .3, y + d, z + .11, .12, .08, 'rubber', axis='y') or cyl(x + s * .3, y + d - .045, z + .11, .06, .02, 'chrome', axis='y') for s in (-1, 1) for d in (-.2, .2)]; [ball(x + .5, y - k, z + .2, .045, glow('#ffe8b0', 2 if tier > 1 else .6)) for k in (-.12, .12)]
    for sx in (-1, 1):
        for sy in (-1, 1): box(x + sx * .73, y + sy * .43, 1.06, .04, .04, .8, 'brass', .01)
    box(x, y, 1.84, 1.52, .92, .06, 'brass', .02); box(x, y - .43, 1.06, 1.44, .015, .78, glass('#dff0ee', .05), 0); cyl(x, y - .3, 1.81, .03, 1.2, glow('#fff0c8', 3), axis='x'); light(x, y - .4, 1.76, 4, '#ffeec8', 1.0, size_y=.2); mark('lamp', x, y - .3, 1.8, .5, '#fff0c8')


def portrait(x, z=2.0, w=1.15, h=1.45, tier=1):
    """The first archivist, not amused."""
    y = DEPTH; g = mat('#c79a45', .35, .3, wear=.3); box(x, y - .06, z, w, .12, h, g, .05); box(x, y - .13, z + .1, w - .2, .03, h - .2, mat('#5a4636', .8), .01); f = y - .16; ball(x, f, z + h * .58, w * .17, '#c98d62', sy=.15, sz=1.2); ball(x, f + .005, z + h * .68, w * .19, '#d8d2c8', sy=.12, sz=.8); ball(x, f + .01, z + h * .16, w * .32, 'navy', sy=.08, sz=.95); slab([(x - .08, z + h * .4), (x + .08, z + h * .4), (x, z + h * .24)], f - .03, .02, 'white', 0)
    [ring(x + s * w * .07, f - .035, z + h * .6, w * .055, .01, 'brass') for s in (-1, 1)]; ball(x, f - .02, z + h * .5, w * .1, '#d8d2c8', sy=.2, sz=.5); box(x, y - .13, z - .2, .5, .04, .14, 'brass', .01); lamp_arm(x, z + h + .02, 3.95, 12)


def big_clock(x, z=3.0, r=.5):
    y = DEPTH; cyl(x, y - .07, z, r, .14, mat('#6e4327', .35, coat=.5), axis='y'); ring(x, y - .15, z, r * .9, .035, 'brass'); cyl(x, y - .15, z, r * .84, .03, glow('#f6e6c2', .5, dark='#8f8878'), axis='y'); [box(x + math.sin(a) * r * .68, y - .175, z + math.cos(a) * r * .68 - .03, .03, .01, .06, 'ink', 0) for a in [k * math.pi / 6 for k in range(12)]]; pipe([(x, y - .19, z), (x - r * .3, y - .19, z + r * .28)], .02, 'ink'); pipe([(x, y - .19, z), (x + r * .12, y - .19, z + r * .62)], .015, 'ink')


def cart(x, y=2.2):
    """Books on their way home."""
    m = mat('verdigris', .4, wear=.4)
    for s in (-1, 1): box(x + s * .48, y, .14, .05, .5, .95, m, .02); [cyl(x + s * .42, y + d, .08, .08, .05, 'rubber', axis='y') for d in (-.18, .18)]
    for z in (.2, .64): box(x, y, z, .92, .5, .05, m, .015); books(x - .42, x + .42, y - .02, z + .05, .36, .34, seed=round(z * 9), colors=OLD, thick=(.06, .12))
    pipe([(x + .5, y, 1.05), (x + .62, y, 1.12)], .03, 'brass')


def chandelier(x, y=1.9, z=3.55, r=.62):
    """Eight candles that never burn down."""
    b = mat('brass', .22, .65); cyl(x, y, z, .025, H - z, b); ball(x, y, z + .02, .1, b); cyl(x, y, H - .06, .15, .06, b); ring(x, y, z - .02, r, .03, b, axis='z')
    for k in range(8):
        a = k * math.pi / 4 + .2; px, py = x + math.cos(a) * r, y + math.sin(a) * r * .9; pipe([(x, y, z), (x + math.cos(a) * r * .5, y + math.sin(a) * r * .5, z - .12), (px, py, z)], .016, b, .1); cyl(px, py, z, .05, .04, b); cyl(px, py, z + .03, .026, .14, 'cream'); ball(px, py, z + .21, .042, glow('#ffa51e', 1.25), sz=1.8)
    light(x, y, z - .1, 85, '#ffcf8a', 1.2); mark('lamp', x, y, z + .2, r, '#ffc766')


def build(bays, tier):
    W, t = shell(bays, LOOK, tier, panels=False)
    if bays == 1:
        bookcase(2.05, 2.7, tier, seed=2); ladder(2.5, .8, 3.4, tier); card_index(4.75, tier, 4, 5, top='globe'); portrait(4.75, 2.75, .85, 1.0, tier) if tier > 1 else big_clock(4.75, 3.45, .36)
        reading_desk(3.1, 1.8, tier); post(1.8, 'type', 1.15); post(4.1, 'read'); post(5.45, 'tend', flip=True)
    elif bays == 2:
        bookcase(2.25, 3.4, tier, seed=2); ladder(3.0, .65, 3.9, tier); card_index(5.1, tier, 4, 5, top='cat'); big_clock(5.0, 3.2, .42)
        reading_desk(4.05, 2.1, tier); post(1.25, 'tend'); post(2.65, 'type', 1.15); post(4.6, 'read')
        bookcase(10.75, 3.0, tier, seed=5); reader(8.4, tier, 3.3); portrait(8.35, 2.45, 1.0, 1.15, tier); cart(11.6, 2.5); rug(9.7, 1.7, 1.5, ('plum', 'cream', 'rust', 'amber'), sy=.38)
        post(7.6, 'work'); post(9.8, 'tend'); post(11.7, 'carry', flip=True); reading_nook(9.2, tier) if tier == 3 else None
    elif bays == 3:
        bookcase(2.25, 3.4, tier, seed=2); card_index(5.0, tier, 4, 5, top='cat'); big_clock(5.0, 3.2, .45); post(1.2, 'tend'); post(3.3, 'read'); post(5.0, 'work')
        bookcase(9.6, 5.3, tier, h=3.7, seed=4); ladder(11.0, 7.0, 12.2, tier, 3.3); reading_desk(9.4, 2.6, tier, lamp=.1); post(7.8, 'type', 1.15); post(9.9, 'read'); post(11.6, 'tend', flip=True); rug(9.6, 1.6, 2.3, ('plum', 'cream', 'rust', 'amber'), sy=.3)
        relic(14.1, tier); portrait(14.1, 2.35, 1.1, 1.3, tier); bookcase(16.95, 2.9, tier, seed=6); cart(17.9, 2.4); post(14.1, 'talk', flip=True); post(16.1, 'tend'); post(18.0, 'carry', flip=True)
    else:
        bookcase(2.25, 3.4, tier, seed=2); card_index(5.0, tier, 4, 5, top='cat'); big_clock(5.0, 3.2, .45); post(1.2, 'tend'); post(3.3, 'read'); post(5.0, 'work')
        bookcase(8.9, 4.6, tier, h=3.7, seed=4); ladder(10.1, 6.7, 11.1, tier, 3.3); reading_desk(8.9, 2.4, tier, lamp=.1); post(7.4, 'type', 1.15); post(9.3, 'read'); post(11.0, 'tend', flip=True); rug(8.9, 1.6, 2.1, ('plum', 'cream', 'rust', 'amber'), sy=.3); brass_globe(11.9, 3.5, .0, 1.9)
        relic(14.5, tier); portrait(14.5, 2.35, 1.1, 1.3, tier); reader(16.3, tier, 3.3); bookcase(18.0, 1.7, tier, seed=9); post(14.4, 'talk', flip=True); post(15.9, 'work'); post(17.9, 'read', flip=True)
        bookcase(21.0, 3.2, tier, seed=6); ladder(20.2, 19.6, 22.5, tier, lean=-.28); card_index(23.75, tier, 5, 5, top='type'); reading_desk(22.3, 2.1, tier, 1); post(20.5, 'tend'); post(22.0, 'read', flip=True); post(23.75, 'type', 1.15, flip=True)
    for b in range(bays):
        q = b * BAY + 3.2; chandelier(q) if tier == 3 else bell_lamp(q, 1.75, .66, '#ffcf8a', 62, 'green', .42); light(q, 1.1, H - .3, 30 + 6 * tier, '#ffdcaa', 2.6)


def reading_nook(x, tier):
    """By the time there is power to spare, there is somewhere to sit as well."""
    cyl(x, 2.75, 0, .24, .05, 'brass'); cyl(x, 2.75, 0, .03, 1.95, 'brass'); cyl(x, 2.75, 1.85, .32, .34, glow('#ffca80', 2.4), r2=.18); light(x, 2.4, 1.8, 16, '#ffc070', .3, 'POINT'); mark('lamp', x, 2.7, 2.0, .35, '#ffca80')
