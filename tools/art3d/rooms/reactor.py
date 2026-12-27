"""reactor: a glowing core as tall as the room, gripped by orange claws, with its control desk and fuel."""
import bmesh

import kit
from props import *
from rooms.generator_hall import paint, rivets, stripes, plate, mug, extinguisher

LOOK = dict(wall='#86a3a4', dado='#41616b', trim='#2a3b49', floor='#6d7a80', plan='plates', ceil='#4a5862', fill='#e6f6f2')
CORE = '#7ff2e2'


def band(x, y, z, r, h, a='yellow', b='ink', n=26):
    """Warning stripes round an upright drum."""
    cyl(x, y, z, r, h, mat(a, .5, wear=.45), bevel=.02)
    def make(bm):
        for i in range(n):
            q = [(i / n + d) * 2 * math.pi for d in (0, .25 / n, .5 / n)]; s = .55 / n * 2 * math.pi
            for j in range(2):
                c = [(q[j], .015), (q[j + 1], .015), (q[j + 1] + s, h - .015), (q[j] + s, h - .015)]
                bm.faces.new([bm.verts.new((x + (r + .012) * math.cos(k), y + (r + .012) * math.sin(k), z + v)) for k, v in c])
    kit._add(kit._mesh('band', make), b, smooth=False)


def claw(x, y, ang, k, m, top):
    """One of the arms that hold the core: a C cut from thick plate, turned about the core."""
    o = slab([(1.0 * k, .42), (1.78 * k, .42), (1.78 * k, 1.0), (1.46 * k, 1.5), (1.46 * k, top - 1.15), (1.72 * k, top - .7), (1.72 * k, top - .2), (1.5 * k, top), (.9 * k, top), (.9 * k, top - .34), (1.28 * k, top - .5), (1.2 * k, top - 1.0), (1.2 * k, 1.35), (1.3 * k, .85), (1.0 * k, .8)], 0, .36, m, .06)
    a = math.radians(ang); o.location = (x + math.sin(a) * .18, y - math.cos(a) * .18, 0); o.rotation_euler = (0, 0, a)


