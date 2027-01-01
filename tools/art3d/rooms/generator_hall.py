"""generator_hall: a steam engine turning a dynamo as tall as the room, and the long black boiler that feeds it."""
import bmesh
from mathutils import Matrix

import kit
from props import *
from rooms.foundry import bricks, flames
from rooms.residences import many


# ------------------------------------------------ small things the plant rooms share ---
def paint(c, tier, dull='#6b4a3a', rough=0.4, metal=0.0):
    """Machine paint: tired in a tier 1 room, glossy in a tier 3 one."""
    return mat(mixc(c, dull, (0.2, 0.05, 0)[tier - 1]), rough - 0.05 * tier, metal, wear=(0.85, 0.4, 0.2)[tier - 1], coat=(0.1, 0.25, 0.32)[tier - 1])


def rivets(pts, r=0.035, m='steel'):
    """A lot of round bolt heads as one object. pts: (x, y, z)."""
    def make(bm):
        for p in pts: bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r, matrix=Matrix.Translation(p))
    return kit._add(kit._mesh('rivets', make), m)


def stripes(x, y, z, w, h, a='yellow', b='ink', lean=0.8, wear=0.45):
    """A band of warning stripes facing the glass: middle x, standing on z, y its front."""
    box(x, y + 0.03, z, w, 0.05, h, mat(a, 0.5, wear=wear), 0.015)
    def make(bm):
        n = max(2, round(w / (h * 1.15))); s = w / n
        for i in range(n):
            p = x - w / 2 + s * (i + 0.5) - h * lean / 2 - s * 0.25
            c = [(p, z + .01), (p + s * .5, z + .01), (p + s * .5 + h * lean, z + h - .01), (p + h * lean, z + h - .01)]
            c = [(min(max(u, x - w / 2 + .01), x + w / 2 - .01), v) for u, v in c]
            bm.faces.new([bm.verts.new((u, y - 0.004, v)) for u, v in c])
    kit._add(kit._mesh('stripes', make), b, smooth=False)


def plate(s, x, y, z, size=0.3, m='cream', ink='ink', w=None):
    """An enamel sign with a word on it, screwed to something. z is its foot."""
    w = w or len(s) * size * 0.72 + size * 0.7; h = size * 1.55
    box(x, y, z, w, 0.06, h, mat(m, 0.35, coat=0.4, wear=0.25), 0.05); text(s, x, y - 0.04, z + size * 0.42, size, mat(ink, 0.6), 0.01)
    rivets([(x + a * (w / 2 - 0.07), y - 0.035, z + h / 2) for a in (-1, 1)], 0.022, 'chrome')


def mug(x, y, z, m='red', s=1.0):
    cyl(x, y, z, 0.085 * s, 0.17 * s, mat(m, 0.25, coat=0.6), bevel=0.015); cyl(x, y, z + 0.165 * s, 0.07 * s, 0.012, 'soil', bevel=0)
    ring(x + 0.1 * s, y, z + 0.09 * s, 0.05 * s, 0.015 * s, mat(m, 0.25, coat=0.6))


def cat(x, y, z, m='#f3ead8', bib='#b9672a', s=1.0, flip=1):
    """A cat asleep in a curl, tail round its nose. flip=1 has its head on the right."""
    f = mat(m, 0.85); q = mat(bib, 0.85)
    ball(x, y, z + .16 * s, .34 * s, f, sx=1.2, sy=.85, sz=.62); ball(x - flip * .13 * s, y - .03 * s, z + .2 * s, .27 * s, q, sx=1.05, sy=.9, sz=.68)
    hx = x + flip * .33 * s; ball(hx, y - .14 * s, z + .21 * s, .18 * s, f, sx=1.08, sz=.9)
    for e in (-1, 1): cyl(hx + e * .11 * s, y - .12 * s, z + .31 * s, .075 * s, .17 * s, q if e == flip else f, r2=.008, bevel=.005, seg=12)
    ball(hx, y - .315 * s, z + .19 * s, .022 * s, 'pink')
    for e in (-1, 1): pipe([(hx + (e * .085 - .035) * s, y - .3 * s, z + .245 * s), (hx + e * .085 * s, y - .32 * s, z + .225 * s), (hx + (e * .085 + .035) * s, y - .3 * s, z + .245 * s)], .013 * s, 'ink', bend=.02)
    pipe([(x - flip * .36 * s, y, z + .1 * s), (x - flip * .34 * s, y - .3 * s, z + .07 * s), (x + flip * .1 * s, y - .33 * s, z + .06 * s)], .06 * s, q, bend=.2)


