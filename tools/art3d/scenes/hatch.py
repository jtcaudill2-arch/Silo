"""
hatch.py - the way in: a low concrete bunker over the head of the stair.

  python hatch.py OUT [draft] [night]
  python hatch.py OUT doors=1,2,3,4 [night] [pics=DIR]     only the door, once for each of its steps

240 world units wide; the ground is 24 up from the bottom of the picture, and the shaft down to
level 1 is cut open under it. The door of each step is the piece of the picture inside DOOR, drawn
again with the round door of the hall in it, and is laid over the whole.
"""
from surface_kit import *
from rooms import airlock as gate

X0, X1, S0, S1 = -12.0, 12.0, -2.4, 9.9
STEP = 0                                    # which door is in it; 0 is the plain one the whole picture was made with
DOOR = (585, 348, 855, 582)                 # left, top, right, bottom in dots of the whole, six to a world unit


def door():
    conc = mat('#b3a894', .85, wear=.9); dark = mat('#5a4f4a', .8, wear=.7); st = mat('#7f8a90', .4, .5, wear=.6)
    paint = mat('#d9702f', .45, wear=.7, coat=.2); y = 1.35
    # the frame: a deep collar with stripes round it
    if STEP:        # open in the middle, for the round one
        for q in (-1, 1): box(q * 1.95, y + .2, 0, .4, .9, 3.75, dark, .12)
        box(0, y + .2, 3.1, 4.3, .9, .65, dark, .12)
    else: box(0, y + .2, 0, 4.3, .9, 3.75, dark, .12)
    n = 9
    for i in range(n):
        box(-1.92 + i * .48, y - .28, 3.28, .245, .06, .34, 'yellow' if i % 2 == 0 else 'ink', .02, tilt=0)
    for s in (-1, 1):
        for i in range(7): box(s * 1.98, y - .28, .1 + i * .46, .26, .06, .235, 'yellow' if i % 2 == 0 else 'ink', .02)
    box(0, y - .3, 0, 3.7, .7, .08, mat('#6f6a66', .7, wear=.6), .03)
    if STEP: return step(y)
    # the leaf
    box(0, y - .22, .06, 3.5, .34, 3.12, paint, .14)
    box(0, y - .42, .26, 3.05, .1, 2.72, mat('#c55f26', .5, wear=.6), .1)
    for z in (.62, 1.58, 2.52): box(0, y - .48, z, 3.2, .14, .26, st, .05)
    for x in (-1.25, 1.25): box(x, y - .47, .3, .24, .13, 2.66, st, .05)
    for z in (.75, 1.71, 2.65):
        for x in (-1.42, -.62, .62, 1.42): cyl(x, y - .57, z, .06, .06, 'brass', axis='y', bevel=.02)
    # the wheel in the middle of it
    cyl(0, y - .55, 1.72, .5, .16, st, axis='y', bevel=.05)
    props.wheel(0, y - .62, 1.72, .56, 'cream')
    for s in (.7, 2.4): cyl(-1.78, y - .42, s, .13, .5, 'steel', bevel=.04)


def step(y, k=.75):
    """The door of the hall seen from the other side of it: the same paint, and by night the lamps inside shining through the old one's cracks."""
    was = set(bpy.context.scene.collection.objects); gate.bulkhead(0, STEP, 'bare', wide=1.86 / k); gate.leaves(0, STEP)
    if STEP == 1: cyl(-.62, 3.42, gate.DOOR_Z + 1.42, .145, .05, glow('#ffc070', 2.6) if NIGHT else 'ink', axis='y')        # there is a lamp behind this window, not a sky
    cyl(0, 4.0, gate.DOOR_Z, gate.DOOR_R + .2, .1, glow('#ffb45a', {1: 5, 2: 3.5}.get(STEP, 1.2)) if NIGHT else 'ink', axis='y', bevel=0)
    objs = [o for o in bpy.context.scene.collection.objects if o not in was]
    e = bpy.data.objects.new('door', None); bpy.context.scene.collection.objects.link(e); e.scale = (k, k, k); e.location = (0, y - .3 - 3.35 * k, .02)
    for o in objs: o.parent = e


