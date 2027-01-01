"""laboratory: a great ring that hums, a microscope taller than its keeper, and a telescope aimed up a pipe at the stars."""
from rooms.things import *

THEME = {1: dict(THEMES['security'], wall='#a3a9a6', dado='#667a7c', trim='#46565a', floor='#8f9592', plan='slabs', ceil='#6f7a7a', fill='#fff2e0'),
         2: dict(THEMES['security'], wall='#dfeaec', dado='#2b9ab6', trim='#1f5a6e', floor='#b4c6cc', plan='tiles', ceil='#8fa6ae', fill='#fbfaf2'),
         3: dict(THEMES['security'], wall='#eef6f5', dado='#19a4c2', trim='#17586e', floor='#cfe0e3', plan='tiles', ceil='#9db8c0', fill='#fffaf0')}
CYAN = '#5fe0f5'


def white(tier):
    return mat({1: '#c6c6bc', 2: '#eef1ec', 3: '#f8f9f4'}[tier], .3, wear={1: .75, 2: .25, 3: .08}[tier], coat=.4)


def blue(tier):
    return mat({1: '#5a8088', 2: '#1f94b4', 3: '#16a2c4'}[tier], .35, wear={1: .7, 2: .3, 3: .12}[tier], coat=.4)


def metal(tier):
    return mat('steel' if tier < 3 else 'brass', .3, .55, wear=.3 if tier == 1 else .1)


def desk(x, y, w, d, h, tier):
    box(x, y, .1, w, d, h - .18, white(tier), .05); box(x, y + .05, 0, w - .1, d - .1, .1, 'ink', 0); box(x, y - .03, h - .08, w + .08, d + .1, .09, blue(tier), .03); n = max(1, round(w / .8))
    for i in range(n):
        px = x - w / 2 + w * (i + .5) / n; box(px, y - d / 2 - .02, .2, w / n - .1, .04, h - .42, mat('#dfe9ec', .35, wear=.4 if tier == 1 else .1), .02); box(px, y - d / 2 - .055, h - .36, .22, .03, .04, metal(tier), .01)


def big_scope(x, tier, y=3.1):
    """The microscope. It takes a step to reach the eyepiece."""
    w, b, m = white(tier), blue(tier), metal(tier)
    box(x, y, 0, 1.9, 1.5, .3, b, .1); box(x, y, .28, 1.7, 1.3, .16, w, .07)
    # the arm: a fat curve up the back
    slab([(x + .34, .4), (x + .92, .4), (x + 1.0, 1.2), (x + .98, 2.1), (x + .72, 2.75), (x + .2, 2.98), (x - .05, 2.86), (x - .05, 2.42), (x + .3, 2.3), (x + .5, 1.95), (x + .5, 1.2)], y - .22, .56, w, .1)
    for z in (1.0, 1.42): cyl(x + .74, y - .32, z, .24 if z < 1.2 else .16, .24, m, axis='y', bevel=.05)
    cyl(x + .74, y - .45, 1.0, .1, .06, b, axis='y')
    # stage, sample, lamp under it
    box(x - .16, y - .05, 1.12, 1.15, .95, .1, 'ink', .04); box(x - .2, y - .1, 1.22, .66, .4, .03, glass('#dff4ff', .5), .01); ball(x - .2, y - .1, 1.27, .1, liquid('#7fe05a', 1.6), sx=1.5, sz=.45)
    cyl(x - .2, y - .1, .44, .3, .2, m); cyl(x - .2, y - .1, .62, .22, .08, glow('#fff3c8', 10)); cyl(x - .2, y - .1, .7, .1, .42, glass('#fff3c8', .28), r2=.05, bevel=0); light(x - .2, y - .5, .95, 9, '#ffeebb', .3)
    # tube, turret, objectives
    cyl(x - .2, y, 2.02, .33, .95, w, bevel=.06); cyl(x - .2, y, 2.3, .36, .13, b, bevel=.03); cyl(x - .2, y, 1.86, .4, .18, m, bevel=.05)
    for dx, h, c in ((0, .38, 'brass'), (-.24, .27, 'red'), (.23, .27, 'amber')): cyl(x - .2 + dx, y - .1, 1.88 - h, .1 if dx else .13, h, 'chrome'); cyl(x - .2 + dx, y - .1, 1.9 - h * .5, .11 if dx else .14, .07, c, bevel=.02)
    o = cyl(x - .5, y - .12, 3.12, .19, .85, w, axis='x', bevel=.05); o.rotation_euler = (0, math.radians(-52), 0); o = cyl(x - .84, y - .12, 3.38, .23, .2, 'ink', axis='x'); o.rotation_euler = (0, math.radians(-52), 0)
    dome(x - .2, y, 2.95, .33, b, .6); mark('blink', x + .3, y - .32, .62, .06, 'mint')
    for k in range(3): cyl(x + .15 + k * .16, y - .68, .36, .045, .05, glow(['mint', 'amber', 'red'][k], 4), axis='y')
    box(x - 1.12, y - .35, 0, .5, .62, .22, 'steel_dark', .04)