def extinguisher(x, z=1.55, y=DEPTH - .2):
    cyl(x, y, z, .14, .5, mat('red', .3, coat=.5)); dome(x, y, z + .5, .14, mat('red', .3, coat=.5), .6); cyl(x, y, z + .56, .05, .12, 'ink'); box(x + .05, y, z + .66, .2, .06, .05, 'ink', .01)
    pipe([(x, y, z + .62), (x - .18, y - .05, z + .55), (x - .19, y - .05, z + .2)], .025, 'rubber', bend=.1); box(x, y - .135, z + .16, .16, .02, .2, 'cream', .01)


def insulator(x, y, z, h=0.55, r=0.13, m='cream', cap='copper'):
    """A stack of glazed porcelain skirts with a terminal on top."""
    n = 4; gl = mat(m, 0.2, coat=0.7)
    for i in range(n): cyl(x, y, z + i * h / n, r * (1.15 - .12 * i), h / n * .7, gl, r2=r * (.75 - .1 * i), bevel=.02, seg=28)
    cyl(x, y, z, r * .55, h, gl); ball(x, y, z + h + r * .3, r * .5, mat(cap, .25, .7))


def toolbox(x, y, z=0, m='red', s=1.0):
    p = mat(m, 0.35, wear=0.4, coat=0.3)
    box(x, y, z, .75 * s, .36 * s, .3 * s, p, .04); box(x, y, z + .28 * s, .78 * s, .38 * s, .1 * s, mat(mixc(m, '#ffffff', .15), .35, coat=.3), .04)
    pipe([(x - .2 * s, y, z + .36 * s), (x - .2 * s, y, z + .52 * s), (x + .2 * s, y, z + .52 * s), (x + .2 * s, y, z + .36 * s)], .025 * s, 'chrome', bend=.06)
    for e in (-1, 1): box(x + e * .22 * s, y - .19 * s, z + .2 * s, .08 * s, .03, .13 * s, 'chrome', .01)


def spanner(x, y, z, L=.6, m='chrome', rot=0):
    """An open spanner flat against a wall, its middle at x, z; rot degrees from upright."""
    a = math.radians(rot); ux, uz = math.sin(a), math.cos(a); g = mat(m, .3, .6)
    pipe([(x - ux * L * .36, y, z - uz * L * .36), (x + ux * L * .36, y, z + uz * L * .36)], L * .055, g)
    ring(x - ux * L * .43, y, z - uz * L * .43, L * .085, L * .045, g); ex, ez = x + ux * L * .4, z + uz * L * .4
    for s in (-1, 1): pipe([(ex, y, ez), (ex + (ux * .06 - uz * .1 * s) * L, y, ez + (uz * .06 + ux * .1 * s) * L), (ex + (ux * .17 - uz * .08 * s) * L, y, ez + (uz * .17 + ux * .08 * s) * L)], L * .045, g, bend=.03)


# ------------------------------------------------------------- the machines ---
WORN = {1: .9, 2: .4, 3: .15}
HOT = ('#ff8a2a', '#ff9a30', '#ffa838')


def iron(tier): return mat(('#4a4146', '#3a353d', '#35313a')[tier - 1], .42 - .05 * tier, .25, wear=WORN[tier], coat=(.05, .3, .5)[tier - 1])


def trim(tier): return mat({1: '#8a5a3c', 2: '#e09a34', 3: 'brass'}[tier], .32, {1: .1, 2: .1, 3: .65}[tier], wear=WORN[tier] * .7, coat=.2)


def rim(x, z, r, n=24, off=0.0): return [(x + math.cos(k * math.tau / n + off) * r, z + math.sin(k * math.tau / n + off) * r) for k in range(n)]


