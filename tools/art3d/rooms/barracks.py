"""barracks: iron bunks made tight, a pot-bellied stove, the drill roster and a dart board."""
import kit
from props import *
from rooms.residences import cat, drape, many, mug, oval, picture, wireless

LOOK = dict(wall='#d2cc9c', dado='#667a48', trim='#38422f', floor='#857a68', plan='plates', ceil='#6f705a', fill='#ffe2b0')
KHAKI, DRAB = '#8d9150', '#5b6638'


def army_bunk(x, k, tier, flip=False, y=3.3):
    """Two up, blankets folded square. Head to the left, or right when flipped."""
    d = -1 if flip else 1; w = 2.65; iron = mat('#4d5a3c', .4, .1, wear={1: .7, 2: .4, 3: .2}[tier], coat=.2); wr = {1: .6, 2: .35, 3: .2}[tier]
    for s in (-1, 1):
        px = x + s * w / 2; pipe([(px, y - .6, 0), (px, y - .6, 3.05), (px, y + .6, 3.05), (px, y + .6, 0)], .06, iron, .25)
        for z in (.78, 2.36, 2.72): cyl(px, y, z, .03, 1.2, iron, axis='y')
        for yy in (-.6, .6): cyl(px, y + yy, 0, .09, .06, 'rubber')
    for i, z in enumerate((.46, 2.0)):
        box(x, y - .6, z, w, .08, .12, iron, .02); box(x, y + .6, z, w, .08, .12, iron, .02); [cyl(x + (j - 4) * .28, y, z + .04, .018, 1.2, 'steel', axis='y', bevel=0) for j in range(9)]
        cloth(x, y, z + .1, w - .14, 1.16, mat('#e3d9bd', .9, wear=wr * .5), .17, .08); cloth(x - d * .95, y - .06, z + .28, .58, .88, mat('white', .9), .12, .14)
        b = [KHAKI, '#7d6a48', '#6f8a6a', '#a07a45'][(k * 2 + i) % 4]; cloth(x + d * .2, y - .02, z + .2, 1.72, 1.24, mat(b, .95, wear=wr), .12, .1); box(x + d * .2, y - .63, z + .06, 1.6, .04, .27, mat(b, .95, wear=wr), .015); box(x - d * .52, y - .645, z + .06, .16, .035, .27, mat('cream', .95), .012); box(x + d * .92, y - .645, z + .06, .1, .035, .27, mat('red' if k % 2 else 'amber', .9), .01)
        for j, c in enumerate((b, 'cream', b)): box(x + d * 1.02, y - .1, z + .36 + j * .085, .5, .8, .08, mat(mixc(c, 'cream', .12 * j), .95), .035)
        box(x - d * (w / 2 - .32), y - .66, z + .06, .3, .03, .22, mat('#e8dcae', .6), .01); text(str(k * 2 + i + 1), x - d * (w / 2 - .32), y - .68, z + .1, .2, 'ink', .004); bed(x, y - .3, z + .3, flip)
    lx = x + d * (w / 2 - .3)      # ladder hooked over the foot
    for s in (-.16, .16): pipe([(lx + s, y - .72, .05), (lx + s, y - .72, 2.3), (lx + s, y - .6, 2.38)], .03, iron, .05)
    for j in range(5): cyl(lx, y - .72, .35 + j * .4, .025, .32, 'steel', axis='x')
    # what hangs off the end of it
    hx = x - d * (w / 2); helmet(hx, y - .62, 3.08) if k % 2 == 0 else None


def helmet(x, y, z, m='#6d7a40'):
    c = mat(m, .5, wear=.3); dome(x, y, z, .24, c, .85); cyl(x, y, z - .01, .28, .035, c); pipe([(x - .2, y - .14, z), (x - .1, y - .24, z - .14), (x + .1, y - .24, z - .14), (x + .2, y - .14, z)], .014, 'leather')


def footlocker(x, y, n=1, open_=False, w=1.05, c='#6d7a40'):
    """Everything you own goes in here. It is not a big box."""
    m = mat(c, .5, wear=.55); box(x, y, .02, w, .56, .36, m, .035); box(x, y, .37, w + .03, .59, .11, mat(mixc(c, 'cream', .1), .5, wear=.5), .035)
    for s in (-1, 1): box(x + s * w * .36, y - .285, .03, .08, .03, .42, 'brass', .01); [box(x + s * w / 2, y - .27 * q, .04, .06, .06, .34, 'steel_dark', .015) for q in (-1, 1)]
    box(x, y - .3, .3, .14, .04, .13, 'brass', .015); text(str(n), x - w * .2, y - .295, .1, .18, 'cream', .004)


