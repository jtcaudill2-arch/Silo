"""laboratory: white and blue, a microscope taller than its keeper, and what it sees on a screen on the wall."""
from props import *
from rooms.foundry import ring

THEME = dict(wall='#dbe7ea', dado='#4d86b0', trim='#2d5475', floor='#b4c2c9', plan='tiles', ceil='#93a6b0', fill='#fff6e6')


def white(tier):
    return mat('#f3f4ee', .3, wear={1: .75, 2: .25, 3: .08}[tier], coat=.4)

def blue(tier):
    return mat('#3a78b4', .35, wear={1: .7, 2: .3, 3: .12}[tier], coat=.4)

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


def glovebox(x, tier, y=3.25, w=2.3):
    """A sealed box with a pair of rubber gloves for hands, and something in it that glows."""
    d = 1.1; f = y - d / 2; desk(x, y, w, 1.1, .98, tier); m = white(tier)
    box(x, y + .06, .98, w, d - .1, .16, m, .04); box(x, y + .45, 1.1, w, .12, 1.15, m, .04); box(x, y + .06, 2.18, w, d - .1, .18, m, .06); box(x, y + .37, 1.16, w - .2, .03, 1.0, glow('#2f7fb4', 1.1), 0)
    for s in (-1, 1): box(x + s * (w / 2 - .06), y + .06, 1.1, .12, d - .12, 1.1, m, .04)
    # inside: a crystal growing out of a rock
    ball(x, y + .02, 1.24, .3, mat('#5b5f72', .7, wear=.5), sx=1.4, sz=.6)
    for i, (dx, h, t, r) in enumerate(((0, .62, 4, .13), (-.2, .44, -24, .1), (.22, .48, 26, .11), (-.38, .28, -42, .08), (.4, .28, 44, .08), (.08, .34, 12, .09))):
        o = cyl(x + dx, y - .08 - .03 * (i % 2), 1.27, r, h, liquid(('#c77bff', '#f0a8ff')[i % 2], 2.2), r2=.015, bevel=.005, seg=6); o.rotation_euler.y = math.radians(t)
    light(x, y - .2, 1.9, 7, '#d8b0ff', .5)
    box(x, f + .06, 1.14, w - .2, .03, 1.04, glass('#d8f0fa', .16), .005)
    for s in (-1, 1):       # ports and the gloves, hanging out for now
        px = x + s * .52; ring(px, f + .02, 1.5, .25, .06, blue(tier)); cyl(px, f + .05, 1.5, .24, .04, 'ink', axis='y'); g = mat('#e07a30', .45, coat=.3)
        pipe([(px, f, 1.5), (px, f - .16, 1.46), (px - s * .03, f - .2, 1.12)], .12, g, bend=.14); ball(px - s * .03, f - .2, .98, .14, g, sz=1.25, sy=.7)
        for k in range(4): q = ball(px - s * .03 + (k - 1.5) * .068, f - .2, .8 - .03 * (k in (1, 2)), .042, g, sz=2.3)
        q = ball(px - s * .19, f - .2, .98, .045, g, sz=2.0); q.rotation_euler.y = math.radians(35 * s)
    for k in range(3): cyl(x + w / 2 - .3 - k * .18, f - .02, 2.27, .05, .05, glow(['red', 'amber', 'mint'][k], 4), axis='y')
    gauge(x - w / 2 + .3, f + .02, 2.27, .1, 30); mark('blink', x + w / 2 - .3, f - .04, 2.27, .06, 'red')