def bunker():
    conc = mat('#b5aa97', .88, wear=1.0, scale=.8); lip = mat('#a0957f', .88, wear=1, scale=.9); trim = mat('#776c62', .85, wear=.8)
    # shoulders sloping into the ground, then the house over the stair, then a roof that throws a shadow
    taper(box(0, 3.7, -.05, 13.4, 4.4, 2.55, conc, .22), .55)
    taper(box(0, 3.3, 0, 7.4, 3.6, 3.95, conc, .2), .16)
    box(0, 3.1, 3.9, 8.0, 4.0, .48, lip, .16); box(0, 3.3, 4.36, 6.8, 3.2, .18, trim, .08)
    for s in (-1, 1):
        box(s * 5.0, 3.4, 2.46, 3.6, 3.7, .26, lip, .1)
        # firing slit, hood over it, and a rust streak or two
        box(s * 4.95, 1.62, 1.25, 1.7, .5, .5, 'ink', .05); box(s * 4.95, 1.5, 1.72, 2.0, .55, .15, lip, .05); box(s * 4.95, 1.5, 1.12, 2.0, .5, .13, lip, .05)
        for x in (-.55, 0, .55): cyl(s * 4.95 + x, 1.5, 1.22, .045, .52, 'steel_dark')
        # a lamp each side of the door, on an arm
        pipe([(s * 2.75, 1.5, 3.25), (s * 2.75, .95, 3.45), (s * 2.75, .8, 3.2)], .05, 'steel_dark', bend=.2)
        cyl(s * 2.75, .8, 2.98, .34, .26, mat('teal', .35, coat=.5), r2=.09); ball(s * 2.75, .8, 3.0, .15, glow('#ffd08a', 16))
        if NIGHT: light(s * 2.75, .72, 2.86, 90, '#ffc070', .5)
        # panel joints and bolts
        box(s * 3.0, 1.46, .2, .05, .04, 3.4, trim, 0)
        for z in (.6, 3.4): cyl(s * 3.32, 1.5, z, .07, .08, 'steel_dark', axis='y', bevel=.02)
    if NIGHT:
        for s in (-1, 1): box(s * 4.95, 1.46, 1.3, 1.6, .2, .36, glow('#e08a3a', 1.1), .02); light(s * 4.95, .6, 1.5, 9, '#ffb060', .5)
        light(0, -.4, 3.1, 34, '#ffc880', .8, aim=(0, 1, 1.6))
    door()
    # a plate over the door
    box(0, 1.02, 4.52, 2.9, .16, .78, mat('#7a3f2c', .45, wear=.5), .07); box(0, .95, 4.6, 2.68, .06, .62, mat('cream', .5, wear=.5), .05)
    text('SILO 12', 0, .91, 4.72, .52, mat('#7a3f2c', .5))
    for s in (-1, 1): box(s * 1.1, 1.2, 4.3, .12, .3, .5, 'steel_dark', .03)
    if NIGHT: light(0, .2, 5.6, 16, '#ffd9a0', .6, aim=(0, 1, 4.9))
    # housings for the alarm lamps: the game lights them
    for s in (-1, 1):
        cyl(s * 3.45, 2.0, 4.38, .32, .16, 'steel_dark'); cyl(s * 3.45, 2.0, 4.54, .22, .1, 'brass')
        cyl(s * 3.45, 2.0, 4.62, .17, .22, glow('#a8562a', .3), bevel=.05); dome(s * 3.45, 2.0, 4.84, .17, glow('#a8562a', .3))