def cells(x, z, w, h, tier, y=DEPTH - .1, color='#2a86b8'):
    """What is under the glass: things with nuclei, minding their business."""
    box(x, y - .02, z, w + .26, .2, h + .26, white(tier), .1); box(x, y - .1, z + .09, w + .06, .1, h + .08, 'ink', .06); box(x, y - .15, z + .13, w, .04, h, glow(color, 1.5), .08)
    f = y - .185; rnd = random.Random(5)
    for fx, fz, r, c in ((-.3, .28, .22, '#8fe3c8'), (.03, -.05, .3, '#b8f08a'), (.33, .22, .19, '#8fd6f5'), (-.36, -.26, .17, '#ffd27a'), (.34, -.27, .2, '#f5a5c0'), (.1, .37, .11, '#8fe3c8')):
        q = r * h; cx, cz = x + fx * w, z + .13 + h * (.5 + fz * .9)
        ball(cx, f, cz, q, glow(mixc(c, color, .25), 1.3), sy=.05, sx=1.15); ball(cx + q * .15, f - q * .05, cz + .02, q * .42, glow(mixc(c, '#1c3c5c', .55), 1.0), sy=.08)
        for k in range(4): a = k * 1.7 + fx * 9; ball(cx + math.cos(a) * q * .75, f - q * .05, cz + math.sin(a) * q * .68, q * .09, glow('#ffffff', 1.2), sy=.2)
    mark('screen', x, f - .02, z + .13 + h / 2, w / 2, '#8fd6f5'); light(x, y - .6, z + h * .5, 7, '#a5dcf5', w * .7)


def graph(x, y, z, w=.9, h=.62, kind=0, tier=2, color='#173f5f'):
    """A screen with a line, bars or a wave on it."""
    box(x, y, z, w + .2, .36, h + .2, white(tier), .08); f = y - .19; box(x, f, z + .1, w, .05, h, glow(color, 1.4), .05); f -= .035; c = ['#7ff0b0', '#ffcf5a', '#7fd6ff', '#ff8fa8'][kind % 4]; m = glow(c, 5)
    for i in range(1, 4): box(x, f, z + .1 + h * i / 4, w * .92, .008, .008, glow('#3f7fa8', 1.4), 0)
    if kind % 4 == 1:
        for i, v in enumerate((.25, .4, .35, .6, .78)): box(x - w * .34 + i * w * .17, f, z + .14, w * .11, .015, h * v, m, .008)
    else:
        fn = (lambda u: .18 + .62 * u ** 1.7 + .07 * math.sin(u * 14), None, lambda u: .5 + .3 * math.sin(u * 13), lambda u: .3 + (.55 if .4 < u < .46 else -.12 if .46 < u < .54 else .14 * math.exp(-((u - .75) / .06) ** 2)))[kind % 4]
        pts = [(x - w * .42 + w * .84 * i / 26, f, z + .1 + h * min(.94, max(.06, fn(i / 26)))) for i in range(27)]; pipe(pts, .016, m, bend=.01)
    mark('screen', x, f, z + .1 + h / 2, w / 2, c)


