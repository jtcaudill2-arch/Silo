"""schoolhouse: a chalkboard as long as a bus, small bright desks and a globe; then the sun and its worlds, and a house full of books."""
from props import *
from rooms.market import balls
from rooms.park import cloud, lerp3, lin, sheet, skin, vmat
from rooms.residences import books, many, rug

BRIGHT = ('red', 'amber', 'teal', 'blue', 'green', 'pink')
WEAR = {1: .9, 2: .3, 3: .1}


def star(x, y, z, r, m, thick=.03, n=5, inner=.45):
    slab([(x + math.sin(a * math.pi / n) * r * (inner if a % 2 else 1), z + math.cos(a * math.pi / n) * r * (inner if a % 2 else 1)) for a in range(n * 2)], y, thick, m, 0)


# --------------------------------------------------------------- the board ---
def chalk(x, z, w, h, kind, y):
    """One drawing on the board. x, z is the middle of its foot."""
    P = lambda pts, c='white', r=.026: pipe([(x + a * w, y, z + b * h) for a, b in pts], r, mat(c, .9), .01)
    R = lambda a, b, r, c='white', t=.026: ring(x + a * w, y, z + b * h, r * h, t, mat(c, .9))
    F = lambda pts, c: slab([(x + a * w, z + b * h) for a, b in pts], y + .012, .006, mat(c, .95, wear=1, scale=5), 0)      # rubbed in with the side of the chalk
    if kind == 'abc':
        for i, (s, c) in enumerate(zip('ABC', ('white', '#f6c65a', '#f59a90'))): text(s, x + (i - 1) * w * .35, y, z + h * .4, min(h * .7, w * .56), mat(c, .9), .006)
        P([(-.5, .24), (.5, .24)], '#9fd3e6')
    elif kind == 'sun':
        cyl(x, y + .012, z + h * .58, h * .2, .006, mat('#e8b850', .95, wear=1, scale=5), axis='y', bevel=0); R(0, .58, .2, '#f6c65a', .03)
        for k in range(10): a = k * math.pi / 5; pipe([(x + math.cos(a) * h * .27, y, z + h * .58 + math.sin(a) * h * .27), (x + math.cos(a) * h * .4, y, z + h * .58 + math.sin(a) * h * .4)], .026, mat('#f6c65a', .9))
    elif kind == 'house':
        F([(-.36, .06), (.36, .06), (.36, .55), (-.36, .55)], '#7fae92'); F([(-.46, .55), (.46, .55), (0, .96)], '#c97a70')
        P([(-.36, .06), (-.36, .55), (.36, .55), (.36, .06), (-.36, .06)]); P([(-.46, .55), (0, .96), (.46, .55), (-.46, .55)], '#f59a90'); P([(-.08, .06), (-.08, .36), (.12, .36), (.12, .06)], '#f6c65a'); P([(.26, .74), (.26, .94), (.36, .94), (.36, .66)], '#f59a90')
    elif kind == 'sum':
        text('2+3=5', x, y, z + h * .52, h * .34, mat('white', .9), .006); text('4+4=8', x, y, z + h * .08, h * .34, mat('#9fd3e6', .9), .006)
    elif kind == 'tree':
        P([(-.06, .04), (-.05, .5)], '#d8a878', .034); P([(.06, .04), (.05, .5)], '#d8a878', .034)
        for a, b, r in ((-.2, .56, .17), (.2, .56, .17), (0, .76, .2)): cyl(x + a * w, y + .014 + b * .002, z + b * h, r * h, .006, mat('#74b070', .95, wear=1, scale=5), axis='y', bevel=0); R(a, b, r, '#a8dc8c')
        for a, b in ((-.2, .6), (.16, .5), (.04, .82)): R(a, b, .035, '#f59a90')
    elif kind == 'rocket':
        F([(-.14, .26), (.14, .26), (.14, .66), (0, .96), (-.14, .66)], '#8a9fb8'); P([(-.14, .26), (-.14, .66), (0, .96), (.14, .66), (.14, .26), (-.14, .26)]); P([(-.14, .44), (-.32, .2), (-.14, .26)], '#f59a90'); P([(.14, .44), (.32, .2), (.14, .26)], '#f59a90'); R(0, .62, .07, '#9fd3e6')
        for a in (-.08, 0, .08): P([(a, .18), (a, .02)], '#f6c65a')


