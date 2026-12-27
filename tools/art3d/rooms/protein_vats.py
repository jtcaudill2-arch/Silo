"""protein_vats: tall glass vats of bubbling broth, and the press that makes cakes of it."""
from props import *
from rooms.foundry import fire, ring

THEME = dict(wall='#e6d3a8', dado='#8a4a5c', trim='#56303f', floor='#a08d84', plan='tiles', ceil='#8a7368', fill='#ffe6c0')
BROTH = dict(beef=('#cc7460', '#f0ab94', '#8a4038', 'BEEF'), greens=('#9bc742', '#d8ee8e', '#5d8c2c', 'GREENS'), other=('#9f79c4', '#d6bdec', '#6a4691', 'OTHER'), corn=('#eeb445', '#fbe08e', '#b8762a', 'SOUP'))


def blobs(items, m):
    """Many balls as one object: [(x, y, z, r) or (x, y, z, r, squash), ...]."""
    def make(bm):
        for it in items:
            x, y, z, r = it[:4]; q = it[4] if len(it) > 4 else 1
            for v in bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=12, radius=r)['verts']: v.co = Vector((v.co.x + x, v.co.y + y, v.co.z * q + z))
    o = bpy.data.objects.new('blobs', bpy.data.meshes.new('blobs')); bm = bmesh.new(); make(bm); bm.to_mesh(o.data); bm.free()
    bpy.context.scene.collection.objects.link(o); o.data.materials.append(as_mat(m))
    for p in o.data.polygons: p.use_smooth = True
    o['fg'] = Room.fg
    return o


