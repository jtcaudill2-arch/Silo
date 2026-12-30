"""
defences.py - what the player puts on the rings at the Gate: a turret, a trap, sandbags, a watch post.

  python defences.py OUT [draft] [what=turret,trap,bags,watch] [pics=DIR]

One picture each, seen from a little above, with the shadow it throws on the floor. They stand small
in the hall and large in a fight, so there are twelve dots to a world unit. All of them face left.
The floor under the middle of a thing is FOOT up from the bottom of its picture. The turret comes
whole, and once more in two halves that fit over each other, so that its head can turn on HEAD.
"""
from surface_kit import *
from battle_stage import bag, limb

FOOT = .16                                  # in units of ten, like everything here
SIZE = dict(turret=(3.0, 2.6), trap=(4.0, 1.0), bags=(4.0, 1.6), watch=(2.4, 3.4))
HEAD = (0, 1.34)                            # the pin the turret's head turns on: across from the middle, up from the floor
LOOK = math.radians(9)


def turret_base():
    dk = mat('#3b4a56', .42, .3, wear=.3); br = mat('brass', .25, .65); yl = mat('yellow', .4, wear=.2, coat=.3)
    for fx, fy in ((-.98, -.42), (.94, -.5), (.12, .8)):
        a, b = Vector((fx * .12, fy * .12, 1.06)), Vector((fx, fy, .1)); at = lambda t: tuple(a.lerp(b, t))
        limb([at(0), at(.62)], .115, .1, dk); limb([at(.55), at(1)], .07, .065, mat('chrome', .18, .8)); limb([at(.5), at(.62)], .135, .135, yl)
        cyl(fx, fy, 0, .19, .1, mat('rubber', .8), bevel=.04)
    cyl(0, 0, .82, .3, .26, dk, bevel=.06); cyl(0, 0, 1.06, .22, .14, br, bevel=.04); cyl(0, 0, .5, .05, .4, br)


def turret_head():
    """A round-shouldered box with one bright eye, a short fat barrel and a drum of belt behind."""
    tl = mat('#2f9b8f', .36, wear=.2, coat=.4); hi = mat('#54b8aa', .36, wear=.15, coat=.4); dk = mat('#3b4a56', .42, .3, wear=.3); br = mat('brass', .25, .65); cr = mat('cream', .4, wear=.2, coat=.3); z = HEAD[1] + .3
    cyl(0, 0, HEAD[1] - .15, .3, .16, dk, bevel=.05)
    box(.1, 0, z - .34, 1.12, .8, .7, tl, .2, seg=5); box(.1, 0, z + .3, .8, .56, .13, hi, .06); box(.5, -.41, z - .22, .1, .05, .46, cr, .02); box(.34, -.41, z - .22, .1, .05, .46, cr, .02)
    # the barrel: a sleeve with rings, and a brass mouth
    cyl(-.5, 0, z - .02, .25, .2, dk, axis='x', bevel=.05); cyl(-.84, 0, z - .02, .15, .66, mat('#5d6d78', .3, .5), axis='x', bevel=.03); [cyl(-.72 - k * .15, 0, z - .02, .185, .06, dk, axis='x', bevel=.02) for k in range(3)]
    cyl(-1.2, 0, z - .02, .2, .17, br, axis='x', bevel=.05); cyl(-1.29, 0, z - .02, .11, .02, 'ink', axis='x', bevel=0)
    # the eye, with a lid over it
    ex, ez = -.17, z + .06; cyl(ex, -.41, ez, .235, .1, dk, axis='y', bevel=.04); cyl(ex, -.47, ez, .175, .05, glow('#ffc65a', 2.6), axis='y', bevel=.02); ball(ex - .05, -.5, ez + .06, .05, glow('#ffffff', 3), sy=.3)
    lid = math.asin(.1 / .27); slab([(ex + math.cos(a) * .27, ez + math.sin(a) * .27) for a in [lid + (math.pi - 2 * lid) * k / 14 for k in range(15)]], -.55, .16, hi, .03)
    # belt drum at the back, handle and a little aerial on top
    cyl(.78, -.04, z - .06, .36, .5, dk, axis='y', bevel=.07); cyl(.78, -.31, z - .06, .25, .06, br, axis='y', bevel=.02); cyl(.78, -.35, z - .06, .09, .05, dk, axis='y', bevel=.02)
    pipe([(-.1, 0, z + .4), (-.1, 0, z + .56), (.3, 0, z + .56), (.3, 0, z + .4)], .035, dk, .08); pipe([(.46, .1, z + .36), (.51, .1, z + .67)], .014, 'chrome'); ball(.51, .1, z + .69, .045, mat('red', .3, coat=.4))


