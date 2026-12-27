"""storage_depot: racking to the ceiling, full of everything, and a hand truck to fetch it with."""
from props import *

THEME = dict(THEMES['storage'], wall='#a7a2bd', dado='#5c5677', trim='#322c42', floor='#8b8178', plan='slab', ceil='#5b5564')
WEAR = {1: .9, 2: .5, 3: .25}


def soft(o, k=.12):
    """Let a pad go rounder than a mattress."""
    for e in o.data.attributes['crease_edge'].data: e.value = k
    return o


def objs(): return bpy.context.scene.collection.objects[:]


def stamp(x, y, z, kind, s=.1, m='ink'):
    """A stencil: this way up, a drop, a flame, a cross, a ring."""
    if kind == 0:
        for d in (-1, 1): slab([(x + d * s * .6 - s * .16, z - s), (x + d * s * .6 + s * .16, z - s), (x + d * s * .6 + s * .16, z + s * .2), (x + d * s * .6 + s * .45, z + s * .2), (x + d * s * .6, z + s), (x + d * s * .6 - s * .45, z + s * .2), (x + d * s * .6 - s * .16, z + s * .2)], y, .015, m, 0)
    elif kind == 1: cyl(x, y, z - s * .25, s * .6, .02, m, axis='y', bevel=0, seg=20); slab([(x - s * .52, z), (x + s * .52, z), (x, z + s)], y - .008, .015, m, 0)
    elif kind == 2: box(x, y, z - s, s * .55, .02, s * 2, m, 0); box(x, y, z - s * .28, s * 2, .02, s * .55, m, 0)
    elif kind == 3: ring(x, y, z, s * .8, s * .18, m)
    else: slab([(x + s * .3, z + s), (x - s * .6, z - s * .15), (x - s * .02, z - s * .1), (x - s * .3, z - s), (x + s * .6, z + s * .2), (x + s * .02, z + s * .15)], y, .015, m, 0)


# --- things to keep. Each takes the left edge, the shelf and the room above it, and gives back its width
def i_crate(x, y, z, g, r):
    s = min(g, r.uniform(.6, .72)); m = r.choice(['wood', 'wood', '#c08a4e', '#8f5a34']); cx = x + s / 2; box(cx, y, z, s, .62, s, mat(m, .65, wear=.6), .03)
    for dz in (.0, s - .1): box(cx, y, z + dz, s + .03, .65, .1, mat('wood_dark', .7, wear=.4), .02)
    stamp(cx, y - .33, z + s * .5, r.randrange(5), .13, r.choice(['ink', 'ink', 'red'])); return s


def i_carton(x, y, z, g, r):
    s = r.uniform(.55, .75); h = min(g, r.uniform(.4, .55)); c = r.choice(['#c99c62', '#b98a52', '#d8b27a']); box(x + s / 2, y, z, s, .6, h, mat(c, .85, wear=.5), .03); box(x + s / 2, y - .31, z + h * .74, s + .005, .01, .07, 'cream', 0); stamp(x + s * .3, y - .31, z + h * .36, r.randrange(4), .08)
    if g - h > .34: q = s * .7; box(x + s * .5, y, z + h, q, .5, min(.32, g - h), mat(r.choice(['teal', '#c99c62', 'red', 'steel_blue']), .7, wear=.4), .03, r.uniform(-5, 5)); box(x + s * .5, y - .26, z + h + .1, q * .5, .02, .12, 'paper', 0)
    return s


def i_drums(x, y, z, g, r):
    c = r.choice([('red', 'cream'), ('teal', 'amber'), ('amber', 'ink'), ('blue', 'cream')]); h = min(.74, g)
    for k in range(2): cx = x + .25 + k * .5; cyl(cx, y, z, .23, h, mat(c[0], .4, wear=.45, coat=.3), bevel=.04); [cyl(cx, y, z + h * q, .245, .05, mat(c[0], .4, wear=.45), bevel=.02) for q in (.3, .66)]; box(cx, y - .235, z + h * .38, .2, .03, .18, mat(c[1], .6), .01)
    return 1.0


def i_sacks(x, y, z, g, r):
    c = r.choice([('#cfb485', 'red'), ('#e2d3b0', 'teal'), ('#b9975f', 'ink')])
    for k in range(min(3, int(g / .22))): soft(cloth(x + .42 + r.uniform(-.03, .03), y, z + k * .2, .95, .72, mat(c[0], .95, wear=.5), .16, .16, r.uniform(-5, 5)), .12); box(x + .42, y - .35, z + k * .2 + .11, .34, .05, .06, c[1], .01)
    return .85


