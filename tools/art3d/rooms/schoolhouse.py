"""schoolhouse: a long green board covered in chalk, small bright desks, a globe and paper drawings on a string."""
import kit
from props import *
from rooms.residences import books, many, rug, window

LOOK = dict(wall='#aee4f4', dado='#f0bf52', trim='#5b9ab5', floor='#cfa36c', plan='boards', ceil='#dfe6e0', fill='#fff0d4')
BRIGHT = ('red', 'amber', 'teal', 'blue', 'green', 'pink')


def star(x, y, z, r, m, thick=.03, n=5, inner=.45):
    slab([(x + math.sin(a * math.pi / n) * r * (inner if a % 2 else 1), z + math.cos(a * math.pi / n) * r * (inner if a % 2 else 1)) for a in range(n * 2)], y, thick, m, 0)


def chalk(x, z, w, h, kind, y):
    """One drawing on the board. x, z is the middle of its foot."""
    P = lambda pts, c='white', r=.018: pipe([(x + a * w, y, z + b * h) for a, b in pts], r, mat(c, .9), .01)
    R = lambda a, b, r, c='white', t=.018: ring(x + a * w, y, z + b * h, r * h, t, mat(c, .9))
    if kind == 'abc':
        for i, (s, c) in enumerate(zip('ABC', ('white', '#f6c65a', '#f59a90'))): text(s, x + (i - 1) * w * .36, y, z + h * .34, min(h * .6, w * .46), mat(c, .9), .004)
        P([(-.48, .12), (.48, .12)], '#9fd3e6')
    elif kind == 'sun':
        R(0, .55, .2, '#f6c65a', .022)
        for k in range(8): a = k * math.pi / 4; pipe([(x + math.cos(a) * h * .28, y, z + h * .55 + math.sin(a) * h * .28), (x + math.cos(a) * h * .42, y, z + h * .55 + math.sin(a) * h * .42)], .018, mat('#f6c65a', .9))
    elif kind == 'house':
        P([(-.34, .1), (-.34, .55), (.34, .55), (.34, .1), (-.34, .1)]); P([(-.42, .55), (0, .95), (.42, .55)], '#f59a90'); P([(-.08, .1), (-.08, .36), (.1, .36), (.1, .1)], '#f6c65a'); P([(.24, .72), (.24, .9), (.32, .9), (.32, .66)], '#f59a90')
    elif kind == 'sum':
        text('2+3=5', x, y, z + h * .52, h * .31, mat('white', .9), .004); text('4+4=8', x, y, z + h * .06, h * .31, mat('#9fd3e6', .9), .004)
    elif kind == 'flower':
        P([(0, .05), (0, .55)], '#a8dc8c'); P([(0, .2), (.2, .38)], '#a8dc8c'); P([(0, .14), (-.2, .3)], '#a8dc8c'); R(0, .7, .08, '#f6c65a', .02)
        for k in range(6): R(math.cos(k * 1.047) * .15 * h / w, .7 + math.sin(k * 1.047) * .15, .08, '#f59a90', .014)
    elif kind == 'rocket':
        P([(-.12, .25), (-.12, .65), (0, .95), (.12, .65), (.12, .25), (-.12, .25)]); P([(-.12, .4), (-.28, .2), (-.12, .25)], '#f59a90'); P([(.12, .4), (.28, .2), (.12, .25)], '#f59a90'); R(0, .6, .06, '#9fd3e6', .014)
        for a in (-.07, 0, .07): P([(a, .18), (a, .02)], '#f6c65a')
    elif kind == 'people':
        for a, s, c in ((-.3, .9, 'white'), (.02, .8, '#f6c65a'), (.32, .55, '#9fd3e6')): R(a, .62 * s + .12, .09, c, .014); P([(a, .1 + .44 * s), (a, .1 + .2 * s)], c); P([(a - .1, .1), (a, .1 + .2 * s), (a + .1, .1)], c, .014); P([(a - .14, .1 + .34 * s), (a + .14, .1 + .34 * s)], c, .014)