def roof_kit():
    st = mat('#8a959b', .4, .5, wear=.6); dk = mat('steel_dark', .5, wear=.5)
    # two vents with cowls on the left shoulder
    for x, h, r in ((-5.6, 1.5, .34), (-4.55, 1.0, .27)):
        cyl(x, 3.6, 2.6, r, h, mat('#7f9a8c', .5, wear=.8)); cyl(x, 3.6, 2.6 + h * .5, r + .05, .1, 'steel_dark'); cyl(x, 3.6, 2.6 + h - .02, r * 1.7, .3, mat('#6c877a', .5, wear=.8), r2=r * .5)
    # solar panel and a tank on the right one
    p = box(1.6, 3.6, 4.7, 1.9, .1, 1.1, mat('#2f4668', .2, .2, coat=.6), .03); p.rotation_euler.x = math.radians(-32)
    for i in range(3): q = box(1.6 - .63 + i * .63, 3.53, 4.73, .04, .1, 1.05, 'steel', 0); q.rotation_euler.x = math.radians(-32)
    # loudhailer
    cyl(-1.5, 3.0, 4.5, .05, .9, dk); cyl(-1.75, 2.8, 5.4, .16, .6, mat('#c8553d', .4, wear=.4), axis='x', r2=.34); cyl(-2.1, 2.8, 5.4, .3, .04, 'ink', axis='x')
    # the mast, its wires, a dish and three rods
    mx, my = 5.5, 3.6
    lattice(mx, my, 2.65, 5.7, .95, .22, mat('#b5502b', .5, wear=.7), 9, .035); cyl(mx, my, 8.3, .035, .85, 'steel')
    for z, w in ((7.0, 1.5), (7.6, 1.05), (8.1, .7)): pipe([(mx - w / 2, my, z), (mx + w / 2, my, z)], .03, 'steel')
    d = dome(mx - .52, my - .25, 5.5, .62, mat('#e6dccb', .4, wear=.4), .42); d.rotation_euler = (math.radians(80), 0, math.radians(-38)); cyl(mx - .8, my - .75, 5.55, .04, .1, 'red')
    for a, b in ((mx + 5.2, 3), (mx - 4.2, 5.2)): pipe([(mx, my, 7.2), (a, b, 0 if a > 0 and b == 3 else 4.4)], .016, 'steel_dark')


def clutter():
    bagwall([(-9.4, .75), (-7.6, .55), (-4.4, .55)], 4, 1.0, 5); bagwall([(4.5, .5), (7.4, .55), (9.0, .85)], 3, 1.0, 9)
    props.barrel(-10.4, 1.8, 0, .46, 1.25, 'rust'); props.barrel(-9.5, 2.5, 0, .46, 1.25, 'teal'); o = props.barrel(10.3, 1.4, 0, .42, 1.15, 'amber')
    props.crate(8.4, 2.3, 0, 1.05, 'wood', 8); props.crate(8.2, 2.4, 1.05, .75, 'olive', -12); props.crate(9.55, 2.7, 0, .85, 'wood', -16)
    # a striped post to stop a truck, and a board telling you to go away
    for x in (-3.55, 3.55):
        cyl(x, .4, 0, .15, 1.0, 'yellow'); cyl(x, .4, .3, .155, .22, 'ink', bevel=.01); cyl(x, .4, .72, .155, .16, 'ink', bevel=.01)
    box(-11.2, 1.1, 0, .1, .1, 2.0, 'wood_dark', .02); b = box(-11.2, 1.0, 1.35, 1.15, .08, .8, mat('yellow', .6, wear=.8), .04); b.rotation_euler.y = math.radians(-5)
    slab([(-11.5, 1.5), (-10.9, 1.5), (-11.2, 2.02)], .93, .03, 'ink', .01); box(-11.2, .9, 1.68, .06, .03, .2, 'yellow', .01); cyl(-11.2, .9, 1.59, .035, .03, 'yellow', axis='y', bevel=0)


def ground():
    rnd = random.Random(4)
    pad = mat('#94897b', .9, wear=1, scale=.7); taper(box(0, 2.6, -.3, 15.6, 5.2, .36, pad, .05), 0)
    seam = mat('#5b504a', .95)
    for x in (-5.2, -1.95, 1.95, 5.2): box(x, 2.6, .05, .06, 5.1, .014, seam, 0)
    box(0, 1.05, .05, 15.5, .05, .014, seam, 0)
    catcher(-14, 14, 0, 9)
    for x, y in ((-7.95, .4), (-7.6, 1.5), (7.9, .3), (8.0, 1.7), (-6.6, .15), (6.3, .12), (11.2, .7), (-9.9, .4), (-11.6, .5), (10.9, 2.6)): tuft(x, y, 0, rnd.uniform(.6, 1.05), rnd)
    for _ in range(16): stone(rnd.uniform(-11.6, 11.6), rnd.uniform(.12, .5), .03, rnd.uniform(.06, .16), rnd=rnd)