def core(x, tier, k=1.0, y=2.65):
    """The hero. k scales it sideways; it always fills the height."""
    st = (3.2, 4.6, 6.5)[tier - 1]; steel = mat('steel', .32, .45, wear=(.6, .3, .15)[tier - 1]); dark = mat('steel_dark', .4, .4, wear=.4); arm = paint('#e8792f', tier); shellm = paint('cream', tier, dull='#8a7a68')
    trim = mat('brass', .28, .7) if tier == 3 else dark; r = .82 * k; top = 3.72
    cyl(x, y, 0, 2.05 * k, .2, mat('concrete_dark', .8, wear=.6)); band(x, y, .18, 1.92 * k, .22); cyl(x, y, .38, 1.8 * k, .1, dark)
    ring(x, y, .5, 1.1 * k, .05, glow(CORE, st), axis='z')
    # bottom and top heads
    cyl(x, y, .42, 1.08 * k, .5, shellm, bevel=.1); cyl(x, y, .9, .96 * k, .14, trim)
    cyl(x, y, top - .72, .96 * k, .14, trim); cyl(x, y, top - .6, 1.08 * k, .42, shellm, bevel=.1); cyl(x, y, top - .2, .7 * k, .3, dark)
    rivets([(x + 1.0 * k * math.cos(q), y - 1.0 * k * math.sin(q), z) for z in (.97, top - .65) for q in [i * .33 + .1 for i in range(10)]], .04, 'brass')
    rivets([(x + 1.09 * k * math.cos(q), y - 1.09 * k * math.sin(q), z) for z in (.66, top - .4) for q in [i * .52 for i in range(7)]], .055, dark)
    # the glass, and the rods burning in it
    cyl(x, y, 1.0, r, top - 1.7, glass('#c9fff6', .10), bevel=0)
    cyl(x, y + .1, 1.0, r * .8, top - 1.7, glow('#28b7aa', st * .28), bevel=0)
    for i, (dx, dy) in enumerate([(0, -.42), (-.42, -.22), (.42, -.22), (-.62, .1), (.62, .1)]):
        cyl(x + dx * k, y + dy * k - .1, 1.0, .1 * k + (.03 if i == 0 else 0), top - 1.7, glow('#d8fff8' if i == 0 else '#9ff7ea', st * (1.5 if i == 0 else 1)), bevel=0)
    for i in range(3): ring(x, y, 1.42 + i * (top - 2.5) / 2, r + .03, .035, steel, axis='z')
    light(x, y - 1.35 * k, 2.1, (45, 65, 90)[tier - 1], CORE, .7, 'POINT'); light(x, 1.0, H - .5, (16, 22, 30)[tier - 1], CORE, 1.5)
    light(x, DEPTH - .5, 1.5, (30, 45, 65)[tier - 1], CORE, .8, 'POINT')            # its halo on the wall behind
    mark('bubble', x, y - r, 1.1, r * .7, CORE); mark('lamp', x, y - r, 2.0, 1.3 * k, CORE)
    # claws and the containment ring between them
    for a in (-28, 208, 28, 152): claw(x, y, a, k, arm, top)
    for z in (1.75, 2.45) if tier > 1 else (2.1,):
        ring(x, y, z, 1.42 * k, .075, steel, axis='z')
        for i in range(7):
            q = math.radians(-20 - i * 23.3); cx, cy = x + 1.42 * k * math.cos(q), y + 1.42 * k * math.sin(q)
            if tier == 3 or i % 3 == 0: ball(cx, cy - .06, z, .06, glow('amber', 5)); mark('blink', cx, cy - .1, z, .06, 'amber') if i % 3 == 0 else None
    # control rod drives going up through the ceiling
    for i, dx in enumerate((-.5, -.25, 0, .25, .5)):
        h = (.0, .16, .06, .2, .04)[i]; cyl(x + dx * k, y - .1 - .12 * (2 - abs(i - 2)), top + .05, .075 * k, H - top, mat('chrome', .2, .7)); cyl(x + dx * k, y - .1 - .12 * (2 - abs(i - 2)), top + .08 + h, .11 * k, .13, mat('red', .35, coat=.4))
    mark('steam', x + 1.2 * k, y - .4, top - .1, .3)


def trefoil(x, y, z, r=.42):
    """The three-bladed warning sign on a yellow disc."""
    cyl(x, y, z, r, .06, mat('yellow', .4, wear=.35), axis='y'); ring(x, y - .03, z, r * .93, .02, 'ink'); cyl(x, y - .05, z, r * .16, .03, 'ink', axis='y', bevel=0)
    for k in range(3):
        a0 = math.radians(60 + 120 * k); pts = [(a0 + (j / 6) * math.radians(60)) for j in range(7)]
        slab([(x + math.cos(a) * r * .27, z + math.sin(a) * r * .27) for a in pts] + [(x + math.cos(a) * r * .8, z + math.sin(a) * r * .8) for a in reversed(pts)], y - .055, .02, 'ink', 0)


def gantry(x0, x1, tier, z=2.42, y=3.6):
    """A walkway high on the back wall."""
    dark = mat('steel_dark', .5, .3, wear=.4); am = paint('amber', tier); n = max(2, round((x1 - x0) / 1.1) + 1)
    box((x0 + x1) / 2, y, z, x1 - x0, 1.0, .09, dark, .02); box((x0 + x1) / 2, y - .5, z - .1, x1 - x0, .08, .26, am, .02)
    for i in range(n):
        x = x0 + .05 + (x1 - x0 - .1) * i / (n - 1); cyl(x, y - .5, z + .1, .035, .75, am); pipe([(x, y - .45, z), (x, DEPTH, z - .55)], .04, dark)
    for h in (.45, .85): pipe([(x0, y - .5, z + h), (x1, y - .5, z + h)], .035, am)


def ladder(x, tier, z1=2.5, y=3.0):
    for s in (-1, 1): cyl(x + s * .22, y, 0, .035, z1 + .75, paint('amber', tier))
    for i in range(int(z1 / .28)): pipe([(x - .22, y, .25 + i * .28), (x + .22, y, .25 + i * .28)], .025, 'steel')