def board(x, w, tier, kinds, z=1.62, h=1.55):
    y = DEPTH; f = y - .13
    box(x, y - .06, z - .1, w + .2, .1, h + .2, mat('wood', .45, wear=.4), .04); box(x, y - .1, z, w, .05, h, mat('#2f6b52', .8, wear=.25 if tier > 1 else .5), .01)
    box(x, y - .2, z - .14, w * .96, .22, .06, mat('wood', .45, wear=.4), .02)
    for i, c in enumerate(('white', 'yellow', 'pink', 'sky')): cyl(x - w * .36 + i * .17, y - .24, z - .05, .025, .13, c, axis='x', bevel=.01)
    box(x + w * .36, y - .22, z - .08, .26, .12, .1, 'wood_dark', .02); box(x + w * .36, y - .22, z - .08, .26, .13, .04, 'cream', .01)
    s = w / len(kinds)
    for i, k in enumerate(kinds): chalk(x - w / 2 + s * (i + .5), z + .14, s * .82, h - .3, k, f)
    for i in range(max(1, round(w / 2.2))):       # brass picture lamps
        q = x - w / 2 + w * (i + .5) / max(1, round(w / 2.2)); pipe([(q, y, z + h + .34), (q, y - .5, z + h + .4), (q, y - .5, z + h + .26)], .025, 'brass', .15); o = cyl(q, y - .5, z + h + .2, .1, .85, mat('teal', .35, coat=.4), axis='x'); cyl(q, y - .52, z + h + .15, .055, .75, glow('#fff0c8', 9), axis='x')
        light(q, y - .75, z + h + .1, 13, '#ffeecb', .9, size_y=.2, aim=(q, y, z + h * .4)); mark('lamp', q, y - .5, z + h + .15, .4, '#fff0c8')


def globe_lamp(x, y=1.8, drop=.72, r=.3, power=85):
    """A white ball on a rod."""
    z = H - drop; cyl(x, y, z + r * .8, .03, H - z - r * .8, 'brass'); cyl(x, y, z + r * .8, .13, .09, 'brass'); cyl(x, y, H - .06, .16, .06, 'brass'); ball(x, y, z, r, glow('#fff1d2', 3.2)); light(x, y, z - r - .05, power, '#ffedc8', .7); mark('lamp', x, y, z, r, '#fff1d2')


def desk(x, c, flip=False, y=1.5, thing=0, tier=1, use=True):
    """A small desk with its seat fixed to it. x is the seat. Whoever sits there faces right."""
    d = -1 if flip else 1; dx = x + d * .72; m = mat(c, .4, wear=.45 if tier == 1 else .2, coat=.2); w = mat('wood', .45, wear=.5 if tier == 1 else .25)
    box(x, y, .42, .56, .56, .08, w, .04); b = box(x - d * .27, y, .66, .07, .54, .36, w, .04); b.rotation_euler.y = math.radians(-8 * d)
    for s in (-1, 1): pipe([(x - d * .3, y + s * .2, .98), (x - d * .24, y + s * .2, .4), (x - d * .3, y + s * .2, .04), (x + d * .85, y + s * .2, .04), (x + d * .72, y + s * .2, .75)], .035, m, .12)
    box(dx, y, .72, .78, .7, .2, m, .05); box(dx, y, .92, .84, .76, .05, w, .02)
    z = .97
    if thing == 0: slab([(dx - .22, 0), (dx + .22, 0), (dx + .22, .02), (dx - .22, .02)], y - .2, .3, 'paper', 0).location.z = z; many([(dx - .08, y - .06, z + .03, .24, .035, .03, 0, 0)], [mat('red')], .008)
    elif thing == 1: ball(dx + .12, y - .1, z + .09, .1, mat('red', .3, coat=.6)); cyl(dx + .12, y - .1, z + .17, .012, .07, 'wood_dark'); box(dx - .14, y - .05, z, .3, .24, .06, 'blue', .015)
    elif thing == 2: many([(dx - .12, y, z + .08, .16, .16, .16, 0, 0), (dx + .07, y, z + .08, .16, .16, .16, 0, 1), (dx - .02, y, z + .24, .16, .16, .16, 0, 2)], [mat('red'), mat('yellow'), mat('teal')], .02)
    elif thing == 3: cyl(dx + .1, y, z, .08, .16, mat('mint', .3)); [cyl(dx + .07 + k * .035, y, z + .1, .013, .2, q) for k, q in enumerate(('red', 'yellow', 'blue'))]; box(dx - .15, y, z, .28, .22, .05, 'green', .015)
    if use: post(x, 'type', 1.2, flip=flip)


