"""
cryo.py - a berth for a long sleep, standing up. The game puts the face behind the glass.

  python cryo.py OUT [draft]

14 by 28 world units, foot on the bottom edge. The window is left clear.
"""
from surface_kit import *

W, F = 1.4, 2.8


def build():
    shell = mat('#d9dcd2', .35, .05, wear=.45, coat=.3); dk = mat('#5a6a74', .45, .3, wear=.5); trim = mat('#d9702f', .45, wear=.4)
    cx = W / 2
    box(cx, .55, 0, 1.3, .9, .22, dk, .07)
    # the case, with a hole where the glass goes
    def rounded(x0, x1, z0, z1, r, n=8):
        p = []
        for x, z, a in ((x1 - r, z1 - r, 0), (x0 + r, z1 - r, 90), (x0 + r, z0 + r, 180), (x1 - r, z0 + r, 270)):
            p += [(x + math.cos(math.radians(a + 90 * i / n)) * r, z + math.sin(math.radians(a + 90 * i / n)) * r) for i in range(n + 1)]
        return p
    def frame(outer, inner, y, d, m, b):
        cu = bpy.data.curves.new('f', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = d / 2; cu.bevel_depth = b; cu.bevel_resolution = 4
        for pts in (outer, inner):
            sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1); sp.use_cyclic_u = True
            for i, (x, z) in enumerate(pts): sp.points[i].co = (x, z, 0, 1)
        o = bpy.data.objects.new('f', cu); o.rotation_euler = (math.pi / 2, 0, 0); o.location = (0, y, 0); return kit._add(o, m, smooth=False)
    frame(rounded(.12, W - .12, .18, 2.72, .46), rounded(.33, W - .33, 1.12, 2.46, .34), .3, .34, shell, .06)
    frame(rounded(.26, W - .26, 1.05, 2.53, .4), rounded(.34, W - .34, 1.13, 2.45, .33), .1, .12, dk, .025)
    # lower half: a panel, two gauges, a hose down each side
    box(cx, .1, .34, .78, .12, .52, dk, .06); box(cx - .16, .02, .5, .3, .05, .22, glow('#7fe0d0', 2.2), .03)
    for i, c in enumerate(('#ffb04a', '#7fe0a0')): cyl(cx + .15 + i * .16, .02, .7, .05, .05, glow(c, 3), axis='y', bevel=.01)
    for i in range(3): box(cx + .22, .02, .42 + i * .06, .24, .04, .03, 'cream', .01)
    box(cx, .06, .92, .92, .12, .07, trim, .03)
    for s in (-1, 1): pipe([(cx + s * .56, .2, .14), (cx + s * .63, .1, .5), (cx + s * .6, .16, 1.0)], .05, mat('#3f8f8a', .4), bend=.2)
    cyl(cx, .4, 2.68, .16, .1, dk)


if __name__ == '__main__':
    out, draft, kw = args(); kit.reset(); build()
    world('#dfe6f0', .7); sun(2.6, '#ffe7c4', (46, 0, -34), .3)
    shoot(f'{out}/cryo.png', 0, W, 0, F, 100, 12 if draft else 64, tilt=0, exposure=0)
    if not draft: webp(f'{out}/cryo.png', f'{out}/cryo.webp', 84)
