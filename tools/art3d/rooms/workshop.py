"""workshop: a big green drill press, a lathe throwing sparks, and tools hung in their painted outlines."""
from props import *
from rooms.foundry import ring

THEME = dict(wall='#ecc890', dado='#96503a', trim='#4d2f28', floor='#80756c', plan='plates', ceil='#6a5548', fill='#fff0d4')
W1 = {1: .85, 2: .35, 3: .12}


def green(tier):
    return mat('#3f9a6e', .35, wear=W1[tier], coat=.35)

def dark(tier):
    return mat('#2f6b52', .4, wear=W1[tier], coat=.2)

def shiny(tier):
    return mat('steel' if tier < 3 else 'brass', .3, .55, wear=.4 if tier == 1 else .1)


def drill(x, tier, y=3.1):
    """The drill press: a head like an engine block, a wheel to lean on, a bit as long as an arm."""
    g, k, m = green(tier), dark(tier), shiny(tier)
    box(x, y, 0, 1.75, 1.5, .3, k, .08); box(x, y - .02, .3, 1.55, 1.3, .1, 'steel', .03)
    cyl(x + .42, y + .25, .3, .2, 3.1, 'chrome'); cyl(x + .42, y + .25, .38, .34, .3, g)
    # table and the job on it
    cyl(x + .42, y + .25, 1.0, .3, .3, g); box(x - .12, y - .1, 1.06, 1.25, .95, .16, mat('steel', .35, .4, wear=.5), .04); box(x - .3, y - .15, 1.22, .55, .45, .16, mat('steel_blue', .3, .4), .03); box(x - .72, y - .15, 1.22, .1, .3, .22, 'steel_dark', .02); box(x + .1, y - .15, 1.22, .1, .3, .22, 'steel_dark', .02)
    # head
    box(x + .02, y, 2.36, 1.62, .95, .82, g, .16); box(x + .02, y - .02, 3.1, 1.5, .85, .34, k, .12); box(x - .02, y - .49, 2.86, 1.05, .04, .2, 'cream', .03); text('DRILL', x - .02, y - .52, 2.89, .2, 'ink', .008)
    cyl(x + .82, y, 2.75, .36, .5, mat('steel_dark', .4, .3), axis='x', bevel=.06)
    for q in range(3): cyl(x + .74 + q * .13, y, 2.75, .39, .05, 'steel', axis='x', bevel=.02)
    cyl(x - .3, y - .15, 2.08, .2, .34, k); cyl(x - .3, y - .15, 1.88, .13, .22, 'chrome', r2=.17); cyl(x - .3, y - .15, 1.44, .06, .46, m)
    for q in range(5): o = ring(x - .3, y - .15, 1.49 + q * .085, .062, .018, 'steel_dark', axis='z'); o.rotation_euler.x = .3
    # the three-armed handle
    hx, hz = x + .42, 2.55; cyl(hx, y - .55, hz, .13, .2, 'chrome', axis='y')
    for a in (80, 200, 320):
        q = math.radians(a); pipe([(hx, y - .6, hz), (hx + math.cos(q) * .46, y - .66, hz + math.sin(q) * .46)], .032, 'chrome'); ball(hx + math.cos(q) * .5, y - .66, hz + math.sin(q) * .5, .085, mat('red', .25, coat=.7))
    for q, c in enumerate(('red', 'mint')): cyl(x - .55 + q * .17, y - .5, 2.55, .06, .06, glow(c, 4), axis='y')
    mark('blink', x - .55, y - .54, 2.55, .07, 'red'); mark('spark', x - .3, y - .3, 1.42, .3, '#ffd27a')
    # its own lamp on a bendy neck
    pipe([(x - .76, y - .2, 2.6), (x - 1.05, y - .3, 2.5), (x - 1.02, y - .4, 2.1), (x - .86, y - .4, 1.95)], .035, 'chrome'); cyl(x - .84, y - .4, 1.82, .14, .16, mat('red', .3), r2=.06); ball(x - .82, y - .4, 1.8, .07, glow('#ffe6b0', 14)); light(x - .75, y - .6, 1.75, 6, '#ffe0a8', .2)
    if tier == 3:
        for s in (-1, 1): box(x + s * .7, y - .77, .06, .3, .03, .14, 'yellow', .01)
    # swarf on the bed
    for i in range(6): ring(x - .5 + i * .17, y - .55 + .05 * (i % 3), .43, .05, .012, m, axis='z')


