"""empty: a level nobody has chosen yet. Just cut open; then full of scaffolding and wet paint; then strangers have moved in."""
from mathutils import Matrix, Vector

import kit
from props import *
from rooms.deep_mine import boulder
from rooms.market import balls
from rooms.park import Green, limb, lin, sheet, vmat
from rooms.residences import cat, many, patchwork

ORANGE, YELLOW = '#e8842c', '#f2b632'
CLOTHS = ('#d8543c', '#e9b23c', '#3f9a94', '#4f7fb8', '#e8dcc0', '#8a5f9c', '#7fae5a')


# ---------------------------------------------------------------- the shell ---
def concrete(W, tier):
    """What the boards left behind: seams, bolt holes and a few damp patches. Then pipes that end in the air."""
    y = DEPTH - .012; seam = mat('#7d7b76', .9); many([(W * i / 12, y, H / 2, .035, .02, H, 0, 0) for i in range(1, 12)] + [(W / 2, y, z, W, .02, .03, 0, 0) for z in (1.45, 2.9)], [seam], 0)
    balls([(W * (i + .5) / 12 + dx, y, z, .055) for i in range(12) for dx in (-1.05, 1.05) for z in (.7, 2.15, 3.6)], mat('#4c4a48', .9), 10)
    for x in (12.8, 25.6): box(x, DEPTH - .2, 0, .62, .4, H, mat('#a3a7a9', .85, wear=.8), .05); box(x, DEPTH / 2, H - .24, .62, DEPTH, .24, mat('#a3a7a9', .85, wear=.8), .05)
    for z, yy, c, a, b in ((3.98, 3.75, 'copper', 0, 31.0), (3.72, 3.85, 'steel', 7.4, W), (4.1, 3.45, 'teal', 14.6, 24.2)):
        cyl((a + b) / 2, yy, z, .1, b - a, mat(c, .4, .3, wear=.7), axis='x', bevel=.01); [cyl(k, yy, z, .14, .12, 'steel_dark', axis='x') for k in [a + .1 + (b - a - .2) * i / 5 for i in range(6)]]; [cyl(k, yy, z, .11, .1, ORANGE, axis='x') for k in (a, b) if 1 < k < W - 1]
    pipe([(37.0, 3.85, 3.72), (37.0, 3.8, 2.6)], .1, mat('steel', .4, .3, wear=.7)); wheel(37.0, 3.62, 2.75, .26, 'red')


def work_lamps(W, tier):
    """One cable, twelve bulbs in cages. The first thing anybody brings down."""
    n = 12; y = 2.2; P = [(W * i / (2 * n), y, H - .12 - (.3 if i % 2 else 0)) for i in range(2 * n + 1)]; limb(P, .028, .028, 'rubber', 4)
    for i in range(n):
        x = W * (i + .5) / n; z = H - .72; cyl(x, y, z + .13, .075, .2, mat(YELLOW, .4, coat=.3)); ball(x, y, z, .12, glow('#ffd88e', 9), sz=1.25); light(x, y - .25, z - .12, {1: 52, 2: 54, 3: 44}[tier], '#ffe2bc', .45); mark('lamp', x, y, z, .3, '#ffd88e')
        if tier < 3: [ring(x, y, z + d, q, .012, mat(YELLOW, .4), axis='z') for d, q in ((.06, .16), (-.06, .17), (-.17, .1))]; [pipe([(x + math.cos(a) * .1, y + math.sin(a) * .1, z + .13), (x + math.cos(a) * .17, y + math.sin(a) * .17, z), (x + math.cos(a) * .1, y + math.sin(a) * .1, z - .18)], .012, mat(YELLOW, .4), .1) for a in (.3, 1.87, 3.44, 5.0)]
        else: c = CLOTHS[(i * 3) % 7]; cyl(x, y, z - .1, .34, .34, glow(c, .35, dark=mixc(c, '#4a4040', .3)), r2=.14, bevel=0)      # shades cut from somebody's old dress


def ladder(x, y, h, foot=.75, c=ORANGE):
    """Leaning on the wall, its top at h."""
    m = mat(c, .45, wear=.5, coat=.3); n = round(h / .36)
    for s in (-1, 1): pipe([(x + s * .27, y - foot, 0), (x + s * .24, y, h)], .05, m)
    for k in range(1, n): t = k / n; cyl(x, y - foot * (1 - t), h * t, .034, .5, m, axis='x', seg=14)


def bucket(x, y, z, c, full=None):
    cyl(x, y, z, .15, .32, mat(c, .4, .1, wear=.4, coat=.2), r2=.2, bevel=.01); full and cyl(x, y, z + .3, .18, .02, mat(full, .3), bevel=0); pipe([(x - .19, y, z + .3), (x - .1, y - .12, z + .12), (x + .1, y - .12, z + .12), (x + .19, y, z + .3)], .012, 'steel', .1)


