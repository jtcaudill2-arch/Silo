"""air_filtration: fans as tall as a person in the back wall, fat ducts, pleated filters, and a canary to be sure."""
import bmesh

import kit
from props import *
from rooms.generator_hall import paint, rivets, stripes, plate, mug, toolbox

LOOK = dict(wall='#dce8e0', dado='#84b8a6', trim='#48655f', floor='#98a5a1', plan='plates', ceil='#7c8f8a', fill='#fff2dc')


def big_fan(x, tier, r=1.25, z=2.35):
    """The hero: a fan in a square mint housing. The game turns the blades; the ones here are the still set behind them."""
    y = DEPTH - .1; m = paint('#8fd0b4', tier, dull='#7c7a68'); st = mat('steel', .3, .45, wear=.35); dk = mat('steel_dark', .45, .3, wear=.4); br = mat('brass', .28, .7)
    box(x, y - .02, z - r - .34, 2 * r + .68, .3, 2 * r + .68, m, .16); fan(x, z, r, y - .16)
    ring(x, y - .3, z, r + .15, .12, st); ring(x, y - .34, z, r + .02, .045, br if tier == 3 else dk)
    c = r + .16; rivets([(x + a * c, y - .19, z + b * c) for a in (-1, 1) for b in (-1, 1)], .085, dk); rivets([(x + (r + .16) * math.cos(q), y - .42, z + (r + .16) * math.sin(q)) for q in [k * math.pi / 8 + .2 for k in range(16)]], .035, 'chrome')
    bl = mat('#4c6268', .4, .3)                                      # the still blades: broad, swept, dark
    for k in range(5):
        a = k * 2 * math.pi / 5 + .3; p = [(.2, -.25), (.55, -.42), (.93, -.30), (.97, .02), (.9, .20), (.55, .16), (.2, .25)]
        slab([(x + r * u * math.cos(a + v * .9), z + r * u * math.sin(a + v * .9)) for u, v in p], y - .3, .03, bl, .01)
    cyl(x, y - .33, z, r * .2, .16, m, axis='y', bevel=.05); cyl(x, y - .42, z, r * .08, .06, br, axis='y')
    for q in (.42, .72): ring(x, y - .42, z, r * q, .016, st)
    for k in range(4): a = k * math.pi / 4 + .39; pipe([(x - math.cos(a) * r * 1.05, y - .42, z - math.sin(a) * r * 1.05), (x + math.cos(a) * r * 1.05, y - .42, z + math.sin(a) * r * 1.05)], .016, st)
    if tier == 3: ring(x, y - .3, z, r + .3, .025, glow('#d6fff0', 2.6)); light(x, y - .9, z, 12, '#d6fff0', 1.5, aim=(x, 0, 1))


def duct(pts, r=.3, tier=1, collars=True):
    """A fat round duct with collars along its straight runs."""
    m = mat('#b9c6c4', .32, .45, wear=(.55, .3, .15)[tier - 1]); pipe(pts, r, m, bend=r * 1.7)
    if not collars: return
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b); ax = max(range(3), key=lambda i: abs(b[i] - a[i])); n = max(1, round((L - 2 * r) / 1.1))
        for i in range(n):
            f = (r * 1.8 + (L - r * 3.6) * (i + .5) / n) / L if L > r * 4 else .5; p = [a[j] + (b[j] - a[j]) * f for j in range(3)]
            if ax == 2: cyl(p[0], p[1], p[2] - .05, r + .05, .1, mat('#8fd0b4', .4, wear=.3))
            else: cyl(*p, r + .05, .1, mat('#8fd0b4', .4, wear=.3), axis='xy'[ax])


def pleats(x, y, z, r, h, m='white', n=44):
    """A round filter: folded paper standing on end."""
    def make(bm):
        v = [[bm.verts.new((x + math.cos(i * math.pi / n) * r * (1 if i % 2 else .88), y + math.sin(i * math.pi / n) * r * (1 if i % 2 else .88), k)) for i in range(2 * n)] for k in (z, z + h)]
        for i in range(2 * n): j = (i + 1) % (2 * n); bm.faces.new((v[0][i], v[0][j], v[1][j], v[1][i]))
    kit._add(kit._mesh('pleats', make), mat(m, .75), smooth=False)


def drum_filter(x, tier, y=3.1, r=.72, h=2.0, two=True):
    """A pleated drum in a mint frame, fed from above by a duct."""
    m = paint('#5fb79a', tier, dull='#6c6a58'); d = mat('steel_dark', .4, .4, wear=.4); paper = 'white' if tier > 1 else '#e4dcc6'
    cyl(x, y, 0, r + .16, .3, d); cyl(x, y, .28, r + .1, .24, m, bevel=.06); pleats(x, y, .5, r, h); cyl(x, y, .5 + h * .5 - .06, r + .04, .12, m)
    cyl(x, y, .5 + h, r + .1, .22, m, bevel=.06); cyl(x, y, .7 + h, r * .9, .3, m, r2=.34)
    for a in (25, 155): q = math.radians(a); cyl(x + math.cos(q) * (r + .06), y - math.sin(q) * (r + .06), .4, .035, h + .2, 'chrome')
    duct([(x, y, .9 + h), (x, y, H)], .3, tier); gauge(x, y - r - .1, .41, .16, 45); mark('blink', x + .3, y - r - .1, .4, .05, 'green'); ball(x + .32, y - r * .92 - .1, .42, .05, glow('green', 4))