def globe(x, y, z, s=1.0):
    """The world, as it was."""
    cyl(x, y, z, .24 * s, .07 * s, mat('wood_dark', .4, coat=.4)); cyl(x, y, z, .04 * s, .24 * s, 'brass'); c = z + .62 * s; r = .4 * s
    ball(x, y, c, r, mat('blue', .25, coat=.6))
    rnd = random.Random(5)
    for a, b, q in ((-.5, .35, .34), (-.38, .05, .22), (-.25, -.4, .3), (.25, .45, .4), (.42, .1, .34), (.2, -.15, .28), (.55, -.45, .2), (-.1, .8, .2)):
        yy = -math.sqrt(max(.02, 1 - a * a - b * b)); o = ball(x + a * r * .97, y + yy * r * .97, c + b * r * .97, r * q, mat('leaf', .6), sz=.75, sx=1.0, sy=1.0); o.scale = (1, .35, .8); o.rotation_euler = (0, 0, math.atan2(a, -yy))
    o = ring(x, y, c, r * 1.13, .025 * s, 'brass'); o.rotation_euler.y = .4; ball(x + .16 * s, y, c + r * 1.1, .045 * s, 'brass')


def papers(x0, x1, z=3.72, y=3.95, kinds=None, sag=.12):
    """The children's drawings on a string."""
    n = max(2, round((x1 - x0) / .78)); f = lambda u: z - sag * (1 - (2 * u - 1) ** 2); pipe([(x0 + (x1 - x0) * i / 16, y, f(i / 16)) for i in range(17)], .012, 'cream', .01)
    for i in range(n):
        u = (i + .5) / n; x = x0 + (x1 - x0) * u; q = f(u); k = (kinds or range(6))[i % len(kinds or range(6))]; w, h = .54, .46; b = q - h
        box(x, y - .02, b, w, .02, h, ['paper', 'white', '#fbe3b0'][i % 3], 0, tilt=[3, -2, 4, -4][i % 4]); box(x, y - .04, q - .05, .05, .05, .1, 'wood', .01); g = y - .045
        if k == 0: slab([(x - .15, b + .1), (x + .15, b + .1), (x + .15, b + .24), (x - .15, b + .24)], g, .01, 'red', 0); slab([(x - .2, b + .24), (x + .2, b + .24), (x, b + .37)], g, .01, 'blue', 0)
        elif k == 1: ball(x, g, b + .22, .12, 'orange', sy=.08, sx=1.2, sz=.8); slab([(x + .1, b + .22), (x + .22, b + .32), (x + .22, b + .12)], g, .01, 'orange', 0); ball(x - .07, g - .01, b + .25, .02, 'ink', sy=.3)
        elif k == 2: ball(x, g, b + .24, .1, 'yellow', sy=.08); star(x, g + .005, b + .24, .2, 'amber', .008, 8, .6)
        elif k == 3: pipe([(x, g, b + .08), (x, g, b + .24)], .014, 'green'); [ball(x + math.cos(a) * .07, g, b + .28 + math.sin(a) * .07, .045, 'pink', sy=.1) for a in (0, 1.26, 2.5, 3.77, 5.03)]; ball(x, g - .01, b + .28, .035, 'yellow', sy=.2)
        elif k == 4: ball(x, g, b + .17, .1, mat('#8d8a90'), sy=.08); ball(x, g, b + .29, .07, mat('#8d8a90'), sy=.1); [ball(x + s * .05, g, b + .35, .025, mat('#8d8a90'), sy=.3) for s in (-1, 1)]; pipe([(x + .09, g, b + .12), (x + .18, g, b + .2), (x + .16, g, b + .3)], .013, mat('#8d8a90'), .1)
        else: slab([(x - .06, b + .1), (x + .06, b + .1), (x + .06, b + .28), (x, b + .38), (x - .06, b + .28)], g, .01, 'teal', 0); slab([(x - .06, b + .18), (x - .14, b + .06), (x - .06, b + .1)], g, .01, 'red', 0); slab([(x + .06, b + .18), (x + .06, b + .1), (x + .14, b + .06)], g, .01, 'red', 0)