def tripod_lamp(x, y, z=2.25, d=1, power=40, aim=None):
    """A work light on three legs."""
    [pipe([(x, y, z - .7), (x + a, y + b, 0)], .035, 'steel_dark') for a, b in ((-.5, -.2), (.5, -.2), (0, .4))]; cyl(x, y, z - .75, .04, .7, 'steel_dark'); o = box(x, y, z - .05, .5, .26, .42, mat(YELLOW, .4, wear=.4, coat=.3), .05); o.rotation_euler.z = d * .7; q = box(x + d * .1, y - .11, z + .02, .38, .04, .3, glow('#fff0c8', 5), .02); q.rotation_euler.z = d * .7; light(x + d * .3, y - .3, z + .2, power, '#ffe2ae', .5, aim=aim); mark('lamp', x, y, z + .1, .35, '#fff0c8')


# ------------------------------------------------------------- 1: cut open ---
def culverts(x, tier, r=.86, y=2.75, d=1.35):
    """Five concrete pipes nobody has laid yet. Later, five small houses with round doors."""
    out, inn = mat('#b3b5b2', .85, wear=.8), mat('#77746f', .9, wear=.6)
    for i, (dx, z) in enumerate(((-2 * r, r), (0, r), (2 * r, r), (-r, r * 2.732), (r, r * 2.732))):
        px = x + dx; n = 48
        def make(bm):
            a = [[bm.verts.new((math.cos(k * math.tau / n) * q, yy, math.sin(k * math.tau / n) * q)) for k in range(n)] for q, yy in ((r * .985, 0), (r * .985, d), (r * .8, d), (r * .8, 0))]
            for p, q, k in ((a[0], a[1], 0), (a[2], a[3], 1), (a[3], a[0], 0)):
                for j in range(n): bm.faces.new((p[j], q[j], q[(j + 1) % n], p[(j + 1) % n])).material_index = k
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        o = kit._add(kit._mesh('culvert', make), out, .02); o.data.materials.append(inn); o.location = (px, y, z)
        if tier == 1: cyl(px, y + d - .02, z, r * .8, .02, mat('#55534f', .95), axis='y', bevel=0); continue
        c = CLOTHS[(i * 2 + 1) % 7]; cyl(px, y + d - .02, z, r * .8, .02, glow(mixc(c, '#ffcf8a', .5), .35, dark='#4a4340'), axis='y', bevel=0); h = r * .8      # at home: a bed, a lamp, half a curtain
        ball(px, y + .75, z - h * .72, h * .8, mat(CLOTHS[(i * 3) % 7], .95), sz=.4, sy=.8); ball(px - h * .42, y + .5, z - h * .3, .2, mat('#f0e8d8', .95), sz=.6, sx=1.2)
        ball(px + .1, y + .4, z + h * .55, .09, glow('#ffce7a', 7)); light(px + .1, y + .2, z + h * .3, 7, '#ffc27a', .2, 'POINT'); mark('lamp', px + .1, y + .4, z + h * .55, .2, '#ffce7a')
        s = -1 if i % 2 else 1; f = lambda u, v: (px + s * h * (.98 - (1 - u) * (.95 - .45 * v ** 1.5)), y - .03 - .05 * math.sin(u * 26) * (.4 + v), z + h * .72 - v * h * 1.42)
        def clip(p, px=px, z=z): dx_, dz_ = p[0] - px, p[2] - z; q = math.hypot(dx_, dz_); k = min(1, r * .93 / q) if q else 1; return (px + dx_ * k, p[1], z + dz_ * k)
        a, b = lin(c), lin(mixc(c, '#fff4dc', .45)); sheet(40, 14, lambda u, v: clip(f(u, v)), lambda p: a if int((p.z + 9) / .16) % 3 else b, vmat(.05, .95))
    for s in (-1, 1): slab([(x + s * r * 3.3, 0), (x + s * r * 2.75, 0), (x + s * r * 2.72, .42)][::s], y + .2, .8, 'wood', .02)


def chalk_plan(x, z=1.4, w=8.8, h=2.2):
    """An outline on the wall, and the one question that matters."""
    y = DEPTH - .06; c = mat('#fffaf0', .95); f = lambda pts, m=c, r=.042: pipe([(x + a, y, z + b) for a, b in pts], r, m, .01); o = lambda a, b, r, m: ring(x + a, y, z + b, r, .042, m)
    corners = [(-w / 2, 0), (-w / 2, h), (w / 2, h), (w / 2, 0), (-w / 2, 0)]
    for (a, b), (p, q) in zip(corners, corners[1:]):
        n = max(4, round(math.hypot(p - a, q - b) / .5)); [f([(a + (p - a) * (i + .15) / n, b + (q - b) * (i + .15) / n), (a + (p - a) * (i + .75) / n, b + (q - b) * (i + .75) / n)], r=.05) for i in range(n)]
    text('?', x, y, z + .32, 2.15, mat('#f7b92c', .95), .02); r = mat('#f0846a', .95); g = mat('#8fd070', .95); b = mat('#7cc0e8', .95); p = mat('#f2a4c0', .95)
    f([(-3.75, .3), (-3.75, 1.1), (-2.55, 1.1), (-2.55, .3), (-3.75, .3)]); f([(-3.35, .3), (-3.35, .8), (-2.95, .8), (-2.95, .3)]); f([(-3.95, 1.1), (-3.15, 1.85), (-2.35, 1.1), (-3.95, 1.1)], r)
    f([(-1.5, .3), (-1.5, .95)], mat('#d8a870', .95), .06); [o(-1.5 + a, c_, .3, g) for a, c_ in ((-.24, 1.1), (.24, 1.1), (0, 1.48))]
    o(1.6, 1.08, .5, b); o(1.6, 1.08, .17, b); [f([(1.6 + math.cos(a) * .5, 1.08 + math.sin(a) * .5), (1.6 + math.cos(a) * .72, 1.08 + math.sin(a) * .72)], b, .07) for a in (k * math.pi / 4 for k in range(8))]
    f([(2.85, .4), (3.85, .4), (3.75, 1.05), (2.95, 1.05), (2.85, .4)], p); o(3.94, .74, .17, p); [f([(3.1 + k * .25, 1.2), (3.18 + k * .25, 1.38), (3.06 + k * .25, 1.54), (3.14 + k * .25, 1.74)]) for k in range(3)]