def big_dynamo(x, tier, z=2.14, y=3.0, R=1.98):
    """The landmark: an iron ring as tall as the room with a crown of copper coils alight inside it."""
    ir, tr = iron(tier), trim(tier); red = paint('#c8402f', tier); yf = y - .78
    box(x, y, 0, 4.3, 2.0, .3, mat('concrete_dark', .8, wear=.6), .06); stripes(x, y - 1.03, .06, 4.1, .19)
    for s in (-1, 1): slab([(x + s * 1.0, .28), (x + s * 2.05, .28), (x + s * 2.05, .62), (x + s * 1.72, 1.35), (x + s * 1.2, .95)], yf + .1, 1.3, red, .08)
    cyl(x, y, z, R, 1.5, ir, axis='y', bevel=.12, seg=72); ring(x, yf - .02, z, R - .16, .13, tr); ring(x, yf + .02, z, R - .02, .06, red)
    rivets([(px, yf - .14, pz) for px, pz in rim(x, z, R - .16)], .05, 'steel' if tier < 3 else 'cream')
    cyl(x, yf - .0, z, R - .28, .06, glow(('#d8540f', '#f8780c', '#ff960f')[tier - 1], (.75, 1.0, 1.15)[tier - 1], dark='#3a2420'), axis='y', bevel=0, seg=64)
    # twelve coils, each a stack of turns, and the light between them
    turns = []; cop = [mat('#d98a4c', .3, .4, wear=.2), mat('#a85a30', .35, .4, wear=.2), mat('#6e6468', .5, .2, wear=.6)]
    for k in range(12):
        an = math.radians(k * 30 + 15); dead = tier == 1 and k in (2, 7)
        for i in range(6):
            rr = .98 + i * .105; turns.append((x + math.cos(an) * rr, yf - .12, z + math.sin(an) * rr, .34 + .1 * (i / 5), .26, .092, 90 - math.degrees(an), 2 if dead else i % 2))
        for rr, w in ((.9, .42), (1.62, .56)): turns.append((x + math.cos(an) * rr, yf - .12, z + math.sin(an) * rr, w, .3, .07, 90 - math.degrees(an), 2))
    many(turns, cop, .02)
    # the fan in the middle, behind its guard. The game turns the blades
    cyl(x, yf - .1, z, .86, .3, ir, axis='y', bevel=.06, seg=48); cyl(x, yf - .27, z, .74, .04, 'ink', axis='y', bevel=0, seg=48); ring(x, yf - .28, z, .78, .07, tr)
    for k in range(5): q = k * math.tau / 5 + .3; o = slab([(-.05, .12), (.05, .12), (.26, .5), (.14, .66), (-.02, .66)], yf - .32, .03, mat('steel', .35, .4, wear=.3), .01); o.location = (x, yf - .32, z); o.rotation_euler = (0, q, 0)
    cyl(x, yf - .33, z, .15, .1, tr, axis='y'); mark('fan', x, yf - .34, z, .72)
    light(x, yf - 1.1, z, (24, 34, 44)[tier - 1], '#ff9a48', 1.0, 'POINT'); mark('lamp', x, yf - .3, z, 1.5, HOT[tier - 1])
    for s in (-1, 1): insulator(x + s * 1.32, y + .1, z + 1.42, .5, .15); pipe([(x + s * 1.32, y + .1, z + 2.0), (x + s * 1.32, y + .1, 4.3)], .04, 'rubber')
    if tier == 1: box(x + 1.5, yf - .13, z - 1.05, .62, .06, .4, mat('steel', .5, .3, wear=.9), .03, tilt=42); mark('spark', x - 1.0, yf - .3, z + 1.0, .3)


def flywheel(x, tier, z=2.02, y=2.85, r=1.72):
    """Black iron and bright paint, taller than a man. Turns for as long as there is steam."""
    ir, tr = iron(tier), trim(tier); red = paint('#c8402f', tier)
    ring(x, y, z, r, .17, ir); ring(x, y - .1, z, r + .02, .1, tr); ring(x, y - .1, z, r - .2, .045, red); cyl(x, y - .02, z, .34, .5, ir, axis='y', bevel=.06); cyl(x, y - .3, z, .2, .16, tr, axis='y')
    for k in range(6):
        q = k * math.pi / 3 + .26; pts = [(x + math.cos(q + .16 * math.sin(t * math.pi)) * (.25 + t * (r - .35)), y, z + math.sin(q + .16 * math.sin(t * math.pi)) * (.25 + t * (r - .35))) for t in (0, .25, .5, .75, 1)]; pipe(pts, .1, red, .2)
    for s in (-1, 1): slab([(x + s * .95, .1), (x + s * .6, .1), (x - s * .12, z), (x + s * .16, z)], y + .3, .2, ir, .04)
    box(x, y + .1, 0, 2.6, 1.7, .26, mat('concrete_dark', .8, wear=.6), .05)