def turret():
    turret_base(); turret_head()


def spring(x, y, z0, z1, r=.13, turns=4, t=.034, m=None):
    n = turns * 14; pipe([(x + math.cos(i * math.tau / 14) * r, y + math.sin(i * math.tau / 14) * r, z0 + (z1 - z0) * i / n) for i in range(n + 1)], t, m or mat('#e8edf0', .15, .75), bend=.005)


def trap():
    """Whoever steps on it is sent back where they came from."""
    dk = mat('#3b4a56', .45, .3, wear=.4); st = mat('#a9b6be', .32, .4, wear=.35); yl = mat('yellow', .42, wear=.25, coat=.2); br = mat('brass', .25, .6)
    box(0, 0, 0, 3.5, 1.5, .1, dk, .04)
    for x in (-1.35, -.45, .45, 1.35): spring(x, -.42, .1, .44, .15); spring(x, .42, .1, .44, .15)
    box(0, 0, .43, 3.3, 1.36, .13, st, .05); box(0, -.66, .4, 3.36, .1, .2, yl, .03)
    n = 11; w = 3.3 / n
    for i in range(n): slab([(-1.65 + i * w, .42), (-1.65 + (i + .5) * w, .42), (-1.65 + (i + 1) * w, .58), (-1.65 + (i + .5) * w, .58)], -.725, .02, 'ink', 0)
    for x in (-.95, 0, .95): cyl(x, 0, .56, .34, .03, dk, bevel=.01); cyl(x, 0, .585, .24, .02, yl, bevel=.005); cyl(x, 0, .6, .13, .02, dk, bevel=.005)
    for s in (-1, 1):       # a post at each end, with its lamp
        box(s * 1.76, -.42, 0, .22, .3, .5, dk, .05); cyl(s * 1.76, -.42, .5, .11, .05, br); dome(s * 1.76, -.42, .55, .1, glow('#ff4a24', 1.5), 1.25)


def bags():
    """Four rows, laid by somebody with a string and a level."""
    ms = [mat(c, .95, wear=.9) for c in ('#b8935a', '#a37d48', '#c9a76c')]; rnd = random.Random(4); w = .72
    for r in range(4):
        n = 5 if r % 2 == 0 else 4
        for i in range(n):
            x = (i - (n - 1) / 2) * w; bag(x, abs(x) * .07 + rnd.uniform(-.02, .02), r * .295, w * 1.02, ms[(i * 2 + r) % 3], rnd.uniform(-3, 3), rnd.random() * 9)
        if r % 2:           # short ones at the ends, so that it stands straight
            for s in (-1, 1): bag(s * 1.6, .11, r * .295, .5, ms[(r + s) % 3], 0, r + s)