def whiteboard(x, z, w, h, tier, kind=0):
    """The sums. They nearly add up."""
    y = DEPTH - .05; f = y - .06; box(x, y, z, w, .1, h, 'steel', .03); box(x, y - .03, z + .06, w - .12, .07, h - .12, mat('#fbfcf8', .25, coat=.5), .02); box(x, y - .12, z - .02, w * .7, .2, .05, 'steel', .02)
    for i, c in enumerate(('red', 'blue', 'green')): cyl(x - .3 + i * .24, y - .15, z + .055, .025, .18, c, axis='x')
    L = x - w / 2; T = z + h; ink, red = mat('#26466b', .8), mat('red', .8)
    if kind:        # the plan for the mouse
        text('NO', L + .4, f - .02, T - .5, .28, red, .004); text('NO', L + .4, f - .02, T - .86, .28, red, .004); text('YES!', L + .42, f - .02, z + .2, .32, mat('green', .8), .004)
        mx, mz, q = L + w * .66, z + h * .5, h * .33
        for r in (1.0, .68, .36): pipe([(mx + math.cos(a) * q * r, f - .02, mz + math.sin(a) * q * r) for a in (r * 5 + i * 5.4 / 22 for i in range(23))], .018, ink, bend=.02)
        ball(mx, f - .03, mz, .07, 'amber', sy=.3); pipe([(mx - q * 1.2, f - .02, mz - q * 1.02), (mx - q * .92, f - .02, mz - q * .74)], .018, red); ball(mx - q * 1.3, f - .03, mz - q * 1.06, .07, ink, sx=1.5, sy=.3)
        return
    text('2x + 9 = 24', L + w * .3, f - .02, T - .4, .22, ink, .004); text('x = 7.5', L + w * .27, f - .02, T - .72, .22, ink, .004); ring(L + w * .27, f - .02, T - .64, .28, .014, red).scale = (1.5, 1, .62)
    text('WHY?', L + w * .26, f - .02, z + .2, .27, red, .004)
    gx, gz = L + w * .58, z + .24; pipe([(gx, f - .02, z + h - .24), (gx, f - .02, gz), (L + w - .22, f - .02, gz)], .014, ink, bend=.01)
    pipe([(gx + (w * .36) * u, f - .03, gz + .06 + (h - .7) * u ** 2.2) for u in (i / 10 for i in range(11))], .02, 'red', bend=.02)
    for i in range(5): u = .15 + i * .19; ball(gx + w * .36 * u, f - .03, gz + .1 + (h - .7) * u ** 2.2 + (.08 if i % 2 else -.05), .032, 'blue', sy=.3)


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


def computer(x, tier, y=3.55, w=2.5):
    """A thinking machine: reels, lamps, a graph."""
    m, b = white(tier), blue(tier); box(x, y, 0, w, 1.0, 3.0, m, .08); box(x, y - .04, 2.94, w + .06, 1.0, .18, b, .06); box(x, y - .02, 0, w + .04, 1.02, .2, b, .04); f = y - .5
    for s in (-1, 1):
        px = x + s * .5; box(px, f - .01, 1.98, .84, .06, .84, 'ink', .05); cyl(px, f - .06, 2.4, .34, .05, 'steel', axis='y'); cyl(px, f - .1, 2.4, .13, .05, 'red', axis='y')
        for k in range(3): a = k * 2.094 + s; cyl(px + math.cos(a) * .22, f - .09, 2.4 + math.sin(a) * .22, .07, .04, 'ink', axis='y')
    for r in range(3):
        for i in range(9):
            if (i * 5 + r * 3) % 4: cyl(x - .85 + i * .21, f - .02, 1.4 + r * .17, .05, .05, glow(['amber', 'mint', 'red', '#7fd6ff', 'cream'][(i * 2 + r) % 5], 3.5), axis='y', bevel=.015, seg=18)
    mark('blink', x - .64, f - .05, 1.4, .06, 'amber'); mark('blink', x + .2, f - .05, 1.57, .06, 'mint'); mark('blink', x + .83, f - .05, 1.74, .06, 'red')
    box(x, f - .02, .45, w - .5, .05, .7, mat('#dfe9ec', .35), .03)
    for k in range(5): box(x, f - .05, .55 + k * .11, w - .8, .02, .04, 'ink', .01)
    slab([(x - .3, 1.24), (x + .3, 1.24), (x + .26, .55), (x + .1, .48), (x - .1, .55), (x - .3, .46)], f - .1, .02, 'paper', 0)      # what it has to say so far