def board(x, w, tier, kinds, z=1.6, h=1.95):
    """Three found pieces of slate at first, then one long board in a wooden frame."""
    y = DEPTH; f = y - .13; wood = mat('wood' if tier < 3 else '#a8642e', .45, wear=WEAR[tier] * .5, coat=.3)
    if tier == 1:
        for a, b, c, t, dz in ((-.5, -.17, '#4a6a62', -.6, 0), (-.163, .163, '#3f5a66', .5, -.1), (.17, .5, '#566a58', -.4, .04)): box(x + (a + b) / 2 * w, y - .1, z + dz, (b - a) * w, .06, h - .1, mat(c, .85, wear=.8), .01, tilt=t); [cyl(x + q * w, y - .14, z + dz + h - .2, .04, .05, 'steel', axis='y', bevel=.01) for q in (a + .015, b - .015)]
        box(x, y - .2, z - .16, w * .96, .2, .06, mat('wood', .7, wear=.9), .01)
    else: box(x, y - .06, z - .1, w + .24, .1, h + .22, wood, .04); box(x, y - .1, z, w, .05, h, mat('#2a6e54' if tier == 2 else '#237a5a', .8, wear=.25), .01); box(x, y - .2, z - .14, w * .97, .24, .07, wood, .02)
    for i, c in enumerate(('white', 'yellow', 'pink', 'sky')): cyl(x - w * .4 + i * .19, y - .24, z - .05, .03, .15, c, axis='x', bevel=.01)
    s = w / len(kinds)
    for i, k in enumerate(kinds): chalk(x - w / 2 + s * (i + .5), z + .1, s * .82, h - .24, k, f)
    if tier == 1: return
    for i in range(5):      # picture lamps
        q = x - w / 2 + w * (i + .5) / 5; pipe([(q, y, z + h + .16), (q, y - .5, z + h + .26), (q, y - .5, z + h + .16)], .025, 'brass', .15); cyl(q, y - .5, z + h + .12, .1, .85, mat('teal' if tier == 2 else 'brass', .3, .1 if tier == 2 else .6, coat=.4), axis='x'); cyl(q, y - .52, z + h + .07, .055, .75, glow('#fff0c8', 9), axis='x')
        light(q, y - .8, z + h, 13 if tier == 2 else 17, '#ffeecb', .9, size_y=.2, aim=(q, y, z + h * .4)); mark('lamp', q, y - .5, z + h + .07, .4, '#fff0c8')


def alphabet(x0, x1):
    """All of it, along the top of the board."""
    n = 26; q = (x1 - x0) / n; y = DEPTH - .02; z = 3.97
    many([(x0 + q * (i + .5), y, z + .17, q * .88, .04, .34, 0, i % 4) for i in range(n)], [mat(c, .6) for c in ('red', 'yellow', 'white', 'teal')], .02)
    for i in range(n): text(chr(65 + i), x0 + q * (i + .5), y - .03, z + .06, .3, 'white' if i % 4 in (0, 3) else 'navy', .006)


# ------------------------------------------------------------------- desks ---
def desk(x, c, flip, thing, tier, y=1.5):
    """A small desk with its seat fixed to it. x is the seat. Whoever sits there faces right."""
    d = -1 if flip else 1; dx = x + d * .72; w = mat('wood', .45, wear=WEAR[tier] * .6, coat=.2 if tier > 1 else 0); z = .97
    if tier == 1: crate(x, y, 0, .5); [box(dx + s * .28, y, 0, .1, .6, .9, 'wood_dark', .02) for s in (-1, 1)]; box(dx, y, .89, .92, .74, .07, mat(mixc(c, '#8a6a4a', .55), .7, wear=.9), .015)
    else:
        m = mat(c, .4, wear=WEAR[tier] * .5, coat=.4); box(x, y, .42, .56, .56, .08, w, .04); b = box(x - d * .27, y, .66, .07, .54, .36, w if tier == 2 else m, .04); b.rotation_euler.y = math.radians(-8 * d)
        for s in (-1, 1): pipe([(x - d * .3, y + s * .2, .98), (x - d * .24, y + s * .2, .4), (x - d * .3, y + s * .2, .04), (x + d * .85, y + s * .2, .04), (x + d * .72, y + s * .2, .75)], .035, m, .12)
        box(dx, y, .72, .78, .7, .2, m, .05); box(dx, y, .92, .84, .76, .05, w, .02)
    if thing == 0: ball(dx + .1, y - .1, z + .1, .11, mat('red', .3, coat=.6)); cyl(dx + .1, y - .1, z + .19, .014, .07, 'wood_dark'); box(dx - .16, y - .05, z, .3, .24, .07, 'blue', .015)
    elif thing == 1: many([(dx - .12, y, z + .1, .18, .18, .18, 0, 0), (dx + .09, y, z + .1, .18, .18, .18, 0, 1), (dx - .02, y, z + .28, .18, .18, .18, 0, 2)], [mat('red'), mat('yellow'), mat('teal')], .02)
    elif thing == 2: cyl(dx + .12, y, z, .09, .18, mat('mint', .3)); [pipe([(dx + .12 + k * .02, y, z + .05), (dx + .12 + k * .06, y, z + .36)], .016, q) for k, q in ((-1, 'red'), (0, 'yellow'), (1, 'blue'))]; box(dx - .16, y, z, .3, .24, .06, 'green', .015)


def teacher(x, tier, y=2.75):
    """The big desk: books, a bell, an apple, pencils."""
    if tier == 1: [barrel(x + s * .62, y, 0, .32, .9, ('teal', 'rust')[s > 0]) for s in (-1, 1)]; box(x, y, .9, 2.0, .85, .08, mat('wood', .7, wear=.9), .02)
    else:
        m = mat('wood' if tier == 2 else '#b06a34', .4, wear=WEAR[tier] * .6, coat=.4); f = mat(mixc('wood', 'cream', .2) if tier == 2 else 'yellow', .45, coat=.3); box(x, y, .06, 1.9, .8, .88, m, .05); box(x, y - .02, .94, 2.05, .92, .08, mat('wood_dark', .35, coat=.4), .03)
        for s in (-1, 1): [box(x + s * .62, y - .41, zz, .46, .04, .32, f, .02) and ball(x + s * .62, y - .45, zz + .16, .04, 'brass') for zz in (.16, .54)]
    cyl(x + .75, y, 1.02, .1, .2, mat('mint', .3)); [pipe([(x + .75 + k * .02, y, 1.1), (x + .75 + k * .07, y, 1.42)], .018, c) for k, c in ((-1, 'red'), (0, 'yellow'), (1, 'blue'))]; ball(x - .75, y - .2, 1.13, .12, mat('red', .3, coat=.6)); cyl(x - .75, y - .2, 1.24, .014, .08, 'wood_dark')
    books(x - .32, x + .1, y + .1, 1.02, .34, seed=4, colors=('teal', 'red', 'navy'), lean=False); dome(x + .4, y - .28, 1.05, .1, mat('brass', .2, .7)); ball(x + .4, y - .28, 1.16, .02, 'brass')


