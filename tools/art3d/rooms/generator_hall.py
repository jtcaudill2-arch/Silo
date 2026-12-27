"""generator_hall: fat red dynamos with glowing copper windings, and the switchboard they feed."""
import bmesh
from mathutils import Matrix

import kit
from props import *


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


def skin(x, y, z, r, a0, a1, w, m, thick=.05, bolts=True):
    """A plate bent round a drum that lies along x. a0, a1: degrees from the top towards the glass."""
    n = 12; A = [math.radians(a0 + (a1 - a0) * i / n) for i in range(n + 1)]
    def make(bm):
        v = [[bm.verts.new((x + s * w / 2, y - math.sin(a) * R, z + math.cos(a) * R)) for s in (-1, 1)] for R in (r, r + thick) for a in A]; k = n + 1
        for i in range(n):
            bm.faces.new((v[k + i][0], v[k + i + 1][0], v[k + i + 1][1], v[k + i][1])); bm.faces.new((v[i][0], v[k + i][0], v[k + i + 1][0], v[i + 1][0])[::-1]); bm.faces.new((v[i][1], v[k + i][1], v[k + i + 1][1], v[i + 1][1]))
        for i in (0, n): bm.faces.new((v[i][0], v[i][1], v[k + i][1], v[k + i][0]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    kit._add(kit._mesh('skin', make), m, .015)
    if bolts: rivets([(x + s * (w / 2 - .06), y - math.sin(a) * (r + thick), z + math.cos(a) * (r + thick)) for s in (-1, 1) for a in (A[1], A[n // 2], A[-2])], .026, 'brass')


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
def dynamo(x, tier, L=3.9, flip=1, y=3.0, r=1.22, stack=True):
    """The hero: a drum on its side, its middle open on glowing windings. flip=-1 puts the gearbox on the left."""
    f = flip; zc = .5 + r; red = paint(('#df5327', '#d94c22', '#cf4119')[tier - 1], tier); dark = mat('steel_dark', .4, .3, wear=.4); brass = mat('brass', .28, .7, wear=.2)
    box(x, y, 0, L + .5, 1.9, .34, mat('concrete_dark', .8, wear=.6), .06); stripes(x, y - .98, .07, L + .3, .2)
    for dx in (-L * .3, L * .17): box(x + f * dx, y, .3, .42, 1.7, .55, dark, .06)
    a, b = x - f * L * .31, x + f * L * .16                       # the two red drums
    cw = L * .15                                                  # the open windings between them
    da, db = L * .24, L * .2
    cyl(a, y, zc, r, da, red, axis='x', bevel=.12); cyl(b + f * .02, y, zc, r, db, red, axis='x', bevel=.12)
    cyl(a - f * (da / 2 + .06), y, zc, r * .82, .3, dark, axis='x', bevel=.1); cyl(a - f * (da / 2 + .2), y, zc, r * .42, .3, brass, axis='x', bevel=.08)
    m0 = a + f * da / 2; m1 = b - f * db / 2; mid = (m0 + m1) / 2; span = abs(m1 - m0)
    cyl(mid, y, zc, r * .78, span + .1, glow('#ffb52e', (2.2, 3.4, 5)[tier - 1]), axis='x', bevel=0)
    n = max(4, round(span / .17)); co = mat('#f0a254', .3, .45, wear=.1 if tier > 1 else .3)
    for i in range(n): ring(m0 + (m1 - m0) * (i + .5) / n, y, zc, r * .9, .066, co, axis='x')
    for e in (m0, m1): cyl(e, y, zc, r + .1, .13, dark, axis='x', bevel=.04)
    light(mid, y - r - .25, zc + .5, (6, 8, 10)[tier - 1], '#ff9a50', .3, 'POINT')
    for e in (a - f * da * .28, b + f * db * .28): cyl(e, y, zc, r + .035, .12, brass if tier == 3 else dark, axis='x', bevel=.03)
    pts = [(e, y - (r + .1) * math.sin(q), zc + (r + .1) * math.cos(q)) for e in (m0, m1) for q in [k * .39 + .1 for k in range(8)]]
    rivets(pts, .042, brass)
    # bearing, shaft and a yellow gearbox with a cooling grille
    e = b + f * (db / 2 + .02); cyl(e + f * .1, y, zc, r * .62, .24, dark, axis='x', bevel=.08); cyl(e + f * .35, y, zc, .26, .5, brass, axis='x')
    g = e + f * .82; box(g, y, .3, .72, 1.5, 2.15, paint('amber', tier), .14); box(g, y, 2.42, .5, 1.1, .16, dark, .05)
    for k in range(6): box(g, y - .76, .62 + k * .2, .46, .05, .1, 'ink', .02)
    gauge(g, y - .74, 2.12, .2, 50)
    # a sight gauge and a plate on the drum
    gauge(a, y - r - .02, zc + .1, .3, 35); cyl(a, y - r + .08, zc + .1, .37, .14, dark, axis='y')
    # top: terminals, exhaust and cooling pipes
    if stack:
        pipe([(a, y, zc + r - .1), (a, y, H)], .21, mat('copper', .3, .55, wear=.35)); cyl(a, y, zc + r - .06, .32, .16, dark); cyl(a, y, 3.55, .28, .12, brass)
        mark('steam', a + f * .3, y - .2, zc + r + .1, .3)
    for i in (-1, 1): insulator(b + i * .2, y - .1, zc + r - .06, .5, .13)
    pipe([(b - .2, y - .1, zc + r + .5), (b - .2, y - .1, 3.95), (b + f * 1.2, y + .5, 3.95)], .035, 'rubber', bend=.25); pipe([(b + .2, y - .1, zc + r + .5), (b + .2, y - .1, 3.78), (b + f * 1.2, y + .6, 3.78)], .035, 'rubber', bend=.25)
    if tier == 1:                                                 # patched and sweating
        skin(a + f * .12, y, zc, r, 104, 136, .56, mat('#b98f6c', .6, .2, wear=.8)); skin(b - f * .05, y, zc, r, 38, 66, .44, mat('verdigris', .6, .2, wear=.9))
        mark('drip', g - f * .3, y - .8, .9, .2)
    return a, b, zc + r


def upright(x, tier, y=3.0, r=.98):
    """A dynamo standing on end: same red, same windings, taller."""
    red = paint(('#df5327', '#d94c22', '#cf4119')[tier - 1], tier); dark = mat('steel_dark', .4, .3, wear=.4); brass = mat('brass', .28, .7, wear=.2)
    cyl(x, y, 0, r + .3, .34, mat('concrete_dark', .8, wear=.6)); cyl(x, y, .32, r + .1, .16, dark); cyl(x, y, .45, r, .95, red, bevel=.1)
    cyl(x, y, 1.42, r * .78, 1.0, glow('#ffb52e', (2.2, 3.4, 5)[tier - 1]), bevel=0); co = mat('#f0a254', .3, .45, wear=.1 if tier > 1 else .3)
    for i in range(6): ring(x, y, 1.5 + i * .165, r * .9, .066, co, axis='z')
    for z in (1.38, 2.38): cyl(x, y, z, r + .1, .12, dark)
    cyl(x, y, 2.48, r, .5, red, bevel=.1); dome(x, y, 2.96, r * .98, red, .42); cyl(x, y, 3.3, .3, .2, dark); cyl(x, y, 3.42, .17, 1.2, mat('copper', .3, .55, wear=.35))
    for z in (.62, 2.7): cyl(x, y, z, r + .035, .1, brass if tier == 3 else dark)
    rivets([(x + (r + .1) * math.cos(q), y - (r + .1) * math.sin(q), z) for z in (1.44, 2.44) for q in [k * .37 + .2 for k in range(8)]], .042, brass)
    light(x, y - r - .3, 2.1, (6, 8, 10)[tier - 1], '#ff9a50', .3, 'POINT'); gauge(x, y - r - .02, .98, .26, -30)
    for s in (-1, 1): insulator(x + s * .55, y - .1, 3.05, .42, .11)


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
    W, t = shell(bays, 'production', tier)
    rack_pipes(W, 4.0, colors=('steel', 'copper') if tier == 1 else ('steel', 'copper', 'teal'), r=.08)
    lamp = dict(color='#ffcf90', power=(80, 90, 98)[tier - 1])
    for b in range(bays):
        o = b * BAY; last = b == bays - 1
        if b == 0:                                                # the first machine, and the cat who has claimed it
            a, d, top = dynamo(o + 2.62, tier, L=3.8 if bays > 1 else 3.5)
            cat(a + .95 if bays > 1 else a + .82, 2.75, top + .08, s=.95) if tier > 1 or bays > 1 else None
            tube_lamp(o + 2.7, 1.6, 2.4, **lamp)
            post(o + 1.5, 'tend'); post(o + 3.1, 'hammer' if tier == 1 else 'work', flip=True); post(o + 4.75, 'read')
            rail(o + .5, o + 2.9)
        elif last and bays != 2 or bays == 2:                     # its twin, turned round
            a, d, top = dynamo(o + BAY - 2.62, tier, L=3.8, flip=-1)
            tube_lamp(o + 3.7, 1.6, 2.4, **lamp)
            post(o + 1.65, 'read', flip=True); post(o + 3.3, 'work'); post(o + 4.9, 'tend', flip=True)
            rail(o + 3.5, o + 5.9)
            front(toolbox, o + 2.7, .3, 0, 'teal', .9)
        elif bays == 3:                                           # the middle of three: one on end, boards either side
            upright(o + 3.2, tier); board(o + 1.05, tier, 1.5); board(o + 5.35, tier, 1.5)
            tube_lamp(o + 1.5, 1.6, 1.8, **lamp); tube_lamp(o + 4.9, 1.6, 1.8, **lamp)
            post(o + .8, 'work'); post(o + 2.15, 'tend'); post(o + 5.2, 'read', flip=True)
        else:
            k = 1 if b == 1 else -1; c = o + 3.2
            upright(c + k * .6, tier); board(c - k * 1.55, tier, 1.5)
            tube_lamp(c, 1.6, 2.4, **lamp)
            post(c - k * 2.35, 'work', flip=k < 0); post(c - k * .95, 'tend', flip=k < 0)
            post(c + k * 2.05, 'read', flip=k > 0)
    if bays == 1:
        board(5.35, tier, .95)
        plate('POWER', 4.45, DEPTH - .06, 3.0, .2, 'amber')
    if bays == 2: board(6.4, tier, 2.2)
    if bays > 2:
        board(BAY - .75, tier, .9) if bays == 4 else None
        board(W - BAY + .75, tier, .9) if bays == 4 else None
    if bays == 4: valves(2 * BAY, 2.6, 3, tier, DEPTH - .55); plate('POWER', 2 * BAY, DEPTH - .4, 1.75, .3, 'amber')
    # the gaps on the wall between machines: a hook and a bucket at first, lit valves at the best
    for x in {1: [], 2: [], 3: [6.0, W - 6.0], 4: []}[bays]:
        if tier == 3: valves(x, 2.55, 2, tier)
        elif tier == 2: plate('POWER', x, DEPTH - .06, 2.75, .26, 'amber')
        else: coils_of_cable(x, 2.7)
        extinguisher(x)
    if tier == 1: front(cyl, W - .75, .35, 0, .2, .38, mat('steel_blue', .5, .3, wear=.6), r2=.25)
    if tier == 3:
        for x in ([W / 2 - 1.62, W / 2 + 1.62] if bays == 2 else [2 * BAY - 1.05, 2 * BAY + 1.05] if bays == 4 else []): extinguisher(x)
        for b in range(bays): cage_lamp(b * BAY + (3.9 if b == 0 else 2.5 if b == bays - 1 else 3.2), 3.05, power=14) if bays > 1 and b in (0, bays - 1) else None