def rack(x, tier, cols=2, rows=3, y=3.6, w=1.0, dirty=((0, 1),), out=(1, 0)):
    """Flat filters in slots, a lamp by each; the worst is grey, and one is half out."""
    m = paint('#5fb79a', tier, dull='#6c6a58'); W0 = cols * w + .2; ph = .74; hh = rows * (ph + .1) + .2; am = mat('amber', .45, wear=.3)
    box(x, y + .1, 0, W0, .8, .25, 'steel_dark', .04); box(x, y + .1, .22, W0, .8, hh, m, .07); stripes(x, y - .32, .03, W0 - .06, .16)
    for i in range(cols):
        for j in range(rows):
            cx = x + (i - (cols - 1) / 2) * w; z = .32 + j * (ph + .1); bad = (i, j) in dirty; o = (i, j) == out; yy = y - .32 - (.34 if o else 0)
            if o: box(cx, y - .3, z, w - .12, .06, ph, 'ink', .02)
            box(cx, yy, z, w - .14, .12 + (.6 if o else 0), ph, am if o else mat('#d9d3bd', .5, wear=.3), .03); n = 8
            def make(bm, cx=cx, z=z, yy=yy, o=o):
                pw = (w - .32) / n; f = yy - .065 - (.3 if o else 0)
                for k in range(n):
                    p = cx - (w - .32) / 2 + pw * k; a, b, c = [(bm.verts.new((u, v, z + .08)), bm.verts.new((u, v, z + ph - .08))) for u, v in ((p, f), (p + pw / 2, f - .06), (p + pw, f))]
                    bm.faces.new((a[0], b[0], b[1], a[1])); bm.faces.new((b[0], c[0], c[1], b[1]))
            kit._add(kit._mesh('pleat', make), mat('#8d8168' if bad else 'white', .8), smooth=False)
            ball(cx + w * .5 - .1, yy - .08 - (.3 if o else 0), z + ph - .08, .035, glow('red' if bad else 'green', 5)); mark('blink', cx + w * .5 - .1, yy - .1, z + ph - .08, .05, 'red') if bad else None
    return .22 + hh


def bottles(x, tier, n=3, y=3.7):
    """Bottled air, strapped to the wall."""
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * .46; c = mat(('amber', 'white', 'teal')[i % 3], .3, wear=.3, coat=.4); cyl(cx, y, .05, .19, 1.45, c); dome(cx, y, 1.49, .19, c); cyl(cx, y, 1.64, .06, .16, 'brass'); wheel(cx, y + .1, 1.86, .09)
        cyl(cx, y, 1.12, .195, .12, 'cream' if i % 3 != 1 else 'red', bevel=.01)
    for z in (.45, 1.0): box(x, y - .2, z, n * .46 + .1, .05, .07, 'steel_dark', .02)


def canary(x, z=2.75, y=1.9):
    """The oldest air gauge there is, in a brass cage."""
    b = mat('brass', .3, .7); pipe([(x, y, H), (x, y, z + .78)], .02, 'rubber'); cyl(x, y, z, .3, .06, b); ring(x, y, z + .3, .3, .013, b, axis='z')
    for k in range(10): a = k * math.pi / 5; pipe([(x + math.cos(a) * .29, y + math.sin(a) * .29, z + .04), (x + math.cos(a) * .29, y + math.sin(a) * .29, z + .48), (x, y, z + .76)], .012, b, bend=.2)
    pipe([(x - .26, y, z + .22), (x + .26, y, z + .22)], .015, 'wood'); f = mat('#ffd83a', .6); ball(x, y, z + .34, .12, f, sx=.95, sy=.85, sz=1.1); ball(x + .06, y - .02, z + .48, .085, f); cyl(x + .15, y - .03, z + .47, .025, .06, 'orange', axis='x', r2=.004)
    slab([(x - .06, z + .32), (x - .2, z + .18), (x - .15, z + .16), (x - .02, z + .24)], y - .02, .05, f, .01); ball(x + .09, y - .09, z + .5, .014, 'ink'); ball(x - .03, y - .09, z + .34, .07, mat('#f0b42c', .6), sx=1.1, sy=.4, sz=.8)


def dial(x, z, r=.45, y=DEPTH - .1, needle=-50):
    """How good the air is, from red to green, for everybody to see."""
    cyl(x, y, z, r, .14, mat('steel_dark', .4, .3), axis='y', bevel=.04); cyl(x, y - .08, z, r * .88, .04, glow('#f7f2df', .9), axis='y', bevel=0)
    for i, c in enumerate(('#58b04c', '#58b04c', '#a8c24a', '#f2c53d', '#ee8b33', '#d4432f')):
        a0 = math.radians(205 - i * 38.5); q = [a0 - math.radians(36) * k / 4 for k in range(5)]
        slab([(x + math.cos(a) * r * .56, z + math.sin(a) * r * .56) for a in q] + [(x + math.cos(a) * r * .8, z + math.sin(a) * r * .8) for a in reversed(q)], y - .11, .02, glow(c, 1.2), 0)
    a = math.radians(needle); pipe([(x, y - .13, z), (x + math.sin(a) * r * .66, y - .13, z + math.cos(a) * r * .66)], .022, 'ink'); cyl(x, y - .12, z, .055, .05, 'red', axis='y')