def globe(x, tier, y=3.2, s=1.75):
    """The world, as it was, taller than whoever teaches it."""
    if tier == 1: crate(x, y, 0, 1.0); z = .95
    else: w = mat('wood_dark' if tier == 2 else 'brass', .35, coat=.4) if tier == 2 else mat('brass', .3, .5); z = 1.0; [pipe([(x + math.cos(a) * .5, y + math.sin(a) * .5, 0), (x + math.cos(a) * .16, y + math.sin(a) * .16, .8)], .06, w) for a in (.5, 2.6, 4.71)]; ring(x, y, .42, .33, .035, 'brass', axis='z'); cyl(x, y, .78, .24, .22, w)
    c = z + .5 * s; r = .4 * s; cyl(x, y, z, .05 * s, .14 * s, 'brass'); green = [lin(k) for k in ('#5f8f4a', '#8fb84e', '#d8c06a')]; blue = [lin(k) for k in (('#4f86a8', '#5f97b4', '#7fb0c4') if tier == 1 else ('#1f6fc0', '#2f8ad8', '#58b4ec'))]
    def col(p):             # some land, wherever these waves are above the water
        a, b, q = (p.x - x) / r * 2.2, (p.y - y) / r * 2.2, (p.z - c) / r * 2.2; n = math.sin(a * 1.7 + 1.1 * math.sin(q * 1.3 + .6)) + math.sin(q * 1.9 + a * .8 + 2.0) * .8 + math.sin(a * 3.7 - q * 2.9) * .32
        return lin('#f4f6f2') if abs(q) > 2.02 else lerp3(green, .5 + .4 * math.sin(a * 3 + q * 2)) if n > .42 else lerp3(blue, .45 + .3 * math.sin(q * 2))
    sheet(90, 60, lambda u, v: (x + math.cos(u * math.tau) * math.sin(v * math.pi) * r, y + math.sin(u * math.tau) * math.sin(v * math.pi) * r, c - math.cos(v * math.pi) * r), col, vmat(0, .28))
    o = ring(x, y, c, r * 1.12, .03 * s, 'brass'); o.rotation_euler.y = .4; ball(x + .19 * s, y, c + r * 1.08, .045 * s, 'brass')


# ------------------------------------------------------ the sun and its worlds ---
DOME = (26.7, 4.85, 1.38, 2.86)          # middle, half its width, its foot, its height
WORLDS = ((.26, 3.5, .13, '#d8905a'), (.42, .85, .18, '#f0c878'), (.60, 2.62, .24, '#3f9fe0'), (.60, -.35, .17, '#e05a38'), (.82, .42, .36, '#e8a868'), (.84, 3.42, .3, '#f2cf7a'), (.99, 2.72, .23, '#6fd0d8'))


