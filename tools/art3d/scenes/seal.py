"""
seal.py - one leaf of the blast door on the next level down. The game mirrors it for the other.

  python seal.py OUT [draft]

34 by 46 world units. The edge that meets its twin is on the right.
"""
from surface_kit import *

W, F = 3.4, 4.6


def build():
    st = mat('#76838c', .42, .35, wear=.8); dk = mat('#48525c', .5, .3, wear=.7); plate = mat('#8d9aa1', .4, .3, wear=.9); red = mat('#b8512e', .5, wear=.9)
    box(W / 2, .5, 0, W, .8, F, dk, .1)
    box(W / 2 - .28, .08, .16, W - .8, .16, F - .32, plate, .1)
    # three heavy ribs and a panel of old paint between them
    for z in (.42, 2.06, 3.72): box(W / 2 - .3, -.06, z, W - .62, .26, .46, st, .09)
    for z, h in ((1.0, .94), (2.64, .96)):
        box(W / 2 - .3, .0, z, W - 1.15, .1, h, red, .07)
        box(W / 2 - .3, -.03, z + .14, W - 1.5, .1, h - .28, mat('#a04425', .55, wear=1), .05)
    for z in (.65, 2.29, 3.95):
        for i in range(6): cyl(.36 + i * .43, -.2, z, .075, .08, 'steel', axis='y', bevel=.025)
    # the meeting edge: stripes, and a lip of rubber
    e = W - .42
    box(e, -.1, .06, .62, .3, F - .12, 'ink', .05)
    for i in range(7):
        z = .1 + i * .66
        slab([(e - .27, z), (e + .27, z + .34), (e + .27, z + .66), (e - .27, z + .32)], -.27, .06, mat('yellow', .5, wear=.8), .015)
    box(W - .06, .2, 0, .12, .7, F, 'rubber', .04)
    # a grab wheel on the lower panel, a lamp in a cage up top
    props.wheel(1.15, -.02, 1.48, .36, 'cream')
    cyl(1.15, -.02, 3.08, .3, .14, dk, axis='y'); ball(1.15, -.16, 3.08, .2, glow('#ff9a2e', 1.6), sy=.7); ring(1.15, -.16, 3.08, .23, .03, 'steel')
    for a in (0, math.pi / 2): pipe([(1.15 - math.cos(a) * .23, -.18, 3.08 - math.sin(a) * .23), (1.15, -.34, 3.08), (1.15 + math.cos(a) * .23, -.18, 3.08 + math.sin(a) * .23)], .02, 'steel', bend=.12)
    box(2.15, -.02, 2.9, .62, .1, .4, mat('cream', .6, wear=.8), .04)
    for k in range(3): box(2.15, -.08, 2.98 + k * .1, .46 - .1 * (k == 0), .02, .035, 'ink', 0)


if __name__ == '__main__':
    out, draft, kw = args(); kit.reset(); build()
    world('#d8dcec', .55); sun(2.6, '#ffe7c4', (46, 0, -34), .3); light(1.15, -.7, 3.05, 5, '#ff9a3a', .2, 'POINT')
    shoot(f'{out}/seal.png', 0, W, 0, F, 60 if draft else 80, 12 if draft else 64, tilt=0, exposure=0)
    if not draft: webp(f'{out}/seal.png', f'{out}/seal.webp')
