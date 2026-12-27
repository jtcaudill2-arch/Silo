"""
title_name.py - the name of the game, cast in metal.

  python title_name.py OUT [draft]

Every letter is drawn here, on a grid ten high with strokes 2.7 wide.
"""
from surface_kit import *

# letter: width, outline [(x, z, corner radius)], hole or None
G = dict(
    D=(7.6, [(0, 0, .5), (7.6, 0, 3.6), (7.6, 10, 3.6), (0, 10, .5)], [(2.75, 2.45, .3), (4.85, 2.45, 1.3), (4.85, 7.55, 1.3), (2.75, 7.55, .3)]),
    E=(6.5, [(0, 0, .5), (6.5, 0, .5), (6.5, 2.45, .5), (2.75, 2.45, .3), (2.75, 3.85, .3), (5.8, 3.85, .5), (5.8, 6.15, .5), (2.75, 6.15, .3), (2.75, 7.55, .3), (6.5, 7.55, .5), (6.5, 10, .5), (0, 10, .5)], None),
    P=(7.2, [(0, 0, .5), (2.75, 0, .5), (2.75, 3.1, .3), (7.2, 3.1, 3.2), (7.2, 10, 3.2), (0, 10, .5)], [(2.75, 5.4, .25), (4.6, 5.4, .9), (4.6, 7.7, .9), (2.75, 7.7, .25)]),
    W=(11, [(0, 10, .5), (2.7, 10, .5), (3.45, 4.6, .2), (4.55, 8.4, .4), (6.45, 8.4, .4), (7.55, 4.6, .2), (8.3, 10, .5), (11, 10, .5), (9.2, 0, .6), (6.5, 0, .6), (5.5, 3.6, .2), (4.5, 0, .6), (1.8, 0, .6)], None),
    A=(9, [(2.95, 10, .7), (6.05, 10, .7), (9, 0, .5), (6.15, 0, .5), (5.6, 2.0, .2), (3.4, 2.0, .2), (2.85, 0, .5), (0, 0, .5)], [(3.95, 4.15, .2), (5.05, 4.15, .2), (4.5, 6.6, .15)]),
    T=(7.4, [(0, 10, .5), (0, 7.5, .5), (2.32, 7.5, .3), (2.32, 0, .5), (5.08, 0, .5), (5.08, 7.5, .3), (7.4, 7.5, .5), (7.4, 10, .5)], None),
    R=(7.9, [(0, 0, .5), (2.75, 0, .5), (2.75, 2.95, .3), (3.6, 2.95, .3), (4.85, 0, .5), (7.9, 0, .5), (6.4, 3.75, .3), (7.3, 5.0, 1.3), (7.3, 10, 3.0), (0, 10, .5)], [(2.75, 5.4, .25), (4.6, 5.4, .9), (4.6, 7.7, .9), (2.75, 7.7, .25)]),
)


def soften(pts, n=7):
    out = []
    for i, (x, z, r) in enumerate(pts):
        (ax, az, _), (bx, bz, _) = pts[i - 1], pts[(i + 1) % len(pts)]
        la, lb = math.hypot(ax - x, az - z), math.hypot(bx - x, bz - z); k = min(r, la * .48, lb * .48)
        s, e = (x + (ax - x) / la * k, z + (az - z) / la * k), (x + (bx - x) / lb * k, z + (bz - z) / lb * k)
        for j in range(n + 1):
            t = j / n; q = lambda a, p, b: a * (1 - t) ** 2 + p * 2 * t * (1 - t) + b * t * t; out.append((q(s[0], x, e[0]), q(s[1], z, e[1])))
    return out


def grown(pts, d):
    """The outline moved out by d all the way round, corners and all."""
    n = len(pts); area = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n)); d = d if area > 0 else -d; out = []
    for i in range(n):
        (ax, az, _), (x, z, r), (bx, bz, _) = pts[i - 1], pts[i], pts[(i + 1) % n]
        ux, uz = x - ax, z - az; vx, vz = bx - x, bz - z; lu, lv = math.hypot(ux, uz), math.hypot(vx, vz); ux, uz, vx, vz = ux / lu, uz / lu, vx / lv, vz / lv
        cross = ux * vz - uz * vx; px, pz = x + uz * d, z - ux * d; qx, qz = x + vz * d, z - vx * d
        t = ((qx - px) * vz - (qz - pz) * vx) / cross; bulge = d if cross > 0 else -d
        out.append((px + ux * t, pz + uz * t, max(.12, r + bulge)))
    return out


