"""
empty_b: the second of the unfinished storeys (see empty.py). Somebody has begun to bring things for a home:
doors for rooms that are not there yet, a bath, a bicycle, pipes, and plants in crates that want a garden.
"""
from mathutils import Matrix, Vector

import kit
from props import *
from rooms.empty import boards, bucket, doorway, first_coat, hall, ladder, lantern_, scaffold
from rooms.park import Green, limb
from rooms.recycling import bicycle, tub
from rooms.residences import many, patchwork

TILES = ('#dcebe4', '#cfe2dc', '#e8f0e6')


def leaning(make, x, y, back, side=0):
    """Something made standing at 0, 0, and then leant: `back` against the wall behind it, and `side` to the right, in degrees."""
    had = set(bpy.context.scene.objects); make(); R = Matrix.Rotation(math.radians(side), 3, 'Y') @ Matrix.Rotation(math.radians(-back), 3, 'X')
    for o in set(bpy.context.scene.objects) - had: o.location = R @ Vector(o.location) + Vector((x, y, 0)); o.rotation_euler = (R @ o.rotation_euler.to_matrix()).to_euler()


def leaf(c, w=1.3, h=2.95, round_=False):
    """One door, painted, with its panels and a knob."""
    m = mat(c, .45, wear=.35, coat=.4); deep = mat(mixc(c, '#2a1a20', .3), .5, wear=.2, coat=.3)
    box(0, 0, 0, w, .12, h, m, .03); [box(s * w * .235, -.065, z, w * .36, .02, k, deep, .01) for s in (-1, 1) for z, k in ((.28, 1.0), (1.5, .62 if round_ else 1.16))]
    if round_: cyl(0, -.07, h - .5, .27, .05, glow('#ffe0a0', .9, dark='#6a6a60'), axis='y'); ring(0, -.1, h - .5, .28, .035, deep)
    ball(w * .38, -.13, 1.36, .075, 'brass'); box(w * .38, -.075, 1.24, .1, .03, .26, 'brass', .01)


def doors(x, y=3.55):
    """Four of them, for four rooms somebody is sure about."""
    for dx, dy, c, side, r in ((0, .28, '#3f8f8a', 1, 0), (1.15, .14, '#d9a040', -2, 1), (2.3, 0, '#c05a44', 2, 0), (3.65, .2, '#e8dcc0', 6, 0)): leaning(lambda: leaf(c, round_=bool(r)), x + dx, y + dy - .55, 9, side)


def bath(x, y=2.9, plumbed=False):
    """A bath on its feet, with a duck that came with it."""
    tub(x, y, .72, 1.75); cyl(x + 1.18, y - .1, 1.36, .05, .5, 'brass'); pipe([(x + 1.18, y - .1, 1.8), (x + 1.18, y - .1, 2.05), (x + .82, y - .1, 2.05), (x + .82, y - .1, 1.86)], .05, 'brass', .12); [ball(x + 1.18 + d, y - .14, 1.72, .07, 'cream') for d in (-.14, .14)]
    ball(x - .55, y - .5, 1.5, .2, mat('#f6c832', .35, coat=.5), sx=1.25, sz=.8); ball(x - .72, y - .52, 1.74, .135, mat('#f6c832', .35, coat=.5)); ball(x - .88, y - .55, 1.72, .06, 'orange', sx=1.4, sz=.6); ball(x - .77, y - .65, 1.79, .022, 'ink')
    box(x + .35, y - .84, .86, .62, .06, .62, mat('#4f8fb0', .95, wear=.2), .02); box(x + .35, y - .87, .98, .63, .03, .09, mat('#f2ead8', .95), .01)
    if plumbed: pipe([(x + 1.18, y + .2, 1.2), (x + 1.18, 4.05, 1.2), (x + 1.18, 4.05, 3.7)], .07, 'copper', .2); pipe([(x - 1.0, y, .3), (x - 1.35, y, .3), (x - 1.35, 4.05, .3), (x - 1.35, 4.05, 3.7)], .07, 'copper', .2)


def standing_pipes(x, y=3.7):
    """Copper and green, for water that will come."""
    for dx, h, c, s in ((0, 3.3, 'copper', 2), (.3, 2.75, '#4fa088', -1), (.58, 3.5, '#4fa088', 3), (.9, 2.9, 'copper', 5)): leaning(lambda: (cyl(0, 0, 0, .115, h, mat(c, .35, .4, wear=.4), bevel=.015), cyl(0, 0, h - .16, .16, .16, mat(c, .35, .4, wear=.4)), cyl(0, 0, 0, .16, .14, mat(c, .35, .4, wear=.4))), x + dx, y - .1, 5, s)