def shaft():
    """The head of the stair, cut open like the rooms under it."""
    wall = mat('#8a7f70', .85, wear=.9); back = mat('#6f655b', .85, wear=.8); tread = mat('#c98a3a', .5, wear=.6); rim = mat('#8f9aa3', .35, .4)
    for s in (-1, 1): box(s * 1.62, .86, -2.7, .55, 1.6, 2.42, wall, .05)
    box(0, 1.7, -2.7, 3.2, .3, 2.7, back, 0); box(0, .85, -.75, 3.3, 1.6, .5, mat('#7d7264', .85, wear=.9), .05)
    cyl(0, .9, -2.8, .13, 2.6, mat('#aab4ba', .3, .5), bevel=0)
    for i in range(10):
        a = 2 * math.pi * i / 16 - math.pi / 2; o = box(0, .9, -2.75 + i * .29, .98, .36, .07, tread, .02)
        for v in o.data.vertices: v.co.x += .5; v.co.y *= .55 + v.co.x * .55
        o.rotation_euler.z = a
    pts = [(math.cos(2 * math.pi * i / 48 - math.pi / 2) * .98, .9 + math.sin(2 * math.pi * i / 48 - math.pi / 2) * .8, -2.0 + 4.6 * i / 48) for i in range(17)]
    pipe(pts, .035, mat('#d9702f', .4), bend=.01)
    ball(.9, 1.45, -.75, .12, glow('#ffc067', 10)); light(.7, .8, -.8, 14, '#ffbe70', .2, 'POINT'); light(0, .1, -1.0, 6, '#ffbe70', .4, 'POINT')


def build():
    kit.reset(); random.seed(7)
    ground(); bunker(); roof_kit(); clutter(); shaft()
    if NIGHT: world('#31477a', .20); sun(.32, '#8fb0ea', (46, 0, -30), .4); return .35
    for node, v in GLOWS: node.inputs['Emission Strength'].default_value = v * .12
    world('#cfe0f2', .75); sun(4.4, '#ffe6bd', (50, 0, -38), .2); return -.08


def soft_edge(png, k=5):
    """So that the piece does not show a seam in the whole."""
    from PIL import Image; import numpy as np
    im = np.array(Image.open(png).convert('RGBA')).astype('f4'); h, w = im.shape[:2]; x, y = (np.minimum(np.arange(n), n - 1 - np.arange(n)) + .5 for n in (w, h)); im[..., 3] = 255 * np.clip(x / k, 0, 1)[None, :] * np.clip(y / k, 0, 1)[:, None]; Image.fromarray(im.astype('u1')).save(png)


if __name__ == '__main__':
    out, draft, kw = args(); NIGHT = 'night' in sys.argv
    if NIGHT: out = os.path.dirname(out) if os.path.basename(out) == 'night' else out
    px = 30 if draft else 60; n = int(kw.get('samples', 10 if draft else 48))
    if 'doors' in kw:
        W, H_ = (X1 - X0) * 60, (S1 - S0) * 60
        for STEP in [int(q) for q in kw['doors'].split(',')]:
            name = f'hatch_door_{STEP}' + ('_night' if NIGHT else ''); ex = build()
            shoot(f'{out}/{name}.png', X0, X1, S0, S1, 60, n, exposure=ex, cut=(DOOR[0] / W, DOOR[1] / H_, DOOR[2] / W, DOOR[3] / H_)); soft_edge(f'{out}/{name}.png')
            if 'pics' in kw: webp(f'{out}/{name}.png', f'{kw["pics"]}/{name}.webp')
    else:
        ex = build(); name = 'hatch_night' if NIGHT else 'hatch'
        shoot(f'{out}/{name}.png', X0, X1, S0, S1, px, n, exposure=ex)
        if not draft: webp(f'{out}/{name}.png', f'{out}/{name}.webp')