def letter(ch, x, z, k, y, depth, m, grow=0.0, bevel=.05):
    w, o, h = G[ch]
    cu = bpy.data.curves.new(ch, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = depth / 2; cu.bevel_depth = bevel; cu.bevel_resolution = 5
    for pts, d in ((o, grow / k), (h, -grow / k)):
        if not pts: continue
        p = soften(grown(pts, d)); sp = cu.splines.new('POLY'); sp.points.add(len(p) - 1); sp.use_cyclic_u = True
        for i, (a, b) in enumerate(p): sp.points[i].co = (a * k, b * k, 0, 1)
    ob = bpy.data.objects.new(ch, cu); ob.rotation_euler = (math.pi / 2, 0, 0); ob.location = (x, y, z); return kit._add(ob, m, smooth=False)


RIVETS = dict(D=((1.35, 1.3), (1.35, 8.7), (6.2, 5)), E=((1.35, 1.3), (1.35, 8.7), (5.5, 1.25), (5.5, 8.75)), P=((1.35, 1.3), (1.35, 8.7), (5.9, 6.6)), W=((1.5, 8.9), (9.5, 8.9), (3.15, 1.2), (7.85, 1.2)),
              A=((1.5, 1.1), (7.5, 1.1), (4.5, 8.6)), T=((1.2, 8.75), (6.2, 8.75), (3.7, 1.2)), R=((1.35, 1.3), (1.35, 8.7), (6.2, 1.1)))


def word(s, cx, z, k, gap):
    total = sum(G[c][0] for c in s) + gap * (len(s) - 1); x = cx - total * k / 2
    rim = mat('#c97a2c', .28, .75, wear=.5); side = mat('#4a2a2a', .5, wear=.3); face = mat('#f3dfb4', .3, wear=.35, coat=.6)
    for ch in s:
        letter(ch, x, z, k, .55, .9, side, .13, .06)
        letter(ch, x, z, k, -.02, .34, rim, .0, .07)
        letter(ch, x, z, k, -.23, .06, mat('#7a3a22', .5), -.12, .02)
        letter(ch, x, z, k, -.27, .10, face, -.17, .035)
        for a, b in RIVETS[ch]: ball(x + a * k, -.36, z + b * k, .115, mat('#d89a3c', .25, .8), sy=.6)
        x += (G[ch][0] + gap) * k
    return total * k


def build():
    k = .3
    word('WATER', 7.6, .75, k, 1.05); word('DEEP', 7.6, 4.35, k, 1.05)
    # riveted bars filling out the top line, each with a lamp
    bar = mat('#b8512e', .45, wear=.7); st = mat('#c97a2c', .3, .75, wear=.5)
    for s in (-1, 1):
        cx = 7.6 + s * 6.05
        for i, (z, w) in enumerate(((4.75, 2.1), (5.55, 1.7), (6.35, 1.3))):
            box(cx - s * (2.1 - w) / 2, .1, z, w, .34, .4, bar, .08); box(cx - s * (2.1 - w) / 2, -.09, z + .08, w - .2, .06, .24, mat('#d9702f', .4, wear=.5), .04)
            for q in (-1, 1): ball(cx - s * (2.1 - w) / 2 + q * (w / 2 - .22), -.13, z + .2, .07, 'brass', sy=.6)
    box(7.6, .5, .1, 14.6, .5, .36, mat('#6d3b33', .5, wear=.6), .08); box(7.6, .24, .16, 14.3, .1, .22, st, .04)
    for i in range(15): ball(.72 + i * .983, .17, .27, .06, 'brass', sy=.6)


if __name__ == '__main__':
    out, draft, kw = args(); kit.reset(); build()
    world('#e6d8dc', .55); sun(3.0, '#ffe2b4', (40, 0, -30), .3); light(7.6, -7, 9, 420, '#ffd9a0', 6, aim=(7.6, 0, 3.5)); light(3, -5, -2, 110, '#e2742f', 4, aim=(7.6, 0, 3))
    shoot(f'{out}/title.png', 0, 15.2, 0, 7.7, 40 if draft else 72, 12 if draft else 72, tilt=math.radians(-4), exposure=0)
    if not draft: webp(f'{out}/title.png', f'{out}/title.webp', 84)
