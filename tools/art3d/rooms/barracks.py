"""barracks: iron bunks made tight, a boxing ring, punchbags, and the table with the map on it."""
from rooms.things import *
from rooms.training_yard import bag, boxring, speedball, wallbars, weights

LOOK = {1: dict(wall='#b3a988', dado='#5b5f58', trim='#3b3a36', floor='#7a7060', plan='plates', ceil='#66614f', fill='#ffe2b0'),
        2: dict(wall='#a3a26e', dado='#34507a', trim='#24344c', floor='#857a68', plan='plates', ceil='#6f7358', fill='#ffe2b0'),
        3: dict(wall='#a6a868', dado='#2c4c80', trim='#1f3150', floor='#a5764a', plan='boards', ceil='#7d8260', fill='#ffe2b0')}
KHAKI, DRAB = '#8d9150', '#5b6638'
WEAR = {1: .9, 2: .5, 3: .25}


def army_bunk(x, k, tier, flip=False, y=3.3):
    """Two up, blankets folded square. Head to the left, or right when flipped."""
    d = -1 if flip else 1; w = 2.65; iron = mat({1: '#6b5f4c', 2: '#2f4a70', 3: '#2b4c80'}[tier], .4, .1, wear={1: .9, 2: .4, 3: .2}[tier], coat=.2); wr = {1: .6, 2: .35, 3: .2}[tier]
    for s in (-1, 1):
        px = x + s * w / 2; pipe([(px, y - .6, 0), (px, y - .6, 3.05), (px, y + .6, 3.05), (px, y + .6, 0)], .06, iron, .25)
        for z in (.78, 2.36, 2.72): cyl(px, y, z, .03, 1.2, iron, axis='y')
        for yy in (-.6, .6): cyl(px, y + yy, 0, .09, .06, 'rubber')
    for i, z in enumerate((.46, 2.0)):
        box(x, y - .6, z, w, .08, .12, iron, .02); box(x, y + .6, z, w, .08, .12, iron, .02); [cyl(x + (j - 4) * .28, y, z + .04, .018, 1.2, 'steel', axis='y', bevel=0) for j in range(9)]
        cloth(x, y, z + .1, w - .14, 1.16, mat('#e3d9bd', .9, wear=wr * .5), .17, .08); cloth(x - d * .95, y - .06, z + .28, .58, .88, mat('white', .9), .12, .14)
        b = {1: ['#8a7a58', '#7d6a48', '#6f6a5a', '#96805a'], 2: [KHAKI, '#6f8440', KHAKI, '#7f8a48'], 3: ['#b8392c', '#2f62a8', '#b8392c', '#2f62a8']}[tier][(k * 2 + i) % 4]; cloth(x + d * .2, y - .02, z + .2, 1.72, 1.24, mat(b, .95, wear=wr), .12, .1); box(x + d * .2, y - .63, z + .06, 1.6, .04, .27, mat(b, .95, wear=wr), .015); box(x - d * .52, y - .645, z + .06, .16, .035, .27, mat('cream', .95), .012); box(x + d * .92, y - .645, z + .06, .1, .035, .27, mat('red' if k % 2 else 'amber', .9), .01)
        for j, c in enumerate((b, 'cream', b)): box(x + d * 1.02, y - .1, z + .36 + j * .085, .5, .8, .08, mat(mixc(c, 'cream', .12 * j), .95), .035)
        box(x - d * (w / 2 - .32), y - .66, z + .06, .3, .03, .22, mat('#e8dcae', .6), .01); text(str(k * 2 + i + 1), x - d * (w / 2 - .32), y - .68, z + .1, .2, 'ink', .004)
    lx = x + d * (w / 2 - .3)      # ladder hooked over the foot
    for s in (-.16, .16): pipe([(lx + s, y - .72, .05), (lx + s, y - .72, 2.3), (lx + s, y - .6, 2.38)], .03, iron, .05)
    for j in range(5): cyl(lx, y - .72, .35 + j * .4, .025, .32, 'steel', axis='x')
    if tier == 3: [(cyl(x - d * .7, DEPTH - .1, z, .07, .1, 'brass', axis='y'), ball(x - d * .7, DEPTH - .22, z, .1, glow('#ffcf80', 7)), light(x - d * .7, DEPTH - .5, z, 6, '#ffc070', .12, 'POINT')) for z in (1.35, 2.95)]
    # what hangs off the end of it
    hx = x - d * (w / 2); helmet(hx, y - .62, 3.08) if k % 2 == 0 else None


def helmet(x, y, z, m='#6d7a40'):
    c = mat(m, .5, wear=.3); dome(x, y, z, .24, c, .85); cyl(x, y, z - .01, .28, .035, c); pipe([(x - .2, y - .14, z), (x - .1, y - .24, z - .14), (x + .1, y - .24, z - .14), (x + .2, y - .14, z)], .014, 'leather')