def belt_drive(xa, za, ra, xb, zb, rb, y, tier):
    """A leather belt, over and under."""
    m = mat('#5a3a2c', .7, wear=.5); d = xb - xa; t = math.asin((ra - rb) / d)
    for s in (-1, 1): pipe([(xa + math.sin(t) * ra, y, za + s * math.cos(t) * ra), (xb + math.sin(t) * rb, y, zb + s * math.cos(t) * rb)], .06, m)


def steam_engine(x, tier, wx, wz, y=2.75, z=1.62):
    """A cylinder on its side, its rod reaching for the crank of the wheel at wx, wz."""
    ir, tr = iron(tier), trim(tier); red = paint('#c8402f', tier); br = mat('brass', .28, .65, wear=.2)
    box(x + .1, y, 0, 3.3, 1.5, .28, mat('concrete_dark', .8, wear=.6), .05); box(x + .2, y, .26, 2.7, .95, .78, ir, .08); box(x - 1.75, y, .26, 1.3, .6, .95, ir, .06)
    for k in range(5): box(x - .7 + k * .45, y - .49, .42, .26, .04, .42, red, .04)
    cyl(x + .2, y, z, .62, 1.9, red, axis='x', bevel=.08); [cyl(x + .2 + q, y, z, .69, .14, tr, axis='x') for q in (-.92, -.3, .3, .92)]; ball(x + 1.18, y, z, .56, ir, sx=.45); cyl(x + 1.42, y, z, .16, .12, br, axis='x')
    box(x + .2, y, z + .5, 1.2, .62, .5, ir, .08); pipe([(x + .5, y, z + .9), (x + .5, y, 3.3), (x + .5, 3.75, 3.75)], .15, mat('copper', .3, .5, wear=WORN[tier])); cyl(x + .5, y, z + .98, .24, .12, br)
    gauge(x + .2, y - .33, z + .76, .2, 40); mark('steam', x - .85, y - .2, z + .6, .3)
    # rod, crosshead, crank
    ch = x - 1.75; cx, cz = wx + .72, wz + .42; st = mat('chrome', .2, .7)
    cyl((x - .7 + ch) / 2, y, z, .075, x - .7 - ch, st, axis='x'); box(ch, y - .02, z - .2, .34, .5, .4, br, .05)
    pipe([(ch, y - .3, z), (cx, y - .42, cz)], .1, st); pipe([(cx, y - .4, cz), (wx, y - .36, wz)], .15, ir); cyl(cx, y - .46, cz, .17, .16, br, axis='y'); cyl(ch, y - .34, z, .14, .1, br, axis='y')
    # a governor: two brass balls that fly out when it runs too fast
    gx = x - .55; gz = z + .62; cyl(gx, y, gz, .14, .16, br); cyl(gx, y, gz, .035, 1.15, st); ball(gx, y, gz + 1.18, .08, br)
    for s in (-1, 1): pipe([(gx, y, gz + 1.08), (gx + s * .36, y, gz + .62), (gx, y, gz + .3)], .025, st, .02); ball(gx + s * .38, y - .02, gz + .6, .15, br)