def stove(x, tier, y=3.25):
    """Fat, black and always lit. The best seat in the room is next to it."""
    ir = mat('#3a3a40', .45, .3, wear=.35); br = mat('brass', .3, .6)
    for a in (.8, 2.35, 3.95, 5.5): o = cyl(x + math.cos(a) * .42, y + math.sin(a) * .36, 0, .05, .34, ir, r2=.09)
    cyl(x, y, .28, .52, .12, ir, bevel=.04); ball(x, y, .98, .64, ir, sz=1.0); cyl(x, y, 1.48, .42, .12, ir, r2=.48, bevel=.03); cyl(x, y, 1.6, .54, .08, ir, bevel=.03)
    for z in (.62, 1.34): ring(x, y, z, .56 if z < 1 else .52, .035, br, axis='z')
    box(x, y - .6, .7, .56, .12, .5, ir, .06); box(x, y - .67, .77, .42, .03, .36, glow('#ff8a2a', {1: 3, 2: 4, 3: 5}[tier], dark='#3a2018'), .03); [box(x + (k - 1.5) * .11, y - .7, .77, .035, .03, .36, ir, .008) for k in range(4)]; ball(x + .33, y - .68, .95, .045, br)
    light(x, y - 1.0, .9, 34, '#ff8a3a', .4, 'POINT'); mark('fire', x, y - .7, .9, .22, '#ff8a2a')
    pipe([(x + .05, y + .15, 1.6), (x + .05, y + .15, 3.4), (x + .05, y + .15, H)], .17, ir); [cyl(x + .05, y + .15, z, .2, .07, br) for z in (1.95, 2.85, 3.7)]
    k = mat('#c2492f' if tier < 3 else 'copper', .25, 0 if tier < 3 else .6, coat=.6); cyl(x - .16, y - .16, 1.68, .22, .24, k, r2=.17, bevel=.05); dome(x - .16, y - .16, 1.92, .16, k, .45); ball(x - .16, y - .16, 2.0, .035, 'ink'); pipe([(x - .34, y - .16, 1.78), (x - .5, y - .16, 1.92)], .035, k); pipe([(x - .32, y - .16, 1.98), (x - .28, y - .16, 2.18), (x - .04, y - .16, 2.18), (x, y - .16, 1.98)], .018, 'ink', .08); mark('steam', x - .5, y - .16, 1.95, .14)


def dartboard(x, z=2.55, r=.46):
    y = DEPTH; box(x, y - .04, z - r - .1, r * 2 + .3, .08, r * 2 + .2, mat('wood_dark', .6, wear=.4), .03); cyl(x, y - .11, z, r, .1, 'ink', axis='y'); n = 20
    def make(bm):
        for i in range(n):
            a, b = math.tau * i / n, math.tau * (i + 1) / n
            for r0, r1, k in ((0, r * .78, i % 2), (r * .44, r * .5, 2 + i % 2), (r * .74, r * .8, 2 + i % 2)):
                e = 0 if k < 2 else -.004; bm.faces.new([bm.verts.new((math.cos(q) * R, e, math.sin(q) * R)) for q, R in (((a, r0), (b, r0)) if r0 else ((a, 0),)) + ((b, r1), (a, r1))]).material_index = k
    o = kit._add(kit._mesh('darts', make), mat('cream', .8)); [o.data.materials.append(mat(c, .8)) for c in ('ink', 'red', 'green')]; o.location = (x, y - .17, z); cyl(x, y - .175, z, r * .09, .015, 'green', axis='y', bevel=0); cyl(x, y - .18, z, r * .04, .015, 'red', axis='y', bevel=0)
    for dx, dz, c in ((.05, .06, 'red'), (-.13, .2, 'yellow'), (.22, -.1, 'red')): cyl(x + dx, y - .27, z + dz, .012, .18, 'chrome', axis='y', bevel=0); cyl(x + dx, y - .38, z + dz, .022, .06, 'brass', axis='y'); [slab([(x + dx - .06, z + dz - .01), (x + dx + .06, z + dz - .01), (x + dx + .06, z + dz + .01), (x + dx - .06, z + dz + .01)], y - .45, .08, c, 0), slab([(x + dx - .01, z + dz - .06), (x + dx + .01, z + dz - .06), (x + dx + .01, z + dz + .06), (x + dx - .01, z + dz + .06)], y - .45, .08, c, 0)]