def vat(x, r, kind, tier, y=3.1, top=3.25, level=.86, duck=False, seed=1):
    """A glass cylinder of broth on a fat foot, a motor on its lid turning the paddle inside."""
    c, pale, deep, name = BROTH[kind]; rnd = random.Random(seed); z0 = .62; level = .72 if duck else level; h = top - z0; lv = z0 + h * level
    metal = mat({1: '#8c7a72', 2: '#b9c3c6', 3: 'brass'}[tier], .35, .35, wear={1: .8, 2: .3, 3: .15}[tier])
    # foot
    cyl(x, y, 0, r + .2, .16, 'steel_dark'); cyl(x, y, .14, r + .1, .36, mat('plum' if tier > 1 else 'rust', .4, wear=.5, coat=.3), r2=r + .02); cyl(x, y, .48, r + .12, .16, metal)
    for k in range(9):
        a = math.pi * (1 + (k + .5) / 9); ball(x + math.cos(a) * (r + .13), y + math.sin(a) * (r + .13), .56, .035, 'steel')
    # broth, with bubbles and lumps against the glass
    cyl(x, y, z0, r - .05, lv - z0, liquid(c, .85), bevel=.02, seg=56)
    def on(a, z, q, inside=.45): return (x + math.cos(a) * (r - .05 - q * inside), y + math.sin(a) * (r - .05 - q * inside), z, q)
    pts = [on(math.radians(rnd.uniform(205, 335)), z0 + .12 + (lv - z0 - .25) * k / 16, rnd.uniform(.035, .07) * (1 + k / 11)) for k in range(17)]
    blobs(pts, liquid(pale, 1.3))
    lumps = [on(math.radians(a), z0 + (lv - z0) * f, q, .55) + (s,) for a, f, q, s in ((232, .22, .17, .7), (300, .12, .2, .75), (262, .5, .15, .8), (318, .62, .17, .7), (222, .78, .13, .8))]
    blobs(lumps, liquid(deep, .5))
    # the paddle, half seen through it
    for f, d in ((.34, 1), (.72, -1)):
        q = box(x, y - r + .1, z0 + (lv - z0) * f, r * 1.05, .12, .15, liquid(mixc(deep, c, .35), .6), .06); q.rotation_euler.y = math.radians(9 * d)
    # foam
    foam = [(x + math.cos(a) * (r - .22) * q, y + math.sin(a) * (r - .22) * q, lv + rnd.uniform(-.02, .05), rnd.uniform(.12, .21), .8) for q, n in ((1, 15), (.5, 7)) for a in (i * math.tau / n for i in range(n))]
    blobs(foam, liquid(pale, .75))
    cyl(x, y, lv, .06, top - lv, 'chrome')
    if duck:
        gy = y - r + .3; g = mat('yellow', .3, coat=.6)       # somebody's duck
        ball(x + .1, gy, lv + .24, .2, g, sx=1.25, sz=.85); ball(x + .25, gy - .02, lv + .48, .14, g); ball(x + .41, gy - .03, lv + .46, .065, 'orange', sx=1.3, sz=.6); ball(x + .3, gy - .15, lv + .52, .026, 'ink'); ball(x - .16, gy, lv + .32, .08, g, sx=1.4)
    cyl(x, y, z0, r, h, glass('#dff0ea', .10), bevel=.01, seg=56)
    for a, w_, g in ((228, .07, .62), (240, .025, .5)):
        q = math.radians(a); o = box(x + math.cos(q) * (r + .012), y + math.sin(q) * (r + .012), z0 + h * .12, w_, .012, h * g, glass('#ffffff', .5), .005); o.rotation_euler.z = q + math.pi / 2
    if tier == 1:       # a crack, taped
        q = math.radians(305)
        for k in (-1, 1): o = box(x + math.cos(q) * (r + .02), y + math.sin(q) * (r + .02), z0 + h * .5, .42, .015, .1, mat('paper', .8), .005); o.rotation_euler = (0, math.radians(38 * k), q + math.pi / 2)
    # bands, lid, motor
    for f in ((.33, .68) if r > .6 else (.5,)): cyl(x, y, z0 + h * f - .04, r + .035, .08, metal, bevel=.03, seg=56)
    cyl(x, y, top - .04, r + .1, .2, metal, bevel=.06, seg=56); cyl(x, y, top + .15, r * .8, .16, mat('plum' if tier > 1 else 'rust', .4, wear=.4, coat=.3), r2=r * .5)
    cyl(x, y, top + .3, r * .34, .42, mat('teal', .35, wear=.35, coat=.3), bevel=.06); cyl(x, y, top + .7, r * .2, .1, 'brass')
    for k in range(3): cyl(x, y, top + .38 + k * .1, r * .34 + .03, .035, 'steel_dark', bevel=.01)
    # goo that got out
    if tier < 3:
        a = math.radians(286 if kind == 'beef' else 250); gx, gy = x + math.cos(a) * (r + .1), y + math.sin(a) * (r + .1)
        pipe([(gx, gy, top + .1), (gx, gy - .03, top - .3), (gx + .01, gy, top - .62)], .045, liquid(c, .5)); ball(gx + .01, gy, top - .66, .075, liquid(c, .5), sz=1.5)
        mark('drip', gx, gy, top - .75, .1, c)
    # its name
    box(x, y - r - .17, .2, max(.62, .13 * len(name) + .2), .05, .27, mat('cream', .5, wear=.3), .04); text(name, x, y - r - .2, .27, .2, 'ink', .008)
    mark('bubble', x, y - r, z0 + .3, h * .4, pale)
    light(x, y - r - .5, 1.9, 7, pale, .9)


def cake(x, y, z, kind='beef', s=.44, rot=0):
    """One pressed cake, stamped, faintly steaming."""
    c = dict(beef='#b4694a', greens='#7fa544', other='#8d6bab', corn='#d99c3c')[kind]
    box(x, y, z, s, s, .2, mat(c, .5, wear=.6, coat=.25, scale=3), .08, rot); box(x, y, z + .195, s * .5, s * .5, .02, mat(mixc(c, '#3a1c18', .4), .6), .02, rot)