def space(tier):
    """Painted on the wall in an arch, with the worlds hung in front of it. The sun is a lamp."""
    x, R, z0, h = DOME; y = DEPTH - .03; cz = 2.72; r = random.Random(12); at = lambda u, v, dy=0: (x + math.cos(math.pi * u) * R * v, y - dy, z0 + math.sin(math.pi * u) * h * v)
    if tier == 1:           # half painted, with what blue there was
        pal = [lin(c) for c in ('#33406e', '#3f4d7c', '#4d5a86')]
        def edge(u): return .74 + .12 * math.sin(u * 23) + .07 * math.sin(u * 61 + 1) + (.12 if .35 < u < .7 else 0)
        sheet(150, 8, lambda u, v: at(u, v * min(1, edge(u))), lambda p: lerp3(pal, .5 + .5 * math.sin(p.x * 3 + p.z * 5)), vmat(.05, .9)); pipe([at(k / 40, 1.0, .01) for k in range(41)], .02, mat('#e8e6da', .95), .02)
    else:
        pal = [lin(c) for c in (('#27357c', '#2a2f74', '#3a2f7e') if tier == 2 else ('#1f3fa0', '#2b2f8c', '#5a2f9c'))]; milk = lin('#8f86d8' if tier == 2 else '#c08af0')
        def col(p): d = (p.z - 1.7) - .32 * (p.x - x) + .25 * math.sin(p.x * 1.3); return lerp3(pal, .5 + (p.x - x) / R * .5).lerp(milk, (.32 if tier == 2 else .5) * math.exp(-d * d * 2.2) * (.75 + .25 * math.sin(p.x * 5 + p.z * 7)))
        sheet(120, 24, at, col, vmat(.16 if tier == 2 else .4, .8)); f = mat('yellow', .4, wear=.2, coat=.4) if tier == 2 else mat('brass', .3, .5); pipe([at(k / 60, 1.02, .08) for k in range(61)], .11 if tier == 2 else .13, f, .02); box(x, y - .08, z0 - .16, R * 2 + .4, .2, .2, f, .04)
        if tier == 3:
            for k in range(33): p = at((k + .5) / 33, 1.02, .22); ball(*p, .055, glow('#ffe2a0', 7))
    S = [(x + math.cos(a) * R * q, z0 + math.sin(a) * h * q) for a, q in ((r.uniform(.05, 3.09), r.uniform(.15, .95 if tier > 1 else .7) ** .7) for _ in range({1: 26, 2: 80, 3: 130}[tier]))]; balls([(a, y - .03, b, r.uniform(.012, .034)) for a, b in S], glow('#fff6d8', .9 if tier < 3 else 3, dark='#b8b8c8'), 8)
    for a, b in S[:6 if tier < 3 else 11]: star(a, y - .04, b, .1 if tier < 3 else .13, glow('#ffe48a', .8 if tier < 3 else 1.5, dark='#a8a078'), .01)
    orb = lambda q, a: (x + math.cos(a) * 4.25 * q, cz + math.sin(a) * 1.12 * q + math.cos(a) * .22 * q)      # paths are leaning ovals
    for q in sorted({w[0] for w in WORLDS}): pipe([(orb(q, k * math.tau / 64)[0], y - .05, orb(q, k * math.tau / 64)[1]) for k in range(65)], .012 if tier == 1 else .016, mat('#c8c4b0', .95) if tier == 1 else glow('#aeb8f0', .4, dark='#7078a8') if tier == 2 else mat('brass', .3, .5), .02)
    yy = 3.55; sr = {1: .36, 2: .52, 3: .6}[tier]
    if tier == 1: cyl(x, yy, cz + .1, .04, H - cz, 'rubber'); ball(x, yy, cz, .17, glow('#ffd58a', 9)); ring(x, yy, cz, sr * .75, .05, mat('copper', .4, .4, wear=.7)); [pipe([(x + math.cos(a) * sr * .8, yy, cz + math.sin(a) * sr * .8), (x + math.cos(a) * sr * 1.25, yy, cz + math.sin(a) * sr * 1.25)], .025, 'copper') for a in (k * math.tau / 10 for k in range(10))]
    else:
        n = 16; star(x, yy + .12, cz, sr * 1.75, glow('#ffae2e', .8, dark='#a87a3a'), .04, n, .72); star(x, yy + .1, cz, sr * 1.42, glow('#ffd04a', .9, dark='#b8903a'), .04, n, .78); ball(x, yy, cz, sr, glow('#ffcf45', 1.15, dark='#c89a40'))
    light(x, yy - .9, cz, {1: 26, 2: 40, 3: 55}[tier], '#ffdf9a', .7, 'POINT'); mark('lamp', x, yy, cz, sr, '#ffd36a')
    for q, a, s, c in WORLDS:
        px, pz = orb(q, a); s *= 1.0 if tier > 1 else .85; py = yy - .1; pipe([(px, py, H), (px, py, pz)], .008, 'cream'); m = mat(mixc(c, '#8a8478', .35), .8, wear=.7) if tier == 1 else mat(c, .3, coat=.6)
        if tier == 1: cyl(px, py, pz, s, .03, m, axis='y', bevel=.005)      # cut from card
        else:
            ball(px, py, pz, s, m)
            if c == '#e8a868': [ring(px, py, pz + k * s, s * math.sqrt(1 - k * k) * .985, .035 * (1.3 - abs(k)), mat(d, .4), axis='z') for k, d in ((-.5, '#c97a48'), (-.18, '#f6dcb0'), (.16, '#c97a48'), (.48, '#f6dcb0'))]
            if c == '#3f9fe0': balls([(px - .1, py - s * .8, pz + .08, .1), (px + .1, py - s * .82, pz - .06, .08), (px + .02, py - s * .72, pz + .17, .06)], mat('leaf', .6), 12)
        if c == '#f2cf7a': o = ring(px, py, pz, s * 1.65, .05 if tier > 1 else .03, mat('#fbe8c0', .4) if tier > 1 else mat('#a89a80', .8), axis='z'); o.rotation_euler = (.5, .22, 0)