def roster(x, z=1.95, w=1.35, h=1.5, tier=1):
    """Who runs, who climbs, and who peels potatoes."""
    y = DEPTH; box(x, y - .05, z, w, .1, h, mat('wood', .5, wear=.4), .035); box(x, y - .11, z + .07, w - .14, .03, h - .14, mat('#35443a', .85, wear=.4), .01); text('DRILL', x, y - .135, z + h - .38, .3, mat('#f3e8c4', .8), .006)
    rows = 5; q = lambda j: z + h - .58 - j * .175; r = random.Random(4)
    many([(x, y - .135, z + h - .47, w - .3, .012, .018, 0, 0)] + [(x - w * .24 + r.uniform(-.03, .03), y - .135, q(j), w * .32, .012, .05, 0, 0) for j in range(rows)] + [(x + (.08 + k * .17) * w, y - .135, q(j), .12, .012, .12, 0, 1 if (j * 2 + k * 3) % 4 else 2) for j in range(rows) for k in range(3)], [mat('#d9d0b0', .9), mat('#6f8a5a', .8), mat('amber', .8)], 0)
    cyl(x + w * .4, y - .16, z + .02, .022, .22, 'white', axis='x')


def pegs(x, w=1.4, z=2.35, things=('coat', 'helmet', 'pack')):
    """Kit on hooks, boots in a row underneath."""
    y = DEPTH; box(x, y - .06, z, w, .1, .15, mat('wood_dark', .5, wear=.4), .03); n = len(things)
    for i, k in enumerate(things):
        q = x - w / 2 + w * (i + .5) / n; cyl(q, y - .16, z + .07, .03, .2, 'brass', axis='y')
        if k == 'helmet': helmet(q, y - .28, z - .12)
        elif k == 'coat':
            c = mat('#66723e', .9); slab([(q - .1, z), (q + .1, z), (q + .22, z - .12), (q + .2, z - .6), (q + .25, z - 1.05), (q - .25, z - 1.05), (q - .2, z - .6), (q - .22, z - .12)], y - .3, .14, c, .05); [pipe([(q + s * .19, y - .24, z - .13), (q + s * .27, y - .3, z - .45), (q + s * .25, y - .32, z - .78)], .07, c, .15) for s in (-1, 1)]; box(q, y - .32, z - .62, .43, .05, .08, 'leather', .015); box(q, y - .35, z - .62, .08, .03, .08, 'brass', .01); [ball(q + .02, y - .32, z - .25 - j * .16, .022, 'brass') for j in range(2)]
        elif k == 'pack': box(q, y - .28, z - .62, .4, .28, .54, mat('#8a7a48', .85, wear=.4), .1, seg=4); box(q, y - .44, z - .58, .28, .08, .22, mat('#7a6b3e', .85), .04); cyl(q, y - .3, z - .04, .1, .46, mat('#a08a5a', .9), axis='x'); [box(q + s * .1, y - .43, z - .34, .05, .03, .26, 'leather', .01) for s in (-1, 1)]
        elif k == 'canteen': cyl(q, y - .24, z - .34, .17, .13, mat(DRAB, .8), axis='y', bevel=.05); cyl(q, y - .24, z - .17, .045, .08, 'steel_dark'); pipe([(q - .14, y - .22, z - .24), (q, y - .2, z + .06), (q + .14, y - .22, z - .24)], .014, 'leather')
    for i in range(int(w / .5)):
        q = x - w / 2 + .28 + i * .5
        for s in (-.1, .1): box(q + s, 3.62, 0, .17, .42, .15, mat('#4a3020', .35, coat=.4), .06); box(q + s, 3.74, .08, .16, .2, .34, mat('#4a3020', .35, coat=.4), .05)


