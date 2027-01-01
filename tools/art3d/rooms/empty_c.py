"""
empty_c: the third of the unfinished storeys (see empty.py). Somebody could not decide on a colour, and tried five.
A piano under half a sheet, a drum of cable, a clock that will have to be wound, and a horse that is waiting for its rider.
"""
from mathutils import Vector

import kit
from props import *
from rooms.empty import blueprint, boards, bucket, hall, ladder, lantern_, plan_table, scaffold, sheeted, step
from rooms.park import limb, lin, sheet, vmat
from rooms.residences import many

TRIES = ('#d8735a', '#e9b84c', '#8fb56a', '#57a3a0', '#a885b5')


def swatches(x, z=1.55, y=DEPTH - .04):
    """Five colours side by side, as high as an arm reaches, and the one that was liked best ringed in chalk."""
    for i, c in enumerate(TRIES):
        a, h = lin(c), 1.55 + .25 * ((i * 7) % 3 - 1); px = x + i * 1.18
        def col(p, a=a, px=px): return a * (1 + .05 * math.sin((p.x - px) * 31))
        def at(u, v, px=px, h=h, i=i): return (px - .5 + u, y, z + (h + .05 * math.sin(u * 9 + i * 2)) * v - (.05 * math.sin(u * 11 + i) + .03 * math.sin(u * 27 + i * 5)) * (1 - v))
        sheet(40, 6, at, col, vmat(.08, .8))
    ring(x + 3 * 1.18, y - .03, z + .85, .98, .035, mat('#fff6e2', .95))


def tins(x, y=2.7):
    """What they came out of."""
    for i, c in enumerate(TRIES): bucket(x + i * .52, y + (i % 2) * .2, 0, '#c9ced2', c)
    for dx, c in ((.3, TRIES[1]), (1.35, TRIES[3])): o = box(x + dx, y - .45, .03, .5, .14, .05, 'wood', .01, rot=18); box(x + dx - .32, y - .55, .03, .2, .2, .05, mat(c, .6), .02, rot=18)


def reel(x, y=2.9, r=1.05, c='#e0843a'):
    """A drum of cable, taller than a child."""
    w = mat('#c2935c', .75, wear=.5); d = mat('#8a5f38', .75, wear=.5)
    for s in (-1, 1):
        cyl(x, y + s * .5, r + .02, r, .12, w, axis='y', bevel=.02); many([(x + k * r * .36, y + s * .5 - .065, r + .02, .03, .01, 2 * math.sqrt(max(0, r * r - (k * r * .36) ** 2)) * .98, 0, 0) for k in (-2, -1, 0, 1, 2)], [d], 0); ring(x, y + s * .5 - .05, r + .02, r * .93, .05, d)
    cyl(x, y, r + .02, r * .72, .9, mat(c, .5, wear=.2, coat=.3), axis='y'); cyl(x, y - .58, r + .02, .2, .05, 'steel_dark', axis='y'); [cyl(x + math.cos(a) * r * .55, y - .57, r + .02 + math.sin(a) * r * .55, .05, .04, 'steel', axis='y') for a in (.5, 1.76, 3.0, 4.27, 5.5)]
    limb([(x + r * .6, y - .1, r * .5), (x + r * 1.1, y - .3, .1), (x + r * 1.7, y - .5, .07), (x + r * 2.2, y - .35, .07)], .055, .055, mat(c, .5, coat=.3))
    [slab([(x + s * r * 1.05, 0), (x + s * r * .55, 0), (x + s * r * .98, .3)][::s], y - .6, .3, 'wood_dark', .02) for s in (-1, 1)]