# ------------------------------------------------------------ the book corner ---
def book_house(x, tier, w=4.0):
    """Shelves with a roof on, and a place to crawl into with a lamp and a cushion."""
    y = 3.75; d = .8; e = 2.55; top = 4.12; paint = mat({1: '#a87a4e', 2: '#f2ead8', 3: '#fff4dc'}[tier], .55, wear=WEAR[tier]); roof = mat({1: '#8f5a44', 2: '#d8432f', 3: '#e23c2c'}[tier], .55, wear=WEAR[tier], coat=.2 if tier > 1 else 0); cs = ('red', 'yellow', 'teal', 'blue', 'orange', 'pink', 'green')
    if tier == 1:           # crates on their sides, and a blanket for a roof
        for i, (px, pz) in enumerate(((-1.55, 0), (-1.55, .86), (-1.5, 1.72), (1.55, 0), (1.55, .86), (1.5, 1.72))):
            for a, b, ww, hh in ((0, 0, .86, .06), (0, .78, .86, .06), (-.4, 0, .06, .84), (.4, 0, .06, .84)): box(x + px + a, y, pz + b, ww, d, hh, 'wood', .015)
            box(x + px, y + .36, pz, .84, .05, .84, 'wood_dark', 0); i in (1, 5) or books(x + px - .34, x + px + (.3 if i % 2 else .1), y - .1, pz + .07, .52, seed=i + 2, colors=cs, thick=(.06, .11))
        ball(x + 1.45, y - .1, 1.14, .18, mat('red', .5)); cloth(x, y - .1, .02, 1.7, .9, mat('#7a8a94', .95), .1, .1)
        def fold(u, v): s = u * 2 - 1; return (x + s * 2.15, y - .5 + v * .8 - .05 * math.sin(u * 30), 2.62 + 1.25 * (1 - abs(s)) ** .85 - .12 * abs(math.sin(u * math.pi * 3)) * v)
        q = [lin('#a8604a'), lin('#c9a05a')]; o = sheet(84, 8, lambda u, v: fold(u, v) if v > .15 else (fold(u, .15)[0], fold(u, .15)[1] - .02, fold(u, .15)[2] - .34 * (1 - v / .15)), lambda p: q[int((p.x - x + 5) / .43) % 2], vmat(0, .95)); o.data.materials[0].use_backface_culling = False
    else:
        for s in (-1, 1): box(x + s * (w / 2 - .04), y, 0, .1, d, e, paint, .02); box(x + s * .92, y, 0, .1, d, e, paint, .02)
        box(x, y + .36, 0, w, .06, e, mat('teal' if tier == 2 else '#ffcf5a', .7), 0); r = random.Random(3)
        for k in range(4):
            z = .1 + k * .61
            for s in (-1, 1): a, b = sorted((x + s * .97, x + s * (w / 2 - .1))); box((a + b) / 2, y, z, b - a, d, .06, paint, .01); k < 4 and books(a + .04, b - r.uniform(.05, .3), y - .1, z + .06, .5, seed=k * 2 + s + 5, colors=cs, thick=(.06, .11))
        box(x, y, 1.85, 1.75, d, .07, paint, .01); books(x - .8, x + .76, y - .1, 1.92, .54, seed=21, colors=cs, thick=(.06, .11)); box(x, y, e, w + .1, d + .05, .09, paint, .02)
        # the gable, with a round window, and the roof
        slab([(x - w / 2, e + .08), (x + w / 2, e + .08), (x, top + .02)], y - .36, .72, mat('#ffcf5a' if tier == 3 else '#f0bf52', .6, wear=WEAR[tier]), .01); cyl(x, y - .38, 3.12, .36, .08, paint, axis='y'); cyl(x, y - .42, 3.12, .28, .06, glow('#ffe6a0', 1.6 if tier == 3 else .9, dark='#8a8a80'), axis='y'); box(x, y - .47, 2.84, .04, .03, .56, paint, 0); box(x, y - .47, 3.1, .56, .03, .04, paint, 0)
        for s in (-1, 1):
            a = Vector((x + s * (w / 2 + .3), e - .1)); b = Vector((x, top + .1)); n = 7; u = (b - a) / n; q = Vector((-u.y, u.x)).normalized() * (-s)
            for i in range(n): p0 = a + u * i; p1 = a + u * (i + 1.12); slab([p0 + q * .09, p1 + q * .0, p1 + q * .12, p0 + q * .2], y - .52, 1.02, roof if i % 2 == 0 else mat(mixc({2: '#d8432f', 3: '#e23c2c'}[tier], '#ff9a6a', .3), .55, coat=.2), .02)
        box(x + 1.15, y + .1, 3.3, .32, .36, .8, mat('#c98a5a', .7, wear=.3), .03)
        box(x, y - .02, 0, 1.72, .76, .34, mat('#d8432f' if tier == 2 else '#e23c2c', .8), .08); ball(x - .5, y - .1, .55, .26, mat('yellow', .9), sz=.8, sy=.6); ball(x + .45, y - .05, .55, .27, mat('sky', .9), sz=.8, sy=.6)
    light(x, y - .3, 1.55, 16 if tier > 1 else 9, '#ffbe6a', .3, 'POINT'); ball(x, y - .1, 1.68, .09, glow('#ffc46a', 9)); mark('lamp', x, y - .1, 1.68, .18, '#ffc46a')
    if tier == 3: balls([(x + s * (w / 2 + .32) * (1 - k / 8), y - .58, e - .16 + (top - e + .2) * k / 8, .06) for s in (-1, 1) for k in range(9)], glow('#ffd58a', 5)); balloon(x - 1.75, 2.9)


def balloon(x, y):
    """Tied to the corner of the roof."""
    for dx, z, c in ((-.25, 3.35, 'red'), (.12, 3.62, 'yellow'), (.42, 3.3, 'blue')): ball(x + dx, y, z, .24, mat(c, .2, coat=.8), sz=1.15); pipe([(x + dx, y, z - .27), (x + dx * .4, y + .1, z - .7), (x, y + .2, 2.5)], .008, 'white', .2)