def card_table(x, tier, y=1.85, posts=True):
    """An ammunition crate, two boxes and a game nobody is winning."""
    box(x, y, 0, 1.15, .74, .72, mat('wood', .6, wear=.6), .03); [box(x, y - .38, z, 1.18, .03, .1, mat('#7d5430', .6), .01) for z in (.08, .54)]; box(x, y, .72, 1.3, .86, .07, mat('#a87a45', .55, wear=.5), .02); text('STORES', x, y - .4, .28, .2, mat('#3a2a20', .8), .004)
    z = .795; r = random.Random(6)
    for i in range(7): o = box(x - .32 + .1 * i, y - .2 + r.uniform(-.12, .2), z + i * .003, .13, .19, .008, 'white' if i % 3 else 'red', 0, r.uniform(-40, 40))
    lx = x + .08; cyl(lx, y + .2, z, .13, .07, 'steel_dark'); cyl(lx, y + .2, z + .07, .1, .24, glow('#ffb84e', 4)); cyl(lx, y + .2, z + .31, .13, .07, 'steel_dark', r2=.06); [cyl(lx + s * .11, y + .2, z + .05, .012, .28, 'steel_dark') for s in (-1, 1)]; ring(lx, y + .2, z + .42, .09, .012, 'steel_dark'); light(lx, y - .1, z + .4, 12, '#ffb45a', .2, 'POINT'); mark('lamp', lx, y + .1, z + .19, .2, '#ffb84e')
    mug(x + .44, y - .16, z, '#6d7a40', 1.1); mug(x - .46, y + .22, z, 'red', 1.1)
    for i, s in enumerate((-1, 1)): box(x + s * 1.0, 1.7, 0, .52, .52, .44, mat(['wood', '#6d7a40'][i], .6, wear=.6), .03); cloth(x + s * 1.0, 1.7, .42, .5, .5, mat(KHAKI, .95), .08, .06); post(x + s * 1.0, 'sit', 1.4, flip=s > 0) if posts else None


def pennant(x, z=3.3, c='red', text_='1ST', w=1.3):
    y = DEPTH - .05; slab([(x - w / 2, z + .24), (x - w / 2, z - .24), (x + w / 2, z)], y - .03, .03, mat(c, .9, wear=.3), .005); box(x - w / 2, y - .02, z - .27, .07, .05, .54, 'cream', .01); text(text_, x - w * .22, y - .05, z - .09, .22, 'cream', .004)


def weights(x, y=2.6):
    """The bar lives on the floor. So do most people who try it."""
    cyl(x, y, .3, .03, 1.7, 'chrome', axis='x'); [cyl(x + s * (.6 + .1 * k), y, .3, .3 - .06 * k, .09, mat(['ink', 'red', 'ink'][k], .5), axis='x') for s in (-1, 1) for k in range(3)]


def punchbag(x, y=2.7):
    m = mat('#a8452e', .6, wear=.5, coat=.2); [pipe([(x + math.cos(a) * .22, y + math.sin(a) * .2, 3.05), (x, y, 3.5)], .014, 'steel') for a in (.5, 2.6, 4.7)]; cyl(x, y, 3.45, .02, H - 3.45, 'steel'); cyl(x, y, 1.45, .31, 1.6, m, bevel=.12); [cyl(x, y, z, .318, .06, 'cream') for z in (1.75, 2.65)]; box(x + .1, y - .3, 2.1, .24, .04, .2, mat('#c9a06a', .8), .01, 0, 8)


def bugle(x, z=3.2):
    b = mat('brass', .2, .7); y = DEPTH - .16; pipe([(x - .4, y, z + .1), (x + .2, y, z + .1), (x + .34, y, z), (x + .2, y, z - .1), (x - .1, y, z - .1), (x - .2, y, z), (x - .1, y, z + .05), (x + .3, y, z + .05)], .025, b, .08); o = cyl(x + .45, y, z + .05, .03, .34, b, axis='x', r2=.15); pipe([(x - .05, y - .02, z - .1), (x, y - .04, z - .38), (x + .1, y - .02, z - .1)], .018, 'red', .1)


def cups(x, z=2.95, w=1.15):
    """Won at the tug of war, mostly."""
    box(x, 4.02, z, w, .34, .07, 'wood', .02); b = mat('brass', .2, .65)
    for i, (dx, s) in enumerate(((-.34, .8), (.02, 1.15), (.38, .75))): cyl(x + dx, 4.0, z + .07, .1 * s, .07 * s, 'wood_dark'); cyl(x + dx, 4.0, z + .07 + .06 * s, .03 * s, .12 * s, b); cyl(x + dx, 4.0, z + .07 + .16 * s, .06 * s, .2 * s, b, r2=.14 * s, bevel=.02); [ring(x + dx + k * .15 * s, 4.0, z + .07 + .28 * s, .055 * s, .013, b) for k in (-1, 1)]