def footlocker(x, y, n=1, open_=False, w=1.05, c='#6d7a40'):
    """Everything you own goes in here. It is not a big box."""
    m = mat(c, .5, wear=.55); box(x, y, .02, w, .56, .36, m, .035); box(x, y, .37, w + .03, .59, .11, mat(mixc(c, 'cream', .1), .5, wear=.5), .035)
    for s in (-1, 1): box(x + s * w * .36, y - .285, .03, .08, .03, .42, 'brass', .01); [box(x + s * w / 2, y - .27 * q, .04, .06, .06, .34, 'steel_dark', .015) for q in (-1, 1)]
    box(x, y - .3, .3, .14, .04, .13, 'brass', .015); text(str(n), x - w * .2, y - .295, .1, .18, 'cream', .004)


def roster(x, z=1.95, w=1.35, h=1.5, tier=1):
    """Who runs, who climbs, and who peels potatoes."""
    y = DEPTH; box(x, y - .05, z, w, .1, h, mat('wood', .5, wear=.4), .035); box(x, y - .11, z + .07, w - .14, .03, h - .14, mat('#35443a', .85, wear=.4), .01); text('DRILL', x, y - .135, z + h - .38, .3, mat('#f3e8c4', .8), .006)
    rows = 5; q = lambda j: z + h - .58 - j * .175; r = random.Random(4)
    many([(x, y - .135, z + h - .47, w - .3, .012, .018, 0, 0)] + [(x - w * .24 + r.uniform(-.03, .03), y - .135, q(j), w * .32, .012, .05, 0, 0) for j in range(rows)] + [(x + (.08 + k * .17) * w, y - .135, q(j), .12, .012, .12, 0, 1 if (j * 2 + k * 3) % 4 else 2) for j in range(rows) for k in range(3)], [mat('#d9d0b0', .9), mat('#6f8a5a', .8), mat('amber', .8)], 0)
    cyl(x + w * .4, y - .16, z + .02, .022, .22, 'white', axis='x')


def kit_lockers(x, n, tier):
    """A row of steel doors with somebody's number on each, and kit on the top."""
    c = {1: '#7b7768', 2: '#3a5a88', 3: '#33609a'}[tier]; w = .86
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * (w + .02); locker(cx, m=c if not (tier == 1 and i == 2) else '#8a5a40', w=w, h=2.7); box(cx, DEPTH - .8, 2.02, .3, .03, .2, 'cream', .01); text(str(i + 1), cx, DEPTH - .82, 2.05, .19, 'ink', .004)
    y = DEPTH - .42; z = 2.78
    for i in range(n if tier > 1 else 2):
        cx = x + (i - (n - 1) / 2) * (w + .02)
        if i % 2 == 0: helmet(cx, y, z + .03)
        else: box(cx, y, z, .62, .4, .42, mat('#8a7a48', .85, wear=.4), .1, seg=4); cyl(cx, y - .02, z + .5, .11, .66, mat('#a08a5a', .9), axis='x')


def map_board(x, tier, w=4.0, h=1.95, z=1.95):
    """The country round the silo: hills, a road, and a pin for every place somebody has been."""
    y = DEPTH; sheet, ink_, land = {1: ('#d9c79a', '#8a6a48', '#b9b07a'), 2: ('#2f5486', '#cfe0ea', '#3f6b95'), 3: ('#2a5590', '#e6f0f2', '#3f74a4')}[tier]
    box(x, y - .06, z, w, .12, h, mat('wood_dark', .5, wear=WEAR[tier]) if tier < 3 else mat('brass', .3, .6), .04); f = y - .13; box(x, f, z + .1, w - .2, .03, h - .2, mat(sheet, .85, wear=.4 if tier == 1 else .15), .01)
    a, b = w - .3, h - .3; X = lambda u: x - a / 2 + a * u; Z = lambda v: z + .15 + b * v; f -= .02
    for cx, cz, r in ((.2, .62, .2), (.72, .36, .23), (.55, .82, .11)):
        for k, q in enumerate((1, .68, .36)): ring(X(cx), f, Z(cz), r * b * q * 1.6, .012, mat(ink_, .9)).scale.x = 1.45
    slab([(X(0), Z(0)), (X(.34), Z(0)), (X(.4), Z(.16)), (X(.22), Z(.3)), (X(.08), Z(.2)), (X(0), Z(.26))], f, .012, mat(land, .9), 0)
    pipe([(X(.02), f - .01, Z(.42)), (X(.3), f - .01, Z(.3)), (X(.48), f - .01, Z(.52)), (X(.8), f - .01, Z(.68)), (X(.98), f - .01, Z(.6))], .022, mat('amber', .8), .3); pipe([(X(.48), f - .01, Z(.52)), (X(.56), f - .01, Z(.14)), (X(.9), f - .01, Z(.1))], .018, mat('red', .8), .2)
    cyl(X(.48), f - .02, Z(.52), .11, .03, 'red', axis='y'); ring(X(.48), f - .03, Z(.52), .16, .02, 'cream')
    for u, v, c in ((.2, .62, 'yellow'), (.72, .36, 'red'), (.8, .72, 'yellow'), (.12, .22, 'red'), (.9, .14, 'yellow'), (.58, .84, 'mint'))[:2 + tier * 2]: cyl(X(u), f - .06, Z(v), .012, .1, 'chrome', axis='y', bevel=0); ball(X(u), f - .12, Z(v), .05, mat(c, .4)); slab([(X(u), Z(v)), (X(u) + .16, Z(v) + .07), (X(u), Z(v) + .14)], f - .13, .01, mat(c, .8), 0)
    if tier > 1:
        for s in (-1, 1): lamp_arm(x + s * w * .27, z + h, 3.95, 12)