def lathe(x, tier, y=3.05, w=3.0):
    """A lathe, turning something long. The sparks are normal."""
    g, k, m = green(tier), dark(tier), shiny(tier); l = x - w / 2
    for q in (.4, w - .4): box(l + q, y, 0, .62, .95, .92, k, .07); box(l + q, y - .5, .2, .4, .04, .5, g, .03)
    box(x, y, .25, w - .9, .6, .08, 'steel_dark', .02); box(x, y, .88, w, .8, .2, g, .05)
    for dy in (-.24, .24): box(x, y + dy, 1.08, w - .1, .13, .07, 'chrome', .02)
    box(l + .5, y, 1.08, .98, .9, .95, g, .13); box(l + .5, y - .46, 1.62, .62, .04, .24, 'cream', .02)
    for q in range(3): cyl(l + .3 + q * .2, y - .5, 1.74, .055, .06, ('red', 'ink', 'amber')[q], axis='y')
    for q in range(2): pipe([(l + .34 + q * .32, y - .47, 1.3), (l + .34 + q * .32, y - .62, 1.36), (l + .4 + q * .32, y - .64, 1.52)], .025, 'chrome', bend=.05); ball(l + .4 + q * .32, y - .64, 1.55, .055, 'ink')
    cz = 1.62; cyl(l + 1.08, y, cz, .37, .22, 'steel', axis='x', bevel=.05); cyl(l + 1.2, y, cz, .3, .1, 'steel_dark', axis='x')
    for a in (90, 210, 330): q = math.radians(a); box(l + 1.28, y + math.cos(q) * .19, cz + math.sin(q) * .19 - .06, .16, .12, .12, 'chrome', .02)
    # the work: a turned pillar
    X = l + 1.25; L = w - 2.02
    for f, r, c in ((.0, .13, 0), (.16, .17, 1), (.3, .1, 0), (.44, .19, 1), (.6, .12, 0), (.76, .16, 1), (.9, .08, 0)): cyl(X + L * (f + .07), y, cz, r, L * .15, m if c else 'chrome', axis='x', bevel=.03)
    box(l + w - .42, y, 1.08, .56, .6, .42, g, .08); cyl(l + w - .5, y, cz, .2, .6, g, axis='x', bevel=.05); cyl(l + w - .86, y, cz, .11, .2, 'chrome', axis='x', r2=.02); o = ring(l + w - .1, y, cz, .22, .035, 'chrome', axis='x'); cyl(l + w - .14, y, cz, .06, .16, 'chrome', axis='x')
    # carriage with the cutter
    cx = X + L * .42; box(cx, y - .12, 1.1, .5, .95, .14, k, .04); box(cx, y - .34, 1.24, .32, .36, .2, 'steel', .03); box(cx, y - .24, 1.46, .1, .36, .1, 'brass', .02); wheel(cx, y - .5, 1.02, .19, 'red')
    ball(cx, y - .2, cz - .02, .07, glow('#ffd870', 4)); mark('spark', cx, y - .25, cz, .45, '#ffc04a'); light(cx, y - .7, cz, 7, '#ffb04a', .2, 'POINT')
    for i in range(7): a = -.5 + i * .5; pipe([(cx + math.cos(a) * .1, y - .28, cz + math.sin(a) * .08), (cx + math.cos(a) * (.24 + .1 * (i % 3)), y - .4, cz + math.sin(a) * (.2 + .08 * (i % 2)) - .04)], .014, glow('#ffa52e', 2.2))
    # splash guard
    box(x + .35, y + .42, 1.15, w - 1.3, .04, .95, mat('steel', .4, .4, wear=.5), .02)