def watch():
    """Two steps up, a lamp, a bell, and a glass to look through."""
    wd = mat('#a8703f', .65, wear=.5); wk = mat('#7a4c2a', .7, wear=.5); tl = mat('#2f7f78', .42, wear=.3, coat=.3); br = mat('brass', .2, .75, coat=.4); dk = mat('#3b4a56', .42, .3, wear=.3); T = .78
    # the stand: four feet, a floor of planks, a step, a rail
    for x in (-.72, .72):
        for y in (-.42, .42): box(x, y, 0, .15, .15, T, wk, .03)
    for y in (-.45, .45): pipe([(-.7, y, .12), (.7, y, T - .1)], .045, wk); pipe([(.7, y, .12), (-.7, y, T - .1)], .045, wk)
    for i in range(5): box(-.68 + i * .34, 0, T, .32, 1.14, .1, wd, .025)
    box(0, -.6, T - .1, 1.76, .06, .16, mat('yellow', .45, wear=.3), .02); [slab([(-.8 + i * .32, T - .09), (-.64 + i * .32, T - .09), (-.54 + i * .32, T + .05), (-.7 + i * .32, T + .05)], -.645, .02, 'ink', 0) for i in range(5)]
    for x in (-.78, .78): box(x, .46, T + .08, .1, .1, .82, tl, .03)
    box(0, .46, T + .8, 1.72, .1, .1, tl, .03); box(0, .46, T + .44, 1.62, .06, .07, tl, .02)
    for k in range(3): box(.98, -.2 + k * 0, .16 + k * .24, .34 - k * .04, .5, .06, wd, .02)
    [pipe([(1.12, y, 0), (.84, y, T)], .04, wk) for y in (-.44, .04)]
    # the glass, on its own small post
    cyl(-.3, -.12, T + .1, .045, .62, dk); g = cyl(-.36, -.12, T + .84, .1, .62, br, axis='x', bevel=.03); g.rotation_euler.y += math.radians(8); q = cyl(-.72, -.12, T + .89, .13, .12, dk, axis='x', bevel=.03); q.rotation_euler.y += math.radians(8)
    # the pole, the lamp looking left, the bell to the right
    px, py, top = .22, .3, 3.12; cyl(px, py, T, .065, top - T, dk, r2=.05); ball(px, py, top, .09, br)
    pipe([(px, py, top - .3), (px - .42, py - .1, top - .22), (px - .5, py - .1, top - .34)], .035, dk, .1); cyl(px - .5, py - .1, top - .62, .27, .27, tl, r2=.09, bevel=.03); ball(px - .5, py - .1, top - .62, .15, glow('#ffd27a', 9)); light(px - .5, py - .5, top - .8, 7, '#ffcf80', .3, 'POINT')
    pipe([(px, py, top - .42), (px + .52, py - .1, top - .42)], .035, dk); pipe([(px, py, top - .8), (px + .34, py - .06, top - .42)], .025, dk)
    bx, bz = px + .46, top - .92; cyl(bx, py - .1, bz + .12, .19, .24, br, r2=.13, bevel=.02); cyl(bx, py - .1, bz, .28, .14, br, r2=.19, bevel=.02); dome(bx, py - .1, bz + .34, .135, br, .8); cyl(bx, py - .1, bz + .42, .03, .1, dk); ball(bx, py - .1, bz - .02, .065, dk); pipe([(bx, py - .1, bz - .04), (bx + .03, py - .12, bz - .5)], .014, 'cream')


def frame_of(what):
    w, h = SIZE['turret' if what.startswith('turret') else what]; return -w / 2, w / 2, -FOOT, h - FOOT


def edge(png, k=26):
    """The shadow runs out before the picture does."""
    from PIL import Image; import numpy as np
    im = np.array(Image.open(png).convert('RGBA')).astype('f4'); h, w = im.shape[:2]; x = np.minimum(np.arange(w), w - 1 - np.arange(w)); y = h - 1 - np.arange(h)
    f = np.clip(x / k, 0, 1)[None, :] * np.clip(y / (k * .4), 0, 1)[:, None]; solid = im[..., 3] > 235; im[..., 3] = np.where(solid, im[..., 3], im[..., 3] * f); Image.fromarray(im.astype('u1')).save(png)


if __name__ == '__main__':
    out, draft, kw = args(); px = 60 if draft else 120
    for what in kw.get('what', 'turret,turret_base,turret_head,trap,bags,watch').split(','):
        kit.reset(); globals()[what]()
        if what != 'turret_head': catcher(-6, 6, -6, 8)
        world('#efe6e0', .62); sun(3.1, '#ffe9c8', (34, 0, -40), .5); light(-3, -5, 4, 160, '#fff0dc', 3, aim=(0, 0, 1)); light(3.5, 2.5, 3, 60, '#9fc8f0', 2, aim=(0, 0, 1))
        shoot(f'{out}/{what}.png', *frame_of(what), px, int(kw.get('samples', 12 if draft else 48)), tilt=LOOK, exposure=.05); edge(f'{out}/{what}.png', 13 if draft else 26)
        if 'pics' in kw: webp(f'{out}/{what}.png', f'{kw["pics"]}/{what}.webp', 84)