def map_table(x, tier, y=2.5, w=3.3):
    """The plan, with a painted block for everybody on watch."""
    h = 1.0; m = mat({1: '#8d7355', 2: 'wood', 3: '#8f5a30'}[tier], .5, wear=WEAR[tier], coat=.2)
    if tier == 1: [crate(x + s * 1.1, y, 0, .88, '#9a7b50') for s in (-1, 1)]
    else: box(x, y, .1, w - .5, .8, h - .2, mat({2: '#34507a', 3: '#2c4c80'}[tier], .5, wear=WEAR[tier], coat=.2), .05); [box(x + (i - 1) * .92, y - .42, .22, .82, .05, .56, mat({2: '#4a6a96', 3: '#3b64a0'}[tier], .45, wear=WEAR[tier]), .03) for i in range(3)]; [box(x + (i - 1) * .92, y - .46, .48, .3, .04, .06, 'brass', .015) for i in range(3)]
    box(x, y, h - .1, w, 1.15, .12, m, .04); box(x - .1, y, h + .02, w - .7, .95, .015, mat('#cfd8a8' if tier > 1 else '#d9c79a', .9), .004)
    for dx, dy, c in ((-.9, .1, 'red'), (-.6, -.2, 'navy'), (-.2, .2, 'navy'), (.25, -.1, 'red'), (.6, .15, 'yellow'), (.85, -.25, 'navy')): cyl(x + dx, y + dy, h + .03, .07, .1, mat(c, .5)); ball(x + dx, y + dy, h + .19, .06, mat(c, .5))
    slab([(x - .3, h + .1), (x + .15, h + .03), (x + .15, h + .07), (x - .3, h + .14)], y - .35, .04, 'brass', .005); mug(x + 1.35, y - .25, h + .02, 'red', 1.2); cyl(x - 1.35, y + .1, h + .1, .07, .9, 'paper', axis='y'); cyl(x - 1.35 + .16, y + .1, h + .1, .07, .9, mat('sky'), axis='y')


def banner(x, z0, z1, c='#2f5086', w=1.0, sign_=0):
    """Long cloth from the ceiling with three chevrons on it."""
    y = DEPTH - .12; cyl(x, y - .04, z1, .035, w + .24, 'brass', axis='x'); [ball(x + s * (w / 2 + .14), y - .04, z1, .06, 'brass') for s in (-1, 1)]
    slab([(x - w / 2, z1), (x - w / 2, z0), (x, z0 + .28), (x + w / 2, z0), (x + w / 2, z1)], y - .05, .03, mat(c, .92, wear=.2), .008); k = w * .3
    for i in range(3): q = z0 + .62 + i * .3; slab([(x - k, q), (x, q + .22), (x + k, q), (x + k, q + .14), (x, q + .36), (x - k, q + .14)], y - .08, .03, mat('yellow' if i < 2 else 'cream', .8), .005)


def painted(s, x, z, size, tier, y=DEPTH - .07):
    """Big letters straight on the wall."""
    text(s, x, y, z, size, glow('#efe6c6', .55, dark='#8d8468') if tier < 3 else mat('#23426f', .7), .01)