def trolley(x, y=1.9):
    """Flat, low, one wheel squeaks."""
    m = mat(YELLOW, .4, wear=.5, coat=.3); box(x, y, .34, 2.3, 1.0, .12, m, .03); box(x, y - .02, .46, 2.2, .9, .03, mat('wood', .7, wear=.7), .01)
    for a in (-.8, .8): [cyl(x + a, y + s * .36, .17, .17, .12, 'rubber', axis='y') and cyl(x + a, y + s * .36 - .06, .17, .07, .04, 'steel', axis='y') for s in (-1, 1)]
    pipe([(x + 1.05, y - .4, .4), (x + 1.35, y - .4, 1.5), (x + 1.35, y + .4, 1.5), (x + 1.05, y + .4, .4)], .045, m, .15); crate(x - .5, y, .49, .85); crate(x + .38, y + .05, .49, .66, rot=8, m='#c99c62'); bucket(x - .55, y - .05, 1.34, 'steel')
    limb([(x + .35, y, 1.2), (x + .1, y - .1, 1.34), (x + .4, y - .2, 1.3), (x + .55, y, 1.22)], .045, .045, ORANGE)


def rubble(x, y, n, s, seed=2):
    r = random.Random(seed)
    for i in range(n): t = i / n; a = r.uniform(0, math.tau); q = (1 - t) * s; boulder(x + math.cos(a) * q * r.uniform(.5, 1), y + math.sin(a) * q * .4, t * s * .5, r.uniform(.14, .3), c=('#b8b4aa', '#a3a099', '#c6c2b8')[i % 3])


def sprout(x, y, G, s=1.0):
    """It came up through the crack all by itself."""
    limb([(x - .5, y, .005), (x - .15, y - .06, .01), (x + .2, y + .04, .01), (x + .6, y - .03, .005)], .02, .012, mat('#4c4a48', .9)); limb([(x, y, 0), (x + .03 * s, y, .3 * s), (x - .02 * s, y, .62 * s)], .024, .014, mat('#5f9a3c', .7)); a, b = lin('#3f8a34'), lin('#a4d957')
    for d, z in ((-1, .22), (1, .32), (-1, .44), (1, .5)): G.leaf(Vector((x, y, z * s)), Vector((d * .8, -.15, .55)).normalized(), Vector((0, -1, .3)), .34 * s, .09 * s, a, b)
    for k in range(6): t = k * math.tau / 6; G.leaf(Vector((x - .02 * s, y - .02, .66 * s)), Vector((math.cos(t), -.1, math.sin(t))), Vector((0, -1, 0)), .15 * s, .05 * s, lin('#f0a830'), lin('#ffd95a'))
    ball(x - .02 * s, y - .04, .66 * s, .05 * s, 'rust')


# ----------------------------------------------------------- 2: being built ---
def fresh_paint(x0, x1):
    """As far as the roller has got."""
    c = lin('#46b0a4'); y = DEPTH - .05
    def edge(x): return 1.02 if x < x0 + 5.4 else max(.0, 1.02 - (x - x0 - 5.4) * .16 - .2 * (int((x - x0) / .42) % 3 == 1) - .12 * (int((x - x0) / .42) % 4 == 2))
    sheet(200, 6, lambda u, v: (x0 + (x1 - x0) * u, y, 4.3 - (1 - v) * 4.1 * min(1, edge(x0 + (x1 - x0) * (int(u * 25) + .5) / 25))), lambda p: c * (1 + .07 * math.sin(p.x * 14)), vmat(.05, .8))