def belt(x0, x1, y=2.75, z=.98, kinds=('beef',), tier=1, gap=.62, skip=()):
    """A conveyor of cakes."""
    m = mat('mint' if tier > 1 else '#8fa79b', .4, wear={1: .8, 2: .35, 3: .15}[tier]); w = x1 - x0; x = (x0 + x1) / 2
    box(x, y, z - .22, w, .8, .16, m, .05); box(x, y, z - .05, w - .1, .62, .06, 'rubber', .03)
    for k in range(int(w / .3)): cyl(x0 + .2 + k * (w - .4) / (int(w / .3) - 1), y - .41, z - .14, .055, .04, 'chrome', axis='y', bevel=.01, seg=20)
    for e in (x0, x1): cyl(e, y, z - .13, .15, .78, 'steel', axis='y')
    n = max(2, round(w / 2))
    for i in range(n):
        lx = x0 + .35 + (w - .7) * i / (n - 1); box(lx, y - .28, 0, .1, .1, z - .2, m, .02); box(lx, y + .28, 0, .1, .1, z - .2, m, .02); box(lx, y - .28, 0, .24, .24, .05, 'steel_dark', .02)
    i = 0; px = x0 + .35
    while px < x1 - .2:
        if i not in skip: cake(px, y - .02, z + .01, kinds[i % len(kinds)], rot=(i * 37) % 9 - 4)
        px += gap; i += 1


def press(x, tier, kind='beef', y=3.0):
    """A hopper, a ram and a stamp: broth in at the top, cakes out at the bottom."""
    m = mat('amber', .4, wear={1: .85, 2: .4, 3: .15}[tier], coat=.3); c = BROTH[kind][0]
    for s in (-1, 1): box(x + s * .58, y, 0, .24, .8, 2.62, m, .07); box(x + s * .58, y - .42, .3, .12, .05, 2.0, 'steel_dark', .02)
    box(x, y, 2.35, 1.5, .95, .52, m, .1); box(x, y, 0, 1.45, .95, .3, 'steel_dark', .05); box(x, y, .3, .95, .7, .55, mat('steel', .4, .3, wear=.5), .05)
    cyl(x, y, 1.72, .2, .7, 'chrome'); box(x, y - .02, 1.5, .72, .72, .26, mat('red', .35, coat=.4, wear=.3), .06); box(x, y - .02, 1.4, .6, .6, .1, 'steel', .02)
    cyl(x, y, 2.86, .3, .5, mat('steel' if tier < 3 else 'brass', .35, .5, wear=.4), r2=.62, bevel=.05); cyl(x, y, 3.33, .58, .06, liquid(c, .7)); blobs([(x + math.cos(i * 1.05) * .36, y + math.sin(i * 1.05) * .36, 3.38, .13, .7) for i in range(6)], liquid(BROTH[kind][1], .7))
    gauge(x - .38, y - .47, 2.62, .16, 50); cyl(x + .02, y - .5, 2.62, .07, .06, glow('red', 4), axis='y'); cyl(x + .3, y - .5, 2.62, .07, .06, glow('mint', 4), axis='y'); mark('blink', x + .02, y - .52, 2.62, .07, 'red')
    pipe([(x + .7, y - .3, 1.5), (x + .92, y - .42, 1.75), (x + .95, y - .45, 2.15)], .035, 'chrome'); ball(x + .95, y - .45, 2.2, .1, mat('red', .3, coat=.6))
    if tier > 1:        # hazard stripes on the feet
        for s in (-1, 1):
            for k in range(3): box(x + s * .58, y - .45, .42 + k * .3, .13, .02, .13, 'yellow', .01)
    mark('steam', x, y - .3, 1.3, .3)