def i_tins(x, y, z, g, r):
    c = r.choice(['red', 'teal', 'amber', 'olive', 'blue']); n = 3
    for row in range(3 if g > .72 else 2):
        for k in range(n - row): cx = x + .13 + row * .125 + k * .25; cyl(cx, y - .12, z + row * .25, .115, .24, mat('steel', .3, .5), bevel=.01, seg=24); cyl(cx, y - .12, z + row * .25 + .05, .119, .14, mat(c, .5), bevel=0, seg=24)
    return .8


def i_jars(x, y, z, g, r):
    box(x + .44, y + .12, z, .86, .26, .22, 'wood_dark', .02)
    for row in range(2):
        for k in range(4): cx = x + .11 + k * .22; c = r.choice(['amber', 'orange', 'red', '#8a9a3a', 'amber']); yy, zz = (y - .16, z) if row == 0 else (y + .12, z + .22); cyl(cx, yy, zz, .088, .24, liquid(c, .28), bevel=.02, seg=20); cyl(cx, yy, zz + .24, .078, .05, mat(r.choice(['cream', 'red', 'brass']), .4), bevel=.01, seg=20)
    return .9


def i_rolls(x, y, z, g, r):
    for k, (dx, dz) in enumerate(((0, 0), (.34, 0), (.17, .29))): c = r.choice(['plum', 'teal', 'orange', 'cream', 'blue']); cyl(x + .17 + dx, y, z + .165 + dz, .165, .62, mat(c, .95), axis='y', bevel=.04, seg=28); ring(x + .17 + dx, y - .315, z + .165 + dz, .09, .014, mat(mixc(c, '#2b1a24', .4), .9)); 
    return .7


def i_cases(x, y, z, g, r):
    h = 0
    for k, c in enumerate(r.sample(['#8a4a30', 'teal', '#b5803f', 'plum'], 3)):
        q = [.26, .22, .2][k]
        if h + q > g: break
        w = .85 - k * .1; box(x + .43, y, z + h, w, .55, q - .01, mat(c, .5, wear=.4, coat=.2), .05); [box(x + .43 + s * w * .3, y - .28, z + h, .05, .02, q - .01, 'brass', 0) for s in (-1, 1)]; box(x + .43, y - .3, z + h + q * .45, .16, .04, .04, 'wood_dark', .01); h += q
    return .88


def i_toolbox(x, y, z, g, r):
    c = r.choice(['red', 'blue', 'yellow']); box(x + .34, y, z, .66, .36, .26, mat(c, .35, wear=.4, coat=.4), .03); box(x + .34, y, z + .24, .68, .38, .07, mat(mixc(c, '#ffffff', .15), .35, coat=.4), .02); pipe([(x + .16, y, z + .3), (x + .16, y, z + .43), (x + .52, y, z + .43), (x + .52, y, z + .3)], .025, 'chrome', bend=.06); [box(x + .34 + s * .2, y - .2, z + .2, .07, .03, .09, 'chrome', .01) for s in (-1, 1)]; return .7


def i_coil(x, y, z, g, r):
    c = r.choice(['#d8b070', 'orange', 'rubber', 'teal'])
    for k in range(3): ring(x + .3, y - .12, z + .07 + k * .12, .24 - k * .01, .065, mat(c, .8), axis='z')
    return .62


def i_basket(x, y, z, g, r):
    c = r.choice([('red', 'leaf'), ('orange', 'amber'), ('#c9a06a', '#b98a52')]); cyl(x + .32, y, z, .25, .26, mat('#b98448', .8, wear=.5), r2=.31, bevel=.02); [ring(x + .32, y, z + q, .26 + q * .2, .02, mat('wood_dark', .8), axis='z') for q in (.06, .24)]
    for k in range(7): a = k * 1.05; ball(x + .32 + (math.cos(a) * .17 if k else 0), y + (math.sin(a) * .15 if k else 0), z + (.3 if k else .4), .1, mat(c[k % 2 if k % 3 == 0 else 0], .35, coat=.4))
    return .66


def i_bottles(x, y, z, g, r):
    c = r.choice(['mint', 'orange', 'blue']); h = min(.55, g - .2)
    for k in range(3): cx = x + .15 + k * .29; cyl(cx, y, z, .13, h, mat(c, .3, wear=.3, coat=.5), bevel=.03, seg=24); dome(cx, y, z + h, .13, mat(c, .3, coat=.5), .8); cyl(cx, y, z + h + .1, .035, .1, 'brass', seg=16)
    return .9