def beanbag(x, c, y=1.5): ball(x, y, .3, .46, mat(c, .9, wear=.2), sz=.66, sy=.9); ball(x - .22, y + .1, .56, .28, mat(c, .9, wear=.2), sz=1.1, sy=1.2)


def low_shelf(x, tier, w, seed=0):
    """Books and toys at a height they can reach."""
    y = 3.82; m = mat({1: 'wood', 2: 'cream', 3: '#fff4dc'}[tier], .5, wear=WEAR[tier] * .6); cs = ('red', 'yellow', 'teal', 'blue', 'orange', 'pink', 'green')
    for z in (.06, .58): box(x, y, z, w, .62, .06, m, .02)
    box(x, y, 1.06, w + .1, .7, .08, m, .03); box(x, y + .28, .06, w, .04, 1.02, mat('teal', .7), 0); n = 4
    for i in range(n + 1): box(x - w / 2 + w * i / n, y, 0, .07, .62, 1.08, m, .02)
    for i in range(n):
        a = x - w / 2 + w * i / n + .06; b = a + w / n - .12
        if tier > 1 or i % 2: books(a, b - .1 * (i % 3), y - .05, .64, .38, seed=seed + i, colors=cs, thick=(.05, .09))
        if (i + seed) % 2: books(a, b - .2, y - .05, .12, .4, seed=seed + i + 9, colors=cs, thick=(.05, .09))
        else: box((a + b) / 2, y - .1, .12, b - a - .1, .45, .34, mat(BRIGHT[(i + seed) % 6], .6, wear=.3), .04); cyl((a + b) / 2, y - .34, .3, .05, .03, 'cream', axis='y')


def fishbowl(x, y, z):
    ball(x, y, z + .3, .34, glass('#bfe6ee', .3)); ball(x, y, z + .27, .3, glow('#58b8d0', .7, dark='#24506a'), sz=.85); ring(x, y, z + .6, .17, .02, 'white', axis='z')
    for dx, dz, s in ((-.08, .3, 1), (.1, .2, -1)): ball(x + dx, y - .3, z + dz, .06, mat('orange', .3), sx=1.4, sy=.4); slab([(x + dx + s * .06, z + dz), (x + dx + s * .14, z + dz + .06), (x + dx + s * .14, z + dz - .06)], y - .31, .02, 'orange', 0)
    mark('bubble', x, y - .3, z + .15, .25, 'sky')


def abacus(x, y, z, w=1.1, h=.85):
    f = mat('wood', .4, coat=.3); rnd = random.Random(8); beads = [[] for _ in range(4)]
    for s in (-1, 1): box(x + s * w / 2, y, z, .09, .16, h, f, .03); box(x + s * w / 2, y, z, .16, .4, .07, f, .02)
    box(x, y, z + h - .06, w + .1, .16, .09, f, .03)
    for j in range(4):
        q = z + .16 + j * (h - .26) / 4; cyl(x, y, q, .014, w, 'chrome', axis='x', bevel=0); k = rnd.randint(2, 5)
        balls([(x + (-w / 2 + .12 + i * .115 if i < k else w / 2 - .12 - (5 - i) * .115), y, q, .075) for i in range(6)], mat(BRIGHT[j], .3, coat=.5))


def letter_blocks(x, y, s=.36, word='ABC', cs=('red', 'amber', 'teal')):
    """Three wooden bricks, two down and one on top."""
    for i, (dx, dz, r) in enumerate(((-.54, 0, 5), (.54, 0, -7), (.04, 1, 3))):
        box(x + dx * s, y, dz * s, s * .98, s * .98, s * .98, mat(cs[i], .5, wear=.3), .035, r); box(x + dx * s, y - s * .49, dz * s + s * .14, s * .72, .02, s * .7, 'cream', .01, r); text(word[i], x + dx * s, y - s * .52, dz * s + s * .24, s * .68, cs[i], .012)


# ------------------------------------------------------------ on the walls ---
def giraffe(x, tier):
    """How tall are you now?"""
    y = DEPTH - .03; c = mat('#e8b83a' if tier > 1 else '#c9a860', .7, wear=WEAR[tier] * .5); slab([(x - .24, 1.5), (x + .22, 1.5), (x + .13, 3.3), (x - .09, 3.3)], y - .03, .03, c, .01); ball(x - .14, y - .03, 3.46, .22, c, sx=1.4, sy=.15, sz=.85); ball(x - .38, y - .04, 3.38, .13, 'cream', sx=1.2, sy=.2); ball(x - .14, y - .07, 3.53, .035, 'ink', sy=.4)
    for s in (-.06, .07): cyl(x + s, y - .03, 3.6, .02, .18, 'wood_dark'); ball(x + s, y - .03, 3.82, .045, 'wood_dark')
    for dx, z, q in ((-.09, 1.75, .09), (.09, 2.05, .08), (-.05, 2.35, .085), (.06, 2.65, .075), (-.02, 2.95, .07), (.05, 3.2, .05)): ball(x + dx, y - .035, z, q, mat('rust', .7), sy=.15, sz=1.2)
    many([(x + .42, y - .02, 1.5 + k * .2, .16 if k % 2 else .26, .02, .03, 0, 0) for k in range(10)], [mat('navy')], 0)