def pegboard(x, z, w, h, tier, seed=0):
    """Every tool has its outline painted behind it, and one is missing."""
    y = DEPTH - .06; box(x, y, z, w, .06, h, mat('#f0dcb0' if tier > 1 else '#dcc090', .75, wear=.7 if tier == 1 else .2), .02); box(x, y - .02, z + h - .03, w + .1, .1, .08, 'wood_dark', .02); box(x, y - .02, z - .05, w + .1, .1, .08, 'wood_dark', .02)
    f = y - .1; L = x - w / 2; ink = mat('#4a3a48', .9); n = int(w / .42); red, st, wd = mat('red', .35, coat=.4), mat('chrome', .3, .4), mat('wood', .5, wear=.3)
    kinds = ['spanner', 'hammer', 'saw', 'driver', 'pliers', 'spanner', 'square', 'hammer', 'driver']
    for i in range(n):
        k = kinds[(i + seed) % 9]; px = L + (i + .5) * w / n; zt = z + h * .5; gone = tier == 1 and i == 2 or tier == 2 and i == 3; s = h / 1.05
        def put(fn):
            for back in (True, False):
                if back is False and gone: continue
                fn(back)
        if k == 'spanner':
            def fn(b): g = .035 if b else 0; q = y - .035 if b else f; pipe([(px, q, zt - .3 * s), (px, q, zt + .24 * s)], .036 + g, ink if b else st); ring(px, q, zt + .31 * s, .075 + g * .3, .036 + g, ink if b else st); ring(px, q, zt - .34 * s, .055 + g * .3, .03 + g, ink if b else st)
        elif k == 'hammer':
            def fn(b): g = .035 if b else 0; q = y - .035 if b else f; pipe([(px, q, zt - .38 * s), (px, q, zt + .3 * s)], .036 + g, ink if b else wd); box(px, q, zt + .22 * s - g, .3 + g * 2, .03 if b else .11, .15 + g * 2, ink if b else 'steel_dark', .02)
        elif k == 'saw':
            def fn(b): g = .03 if b else 0; q = y - .045 if b else f; slab([(px - .1 - g, zt + .2 * s), (px + .13 + g, zt + .2 * s), (px + .05 + g, zt - .4 * s - g), (px - .04 - g, zt - .4 * s - g)], q, .02, ink if b else st, 0); box(px, q, zt + .18 * s - g, .28 + 2 * g, .02 if b else .07, .2 + 2 * g, ink if b else red, .04)
        elif k == 'driver':
            def fn(b): g = .03 if b else 0; q = y - .035 if b else f; pipe([(px, q, zt - .38 * s), (px, q, zt + .05)], .02 + g, ink if b else st); cyl(px, q, zt + .02, .055 + g, .3 * s, ink if b else mat(('amber', 'blue', 'red')[i % 3], .3, coat=.5), bevel=.03)
        elif k == 'pliers':
            def fn(b):
                g = .03 if b else 0; q = y - .035 if b else f
                for s2 in (-1, 1): pipe([(px + s2 * .02, q, zt + .32 * s), (px + s2 * .05, q, zt + .12 * s), (px - s2 * .06, q, zt - .1), (px - s2 * .1, q, zt - .38 * s)], .032 + g, ink if b else (red if s2 > 0 else st), bend=.1)
        else:
            def fn(b): g = .03 if b else 0; q = y - .045 if b else f; box(px - .1, q, zt - .36 * s - g, .08 + 2 * g, .02 if b else .05, .7 * s + 2 * g, ink if b else wd, .01); box(px + .03, q, zt - .36 * s - g, .3 + 2 * g, .02 if b else .03, .07 + 2 * g, ink if b else st, .005)
        put(fn)


def vice(x, y, z, m='blue', s=1.0):
    m = mat(m, .35, wear=.4, coat=.4); box(x, y, z, .4 * s, .34 * s, .1 * s, m, .03); box(x - .05 * s, y, z + .08 * s, .26 * s, .26 * s, .2 * s, m, .04); box(x - .1 * s, y, z + .24 * s, .16 * s, .4 * s, .2 * s, m, .04); box(x + .17 * s, y, z + .2 * s, .14 * s, .4 * s, .24 * s, m, .04)
    for dx in (-.01, .09): box(x + dx * s, y, z + .36 * s, .03, .38 * s, .1 * s, 'chrome', .01)
    cyl(x + .34 * s, y, z + .28 * s, .035 * s, .34 * s, 'chrome', axis='x'); pipe([(x + .47 * s, y - .02, z + .1 * s), (x + .47 * s, y - .02, z + .46 * s)], .022 * s, 'chrome')