def jar(x, y, z, kind, s=1.0):
    """A specimen, pickled."""
    c = ('#e6e08a', '#a8e0c0', '#f0c890', '#a9d6ee', '#d8e88a')[kind % 5]; h = .52 * s; r = .185 * s
    cyl(x, y, z, r, h, glass(c, .2), bevel=.02, seg=28); cyl(x, y + .08 * s, z + .03 * s, r * .7, h * .9, liquid(c, 1.0), bevel=.01, seg=24); cyl(x, y, z + h - .01, r + .015, .08 * s, mat('ink' if kind % 2 else 'brass', .4), seg=28); fy = y - .09 * s
    if kind % 5 == 0:      # a fish with opinions
        m = mat('#f07a3a', .4); ball(x - .01, fy, z + h * .5, .1 * s, m, sy=.5, sx=1.15); slab([(x + .08 * s, z + h * .5), (x + .16 * s, z + h * .66), (x + .16 * s, z + h * .34)], fy - .01, .02, m, 0); ball(x - .06 * s, fy - .05 * s, z + h * .55, .03 * s, 'white'); ball(x - .065 * s, fy - .075 * s, z + h * .55, .015 * s, 'ink')
    elif kind % 5 == 1:    # an eye
        ball(x, fy, z + h * .48, .115 * s, 'white'); ball(x, fy - .075 * s, z + h * .5, .06 * s, mat('#3a9a6a', .2, coat=.8), sy=.7); ball(x, fy - .11 * s, z + h * .5, .03 * s, 'ink', sy=.6)
    elif kind % 5 == 2:    # a mushroom
        cyl(x, fy, z + .05 * s, .04 * s, h * .5, 'cream', seg=16); dome(x, fy, z + h * .48, .13 * s, mat('red', .3, coat=.5), .8)
        for a in (4.0, 4.9, 5.7): ball(x + math.cos(a) * .1 * s, fy + math.sin(a) * .1 * s, z + h * .58, .022 * s, 'white')
    elif kind % 5 == 3:    # a sprig
        for k in range(5): q = ball(x + (k - 2) * .03 * s, fy, z + h * (.35 + .05 * k), .12 * s, mat('leaf', .5), sx=.3, sy=.15); q.rotation_euler.y = (k - 2) * .45
    else:                  # a tentacle
        pts = [(x + math.sin(i * .7) * .09 * s * (1 - i / 14), fy, z + .06 * s + h * .72 * i / 11) for i in range(12)]
        for i, p in enumerate(pts): ball(*p, (.075 - .0045 * i) * s, mat('#b06ac0', .35, coat=.5))


def jars(x, z, w, tier, rows=2, seed=0, gap=.78):
    for r in range(rows):
        zz = z + r * gap; box(x, DEPTH - .27, zz, w, .48, .07, white(tier), .02); cyl(x, DEPTH - .08, zz + .14, .035, w - .2, glow('#dff4ff', 6 if tier > 1 else 3.5), axis='x')
        for s in (-1, 1): box(x + s * (w / 2 - .1), DEPTH - .1, zz - .18, .06, .2, .2, 'steel_dark', .02)
        n = int(w / .5)
        for i in range(n):
            if tier == 1 and (i + r * 2) % 5 == 3: box(x - w / 2 + .3 + i * .5, DEPTH - .28, zz + .07, .3, .3, .26, mat('wood', .6, wear=.5), .03); continue
            jar(x - w / 2 + (i + .5) * w / n, DEPTH - .3, zz + .07, i + r * 2 + seed, 1.12)
        light(x, DEPTH - .8, zz + .5, 6, '#e0f4ff', w * .8, size_y=.2)