def boiler(x0, x1, tier, y=3.15, r=1.1, z=2.76):
    """A long black drum over a row of fires."""
    ir, tr = iron(tier), trim(tier); red = paint('#c8402f', tier); L = x1 - x0; x = (x0 + x1) / 2; f = 2.2; br = mat('brass', .28, .65, wear=.2)
    cyl(x, y, z, r, L - .7, ir, axis='x', bevel=.05, seg=56); [ball(x + s * (L / 2 - .38), y, z, r, ir, sx=.32) for s in (-1, 1)]
    n = 6
    for k in range(n): q = x0 + .5 + (L - 1.0) * k / (n - 1); cyl(q, y, z, r + .05, .17, tr, axis='x', bevel=.03, seg=56); rivets([(q + e * .16, y - (r + .01) * math.sin(math.radians(g)), z + (r + .01) * math.cos(math.radians(g))) for e in (-1, 1) for g in range(20, 150, 18)], .04, 'steel')
    # the brick firebox and its doors
    bk = ('#8a4a3a', '#a04c38', '#b2523a')[tier - 1]; box(x, y, 0, L - .5, 1.7, 1.86, mat(bk, .85, wear=.6), .05); bricks(x0 + .28, x1 - .28, .22, 1.8, f + .08, (bk, mixc(bk, '#2b1a24', .2), mixc(bk, '#ffb070', .15)), .42, .2, 5)
    box(x, f + .06, 1.76, L - .4, .2, .16, tr, .04); box(x, f + .06, 0, L - .4, .24, .2, ir, .04)
    m = 4; w = (L - .6) / m
    for i in range(m):
        q = x0 + .3 + w * (i + .5); rr = .56; zb = .34; zc = 1.02; A = [i_ * math.pi / 14 for i_ in range(15)]; dead = tier == 1 and i in (1, 2)
        slab([(q + math.cos(t) * (rr + .16), zc + math.sin(t) * (rr + .16) * .92) for t in A] + [(q - rr - .16, zb - .08), (q + rr + .16, zb - .08)], f - .04, .14, ir, .03)
        if dead: slab([(q + math.cos(t) * rr, zc + math.sin(t) * rr * .92) for t in A] + [(q - rr, zb), (q + rr, zb)], f - .1, .08, mat('#5b5157', .5, .2, wear=.9), .03); cyl(q + .3, f - .14, .95, .07, .08, 'steel', axis='y'); [box(q - rr - .05, f - .12, zz, .3, .05, .08, 'steel_dark', .02) for zz in (.55, 1.1)]; continue
        slab([(q + math.cos(t) * rr, zc + math.sin(t) * rr * .92) for t in A] + [(q - rr, zb), (q + rr, zb)], f - .08, .06, glow('#c42a08', (.55, .7, .8)[tier - 1], dark='#2a1a1c'), .01)
        flames(q, f - .12, zb, rr * 1.8, (.85, 1.0, 1.1)[tier - 1], 5, i + 2); [cyl(q - rr + .16 + k * .2, f - .2, zb - .04, .025, .3, ir, seg=12) for k in range(5)]; box(q, f - .2, zb - .06, rr * 2, .1, .07, tr, .02)
        light(q, f - .5, 1.0, (26, 34, 42)[tier - 1], '#ff7a30', .7, aim=(q, -1, .4)); light(q, f - .35, 1.9, 9, '#ff8436', .4, 'POINT'); mark('fire', q, f - .14, .78, .42, '#ff8a2a'); mark('lamp', q, f - .2, .95, .8, '#ff7a30')
    # what stands on top, and the dials
    for q in (x0 + 1.6, x1 - 3.1): cyl(q, y - .1, z + r - .12, .36, .36, br if tier == 3 else tr); dome(q, y - .1, z + r + .24, .36, br if tier == 3 else tr, .55)
    cyl(x1 - 1.35, y, z + r - .15, .46, .3, tr); cyl(x1 - 1.35, y, z + r, .38, H - z - r, ir); mark('steam', x1 - 3.1, y - .3, H - .3, .3)
    pipe([(x0 + 1.6, y, z + r + .3), (x0 + 1.6, y, 4.2), (x0 - 1.0, 3.75, 4.2)], .13, mat('copper', .3, .5, wear=WORN[tier]))
    gauge(x, y - r - .04, z + .12, .42, 35); cyl(x, y - r + .06, z + .12, .5, .14, ir, axis='y')
    for s in (-1, 1): gauge(x + s * .95, y - r - .01, z + .1, .24, -30 * s); wheel(x + s * 2.6, y - r - .05, z + .1, .32); cyl(x + s * 2.6, y - r, z + .1, .2, .16, tr, axis='y')
    box(x + 3.6, y - r - .02, z - .3, .16, .1, .75, glow('#ffd08a', 2.2), .04); [cyl(x + 3.6, y - r - .02, z + k, .13, .12, br, axis='y') for k in (-.34, .46)]