ITEMS = [i_crate, i_carton, i_drums, i_sacks, i_tins, i_jars, i_rolls, i_cases, i_toolbox, i_coil, i_basket, i_bottles]
WIDE = {i_crate: .66, i_drums: 1.0, i_jars: .9, i_sacks: .85, i_tins: .8, i_cases: .88, i_bottles: .9, i_rolls: .7, i_toolbox: .7, i_coil: .6, i_basket: .64}
FILL = [i_basket, i_coil, i_rolls]
ORDER = [0, 4, 3, 7, 1, 5, 2, 10, 6, 0, 8, 3, 11, 1, 9, 4]


def racking(x, w, tier, seed=1, levels=4, h=3.72, y=3.55, head=None):
    """The hero: steel uprights, plank shelves, not an inch wasted."""
    f = mat('#e07a2c', .4, .1, wear=WEAR[tier], coat=.25); r = random.Random(seed); n = max(1, round(w / 2.4)); q = w / n; step = (h - .12) / levels; k = seed * 5
    for i in range(n + 1):
        px = x - w / 2 + i * q
        for yy in (y - .4, y + .42): box(px, yy, 0, .13, .13, h + .12, f, .03)
        for j in range(3): pipe([(px, y - .4, .4 + j * 1.1), (px, y + .42, 1.0 + j * 1.1)], .025, f)
    for l in range(levels):
        z = .1 + l * step; box(x, y, z, w - .06, .8, .07, mat('wood', .6, wear=.7), .015); box(x, y - .42, z - .04, w, .07, .15, f, .02)
        for i in range(n):
            x0, end = x - w / 2 + i * q + .11, x - w / 2 + (i + 1) * q - .09; g = step - .22 if l < levels - 1 else H - z - .5; px = x0; groups = []
            while px < end - .6:
                it = ITEMS[ORDER[k % len(ORDER)]]; k += 1; room = end - px
                if tier == 1 and k % 13 == 5: px += .4; continue
                if l == levels - 1 and it is i_drums: it = i_sacks
                if WIDE.get(it, .75) > room: it = next((c for c in FILL[k % 2:] + FILL if WIDE.get(c, .75) <= room), None)
                if not it: break
                was = len(objs()); wide = it(px, y - .02, z + .07, g, r); groups.append(objs()[was:]); px += wide + .05
            for m, made in enumerate(groups):          # share out what is left over
                for ob in made: ob.location.x += max(0, end - px) * (m + .5) / len(groups)
            if tier == 3 and l: cyl(x - w / 2 + (i + .5) * q, y - .38, z - .06, .035, q - .5, glow('#ffdf9a', 5), axis='x'); light(x - w / 2 + (i + .5) * q, y - .45, z - .1, 5, '#ffdf9a', q - .5, size_y=.1)
    light(x, y - 1.7, 4.05, 13 * w, '#ffdcae', w * .8, size_y=.4, aim=(x, y, 1.5))
    if head: box(x, y - .46, h - .02, min(w * .55, 2.2), .08, .44, mat('#3a3050', .5, wear=.4), .04); text(head, x, y - .52, h + .07, .34, 'cream', .015)


def hand_truck(x, y, load=2, m='#2f8f86'):
    """Tipped back on its wheels with a load strapped on."""
    f = mat(m, .35, wear=.5, coat=.4)
    for s in (-1, 1): pipe([(x + s * .3, y + .28, .12), (x + s * .3, y + .42, 1.75), (x + s * .3, y + .62, 1.95)], .045, f, bend=.15); cyl(x + s * .42, y + .3, .22, .22, .12, 'rubber', axis='x', bevel=.04); cyl(x + s * .49, y + .3, .22, .1, .04, 'amber', axis='x'); cyl(x + s * .3, y + .68, 2.0, .055, .2, 'red', axis='y')
    for z in (.5, .9, 1.35): cyl(x, y + .36, z, .03, .6, f, axis='x')
    box(x, y, .04, .8, .5, .05, 'steel_dark', .02); z = .09
    for k in range(load): s = .66 - k * .12; box(x, y, z, s, .55, s * .85, mat(['wood', '#c99c62', 'teal'][k], .65, wear=.6), .03); stamp(x, y - .285, z + s * .43, [0, 3, 2][k], .13); z += s * .85
    box(x, y - .29, .6, .74, .03, .06, 'red', .01)