def station(x, tier, y=2.95, w=2.2, n=2, k0=0):
    """A desk with screens and a chair: somewhere to sit and type."""
    desk(x, y, w, .8, .98, tier)
    for i in range(n): graph(x + (i - (n - 1) / 2) * 1.08, y + .15, .98, .82, .56, i + k0, tier)
    box(x - .1, y - .3, .98, .7, .24, .05, 'cream', .02); mx = x + w / 2 - .2; cyl(mx, y - .25, .98, .09, .17, mat('amber', .3, coat=.5)); ring(mx + .1, y - .25, 1.07, .055, .018, mat('amber', .3))


def machine(x, tier, y=3.05, r=1.12, s=1.0):
    """Nobody has written down what it is for. The orb is not touching anything."""
    z = 2.12; m, b, g = white(tier), blue(tier), mat('brass', .25, .7)
    cyl(x, y, 0, 1.25 * s, .22, 'steel_dark'); cyl(x, y, .2, 1.1 * s, .3, m, bevel=.08); cyl(x, y, .48, .95 * s, .1, g)
    for k in range(7): a = math.pi * (1.12 + .76 * k / 6); ball(x + math.cos(a) * 1.1 * s, y + math.sin(a) * 1.1 * s, .36, .06, glow('#7fd6ff', 6))
    ring(x, y, z, r, .17, m); ring(x, y - .02, z, r - .17, .04, glow('#66d9ff', 9)); ring(x, y, z, r + .17, .035, g)
    for k in range(12):
        a = k * math.pi / 6 + .26; o = cyl(x + math.cos(a) * r, y, z + math.sin(a) * r, .235, .2, mat('copper', .25, .6) if k % 2 else mat('#7a5fc0', .35, coat=.4), axis='x', bevel=.05); o.rotation_euler = (0, math.pi / 2 - a + math.pi / 2, 0)
    for q in (-1, 1): box(x + q * .62 * s, y, .5, .26, .5, .72, m, .06)
    ball(x, y, z, .4, glow('#e9a8ff', 4.5)); ball(x, y, z, .54, glass('#d59aff', .22)); light(x, y - 1.1, z, 26, '#d8a0ff', .7); light(x, y + .7, z, 14, '#8fdcff', .8)
    for t, sx in ((25, 1.0), (-35, 1.0)): o = ring(x, y, z, .74, .018, glow('#ffffff', 5), axis='z'); o.rotation_euler = (math.radians(70), math.radians(t), 0)
    for q in (-1, 1): pipe([(x + q * .3, y + .1, z + r + .1), (x + q * .3, y + .1, H - .25), (x + q * 1.3, y + .4, H - .25), (x + q * 1.3, y + .4, H)], .06, 'rubber', bend=.25)
    box(x, y, z + r + .02, .9, .5, .3, m, .08); mark('spark', x, y - .3, z, .6, '#e9a8ff'); mark('lamp', x, y - .3, z, .6, '#e9a8ff'); mark('blink', x - .4, y - 1.1, .36, .08, '#7fd6ff')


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


def mouse(x, y, z, tier):
    """The assistant."""
    box(x, y, z, .95, .6, .06, blue(tier), .02); box(x, y, z + .72, .95, .6, .05, blue(tier), .02)
    for i in range(9): cyl(x - .44 + i * .11, y - .28, z + .05, .01, .68, 'chrome', seg=8, bevel=0)
    ring(x + .14, y, z + .37, .28, .03, 'amber'); ring(x + .14, y + .14, z + .37, .28, .03, 'amber'); w = mat('#fbf6ee', .7)
    ball(x + .12, y, z + .2, .11, w, sx=1.35); ball(x + .27, y - .02, z + .26, .075, w); ball(x + .34, y - .02, z + .25, .018, 'pink')
    for s in (-1, 1): ball(x + .24, y - .02 + s * .05, z + .34, .04, 'pink', sx=.5)
    ball(x + .29, y - .09, z + .28, .012, 'ink'); pipe([(x + .0, y, z + .16), (x - .12, y, z + .14), (x - .2, y, z + .24)], .012, 'pink')


def clock(x, z, r=.3):
    y = DEPTH - .04; cyl(x, y, z, r, .1, mat('#2d5475', .4), axis='y'); cyl(x, y - .05, z, r * .85, .02, 'white', axis='y'); pipe([(x, y - .08, z), (x, y - .08, z + r * .6)], .018, 'ink'); pipe([(x, y - .08, z), (x + r * .42, y - .08, z - r * .2)], .018, 'ink')


