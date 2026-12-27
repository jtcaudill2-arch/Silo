"""cafeteria: a striped awning over steaming pots, tables with checked cloths, and a piano."""
import kit
from props import *
from rooms.residences import bulbs, many, mug, oval, picture, wireless

LOOK = dict(wall='#f7e4bb', dado='#bd4a35', trim='#6e3228', floor='#e6d3a8', plan='tiles', ceil='#a8876a', fill='#ffe0b0')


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
    many([(x - w / 2 + (i + .5) * s, y - .46, .32 + j * .27, s - .03, .05, .24, 0, 0 if (i + j) % 2 else 1) for i in range(n) for j in range(3)], [mat('teal', .3, wear=.35, coat=.4), mat('cream', .3, wear=.3, coat=.4)], .015)
    box(x, y - .04, 1.0, w + .16, 1.1, .1, mat('wood', .35, wear=.35, coat=.3), .035)
    z = 1.1; step = (w - .5) / max(1, len(pots)); px = x - w / 2 + .25 + step / 2
    for k in pots:
        if k == 'big': pot(px, y, z, .36, .5, 'copper', 'orange')
        elif k == 'pea': pot(px, y, z, .31, .4, 'steel', 'leaf')
        elif k == 'lid': pot(px, y, z, .33, .4, 'red', lid=True)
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


def table_set(x, w, tier, seed=0, y=1.75, cloth_c='red', posts=True, lamp='amber'):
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
        if posts: post(x + sx * (w / 2 + .3), 'sit', 1.35, flip=sx > 0)
    bell_lamp(x, 2.1, .85, power=70, shade=lamp, r=.46)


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


def cake_case(x, tier):
    """Glass shelves of pies."""
    y = 3.6; w = 2.2; box(x, y, 0, w, .85, .62, mat('verdigris', .45, wear=.4), .05)
    n = 6; many([(x + (i - 2.5) * .35, y - .44, .32, .3, .05, .42, 0, 0) for i in range(n)], [mat(mixc('verdigris', 'cream', .35), .4, wear=.3)], .02)
    for z in (.62, 1.2, 1.78): box(x, y, z, w, .8, .05, 'chrome' if z > .7 else 'cream', .02)
    for s in (-1, 1): box(x + s * (w / 2 - .03), y - .37, .62, .06, .06, 1.2, 'chrome', .01); box(x + s * (w / 2 - .03), y + .37, .62, .06, .06, 1.2, 'chrome', .01)
    box(x, y + .38, .66, w - .1, .03, 1.12, mat('cream', .5), 0); cyl(x, y - .3, 1.74, .035, w - .3, glow('#fff0cc', 9), axis='x'); cyl(x, y - .3, 1.17, .03, w - .3, glow('#fff0cc', 7), axis='x'); light(x, y - .3, 1.68, 14, '#ffeccc', 1.6, size_y=.2); light(x, y - .3, 1.12, 10, '#ffeccc', 1.6, size_y=.2)
    for i in range(4): cake(x - .78 + i * .52, y - .05, .67, [0, 1, 0, 2][i], .88); cake(x - .78 + i * .52, y - .05, 1.25, [2, 0, 1, 0][i], .88)
    box(x, y - .42, .64, w - .1, .02, 1.12, glass('#d8eef0', .12), 0)
    urn(x - .55, y, 1.83); plates(x + .3, y, 1.83, 7, 'mint'); loaf(x + .78, y, 1.83, 1.0) 


def rack(x, tier, w=1.7):
    """Plates standing on a wall rack, cups on hooks."""
    for i, z in enumerate((2.15, 2.85)):
        box(x, 4.02, z, w, .34, .07, mat('wood', .5, wear=.5), .02); box(x, 3.9, z + .16, w, .04, .04, 'wood_dark', .01)
        for k in range(int(w / .36)): q = x - w / 2 + .24 + k * .36; cyl(q, 4.06, z + .25, .16, .04, mat(['cream', 'teal', 'cream', 'amber'][(k + i) % 4], .3, coat=.5), axis='y'); cyl(q, 4.03, z + .25, .1, .02, mat('white', .3, coat=.4), axis='y')
    for k in range(int(w / .3)): q = x - w / 2 + .2 + k * .3; cyl(q, 3.94, 1.93, .065, .13, mat(['red', 'mint', 'blue'][k % 3], .3, coat=.5), bevel=.015); pipe([(q, 3.94, 2.15), (q, 3.94, 2.07)], .012, 'brass')
    for s in (-1, 1): box(x + s * (w / 2 - .03), 4.05, 2.0, .07, .28, 1.35, mat('wood_dark', .5), .02)