def drums(x, tier, rows=3, y=3.35, r=.47):
    """Big drums on their sides, painted lids to the glass."""
    cs = [('teal', 'cream'), ('#c8402f', 'amber'), ('amber', 'ink'), ('blue', 'cream'), ('#5fa04a', 'yellow'), ('#c8402f', 'cream')]; k = 0
    for q in range(rows):
        for i in range(rows - q):
            cx = x + (i - (rows - q - 1) / 2) * r * 2.04; z = r + .1 + q * r * 1.78; c, d = cs[k % 6]; m = mat(c, .38, wear=WEAR[tier] * .7, coat=.35)
            cyl(cx, y, z, r, 1.3, m, axis='y', bevel=.05); ring(cx, y - .65, z, r - .03, .045, m); cyl(cx, y - .655, z, r * .84, .02, mat(mixc(c, '#ffffff', .1), .4, wear=WEAR[tier] * .5), axis='y', bevel=0); cyl(cx + r * .45, y - .68, z + r * .35, .06, .06, 'brass', axis='y'); stamp(cx - .02, y - .68, z - .03, [1, 4, 3, 1, 2, 4][k], .17, d); k += 1
    for s in (-1, 1): slab([(x + s * r * rows * 1.02, .0), (x + s * (r * rows * 1.02 + .4), .0), (x + s * r * rows * 1.02, .42)][::s], y - .6, 1.2, 'wood_dark', .02)
    box(x, y, 0, r * rows * 2.1, 1.2, .1, mat('wood', .6, wear=.6), .02)