def letter_blocks(x, y, s=.36, word='ABC', cs=('red', 'amber', 'teal')):
    """Three wooden bricks, two down and one on top."""
    for i, (dx, dz, r) in enumerate(((-.54, 0, 5), (.54, 0, -7), (.04, 1, 3))):
        box(x + dx * s, y, dz * s, s * .98, s * .98, s * .98, mat(cs[i], .5, wear=.3), .035, r); box(x + dx * s, y - s * .49, dz * s + s * .14, s * .72, .02, s * .7, 'cream', .01, r); text(word[i], x + dx * s, y - s * .52, dz * s + s * .24, s * .68, cs[i], .012)


def abacus(x, y, z, w=1.1, h=.95):
    f = mat('wood', .4, coat=.3); rnd = random.Random(8)
    for s in (-1, 1): box(x + s * w / 2, y, z, .09, .16, h, f, .03); box(x + s * w / 2, y, z, .16, .4, .07, f, .02)
    box(x, y, z + h - .06, w + .1, .16, .09, f, .03); box(x, y, z + .05, w, .12, .07, f, .02)
    for j in range(4):
        q = z + .22 + j * (h - .3) / 4; cyl(x, y, q, .014, w, 'chrome', axis='x', bevel=0); n = 6; k = rnd.randint(2, 5)
        for i in range(n): a = -w / 2 + .12 + i * .115 if i < k else w / 2 - .12 - (n - 1 - i) * .115; ball(x + a, y, q, .075, mat(BRIGHT[j], .3, coat=.5), sx=.72)


def low_shelf(x, tier, w=2.2, seed=0, top='abacus'):
    """Books and toys at a height they can reach."""
    y = 3.82; m = mat('cream' if seed % 2 else 'wood', .5, wear=.5 if tier == 1 else .25)
    for z in (.08, .62): box(x, y, z, w, .62, .06, m, .02)
    box(x, y, 1.14, w + .1, .7, .08, m, .03); box(x, y + .28, .08, w, .04, 1.08, mat('teal', .7), 0)
    for s in (-1, 0, 1): box(x + s * w / 2, y, 0, .08, .62, 1.16, m, .02)
    books(x - w / 2 + .1, x - .1, y - .05, .68, .4, seed=seed + 3, colors=('red', 'yellow', 'teal', 'blue', 'orange', 'pink', 'green'), thick=(.05, .09)); books(x + .1, x + w * .32, y - .05, .14, .4, seed=seed + 7, colors=('red', 'yellow', 'teal', 'blue', 'orange', 'pink', 'green'), thick=(.05, .09))
    for k, c in enumerate(('red', 'blue')): box(x - w / 2 + .32 + k * .5, y - .1, .14, .44, .45, .32, mat(c, .6, wear=.3), .04); cyl(x - w / 2 + .32 + k * .5, y - .34, .32, .05, .03, 'cream', axis='y')
    ball(x + w * .34, y - .1, .84, .16, mat('red', .35, coat=.4)); ball(x + w * .34, y - .1, .84, .163, mat('white', .35), sz=.3)
    if top == 'abacus': abacus(x - .3, y - .05, 1.22); fishbowl(x + .68, y - .05, 1.22)
    elif top == 'fish': fishbowl(x - .5, y - .05, 1.22); letter_blocks(x + .45, y - .05, .3, 'XYZ', ('blue', 'green', 'red')); 
    else: abacus(x + .5, y - .05, 1.22); letter_blocks(x - .55, y - .05, .3, 'XYZ', ('blue', 'green', 'red'))