def build(bays, tier):
    W, t = shell(bays, LOOK[tier], tier, beams=False); ribs((0, 4.95, 11.0, 17.6, 20.8, 26.0, W), mat(t['trim'], .7, wear=WEAR[tier])); wash({1: 26, 2: 62, 3: 80}[tier], '#fff0d0')
    if tier == 3: best(W, ('#efe4bf', '#7c8a44'))
    if tier == 2: box(W / 2, DEPTH - .015, 1.6, W, .03, .09, mat('#a8503a', .6), 0)
    if tier == 3:       # a pale frieze over the olive, and a brass rail between them
        box(W / 2, DEPTH - .02, 3.28, W, .04, H - 3.28, mat('#efe3bd', .8, wear=.15), 0); box(W / 2, DEPTH - .05, 3.22, W, .1, .08, mat('brass', .3, .5), .02); box(W / 2, DEPTH - .015, 1.6, W, .03, .1, mat('#c8402f', .6), 0)
        for x_ in (0, W): box(x_ + (.02 if x_ == 0 else -.02), DEPTH / 2, 3.28, .04, DEPTH, H - 3.28, mat('#efe3bd', .8, wear=.15), 0)
    # training: lockers, the ring, bags, bars and weights
    kit_lockers(2.95, 4, tier); boxring(8.0, tier, 4.9); wallbars(12.75, 2.6, 3.7); bag(11.75, 1.95, 1.25, 1.5, .38, {1: '#8a5038', 2: 'red', 3: 'red'}[tier]); bag(13.85, 2.05, 1.35, 1.4, .36, {1: '#7a6a50', 2: '#34507a', 3: '#2f62a8'}[tier]) if tier > 1 else None
    weights(16.1, 3.45) if tier > 1 else footlocker(16.0, 3.5, 7, c='#7b7355')
    # the watch: the map and its table
    map_board(23.5, tier); map_table(23.5, tier)
    # bunks in a row, and the stove at the end of them
    for i, x in enumerate((28.0, 31.0, 34.0)): army_bunk(x, i, tier); footlocker(x - .3, 2.15, i + 1, c={1: '#7b7355', 2: '#6d7a40', 3: '#6f8238'}[tier]) if tier > 1 or i != 1 else None
    stove(37.0, tier, 3.1)
    painted('KEEP WATCH', 31.0, 3.6, .62, tier) if tier > 1 else None
    if tier == 1:
        for x in (3.0, 8.0, 14.2, 21.0, 25.9, 33.0): bulb(x, 1.7, .6, 92)
    else:
        for x in (4.95, 11.0, 16.2, 21.0, 25.9, 36.0): bell_lamp(x, 1.7, .62, '#ffd48e', 95 if tier == 2 else 105, '#2f4a70' if tier == 2 else '#c99a3f', .44)
        roster(9.9, 2.15, 1.35, 1.5, tier); banner(6.4, 2.3, 4.05, '#34507a' if tier == 2 else '#b8392c'); banner(26.95, 2.5, 4.05, '#b8392c', .8) if tier == 3 else None
        speedball(15.2, 2.5) if tier == 3 else None
    if tier == 3:
        for a, b in ((5.2, 10.8), (11.2, 17.4)): pennants(a, b)
        trophies(16.4, 3.3, 3)
        runner(31.0, 1.75, 8.4, .7, '#2f62a8', 'amber'); bulbs(27.6, 35.6, 2.2, 4.38, 16, .1); potplant(21.4, 3.5, 0, 2.0, '#2c4c80', seed=4); cat(35.7, 2.4, 0, 1.1)
    front(footlocker, 1.0, .25, 9, w=.9) if tier > 1 else front(crate, .95, .2, s=.45)
    # sixteen on watch when it is full
    P = [(3.3, 'tend', 0), (5.2, 'talk', 0), (6.9, 'talk', 1), (10.6, 'tend', 0), (15.2, 'work', 0), (22.9, 'work', 0), (28.6, 'work', 0), (35.6, 'tend', 0)]
    if tier > 1: P += [(1.6, 'read', 0), (24.6, 'read', 1), (30.6, 'tend', 0), (33.2, 'talk', 0)]
    if tier > 2: P += [(12.9, 'tend', 0), (16.9, 'carry', 1), (21.3, 'idle', 0), (37.2, 'idle', 1)]
    for x, a, f in P: post(x, a, flip=bool(f))


def pennants(x0, x1, z=4.0, y=2.4):
    """Little flags from wall to wall."""
    n = int((x1 - x0) / .46); pipe([(x0, y, z + .12), ((x0 + x1) / 2, y, z - .1), (x1, y, z + .12)], .015, 'cream', bend=3)
    for i in range(n): u = (i + .5) / n; cx = x0 + (x1 - x0) * u; zz = z + .1 - .2 * (1 - abs(2 * u - 1)); slab([(cx - .16, zz), (cx, zz - .3), (cx + .16, zz)], y, .02, mat(['#b8392c', 'cream', '#2f62a8', 'yellow'][i % 4], .8), 0)