def status(x, tier, w=2.3, z=2.3, y=DEPTH - .14):
    """The big board: the core drawn in light, bars either side of it."""
    box(x, y, z, w, .2, 1.45, mat('#1c2a33', .4), .06); box(x, y - .08, z - .06, w + .14, .06, .1, 'steel', .02); box(x, y - .08, z + 1.41, w + .14, .06, .1, 'steel', .02); g = glow(CORE, 3)
    for q in range(-2, 3):                                        # a honeycomb of fuel cells, one or two running warm
        for r in range(-2, 3):
            if abs(q + r) > 2: continue
            cx, cz = x + (q + r / 2) * .235, z + .72 + r * .203; hot = (q, r) in ((1, -1), (-1, 2), (2, -2)); mid = q == r == 0
            cyl(cx, y - .12, cz, .118, .03, glow('#f2fffc' if mid else 'amber' if hot else CORE, 5 if mid else 3), axis='y', seg=6, bevel=.01)
    for s in (-1, 1):
        for i in range(5):
            h = (.35, .7, .5, .85, .6)[(i * 2 + (s > 0)) % 5]; box(x + s * (.74 + i * .1), y - .11, z + .24, .06, .03, h, glow('amber' if i % 3 == 1 else CORE, 2.6), .005)
    mark('screen', x, y - .14, z + .72, w * .45, 'mint'); light(x, y - .7, z + .6, 9, CORE, .8, 'POINT')


def fuel_rack(x, tier, n=5, y=3.65):
    """Spare rods standing in a cradle, each with a lit window."""
    w = n * .36 + .25; box(x, y, 0, w, .8, .3, paint('steel_blue', tier), .05); stripes(x, y - .42, .06, w - .1, .17)
    for z in (.95, 1.75): box(x, y + .05, z, w, .5, .1, paint('amber', tier), .03)
    for i in range(n):
        cx = x - (n - 1) * .18 + i * .36
        if tier == 1 and i == n - 2: continue
        cyl(cx, y - .05, .28, .13, 1.95, mat('steel', .3, .5, wear=.3)); cyl(cx, y - .05, 2.2, .09, .16, paint('orange', tier)); box(cx, y - .175, 1.13, .1, .05, .5, glow(CORE, 3.5), .02)
    light(x, y - .8, 1.4, 6, CORE, .5, 'POINT')


def vessel(x, tier, y=3.0, r=.95):
    """A steam drum, cream with orange hoops, tied to the core by fat pipes."""
    c = paint('cream', tier, dull='#8a7a68'); d = mat('steel_dark', .4, .4, wear=.4); o = paint('#e8792f', tier)
    cyl(x, y, 0, r + .15, .25, mat('concrete_dark', .8, wear=.6)); cyl(x, y, .22, r, 2.45, c, bevel=.06); dome(x, y, 2.66, r, c, .6); cyl(x, y, 3.2, .3, .16, d); cyl(x, y, 3.3, .2, 1.2, mat('steel', .3, .5))
    for z in (.4, 1.45, 2.5): cyl(x, y, z, r + .04, .13, o)
    rivets([(x + (r + .05) * math.cos(q), y - (r + .05) * math.sin(q), z) for z in (.465, 1.515, 2.565) for q in [i * .35 + .1 for i in range(9)]], .035, d)
    cyl(x, y - r + .02, 2.05, .3, .14, d, axis='y'); cyl(x, y - r - .06, 2.05, .23, .03, glow('#ffb347', 3), axis='y'); gauge(x - .02, y - r - .02, .95, .26, 70); mark('steam', x, y - .2, 3.4, .35)


def desk(x, tier, w=2.2, screens=2, y=2.7, flip=1):
    """The control desk, with somebody's tea on it."""
    console(x, y, w, 'steel_blue' if tier < 3 else 'cream', screens, 'mint'); mug(x + flip * (w / 2 - .14), y - .3, 1.0, 'orange', .9)


def overhead(W, tier):
    """Fat coolant mains under the ceiling."""
    pipe([(0, 3.75, 3.95), (W, 3.75, 3.95)], .13, mat('teal', .35, .3, wear=.4)); pipe([(0, 3.95, 3.6), (W, 3.95, 3.6)], .07, mat('orange', .35, .2, wear=.4))
    n = max(2, round(W / 1.9))
    for i in range(n): x = W * (i + .5) / n; box(x, 3.85, 3.5, .1, .5, .9, 'steel_dark', .02); cyl(x + .5, 3.75, 3.95, .19, .1, 'steel_dark', axis='x')