def piano(x, y=3.1, sheet_on=True):
    """An upright, half under its sheet. Somebody has already tried it."""
    m = mat('#9a4f38', .35, wear=.3, coat=.6); g = 'brass'
    box(x, y + .2, .12, 3.0, .7, 2.35, m, .05); box(x, y - .35, .98, 2.9, .75, .17, m, .04); [box(x + s * 1.35, y - .5, .1, .2, .42, .95, m, .05) for s in (-1, 1)]; box(x, y - .42, 1.15, 2.6, .5, .05, 'white', .01); many([(x - 1.22 + k * .124, y - .34, 1.22, .07, .3, .05, 0, 0) for k in range(20) if k % 7 not in (2, 6)], [mat('ink', .3)], .004)
    box(x, y - .18, 1.32, 2.7, .05, .9, mat('#b2644a', .35, wear=.2, coat=.6), .03); box(x + .5, y - .25, 1.42, .95, .04, .6, 'paper', .01, tilt=2); [pipe([(x + s * .95, y - .2, 1.9), (x + s * .95, y - .5, 1.92), (x + s * .95, y - .5, 2.05)], .025, g, .05) for s in (-1, 1)]; [cyl(x + s * .95, y - .5, 2.04, .05, .28, 'cream') for s in (-1, 1)]
    if sheet_on: sheeted(x - .55, y + .18, 2.3, 1.1, lambda u: 2.62 + .05 * math.cos(u * 9), 1.75, folds=17, seed=9)
    cyl(x + .1, y - 1.35, 0, .05, .5, 'steel_dark'); cyl(x + .1, y - 1.35, 0, .28, .05, 'steel_dark'); cyl(x + .1, y - 1.35, .5, .36, .14, mat('#2f8a80', .8), bevel=.05)


def long_clock(x, y=3.45):
    """As tall as whoever winds it."""
    m = mat('#8a4c2e', .4, wear=.3, coat=.5); box(x, y, 0, 1.05, .7, .55, m, .04); box(x, y + .05, .5, .78, .5, 1.75, m, .03); box(x, y, 2.2, 1.05, .66, .95, m, .05); slab([(x - .62, 3.12), (x + .62, 3.12), (x + .2, 3.5), (x - .2, 3.5)][::-1], y - .33, .66, m, .03); ball(x, y - .1, 3.56, .1, 'brass')
    cyl(x, y - .35, 2.68, .38, .04, glow('#fff0c8', .7, dark='#8a8678'), axis='y'); ring(x, y - .37, 2.68, .39, .035, 'brass'); box(x - .01, y - .4, 2.68, .035, .02, .28, 'ink', 0); o = box(x + .09, y - .4, 2.66, .2, .02, .035, 'ink', 0)
    box(x, y - .21, .7, .5, .03, 1.35, mat('#3a2422', .3, coat=.7), .01); cyl(x, y - .24, 1.35, .018, .7, 'brass'); cyl(x + .04, y - .25, 1.0, .15, .04, 'brass', axis='y')


def rocker(x, y=2.5, s=1.0):
    """A horse on rockers. The mane has been brushed."""
    m = mat('#f0e2c6', .5, wear=.3, coat=.3); r = mat('#c8402f', .4, coat=.4); d = mat('#7a4a30', .9)
    for k in (-.26, .26): pipe([(x + (-1.05 + i * .21) * s, y + k * s, (.07 + .32 * ((i - 5) / 5) ** 2) * s) for i in range(11)], .055 * s, r, .05); [limb([(x + a * s, y + k * s, .17 * s), (x + b * s, y + k * .8 * s, .62 * s), (x + b * .9 * s, y + k * .6 * s, 1.0 * s)], .075 * s, .12 * s, m) for a, b in ((-.62, -.5), (.62, .48))]
    ball(x, y, 1.12 * s, .36 * s, m, sx=1.75, sz=.86); limb([(x + .42 * s, y, 1.2 * s), (x + .68 * s, y, 1.62 * s), (x + .78 * s, y, 1.92 * s)], .26 * s, .17 * s, m); ball(x + .96 * s, y, 1.86 * s, .2 * s, m, sx=1.5, sz=.8); [cyl(x + .74 * s, y + q * s, 2.02 * s, .06 * s, .18 * s, m, r2=.01) for q in (-.09, .09)]; ball(x + .93 * s, y - .16 * s, 1.95 * s, .035 * s, 'ink')
    [ball(x + (.3 + .07 * i) * s, y, (1.38 + .13 * i) * s, .13 * s, d, sx=.9) for i in range(6)]; limb([(x - .58 * s, y, 1.24 * s), (x - .86 * s, y, 1.1 * s), (x - .84 * s, y, .7 * s)], .11 * s, .04 * s, d); cyl(x - .02 * s, y, 1.38 * s, .3 * s, .09 * s, r, bevel=.04); box(x - .02 * s, y - .33 * s, .98 * s, .34 * s, .04, .42 * s, r, .02); pipe([(x + 1.06 * s, y - .17 * s, 1.84 * s), (x + .7 * s, y - .24 * s, 1.56 * s), (x + .2 * s, y - .16 * s, 1.5 * s)], .022 * s, r, .1)