def bench(x, tier, w=2.8, y=3.45, seed=0):
    """A slab of oak that has been hit a great deal."""
    top = mat('#b67c46', .55, wear=.9 if tier == 1 else .4); box(x, y, .9, w, 1.0, .16, top, .04)
    for s in (-1, 1): box(x + s * (w / 2 - .2), y, 0, .22, .85, .9, mat('wood_dark', .6, wear=.5), .04)
    n = 3; cw = w - .75
    for i in range(n): box(x - cw / 2 + cw * (i + .5) / n, y - .38, .5, cw / n - .05, .1, .34, mat(('red', 'amber', 'teal')[(i + seed) % 3], .4, wear=W1[tier]), .03); box(x - cw / 2 + cw * (i + .5) / n, y - .45, .65, .2, .04, .05, 'chrome', .01)
    box(x, y + .05, .22, cw, .75, .07, mat('wood_dark', .6), .02)
    crate(x - .55, y, .29, .22, 'cream'); cyl(x + .1, y - .05, .29, .14, .18, mat('steel', .4)); box(x + .6, y, .29, .5, .35, .17, mat('blue', .4, wear=.4), .03)
    vice(x - w / 2 + .52, y - .28, 1.06, 'blue' if tier < 3 else 'red', 1.25)
    # a gear being filed, a mug, an oil can, a radio or a toolbox
    robot(x + .12, y - .12, 1.06) if tier == 3 else gear(x + .15, y - .2, 1.06, .2)
    cyl(x + .55, y - .3, 1.06, .1, .2, mat('cream', .3, coat=.5)); ring(x + .66, y - .3, 1.16, .06, .02, mat('cream', .3)); cyl(x + .55, y - .3, 1.25, .085, .01, '#4a2a1c')
    ox = x + w / 2 - .42; box(ox, y, 1.06, .62, .36, .3, mat('red', .35, wear=W1[tier], coat=.4), .05); box(ox, y, 1.34, .66, .4, .08, mat('red', .35, coat=.4), .03); pipe([(ox - .2, y, 1.4), (ox - .2, y, 1.54), (ox + .2, y, 1.54), (ox + .2, y, 1.4)], .025, 'chrome', bend=.06); box(ox, y - .2, 1.27, .1, .04, .1, 'brass', .01)


def robot(x, y, z):
    """Half built, already pleased to be here."""
    t = mat('#4fb3a4', .3, coat=.5, wear=.2); box(x, y, z + .1, .3, .24, .3, t, .05); box(x, y, z + .46, .36, .26, .25, t, .06); cyl(x, y, z + .4, .06, .07, 'chrome')
    for s in (-1, 1): cyl(x + s * .08, y - .135, z + .6, .055, .03, glow('#ffd860', 2.2), axis='y'); box(x + s * .09, y, z, .1, .2, .11, 'steel_dark', .02); cyl(x + s * .2, y, z + .58, .05, .05, 'red', axis='x')
    box(x, y - .13, z + .5, .14, .01, .025, 'ink', 0); cyl(x, y, z + .7, .012, .14, 'chrome'); ball(x, y, z + .86, .04, glow('red', 3)); pipe([(x - .15, y, z + .34), (x - .3, y - .02, z + .3), (x - .34, y - .04, z + .46)], .03, 'chrome', bend=.06); ball(x - .34, y - .04, z + .5, .05, 'red')
    pipe([(x + .15, y, z + .3), (x + .26, y - .04, z + .24), (x + .24, y - .08, z + .04)], .012, 'red'); pipe([(x + .15, y, z + .27), (x + .22, y - .04, z + .2), (x + .3, y - .08, z + .02)], .012, 'yellow'); mark('blink', x, y - .05, z + .86, .05, 'red')