def build(bays, tier):
    W, t = shell(bays, LOOK, tier)
    dark = mat('steel_dark', .4, .4, wear=.4); cool = mat('teal', .35, .3, wear=.4); lamps = dict(color='#fff0d2', power=(50, 60, 70)[tier - 1])
    def loop(a, b, z): pipe([(a, 2.7, z), (b, 2.7, z)], .2, cool); [cyl(q, 2.7, z, .29, .12, dark, axis='x') for q in (a + (b - a) * .3, a + (b - a) * .85)]
    overhead(W, tier)
    if bays == 1:
        gantry(0, W, tier); core(2.75, tier, .84); desk(5.1, tier, 1.3, 1, 3.0);
        tube_lamp(5.0, 1.8, 1.4, **lamps); tube_lamp(.95, 1.8, .8, **lamps)
        post(1.15, 'tend'); post(4.15, 'read', flip=True); post(5.5, 'work', flip=True)
    elif bays == 2:
        gantry(0, 6.2, tier); core(3.5, tier); status(9.0, tier, 2.5); desk(8.95, tier, 2.6, 2); fuel_rack(11.45, tier, 4); ladder(5.95, tier)
        trefoil(1.15, DEPTH - .1, 1.75, .36)
        tube_lamp(9.4, 1.6, 2.6, **lamps); tube_lamp(1.0, 1.6, 1.0, **lamps); extinguisher(7.05)
        post(1.1, 'tend'); post(2.45, 'read'); post(5.1, 'work', flip=True); post(8.0, 'work'); post(9.7, 'talk', flip=True); post(11.4, 'tend')
        rail(.5, 2.4)
    elif bays == 3:
        gantry(5.6, 13.6, tier); core(9.6, tier, 1.12)
        status(3.3, tier, 2.6); desk(3.3, tier, 2.8, 3); fuel_rack(1.25, tier, 2) if tier > 1 else None; trefoil(5.35, DEPTH - .1, 2.6, .4); extinguisher(5.35, 1.3)
        loop(11.0, 14.6, 1.2); vessel(15.3, tier); fuel_rack(17.6, tier, 4); ladder(13.35, tier)
        tube_lamp(3.3, 1.6, 2.8, **lamps); tube_lamp(15.9, 1.6, 2.8, **lamps)
        for x in (2.2, 4.0): post(x, 'work', flip=x > 3)
        post(5.6, 'read'); post(7.0, 'tend'); post(8.35, 'read'); post(11.9, 'tend', flip=True); post(13.6, 'work'); post(15.4, 'read'); post(17.6, 'tend')
        rail(7.4, 9.0); rail(10.2, 11.8)
    else:
        gantry(5.4, 11.4, tier); gantry(14.2, 20.2, tier); core(8.4, tier, 1.05); core(17.2, tier, 1.05)
        status(2.9, tier, 2.4); desk(3.0, tier, 2.6, 2); trefoil(5.0, DEPTH - .1, 2.6, .36); extinguisher(5.0, 1.3)
        status(12.8, tier, 1.9, y=DEPTH - .4); fuel_rack(12.8, tier, 4, 3.5); vessel(22.4, tier); fuel_rack(24.4, tier, 2)
        loop(18.6, 21.6, 1.2); ladder(11.2, tier); ladder(14.4, tier)
        tube_lamp(3.0, 1.6, 2.6, **lamps); tube_lamp(12.8, 1.6, 2.2, **lamps); tube_lamp(22.6, 1.6, 2.6, **lamps)
        post(2.0, 'work'); post(3.8, 'talk', flip=True); post(5.2, 'read'); post(6.6, 'tend'); post(7.95, 'read'); post(10.4, 'work', flip=True)
        post(15.1, 'work'); post(17.7, 'read', flip=True); post(19.1, 'tend', flip=True); post(20.6, 'work'); post(22.0, 'tend'); post(24.0, 'read', flip=True)
        rail(6.6, 8.0); rail(17.6, 19.0)