def seedlings(x, y, G, s=1.0, tall=.75, n=5, seed=1, fruit=None):
    """A crate of young plants, every one of them in a hurry."""
    crate(x, y, 0, s, m='#c99c62'); box(x, y, s - .03, s * .86, s * .86, .05, 'soil', .01); rnd = random.Random(seed); a, b = (Vector(rgb(c)[:3]) for c in ('#3f8a34', '#a4d957'))
    for i in range(n):
        px = x + (i / max(1, n - 1) - .5) * s * .7; h = tall * rnd.uniform(.8, 1.15); py = y + rnd.uniform(-.2, .2) * s; limb([(px, py, s), (px + .03, py, s + h * .5), (px - .02, py, s + h)], .024, .012, mat('#5f9a3c', .7))
        for k in range(6): t = (k + 1) / 7; d = 1 if k % 2 else -1; G.leaf(Vector((px, py, s + h * t)), Vector((d * .85, -.2, .5)).normalized(), Vector((0, -1, .3)), .36 * (1.15 - t * .5), .1, a, b)
        if fruit: ball(px + .04, py - .1, s + h * .96, .085, mat(fruit, .4, coat=.4)); ball(px - .09, py - .12, s + h * .6, .07, mat(fruit, .4, coat=.4))


def young_tree(x, y, G, h=3.1):
    """Its roots in sacking, waiting for a Park."""
    ball(x, y, .42, .56, mat('#b8945e', .95, wear=.5), sz=.8); ring(x, y, .72, .36, .035, '#7a5a34', axis='z'); limb([(x, y, .7), (x + .05, y, 1.3), (x - .03, y, h - .8)], .085, .05, mat('#7a5236', .8)); [limb([(x, y, h - 1.2), (x + d * .3, y - .05, h - .8), (x + d * .5, y - .05, h - .45)], .045, .02, mat('#7a5236', .8)) for d in (-1, 1)]
    G.crown([(x, y, h - .25, .62), (x - .52, y, h - .6, .46), (x + .54, y, h - .58, .48)], ('#2f6a2c', '#5fa03c', '#b2dc62'), n=420, L=.24, w=.08)


def rolled(x, y=2.75):
    """One carpet lying down and a smaller one on top of it."""
    for dx, z, r, w, c, e in ((0, .3, .3, 3.5, '#b5533c', '#f0d9a8'), (.3, .82, .23, 2.7, '#3f6f9a', '#f0e6cc')):
        cyl(x + dx, y, z, r, w, mat(c, .95, wear=.25), axis='x', bevel=.03); [cyl(x + dx + s * w * k, y, z, r + .012, .12, mat(e, .9), axis='x', bevel=.01) for s in (-1, 1) for k in (.2, .44)]


def build(bays, tier):
    hall(bays, tier, 'b'); G = Green(5)
    if tier == 1:
        doors(3.5); bath(10.2); crate(13.3, 3.0, 0, .8); lantern_(13.3, 2.95, .82, 190); standing_pipes(15.5)
        seedlings(22.3, 3.0, G, .95, .8, 5, 2, '#e2452f'); young_tree(24.4, 3.1, G, 3.2); seedlings(26.3, 2.9, G, .8, .55, 4, 5); crate(28.0, 3.0, 0, .7, m='#c99c62'); lantern_(28.0, 2.9, .72, 190); leaning(lambda: bicycle(0, 0, .62, 1.55, c='#c8402f'), 30.7, 3.45, 5); rolled(34.4)
    else:
        patchwork(8.2, DEPTH - .02, .2, 8.6, 2.4, 22, 6, TILES, seed=3, lift=.05, wear=.1); patchwork(6.05, DEPTH - .02, 2.6, 4.3, .8, 11, 2, TILES, seed=5, lift=.05, wear=.1); bath(8.0, 2.95, True); ladder(4.6, 4.05, 3.6); [bucket(px, 2.6, 0, c, p) for px, c, p in ((11.1, 'steel', '#e8e2d2'), (11.6, '#4f8fb0', '#e8e2d2'))]; crate(12.9, 3.1, 0, .9); many([(12.9, 3.05, .98 + k * .09, .62, .62, .08, 0, k % 3) for k in range(5)], [mat(c, .4, coat=.3) for c in TILES], .01); standing_pipes(15.5)
        doorway(23.6); leaning(lambda: leaf('#3f8f8a', 1.25, 2.6), 23.6, 3.1, 0); scaffold(27.0, 2, w=2.6); first_coat(34.6, 26.4, '#d9dcae'); [bucket(px, 2.7, z, c, '#d9dcae') for px, z, c in ((28.0, 1.6, 'steel'), (32.7, 0, 'steel'))]; boards(30.4, 2.85, 3.4, 2, 3, seed=5); young_tree(34.2, 3.0, G, 3.3); seedlings(36.0, 3.0, G, .85, .7, 4, 7, '#e2452f')
        for x, a, y, z, f in ((6.0, 'tend', .8, 0, 0), (10.6, 'work', .8, 0, 1), (13.9, 'carry', .8, 0, 1), (22.3, 'hammer', .8, 0, 0), (25.2, 'tend', .8, 0, 1), (28.6, 'tend', 2.75, 1.6, 0), (31.0, 'hammer', 2.75, 1.6, 1), (33.4, 'read', .8, 0, 0)): post(x, a, y, z, bool(f))
    G.done()