def tube_tank(x, tier, y=3.35, r=.62, c='#4fb8e8', what='fern'):
    """A tall lit cylinder with something alive in it."""
    cyl(x, y, 0, r + .12, .7, blue(tier), bevel=.06); cyl(x, y, .68, r + .04, .1, metal(tier)); cyl(x, y, 3.0, r + .08, .34, white(tier), bevel=.06); cyl(x, y, 3.3, .2, 1.1, metal(tier)); cyl(x, y + .02, .76, r - .04, 2.24, glass(c, .22), bevel=.01, seg=48)
    cyl(x, y + r * .5, .8, .1, 2.2, glow('#dff6ff', 4), seg=16); light(x, y - .9, 1.9, 12, '#9fe0ff', .8); mark('bubble', x, y - r, 1.3, r, '#dff6ff')
    if what == 'fern':
        cyl(x, y, .78, r - .1, .16, 'soil')
        for i in range(18):
            a = i * 2.4; ln = 1.75 - .06 * i; pts = [(x + math.cos(a) * .34 * t * (1.25 - .25 * t), y + math.sin(a) * .28 * t, .92 + ln * t - .3 * t ** 3 * (i % 3)) for t in (j / 6 for j in range(7))]; pipe(pts, .03, mat(('leaf', 'green', '#9bdb52')[i % 3], .5), bend=.1)
            for j in (2, 3, 4, 5, 6):
                q = ball(pts[j][0], pts[j][1] - .03, pts[j][2], .13, mat(('leaf', 'green', '#9bdb52')[i % 3], .5), sz=.35, sy=.5); q.rotation_euler.y = .5 * math.cos(a)
    else:       # a jellyfish
        for q, zz, c2 in ((1.0, 2.25, '#ffb0d8'), (.55, 1.35, '#ffe08a')):
            dome(x + (.12 if q < 1 else -.05), y - .1, zz, .34 * q, liquid(c2, 1.4), .85); cx = x + (.12 if q < 1 else -.05)
            for i in range(6): pipe([(cx + (i - 2.5) * .1 * q + math.sin(j * 1.1 + i) * .04 * q, y - .12, zz - j * .13 * q) for j in range(7)], .02 * q, liquid(c2, 1.4), bend=.06)


def scope_small(x, y, z, s=1.15):
    box(x, y, z, .34 * s, .4 * s, .07 * s, 'ink', .03); box(x + .1 * s, y, z + .05 * s, .09 * s, .14 * s, .42 * s, 'chrome', .03); box(x - .02 * s, y, z + .2 * s, .3 * s, .26 * s, .04 * s, 'ink', .01); cyl(x - .06 * s, y, z + .3 * s, .06 * s, .4 * s, 'brass'); cyl(x - .06 * s, y, z + .7 * s, .075 * s, .06 * s, 'ink')


TABLE = dict(x=8.65, y=2.05, z=1.12, w=2.9)      # the middle of its top