def papers(x0, x1, z, sag, first=0, y=3.9):
    """The children's drawings on a string."""
    n = max(2, round((x1 - x0) / .86)); f = lambda u: z - sag * (1 - (2 * u - 1) ** 2); pipe([(x0 + (x1 - x0) * i / 16, y, f(i / 16)) for i in range(17)], .012, 'cream', .01)
    for i in range(n):
        u = (i + .5) / n; x = x0 + (x1 - x0) * u; q = f(u); w, h = .64, .54; b = q - h; k = (i + first) % 6
        box(x, y - .02, b, w, .02, h, ('white', '#fbe3b0', '#cfe8f2')[i % 3], 0, tilt=(3, -2, 4, -4)[i % 4]); box(x, y - .04, q - .05, .05, .05, .1, 'red', .01); g = y - .045; b += .05
        if k == 0: slab([(x - .17, b + .06), (x + .17, b + .06), (x + .17, b + .24), (x - .17, b + .24)], g, .01, 'red', 0); slab([(x - .23, b + .24), (x + .23, b + .24), (x, b + .4)], g, .01, 'blue', 0)
        elif k == 1: ball(x, g, b + .22, .15, 'orange', sy=.08, sx=1.2, sz=.8); slab([(x + .12, b + .22), (x + .26, b + .34), (x + .26, b + .1)], g, .01, 'orange', 0); ball(x - .08, g - .01, b + .25, .025, 'ink', sy=.3)
        elif k == 2: star(x, g + .005, b + .22, .24, 'amber', .008, 8, .6); ball(x, g, b + .22, .12, 'yellow', sy=.08)
        elif k == 3: pipe([(x, g, b), (x, g, b + .2)], .02, 'green'); [ball(x + math.cos(a) * .09, g, b + .27 + math.sin(a) * .09, .06, 'pink', sy=.1) for a in (0, 1.26, 2.5, 3.77, 5.03)]; ball(x, g - .01, b + .27, .045, 'yellow', sy=.2)
        elif k == 4: ball(x, g, b + .13, .13, 'green', sy=.08); ball(x, g, b + .29, .09, 'green', sy=.1); [ball(x + s * .07, g, b + .37, .04, 'green', sy=.3) for s in (-1, 1)]
        else: slab([(x - .08, b + .06), (x + .08, b + .06), (x + .08, b + .28), (x, b + .42), (x - .08, b + .28)], g, .01, 'teal', 0); slab([(x - .08, b + .16), (x - .19, b), (x - .08, b + .06)], g, .01, 'red', 0); slab([(x + .08, b + .16), (x + .08, b + .06), (x + .19, b)], g, .01, 'red', 0)


def clock(x, z, r=.34):
    y = DEPTH; cyl(x, y - .05, z, r, .1, mat('red', .35, coat=.4), axis='y'); cyl(x, y - .11, z, r * .82, .03, 'white', axis='y')
    pipe([(x, y - .14, z), (x + r * .3, y - .14, z + r * .35)], .022, 'ink'); pipe([(x, y - .14, z), (x - r * .05, y - .14, z + r * .62)], .018, 'ink')


def coats(x0, x1, tier, z=2.05):
    """Raincoats and bags on low pegs."""
    y = DEPTH - .1; box((x0 + x1) / 2, y + .03, z, x1 - x0, .06, .16, mat('white' if tier > 1 else 'wood', .5, wear=WEAR[tier] * .5), .02); n = round((x1 - x0) / .42)
    for i in range(n):
        x = x0 + (x1 - x0) * (i + .5) / n; ball(x, y - .06, z + .08, .035, 'brass')
        if tier == 1 and i % 3 == 1: continue
        c = mat(('yellow', 'red', 'teal', 'orange')[i % 4], .5, wear=.2, coat=.4); slab([(x - .19, z - .82), (x + .19, z - .82), (x + .15, z - .12), (x + .06, z + .04), (x - .06, z + .04), (x - .15, z - .12)], y - .14, .14, c, .05)


def globe_lamp(x, y=1.8, drop=.62, r=.27, power=62):
    """A white ball on a rod."""
    z = H - drop; cyl(x, y, z + r * .8, .03, H - z - r * .8, 'brass'); cyl(x, y, z + r * .8, .12, .08, 'brass'); cyl(x, y, H - .06, .15, .06, 'brass'); ball(x, y, z, r, glow('#fff1d2', 3.0)); light(x, y, z - r - .05, power, '#ffedc8', .7); mark('lamp', x, y, z, r, '#fff1d2')


def plane(x, y, z, s, c, d=1):
    """Folded from paper, on a thread."""
    m = mat(c, .8); pipe([(x, y, H), (x, y, z)], .006, 'cream')
    skin([Vector((x + a * s * d, y + b * s, z + q * s)) for a, b, q in ((.9, 0, .1), (-.6, -.3, .55), (-.62, -.05, .16), (-.6, 0, -.28), (-.62, .05, .16), (-.6, .3, .75))], [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 5)], [lin(c) * k for k in (1, 1, .9, .6, .9, .95)], vmat(.1, .85))