def soup_sign(x, tier, z=3.1, r=.52):
    """An enamel plate with the only thing on the menu painted on it."""
    y = DEPTH; cyl(x, y - .05, z, r, .08, mat('teal', .3, wear=.4, coat=.5), axis='y'); g = y - .12; lit = tier == 3; hot = glow('#ffb03a', 1.7, dark='#8a6a3a') if lit else mat('amber', .5); pale = glow('#fff0cc', 2.2, dark='#b0a488') if lit else mat('cream', .5); ring(x, y - .1, z, r * .9, .03, pale)
    if lit: light(x, y - .6, z, 9, '#ffc060', r * 2); mark('blink', x, g, z, r, 'amber')
    slab([(x + math.cos(a) * r * .55, z - r * .02 + math.sin(a) * r * .5) for a in [math.pi + math.pi * k / 14 for k in range(15)]], g, .02, hot, 0); box(x, g, z - r * .06, r * 1.25, .03, r * .1, pale, .01)
    for k in (-1, 0, 1): pipe([(x + k * r * .28, g, z + r * .14), (x + k * r * .28 + .05, g, z + r * .28), (x + k * r * .28 - .03, g, z + r * .42), (x + k * r * .28 + .03, g, z + r * .56)], .02, pale, .06)


def build(bays, tier):
    W, t = shell(bays, LOOK, tier, panels=False)
    # a band of tiles above the lower wall
    n = round(W / .32); many([(W * (i + .5) / n, DEPTH - .02, 1.62, W / n - .03, .05, .24, 0, i % 2) for i in range(n)], [mat('teal', .35, wear=.4, coat=.4), mat('cream', .35, wear=.4, coat=.4)], .012)
    if bays == 1:
        counter(2.45, 3.3, tier, ['big', 'bread', 'pea']); sign(2.45, 1.5, tier); menu(5.35, tier=tier)
        table_set(4.35, 1.3, tier, 0); post(1.45, 'work')
    elif bays == 2:
        counter(2.95, 4.3, tier, ['plates', 'big', 'bread', 'pea', 'fruit']); sign(2.95, 2.4, tier); post(1.2, 'work'); post(2.75, 'tend'); post(4.95, 'carry', flip=True)
        menu(5.72, 1.85, .8, 1.3, tier)
        piano(8.25, tier); soup_sign(8.6, tier, 3.2, .5); rack(10.9, tier, 2.0); table_set(10.35, 2.3, tier, 1, cloth_c='teal', lamp='red'); post(7.45, 'talk')
    elif bays == 3:
        piano(2.6, tier); picture(4.75, 2.2, .9, .7, 'hills'); picture(4.7, 3.1, .7, .6, 'flower'); table_set(3.75, 2.2, tier, 1, cloth_c='teal', lamp='red'); post(.95, 'talk')
        counter(9.6, 6.0, tier, ['plates', 'big', 'bread', 'lid', 'pea', 'cakes']); sign(9.6, 2.6, tier); post(7.4, 'work'); post(9.7, 'tend'); post(11.9, 'work', flip=True)
        menu(13.7, tier=tier); cake_case(15.6, tier); table_set(15.5, 2.2, tier, 2, cloth_c='amber', lamp='teal'); post(18.3, 'carry', flip=True); rack(17.75, tier, 1.3); 
    else:
        rack(1.75, tier); table_set(2.75, 2.0, tier, 1, cloth_c='teal', lamp='red')
        counter(7.75, 6.2, tier, ['plates', 'big', 'bread', 'lid', 'pea', 'fruit']); sign(7.75, 2.6, tier); post(5.6, 'work'); post(7.9, 'tend'); post(10.2, 'work', flip=True)
        menu(11.75, tier=tier); picture(13.7, 2.2, 1.0, .75, 'boat')
        cake_case(15.75, tier); table_set(16.9, 2.2, tier, 2, cloth_c='red', lamp='amber'); post(14.1, 'talk'); post(11.6, 'carry', flip=True)
        piano(20.2, tier); soup_sign(18.2, tier, 2.95, .58); picture(21.9, 2.3, .9, .7, 'hills'); table_set(21.4, 2.2, tier, 3, cloth_c='teal', lamp='red'); post(24.4, 'talk', flip=True); potplant(24.4, 3.6, 0, 1.6, 'red', seed=5)
    for b in range(bays):
        if tier > 1 or b != (0 if bays > 1 else 1): bunting(b * BAY + .3, (b + 1) * BAY - .3, 4.12, 3.7 if tier > 1 else 3.9, .28)
        light(b * BAY + 3.2, 1.2, H - .3, 40, '#ffe0b0', 2.6)
    if tier == 3: [bulbs(b * BAY + .3, (b + 1) * BAY - .3, 2.9, H - .15, 9, .22) for b in range(bays)]