def build(bays, tier):
    W, t = shell(bays, LOOK, tier)
    def lamp(x, p=78): bell_lamp(x, 1.9, .72, '#ffd08a', p, '#5f7a45', .46)
    if bays == 1:
        army_bunk(1.95, 0, tier); stove(4.75, tier); dartboard(3.95, 2.75, .36); footlocker(1.4, 2.3, 1); pegs(5.75, .7, 2.3, ('coat',)); lamp(3.5)
        box(3.75, 1.9, 0, .52, .52, .44, mat('wood', .6, wear=.6), .03); cloth(3.75, 1.9, .42, .5, .5, mat(KHAKI, .95), .08, .06); post(3.75, 'sit', 1.4); post(5.5, 'talk', flip=True)
        if tier == 2: pennant(5.45, 3.45, 'red', '1ST', 1.0)
    elif bays == 2:
        army_bunk(1.95, 0, tier); army_bunk(10.85, 1, tier, True); roster(4.55, 1.9, 1.35, 1.5, tier); footlocker(1.5, 2.25, 1); footlocker(4.45, 3.55, 2, c='#8a7a48'); lamp(3.6); lamp(9.2)
        stove(8.45, tier); dartboard(7.35, 2.65, .4); pegs(5.75, .5, 2.4, ('helmet',)) if tier > 1 else None; footlocker(11.3, 2.25, 3)
        card_table(4.05, tier); post(7.45, 'talk'); post(9.65, 'talk', flip=True)
        if tier > 1: pennant(7.25, 3.5, 'red', '1ST', 1.15); weights(9.3, 2.1)
        if tier == 3: bugle(4.55, 3.75); wireless(4.45, 3.5, .48, 1.0, 'wood', tier)
    elif bays == 3:
        army_bunk(1.95, 0, tier); roster(4.75, 1.9, 1.5, 1.6, tier); footlocker(1.5, 2.25, 1); footlocker(4.75, 3.55, 2, c='#8a7a48'); lamp(3.6); post(5.0, 'talk'); post(6.4, 'talk', flip=True)
        stove(10.95, tier); pegs(7.75, 1.6, 2.45, ('coat', 'pack', 'helmet')); dartboard(9.45, 2.65, .5); card_table(8.75, tier); lamp(8.75); footlocker(9.45, 3.55, 5)
        punchbag(13.75); weights(13.9, 2.0); army_bunk(17.0, 1, tier, True); footlocker(17.6, 2.25, 3); lamp(15.2); pennant(14.95, 3.05, 'red', '1ST', 1.0); post(12.2, 'talk'); post(14.7, 'talk', flip=True)
        if tier == 3: bugle(4.75, 3.72); wireless(4.75, 3.5, .48, 1.0, 'wood', tier)
    else:
        army_bunk(1.95, 0, tier); army_bunk(5.05, 1, tier, True); footlocker(1.5, 2.25, 1); footlocker(5.5, 2.25, 2); lamp(3.5); post(4.9, 'idle')
        stove(8.7, tier); pegs(7.35, 1.0, 2.45, ('coat', 'helmet')); roster(10.35, 1.9, 1.5, 1.6, tier); card_table(8.95, tier); dartboard(12.0, 2.6, .45); footlocker(11.6, 3.4, 5, c='#8a7a48'); lamp(9.4); post(11.4, 'talk', flip=True)
        punchbag(14.6); weights(14.5, 2.0); pennant(14.0, 3.35, 'red', '1ST', 1.2); pegs(16.6, 1.9, 2.45, ('pack', 'coat', 'canteen', 'helmet')); lamp(15.9); post(15.9, 'talk'); post(17.6, 'talk', flip=True)
        army_bunk(20.55, 2, tier); army_bunk(23.65, 3, tier, True); footlocker(20.1, 2.25, 3); footlocker(24.1, 2.25, 4); lamp(22.1); post(20.7, 'idle', flip=True)
        if tier == 3: bugle(10.35, 3.72); wireless(11.6, 3.4, .48, 1.0, 'wood', tier)
    for b in range(bays): light(b * BAY + 3.2, 1.1, H - .3, 38 + 10 * tier, '#ffecc8', 2.6)
    if tier == 3: cups(*{1: (5.35, 3.0, 1.0), 2: (5.45, 3.35, .9), 3: (15.0, 3.45), 4: (12.0, 3.3)}[bays])
    if tier > 1:      # a red line along the wall, freshly painted
        box(W / 2, DEPTH - .015, 1.6, W, .03, .07, mat('red' if tier == 3 else '#a8603a', .6), 0)