def walls(W, tier):
    """Sky, all round the room. Only as far as they could reach, to begin with."""
    y = DEPTH - .02
    if tier == 1:
        f = lambda x: 2.75 + .35 * math.sin(x * .8) + .18 * math.sin(x * 2.7 + 1) + .1 * math.sin(x * 7.1); sheet(300, 6, lambda u, v: (u * W, y, 1.3 + v * (f(round(u * W / .3) * .3) - 1.3)), lambda p: lin('#8cc0d2') * (1 + .05 * math.sin(p.x * 4)), vmat(.04, .9)); return
    a, b = (lin('#a8dcf0'), lin('#5fbce6')) if tier == 2 else (lin('#a2e2fb'), lin('#3fb0f0')); m = vmat(.1 if tier == 2 else .22, .85); col = lambda p: a.lerp(b, (p.z - 1.4) / 3)
    sheet(2, 12, lambda u, v: (u * W, y, 1.46 + v * (H - 1.46)), col, m); [sheet(2, 12, lambda u, v: (x, u * DEPTH, 1.46 + v * (H - 1.46)), col, m) for x in (.015, W - .015)]
    for x, z, s in ((1.0, 3.2, .55), (14.9, 3.35, .8), (18.9, 2.6, .95), (20.7, 3.5, .6), (37.2, 3.35, .6)): cloud(x, z, s * (1 if tier == 2 else 1.12), y=y - .02)


def build(bays, tier):
    look = dict(wall={1: '#a9aaa2', 2: '#8fd4ee', 3: '#6ccbf5'}[tier], dado={1: '#c4a45e', 2: '#f2bf3e', 3: '#ffc62e'}[tier], trim={1: '#8a7a66', 2: '#f4ead2', 3: '#fff4dc'}[tier], floor={1: '#a08058', 2: '#cfa36c', 3: '#dcae70'}[tier], plan='boards', ceil={1: '#a8a698', 2: '#dfe6e0', 3: '#eef6f4'}[tier], fill='#fff0d4')
    W, _ = shell(bays, look, tier, panels=False, beams=False); walls(W, tier)
    if tier == 3: best(W, ('#fff2d6', '#f0b23a'))
    # left: the lesson
    x = 7.45; board(x, 9.7, tier, ['abc', 'sun', 'house', 'tree', 'rocket', 'sum']); teacher(8.9, tier); coats(.35, 2.2, tier); giraffe(13.45, tier); globe(15.75, tier)
    if tier == 2: alphabet(x - 4.85, x + 4.85)      # the cornice is there at the last
    for i, (px, f) in enumerate(((4.5, 0), (6.3, 0), (11.9, 1), (13.7, 1))): desk(px, ('#d8432f', '#2f7fc0', '#3f9a5a', '#e8862e')[i], f, i % 3, tier); spot(px, 'sit', 1.2, flip=bool(f))
    # right: space, then books
    space(tier); low_shelf(24.55, tier, 3.4, 1); low_shelf(28.85, tier, 3.4, 2); fishbowl(28.0, 3.75, 1.14); abacus(24.0, 3.75, 1.14)
    for i, (px, f) in enumerate(((24.95, 0), (28.0, 1))): desk(px, ('#e8862e', '#d8432f')[i], f, 1 + i, tier); spot(px, 'sit', 1.2, flip=bool(f))
    book_house(34.6, tier); rug(33.0, 1.7, 2.4, ('blue', 'cream', 'red', 'amber'), sy=.42, wear=WEAR[tier]); beanbag(31.0, 'red' if tier > 1 else '#a8604a'); spot(31.05, 'sit', 1.25)
    if tier > 1: papers(14.5, 17.5, 4.22, .14); papers(18.5, 21.5, 4.22, .14, 3); clock(31.75, 3.3)
    else: papers(16.4, 20.6, 3.8, .35)
    # light
    if tier == 1:
        for px in (3.6, 8.8, 14.2, 20.0, 32.4): bell_lamp(px, 1.9, .5, power=62, shade='steel', r=.3)
    else: [globe_lamp(px) for px in ((1.5, 18.0, 32.2, 37.0) if tier == 2 else (1.5, 18.0, 31.9, 37.2))]
    if tier == 3:
        for px, z, s, c, d in ((3.6, 3.25, .5, '#ffffff', 1), (12.9, 3.75, .55, '#ffd34a', -1), (17.2, 2.95, .6, '#ff8a6a', 1), (20.6, 2.75, .55, '#ffffff', -1)): plane(px, 2.4, z, s, c, d)
        for px, s in ((3.0, 1.5), (22.4, 1.25), (37.4, 2.0)): potplant(px, 3.7, 0, s, 'red', seed=round(px))
    for b in range(bays): light(b * BAY + 3.2, 1.2, H - .25, {1: 52, 2: 62, 3: 74}[tier], '#fff0d8', 2.8, size_y=.8)
    front(letter_blocks, .75, .32, .3); front(crate, W - .6, .3, 0, .42)
    # the teachers, then whoever is not at a desk
    for px, a, f in ((8.1, 'talk', 1), (29.55, 'read', 0), (15.3, 'tend', 0), (21.6, 'talk', 0), (9.65, 'talk', 0), (35.9, 'carry', 1), (1.3, 'carry', 0), (26.48, 'work', 0))[:{1: 4, 2: 6, 3: 8}[tier]]: post(px, a, 2.1 if px == 26.48 else .75, flip=bool(f))
    spot(2.9, 'idle', .7); spot(16.95, 'read', .8, flip=True); spot(23.3, 'talk', .75, flip=True); spot(32.6, 'read', .7); spot(34.2, 'talk', .8, flip=True)