def great_ring(x, tier, y=3.0, z=2.42, r=1.36):
    """Nobody has written down what it is for. The orb in the middle is not touching anything."""
    m, b, g = white(tier), blue(tier), mat('brass' if tier > 1 else '#7d7466', .3, .6, wear=.3); lit = {1: 1.6, 2: 6, 3: 9}[tier]
    cyl(x, y, 0, 1.55, .2, 'steel_dark'); cyl(x, y, .18, 1.38, .34, m, bevel=.08); cyl(x, y, .5, 1.2, .1, g)
    for k in range(9): a = math.pi * (1.1 + .8 * k / 8); ball(x + math.cos(a) * 1.38, y + math.sin(a) * 1.38, .36, .07, glow(CYAN if (k * tier) % 3 or tier > 1 else '#4a6a70', lit * .7))
    ring(x, y, z, r, .2, m); ring(x, y - .03, z, r - .2, .05, glow(CYAN, lit)); ring(x, y, z, r + .2, .04, g)
    for k in range(12):
        if tier == 1 and k in (2, 3, 7): continue
        a = k * math.pi / 6 + .26; o = cyl(x + math.cos(a) * r, y, z + math.sin(a) * r, .28, .24, mat('copper', .28, .55, wear=.5 if tier == 1 else 0) if k % 2 else b, axis='x', bevel=.05); o.rotation_euler = (0, math.pi - a, 0)
    for q in (-1, 1): box(x + q * .75, y, .5, .3, .55, .82, m, .06); pipe([(x + q * .4, y + .1, z + r + .1), (x + q * .4, y + .1, H - .2), (x + q * 1.75, y + .5, H - .2), (x + q * 1.75, y + .5, .3)], .08, 'copper' if q > 0 else 'rubber', bend=.25)
    ball(x, y, z, .44, glow('#d8fbff', {1: .9, 2: 3, 3: 4.5}[tier])); ball(x, y, z, .6, glass('#8feaff', .25)); light(x, y - 1.2, z, {1: 12, 2: 34, 3: 46}[tier], '#9feaff', .8)
    if tier > 1:
        for t in ((25, -35) if tier == 2 else (25, -35, 85)): o = ring(x, y, z, .84, .022, glow('#ffffff', 4), axis='z'); o.rotation_euler = (math.radians(70), math.radians(t), 0)
    else: slab([(x - 1.62, z + .1), (x - 1.05, z - .1), (x - .98, z + .34), (x - 1.5, z + .5)], y - .3, .03, mat('#c9a86a', .9), .01)
    mark('spark', x, y - .3, z, .7, CYAN); mark('lamp', x, y - .3, z, .7, CYAN); mark('blink', x - .5, y - 1.3, .36, .08, CYAN)
    # and a table that runs in under it, always clear: whatever is being worked out lies on TABLE, with the light behind it
    t = TABLE; top = mat('#a9906e', .6, wear=.9) if tier == 1 else mat('#f4f8f8', .25, coat=.5); [box(t['x'] + q * .82, t['y'], .5, .16, .5, t['z'] - .58, metal(tier) if tier > 1 else 'steel_dark', .03) for q in (-1, 1)]
    box(t['x'], t['y'], t['z'] - .1, t['w'], .8, .1, top, .03); box(t['x'], t['y'] - .4, t['z'] - .09, t['w'] - .1, .03, .06, g, .01); [cyl(t['x'] + q * (t['w'] / 2 - .14), t['y'] - .2, t['z'], .06, .1, mat('red', .4, coat=.5), bevel=.02) for q in (-1, 1)]
    # its control stand
    cx = x + 2.35; box(cx, y + .2, 0, .95, .7, 1.15, m, .05); slab([(cx - .5, 1.15), (cx + .5, 1.15), (cx + .5, 1.72), (cx - .5, 1.72)], y - .12, .5, b, .06); gauge(cx - .24, y - .14, 1.44, .17, 40); gauge(cx + .22, y - .14, 1.44, .17, -30 if tier > 1 else -80)
    for k in range(4): cyl(cx - .3 + k * .2, y - .17, .98, .055, .05, glow(['red', 'amber', 'mint', CYAN][k], 3 if tier > 1 or k == 0 else .3), axis='y')


