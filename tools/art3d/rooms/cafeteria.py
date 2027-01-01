"""cafeteria: a long counter under a striped awning, a range with a copper hood, a case of cakes, red booths and a piano."""
import kit
from props import *
from rooms.residences import bulbs, many, mug, picture, rug, wireless

FADE = {1: .8, 2: .35, 3: .12}


def grown(k, x, y, make, *a, **kw):
    """Make something, then make it k times as big, from the floor at x, y."""
    was = set(bpy.context.scene.collection.objects); n = len(Room.marks); make(*a, **kw); o = Vector((x, y, 0))
    for q in set(bpy.context.scene.collection.objects) - was: q.location = o + (q.location - o) * k; q.scale = [v * k for v in q.scale]
    for i in range(n, len(Room.marks)): m = Room.marks[i]; Room.marks[i] = (m[0], o.x + (m[1] - o.x) * k, o.y + (m[2] - o.y) * k, m[3] * k, m[4] * k, *m[5:])


def awning(x, w, y0=2.6, y1=4.15, z0=2.78, z1=3.42, colors=('red', 'cream'), wear=.4):
    """Striped canvas on a frame, scalloped along the front."""
    n = max(5, round(w / .42) // 2 * 2 + 1); s = w / n
    def make(bm):
        for i in range(n):
            a, b = x - w / 2 + i * s, x - w / 2 + (i + 1) * s; k = i % 2; m = 6
            top = [bm.verts.new(p) for p in ((a, y1, z1), (b, y1, z1), (b, y0, z0), (a, y0, z0))]
            bm.faces.new(top[::-1]).material_index = k
            hang = [bm.verts.new((a, y0 - .01, z0)), bm.verts.new((b, y0 - .01, z0))] + [bm.verts.new((b - s * j / m, y0 - .01, z0 - .16 - .13 * math.sin(math.pi * j / m))) for j in range(m + 1)]
            bm.faces.new(hang).material_index = k
        for e, d in ((x - w / 2, -1), (x + w / 2, 1)):
            bm.faces.new([bm.verts.new(p) for p in ((e, y1, z1), (e, y0, z0), (e, y0, z0 - .16), (e, y1, z0 - .16))]).material_index = 0
    o = kit._add(kit._mesh('awning', make), mat(colors[0], .85, wear=wear)); o.data.materials.append(mat(colors[1], .85, wear=wear))
    t = o.modifiers.new('t', 'SOLIDIFY'); t.thickness = .035
    cyl(x, y0, z0 + .01, .035, w + .06, 'brass', axis='x')
    for e in (-1, 1): pipe([(x + e * w / 2, y0, z0), (x + e * w / 2, y1, z0 - .1)], .03, 'brass')


def pot(x, y, z, r=.3, h=.42, m='copper', soup='orange', lid=False):
    c = mat(m, .28, .55, wear=.2)
    cyl(x, y, z, r, h, c, bevel=.05); ring(x, y, z + h, r, .03, c, axis='z')
    for s in (-1, 1): ring(x + s * (r + .05), y, z + h * .72, .075, .025, 'steel_dark', axis='z')
    if lid: dome(x, y, z + h, r * .98, c, .35); ball(x, y, z + h + r * .4, .055, 'wood_dark')
    else: cyl(x, y, z + h - .07, r * .93, .05, mat(soup, .35, coat=.6)); pipe([(x + r * .3, y, z + h - .05), (x + r * .85, y + .1, z + h + .45)], .025, 'chrome'); mark('steam', x, y, z + h, r)


def loaf(x, y, z, s=1.0, rot=0):
    o = ball(x, y, z + .1 * s, .2 * s, mat('#c98540', .7, wear=.4), sx=1.35, sy=.75, sz=.62); o.rotation_euler.z = math.radians(rot)
    for k in (-.12, 0, .12): q = ball(x + k * s, y, z + .195 * s, .035 * s, '#f0cf94', sx=.6, sy=2.0, sz=.5); q.rotation_euler.z = .5


def bowl(x, y, z, m='teal', soup='orange', s=1.0):
    cyl(x, y, z, .09 * s, .1 * s, mat(m, .3, coat=.5), r2=.17 * s, bevel=.015); cyl(x, y, z + .085 * s, .145 * s, .015, mat(soup, .4, coat=.5), bevel=.005)


def plates(x, y, z, n=6, m='white', r=.17):
    for i in range(n): cyl(x, y, z + i * .032, r * .7, .03, mat(m, .3, coat=.4), r2=r, bevel=.008)


def cake(x, y, z, kind=0, s=1.0):
    """A pie, a pink cake or a tall chocolate one, each on a stand."""
    cyl(x, y, z, .12 * s, .03, 'white'); cyl(x, y, z, .03 * s, .14 * s, 'white'); cyl(x, y, z + .13 * s, .25 * s, .03, mat('white', .25, coat=.5)); z += .16 * s
    if kind == 0:
        cyl(x, y, z, .17 * s, .1 * s, mat('#d79a52', .7), r2=.22 * s); dome(x, y, z + .1 * s, .2 * s, mat('#e0a75c', .6), .4)
        for k in (-.08, 0, .08): box(x + k * s, y - .12 * s, z + .14 * s, .025 * s, .12 * s, .03, 'rust', .005)
    else:
        a, b = (('pink', 'white'), ('wood_dark', 'cream'))[kind - 1]
        for i in range(2): cyl(x, y, z + i * .13 * s, .2 * s, .12 * s, mat(a, .5)); cyl(x, y, z + (i * .13 + .105) * s, .205 * s, .03 * s, mat(b, .5))
        for k in range(5): ball(x + math.cos(k * 1.257) * .13 * s, y + math.sin(k * 1.257) * .13 * s, z + .29 * s, .04 * s, mat('red', .3, coat=.6))


def basket(x, y, z):
    """A hanging basket with flowers in it."""
    [pipe([(x + math.cos(a) * .2, y + math.sin(a) * .2, z + .1), (x, y, z + .62)], .012, 'brass') for a in (.5, 2.6, 4.7)]; cyl(x, y, z + .6, .012, H - z - .6, 'brass'); cyl(x, y, z - .1, .12, .22, mat('copper', .35, .4), r2=.22)
    for i in range(9): a = i * 2.4; ball(x + math.cos(a) * .19, y + math.sin(a) * .16, z + .1 - .13 * (i % 3), .12, mat(['leaf', 'green'][i % 2], .6), sz=.8); ball(x + math.cos(a + .6) * .22, y + math.sin(a + .6) * .18 - .05, z + .16 - .12 * (i % 3), .055, mat(['red', 'yellow', 'pink'][i % 3], .5))


def counter(x, w, tier, pots):
    """The serving counter. Everything smells wonderful."""
    y = 3.3; n = round(w / .3); s = w / n
    box(x, y, 0, w, .95, .18, mat('wood_dark', .5), .04); box(x, y, .16, w, .9, .84, mat('cream', .5, wear=.5), .04)
    many([(x - w / 2 + (i + .5) * s, y - .46, .32 + j * .27, s - .03, .05, .24, 0, 0 if (i + j) % 2 else 1) for i in range(n) for j in range(3)], [mat('teal', .3, wear=FADE[tier], coat=.4), mat('cream', .3, wear=FADE[tier], coat=.4)], .015)
    box(x, y - .04, 1.0, w + .16, 1.1, .1, mat('wood', .35, wear=.35, coat=.3), .035)
    z = 1.1; step = (w - .5) / max(1, len(pots)); px = x - w / 2 + .25 + step / 2
    for k in pots:
        if k == 'big': pot(px, y, z, .52, .74, 'copper', 'orange')
        elif k == 'pea': pot(px, y, z, .42, .56, 'steel', 'leaf')
        elif k == 'lid': pot(px, y, z, .46, .56, 'red', lid=True)
        elif k == 'bread':
            box(px, y, z, .8, .5, .1, mat('#b98a4e', .8), .04)
            for q, r in ((-.2, -10), (.2, 14)): loaf(px + q, y - .02, z + .07, 1.0, r)
            loaf(px, y, z + .22, 1.0, 4)
        elif k == 'plates': plates(px - .16, y - .1, z, 8); plates(px + .22, y - .05, z, 5, 'mint'); 
        elif k == 'cakes': cake(px - .28, y - .1, z, 0, .95); cake(px + .3, y, z, 1, 1.05)
        elif k == 'fruit':
            cyl(px, y, z, .14, .14, mat('teal', .3, coat=.5), r2=.34)
            for i in range(7): ball(px + math.cos(i * 1.05) * .18 * (i < 6), y - .02 + math.sin(i * 1.05) * .16 * (i < 6), z + .2 + .1 * (i == 6), .11, mat(['red', 'leaf', 'orange'][i % 3], .3, coat=.6))
        elif k == 'urn': urn(px, y, z)
        px += step
    awning(x, w + .5, wear={1: .7, 2: .4, 3: .15}[tier])
    if tier == 3:       # brass along the front, and something green at each end
        cyl(x, y - .62, .9, .035, w, mat('brass', .25, .6), axis='x'); [cyl(x + k * (w / 2 - .1), y - .55, .9, .03, .16, 'brass', axis='y') for k in (-1, 0, 1)]; cyl(x, y - .62, .2, .035, w, mat('brass', .25, .6), axis='x')
        for k in (-1, 1): basket(x + k * (w / 2 + .1), 2.45, 2.95)
    # a rail of pans and ladles on the wall behind, under warm lamps
    cyl(x, 4.0, 2.55, .025, w * .9, 'chrome', axis='x')
    m = round(w / .55)
    for i in range(m):
        q = x - w * .4 + w * .8 * i / max(1, m - 1); c = ['copper', 'steel_dark', 'chrome'][i % 3]; r = .15 + .04 * (i % 2)
        if i % 3 == 2: pipe([(q, 3.98, 2.55), (q, 3.98, 2.1)], .02, 'chrome'); ball(q, 3.96, 2.06, .07, 'chrome', sy=.6)
        else: box(q, 3.98, 2.22, .045, .04, .32, 'steel_dark', .01); cyl(q, 3.98, 2.1, r, .07, mat(c, .3, .5), axis='y')
    for i in range(round(w / 1.5)):
        q = x - w / 2 + w * (i + .5) / round(w / 1.5); cyl(q, 3.15, 2.62, .17, .15, mat('amber', .35, coat=.4), r2=.07); ball(q, 3.15, 2.62, .09, glow('#ffbd66', 14))
        light(q, 3.1, 2.5, 26, '#ffb860', .3); mark('lamp', q, 3.1, 2.62, .25, '#ffbd66')


def urn(x, y, z):
    """Brass tea urn."""
    b = mat('brass', .22, .6); cyl(x, y, z, .2, .08, b); cyl(x, y, z + .08, .13, .08, b); cyl(x, y, z + .14, .2, .5, b, r2=.26, bevel=.05); dome(x, y, z + .64, .25, b, .5); ball(x, y, z + .8, .05, 'ink')
    cyl(x, y - .26, z + .26, .03, .16, b, axis='y'); box(x, y - .33, z + .26, .03, .03, .1, 'ink', .01); mark('steam', x, y, z + .8, .15)
    mug(x - .3, y - .2, z, 'teal'); mug(x + .32, y - .15, z, 'red')


def menu(x, z=1.95, w=1.1, h=1.45, tier=1):
    """Today it is soup. It is good soup."""
    y = DEPTH; box(x, y - .06, z, w, .1, h, mat('wood', .5, wear=.4), .04); box(x, y - .12, z + .08, w - .16, .03, h - .16, mat('#2f4038', .85, wear=.5), .01)
    text('MENU', x, y - .15, z + h - .4, .29, 'cream', .005)
    rnd = random.Random(2); row = []
    for i in range(4 if h > 1.3 else 3):
        zz = z + h - .58 - i * .17; ln = rnd.uniform(.3, .5) * w / 1.1; row += [(x - w * .38 + ln / 2, y - .14, zz, ln, .012, .035, 0, i % 2), (x + w * .32, y - .14, zz, .12, .012, .035, 0, 1)]
    many(row, [mat('cream', .9), mat('amber', .9)], 0)
    slab([(x - .18, z + .3), (x + .18, z + .3), (x + .1, z + .15), (x - .1, z + .15)], y - .15, .01, 'cream', 0)
    for k in (-.07, .05): pipe([(x + k, y - .145, z + .35), (x + k + .04, y - .145, z + .4), (x + k, y - .145, z + .45)], .012, 'cream', .04)


def sign(x, w, tier):
    """Hangs over the counter. By level 3 the letters are lit."""
    y = 2.75; z = 3.5
    for s in (-1, 1): pipe([(x + s * w * .4, y, H), (x + s * w * .4, y, z + .4)], .015, 'steel_dark')
    box(x, y, z, w, .1, .5, mat('teal', .4, wear={1: .8, 2: .4, 3: .2}[tier], coat=.3), .06); box(x, y - .04, z + .05, w - .12, .05, .4, mat('verdigris', .45, wear=.3), .04)
    text('CANTEEN' if w > 1.9 else 'MESS', x, y - .09, z + .13, .34, glow('#ffb83d', 1.7, dark='#d8c69a') if tier == 3 else mat('cream', .5), .02)
    if tier == 3: mark('blink', x, y - .1, z + .25, w * .4, '#ffd98a')


def table_set(x, w, tier, seed=0, y=1.75, cloth_c='red'):
    """A table with a checked cloth, dinner on it, a stool at each end and a bench behind."""
    h = .92; n = round(w / .2) // 2 * 2 + 1; s = w / n; rnd = random.Random(seed + 3)
    for sx in (-1, 1): box(x + sx * (w / 2 - .22), y, 0, .1, .62, h - .06, 'steel_dark', .02); box(x + sx * (w / 2 - .22), y, 0, .16, .8, .07, 'steel_dark', .02)
    box(x, y, h - .08, w, .92, .08, mat('wood', .5, wear=.5), .03)
    mid, pale = mat(mixc(cloth_c, 'cream', .45), .9), mat('cream', .9); full = mat(cloth_c, .9)
    d = .94 / 4
    many([(x - w / 2 + (i + .5) * s, y - .47 + (j + .5) * d, h + .006, s, d, .012, 0, (i % 2) + (j % 2)) for i in range(n) for j in range(4)] +
         [(x - w / 2 + (i + .5) * s, y - .475, h - .09 - j * .15, s, .012, .15, 0, (i % 2) + (j % 2)) for i in range(n) for j in range(2)], [full, mid, pale], 0)
    if w > 1.8:
        box(x, y + .78, .42, w * .9, .36, .08, mat('wood', .5, wear=.5), .03)
        for sx in (-1, 1): box(x + sx * w * .36, y + .78, 0, .1, .3, .42, 'steel_dark', .02)
    z = h + .012; c = ['teal', 'red', 'blue', 'amber']
    bowl(x - w / 2 + .26, y - .1, z, c[seed % 4], 'orange', 1.1); bowl(x + w / 2 - .26, y - .1, z, c[(seed + 1) % 4], 'leaf', 1.1); mark('steam', x - w / 2 + .26, y - .1, z + .1, .1)
    if seed % 2 == 0:
        cyl(x, y + .1, z, .07, .2, mat('sky', .2, coat=.6), r2=.05)
        for k, f in ((-.1, 'red'), (0, 'yellow'), (.1, 'pink')): pipe([(x, y + .1, z + .18), (x + k, y + .1, z + .42)], .012, 'moss'); ball(x + k, y + .08, z + .45, .065, f)
    else: plates(x, y, z, 1, 'white', .24); loaf(x, y, z + .03, .95)
    mug(x + w * .16 + .06, y - .25, z, c[(seed + 2) % 4])
    if w > 1.8: mug(x - w * .17, y - .2, z, 'mint'); cyl(x + w * .2, y + .22, z, .05, .24, mat('red', .3)); cyl(x + w * .2, y + .22, z + .24, .025, .07, 'cream')
    for sx in (-1, 1):
        stool(x + sx * (w / 2 + .32), 1.55, 'red' if cloth_c != 'red' else 'teal', .4)


def bunting(x0, x1, z=3.9, y=3.6, sag=.3, tier=1):
    """Paper flags."""
    n = round((x1 - x0) / .42); cs = ['red', 'cream', 'teal', 'amber', 'cream', 'blue']; f = lambda u: z - sag * (1 - (2 * u - 1) ** 2)
    pipe([(x0 + (x1 - x0) * i / 24, y, f(i / 24)) for i in range(25)], .013, 'cream', .01)
    def make(bm):
        for i in range(n):
            u = (i + .5) / n; x = x0 + (x1 - x0) * u; q = f(u); s = .16
            bm.faces.new([bm.verts.new(p) for p in ((x - s, y - .01, f(u - s / (x1 - x0))), (x, y - .03, q - .34), (x + s, y - .01, f(u + s / (x1 - x0))))]).material_index = i % 6
    o = kit._add(kit._mesh('bunting', make), mat(cs[0], .9, wear=.3))
    for c in cs[1:]: o.data.materials.append(mat(c, .9, wear=.3))


def piano(x, tier):
    """Somebody plays after supper."""
    m = mat('#8a3f2c' if tier < 3 else '#9c3a2a', .25, wear=.3 if tier < 3 else .1, coat=.6); y = 3.75
    box(x, y, 0, 1.9, .7, 1.95, m, .05); box(x, y, 1.95, 2.0, .78, .08, m, .03); box(x, y - .5, .78, 1.9, .5, .18, m, .04); box(x, y - .38, 1.15, 1.5, .06, .6, mat('#6d2c20', .3, coat=.5), .03)
    for s in (-1, 1): box(x + s * .87, y - .62, 0, .13, .14, .8, m, .03); box(x + s * .87, y - .5, .94, .13, .5, .16, m, .04)
    box(x, y - .58, .955, 1.6, .3, .03, 'white', .005); many([(x - .74 + i * .114, y - .52, .995, .055, .18, .03, 0, 0) for i in range(14) if i % 7 not in (2, 6)], [mat('ink', .3)], .005)
    slab([(x - .3, 1.25), (x + .3, 1.25), (x + .28, 1.68), (x - .28, 1.68)], y - .45, .02, 'paper', 0); many([(x + d, y - .47, 1.34 + k * .08, .2, .01, .014, 0, 0) for d in (-.14, .14) for k in range(4)], [mat('ink')], 0)
    for s in (-1, 1): cyl(x + s * .75, y - .4, 1.5, .03, .12, 'brass', axis='y'); cyl(x + s * .75, y - .47, 1.45, .035, .2, 'cream'); ball(x + s * .75, y - .47, 1.7, .04, glow('#ffc060', 12), sz=1.6); mark('fire', x + s * .75, y - .48, 1.7, .05, 'amber')
    light(x, y - .8, 1.8, 10, '#ffc070', .3, 'POINT')
    potplant(x - .6, y, 2.03, .8, 'teal', seed=4); wireless(x + .5, y, 2.03, .8, 'wood', tier) if tier < 3 else [cake(x + .45, y, 2.03, 2, 1.0)]
    cyl(x, 2.7, 0, .22, .05, 'steel_dark'); cyl(x, 2.7, 0, .05, .5, 'steel_dark'); cyl(x, 2.7, .48, .28, .12, mat('red', .6), bevel=.05)


def cake_case(x, tier, w=2.9, y=3.45):
    """Three glass shelves of cakes, lit like a jeweller's."""
    v = mat(('#6f8f84', 'verdigris', 'verdigris')[tier - 1], .4, wear=FADE[tier], coat=.3); tr = 'chrome' if tier < 3 else mat('brass', .28, .6)
    box(x, y, 0, w, .95, .62, v, .05); n = 7; q = (w - .2) / n; many([(x + (i - (n - 1) / 2) * q, y - .49, .32, q - .05, .05, .42, 0, 0) for i in range(n)], [mat(mixc('verdigris', 'cream', .35), .4, wear=.3)], .02)
    lv = (.62, 1.28, 1.94, 2.6); tall = lv[-1] - .62; box(x, y + .43, .66, w - .1, .03, tall - .04, mat('#2f746d', .6), 0)
    for z in lv: box(x, y, z, w, .9, .05, tr if z > .7 else 'cream', .02)
    for s in (-1, 1): [box(x + s * (w / 2 - .03), y + d, .62, .07, .07, tall, tr, .01) for d in (-.42, .42)]
    for z in lv[1:]: cyl(x, y - .34, z - .03, .032, w - .3, glow('#fff0cc', (4, 7, 9)[tier - 1]), axis='x'); light(x, y - .34, z - .08, (7, 11, 13)[tier - 1], '#ffeccc', 2.0, size_y=.2)
    full = {1: (0, 2, 5, 7, 9), 2: range(12), 3: range(12)}[tier]
    for i in range(12):
        if i in full: cake(x - w * .37 + (i % 4) * w * .247, y - .05, lv[i // 4] + .05, (0, 1, 2, 1, 2, 0, 1, 2, 1, 2, 0, 1)[i], 1.02)
    box(x, y - .47, .64, w - .1, .02, tall, glass('#d8eef0', .1), 0); mark('lamp', x, y - .5, 1.7, 1.2, '#ffeccc')
    if tier == 3: grown(1.0, x, y, tall_cake, x, y, 2.65)
    else: urn(x - .75, y, 2.65); plates(x + .3, y, 2.65, 7, 'mint')
    if tier > 1: loaf(x + (.95 if tier < 3 else 1.05), y, 2.65, 1.1)


def tall_cake(x, y, z):
    """Somebody is getting married."""
    for k, (r, h, c) in enumerate(((.52, .34, 'white'), (.38, .3, 'pink'), (.25, .28, 'white'))):
        zz = z + (0, .34, .64)[k]; cyl(x, y, zz, r, h, mat(c, .45, coat=.2), bevel=.04)
        for i in range(12): a = i * math.tau / 12; ball(x + math.cos(a) * r, y + math.sin(a) * r, zz + .04, .05, mat('pink' if c == 'white' else 'white', .5)); 
        if k < 2: [ball(x + math.cos(i * 1.05 + k) * (r - .07), y + math.sin(i * 1.05 + k) * (r - .07), zz + h + .03, .05, mat('red', .3, coat=.6)) for i in range(6)]
    for d in (-.06, .06): ball(x + d, y, z + 1.0, .07, mat('red', .4, coat=.5), sz=1.1)


def cooker(x, tier, w=3.7, y=3.3):
    """The range: six rings, two ovens, one copper hood."""
    e = mat(('#5f8580', '#2f8f86', '#23877f')[tier - 1], .32, wear=FADE[tier], coat=.4); br = mat('brass', .28, .6, wear=FADE[tier] * .5); cu = mat('copper', .28, .5, wear=FADE[tier]); f = y - .55
    box(x, y, 0, w, 1.0, .14, 'ink', .03); box(x, y, .12, w, 1.1, .9, e, .06); box(x, y - .03, 1.0, w + .12, 1.2, .1, mat('#35323a', .35, .3), .03); cyl(x, f - .16, .93, .035, w - .1, br, axis='x'); [cyl(x + s * (w / 2 - .12), f - .08, .93, .03, .16, br, axis='y') for s in (-1, 0, 1)]
    for s in (-1, 1):
        q = x + s * w * .27; box(q, f - .02, .24, 1.35, .08, .52, mat(mixc('teal', 'ink', .35), .35, coat=.3), .05); box(q, f - .06, .34, .95, .04, .32, glow('#ff9434', (1.0, 1.5, 1.9)[tier - 1], dark='#2b2326'), .03); [box(q + k, f - .09, .34, .03, .02, .32, 'ink', 0) for k in (-.24, 0, .24)]; cyl(q, f - .12, .73, .025, 1.0, br, axis='x'); light(q, f - .4, .6, 7, '#ff9a4a', .5, 'POINT')
    for i in range(6): cyl(x - w * .4 + i * w * .16, f - .03, .86, .055, .07, 'red' if i % 2 else 'cream', axis='y')
    # on the rings
    pot(x - 1.12, y - .1, 1.12, .62, .95, 'copper', 'orange'); pot(x + .2, y - .12, 1.12, .4, .42, 'red', lid=True); mark('steam', x - 1.0, y - .2, 2.2, .5)
    px = x + 1.2; cyl(px, y - .12, 1.12, .4, .09, mat('#2f2c33', .4, .3), r2=.46); [cyl(px + a, y - .15 + b, 1.2, .16, .02, 'white') for a, b in ((-.16, -.05), (.18, .05))]; [ball(px + a, y - .15 + b, 1.225, .07, mat('#f7b52c', .3, coat=.6), sz=.6) for a, b in ((-.16, -.05), (.18, .05))]; pipe([(px + .4, y - .2, 1.19), (px + .95, y - .35, 1.25)], .04, 'wood_dark')
    for q, r in ((x - 1.12, .5), (x + .2, .32), (px, .32)): [ball(q + math.cos(a) * r, y - .12 + math.sin(a) * r, 1.12, .05, glow('#5fb8e8', 2.5), sz=1.2) for a in [math.pi + k * math.pi / 6 for k in range(7)]]
    # the hood
    def make(bm):
        lo = [bm.verts.new(p) for p in ((x - w / 2, y - .7, 2.86), (x + w / 2, y - .7, 2.86), (x + w / 2, DEPTH, 2.86), (x - w / 2, DEPTH, 2.86))]; hi = [bm.verts.new(p) for p in ((x - .62, y - .05, 3.8), (x + .62, y - .05, 3.8), (x + .62, DEPTH, 3.8), (x - .62, DEPTH, 3.8))]
        for i in range(4): bm.faces.new((lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]))
        bm.faces.new(hi)
    kit._add(kit._mesh('hood', make), cu, .04); box(x, y - .02, 2.66, w + .1, 1.42, .22, cu, .04); box(x, y - .74, 2.7, w + .02, .04, .05, br, .01); box(x, y - .74, 2.8, w + .02, .04, .05, br, .01); box(x, DEPTH - .42, 3.76, 1.3, .8, H - 3.76, cu, .04); box(x, DEPTH - .42, 3.78, 1.42, .92, .12, br, .03)
    light(x, y - .3, 2.6, (22, 30, 36)[tier - 1], '#ffcf8a', 1.8, size_y=.4)
    for i in range(5): q = x - w * .38 + i * w * .19; pipe([(q, y - .66, 2.66), (q, y - .66, 2.42)], .018, 'chrome'); ball(q, y - .66, 2.36, .085, 'chrome', sy=.6) if i % 2 else box(q, y - .66, 2.26, .13, .03, .2, 'chrome', .02)


def divider(x, tier, sides=(-1, 1), y=1.95):
    """The back two booths share, and the seats either side of it."""
    c = ('#8e3f30', '#b93a2c', '#c63a2c')[tier - 1]; r = mat(c, .38, wear=FADE[tier], coat=.35); wd = mat('wood', .45, wear=FADE[tier] * .7, coat=.2)
    box(x, y, 0, .26, 1.3, 1.95, wd, .05); [box(x + s * .1, y, .5, .2, 1.16, 1.3, r, .1) for s in sides]; box(x, y, 1.92, .4, 1.42, .1, wd, .04)
    for s in sides:
        box(x + s * .5, y, 0, .72, 1.2, .34, wd, .03); box(x + s * .52, y, .32, .8, 1.26, .2, r, .08)
    if tier == 1 and x < 26: box(x - .02, y - .655, .9, .22, .02, .34, mat('cream', .9), .02)
    if tier == 2: cyl(x, y - .5, 2.02, .1, .1, 'brass'); ball(x, y - .5, 2.24, .16, glow('#ffe2a8', 5)); mark('lamp', x, y - .5, 2.24, .3)
    if tier == 3:
        box(x, y, 2.02, .36, 1.3, .2, mat('copper', .3, .5), .03); rnd = random.Random(round(x))
        for i in range(26): ball(x + rnd.uniform(-.24, .24), y - .55 + rnd.random() * 1.1, 2.24 + rnd.random() * .2, rnd.uniform(.08, .13), mat(('leaf', 'green')[i % 2], .6))
        for i in range(9): ball(x + rnd.uniform(-.22, .22), y - .62 + rnd.random() * .3, 2.3 + rnd.random() * .2, .06, mat(('red', 'yellow', 'pink')[i % 3], .5))


def booth_table(x, tier, seed=0, y=1.95, w=1.35):
    h = .94; z = h + .01; box(x, y, h - .09, w, 1.0, .09, mat('wood', .45, wear=.4, coat=.2), .03); cyl(x, y, 0, .3, .07, 'steel_dark'); cyl(x, y, .05, .07, h - .1, 'steel_dark'); c = ['teal', 'amber', 'blue']
    if tier > 1:
        n = 7; s = w / n; m = [mat('red', .9), mat(mixc('red', 'cream', .45), .9), mat('cream', .9)]
        many([(x - w / 2 + (i + .5) * s, y - .51 + (j + .5) * .255, h + .006, s, .255, .012, 0, (i % 2) + (j % 2)) for i in range(n) for j in range(4)] + [(x - w / 2 + (i + .5) * s, y - .515, h - .09 - j * .17, s, .012, .17, 0, (i % 2) + (j % 2)) for i in range(n) for j in range(2)], m, 0)
    for e in (-1, 1): bowl(x + e * .42, y - .15, z, c[(seed + (e > 0)) % 3], ('orange', 'leaf')[(seed + (e > 0)) % 2], 1.15); mark('steam', x + e * .42, y - .15, z + .1, .1)
    if tier > 1:
        cyl(x, y + .1, z, .075, .22, mat('sky', .2, coat=.6), r2=.055)
        for k, f in ((-.12, 'red'), (0, 'yellow'), (.12, 'pink')): pipe([(x, y + .1, z + .2), (x + k, y + .1, z + .46)], .013, 'moss'); ball(x + k, y + .08, z + .5, .075, f)
    else: loaf(x, y, z, .9)
    bell_lamp(x, 1.95, 1.25, power=(56, 66, 72)[tier - 1], shade='steel_dark' if tier == 1 else 'teal' if tier == 2 else 'brass', r=.5)


def soup_sign(x, tier, z=3.1, r=.52):
    """An enamel plate with the only thing on the menu painted on it."""
    y = DEPTH; cyl(x, y - .05, z, r, .08, mat('teal', .3, wear=.4, coat=.5), axis='y'); g = y - .12; lit = tier == 3; hot = glow('#ffb03a', 1.7, dark='#8a6a3a') if lit else mat('amber', .5); pale = glow('#fff0cc', 2.2, dark='#b0a488') if lit else mat('cream', .5); ring(x, y - .1, z, r * .9, .03, pale)
    if lit: light(x, y - .6, z, 9, '#ffc060', r * 2); mark('blink', x, g, z, r, 'amber')
    slab([(x + math.cos(a) * r * .55, z - r * .02 + math.sin(a) * r * .5) for a in [math.pi + math.pi * k / 14 for k in range(15)]], g, .02, hot, 0); box(x, g, z - r * .06, r * 1.25, .03, r * .1, pale, .01)
    for k in (-1, 0, 1): pipe([(x + k * r * .28, g, z + r * .14), (x + k * r * .28 + .05, g, z + r * .28), (x + k * r * .28 - .03, g, z + r * .42), (x + k * r * .28 + .03, g, z + r * .56)], .02, pale, .06)


def greens(x, y):
    """This morning's box from the farm."""
    box(x, y, 0, .9, .5, .4, mat('wood', .7, wear=.4), .03); box(x, y - .26, .16, .92, .03, .05, 'wood_dark', .01)
    for i in range(9): ball(x - .32 + (i % 5) * .16, y - .1 + .2 * (i // 5), .44 + .05 * (i % 2), .115, mat(('red', 'leaf', 'orange', 'red', 'plum')[i % 5], .35, coat=.4))
    for k in (-.1, 0, .1): pipe([(x + .3 + k * .5, y + .1, .4), (x + .3 + k * 1.6, y + .1, .72)], .035, 'leaf')


def build(bays, tier):
    look = dict(wall=('#d9c8a4', '#f3e3c0', '#fbecc9')[tier - 1], dado=('#8a4334', '#b23c2c', '#bd3e2d')[tier - 1], trim=('#55302a', '#65291f', '#6a2a20')[tier - 1], floor=('#bfae8c', '#e2cda2', '#ecd6aa')[tier - 1], plan='tiles', ceil=('#7a6552', '#a5826a', '#b89072')[tier - 1], fill='#ffe0b0')
    W, t = shell(bays, look, tier, dado=1.3, panels=False, beams=False); rnd = random.Random(5); wood = mat('#6a2a20', .5, wear=.3)
    if tier == 3: best(W, ('#fbeecb', '#c23e2e'))
    for x in (.14, 17.2, 20.9, W - .14): box(x, DEPTH - .14, 0, .28, .28, H, wood, .05)
    # the kitchen half is tiled to the ceiling, the other half has a band
    ct = [mat(('#e6dabd', '#fff3d8', '#fff6e0')[tier - 1], .28, wear=FADE[tier] * .8, coat=.5), mat(('#cdbf9f', '#f0dfb8', '#f5e6c2')[tier - 1], .28, wear=FADE[tier] * .8, coat=.5), mat('brick', .3, wear=.3, coat=.4)]
    many([(.5 + (i + (j % 2) * .5) * .46, DEPTH - .02, 1.5 + j * .27, .43, .05, .24, 0, 2 if tier > 1 and j == 1 else rnd.randrange(2)) for i in range(36) for j in range(11) if not (tier == 1 and rnd.random() < .16)], ct, .012)
    n = round(17.2 / .3); many([(21.1 + 17.1 * (i + .5) / n, DEPTH - .02, 1.52 + j * .28, .27, .05, .25, 0, (i + j) % 2) for i in range(n) for j in range(1 if tier == 1 else 2) if not (tier == 1 and i % 9 == 4)], [mat('brick', .35, wear=.4, coat=.4), mat('cream', .35, wear=.4, coat=.4)], .012)
    # left: the counter and the range
    counter(5.55, 9.0, tier, (['plates', 'big', 'bread', 'pea', 'lid'], ['plates', 'big', 'bread', 'lid', 'big', 'pea', 'fruit'], ['cakes', 'big', 'bread', 'lid', 'big', 'pea', 'fruit'])[tier - 1]); sign(6.3, 2.8, tier); cooker(13.55, tier); menu(16.25, 1.95, .95, 1.5, tier)
    table_set(10.75, 1.7, tier, 1 if tier < 3 else 2, cloth_c='teal')
    # right: cakes, booths, and somewhere to sing
    cake_case(22.85, tier)
    for x, sd in ((24.4, (1,)), (27.8, (-1, 1)), (31.2, (-1,))): divider(x, tier, sd)
    booth_table(26.1, tier, 0); booth_table(29.5, tier, 1); soup_sign(28.65, tier, 3.25, .72)
    grown(1.18, 35.2, 3.75, piano, 35.2, tier)
    if tier > 1: picture(25.75, 2.62, .95, .75, 'boat'); picture(31.75, 2.62, .95, .75, 'hills'); potplant(37.75, 3.3, 0, 1.75, 'red', seed=5); potplant(32.9, 3.6, 0, 1.5, 'teal', seed=2); rug(34.9, 1.5, 1.9, ('red', 'cream', 'teal', 'amber'), sy=.4)
    else: picture(31.75, 2.62, .95, .75, 'hills')
    if tier > 1: bunting(20.95, W - .2, 4.2, 3.9, .32); bunting(10.4, 17.4, 4.2, 3.9, .3)
    if tier == 3:
        for a, b in ((.3, 9.0), (9.0, 17.6), (20.6, 29.2), (29.2, W - .3)): bulbs(a, b, 3.0 if b < 18 else 2.3, H - .12, 11, .26)
        for x in (32.3, 36.4): basket(x, 2.2, 3.0)
        for i in range(24): ball(.98 + i * 9.14 / 23, 2.56, 2.86, .065, glow('#ffe0a0', 9))
        potplant(16.7, 2.7, 0, 1.3, 'teal', seed=3)
    bell_lamp(35.0, 1.9, .8, power=(50, 60, 66)[tier - 1], shade='steel_dark' if tier == 1 else 'teal' if tier == 2 else 'brass')
    for x in (3.0, 7.5, 13.5, 22.8, 28.0, 34.6): light(x, 1.0, H - .28, (32, 42, 50)[tier - 1], '#ffebcf', 3.0, size_y=.6, aim=(x, 3.6, 1.4))
    front(greens, .8, .32)
    P = [(3.2, 'tend', 1, 0), (13.9, 'work', 1, 1), (21.9, 'work', 1, 0), (33.6, 'type', 1, 0), (4.9, 'work', 2, 0), (15.5, 'carry', 2, 1), (1.6, 'carry', 3, 0), (32.0, 'carry', 3, 1)]
    S = [(6.6, 'idle', 1, 1), (23.5, 'idle', 1, 1), (35.2, 'talk', 1, 0), (36.9, 'talk', 1, 1), (8.1, 'idle', 2, 1), (17.0, 'read', 2, 1)]
    for x, a, least, f in P:
        if tier >= least: post(x, a, flip=bool(f))
    for x, a, least, f in S:
        if tier >= least: spot(x, 'dance' if a == 'talk' and tier == 3 else a, flip=bool(f))
    for x in (10.75, 26.1, 29.5):
        d = 1.15 if x < 20 else .95
        for e in (-1, 1): spot(x + e * d, 'sit', 1.35, flip=e > 0)