def coal(x, y, tier, w=1.35):
    """The bunker, and a shovel stood in it."""
    wd = mat('wood', .7, wear=WORN[tier]); box(x, y, 0, w, .9, .12, 'wood_dark', .02); rnd = random.Random(3)
    for k in range(3): box(x, y - .43, .1 + k * .24, w, .07, .21, wd, .02)
    for s in (-1, 1): box(x + s * w / 2, y, .06, .08, .92, .78, wd, .02)
    for i in range(26): ball(x + rnd.uniform(-.55, .55) * w * .85, y + rnd.uniform(-.34, .3), .72 + rnd.random() * .22, rnd.uniform(.1, .17), mat('#3a3440' if i % 3 else '#524858', .45), sz=.8)
    pipe([(x + .2, y, .7), (x + .52, y + .2, 2.0)], .035, 'wood'); box(x + .53, y + .2, 1.98, .24, .06, .06, 'wood_dark', .02)


def bolt_sign(x, z, tier, r=.55, y=DEPTH - .05):
    """An enamel plate with a flash on it."""
    cyl(x, y, z, r, .1, iron(tier), axis='y'); ring(x, y - .06, z, r * .92, .04, trim(tier)); m = glow('#ffc23a', 2.2, dark='#8a6a34') if tier > 1 else mat('yellow', .5, wear=.7)
    slab([(x + a * r, z + b * r) for a, b in ((.1, .7), (-.42, -.1), (-.06, -.1), (-.2, -.72), (.42, .16), (.06, .16), (.34, .7))], y - .11, .04, m, .01)
    if tier > 1: light(x, y - .7, z, 9, '#ffc060', .4, 'POINT'); mark('blink', x, y - .1, z, r, '#ffc23a')