def gear(x, y, z, r, m='brass', flat=True, t=.09):
    n = 10; pts = []
    for i in range(n * 4): a = i * math.tau / (n * 4); q = r * (1.0 if (i // 2) % 2 else .8); pts.append((math.cos(a) * q, math.sin(a) * q))
    o = slab([(px, pz) for px, pz in pts], 0, t, mat(m, .3, .5), .012); o.location = (x, y, z + (t if flat else 0)); o.rotation_euler.x = -math.pi / 2 if flat else 0
    h = cyl(x, y - (0 if flat else .02), z + (t * .9 if flat else 0), r * .38, .05, 'steel_dark', axis='z' if flat else 'y')
    return o


def stock(x, tier, w=1.5, y=3.6, h=2.9):
    """Bar and tube, sorted by nobody."""
    m = mat('amber', .4, wear=W1[tier]); rnd = random.Random(int(x * 3))
    for s in (-1, 1):
        box(x + s * w / 2, y + .25, 0, .12, .12, h, m, .02); box(x + s * w / 2, y, 0, .14, .9, .12, m, .02)
        for k in range(3): box(x + s * w / 2, y - .08, .75 + k * .8, .1, .66, .1, m, .02)
    for k in range(3):
        for i in range(5):
            r = rnd.uniform(.08, .125); px = -.02 + rnd.uniform(-.04, .12); c = ('copper', 'chrome', 'brass', 'steel_blue', 'red')[(i + k) % 5]; yy = y - .32 + i * .15; cyl(x + px, yy, .85 + k * .8 + r + .17 * (i % 2), r, w + .5, mat(c, .3, .45, wear=.3), axis='x', bevel=.01, seg=24)
            if (i + k) % 2: cyl(x + px - w / 2 - .25, yy, .85 + k * .8 + r + .17 * (i % 2), r * .6, .02, 'ink', axis='x')
    for i in range(3): o = box(x - .3 + i * .32, y + .1, .02, .24, .5, .5 + .1 * (i % 2), mat(('steel_blue', 'rust', 'steel')[i], .4, .3, wear=.5), .02)


def standing(x, tier, y=3.65, n=6):
    """Long stock on end in a bin."""
    box(x, y, 0, .95, .62, .8, mat('teal', .4, wear=W1[tier]), .05); box(x, y - .32, .3, .6, .03, .25, 'cream', .02); text('STOCK', x, y - .345, .35, .16, 'ink', .006)
    for i in range(n):
        c = ('copper', 'steel', 'brass', 'steel_blue', 'chrome', 'wood')[i % 6]; dx = -.34 + i * .68 / (n - 1); o = cyl(x + dx, y + .12 * (1 if i % 2 else -1), .1, .055 + .02 * (i % 3), 2.5 + .22 * ((i * 5) % 4), mat(c, .35, .4), seg=20); o.rotation_euler.y = math.radians((i - 2.5) * 1.6)


def hoist(x, y, x0, x1, tier, z=3.75, load=True):
    """A beam across the ceiling with a trolley and a hook."""
    m = mat('steel_blue', .4, wear=W1[tier], coat=.2); box((x0 + x1) / 2, y, z, x1 - x0, .28, .08, m, .02); box((x0 + x1) / 2, y, z + .08, x1 - x0, .08, .24, m, .01); box((x0 + x1) / 2, y, z + .3, x1 - x0, .28, .08, m, .02)
    box(x, y - .02, z - .3, .5, .42, .32, mat('red', .4, wear=W1[tier], coat=.3), .07); chain(x, y, z - .3, z - .85)
    ring(x, y - .02, z - 1.0, .1, .035, 'steel_dark')
    if load: gear(x, y - .1, z - 1.42, .42, 'brass' if tier > 1 else 'copper', False, .16); chain(x + .2, y - .1, z - .3, z - 1.7, .03)


def chain(x, y, z1, z0, s=.045, m='steel'):
    n = max(1, int((z1 - z0) / (s * 2.4)))
    for i in range(n): o = ring(x, y, z1 - (i + .5) * (z1 - z0) / n, s, s * .36, m, axis='y' if i % 2 else 'x'); o.scale = (1, 1.45, 1)


def cat(x, y, z, c='#e8903a', s=1.0):
    """Asleep. Has been all shift."""
    m, l = mat(c, .8), mat(mixc(c, '#fff3dc', .7), .8); ball(x, y, z + .15 * s, .26 * s, m, sx=1.2, sy=.8, sz=.68); ball(x + .24 * s, y - .1 * s, z + .15 * s, .15 * s, m, sz=.88)
    for d in (-.07, .08): o = cyl(x + (.24 + d) * s, y - .1 * s, z + .24 * s, .055 * s, .12 * s, m, r2=.005, bevel=0, seg=12)
    ball(x + .27 * s, y - .22 * s, z + .11 * s, .06 * s, l); ball(x + .27 * s, y - .275 * s, z + .125 * s, .016 * s, 'pink')
    for d in (-.05, .07): pipe([(x + (.24 + d - .025) * s, y - .238 * s, z + .185 * s), (x + (.24 + d) * s, y - .247 * s, z + .172 * s), (x + (.24 + d + .025) * s, y - .238 * s, z + .185 * s)], .008 * s, 'ink')
    pipe([(x - .28 * s, y, z + .1 * s), (x - .3 * s, y - .22 * s, z + .06 * s), (x + .02 * s, y - .28 * s, z + .055 * s), (x + .12 * s, y - .26 * s, z + .07 * s)], .05 * s, m, bend=.16)
    for d in (-.14, -.02, .1): ball(x + d * s, y, z + .27 * s, .1 * s, mat(mixc(c, '#6d3a1c', .5), .8), sx=.28, sy=1.7, sz=.6)


def grinder(x, tier, y=3.2):
    """A pedestal grinder."""
    k = dark(tier); cyl(x, y, 0, .32, .1, k); cyl(x, y, .1, .15, .95, green(tier)); cyl(x, y, 1.28, .24, .5, green(tier), axis='x', bevel=.07)
    for s in (-1, 1): cyl(x + s * .4, y, 1.28, .3, .13, mat('#8a8078', .9, wear=.6), axis='x', bevel=.02); cyl(x + s * .4, y + .04, 1.3, .33, .17, 'steel', axis='x', bevel=.03).scale.y = .9; box(x + s * .4, y - .34, 1.16, .2, .16, .05, 'chrome', .01)
    mark('spark', x - .4, y - .35, 1.3, .3, '#ffc04a')


def bandsaw(x, tier, y=3.3):
    """Two wheels and a ribbon of teeth."""
    g, k = green(tier), dark(tier); box(x, y, 0, 1.2, .9, .95, k, .07); box(x - .05, y - .05, .95, 1.4, 1.05, .1, 'steel', .02); box(x + .5, y + .05, 1.0, .3, .5, 1.5, g, .08); cyl(x + .02, y + .05, 2.75, .66, .42, g, axis='y', bevel=.1); cyl(x + .02, y - .18, 2.75, .5, .05, k, axis='y'); cyl(x + .02, y - .21, 2.75, .14, .05, shiny(tier), axis='y')
    box(x - .42, y - .05, 1.05, .03, .1, 1.65, 'chrome', .005); cyl(x, y - .47, .5, .3, .05, g, axis='y'); box(x - .3, y - .2, 1.05, .6, .35, .1, 'wood', .02); box(x + .45, y - .22, 1.9, .14, .05, .14, glow('red', 4), .02); mark('blink', x + .45, y - .25, 1.97, .07, 'red')


def tierextras(o, tier):
    if tier == 3:
        x, z = o + 3.2, 3.42
        for i, (dx, r, m) in enumerate(((-.62, .36, 'brass'), (0, .28, 'copper'), (.5, .24, 'steel'))): gear(x + dx, DEPTH - .16, z + (0, .1, -.02)[i], r, m, False)


def build(bays, tier):
    W, t = shell(bays, THEME, tier); o = BAY
    if bays == 1:
        drill(1.75, tier); bench(4.35, tier, 2.6); pegboard(4.2, 2.3, 2.3, 1.05, tier)
    elif bays == 2:
        drill(1.75, tier); bench(4.6, tier, 2.7); pegboard(4.55, 2.3, 2.7, 1.1, tier)
        lathe(o + 2.15, tier); hoist(o + 2.6, 2.9, o + .3, o + 5.7, tier); stock(o + 5.0, tier, 1.3)
    elif bays == 3:
        bench(1.95, tier, 2.7); pegboard(1.8, 2.3, 2.5, 1.1, tier); drill(4.85, tier)
        lathe(o + 2.1, tier); hoist(o + 2.6, 2.9, o + .4, 2 * o - .4, tier); grinder(o + 4.55, tier); standing(o + 5.55, tier)
        bandsaw(2 * o + 1.4, tier); stock(2 * o + 3.4, tier, 1.5); locker(2 * o + 5.2, m='red', w=.75, n=1 if tier == 1 else 2)
    else:
        bench(1.95, tier, 2.7); pegboard(1.8, 2.3, 2.5, 1.1, tier); drill(4.85, tier)
        lathe(o + 2.1, tier); hoist(o + 2.6, 2.9, o + .4, 2 * o - .4, tier); standing(o + 5.0, tier)
        bandsaw(2 * o + 1.75, tier); stock(2 * o + 3.9, tier, 1.5); grinder(2 * o + 5.6, tier)
        bench(3 * o + 1.9, tier, 2.6, seed=1); pegboard(3 * o + 1.9, 2.3, 2.7, 1.1, tier, 4); drill(3 * o + 4.7, tier)
    for b in range(bays):
        x = b * BAY; sh = 'red' if tier < 3 else 'brass'
        bell_lamp(x + 1.7, 1.7, .5, power=64, shade=sh); bell_lamp(x + 4.6, 1.7, .5, power=64, shade=sh)
        post(x + 1.25, 'work'); post(x + 3.0, 'hammer'); post(x + 4.8, 'work', flip=b % 2 == 1)
        if b == 1: tierextras(x + .6, tier)
        if tier > 1:        # keep behind the line
            box(x + 3.2, 1.72, 0, 5.4, .09, .014, mat('yellow', .6, wear=.5), 0)
        light(x + 3.2, .9, H - .25, (16, 32, 40)[tier - 1], '#fff0d8', 3.6, size_y=.6)
    front(crate, W - .6, .28, 0, .55, 'wood'); front(cat, W - .62, .26, .55, '#e8903a', .85)