def build(bays, tier):
    W, t = shell(bays, THEME, tier); o = BAY; d = tier == 3
    if bays == 1:
        big_scope(1.75, tier); cells(3.3 if d else 4.1, 2.95 if d else 2.62, .95 if d else 1.7, .8 if d else .95, tier)
        if d: machine(4.95, tier, r=.92, s=.8)
        else: glovebox(4.75, tier, w=2.0)
    elif bays == 2:
        big_scope(1.75, tier); cells(3.95, 2.62, 1.7, 1.0, tier); glovebox(4.7, tier, w=2.2)
        if d: machine(o + 2.1, tier); jars(o + 4.95, 2.5, 1.9, tier, 2); station(o + 4.8, tier, w=2.0)
        else: whiteboard(o + 2.05, 2.05, 2.5, 1.6, tier); station(o + 2.0, tier, n=2 if tier > 1 else 1); jars(o + 4.95, 1.75, 1.9, tier, 3 if tier > 1 else 2, gap=.82); desk(o + 4.95, 3.6, 1.9, .9, .98, tier); mouse(o + 4.6, 3.45, .98, tier) if tier > 1 else scope_small(o + 4.6, 3.4, .98)
    elif bays == 3:
        big_scope(1.75, tier); cells(3.95, 2.62, 1.7, 1.0, tier); glovebox(4.7, tier, w=2.2)
        computer(o + 1.75, tier); (machine(o + 4.6, tier) if d else (whiteboard(o + 4.65, 2.05, 2.5, 1.6, tier), station(o + 4.6, tier, n=2)))
        tube_tank(2 * o + 1.2, tier); desk(2 * o + 3.7, 3.6, 3.3, .95, .98, tier); jars(2 * o + 3.7, 2.35, 3.2, tier, 2, gap=.86); mouse(2 * o + 4.6, 3.45, .98, tier); scope_small(2 * o + 2.8, 3.4, .98); potplant(2 * o + 3.7, 3.45, .98, .8, 'blue')
    else:
        glovebox(1.65, tier, w=2.2); cells(1.7, 2.68, 1.7, .95, tier); big_scope(4.65, tier)
        computer(o + 1.75, tier); (machine(o + 4.6, tier) if d else (whiteboard(o + 4.65, 2.05, 2.5, 1.6, tier), station(o + 4.6, tier, n=2)))
        tube_tank(2 * o + 1.3, tier); desk(2 * o + 3.75, 3.6, 3.0, .95, .98, tier); jars(2 * o + 3.75, 2.35, 3.0, tier, 2, gap=.86); mouse(2 * o + 4.6, 3.45, .98, tier); scope_small(2 * o + 2.9, 3.4, .98); potplant(2 * o + 3.7, 3.45, .98, .8, 'blue')
        whiteboard(3 * o + 1.95, 2.05, 2.5, 1.6, tier, 1); station(3 * o + 1.9, tier, n=2, k0=1); tube_tank(3 * o + 4.7, tier, r=.8, c='#5a86f0', what='jelly')
    for b in range(bays):
        x = b * BAY; tube_lamp(x + 1.75, 1.5, 1.7, color='#f4f6ff', power=50); tube_lamp(x + 4.65, 1.5, 1.7, color='#fff3dc', power=50)
        post(x + 1.3, 'tend' if b % 2 == 0 else 'work'); post(x + 3.1, 'read'); post(x + 4.9, 'work', flip=b % 2 == 1)
    front(potplant, W - .6, .3, 0, .95, 'blue', seed=2)


def scope_small(x, y, z, s=1.15):
    box(x, y, z, .34 * s, .4 * s, .07 * s, 'ink', .03); box(x + .1 * s, y, z + .05 * s, .09 * s, .14 * s, .42 * s, 'chrome', .03); box(x - .02 * s, y, z + .2 * s, .3 * s, .26 * s, .04 * s, 'ink', .01); cyl(x - .06 * s, y, z + .3 * s, .06 * s, .4 * s, 'brass'); cyl(x - .06 * s, y, z + .7 * s, .075 * s, .06 * s, 'ink')