def chairs(x, y=3.1):
    """Stacked for a party that has not been given yet."""
    table(x, y, 2.5, 1.1, 1.05); [box(x + d, y, 1.12, .62, .6, .07, mat(c, .5, wear=.3, coat=.3), .02) and [cyl(x + d + a * .24, y + b * .22, 1.18, .035, .62, mat(c, .5, wear=.3)) for a in (-1, 1) for b in (-1, 1)] and box(x + d, y + .3, .55, .6, .05, .5, mat(c, .5, wear=.3), .02) for d, c in ((-.68, '#57a3a0'), (.02, '#e9b84c'), (.72, '#d8735a'))]


def build(bays, tier):
    hall(bays, tier, 'c')
    if tier == 1:
        swatches(3.7); tins(4.2); rocker(11.3, 2.7, 1.12); crate(13.7, 3.0, 0, .8); lantern_(13.7, 2.95, .82, 190); ladder(15.7, 4.1, 3.7, c='#c9884e')
        reel(22.9); chairs(27.0); crate(29.6, 3.0, 0, .7, m='#c99c62'); lantern_(29.6, 2.9, .72, 190); piano(32.3); long_clock(35.3)
    else:
        c = lin(TRIES[3]).lerp(lin('#e8f0e0'), .35); y = DEPTH - .05; low = lambda x: .12 + 2.0 * step(-x, -6.4, -3.6) + .09 * math.sin(x * 2.3)
        sheet(160, 4, lambda u, v: (3.4 + 11.6 * u, y, 4.3 - (1 - v) * (4.3 - low(3.4 + 11.6 * u))), lambda p: c * (1 + .03 * math.sin(p.x * 9)), vmat(.05, .85)); many([(3.6 + i * .42, y - .03, .62, .06, .05, 1.15, 0, 0) for i in range(12, 28)] + [(11.7, y - .05, 1.22, 6.6, .1, .1, 0, 0), (11.7, y - .05, .12, 6.6, .1, .2, 0, 0)], [mat('#f0e6cc', .6, wear=.2)], .01)
        scaffold(5.0, 2, w=2.9); boards(8.0, 2.85, 4.2, 2, 3, seed=8); [bucket(px, 2.7, z, 'steel', TRIES[3]) for px, z in ((6.4, 1.6), (11.4, 0), (11.9, 0))]; sheeted(13.6, 3.0, 2.2, 1.3, lambda u: 1.5 + .2 * math.cos(u * 2), .1, seed=3); ladder(15.9, 4.1, 3.7, c='#c9884e')
        reel(22.9); blueprint(27.2, 1.75, 3.1, 1.75); plan_table(27.2); piano(31.6, sheet_on=False); long_clock(35.0); crate(29.4, 3.0, 0, .8)
        for x, a, y, z, f in ((6.9, 'tend', 2.75, 1.6, 0), (9.6, 'hammer', 2.75, 1.6, 1), (12.3, 'hammer', .8, 0, 0), (14.6, 'carry', .8, 0, 1), (24.4, 'work', .8, 0, 1), (27.0, 'read', .8, 0, 0), (29.9, 'carry', .8, 0, 0), (33.8, 'tend', .8, 0, 0)): post(x, a, y, z, bool(f))