def scaffold(x0, n, tier, w=3.15, y0=2.3, y1=3.5, z=1.52):
    """Poles, planks and clamps, with somebody on top."""
    m = mat(YELLOW, .4, .1, wear=.4, coat=.3); s = 'steel'; x1 = x0 + n * w
    for i in range(n + 1): x = x0 + i * w; [cyl(x, y, 0, .055, 3.95 if y > 3 else 2.62, m) and cyl(x, y, 0, .13, .04, 'steel_dark') for y in (y0, y1)]; [cyl(x, (y0 + y1) / 2, q, .035, y1 - y0, s, axis='y') for q in (z - .06, 2.5)]; [box(x, y0, q, .15, .15, .13, 'steel_dark', .02) for q in (z - .12, 2.44)]
    for y, q in ((y0, z - .07), (y0, 2.52), (y1, 2.52), (y1, 3.6), (y0, .3)): cyl((x0 + x1) / 2, y, q, .04, x1 - x0 + .3, s if q != 2.52 else m, axis='x')
    for i in range(n): a, b = x0 + i * w, x0 + (i + 1) * w; i % 2 == 0 and pipe([(a, y1 + .05, .3), (b, y1 + .05, z - .1)], .03, s)
    for k in range(4): [box(x0 + (i + .5) * w + .03 * k, y0 + .15 + k * (y1 - y0 - .3) / 3, z, w + .12, .3, .07, mat(('#c99a5c', '#b88748', '#d6aa6c')[(i + k) % 3], .75, wear=.7), .01) for i in range(n)]