def kettle(x, tier, kind='corn', y=2.95):
    """An open copper kettle big enough to bathe in, and the paddle nobody has washed."""
    c, pale, deep, name = BROTH[kind]; m = mat('copper', .3, .55, wear=.6 if tier == 1 else .25, coat=.2)
    for a in (.8, 2.3, 3.9, 5.5): box(x + math.cos(a) * .85, y + math.sin(a) * .65, 0, .16, .16, .7, 'steel_dark', .03)
    ball(x, y, 1.15, 1.15, m, sy=.85, sz=.72); cyl(x, y, 1.12, 1.15, .55, m, bevel=.02, seg=56).scale.y = .85
    ring(x, y, 1.68, 1.17, .07, mat('brass', .3, .6), axis='z').scale.y = .85; q = cyl(x, y, 1.58, 1.1, .06, liquid(c, .8), seg=56); q.scale.y = .85
    blobs([(x + math.cos(i * .75) * (.92 if i % 2 else .6), y + math.sin(i * .75) * (.74 if i % 2 else .45), 1.66, .1 + .05 * (i % 3), .75) for i in range(16)], liquid(pale, .8))
    blobs([(x - .4, y - .55, 1.66, .16, .7), (x + .45, y - .3, 1.68, .2, .7), (x + .1, y + .3, 1.68, .22, .8)], liquid(deep, .4))
    pipe([(x + .25, y - .1, 1.4), (x + .95, y + .15, 3.05)], .06, mat('wood', .6, wear=.5)); ball(x + .98, y + .16, 3.1, .1, mat('wood_dark', .6))
    for i, s in enumerate((-.62, -.3, 0, .3, .62)):
        cyl(x + s, y - .62, .1, .1, .12, 'steel_dark'); cyl(x + s, y - .62, .2, .1, .22 + .08 * (i % 2), fire('#ff7212', 1.2), r2=.02, bevel=.03); cyl(x + s, y - .66, .2, .05, .13, fire('#ffd24a', 1.5), r2=.01, bevel=.02)
    mark('fire', x, y - .7, .35, .5, '#ff8a34')
    light(x, y - 1.1, .5, 9, '#ff9a4a', .5); light(x, y - .4, 2.6, 9, pale, .8)
    # hood and flue
    slab([(x - 1.15, 3.35), (x + 1.15, 3.35), (x + .4, 3.95), (x - .4, 3.95)], y - .6, 1.3, mat('steel' if tier < 3 else 'brass', .4, .4, wear=.5), .05); cyl(x, y, 3.9, .3, .6, mat('steel', .4, .4, wear=.4))
    box(x, y - 1.03, 1.0, .75, .05, .27, mat('cream', .5, wear=.3), .04).rotation_euler.x = math.radians(-6); text(name, x, y - 1.07, 1.07, .2, 'ink', .008)
    mark('steam', x, y - .2, 1.9, .6); mark('bubble', x, y - .4, 1.65, .5, pale)


def trays(x, tier, y=3.55, w=1.3, h=2.5, kinds=('beef', 'greens')):
    """A baker's rack of finished cakes on wheels."""
    m = 'steel' if tier < 3 else 'brass'
    for sx in (-1, 1):
        for dy in (-.35, .35): cyl(x + sx * w / 2, y + dy, .14, .035, h, m, seg=16); ball(x + sx * w / 2, y + dy, .09, .09, 'rubber')
    for i in range(5):
        z = .3 + i * .5; box(x, y, z, w, .75, .05, mat('steel', .35, .4), .02); box(x, y - .38, z, w, .03, .1, mat('steel', .35, .4), .01)
        for j in range(3):
            if (i * 3 + j) % (5 if tier == 1 else 16) != 4: cake(x - .4 + j * .4, y - .1, z + .05, kinds[i % len(kinds)], .34, (i + j) * 5 % 7)


def links(x0, x1, z=3.35, n=9, y=3.6, kind='beef'):
    """Strings of sausages looped over a rail. Nobody has said what is in the green ones."""
    pipe([(x0, y, z), (x1, y, z)], .045, 'chrome')
    for s in (x0, x1): box(s, y + .3, z - .05, .08, .66, .1, 'steel_dark', .02)
    loops = max(1, round((x1 - x0) / .8)); w = (x1 - x0) / loops
    for q in range(loops):
        m = mat(('#b9573f', '#b9573f', '#86a944')[(q + (kind != 'beef')) % 3], .35, coat=.5, wear=.3); a = x0 + w * (q + .1); b = a + w * .8; sag = .62 + .16 * (q % 2)
        pts = [(a + (b - a) * i / 24, z - sag * (1 - (2 * i / 24 - 1) ** 2) ** .8) for i in range(25)]
        for i in range(0, 24, 4):
            (ax, az), (bx, bz) = pts[i], pts[i + 4]; L = math.hypot(bx - ax, bz - az); g = ball((ax + bx) / 2, y - .05, (az + bz) / 2, .5, m, sx=L * 1.02, sy=.2, sz=.2); g.rotation_euler.y = -math.atan2(bz - az, bx - ax)