def board(x, tier, w=1.5, h=2.9, y=3.7):
    """The switchboard: dials, lamps, knife switches, porcelain on top."""
    body = paint('steel_blue', tier); face = mat(mixc('steel_blue', '#ffffff', .22), .4, wear=.3); n = max(1, round(w / .75))
    box(x, y, 0, w, .8, h, body, .07); box(x, y - .1, h, w + .12, .9, .1, 'steel_dark', .04)
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * w / n; pw = w / n - .1
        box(cx, y - .4, .18, pw, .05, 1.1, face, .03); box(cx, y - .4, 1.38, pw, .05, h - 1.52, face, .03)
        gauge(cx, y - .4, h - .45, min(.24, pw * .36), (-40, 25, 60, 0)[i % 4])
        for k in range(6):
            c = ('amber', 'mint', 'red', 'amber', 'amber', 'mint')[(k + i) % 6]; cyl(cx + (k % 3 - 1) * .19, y - .44, h - .86 - (k // 3) * .19, .055, .06, glow(c, 4), axis='y')
        mark('blink', cx - .19, y - .46, h - .86, .06, 'amber')
        if i % 2 == 0:
            box(cx, y - .43, .4, pw * .72, .03, .7, mat('yellow', .5, wear=.4), .02)
            slab([(cx + .06, .48), (cx - .15, .8), (cx, .8), (cx - .08, 1.04), (cx + .18, .73), (cx + .03, .73)], y - .465, .02, 'ink', 0)
        else:
            for k in range(3): box(cx, y - .43, .4 + k * .22, pw * .7, .03, .08, 'ink', .01)
        for s in (-1, 1): box(cx + s * .14, y - .46, 1.55, .05, .06, .34, mat('copper', .3, .6), .01)
        box(cx, y - .52, 1.78 + (i % 2) * .08, .38, .06, .06, 'ink', .02); ball(cx, y - .58, 1.81 + (i % 2) * .08, .06, 'red')
        insulator(cx, y, h + .1, .45, .12); pipe([(cx, y, h + .55), (cx, y, H)], .035, 'rubber')
    if tier > 1: mark('spark', x, y - .1, h + .6, .2)


def coils_of_cable(x, z, y=DEPTH - .3, m='amber'):
    """A hank of cable on a wall hook."""
    pipe([(x, y + .25, z + .3), (x, y - .1, z + .3), (x, y - .1, z + .4)], .03, 'steel', bend=.05)
    for i in range(4): ring(x + (i % 2) * .02, y - .05 * i + .06, z, .3 - .015 * i, .035, mat(m, .6))


def valves(x, z, n, tier, y=DEPTH - .3):
    """Fat glass rectifier valves alight on a shelf."""
    box(x, y, z, n * .5 + .2, .5, .08, mat('wood', .6, wear=.4), .02)
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * .5; cyl(cx, y, z + .08, .16, .14, mat('brass', .3, .7)); ball(cx, y, z + .44, .2, glow('#ffb04a', 3 + tier), sz=1.2)
        cyl(cx, y, z + .62, .06, .1, 'brass'); mark('blink', cx, y - .2, z + .44, .12, 'amber')
    light(x, y - .6, z + .5, 5 * n, '#ffae50', .4, 'POINT')


def build(bays, tier):
    look = dict(wall=('#a5825a', '#d79a48', '#f6e6c4')[tier - 1], dado=('#5a463e', '#4c3936', '#b0452e')[tier - 1], trim=('#3a2f30', '#2f282c', '#2e262b')[tier - 1], floor=('#6b625a', '#776a5e', '#857262')[tier - 1], plan='plates', ceil=('#4c423c', '#5c4636', '#c9a878')[tier - 1], fill='#ffd29a')
    W, t = shell(bays, look, tier, dado=1.1, beams=False); tr = trim(tier); cu = mat('copper', .3, .5, wear=WORN[tier])
    for x in (.14, 7.65, W - 5.6, W - .14): box(x, DEPTH - .16, 0, .3, .32, H, iron(tier), .05); rivets([(x + s * .1, DEPTH - .34, .4 + k * .55) for s in (-1, 1) for k in range(8)], .035, 'steel')
    pipe([(.2, 3.8, 4.18), (W - .2, 3.8, 4.18)], .13, cu); pipe([(.2, 3.95, 3.86), (W - .2, 3.95, 3.86)], .07, mat('red' if tier > 1 else 'steel', .35, .2, wear=.4)); [cyl(1.4 + i * 2.6, 3.8, 4.18, .18, .12, tr, axis='x') for i in range(15)]
    # left: the engine, its wheel, and what the wheel turns
    big_dynamo(4.75, tier); belt_drive(4.75, 2.14, 1.1, 9.85, 2.02, 1.72, 3.3, tier); flywheel(9.85, tier); steam_engine(14.75, tier, 9.85, 2.02); bolt_sign(12.35, 3.3, tier)
    # right: the boiler, and the board where it all ends up
    boiler(21.5, 31.6, tier); coal(32.35, 2.75, tier); board(34.75, tier, 2.9, 2.55, 3.65); plate('POWER', 34.75, 3.1, 3.42, .36, 'amber', w=2.1); extinguisher(37.0, 1.6)
    if tier > 1: valves(37.0, 2.65, 2, tier); cat(25.4, 2.7, 3.84, s=1.0)
    else: coils_of_cable(36.95, 2.95); front(cyl, W - .75, .35, 0, .2, .38, mat('steel_blue', .5, .3, wear=.6), r2=.25)
    if tier == 3:
        best(W, ('#f2dcb0', '#c2542c'))
        for x in (1.0, 7.65, W - 1.0): potplant(x, 2.5, 0, 1.15, 'brass', seed=round(x))
        for i in range(9): x = 32.95 + i * .45; ball(x, DEPTH - .2, 3.3, .07, glow('#ffd890', 8)); cyl(x, DEPTH - .16, 3.3, .09, .06, 'brass', axis='y')
        valves(.8, 2.6, 2, tier)
    for x in (1.7, 7.65, 12.35, 32.4, 36.2) if tier > 1 else (7.65, 12.35, 32.4): bell_lamp(x, 1.5, .62, power=(46, 58, 66)[tier - 1], shade='steel_dark' if tier == 1 else 'red' if tier == 2 else 'brass')
    for x in (4.0, 10.0, 15.0, 23.4, 29.0, 34.6): light(x, .9, H - .25, (32, 42, 52)[tier - 1], '#ffd9a4', 3.2, size_y=.6, aim=(x, 3.8, 1.6))
    front(toolbox, .85 if tier == 1 else 3.3, .3, 0, 'teal', .85)
    A = [(3.6, 'tend', 1), (7.4, 'read', 1), (12.0, 'work', 1), (15.6, 'work', 1), (22.7, 'work', 1), (27.8, 'tend', 1), (32.2, 'carry', 1), (35.2, 'tend', 1),
         (1.7, 'read', 2), (9.4, 'hammer', 2), (25.0, 'work', 2), (30.2, 'work', 2), (5.5, 'tend', 3), (13.8, 'tend', 3), (33.7, 'read', 3), (36.8, 'work', 3)]
    for x, a, least in A:
        if tier >= least: post(x, a, flip=x in (12.0, 15.6, 32.2, 36.8, 5.5, 25.0))