def sack_pile(x, y=3.2, n=4, c='#d8c193'):
    rnd = random.Random(4); z = 0
    for q in range(n):
        for i in range(max(1, 2 - q // 2)): soft(cloth(x + (i - (max(1, 2 - q // 2) - 1) / 2) * .95 + rnd.uniform(-.05, .05), y, z, 1.08, .8, mat(rnd.choice([c, '#c9ab74', '#e6d6b2']), .95, wear=.5), .2, .2, rnd.uniform(-6, 6)), .12)
        z += .27
    return z


def scale(x, y=3.1):
    """A platform scale with a big face."""
    m = mat('#c8402f', .35, wear=.4, coat=.4); box(x, y - .1, 0, 1.0, .8, .16, m, .05); box(x, y - .1, .15, .85, .66, .04, 'steel', .02); box(x, y + .28, .1, .22, .18, 1.75, m, .05); cyl(x, y + .2, 2.2, .5, .22, m, axis='y', bevel=.05); cyl(x, y + .08, 2.2, .42, .03, glow('#fff1cf', .7), axis='y')
    for k in range(9): a = (k - 4) * .5; pipe([(x + math.sin(a) * .32, y + .05, 2.2 + math.cos(a) * .32), (x + math.sin(a) * .38, y + .05, 2.2 + math.cos(a) * .38)], .012, 'ink')
    pipe([(x, y + .04, 2.2), (x + .2, y + .04, 2.45)], .025, 'red'); soft(cloth(x, y - .15, .19, .8, .6, mat('#d8c193', .95, wear=.5), .24, .24), .12)


def ladder(x, y=2.72, h=3.5):
    """It runs on a rail along the racking."""
    m = mat('#d9a052', .45, wear=.4, coat=.3)
    for s in (-1, 1): pipe([(x + s * .26, y - .35, .12), (x + s * .24, y, h)], .05, m); cyl(x + s * .26, y - .35, .12, .12, .07, 'rubber', axis='x')
    for k in range(9): t = (k + .7) / 9.5; cyl(x, y - .35 + .35 * t, .12 + (h - .12) * t, .035, .5, m, axis='x', seg=14)


def cat(x, y, z, m='#4a4450'):
    """Asleep, on guard against mice."""
    f = mat(m, .85); ball(x, y, z + .16, .32, f, sx=1.15, sy=.8, sz=.58); ball(x - .24, y - .16, z + .16, .17, f, sz=.88); ball(x - .27, y - .29, z + .12, .07, mat('cream', .85), sy=.6)
    for s in (-1, 1): cyl(x - .24 + s * .095, y - .15, z + .27, .058, .13, f, r2=.012, bevel=0)
    pipe([(x + .32, y, z + .09), (x + .22, y - .28, z + .08), (x - .08, y - .32, z + .08)], .058, f); ball(x - .1, y - .32, z + .08, .064, mat('cream', .85))


def hoist(x, y=2.9):
    """A chain hoist with a net of something heavy."""
    a = mat('amber', .4, wear=.4); box(x, y, 4.0, 2.6, .14, .2, a, .03); box(x, y, 3.96, 2.6, .3, .05, a, .02); box(x, y, 3.68, .46, .36, .28, mat('#2f8f86', .4, wear=.3, coat=.3), .06); cyl(x, y, 3.3, .025, .4, 'steel'); ring(x, y, 3.24, .08, .03, 'steel')
    box(x, y, 2.45, .72, .6, .55, mat('wood', .65, wear=.6), .03); [box(x, y, 2.45 + q, .75, .63, .09, 'wood_dark', .02) for q in (0, .46)]; stamp(x, y - .33, 2.73, 0, .13)
    for s in (-1, 1): pipe([(x + s * .4, y, 2.44), (x + s * .4, y, 3.02), (x, y, 3.22)], .025, 'red', bend=.05)


def rule(x, z=2.78, y=DEPTH - .06):
    box(x, y, z, 1.7, .08, .78, 'wood_dark', .03); text('FIRST IN\nFIRST OUT', x, y - .07, z + .43, .26, 'cream', .01)


def ledger(x, z=2.45):
    """Three clipboards that between them know where everything is."""
    y = DEPTH - .08; box(x, y, z + .82, 1.75, .08, .12, 'wood_dark', .02)
    for k in range(3):
        cx = x + (k - 1) * .56; a = (k - 1) * 3; box(cx, y - .05, z, .46, .03, .72, mat(['#a8703f', 'teal', '#a8703f'][k], .6), .02, tilt=a); box(cx, y - .075, z + .04, .38, .015, .56, mat('paper', .8), 0, tilt=a); box(cx, y - .09, z + .62, .18, .03, .08, 'brass', .01)
        for q in range(4): box(cx + .03, y - .09, z + .12 + q * .11, .22, .01, .022, '#7a6a60', 0, tilt=a); box(cx - .13, y - .09, z + .11 + q * .11, .05, .01, .05, 'red' if q > k else 'green', 0, tilt=a)


def seat(x, y=.95):
    """A box somebody always sits on."""
    box(x, y, 0, .75, .6, .47, mat('wood', .65, wear=.6), .03); box(x, y, .0, .78, .63, .09, 'wood_dark', .02); box(x, y, .4, .78, .63, .09, 'wood_dark', .02); stamp(x, y - .32, .25, 0, .1)


def build(bays, tier):
    W, t = shell(bays, THEME, tier, panels=True)
    plan = {1: ['small'], 2: ['rack', 'floor'], 3: ['rack', 'drums', 'rack2'], 4: ['rack', 'drums', 'floor', 'rack2']}[bays]
    pipe([(0, DEPTH - .15, 4.2), (W, DEPTH - .15, 4.2)], .07, mat('teal', .35, .3, wear=.4))
    if tier == 1: mark('drip', W * .72, DEPTH - .15, 4.1, .2)
    for b, what in enumerate(plan):
        o = b * BAY
        if what == 'small':
            racking(2.75, 3.7, tier, 1, head='STORES'); hand_truck(5.05, 2.75, 2)
            post(1.4, 'idle'); post(3.2, 'talk'); post(4.9, 'carry', flip=True)
        elif what == 'rack':
            racking(o + 3.3, 4.9, tier, 1, head='STORES'); front(i_basket, o + .65, .3, 0, .6, random.Random(3)) if bays > 1 else None
            post(o + 1.4, 'idle'); post(o + 3.2, 'carry'); post(o + 4.9, 'talk', flip=True)
        elif what == 'rack2':
            racking(o + 3.1, 4.9, tier, 2); ladder(o + 4.35); seat(o + 3.2)
            post(o + 1.45, 'talk'); post(o + 3.2, 'sit', y=.95, flip=True); post(o + 4.95, 'tend', flip=True)
        elif what == 'drums':
            drums(o + 2.35, tier); z = sack_pile(o + 4.95, 3.3, 5); cat(o + 4.95, 3.25, z) if tier > 1 else None; hoist(o + 4.35, 3.1) if tier > 1 else None
            if tier == 1: rule(o + 4.95)
            post(o + 1.45, 'idle'); post(o + 3.2, 'read'); post(o + 4.9, 'carry', flip=True)
        else:
            z = sack_pile(o + 1.2, 3.3, 4); cat(o + 1.2, 3.25, z) if bays == 2 and tier > 1 else i_toolbox(o + .85, 3.2, z, 1, random.Random(1))
            if bays == 2 and tier > 1: hoist(o + 1.25, 3.1)
            else: rule(o + 1.25) if bays == 2 else ledger(o + 1.3)
            racking(o + 3.7, 2.5, tier, 3); hand_truck(o + 5.2, 2.7, 3)
            post(o + 1.45, 'talk'); post(o + 3.2, 'idle', flip=True); post(o + 4.95, 'carry', flip=True)
        bell_lamp(o + (1.15 if what != 'floor' else 2.7), 2.0, .6, color='#ffd394', power=58, shade='#c8402f', r=.36); bell_lamp(o + 5.25, 2.0, .6, color='#ffd394', power=58, shade='#c8402f', r=.36)