def plates(x, z, tier):
    """What it is meant to look like, on a poster."""
    y = DEPTH - .03
    box(x, y, z, 1.0, .04, 1.05, mat('paper', .8, wear=.4), .01); box(x, y - .03, z + .3, .88, .02, .66, mat('#7cb7ab', .8), .01)
    cyl(x, y - .05, z + .6, .28, .03, 'white', axis='y'); box(x, y - .09, z + .5, .26, .05, .2, mat('#b4694a', .6), .05); pipe([(x - .16, y - .09, z + .76), (x - .12, y - .09, z + .84), (x - .17, y - .09, z + .92)], .015, 'white'); pipe([(x + .1, y - .09, z + .76), (x + .14, y - .09, z + .84), (x + .09, y - .09, z + .92)], .015, 'white')
    text('EAT UP', x, y - .04, z + .09, .19, 'red', .006)


def pipes(W, tier, xs):
    """The broth main, with a drop to every lid."""
    m = mat('plum' if tier > 1 else 'rust', .35, .1, wear=.5, coat=.3)
    pipe([(0, 3.85, 4.12), (W, 3.85, 4.12)], .14, m); pipe([(0, 3.95, 3.78), (W, 3.95, 3.78)], .08, mat('copper', .35, .5, wear=.4) if tier == 1 else liquid('#ee9a86', 1.1))
    if tier == 3: pipe([(0, 3.95, 3.55), (W, 3.95, 3.55)], .07, liquid('#a8d850', 1.0))
    if tier > 1:
        for i in range(int(W / 1.6)): cyl(.8 + i * 1.6, 3.95, 3.78 if i % 2 or tier < 3 else 3.55, .12, .14, 'brass', axis='x')
    for x, z in xs: pipe([(x + .28, 3.85, 4.12), (x + .28, 3.3, 4.12), (x + .28, 3.2, z)], .09, m, bend=.25); cyl(x + .28, 3.85, 4.12, .2, .16, 'brass', axis='x')