def build(bays, tier):
    W, t = shell(bays, LOOK, tier); lamp = dict(color='#fff6e4', power=(58, 68, 80)[tier - 1])
    if bays == 1:
        duct([(0, 3.7, 4.0), (W, 3.7, 4.0)], .27, tier); big_fan(2.5, tier, 1.2, 2.2); h = rack(4.95, tier, 1, 3, w=1.05, out=(0, 2), dirty=((0, 0),)); duct([(4.95, 3.7, h), (4.95, 3.7, 4.0)], .2, tier, False)
        tube_lamp(3.2, 1.6, 2.6, **lamp); canary(5.05, 3.0, 1.9) if tier == 3 else None
        post(1.2, 'read'); post(3.75, 'tend'); post(5.4, 'carry', flip=True)
    elif bays == 2:
        duct([(0, 3.7, 4.0), (W, 3.7, 4.0)], .28, tier); big_fan(2.45, tier, 1.25, 2.25); h = rack(5.1, tier, 2, 3); duct([(5.1, 3.7, h), (5.1, 3.7, 4.0)], .22, tier, False)
        drum_filter(8.0, tier); big_fan(10.45, tier, 1.25, 2.25); canary(6.6, 2.95)
        tube_lamp(2.7, 1.6, 2.4, **lamp); tube_lamp(9.6, 1.6, 2.4, **lamp); dial(6.75, 2.2, .36, DEPTH - .35)
        post(1.15, 'read'); post(3.6, 'work'); post(5.0, 'tend', flip=True); post(7.8, 'tend'); post(9.2, 'read'); post(11.65, 'work', flip=True)
        front(bottle_crate, 4.3, .3)
    elif bays == 3:
        duct([(0, 3.75, 4.02), (W, 3.75, 4.02)], .25, tier); big_fan(2.35, tier, 1.15, 2.2); drum_filter(4.85, tier); big_fan(9.6, tier, 1.5, 2.2); dial(6.95, 2.6, .5); bottles(6.95, tier)
        plate('AIR', 12.05, DEPTH - .06, 2.6, .32, 'white', 'teal'); bottles(12.25, tier); h = rack(14.35, tier, 2, 3); duct([(14.35, 3.7, h), (14.35, 3.7, 4.0)], .22, tier, False); big_fan(16.85, tier, 1.15, 2.2)
        for x in (2.6, 9.6, 16.6): tube_lamp(x, 1.6, 2.4, **lamp)
        canary(5.95, 2.9); post(1.15, 'read'); post(3.3, 'work'); post(4.9, 'tend'); post(7.1, 'read'); post(8.45, 'work'); post(11.6, 'talk', flip=True); post(13.7, 'tend'); post(15.1, 'carry', flip=True); post(17.9, 'work', flip=True)
        front(bottle_crate, 6.0, .3)
    else:
        duct([(0, 3.75, 4.02), (W, 3.75, 4.02)], .25, tier); big_fan(2.35, tier, 1.2, 2.2); drum_filter(4.9, tier); big_fan(8.6, tier, 1.45, 2.2); h = rack(12.8, tier, 3, 3, dirty=((0, 1), (2, 0)), out=(2, 2)); duct([(12.8, 3.7, h), (12.8, 3.7, 4.0)], .22, tier, False)
        bottles(11.0, tier, 2); bottles(14.6, tier, 2); big_fan(17.0, tier, 1.45, 2.2); drum_filter(20.7, tier); big_fan(23.25, tier, 1.2, 2.2); dial(11.0, 2.65, .42); plate('AIR', 14.6, DEPTH - .06, 2.6, .34, 'white', 'teal')
        for x in (2.6, 9.0, 16.6, 23.0): tube_lamp(x, 1.6, 2.4, **lamp)
        canary(6.05, 2.9); post(1.15, 'read'); post(3.4, 'work'); post(4.9, 'tend'); post(7.2, 'read'); post(9.9, 'work', flip=True); post(11.3, 'tend'); post(14.2, 'tend', flip=True); post(15.6, 'read'); post(18.3, 'talk', flip=True); post(20.6, 'tend', flip=True); post(22.0, 'work'); post(24.4, 'read', flip=True)
        front(bottle_crate, 6.0, .3); front(toolbox, 19.6, .3, 0, 'red', .85)


def bottle_crate(x, y):
    """A crate of spent filters, folded paper gone grey."""
    crate(x, y, 0, .5, 'wood')
    for i, c in enumerate(('#8d8168', '#b9ad92', '#e4dcc6')): box(x - .14 + i * .14, y, .42, .09, .4, .26, mat(c, .85), .02, tilt=(i - 1) * 7)
