"""
rock_relics.py - things found in the rock beside the silo, eight to a sheet.

  python rock_relics.py OUT [draft]

Cells are 24 world units square, side by side: a coiled shell, a fish, a long
bone, a big jaw, two sorts of crystal, a broken pipe, a teapot.
"""
from surface_kit import *


def shell(cx, z):
    m = mat('#c9b08a', .6, wear=.6)
    for i in range(46):
        a = i * .36; r = .82 * math.exp(-.092 * a * 1.15); s = r * .42
        ball(cx + math.cos(a) * r * .92, 0, z + math.sin(a) * r * .92, s, m if i % 2 else mat('#a98a64', .6, wear=.6), sy=.5)


def fish(cx, z):
    m = mat('#d8c6a2', .6, wear=.5)
    pipe([(cx - .5, 0, z + .05), (cx, 0, z + .12), (cx + .75, 0, z)], .05, m)
    for i in range(8): x = cx - .35 + i * .13; h = .36 * math.sin((i + 1.3) / 9.6 * math.pi) + .05; pipe([(x + .12, 0, z + h), (x, 0, z + .08), (x + .12, 0, z - h + .1)], .028, m, bend=.05)
    slab([(cx - .95, z + .02), (cx - .55, z + .34), (cx - .42, z + .06), (cx - .55, z - .22)], -.08, .16, m, .05); cyl(cx - .66, -.09, z + .1, .06, .06, 'ink', axis='y', bevel=.01)
    slab([(cx + .72, z), (cx + 1.0, z + .32), (cx + .92, z), (cx + 1.0, z - .3)], -.05, .1, m, .03)


def bone(cx, z):
    m = mat('#dccbaa', .55, wear=.5); a = math.radians(28); dx, dz = math.cos(a) * .75, math.sin(a) * .75
    pipe([(cx - dx, 0, z - dz), (cx + dx, 0, z + dz)], .13, m)
    for s in (-1, 1):
        for q in (-1, 1): ball(cx + s * dx - q * math.sin(a) * .13 + s * .05, 0, z + s * dz + q * math.cos(a) * .13, .17, m, sy=.7)


def jaw(cx, z):
    m = mat('#d3bf9a', .6, wear=.6); slab([(cx - 1, z + .1), (cx - .5, z + .5), (cx + .1, z + .62), (cx + .8, z + .5), (cx + 1, z + .12), (cx + .7, z - .02), (cx - .2, z + .06), (cx - .8, z - .02)], -.16, .3, m, .09)
    slab([(cx - .75, z - .32), (cx + .1, z - .28), (cx + .85, z + .0), (cx + 1.0, z - .22), (cx + .2, z - .55), (cx - .6, z - .55)], -.12, .24, m, .08)
    cyl(cx + .35, -.17, z + .32, .16, .1, 'ink', axis='y', bevel=.03); cyl(cx - .72, -.17, z + .2, .05, .06, 'ink', axis='y', bevel=.01)
    for i in range(6): cyl(cx - .7 + i * .2, -.1, z - .16 + .004 * i, .05, .2, 'cream', r2=.012, bevel=.01).rotation_euler.x = math.pi; cyl(cx - .62 + i * .2, -.1, z - .3 + .02 * i, .045, .17, 'cream', r2=.01, bevel=.01)


def crystals(cx, z, col, seed):
    rnd = random.Random(seed); g = glow(col, .55, dark=mixc(col, '#ffffff', .15))
    for i in range(7):
        a = (i - 3) * .3 + rnd.uniform(-.1, .1); L = rnd.uniform(.55, 1.1) * (1.15 - abs(i - 3) * .15); r = rnd.uniform(.12, .18)
        o = cyl(0, 0, 0, r, L, g, seg=6, bevel=.02, smooth=False); t = cyl(0, 0, L, r, r * 1.9, g, r2=.01, seg=6, bevel=.01, smooth=False)
        for v in o.data.vertices: v.co.z += L / 2
        for v in t.data.vertices: v.co.z += L + r * .95
        for q in (o, t): q.location = (cx + (i - 3) * .1, .1 - .08 * (i % 3), z - .75); q.rotation_euler = (-.12 * (i % 2), a, i)
    for i in range(6): stone(cx - .6 + i * .24, -.02, z - .8, .2, mat('#4a4456', .8, wear=.6), rnd)


def oldpipe(cx, z):
    m = mat('#a4603c', .5, .25, wear=1); pipe([(cx - 1.3, .1, z + .35), (cx + .15, .1, z + .35), (cx + .15, .1, z - .55)], .2, m, bend=.35)
    for p in ((cx - .55, 'x', z + .35), (cx + .15, 'z', z - .4)):
        if p[1] == 'x': cyl(p[0], .1, p[2], .29, .13, m, axis='x')
        else: cyl(p[0], .1, p[2], .29, .13, m)
    cyl(cx + .15, .1, z - .62, .15, .1, 'ink', bevel=.01); props.wheel(cx - .95, -.02, z + .42, .2, 'teal')


def teapot(cx, z):
    m = mat('#7fa39a', .3, wear=.6, coat=.5); ball(cx, 0, z, .52, m, sz=.8); cyl(cx, 0, z + .36, .24, .08, m); dome(cx, 0, z + .43, .22, m, .5); ball(cx, 0, z + .58, .06, 'amber')
    pipe([(cx + .42, 0, z - .1), (cx + .68, 0, z + .0), (cx + .86, 0, z + .34)], .08, m); ring(cx - .52, 0, z + .05, .24, .05, m); cyl(cx, -.44, z, .16, .04, mat('#c8553d', .4, wear=.6), axis='y', bevel=.01)


if __name__ == '__main__':
    out, draft, kw = args(); kit.reset(); n = 8
    for i, f in enumerate((shell, fish, bone, jaw)): f(1.2 + i * 2.4, 1.2)
    crystals(1.2 + 4 * 2.4, 1.2, '#5fe0cc', 3); crystals(1.2 + 5 * 2.4, 1.2, '#b08cff', 8); oldpipe(1.2 + 6 * 2.4, 1.2); teapot(1.2 + 7 * 2.4, 1.2)
    world('#e8dcd4', .55); sun(2.8, '#ffe7c8', (42, 0, -36), .3)
    shoot(f'{out}/relics.png', 0, 2.4 * n, 0, 2.4, 40 if draft else 56, 12 if draft else 48, tilt=0, exposure=0)
    if not draft: webp(f'{out}/relics.png', f'{out}/relics.webp')