def blackboard(x, tier, z=1.92, w=4.7, h=2.05):
    """The sums. They nearly add up."""
    y = DEPTH - .06; f = y - .09; box(x, y, z, w, .12, h, mat('wood' if tier < 3 else 'brass', .4, .5 if tier == 3 else 0, wear=.4), .04); box(x, y - .05, z + .1, w - .2, .08, h - .2, mat({1: '#4a5450', 2: '#24504a', 3: '#1f564e'}[tier], .9, wear=.4), .01); box(x, y - .14, z - .03, w * .8, .2, .06, 'wood', .02)
    ink, warm, cool = mat('#f2f0e2', .95), mat('#ffd27a', .95), mat('#8fe6f0', .95); L = x - w / 2; T = z + h
    text('2 + 2 = 4', L + 1.15, f - .02, T - .62, .36, ink, .004); text('SO WHY?', L + 1.12, f - .02, T - 1.14, .32, warm, .004)
    if tier > 1: pipe([(L + .5, f - .02, T - 1.25), (L + 1.75, f - .02, T - 1.22)], .018, warm)
    cx, cz = L + w * .67, z + h * .53       # the solar system, from memory
    ball(cx, f - .02, cz, .17, warm, sy=.2)
    for k, (q, a, r, c) in enumerate(((.36, .7, .05, cool), (.6, 2.6, .075, ink), (.84, 5.4, .09, cool), (1.12, .35, .12, warm))):
        if tier == 1 and k == 3: continue
        pipe([(cx + math.cos(i * math.tau / 40) * q * 1.12, f - .02, cz + math.sin(i * math.tau / 40) * q * .74) for i in range(41)], .012, ink, bend=.02); ball(cx + math.cos(a) * q * 1.12, f - .03, cz + math.sin(a) * q * .74, r, c, sy=.2)
    for i, c in enumerate(('#f2f0e2', '#ffd27a', '#8fe6f0')): cyl(x - .3 + i * .24, y - .18, z + .055, .028, .18, c, axis='x')
    box(x + 1.1, y - .17, z + .03, .34, .12, .12, 'wood_dark', .03)


def flask(x, y, z, c, s=1.0, tall=False):
    """Something coloured, in glass."""
    g = glass('#d8f4fa', .22)
    if tall: cyl(x, y, z, .13 * s, .66 * s, g, bevel=.02); cyl(x, y, z + .03, .1 * s, .42 * s, liquid(c, 1.3), bevel=.01); cyl(x, y, z + .64 * s, .16 * s, .05 * s, g, bevel=.01)
    else: cyl(x, y, z, .27 * s, .46 * s, g, r2=.08 * s, bevel=.02); cyl(x, y, z + .02, .235 * s, .26 * s, liquid(c, 1.3), r2=.13 * s, bevel=.01); cyl(x, y, z + .44 * s, .08 * s, .2 * s, g, bevel=.01); cyl(x, y, z + .62 * s, .1 * s, .04 * s, g, bevel=.01)


def glassware(x, y, z, w, tier, seed=0):
    """Two globes, a coil and a drip: a long way round to something small and blue."""
    n = {1: 3, 2: 5, 3: 6}[tier]; cols = ['#5fe0f5', '#ff9a4a', '#8fe07a', '#ffd25a', '#ff8fb0', '#5fe0f5']
    for i in range(n): flask(x - w / 2 + (i + .5) * w / n, y + (.12 if i % 2 else -.05), z, cols[(i + seed) % 6], 1.15, i % 3 == 1)


def still(x, y, z, tier):
    """The big glass: a globe on a stand, a coil, and a jug that fills."""
    st = mat('steel_dark', .4); g = glass('#d8f4fa', .22)
    for dx in (-.75, .75): cyl(x + dx, y + .1, z, .2, .05, st); cyl(x + dx, y + .1, z, .03, 1.5, st)
    ball(x - .45, y, z + .72, .33, g); ball(x - .45, y, z + .68, .28, liquid('#ff9a4a', 1.4), sz=.8); cyl(x - .45, y, z + 1.0, .08, .34, g); cyl(x - .45, y, z + .02, .12, .2, 'brass'); ball(x - .45, y, z + .3, .08, glow('#ffb04a', 6), sz=1.6)
    pipe([(x - .45, y, z + 1.3), (x - .3, y, z + 1.42), (x + .3, y, z + 1.3)], .045, glow('#bff2fa', .8)); pipe([(x + .3 + math.cos(i * .8) * .17, y + math.sin(i * .8) * .1, z + 1.28 - i * .018) for i in range(42)], .035, glow(CYAN, 1.6 if tier > 1 else .6), bend=.02)
    pipe([(x + .4, y, z + .55), (x + .4, y, z + .4)], .04, glow(CYAN, 1)); flask(x + .4, y, z, CYAN, .95); mark('bubble', x - .45, y - .3, z + .7, .25, '#ffd2a0'); mark('steam', x - .45, y, z + 1.35, .1)