def brick_wall(x0, x1, y=3.35):
    """Half way there, with a round-topped door in it."""
    bw, bh = .46, .2; cubes = []; r = random.Random(3); dx, dw, dz = x0 + 2.35, .78, 1.75; top = lambda x: 3.75 if x < x0 + 1.7 else 3.2 if x < x0 + 3.6 else 3.2 - (x - x0 - 3.6) * 1.45
    for j in range(19):
        z = j * bh
        for i in range(-1, int((x1 - x0) / bw) + 1):
            x = x0 + (i + .5 + (j % 2) * .5) * bw
            if not x0 + .1 < x < x1 or z + bh > top(x) or (abs(x - dx) < dw + .12 and z < dz) or math.hypot(x - dx, z - dz + .05) < dw + .16: continue
            cubes.append((x, y + r.uniform(-.015, .015), z + bh / 2, bw - .035, .34, bh - .03, 0, r.choice((0, 0, 1, 2))))
    many(cubes, [mat(c, .85, wear=.6) for c in ('#c65a3c', '#b04a34', '#d8765a')], .012); many([(x0 + bw * (i + .5), y + .02, (min(top(x0 + bw * (i + .5)), 3.7) - .1) / 2, bw, .26, min(top(x0 + bw * (i + .5)), 3.7) - .16, 0, 0) for i in range(int((x1 - x0) / bw)) if abs(x0 + bw * (i + .5) - dx) > dw + .2], [mat('#cfc8b8', .95)], 0)
    n = 11; many([(dx + math.cos(a) * (dw + .14), y, dz + math.sin(a) * (dw + .14), .19, .37, .3, 90 - math.degrees(a), 0) for a in (math.pi * (k + .5) / n for k in range(n))], [mat('#e2a07a', .85, wear=.5)], .012)
    arc = [math.pi * k / 16 for k in range(17)]; slab([(dx + math.cos(a) * dw, dz + math.sin(a) * dw) for a in arc] + [(dx - dw, dz - .1), (dx + dw, dz - .1)], y - .05, .1, mat('wood', .75, wear=.7), .01); [box(dx + s * (dw - .07), y - .02, 0, .1, .14, dz - .08, 'wood', .01) for s in (-1, 1)]
    box(x1 - .6, y - .75, 0, 1.0, .62, .28, mat('steel', .5, .3, wear=.7), .03); box(x1 - .6, y - .75, .22, .9, .5, .08, mat('#cfc8b8', .9), .02); many([(x0 + .5 + (i % 4) * .5, y - .95, .1 + (i // 4) * .2, .46, .3, .18, 0, i % 3) for i in range(11)], [mat(c, .85, wear=.6) for c in ('#c65a3c', '#b04a34', '#d8765a')], .012)


def blueprint(x, z=1.6, w=2.9, h=1.75):
    """The plan of this very level, stair and all."""
    y = DEPTH - .1; box(x, y, z, w, .03, h, mat('#2f62a8', .8, wear=.3), .005, tilt=-1.2); m = mat('#e6eefa', .9); f = lambda pts, r=.02: pipe([(x + a * w, y - .04, z + b * h + a * w * .02) for a, b in pts], r, m, .01)
    f([(-.42, .3), (-.42, .72), (.42, .72), (.42, .3), (-.42, .3)], .028); [f([(a, .3), (a, .72)]) for a in (-.14, .16)]; ring(x + .01 * w, y - .04, z + .51 * h, .2, .02, m); ring(x + .01 * w, y - .04, z + .51 * h, .1, .02, m); f([(-.36, .36), (-.36, .5), (-.24, .5), (-.24, .36)]); f([(.24, .36), (.24, .56), (.36, .56), (.36, .36)]); f([(-.42, .2), (.42, .2)], .012); f([(-.42, .85), (-.05, .85)], .024); f([(-.42, .16), (-.42, .24)], .012); f([(.42, .16), (.42, .24)], .012)
    [box(x + s * w * .46, y - .03, z + h - .12 - s * .03, .16, .03, .1, YELLOW, .005) for s in (-1, 1)]


def plan_table(x, y=2.7):
    """Two trestles, a door for a table, and paper everywhere."""
    [pipe([(x + s * .75 + a, y + b, 0), (x + s * .75, y + b, .95)], .035, 'wood') for s in (-1, 1) for a in (-.22, .22) for b in (-.3, .3)]; box(x, y, .95, 2.3, .95, .07, mat('#c99a5c', .7, wear=.6), .015)
    for i, (a, c) in enumerate(((-.7, '#3a72bc'), (-.55, 'paper'), (-.35, '#3a72bc'))): cyl(x + .1 + a * .3, y + .1 + i * .16, 1.08 + (i == 1) * .1, .065, 1.1, mat(c, .8), axis='x', bevel=.005)
    o = box(x - .5, y - .2, 1.02, .85, .55, .015, mat('#3a72bc', .8), 0); o.rotation_euler.x = .22; o.location.z += .08; cyl(x + .85, y - .1, 1.02, .09, .2, mat('red', .35, coat=.4)); [pipe([(x + .85 + k * .02, y - .1, 1.1), (x + .85 + k * .07, y - .1, 1.45)], .016, c) for k, c in ((-1, 'yellow'), (0, 'teal'), (1, 'wood'))]
    ball(x + .45, y - .2, 1.13, .17, mat(YELLOW, .3, coat=.5), sz=.75); cyl(x + .45, y - .2, 1.03, .22, .03, mat(YELLOW, .3, coat=.5))


def mixer(x, y=2.7):
    """Round and round."""
    m = mat(ORANGE, .4, wear=.5, coat=.3); [pipe([(x + a, y + b, 0), (x + a * .5, y + b, 1.0)], .05, 'steel_dark') for a in (-.55, .55) for b in (-.35, .35)]; cyl(x - .55, y, .22, .24, .9, 'rubber', axis='y'); o = cyl(x, y, .75, .62, .75, m, r2=.62); p = cyl(x, y, 1.5, .62, .55, m, r2=.34); q = cyl(x, y, 2.04, .3, .02, mat('#6a675f', .95), bevel=0)
    for k in (o, p, q): c = Vector((x, y, 1.15)); k.location = c + Matrix.Rotation(.5, 3, 'Y') @ (k.location - c); k.rotation_euler.y = .5       # tipped, all three together
    box(x - .75, y - .1, .75, .4, .5, .5, mat('steel_dark', .5), .04)


def timber(x, n=6):
    """Long boards leaning on the wall."""
    for i in range(n): a = x + i * .27; h = 3.3 + .22 * ((i * 5) % 4) - .3; o = box(a, 3.95, 0, .23, .06, h, mat(('#c99a5c', '#b88748', '#d9b07a')[i % 3], .75, wear=.6), .01); o.rotation_euler.x = -.12; o.location.y -= .1


def stores(x, y=3.1):
    """Everything that has been delivered so far, half of it under a sheet."""
    crate(x - .95, y, 0, 1.0); crate(x + .1, y, 0, 1.0, m='#c99c62'); crate(x + 1.15, y, 0, .95, m='teal'); crate(x - .9, y, 1.0, .95, m='#c99c62'); crate(x + .1, y, 1.0, .9); crate(x - .35, y, 1.95, .8, m='teal'); cs = (('teal', '#46b0a4'), ('red', '#d8543c'), ('white', '#f0e2c0'))
    for i, (a, z) in enumerate(((.95, .95), (1.4, .95), (1.17, 1.32))): cyl(x + a, y - .1, z, .2, .35, mat('steel', .35, .4)); cyl(x + a, y - .1, z + .1, .205, .17, mat(cs[i][1], .5), bevel=0); cyl(x + a, y - .1, z + .34, .17, .02, mat(cs[i][1], .3), bevel=0)


def hoist(x, y=2.5, z=2.35):
    """Something heavy, on its way."""
    cyl(x, y, H - .16, .05, 2.4, 'steel_dark', axis='x'); box(x, y, H - .5, .34, .3, .3, mat(YELLOW, .4, wear=.4, coat=.3), .05); [cyl(x + s * .05, y, z + .72, .014, H - z - 1.2, 'steel') for s in (-1, 1)]; ring(x, y, z + .7, .09, .03, 'steel_dark'); pipe([(x - .42, y, z), (x, y, z + .62), (x + .42, y, z)], .025, ORANGE, .02); many([(x, y - .25 + (i % 3) * .25, z - .32 + (i // 3) * .11, 1.9, .22, .09, 0, i % 3) for i in range(9)], [mat(c, .75, wear=.6) for c in ('#c99a5c', '#b88748', '#d9b07a')], .01)


# ---------------------------------------------------------- 3: moved in ---
def garment(x, y, z, kind, c, s=1.0):
    m = mat(c or 'cream', .92, wear=.4); q = lambda pts, k=m: slab([(x + a * s, z + b * s) for a, b in pts], y, .05, k, .015)
    if kind == 'shirt': q([(-.2, -.85), (.2, -.85), (.2, -.32), (.42, -.42), (.48, -.2), (.2, 0), (.08, -.06), (-.08, -.06), (-.2, 0), (-.48, -.2), (-.42, -.42), (-.2, -.32)])
    elif kind == 'trousers': q([(-.22, 0), (-.24, -.95), (-.04, -.95), (0, -.38), (.04, -.95), (.24, -.95), (.22, 0)])
    elif kind == 'dress': q([(-.12, 0), (-.18, -.3), (-.36, -.95), (.36, -.95), (.18, -.3), (.12, 0), (.05, -.1), (-.05, -.1)])
    elif kind == 'socks': [slab([(x + d + a * s, z + b * s) for a, b in ((-.07, 0), (-.07, -.32), (-.16, -.42), (-.12, -.5), (.07, -.42), (.07, 0))], y, .05, mat(k, .9), .01) for d, k in ((-.16, c), (.14, c))]
    else: o = patchwork(x, y, z - 1.0 * s, 1.35 * s, 1.0 * s, 5, 4, CLOTHS[:6], seed=4)
    for d in (-.14, .14): box(x + d * s, y - .04, z - .05, .04, .05, .12, 'wood', .005)


def washing_line(x0, x1, y=2.5, z=3.72, sag=.22):
    """Everything they own, clean at last."""
    f = lambda x: z - sag * (1 - (2 * (x - x0) / (x1 - x0) - 1) ** 2); pipe([(x0 + (x1 - x0) * i / 20, y, f(x0 + (x1 - x0) * i / 20)) for i in range(21)], .018, '#efe4c8', .01)
    for x, kind, c in zip([x0 + .75 + k for k in (0, 1.05, 2.0, 2.75, 3.95, 5.1, 5.95, 6.9)], ('shirt', 'trousers', 'dress', 'socks', 'quilt', 'shirt', 'socks', 'dress'), (CLOTHS[0], CLOTHS[3], CLOTHS[1], CLOTHS[4], None, CLOTHS[2], CLOTHS[0], CLOTHS[5])): x < x1 - .3 and garment(x, y, f(x) + .02, kind, c)


def quilt_tent(x, w=4.4, y=2.95, h=3.35):
    """Blankets over a rope: the biggest house on the level."""
    d = 1.5; cs = [lin(c) for c in CLOTHS]
    def roof(u, v): s = u * 2 - 1; a = abs(s); return (x + s * w / 2 * (1 + .03 * math.sin(v * 20)), y - .5 + v * d, h * (1 - a) + .02 - .1 * math.sin(math.pi * v) * (1 - a))
    pick = lambda i, j: cs[(i * 3 + j * 5 + (i * j) % 3) % 7]
    sheet(160, 40, roof, lambda p: pick(int((p.x - x + 9) / .4), int((p.y + 9) / .4)), vmat(.03, .95))
    for s in (-1, 1):       # the front, tied back
        def at(u, v): return (x + s * w / 2 * (1 - .72 * u * (1 - .75 * v)) * (1 - v) + s * .03, y - .55 - .05 * math.sin(u * 22) * (1 - v), .02 + h * .985 * v)
        sheet(120, 90, at, lambda p, s=s: pick(int((p.x - x + 9) / .4) + 2 + s, int((p.z + 9) / .42) + 3), vmat(.03, .95)); ball(x + s * w * .2, y - .64, 1.2, .07, 'red')
    sheet(10, 10, lambda u, v: (x + (u * 2 - 1) * w / 2 * .97 * (1 - v), y + d - .55, .02 + v * h * .97), lambda p: lin('#e8b070'), vmat(.3, .95)); pipe([(x, y - .85, h + .02), (x, y + 1.1, h + .02)], .045, 'wood'); limb([(x - .02, y - .6, h), (x, y - .6, H)], .015, .015, '#efe4c8')
    cloth(x, y, .02, 1.9, 1.0, mat(CLOTHS[3], .95), .14, .1); ball(x - .5, y - .1, .35, .26, mat('#f0e8d8', .95), sz=.55, sx=1.2); ball(x + .02, y - .1, 1.7, .11, glow('#ffce7a', 7)); light(x, y - .2, 1.6, 16, '#ffbe72', .3, 'POINT'); mark('lamp', x, y - .1, 1.7, .22, '#ffce7a')


def drum_stove(x, y=2.7):
    """An oil drum with a door cut in it."""
    m = mat('#5a5458', .5, .3, wear=.7); [cyl(x + a, y + b, 0, .05, .2, 'steel_dark') for a in (-.3, .3) for b in (-.25, .25)]; cyl(x, y, .16, .46, 1.05, m); [ring(x, y, q, .465, .03, m, axis='z') for q in (.45, .9)]; box(x, y - .45, .42, .5, .06, .38, 'steel_dark', .04); box(x, y - .48, .48, .36, .03, .25, glow('#ff8f36', 3.5), .02); [box(x + k * .1, y - .5, .48, .02, .03, .25, 'steel_dark', 0) for k in (-1, 0, 1)]
    cyl(x, y, 1.21, .5, .05, 'steel_dark'); limb([(x + .2, y + .2, 1.2), (x + .2, y + .2, 3.0), (x + .22, y + .25, H)], .1, .1, mat('steel', .4, .4, wear=.7), 6); light(x, y - .95, .7, 26, '#ff9a4a', .35, 'POINT'); mark('fire', x, y - .5, .6, .2); mark('steam', x - .15, y - .1, 1.75, .25)
    ball(x - .12, y - .05, 1.42, .2, mat('#d8543c', .3, coat=.6), sz=.85); limb([(x - .28, y - .05, 1.44), (x - .42, y - .08, 1.5), (x - .48, y - .1, 1.6)], .045, .03, mat('#d8543c', .3, coat=.6)); pipe([(x - .27, y - .05, 1.52), (x - .12, y - .05, 1.78), (x + .03, y - .05, 1.52)], .022, 'wood_dark', .08); ball(x - .12, y - .05, 1.6, .035, 'ink')


def belongings(x, y=3.45):
    """Boxes for a dresser, and what they carried here on their backs."""
    crate(x - 1.05, y, 0, 1.0); crate(x, y, 0, 1.0, m='#c99c62'); crate(x + 1.05, y, 0, 1.0); crate(x - .5, y, 1.0, .85, m='#c99c62')
    for a, z, w, h, c in ((.75, 1.0, 1.1, .34, '#a8583c'), (.8, 1.34, .95, .3, '#3f7f8a'), (.72, 1.64, .75, .26, '#d8a040')): box(x + a, y - .05, z, w, .6, h, mat(c, .6, wear=.5, coat=.2), .06); pipe([(x + a - .12, y - .36, z + h * .55), (x + a, y - .42, z + h * .8), (x + a + .12, y - .36, z + h * .55)], .02, 'wood_dark', .04); [box(x + a + s * w * .32, y - .36, z + .02, .06, .02, h - .04, 'wood_dark', 0) for s in (-1, 1)]
    box(x - .5, y - .05, 1.85, .7, .4, .45, mat('#8a4f2c', .4, wear=.3, coat=.4), .06); cyl(x - .62, y - .26, 2.08, .14, .03, 'cream', axis='y'); [cyl(x - .32, y - .27, 1.98 + k * .14, .035, .04, 'brass', axis='y') for k in (0, 1)]; pipe([(x - .25, y, 2.3), (x - .1, y, 2.85)], .01, 'chrome'); mark('note', x - .5, y - .3, 2.4, .25)
    for i, c in enumerate((CLOTHS[0], CLOTHS[2], CLOTHS[1])): cyl(x - 1.1 + (i - 1) * .42, y - .1, 1.2 + (i == 1) * .33, .2, .7, mat(c, .95, wear=.4), axis='y', bevel=.06); ring(x - 1.1 + (i - 1) * .42, y - .46, 1.2 + (i == 1) * .33, .1, .025, mat(mixc(c, '#3a2a24', .4), .95))


def guitar(x, y, z=0):
    m = mat('#d08a3c', .3, wear=.3, coat=.6); P = [(math.sin(a) * (.3 + .05 * math.cos(2 * a)) * (1 if math.cos(a) < 0 else .82), -math.cos(a) * -.42) for a in (k * math.tau / 40 for k in range(40))]
    o = slab([(a, .45 + b) for a, b in P][::-1], 0, .16, m, .03); q = box(0, -.03, .8, .09, .06, .95, 'wood_dark', .01); c = cyl(0, -.012, .52, .1, .02, 'ink', axis='y', bevel=0); e = box(0, -.03, 1.72, .15, .07, .2, 'wood_dark', .02)
    for k in (o, q, c, e): l = Vector(k.location); t = -.16; k.location = (x + l.x * math.cos(t) - l.z * math.sin(t), y + l.y, z + l.x * math.sin(t) + l.z * math.cos(t)); k.rotation_euler.y = -t


def home(x, z=1.72, k=1.4):
    """In chalk, and very sure of itself."""
    y = DEPTH - .06; c = mat('#fff6e2', .95); text('HOME', x, y, z + .74 * k, .95, c, .02); f = lambda pts, m: pipe([(x + a * k, y, z + b * k) for a, b in pts], .042, m, .01); r = mat('#f2a08a', .95); s = [(math.sin(t) ** 3 * .3, .28 + (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) * .018) for t in (q * math.tau / 30 for q in range(31))]; f(s, r)
    for a, h, m in ((-1.15, .55, '#9ccfe6'), (-.75, .45, '#f4c860'), (.75, .5, '#a6d48a'), (1.12, .34, '#f4c0d0')): m = mat(m, .95); ring(x + a * k, y, z + (h + .06) * k, .11 * k, .04, m); f([(a, h - .05), (a, h * .4)], m); f([(a - .1, 0), (a, h * .4), (a + .1, 0)], m); f([(a - .16, h * .65), (a + .16, h * .65)], m)


def build(bays, tier):
    look = dict(wall={1: '#a8aeb2', 2: '#b0b2b0', 3: '#b6b0a4'}[tier], dado='#8f9aa0', trim={1: '#a3a7a9', 2: '#a3a7a9', 3: '#a09a90'}[tier], floor={1: '#a2a5a5', 2: '#a8a399', 3: '#ab9a84'}[tier], plan='plates', ceil='#90938f', fill='#fff4e6')
    W, _ = shell(bays, look, tier, dado=0, panels=False, beams=False); concrete(W, tier); work_lamps(W, tier); G = Green(3)
    for b in range(bays): light(b * BAY + 3.2, 1.0, H - .2, {1: 84, 2: 82, 3: 62}[tier], '#fff6ec', 3.0, size_y=.8)
    if tier == 1:
        culverts(6.2, 1); ladder(11.2, 4.1, 3.85); rubble(14.6, 3.3, 16, .95); limb([(14.35, 3.0, .4), (14.1, 2.9, 1.2), (13.95, 2.85, 1.95)], .035, .035, 'wood'); box(13.93, 2.85, 1.9, .3, .06, .07, 'wood_dark', .02); sprout(16.6, 1.7, G, 1.15)
        tripod_lamp(26.6, 2.6, 2.5, 1, 60, (31, 4, 2.4)); chalk_plan(31.6); trolley(23.6); rubble(36.6, 3.4, 9, .6, 7); bucket(9.9, 2.4, 0, 'steel', '#6f8f9a'); pipe([(9.55, 2.6, .05), (9.3, 3.9, 1.9)], .03, 'wood'); box(9.55, 2.55, 0, .5, .14, .16, mat('#d8b060', .9), .02)
    elif tier == 2:
        fresh_paint(1.2, 11.7); scaffold(3.2, 3, tier); ladder(13.55, 3.3, 3.1, .9); crate(4.8, 3.0, 0, .95); crate(5.8, 3.0, 0, .75, m='#c99c62'); many([(9.4 + (i % 2) * .05, 2.75 + (i % 4) * .22, .12 + (i // 4) * .1, 2.7, .2, .085, 0, i % 3) for i in range(14)], [mat(c, .75, wear=.6) for c in ('#c99a5c', '#b88748', '#d9b07a')], .01)
        for x, z, c, p in ((7.1, 0, 'steel', '#46b0a4'), (7.65, 0, 'white', '#f0e2c0'), (8.0, 1.6, 'steel', '#46b0a4'), (6.5, 1.6, 'red', '#46b0a4')): bucket(x, 2.7, z, c, p)
        mixer(16.0); [ball(17.0 + a, 2.9 + b, .2 + c, .34, mat('#cbbfa4', .95, wear=.4), sx=1.4, sz=.6) for a, b, c in ((-.1, .3, 0), (.0, .3, .28))]; brick_wall(21.7, 27.0); hoist(27.55, z=2.75); blueprint(31.1); plan_table(30.7); timber(33.45); stores(35.75); tripod_lamp(20.95, 2.2, 2.3, 1, 34, (24, 3.4, 2))
        for x, c in ((14.7, '#d8543c'), (15.6, '#f2b632'), (16.5, '#8a5f9c')): box(x, DEPTH - .06, 2.55, .7, .02, .8, mat(c, .85, wear=.5), 0, tilt=(x * 7) % 5 - 2.5)
    else:
        culverts(6.2, 3); washing_line(9.7, 18.4); quilt_tent(23.6); drum_stove(28.6); [crate(px, 1.45, 0, .5, m=c) for px, c in ((27.05, '#c99c62'), (30.2, 'teal'))]; belongings(34.6); guitar(32.5, 3.6); home(31.5, 1.9); cat(29.75, 2.6, 0, 1.0); crate(13.6, 3.4, 0, .8); cyl(13.6, 3.35, .8, .24, .3, mat('#c4cace', .4, .3), r2=.28); sprout(13.6, 3.35, G, 1.0)
        bucket(15.0, 2.9, 0, 'steel', '#8fc4dc'); barrel(11.7, 3.5, 0, .4, 1.1, 'teal')
        front(crate, 1.0, .3, 0, .42)
    G.done()
    if tier == 1: front(rubble, W - 1.0, .4, 5, .4, 5)
    if tier == 2:
        front(bucket, .8, .35, 0, 'red', '#f2b632')
        for x, a, y, z, f in ((4.9, 'hammer', 2.75, 1.6, 0), (9.0, 'tend', 2.75, 1.6, 0), (23.0, 'hammer', .8, 0, 0), (30.5, 'read', .8, 0, 0), (15.2, 'work', .8, 0, 0), (34.3, 'carry', .8, 0, 1), (7.0, 'carry', .75, 0, 0), (26.6, 'tend', .8, 0, 1)): post(x, a, y, z, bool(f))
    if tier == 3:
        for x, a, y, f in ((2.3, 'idle', .7, 0), (10.6, 'talk', .7, 0), (12.3, 'talk', .7, 1), (15.7, 'tend', .8, 0), (22.0, 'read', .7, 0), (27.05, 'sit', 1.2, 0), (30.2, 'sit', 1.2, 1), (34.3, 'idle', .7, 1)): spot(x, a, y, flip=bool(f))