def build(bays, tier):
    W, t = shell(bays, THEME, tier); d = tier == 3; o = BAY
    if bays == 1:
        vat(1.72, .84, 'beef', tier, duck=d); vat(3.62, .7, 'greens', tier, y=3.2, seed=4, level=.8 if tier > 1 else .66)
        press(5.35, tier); pipes(W, tier, [(1.72, 3.4), (3.62, 3.4)])
        vs = [1.72, 3.62]
    elif bays == 2:
        vat(1.75, .88, 'beef', tier, duck=d); vat(3.75, .74, 'greens', tier, y=3.2, seed=4, level=.84 if tier > 1 else .68)
        press(5.65, tier); belt(6.45, 10.2, tier=tier, kinds=('beef', 'beef', 'greens') if tier > 1 else ('beef',), skip=() if tier > 1 else (3,))
        vat(11.35, .7, 'other', tier, y=3.2, seed=7, level=.8 if tier > 1 else .5); pipes(W, tier, [(1.75, 3.4), (3.75, 3.4), (11.35, 3.4)])
        plates(7.35, 2.35, tier); links(8.15, 10.35)
    elif bays == 3:
        vat(1.7, .86, 'beef', tier, duck=d); vat(3.65, .74, 'greens', tier, y=3.2, seed=4)
        kettle(o + 1.6, tier); press(o + 4.0, tier); belt(o + 4.8, 2 * o + 3.0, tier=tier, kinds=('beef', 'beef', 'greens') if tier > 1 else ('beef',), skip=() if tier > 1 else (4,))
        vat(2 * o + 4.7, .86, 'other', tier, seed=7, level=.86 if tier > 1 else .5); trays(5.3, tier); plates(2 * o - .72, 2.4, tier); links(2 * o + .4, 2 * o + 2.7)
        pipes(W, tier, [(1.7, 3.4), (3.65, 3.4), (2 * o + 4.7, 3.4)])
    else:
        vat(1.7, .86, 'greens', tier, seed=4); vat(3.65, .74, 'beef', tier, y=3.2, duck=d); trays(5.25, tier)
        kettle(o + 1.65, tier); press(o + 4.15, tier); belt(o + 4.95, 2 * o + 4.2, tier=tier, kinds=('beef', 'beef', 'greens') if tier > 1 else ('beef',), skip=() if tier > 1 else (4, 7)); plates(2 * o - .85, 2.35, tier); links(2 * o + .5, 2 * o + 2.2); shelf_of_jars(2 * o + 3.35, tier)
        trays(2 * o + 5.25, tier, kinds=('greens', 'other')); vat(3 * o + 1.75, .86, 'other', tier, seed=7, level=.86 if tier > 1 else .5); vat(3 * o + 3.85, .74, 'corn', tier, y=3.2, seed=9); trays(3 * o + 5.4, tier, kinds=('other', 'corn', 'beef'))
        pipes(W, tier, [(1.7, 3.4), (3.65, 3.4), (3 * o + 1.75, 3.4), (3 * o + 3.85, 3.4)])
    for b in range(bays):
        x = b * BAY
        (bell_lamp if tier < 3 else bell_lamp)(x + 2.7, 1.7, .55, power=62, shade='plum' if tier < 3 else 'brass', r=.38); bell_lamp(x + 4.9, 1.7, .55, power=52, shade='plum' if tier < 3 else 'brass', r=.38)
        post(x + 1.3, 'work'); post(x + 3.1, 'read', flip=True); post(x + 4.9, 'tend' if b % 2 == 0 else 'work', flip=b % 2 == 1)
    if d:       # best in show
        x = {1: 4.5, 2: 7.35, 3: 2 * o - .72, 4: 2 * o - .85}[bays]; y = DEPTH - .12
        if bays > 1:
            cyl(x + .72, y, 2.75, .2, .06, 'yellow', axis='y')
            for s in (-1, 1): slab([(x + .72 + s * .02, 2.72), (x + .72 + s * .2, 2.66), (x + .72 + s * .24, 2.3), (x + .72 + s * .13, 2.38), (x + .72 + s * .04, 2.3)], y + .02, .03, mat('red', .6), .01)
            ring(x + .72, y - .02, 2.75, .2, .05, mat('red', .5)); text('1', x + .72, y - .05, 2.67, .24, 'red', .01)
    was, Room.fg = Room.fg, True
    cyl(W - .6, .22, 0, .26, .5, mat('steel', .35, .4, wear=.5), r2=.32); cyl(W - .6, .22, .47, .29, .04, liquid('#d9826f', .5)); ring(W - .6, .2, .46, .3, .025, 'chrome', axis='z')     # the slop bucket
    Room.fg = was


def shelf_of_jars(x, tier, z=2.55, w=1.35):
    """Samples. Best not to ask how old."""
    box(x, DEPTH - .22, z, w, .4, .07, mat('wood_dark', .6, wear=.4), .02)
    for s in (-1, 1): box(x + s * (w / 2 - .15), DEPTH - .1, z - .2, .06, .2, .22, 'brass', .02)
    for i in range(4):
        px = x - w / 2 + .2 + i * (w - .4) / 3; k = ('beef', 'greens', 'corn', 'other')[i]
        cyl(px, DEPTH - .24, z + .07, .13, .3 + .08 * (i % 2), liquid(BROTH[k][0], .8)); cyl(px, DEPTH - .24, z + .37 + .08 * (i % 2), .14, .07, mat('cream', .5) if tier < 3 else 'brass')