def long_bench(x, w, tier, y=3.35, h=.98):
    """White drawers for as far as they had wood."""
    if tier == 1:
        box(x, y, h - .1, w, .95, .12, mat('#8f7a60', .7, wear=.9), .02)
        for s in (-1, 1): barrel(x + s * (w / 2 - .5), y, 0, .34, h - .12, '#6f8488') if s < 0 else box(x + s * (w / 2 - .5), y, 0, .8, .8, h - .1, mat('#8a7458', .8, wear=.9), .03)
        box(x, y + .3, .3, w - 1.4, .06, .1, 'steel_dark', .02)
    else: desk(x, y, w, .95, h, tier)


def night(x, tier, z=3.2, r=.86):
    """A hole in the hill, seventy feet long, with stars at the far end."""
    y = DEPTH - .12; g = {1: .9, 2: 1.5, 3: 2.0}[tier]; pipe([(x, y - .05, z + r - .1), (x, y - .05, H)], .32, mat('#5b6f7e', .4, .3)); cyl(x, y, z, r, .3, blue(tier), axis='y', bevel=.06); ring(x, y - .16, z, r - .05, .08, metal(tier)); cyl(x, y - .15, z, r - .1, .04, glow('#23508f', g, dark='#1a2c44'), axis='y', bevel=0)
    for i, (a, b, q) in enumerate(((-.4, .3, .05), (-.05, .5, .05), (-.15, .05, .035), (.3, -.12, .04), (-.45, -.2, .045), (.0, -.42, .05), (.42, -.4, .035), (-.2, .55, .03))): ball(x + a * r, y - .18, z + b * r, q, glow('#fff6d8', 4, dark='#7a8494'), sy=.2)
    cyl(x + .34, y - .18, z + .3, .2, .02, glow('#fff0c0', 2.6, dark='#6a7484'), axis='y'); light(x, y - .8, z, 8 + 4 * tier, '#9fc8ff', .8)


def telescope(x, tier, y=2.75):
    """Longer than a bed, on a pier bolted to the rock. It points up the only pipe that sees the sky."""
    m, b, g = white(tier), blue(tier), mat('brass' if tier > 1 else '#8d8068', .28, .65, wear=.3); a = math.radians(38); ux, uz = math.cos(a), math.sin(a); px, pz = x, 2.3; P = lambda u: (px + ux * u, y, pz + uz * u)
    cyl(x, y, 0, .95, .16, 'steel_dark'); cyl(x, y, .14, .46, 1.45, m, r2=.3, bevel=.04); cyl(x, y, 1.0, .42, .1, b); cyl(x, y, 1.55, .42, .16, b, bevel=.04)
    for s in (-1, 1): box(x, y + s * .5, 1.6, .5, .14, .95, m, .06); cyl(x, y + s * .6, pz, .2, .12, g, axis='y')
    pipe([P(-1.15), P(1.35)], .4, m); pipe([P(1.25), P(2.05)], .5, b); pipe([P(2.0), P(2.1)], .54, g); pipe([P(-1.3), P(-1.12)], .45, g); pipe([P(-1.8), P(-1.25)], .24, 'ink'); pipe([P(-2.15), P(-1.75)], .15, g); pipe([P(-.1), P(.1)], .45, g); pipe([P(.95), P(1.1)], .45, g)
    q = lambda u: (px + ux * u - uz * .56, y - .1, pz + uz * u + ux * .56); pipe([q(-.9), q(.5)], .1, b); pipe([q(.45), q(.62)], .14, g)      # the finder on top
    ring(x + .1, y - .72, 1.95, .34, .045, g); [pipe([(x + .1 - math.cos(k * 1.05) * .34, y - .72, 1.95 - math.sin(k * 1.05) * .34), (x + .1 + math.cos(k * 1.05) * .34, y - .72, 1.95 + math.sin(k * 1.05) * .34)], .022, g) for k in range(3)]; cyl(x + .1, y - .72, 1.95, .08, .2, g, axis='y')