def fishbowl(x, y, z):
    ball(x, y, z + .3, .34, glass('#bfe6ee', .3)); ball(x, y, z + .27, .3, glow('#58b8d0', .7, dark='#24506a'), sz=.85); ring(x, y, z + .6, .17, .02, 'white', axis='z')
    for k, (dx, dz, s) in enumerate(((-.08, .3, 1), (.1, .2, -1))): ball(x + dx, y - .3, z + dz, .06, mat('orange', .3), sx=1.4, sy=.4); slab([(x + dx + s * .06, z + dz), (x + dx + s * .14, z + dz + .06), (x + dx + s * .14, z + dz - .06)], y - .31, .02, 'orange', 0)
    mark('bubble', x, y - .3, z + .15, .25, 'sky')


def alphabet(x0, x1, start=0):
    """Letters along the top of the wall."""
    n = round((x1 - x0) / .52); y = DEPTH - .02; z = 3.86
    many([(x0 + (x1 - x0) * (i + .5) / n, y, z + .19, .4, .04, .38, 0, i % 4) for i in range(n)], [mat(c, .6) for c in ('red', 'yellow', 'white', 'teal')], .02)
    for i in range(n): text(chr(65 + (start + i) % 26), x0 + (x1 - x0) * (i + .5) / n, y - .03, z + .08, .32, 'white' if i % 4 in (0, 3) else 'navy', .006)


def planets(x, y=1.9, r=1.25, z=3.42):
    """The sun and its worlds, hung from the ceiling on thread. The sun is the lamp."""
    cyl(x, y, z, .02, H - z, 'brass'); ball(x, y, z, .3, glow('#ffd36a', 2.2)); light(x, y, z - .35, 85, '#ffe6b4', .7); mark('lamp', x, y, z, .32, '#ffd36a')
    for i in range(3): o = ring(x, y, z, r * (.52 + .24 * i), .009, 'brass', axis='z')
    for a, q, s, c in ((2.75, .52, .085, 'rust'), (-.35, .52, .1, '#e6c58a'), (3.55, .76, .13, 'teal'), (.5, .76, .1, 'red'), (2.6, 1.0, .19, '#d8925a'), (-.2, 1.0, .15, '#e0c388')):
        px, py = x + math.cos(a) * q * r, y + math.sin(a) * q * r; ball(px, py, z, s, mat(c, .4, coat=.3))
        if c == '#e0c388': o = ring(px, py, z, s * 1.6, .025, 'cream', axis='z'); o.rotation_euler.x = .45
        elif s > .17: [ring(px, py, z + k, s * .98, .012, 'cream', axis='z') for k in (-.05, .05)]