def build(bays, tier):
    W, t = shell(bays, THEME[tier], tier, beams=False); ribs((0, 11.95, 17.4, 20.8, 30.2, W), mat(t['trim'], .6, wear={1: .8, 2: .3, 3: .1}[tier])); wash({1: 30, 2: 30, 3: 36}[tier], '#f6fbff')
    if tier == 3: best(W, ('#f6fbfa', '#2fb0cc'))
    # what is alive, what hums, and what it all means
    tube_tank(2.0, tier, r=.72); tube_tank(4.35, tier, r=.72, c='#5a9af0', what='jelly') if tier > 1 else (crate(4.3, 3.4, 0, 1.1), crate(4.45, 3.4, 1.1, .8))
    great_ring(8.3, tier); blackboard(14.6, tier); long_bench(14.6, 4.4, tier); glassware(13.6, 3.3, 1.0, 2.0, tier); graph(15.85, 3.35, 1.0, .9, .6, 2, max(tier, 2))
    # looking at small things, and at far ones
    long_bench(23.2, 4.0, tier); still(22.5, 3.3, 1.0, tier); glassware(24.4, 3.3, 1.0, 1.5, tier, 2) if tier > 1 else scope_small(24.4, 3.3, .98); jars(23.4, 2.75, 3.4, tier, 1) if tier == 1 else jars(23.4, 2.72, 3.6, tier, 2, gap=.74)
    cells(26.9, 2.55, 1.8, 1.1, tier) if tier > 1 else picture(26.9, 2.6, 1.1, 1.0, 'face', 'wood'); big_scope(29.0, tier); telescope(32.7, tier); night(36.0, tier, 3.25, .9)
    if tier == 1:
        for x in (3.2, 11.95, 16.8, 21.4, 25.2, 31.0, 37.0): bulb(x, 1.8, .6, 74)
    else:
        for x in (5.4, 11.95, 17.25, 21.0, 25.1, 31.3, 37.4): bell_lamp(x, 1.8, .58, '#fff0d4', 60, '#1f94b4', .44) if tier == 2 else globe_lamp(x, 1.8, .55, .27, 62, '#ffecc8')
    if tier == 3:
        box(W / 2, DEPTH - .02, 4.03, W, .04, .4, mat('#19a4c2', .6), 0); box(W / 2, DEPTH - .06, 3.99, W, .1, .06, 'brass', .01); bulbs(25.7, 30.6, 2.3, 4.25, 10, .25, ('#ffd89a', '#bff2fa'))
        box(W / 2, DEPTH - .1, 1.5, W, .08, .07, 'brass', .01); potplant(11.6, 3.3, 0, 1.7, 'amber', seed=4); potplant(37.5, 3.2, 0, 1.5, 'amber', seed=6); potplant(25.35, 3.4, 1.0, .9, 'amber', seed=2); runner(33.0, 1.5, 4.4, 1.0, '#1c86a2', 'cream'); runner(8.4, 1.4, 4.4, 1.0, '#1c86a2', 'cream')
    front(potplant, .95, .3, 0, .9, 'amber', seed=2) if tier > 1 else front(crate, 1.0, .3, 0, .62)
    front(crate, 37.4, .3, 0, .62) if tier < 3 else front(potplant, 37.6, .3, 0, .85, 'amber', seed=5)
    post(5.9, 'tend'); post(10.95, 'work', flip=True); post(13.4, 'read'); post(16.4, 'work', flip=True); post(22.0, 'work'); post(26.6, 'tend'); post(30.2, 'read'); post(35.3, 'idle', flip=True)
    if tier > 1: post(1.8, 'tend'); post(14.9, 'tend'); post(24.0, 'work', flip=True); post(33.4, 'work')
    if tier > 2: post(4.0, 'read', flip=True); post(12.1, 'idle'); post(28.2, 'read', flip=True); post(37.0, 'carry', flip=True)