def tent(x, tier, y=3.1):
    """A play tent with cushions in it."""
    w, h = 1.05, 2.5; n = 6
    def make(bm):
        for s in (-1, 1):
            for i in range(n // 2):    # the front, open in the middle
                a, b = .36 + (1 - .36) * i / 3, .36 + (1 - .36) * (i + 1) / 3; f = bm.faces.new([bm.verts.new(p) for p in ((s * w * a, -.6, 0), (s * w * b, -.6, 0), (s * .03 * b, 0, h), (s * .03 * a, 0, h))]); f.material_index = i % 2
            f = bm.faces.new([bm.verts.new(p) for p in ((s * w, -.6, 0), (s * w, .6, 0), (0, 0, h), (0, 0, h - .01))]); f.material_index = 0
        bm.faces.new([bm.verts.new(p) for p in ((-w, .6, 0), (w, .6, 0), (0, 0, h))]).material_index = 1
    o = kit._add(kit._mesh('tent', make), mat('orange', .9, wear=.3)); o.data.materials.append(mat('cream', .9, wear=.3)); o.location = (x, y, 0)
    for a, b in ((-1.1, .75), (1.1, -.75)): pipe([(x + a * w, y - .62, 0), (x + b * .18, y - .02, h + .35)], .03, 'wood')
    slab([(x, h + .36), (x + .4, h + .26), (x, h + .14)], y, .02, 'red', 0)
    cloth(x, y - .1, 0, 1.1, .8, mat('teal', .95), .1, .08); cloth(x - .2, y - .1, .12, .4, .4, mat('yellow', .95), .15, .1, 20); light(x, y - .1, 1.0, 9, '#ffb860', .3, 'POINT'); ball(x, y, 1.45, .07, glow('#ffc46a', 9)); mark('lamp', x, y, 1.45, .15, '#ffc46a')


def giraffe(x):
    """How tall are you now?"""
    y = DEPTH - .03; c = mat('yellow', .7); slab([(x - .16, 1.5), (x + .16, 1.5), (x + .1, 3.05), (x - .06, 3.05)], y - .03, .03, c, .01); ball(x - .1, y - .03, 3.18, .16, c, sx=1.4, sy=.15, sz=.85); ball(x - .28, y - .04, 3.12, .09, 'cream', sx=1.2, sy=.2); ball(x - .1, y - .06, 3.23, .025, 'ink', sy=.4)
    for s in (-.05, .04): cyl(x + s, y - .03, 3.28, .015, .14, 'wood_dark'); ball(x + s, y - .03, 3.44, .03, 'wood_dark')
    for i, (dx, z) in enumerate(((-.06, 1.7), (.06, 1.95), (-.04, 2.2), (.04, 2.45), (-.01, 2.7), (.03, 2.92))): ball(x + dx, y - .035, z, .055, 'rust', sy=.15, sz=1.2)
    many([(x + .28, y - .02, 1.5 + k * .2, .16 if k % 2 else .24, .02, .025, 0, 0) for k in range(8)], [mat('navy')], 0)


def worldmap(x, z=1.75, w=1.7, h=1.15):
    """A roller map of a world nobody has seen."""
    y = DEPTH - .1; cyl(x, y, z + h, .05, w + .2, 'wood', axis='x'); cyl(x, y, z, .035, w + .1, 'wood', axis='x'); box(x, y, z, w, .02, h, mat('sky', .7, wear=.4), 0); g = y - .03
    for pts, c in (([(-.42, .8), (-.2, .88), (-.12, .7), (-.24, .5), (-.3, .52), (-.4, .66)], 'leaf'), ([(-.24, .46), (-.14, .42), (-.18, .2), (-.24, .1), (-.28, .3)], 'amber'), ([(0, .78), (.12, .88), (.38, .84), (.42, .66), (.3, .5), (.2, .56), (.02, .62)], 'orange'), ([(.0, .56), (.14, .54), (.18, .38), (.1, .16), (.02, .36)], 'yellow'), ([(.3, .32), (.42, .34), (.42, .2), (.32, .18)], 'pink')): slab([(x + a * w, z + b * h) for a, b in pts], g, .015, mat(c, .7), 0)


def teacher(x, tier, flip=False):
    """The big desk: books, a bell, an apple, pencils."""
    y = 2.75; m = mat('wood', .4, wear=.4, coat=.2); box(x, y, .06, 1.7, .8, .88, m, .05); box(x, y - .02, .94, 1.85, .92, .08, mat('wood_dark', .35, coat=.4), .03)
    for s in (-1, 1): box(x + s * .56, y - .41, .16, .42, .04, .32, mat(mixc('wood', 'cream', .2), .45), .02); box(x + s * .56, y - .41, .54, .42, .04, .32, mat(mixc('wood', 'cream', .2), .45), .02); ball(x + s * .56, y - .45, .32, .04, 'brass'); ball(x + s * .56, y - .45, .7, .04, 'brass')
    s = -1 if flip else 1; cyl(x + s * .55, y, 1.02, .1, .2, mat('mint', .3)); [pipe([(x + s * .55 + k * .02, y, 1.1), (x + s * .55 + k * .07, y, 1.42)], .018, c) for k, c in ((-1, 'red'), (0, 'yellow'), (1, 'blue'))]; ball(x - s * .55, y - .2, 1.12, .1, mat('red', .3, coat=.6)); cyl(x - s * .55, y - .2, 1.2, .012, .08, 'wood_dark')
    books(x - .32, x + .1, y + .1, 1.02, .34, seed=4, colors=('teal', 'red', 'navy'), lean=False); dome(x - s * .2, y - .28, 1.05, .1, mat('brass', .2, .7)); ball(x - s * .2, y - .28, 1.16, .02, 'brass'); cyl(x - s * .2, y - .28, 1.02, .12, .03, 'wood_dark')


def globe_stand(x, tier, c='red', w=1.0, h=1.42, s=1.12):
    """The globe, up where everybody can see it."""
    y = 3.62; box(x, y, 0, w, .8, h, mat(c, .45, wear=.5 if tier == 1 else .2, coat=.2), .06); box(x, y - .02, h - .02, w + .1, .88, .08, 'wood', .03)
    for k in range(3): box(x, y - .41, .12 + k * .42, w - .16, .04, .36, mat(mixc(c, 'cream', .3), .45, wear=.3), .025); ball(x, y - .45, .3 + k * .42, .045, 'brass')
    globe(x, y, h + .06, s)


def clock(x, z=3.35, r=.3):
    y = DEPTH; cyl(x, y - .05, z, r, .1, mat('red', .35, coat=.4), axis='y'); cyl(x, y - .11, z, r * .82, .03, 'white', axis='y')
    pipe([(x, y - .14, z), (x + r * .3, y - .14, z + r * .35)], .018, 'ink'); pipe([(x, y - .14, z), (x - r * .05, y - .14, z + r * .62)], .014, 'ink')


def stars(x, z=2.1, w=.95, h=1.15):
    """Everybody has at least one."""
    y = DEPTH; box(x, y - .03, z, w, .04, h, 'navy', .02); box(x, y - .055, z + h - .24, w - .12, .02, .16, 'red', .01); r = random.Random(3)
    for j in range(4):
        many([(x - w * .38, y - .06, z + .14 + j * .19, .1, .02, .1, 0, j % 2)], [mat('pink'), mat('sky')], .02)
        for i in range(r.randint(2, 5)): star(x - w * .22 + i * .14, y - .07, z + .14 + j * .19, .07, glow('#ffc93c', .5, dark='#b89030'), .01)


def build(bays, tier):
    sun = planets if tier == 3 else globe_lamp      # by level 3 somebody has made the lamp a proper sun
    W, t = shell(bays, LOOK, tier, panels=False)
    if bays == 1:
        board(2.65, 3.4, tier, ['abc', 'house', 'sun']); globe_stand(5.2, tier); clock(5.2, 3.3, .26); alphabet(.5, 5.9) if tier > 1 else papers(.9, 5.5, 4.05); sun(3.4)
        post(1.25, 'talk'); desk(3.15, 'red', True, thing=1, tier=tier); desk(5.0, 'teal', True, thing=0, tier=tier); letter_blocks(1.0, 3.3)
    elif bays == 2:
        board(2.75, 4.1, tier, ['abc', 'sun', 'house', 'people']); alphabet(.5, 6.0); teacher(2.3, tier, True); globe_stand(5.55, tier); globe_lamp(3.4)
        post(1.3, 'talk'); desk(3.7, 'red', True, thing=1, tier=tier); desk(5.35, 'amber', True, thing=0, tier=tier)
        window(8.1, 1.95, 1.5, 1.25, tier, 'amber', 2); low_shelf(9.95, tier); papers(6.9, 12.3, 4.1, 3.9, [1, 0, 2, 4, 3, 5]); giraffe(11.7); letter_blocks(12.1, 3.2, .36)
        rug(9.6, 1.9, 1.9, ('blue', 'cream', 'red', 'amber'), sy=.38); sun(9.6)
        desk(8.15, 'teal', True, thing=2, tier=tier); desk(9.95, 'blue', True, thing=3, tier=tier); post(11.8, 'read', flip=True)
    elif bays == 3:
        window(1.9, 1.95, 1.5, 1.25, tier, 'red', 2); low_shelf(4.3, tier, 2.2, 1, 'fish'); papers(.6, 5.9, 4.1, 3.9, [2, 4, 1, 3, 5, 0]); clock(3.5, 3.0)
        board(9.6, 5.4, tier, ['abc', 'sun', 'house', 'people', 'sum']); alphabet(6.7, 12.5); teacher(9.6, tier); globe_lamp(9.6, 1.6)
        tent(17.0, tier); worldmap(15.05, 1.9, 1.7, 1.3); globe_stand(13.45, tier); giraffe(18.6); papers(13.3, 18.6, 4.1, 3.9, [0, 5, 2, 1, 3, 4]); rug(16.2, 1.9, 1.8, ('green', 'cream', 'red', 'amber'), sy=.38); letter_blocks(14.7, 3.1, .4)
        globe_lamp(3.2); sun(15.6); potplant(.75, 3.5, 0, 1.5, 'red', seed=2)
        post(7.2, 'talk'); desk(1.5, 'red', thing=1, tier=tier); desk(3.4, 'teal', thing=2, tier=tier); desk(5.3, 'amber', thing=3, tier=tier)
        desk(9.85, 'blue', True, thing=0, tier=tier); desk(11.75, 'red', True, thing=1, tier=tier); desk(13.7, 'green', True, thing=3, tier=tier); post(15.1, 'read'); post(18.4, 'talk', flip=True)
    else:
        window(1.9, 1.95, 1.5, 1.25, tier, 'red', 2); low_shelf(4.3, tier, 2.2, 1, 'fish'); papers(.6, 5.9, 4.1, 3.9, [2, 4, 1, 3, 5, 0]); globe_lamp(3.2)
        board(9.0, 4.8, tier, ['abc', 'sun', 'house', 'people']); alphabet(6.7, 12.5); teacher(8.6, tier); globe_lamp(9.0, 1.6)
        globe_stand(12.0, tier); clock(13.6, 3.1); worldmap(15.4, 1.75, 2.1, 1.4); low_shelf(17.9, tier, 2.2, 2, 'blocks'); alphabet(13.1, 18.9, 11); sun(16.0)
        window(20.8, 1.95, 1.5, 1.25, tier, 'teal', 1); tent(23.1, tier); giraffe(24.9); papers(19.6, 25.0, 4.1, 3.9, [0, 5, 2, 1, 3, 4]); rug(22.6, 1.9, 1.8, ('green', 'cream', 'red', 'amber'), sy=.38); letter_blocks(20.9, 3.2, .4); globe_lamp(22.4)
        potplant(.75, 3.5, 0, 1.5, 'red', seed=2)
        desk(1.5, 'red', thing=1, tier=tier); desk(3.4, 'teal', thing=2, tier=tier); desk(5.3, 'amber', thing=3, tier=tier)
        post(7.1, 'talk'); desk(9.4, 'blue', True, thing=0, tier=tier); desk(11.3, 'green', True, thing=1, tier=tier)
        desk(14.4, 'red', thing=3, tier=tier); desk(16.3, 'amber', thing=2, tier=tier); post(18.6, 'read', flip=True); post(20.4, 'talk'); post(24.3, 'read', flip=True)
    if tier > 1: stars(*{1: (.75, 2.0, .8), 2: (7.0, 1.95, .7), 3: (5.95, 1.95, .7), 4: (18.9, 2.6, .8)}[bays])
    for b in range(bays): light(b * BAY + 3.2, 1.2, H - .3, 40, '#fff0d8', 2.6)
