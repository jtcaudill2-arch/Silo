"""
battle_places.py - the seven places a fight can happen, and what lies in front.

  python battle_places.py near[,mid,...] [out=DIR] [samples=12] [scale=.5]
  python battle_places.py all pics=../../../assets/pics     full size, finished, as webp

For the Gate there is more: airlock is the hall with the way out open, door_1 to door_4 the shut door
of each step to lay over the hole, door_shade the light that is missing while it is shut (measured
against airlock, so draw that first), front_hall what lies in front when there are no sandbags.
"""
import time

from battle_stage import *
from props import potplant
import battle_stage as B
from rooms import airlock as gate


def near():
    """A suburb under ash: a street, what is left of its houses, the city beyond."""
    B.SKY = dict(ramp=[(0, '#c98d62'), (.18, '#e3ad78'), (.42, '#f8dcab')], glow=(.58, .35, .95, '#fff3cf', .95), clouds=dict(color='#a8705a', lo=.47, hi=.66, k=.6, sx=.9, sy=3.4, scale=1.7, seed=3))
    ash = earth('#a8957c', '#c4b093', '#d6c6a8', scale=.3); road = earth('#5f5552', '#6f645e', '#8a7b6c', scale=.22, bump=.35)
    ground(ash, 37.4, 150, 120, amp=1.0, freq=.07, z=.05, flat=(37.4, 50)); ground(road, 8, 38, 45, amp=.1, freq=.2, flat=(8, 38))
    # kerb, pavement and the worn middle line
    kerb = mat('#b9ab96', .9, wear=1.0)
    rnd = random.Random(4)
    for i in range(-14, 15):
        if rnd.random() < .06: continue
        o = box(i * 2.3, 38, -.05, 2.2, .5, .34, kerb, .05); o.rotation_euler = (rnd.uniform(-.03, .03), rnd.uniform(-.03, .03), rnd.uniform(-.02, .02))
        o = box(i * 2.3 + .4, 39.4, -.04, 2.2, 2.1, .22, mat('#a4978a', .9, wear=1.0), .04); o.rotation_euler = (rnd.uniform(-.02, .02), rnd.uniform(-.02, .02), 0)
    line = mat('#d9c9a0', .9, wear=1.0)
    for i in range(-6, 7): box(i * 4.1 + 1, 27.4, .0, 2.0, .3, .025, line, .01)
    crack = mat('#3c3438', .95)
    for i in range(16):
        x, y = rnd.uniform(-15, 15), rnd.uniform(19.5, 36); a = rnd.uniform(-.5, .5) + (0 if i % 2 else 3.1)
        pts = [(x, y, .015)]
        for k in range(4): x += math.cos(a) * rnd.uniform(.4, 1.0); y += math.sin(a) * rnd.uniform(.4, 1.2); a += rnd.uniform(-.8, .8); pts.append((x, y, .015))
        limb(pts, .035, .012, crack, res=1)
    # drifts of ash over the road
    for x, y, w, d in ((-13, 36.6, 5, 1.3), (12.5, 36.9, 6, 1.1), (2, 37.2, 4, .7), (-12, 21, 3.2, .9), (13, 23, 3.4, 1.0)): ball(x, y, -.12, 1, ash, sx=w, sy=d, sz=.38)
    # houses, the middle left open to the far city
    place(group(house, 8, 6.5, 3.5, '#c98f62', '#6d4a48', seed=3, ruin=.34, door=0, floors=2), -15.6, 45, 0, 9)
    place(group(house, 7.6, 6, 3.6, '#9db0a0', '#8a4a3a', seed=8, ruin=.62, door=-.2), 14.6, 44, 0, -11)
    place(group(house, 7.5, 6, 3.4, '#d3bd8c', '#5b5563', seed=5, ruin=.75, door=.3), -7.0, 62, 0, 14)
    place(group(house, 8, 6, 3.4, '#b98a78', '#5f4a40', seed=14, ruin=.3, door=.2, floors=2), 27, 56, 0, -16)
    place(group(house, 7, 6, 3.4, '#c9b8a0', '#7a4a3a', seed=21, ruin=.5), 13.5, 70, 0, -10)
    place(group(house, 7, 6, 3.4, '#a89a90', '#6d4a48', seed=23, ruin=.4), -21, 72, 0, 10)
    white = mat('#e6d8bc', .85, wear=1.0)
    fence(-12.6, -7.2, 42.4, white, 2); fence(8.4, 12.4, 41.8, white, 6)
    rubble(18.8, 42.6, 3, 34, ('brick', '#9db0a0', 'wood_dark', 'concrete_warm'), 3, h=1.1); rubble(-3.8, 59, 2.6, 24, ('wood', '#d3bd8c', 'brick'), 4, h=1.0)
    bark = mat('#4e3a3c', .95, wear=.8)
    tree(-10.8, 43.8, 9.5, bark, 5, lean=.08); tree(10.6, 47, 8, bark, 9, lean=-.1); tree(24, 47, 9, bark, 12)
    street_lamp(-6.4, 40.2, 7.2, 1, lean=6); street_lamp(7.2, 39.8, 7.2, -1, lean=-3)
    pole(-24, 62, 10, lean=-5); pole(3.6, 78, 10, lean=5); pole(9, 110, 10, lean=-3); cable((-24, 62, 9.2), (3.6, 78, 9.2), 1.4); cable((3.6, 78, 9.2), (9, 110, 9.2), 1.4)
    car(-11.2, 35.4, 12, '#4f8f8a', seed=2, tyres=(0, 1, 1, 1), tilt=2)
    car(12.2, 35.2, 194, '#b5502b', seed=6, tyres=(1, 1, 0, 1), van=True)
    # letterbox and a tricycle nobody came back for
    red = mat('#c0503a', .5, wear=.8); cyl(8.9, 40.2, 0, .07, 1.1, 'wood_dark'); box(8.9, 40.2, 1.05, .42, .8, .4, red, .12); box(9.16, 40.1, 1.3, .05, .1, .5, 'amber', .02)
    ring(-8.2, 39.4, .5, .3, .05, 'rubber'); ring(-8.9, 39.6, .36, .18, .045, 'rubber'); pipe([(-8.2, 39.4, .5), (-8.35, 39.4, 1.0), (-8.9, 39.5, .5)], .05, red); pipe([(-8.35, 39.15, 1.1), (-8.35, 39.7, 1.1)], .04, 'chrome')
    # the city
    rnd = random.Random(9)
    for x, w, h, b in ((-46, 9, 20, .3), (-34, 7, 27, .5), (-25, 9, 17, .5), (-9, 7, 14, .5), (-1, 9, 24, .55), (9, 6, 32, .35), (17, 9, 19, .6), (31, 8, 26, .4), (42, 11, 18, .4), (54, 8, 24, .5)):
        tower(x * 1.75, 150 + rnd.uniform(-14, 22), w * 1.7, 9, h * 1.05, rnd.choice(['#7d6a72', '#8a6d68', '#6d6070']), seed=round(x + 60), win='#4a3a48', broken=b)
    for i in range(26): ball(rnd.uniform(-60, 60), rnd.uniform(100, 120), -.6, rnd.uniform(2.2, 5), mat('#8d7768', .95), sy=.6, sz=.42)
    scatter(mat('#8d7f74', .95, wear=.6), 46, seed=3); g = mat('#a8874e', .9)
    for x, y in ((-9.4, 40.9), (-15.8, 41.2), (11.8, 40.7), (6.1, 41), (-3.4, 41.3), (1.8, 41.6), (18.6, 40.8), (-12.4, 37.7), (9.7, 37.6)): tuft(x, y, g, .75)
    sun(54, 56, 4.6, '#ffdca4', .08); sun(58, -130, 1.3, '#ffb277', .3)
    rubble(-16.8, 38.8, 2.0, 18, ('brick', 'concrete_warm', 'wood_dark'), 12, h=.7); rubble(18.4, 38.4, 2.2, 20, ('brick', 'concrete_warm', 'wood_dark'), 13, h=.8); tyre(-17.2, 34.8); tyre(11.0, 35.8); tyre(11.2, 35.9, .36)
    return dict(ambient=('#c3a9b4', .55), air=(46, 200, .8, .9))


def bus(paint='#d9a441', seed=0):
    """A long coach, facing right, built round its own feet."""
    b = mat(paint, .5, wear=1.0, coat=.2); dark = mat('#241d24', .3); trim = mat('#efe2c4', .5, wear=.9); chrome = mat('#b9b6ae', .35, .5, wear=.6); rnd = random.Random(seed)
    slab([(-5.4, .6), (-5.5, 3.3), (-5.2, 3.75), (4.9, 3.75), (5.35, 3.2), (5.5, .6)], -1.25, 2.5, b, .22)
    box(0, 0, 1.28, 10.9, 2.56, .26, trim, .04); box(-.2, 0, 3.72, 9, 2.0, .16, trim, .06)
    for i in range(6):
        if i == 4 and seed: box(-4.4 + i * 1.5, -1.24, 1.9, 1.2, .1, 1.15, mat('wood', .9, wear=1), .02); continue
        box(-4.4 + i * 1.5, -1.26, 1.9, 1.24, .1, 1.15, dark, .1)
    box(4.6, -1.27, .8, .95, .08, 2.25, dark, .06); slab([(5.0, 1.9), (4.95, 3.05), (5.3, 3.05), (5.47, 1.9)], -1.05, 2.1, dark, .05)
    for wx in (-3.6, 3.1): cyl(wx, -1.12, .58, .58, .4, mat('#2b2830', .9), axis='y', bevel=.1); cyl(wx, -1.34, .58, .28, .08, chrome, axis='y'); ring(wx, -1.24, .62, .66, .1, mat(mixc(paint, '#1d1a22', .45), .6))
    for s in (-1, 1): cyl(5.5, s * .85, 1.05, .2, .12, trim, axis='x')
    box(5.5, 0, .55, .25, 2.5, .3, chrome, .08)
    for _ in range(7): ball(rnd.uniform(-5, 5), -1.25, rnd.uniform(.7, 1.6), rnd.uniform(.15, .4), mat('#8a4a2c', .9, wear=.8), sy=.1, sz=.6)


def lorry(cab='#3f7f86', box_='#d8c7a4', seed=0):
    """A box lorry facing left."""
    c = mat(cab, .45, wear=1.0, coat=.2); dark = mat('#241d24', .3); st = mat('#4b454e', .6, wear=.6); bx = mat(box_, .7, wear=1.0)
    slab([(-5.2, .7), (-5.25, 1.9), (-4.75, 2.1), (-4.35, 3.4), (-2.9, 3.5), (-2.9, .7)], -1.2, 2.4, c, .2); slab([(-4.65, 2.1), (-4.28, 3.15), (-3.3, 3.15), (-3.3, 2.1)], -1.26, 2.52, dark, .05)
    box(1.2, 0, .75, 8.2, 2.0, .3, st, .05); box(1.4, 0, 1.1, 7.6, 2.6, 3.3, bx, .1)
    for i in range(8): box(-2.0 + i * .97, -1.32, 1.2, .1, .06, 3.1, mat(mixc(box_, '#3a2a30', .25), .7, wear=1), .02)
    box(1.4, -1.33, 2.2, 7.5, .05, .55, mat('#b5502b', .7, wear=1), 0)
    for wx in (-4.0, 2.2, 3.7): cyl(wx, -1.05, .55, .55, .42, mat('#2b2830', .9), axis='y', bevel=.1); cyl(wx, -1.28, .55, .26, .08, mat('#b9b6ae', .35, .5), axis='y')
    box(-5.25, 0, .55, .25, 2.3, .4, mat('#b9b6ae', .35, .5, wear=.6), .08)
    for s in (-1, 1): cyl(-5.25, s * .8, 1.3, .2, .12, mat('#efe2c4', .3), axis='x')


def mid():
    """A highway in the evening, and everybody who did not get out by it."""
    B.SKY = dict(ramp=[(0, '#3f6c86'), (.16, '#7fa3a0'), (.30, '#f0c98a'), (.42, '#ffdf9e')], glow=(.44, .40, .85, '#fff0b8', .95), clouds=dict(color='#e88f5c', lo=.46, hi=.64, k=.85, sx=.8, sy=4.2, scale=1.5, seed=8))
    dust = earth('#b98656', '#cf9f68', '#a8744c', scale=.16); deck = earth('#6d6468', '#7d7272', '#8f8078', scale=.18, bump=.3, stretch=(1, .35, 1))
    ground(dust, 30, 260, 170, amp=5, freq=.035, z=-3.2); ground(deck, 8, 46, 40, amp=.06, freq=.2, flat=(8, 46)); box(0, 150, -.42, 33, 212, .4, deck, 0)
    conc = mat('#c0ad92', .9, wear=1.0); rnd = random.Random(2)
    # rails and lines, running away to the point
    for s in (-1, 1):
        for i in range(24):
            y = 38 + i * 6
            if (s, i) in ((1, 2), (-1, 5), (1, 6)): continue
            o = barrier(s * 16.2, y, 90, 5.7, '#c0ad92')
        box(s * 13.7, 140, .0, .24, 210, .02, mat('#e6d3a4', .9, wear=1), 0)
    for i in range(24): box(-4.6, 30 + i * 7.5, .0, .26, 3.4, .02, mat('#e6d3a4', .9, wear=1), 0); box(4.6, 30 + i * 7.5, .0, .26, 3.4, .02, mat('#e6d3a4', .9, wear=1), 0)
    dark = mat('#4a4048', .95)
    for y in (24.5, 33.4, 47): box(0, y, .0, 60, .16, .02, dark, 0)
    for i in range(12):
        x, y = rnd.uniform(-14, 14), rnd.uniform(19.5, 37); a = rnd.uniform(0, 6); pts = [(x, y, .02)]
        for k in range(4): x += math.cos(a) * .9; y += math.sin(a) * 1.0; a += rnd.uniform(-.8, .8); pts.append((x, y, .02))
        limb(pts, .04, .012, dark, res=1)
    # wrecks
    place(group(bus, '#d9a441', 1), -12.6, 41.5, 0, 9, 1.05); place(group(lorry), 12.6, 42.5, 0, 13, 1.05)
    car(-6.6, 53, 70, '#a8483f', 3, tyres=(1, 0, 1, 1)); car(7.4, 58, 250, '#5f7d92', 4); car(-9.5, 68, 95, '#d8c7a4', 5); car(2.2, 76, 80, '#7c8246', 8, van=True); car(9.8, 82, 262, '#c8703a', 9); car(-4.8, 92, 88, '#4f7a86', 10); car(4.4, 104, 92, '#8a5a6c', 12); car(-9.6, 112, 92, '#c8a05a', 13)
    place([], 0, 0)
    drum(-18.3, 35.0, 0, '#c8402f', rot=10); drum(17.6, 35.4, 0, '#d9a441'); drum(16.4, 34.2, 0, '#4f8f8a', lying=1, rot=35); tyre(-15.4, 34.2); tyre(-15.2, 34.3, .36); tyre(12.9, 36.6)
    # signs over the road: arrows only, nothing left to read
    st = mat('#6a6f78', .5, .3, wear=.6)
    for s in (-1, 1): cyl(s * 17.2, 84, -1, .5, 17, st, bevel=0)
    pipe([(-17.2, 84, 15.5), (17.2, 84, 15.5)], .3, st); pipe([(-17.2, 84, 13), (17.2, 84, 13)], .3, st)
    for i in range(12): pipe([(-17.2 + i * 2.87, 84, 13), (-17.2 + (i + 1) * 2.87, 84, 15.5)], .13, st)
    for x, w, t, c in ((-8.4, 11, 0, '#3f7f6a'), (8.8, 10, -9, '#3f7f6a')):
        def sign():
            box(0, 0, 0, w, .3, 5.2, mat(c, .6, wear=1.0), .25); box(0, -.12, .28, w - .7, .2, 4.65, mat('#e6d9b8', .7, wear=1), .2); box(0, -.2, .45, w - 1.0, .2, 4.3, mat(c, .6, wear=1.0), .18)
            pale = mat('#efe2c4', .7, wear=.8)
            box(-w * .12, -.32, 3.3, w * .5, .1, .5, pale, .05); box(-w * .2, -.32, 2.3, w * .34, .1, .5, pale, .05)
            slab([(w * .3 - .3, 1.0), (w * .3 - .3, 2.6), (w * .3 - .9, 2.6), (w * .3, 3.8), (w * .3 + .9, 2.6), (w * .3 + .3, 2.6), (w * .3 + .3, 1.0)], -.36, .14, pale, .05)
        place(group(sign), x, 83.4, 11.0, 0, 1, 0).rotation_euler.y = math.radians(t)
    # a flyover that came down in the middle
    for x in (-62, -40, 38, 60): box(x, 150, -4, 4, 6, 25, conc, .3); box(x, 150, 17, 11, 9, 3, conc, .4)
    o = box(-58, 150, 20, 66, 12, 3.4, conc, .3); o = box(60, 150, 20, 60, 12, 3.4, conc, .3)
    o = box(-17, 150, 6.5, 26, 12, 3.2, conc, .3, tilt=37); o = box(24, 150, 7, 24, 12, 3.2, conc, .3, tilt=-46)
    for x in (-27, -24.8, 30.6, 32): limb([(x, 144, 20), (x + rnd.uniform(-1, 3), 144, 17), (x + rnd.uniform(-1, 3), 144, 14)], .2, .14, mat('#8a4a34', .8))
    for x, w, h, b in ((-100, 20, 34, .4), (-72, 16, 48, .5), (70, 14, 42, .5), (98, 20, 56, .4), (125, 18, 36, .5)): tower(x, 230, w, 9, h, '#7d6a78', seed=round(x + 200), win='#5a4a5c', broken=b)
    for x, y, r in ((-110, 240, 40), (-60, 250, 34), (60, 250, 36), (120, 245, 44), (0, 262, 30)): ball(x, y, -8, r, mat('#a8765c', .95), sy=.5, sz=.5)
    for s in (-1, 1): pole(s * 24, 66, 11, lean=s * 5); pole(s * 28, 104, 11, lean=-s * 3)
    scatter(mat('#9a8478', .95, wear=.6), 40, seed=5); rubble(-18.6, 38, 2.2, 18, seed=2, h=.6); rubble(19, 38.5, 2.4, 20, seed=7, h=.7)
    g = mat('#b98a48', .9)
    for x, y in ((-16.6, 37), (-11.2, 38.4), (13.2, 38.2), (17.2, 39), (-17.5, 36), (9.4, 33.3), (-8.8, 24.5)): tuft(x, y, g, .8)
    sun(60, 118, 4.2, '#ffc27a', .06); sun(48, 20, 1.3, '#ffe3c0', .4)
    return dict(ambient=('#a9b9c9', .75), air=(56, 300, .85, .88))


def deep():
    """Dead woods, a long way out. The wires still run through them."""
    B.SKY = dict(ramp=[(0, '#3a4060'), (.2, '#6a6a86'), (.42, '#d8b49a')], glow=(.645, .08, .75, '#ffe9cf', .75), clouds=dict(color='#565674', lo=.44, hi=.64, k=.8, sx=.8, sy=3.6, scale=1.8, seed=5))
    soil = earth('#5a4c54', '#73605e', '#8c7468', scale=.25, bump=.45)
    ground(soil, 8, 150, 100, amp=1.5, freq=.09, flat=(8, 42.5), fine=.04)
    moon = ball(26, 180, 38, 7.5, glow('#fff3dc', 1.4)); moon.active_material['noair'] = 1
    bark = mat('#4a3640', .95, wear=.9); far = mat('#4a3a4c', .95, wear=.5)
    for x, y, h, s in ((-14.5, 41, 14, 3), (-20, 46, 17, 4), (-9.8, 50, 13, 6), (13.4, 44, 13, 7), (20.5, 48, 17, 8), (9.6, 57, 13, 9), (-24, 58, 18, 10), (27, 60, 18, 11)): tree(x, y, h, bark, s, lean=random.Random(s).uniform(-.14, .14))
    rnd = random.Random(6)
    for i in range(26):
        x = rnd.uniform(-60, 60); y = rnd.uniform(68, 125)
        if abs(x) < y * .10: continue
        tree(x, y, rnd.uniform(13, 21), far, 20 + i, lean=rnd.uniform(-.1, .1), twigs=2)
    # pylons marching off to the left, one of them giving up
    st = mat('#8f8f9e', .55, .3, wear=.7)
    P = [(12.5, 66, 27, 0), (-1.5, 100, 28, 5), (-19, 150, 30, 0)]
    for x, y, h, ln in P: pylon(x, y, h, st, r=.15 + y * .0007, lean=ln, rot=24)
    for (x0, y0, h0, l0), (x1, y1, h1, l1) in zip([(42, 40, 27, 0)] + P, P):
        for t, L in ((.62, 3.2), (.78, 4.2), (.92, 2.6)):
            for s in (-1, 1): cable((x0 + s * L, y0, h0 * t - 1), (x1 + s * L + h1 * t * math.sin(math.radians(l1)), y1, h1 * t - 1.2), 2.2, .05 + y1 * .0003, '#3a3040')
    # water lying in the low ground
    wet = bpy.data.materials.new('wet'); wet.use_nodes = True; p = wet.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = rgb('#6f7288'); p.inputs['Roughness'].default_value = .08; p.inputs['Metallic'].default_value = .6
    for x, y, w, d in ((-5.5, 40.6, 5.6, 1.5), (6.2, 41.2, 6.4, 1.7), (-12.6, 33.4, 3.4, .9), (14.6, 32.4, 3.4, 1.0)): cyl(x, y, .0, 1, .015, wet, bevel=0).scale = (w, d, 1)
    # fallen trunks and stumps, off to the sides
    limb([(-19, 35.6, .7), (-14, 36.6, .6), (-10.4, 37.8, .5)], .62, .4, bark); limb([(-12.4, 37.1, .8), (-11.6, 37, 1.9)], .18, .06, bark)
    cyl(11.6, 38.4, -.1, .8, 1.1, bark, r2=.66); cyl(11.6, 38.4, 1.0, .6, .03, mat('#a8866a', .9)); cyl(-8.6, 43.6, -.1, .6, 1.0, bark, r2=.5); cyl(-8.6, 43.6, .9, .46, .03, mat('#a8866a', .9))
    limb([(20, 33, .5), (15.5, 34.4, .5), (12.8, 35.4, .4)], .45, .26, bark)
    for x, y, r, s in ((-17.2, 33.2, .9, 1), (18.8, 35.4, 1.2, 2), (-12.8, 39.6, .8, 3), (15.2, 38.6, .7, 4), (8.3, 41, .6, 5)): rock(x, y, .1, r, mat('#6b6470', .9, wear=.8), 1.3, 1, .7, seed=s)
    g = mat('#8a7454', .95); caps = mat('#c86f4c', .6, wear=.5)
    for i in range(30):
        x = rnd.uniform(-17, 17); y = rnd.uniform(38, 46)
        tuft(x, y, g, rnd.uniform(.6, 1.0), i)
    for x, y in ((-16.4, 34.4), (-10, 38.5), (12.8, 37.6), (10.7, 37.9), (17.3, 33.5)): tuft(x, y, g, .9)
    for x, y, s in ((-12.9, 36.3, .5), (-12.3, 36.4, .32), (12.7, 37.8, .42), (13.1, 37.6, .28)): cyl(x, y, 0, .1 * s, .7 * s, 'bone', bevel=0); dome(x, y, .6 * s, .42 * s, caps, .7)
    scatter(mat('#77707a', .95, wear=.6), 40, seed=9)
    sun(52, -42, 3.6, '#ffe3c4', .10); sun(62, 150, 2.4, '#9fb4e8', .2)
    return dict(ambient=('#9a9cc4', .95), air=(42, 180, .7, .92), exposure=.2)


def bunker():
    """Our own front door: two low steps of concrete with a lit way in. Front to the eye."""
    con = mat('#a89c8c', .9, wear=1.0); top = mat('#8f8478', .9, wear=1.0); st = mat('#5f6a72', .5, .2, wear=.8); st2 = mat('#46525c', .5, .2, wear=.7)
    slab([(-9.5, 0), (-8.6, 3.7), (-7.9, 4.2), (6.2, 4.2), (7.2, 3.7), (8.8, 0)], 0, 8, con, .22); slab([(-6.4, 4.0), (-5.7, 6.0), (2.6, 6.0), (3.6, 4.0)], 1.4, 5.6, top, .2)
    box(-1.2, .3, 3.75, 17, 1.1, .35, top, .1)
    # the way in: a square mouth, a slab of a door slid half aside on its rail
    box(-1.2, -.25, 0, 5.0, .8, 3.7, mat('#c9a14a', .7, wear=1.0), .16); box(-1.2, -.5, 0, 4.0, .8, 3.2, mat('#2c2028', .9), .1); box(-1.2, -.95, .04, 3.7, .06, 3.0, glow('#eda650', 1.0), .05); box(-1.2, -1.0, .04, 3.7, .06, .55, glow('#8f4c2e', .7), .01); box(-.75, -1.0, .55, 1.9, .06, 2.1, glow('#5a2f38', .5), .12); box(-.75, -1.04, .55, 1.5, .06, 1.9, glow('#c4602c', .8), .1); cyl(-.75, -1.1, 1.75, .3, .06, glow('#ffe6b0', 1.8), axis='y')
    pipe([(-5.9, -.75, 3.5), (3.6, -.75, 3.5)], .12, st)
    box(-3.9, -1.1, .06, 3.1, .5, 3.25, st, .16); box(-3.9, -1.35, .4, 2.4, .12, 2.55, st2, .1)
    for i, z in enumerate((.75, 1.65, 2.55)): cyl(-3.9, -1.43, z, .24, .14, 'brass', axis='y')
    for k in (-1, 1): box(-3.9 + k * .9, -1.43, 1.4, .16, .12, .9, 'steel', .04)
    for x in (-2.95, .55): box(x, -.72, 0, .34, .34, 3.5, mat('#c9a14a', .7, wear=1.0), .06)
    for x in (-6.6, 2.4): cyl(x, -.05, 2.9, .3, .2, st, axis='y'); ball(x, -.22, 2.9, .24, glow('#ffc067', 14)); light(x, -1.2, 2.8, 240, '#ffb45a', .4, 'POINT')
    light(-1.2, -2.6, 2.2, 520, '#ffab52', 2.2, aim=(-1.2, -9, 0), size_y=2)
    # slits, vents, mast
    for x in (4.4, 5.9): box(x, -.02, 2.2, 1.0, .3, .3, mat('#241d24', .8), .04); box(x, -.1, 2.52, 1.2, .3, .12, top, .03)
    for x in (-4.6, -3.2): cyl(x, 3, 5.9, .4, 1.0, st); dome(x, 3, 6.9, .62, st, .6)
    box(1.2, 3, 5.95, 1.8, 1.4, .8, st2, .08)
    cyl(5.2, 3.4, 4.0, .12, 7.4, st, r2=.06, bevel=0)
    for z, L in ((8.2, 1.5), (9.2, 1.1), (10.2, .7)): pipe([(5.2 - L, 3.4, z), (5.2 + L, 3.4, z)], .05, st)
    ball(5.2, 3.4, 11.5, .16, glow('#ff5a3a', 20)); dish = dome(-7.0, 2.5, 5.0, .95, mat('#d8cfba', .5, wear=.7), .5); dish.rotation_euler = (2.2, .5, 0); cyl(-7.0, 2.6, 4.1, .1, 1.0, st)


def approach():
    """The ground above our own silo, last light, somebody coming up the track."""
    B.SKY = dict(ramp=[(0, '#3b3566'), (.16, '#7d4a78'), (.31, '#dd7a5e'), (.42, '#ffc07a')], glow=(.66, .42, 1.1, '#ffe29a', .98), clouds=dict(color='#5a3a68', lo=.45, hi=.62, k=.75, sx=.7, sy=4.4, scale=1.6, seed=11))
    dirt = earth('#7a524a', '#946452', '#ad7a5e', scale=.22, bump=.4)
    ground(dirt, 8, 160, 110, amp=2.2, freq=.055, flat=(8, 40))
    # hills that ring the place, and the city we do not go to
    for x, y, r, k in ((-90, 170, 46, .34), (-40, 185, 40, .26), (28, 190, 50, .2), (84, 175, 44, .36), (130, 180, 50, .4)): ball(x, y, -6, r, mat('#5d4258', .95), sy=.5, sz=k * 1.5)
    for x, w, h, b in ((22, 9, 26, .5), (33, 8, 36, .4), (44, 10, 22, .5), (55, 7, 30, .6), (67, 10, 20, .4), (-8, 8, 18, .5), (-20, 9, 24, .5)): tower(x, 165, w, 8, h, '#5c4560', seed=round(x + 90), win='#8a5a5c', broken=b)
    place(group(bunker), -9.4, 43.5, 0, 5)
    ball(-13, 54, -1.5, 14, dirt, sy=.7, sz=.40); ball(-28, 50, -1.5, 11, dirt, sy=.8, sz=.42)
    # a track worn up to the door
    path = earth('#94694f', '#a87a5a', '#7d5648', scale=.4, bump=.3)
    for x, y, w, d in ((-11, 40.4, 4.4, 1.6), (-6, 38.6, 5, 1.2), (1, 37.6, 6, 1.0), (9, 38.8, 6, 1.1), (17, 41.6, 6, 1.4), (24, 46, 6, 1.6)): ball(x, y, -.1, 1, path, sx=w, sy=d, sz=.13)
    sandbags(-19.0, -14.8, 38.8, 3, seed=1); sandbags(-4.0, -.2, 40.6, 3, seed=2); sandbags(13.0, 17.4, 38.6, 3, seed=3)
    # wire on the far side, with a gap in it
    st = mat('#6a5f68', .6, .3, wear=.8); xs = [4.5, 8, 11.5, 17.5, 21, 24.5, 28]
    for i, x in enumerate(xs):
        o = cyl(x, 46, -.2, .13, 3.4, st, bevel=0); o.rotation_euler.y = (-.05, .02, .22, -.2, .04, 0, .05)[i]; pipe([(x, 46, 3.0), (x + .55, 45.6, 3.6)], .09, st)
    for a, b in ((4.5, 8), (8, 11.5), (17.5, 21), (21, 24.5), (24.5, 28)):
        for z in (.7, 1.4, 2.1, 2.8): cable((a, 45.9, z), (b, 45.9, z + .1), .18, .045, '#5a4a54')
    # water tank on legs, lamp posts, a string of bulbs
    def tank_():
        w = mat('#8f5a44', .8, wear=1.0); cyl(0, 0, 9, 2.6, 3.8, mat('#7f8f92', .6, .2, wear=1.0), bevel=.1); cyl(0, 0, 12.8, 2.8, 1.5, w, r2=.3, bevel=.05)
        for z in (9.3, 10.9, 12.5): ring(0, 0, z, 2.62, .07, w, axis='z')
        for a in (.6, 2.2, 3.8, 5.3): limb([(math.cos(a) * 3.1, math.sin(a) * 2.4, -.5), (math.cos(a) * 2.1, math.sin(a) * 1.7, 9)], .16, .14, w)
        for z in (3, 6): ring(0, 0, z, 2.7 - z * .06, .07, w, axis='z')
    place(group(tank_), 17.6, 62, 0, 0, 1.0, 2)
    pole(5.6, 52, 9.5, lean=-3); pole(29, 60, 10, lean=4)
    pts = [(-4.2, 47, 8.6), (5.2, 52, 8.8)]; cable(*pts, 1.7, .04)
    for t in (.14, .3, .46, .62, .78, .92):
        a = Vector(pts[0]).lerp(Vector(pts[1]), t); z = a.z - 1.7 * 4 * t * (1 - t) - .22; ball(a.x, a.y, z, .19, glow('#ffc067', 16))
    drum(-21.8, 39.8, 0, '#b5502b'); drum(-20.7, 40.1, 0, '#4f8f8a'); drum(19.8, 40.4, 0, '#b5502b', lying=1, rot=20)
    for x, y, s in ((.3, 41.9, 1.1), (18.6, 39.8, 1.2)): box(x, y, 0, s, s, s, mat('wood', .8, wear=1), .05, 14); box(x, y, s - .16, s + .06, s + .06, .16, mat('wood_dark', .8, wear=.8), .03, 14); box(x, y, 0.02, s + .06, s + .06, .16, mat('wood_dark', .8, wear=.8), .03, 14)
    g = mat('#a8784c', .95); rnd = random.Random(3)
    for i in range(34): tuft(rnd.uniform(-22, 24), rnd.uniform(41.5, 52), g, rnd.uniform(.6, 1.1), i)
    for x, y in ((-15.8, 37.6), (12.6, 38.2), (-18, 25.5), (17.6, 33), (-15.6, 31)): tuft(x, y, g, .85)
    for x, y, r, s in ((-18.8, 34.6, .9, 1), (18.6, 35.6, 1.1, 2), (10.8, 43, .8, 4), (22, 42, 1.4, 5)): rock(x, y, .1, r, mat('#7d6068', .9, wear=.8), 1.3, 1, .7, seed=s)
    scatter(mat('#8a6a62', .95, wear=.6), 44, seed=12); tree(24.5, 53, 11, mat('#4a323c', .95), 17, lean=-.12); tree(-27.5, 47, 11, mat('#4a323c', .95), 19, lean=.1)
    sun(66, -150, 3.4, '#ff9a5a', .08); sun(46, 34, 1.5, '#c9b0e8', .4)
    return dict(ambient=('#a084b8', .8), air=(48, 230, .8, .85), exposure=.12)


def scar():
    """Where one of them landed. It has not gone out."""
    B.SKY = dict(ramp=[(0, '#1f1c3a'), (.2, '#343c5c'), (.42, '#5f9a5e')], glow=(.5, .50, .62, '#d2f57a', .95), clouds=dict(color='#3f8f5e', lo=.48, hi=.68, k=.75, sx=.6, sy=2.0, scale=1.9, seed=4, warp=1.8))
    soil = earth('#51444e', '#66565a', '#7d6a64', scale=.24, bump=.5); burnt = mat('#5f5258', .95, wear=.9)
    ground(soil, 8, 150, 100, amp=1.2, freq=.08, flat=(8, 40), dip=(0, 52.5, 14.5, 4.2, 1.12))
    goo = glow('#a4e83a', 1.5); cyl(0, 52.5, -.36, 15, .06, goo, bevel=0).scale.y = .9
    rnd = random.Random(8); hot = glow('#d6ff7a', 2.4); deepg = glow('#6fb52a', 1.1)
    for i in range(12): x, y = rnd.uniform(-10, 10), rnd.uniform(44, 61); ball(x, y, -.30, rnd.uniform(1, 2.6), hot if i % 3 else deepg, sy=.5, sz=.02)
    for i in range(15): x, y = rnd.uniform(-9, 9), rnd.uniform(44, 60); dome(x, y, -.36, rnd.uniform(.3, .85), glow('#c4f560', 1.7), .8)
    for x, y, r, s in ((-5.2, 48.5, .9, 3), (3.4, 55, 1.5, 5), (7.4, 47.6, .7, 8), (-8.6, 56, 1.3, 9)): rock(x, y, -.4, r, burnt, 1.2, 1, 1.0, seed=s)
    light(0, 51, -.6, 7000, '#a8f03c', 9, aim=(0, 51, 20)); light(0, 47, 1.8, 2200, '#b4f04a', 3, 'POINT'); light(-10, 52, 1.8, 1500, '#a8f03c', 2, 'POINT'); light(10, 52, 1.8, 1500, '#a8f03c', 2, 'POINT')
    # cracks that run out of it towards us, and get thin before the fight does
    for i, (x, a) in enumerate(((-10.5, -2.5), (-6.4, -2.0), (-1.6, -1.8), (3.0, -1.35), (7, -1.05), (11, -.7))):
        y = 40.2 + max(0, abs(x) - 5) * .45; pts = [(x, y + 1.6, .06)]
        for k in range(6): x += math.cos(a) * 1.3 + rnd.uniform(-.8, .8); y += math.sin(a) * rnd.uniform(.9, 1.4); pts.append((x, y, .05))
        limb(pts, .17, .02, glow('#a8f03c', 3.4), res=1); q = pts[3]; limb([q, (q[0] + rnd.choice((-1, 1)) * 1.6, q[1] - .7, .05), (q[0] + rnd.choice((-1, 1)) * 2.3, q[1] - 1.9, .04)], .09, .015, glow('#a8f03c', 3.4), res=1)
    # the rim: slabs thrown up like teeth
    for i in range(30):
        a = i / 30 * 6.28 + rnd.uniform(-.08, .08); d = 16 + rnd.uniform(-.4, 1.8); x, y = math.cos(a) * d, 52.5 + math.sin(a) * d * .9
        if y < 49 and abs(x) < 11: rock(x, y, .1, rnd.uniform(.25, .5), burnt, 1.3, 1, .7, seed=i); continue
        o = rock(x, y, .4, rnd.uniform(1.2, 2.3), burnt, 1, .8, rnd.uniform(1.0, 1.9), seed=i); o.rotation_euler = (0, math.cos(a) * .55, i)
    for x, y, r, h, s in ((-18.6, 41, 2.9, 1.7, 1), (-14.4, 42.6, 1.8, 1.3, 2), (18.8, 40.6, 2.8, 1.9, 3), (14.2, 43.2, 1.9, 1.2, 4), (-20, 33, 1.5, .9, 5), (18.8, 32.4, 1.3, .9, 6)): rock(x, y, .3, r, burnt, 1, .9, h, seed=s * 3.3)
    # what was standing here
    st = mat('#6a4a44', .8, .2, wear=1.0); con = mat('#8a8078', .9, wear=1.0)
    place(group(lambda: [slab([(-3, 0), (-3, 7.2), (-1.9, 6.0), (-1.2, 6.6), (-.3, 4.4), (.8, 4.9), (1.5, 2.9), (2.4, 3.1), (3, 0)], 0, .9, con, .12)] + [box(x, -.05, z, 1.0, .3, 1.3, mat('#1d161c', .9), .04) for x, z in ((-2, 1.2), (-2, 3.8), (0, 1.2))] + [limb([(x, .4, z), (x + .3, .4, z + 1), (x + s * 1.0, .3, z + 1.7)], .07, .05, st) for x, z, s in ((-1.6, 6.0, 1), (.4, 4.4, 1), (2, 2.8, 1), (-2.6, 6.6, -1))]), -20.6, 49, 0, 16, 1.25)
    place(group(lambda: [slab([(-3, 0), (-2.4, 2.4), (-1.4, 2.7), (-.8, 5.0), (.4, 4.6), (1.2, 8.0), (3, 7.0), (3, 0)], 0, .9, con, .12)] + [box(x, -.05, z, 1.0, .3, 1.3, mat('#1d161c', .9), .04) for x, z in ((1.9, 1.2), (1.9, 4.2), (-.2, 1.2))] + [limb([(x, .4, z), (x - .3, .4, z + 1), (x - s * 1.0, .3, z + 1.7)], .07, .05, st) for x, z, s in ((1.6, 7.4, 1), (-.4, 4.6, 1), (-1.8, 2.4, 1))]), 21.4, 50, 0, -14, 1.3)
    pylon(-27, 92, 24, mat('#54505a', .6, .3), r=.2, lean=22, rot=20); pylon(33, 104, 24, mat('#54505a', .6, .3), r=.2, lean=-14, rot=20)
    for x, w, h, b in ((-70, 14, 30, .6), (-48, 12, 40, .6), (-30, 12, 22, .7), (36, 12, 34, .6), (54, 14, 24, .6), (74, 14, 42, .6)): tower(x, 165, w, 8, h, '#2f4a44', seed=round(x + 90), win='#233834', broken=b)
    drum(-14.4, 37.2, 0, '#c9a14a', lying=1, rot=-22); drum(-16.4, 38.2, 0, '#c9a14a'); drum(15.2, 37.6, 0, '#c9a14a', rot=10); dome(-13.0, 36.6, 0, .55, glow('#a8f03c', 2.4), .12).scale = (2.2, 1, .12)
    # things that like it here
    for x, y, s in ((-10.6, 39.6, 1.0), (-10.0, 39.9, .6), (11.4, 39.4, 1.1), (12.2, 39.7, .7), (-17.8, 36.6, .8), (17.6, 36.4, .9), (18.2, 36.7, .5)): cyl(x, y, 0, .14 * s, .9 * s, mat('#b9c98a', .7), r2=.1 * s, bevel=0); dome(x, y, .8 * s, .55 * s, glow('#c4ff5e', 2.6), .7)
    scatter(mat('#5c5250', .95, wear=.6), 54, seed=6)
    sun(50, 48, 1.9, '#d8d4f0', .2); sun(66, 178, 2.0, '#b4f060', .2)
    return dict(ambient=('#8a86b8', .7), air=(58, 220, .8, .9), exposure=.2)



def hall(wall, low, trim, floor, ceil, h=9.4, back=42, dado=2.6, ribs=6.2, gap=None, skip=()):
    """A wide room seen from the glass. gap=(x, w, top) leaves an opening in the back wall."""
    wm, lm, tm, fm, cm = mat(wall, .75, wear=.9), mat(low, .7, wear=.9), mat(trim, .6, wear=.7), mat(floor, .6, wear=.9), mat(ceil, .8, wear=.7); W = 64; groove = mat(mixc(floor, '#1d1a22', .55), .9)
    gaps = sorted(gap or []); x = -W / 2
    for gx, gw, gt in gaps + [(W / 2, 0, 0)]:
        if gx - gw / 2 > x: box((x + gx - gw / 2) / 2, back + .4, 0, gx - gw / 2 - x, .8, h, wm, 0); box((x + gx - gw / 2) / 2, back - .06, 0, gx - gw / 2 - x, .12, dado, lm, 0); box((x + gx - gw / 2) / 2, back - .16, dado, gx - gw / 2 - x, .32, .24, tm, .06); box((x + gx - gw / 2) / 2, back - .14, 0, gx - gw / 2 - x, .28, .4, tm, .06)
        if gw: box(gx, back + .4, gt, gw, .8, h - gt, wm, 0)
        x = gx + gw / 2
    box(0, (back + 8) / 2, -.4, W, back - 8 + 1, .4, fm, 0); box(0, (back + 8) / 2, h, W, back - 8 + 1, .4, cm, 0)
    for i in range(-5, 6):
        x = i * ribs
        box(x, (back + 8) / 2, h - .55, .5, back - 8, .55, tm, .08)
        if not any(abs(x - gx) < gw / 2 + .3 for gx, gw, gt in gaps) and i not in skip: box(x, back - .25, 0, .55, .5, h, tm, .08)
    for y in (back - 6, back - 13): box(0, y, h - .4, W, .6, .4, tm, .08)
    for i in range(-9, 10): box(i * 3.5, (back + 8) / 2, 0, .07, back - 8, .015, groove, 0)
    for y in (22, 27, 32.4, 38): box(0, y, 0, W, .1, .015, groove, 0)
    for i in range(-8, 9):
        for y in (22.4, 26.6, 27.4, 32, 32.8, 37.6): cyl(i * 3.5 + .35, y, 0, .07, .03, 'steel', bevel=.01); cyl(i * 3.5 - .35, y, 0, .07, .03, 'steel', bevel=.01)


def hazard(x, y, w, d=.7, z=.02, n=None, up=False, m='#e0a63a'):
    """A band of warning stripes, flat on the floor or up on a beam."""
    n = n or max(3, round(w / .8)); a = mat(m, .7, wear=.9); k = mat('#2c232a', .8, wear=.5)
    if up: box(x, y, z, w, .08, d, a, .02)
    else: box(x, y, z, w, d, .02, a, 0)
    s = w / n
    for i in range(n):
        cx = x - w / 2 + (i + .25) * s; q = s * .5
        if up: o = slab([(cx - q / 2, z + .03), (cx - q / 2 + d * .5, z + d - .03), (min(x + w / 2, cx + q / 2 + d * .5), z + d - .03), (cx + q / 2, z + .03)], y - .06, .03, k, 0)
        else: o = box(cx + .1, y, z + .015, q, d - .04, .012, k, 0); o.rotation_euler.z = 0


def beacon(x, y, z, on=True):
    """A turning alarm lamp."""
    cyl(x, y, z + .5, .3, .2, 'steel_dark'); cyl(x, y, z, .26, .5, glow('#ff4a2e', 16 if on else 1), r2=.22, bevel=.1); light(x, y - .6, z - .1, 330, '#ff4a2e', .5, 'POINT')


def big_lamp(x, y, z, color='#ffd79a', power=700, r=1.0, shade='#3f7f7a', drop=2):
    pipe([(x, y, z + drop), (x, y, z + .5)], .05, 'rubber'); cyl(x, y, z, r, .7, mat(shade, .35, coat=.5, wear=.3), r2=.28); ball(x, y, z + .04, .4, glow(color, 15)); light(x, y, z - .15, power, color, r * 1.3)


# The Gate: the hall of level 1 (rooms/airlock.py) the other way round, built from the same things a little over twice as large.
K, WALL, DOOR_X = 2.05, 42, 4.4             # how much larger, where the back wall is, where the middle of the door is: a phone held upright only shows the middle of this
LEAF_Y = WALL - (kit.DEPTH - 3.4) * K       # how far away the door hangs


def from_hall(fn, X, *a, **kw):
    """Something from the hall on level 1, against the back wall here."""
    objs = group(fn, 0, *a, **kw)
    for o in objs:
        if o.type == 'LIGHT': o.data.energy *= K * K
    return place(objs, X, WALL - kit.DEPTH * K, 0, 0, K)


def airlock():
    """Just inside our own door, with the alarm going and the way out wide open."""
    B.SKY = dict(ramp=[(0, '#d9885a'), (.42, '#ffd79a')]); HH = kit.H * K
    hall('#a7a9a8', '#56707c', '#33424f', '#857c7a', '#5f5f68', h=HH, dado=1.35 * K, gap=[(DOOR_X, 9.3, 8.95)], skip=(-2, -3))
    st2 = mat('#48525e', .5, .25, wear=.8); box(-15, WALL - .3, 1.36 * K, 31.5, .06, .18, mat('yellow', .5, wear=.7), .02); box(18, WALL - .3, 1.36 * K, 8, .06, .18, mat('yellow', .5, wear=.7), .02)
    # the way out, and what is out there
    from_hall(gate.bulkhead, DOOR_X, 2, 'open'); hazard(DOOR_X, 38.9, 7.6, .7, n=10)
    box(12, 80, -.5, 90, 76, .5, earth('#c08a5c', '#dba872', scale=.2), 0); ball(-1, 100, -3, 13, mat('#b9805c', .95), sz=.42); ball(24, 108, -3, 18, mat('#a87258', .95), sz=.4)
    for x, w, h in ((2.4, 4, 8), (6.6, 3.4, 11.5), (12.6, 4.6, 9), (17.6, 3.2, 13), (22.4, 4.4, 8.5)): tower(x, 116, w, 5, h, '#96604e', seed=round(x), win='#7d4d44', broken=.4)
    tree(9.6, 62, 6.4, mat('#5f4038', .95), 5, lean=-.1); sun(50, 60, 4, '#ffd9a0', .1)
    light(DOOR_X, 47, 6.4, 5200, '#ffcf8f', 7, aim=(DOOR_X - 3, 30, 0), size_y=5)
    # to the left of it the buttons, the guard's hut and the desk with the big book; to the right the air
    from_hall(gate.control, -4.6, 2); from_hall(gate.booth, -8.7, 2); from_hall(gate.welcome, -15.7, 2); from_hall(gate.reception, -15.7, 2); from_hall(gate.pump, 14.6, 2)
    for x, z in ((DOOR_X - 2.35 * K, 3.86), (DOOR_X + 2.35 * K, 3.86), (-4.6, 3.86)): from_hall(gate.beacon, x, z)
    light(DOOR_X, 31, 8.4, 1500, '#ffe0b8', 3, aim=(DOOR_X, 41, 4)); light(15, 35, 7.6, 700, '#ffcf9a', 2, aim=(15, 40, 3)); light(-12, 35, 8, 420, '#ff6a48', 3, aim=(-10, 41, 3))
    for x in (-13, 0, 13): box(x, 30, HH - .45, 6, .9, .3, st2, .08); cyl(x, 30, HH - .5, .14, 5.4, glow('#ffd0a0', 2.2), axis='x').visible_glossy = False; light(x, 30, HH - .75, 900, '#ffd2a6', 5, size_y=.6).visible_glossy = False      # or the sign has a white dash in it
    for x in (-9.2, 1.4): cyl(x, 34.5, 0, .5, .03, mat('#3a343e', .7)); [box(x, 34.2 + k * .2, .03, .8, .06, .02, 'steel', 0) for k in range(4)]
    return dict(ambient=('#a59ab0', .6), air=(48, 170, .8, .7), exposure=.3)


def gate_door(rank):
    """The door, shut, and nothing else: the hall is there to light it and to hide what it hides. It lies over the hole in battle_airlock, at DOOR_CUT."""
    opts = airlock(); was = set(bpy.context.scene.collection.objects); from_hall(gate.leaves, DOOR_X, rank)
    if rank == 1: from_hall(cyl, DOOR_X - .62 * K, 3.42, gate.DOOR_Z + 1.42, .145, .05, glow('#ffd79a', 1.6), axis='y')       # through its little window one sees the same evening
    for o in was: o.is_holdout = o.type not in ('LIGHT', 'EMPTY')
    return dict(opts, alpha=True, cut=DOOR_CUT)


def _door_cut():
    """The square round the hole, in shares of the picture, on whole dots."""
    u, v, r = .5 + DOOR_X / LEAF_Y, HORIZON + FOCAL * (EYE - gate.DOOR_Z * K) / LEAF_Y, FOCAL / 2 * (gate.DOOR_R + .06) * K / LEAF_Y
    x, y, q = round(u * 1600), round(v * 800), math.ceil(r * 1600 / 2) * 2; return (x - q) / 1600, (y - q) / 800, (x + q) / 1600, (y + q) / 800


def gate_shut():
    """The hall with the door shut, only to see how much darker it is: shade() keeps the difference."""
    opts = airlock(); from_hall(gate.leaves, DOOR_X, 2); return opts


def silo():
    """Inside somebody else's silo: their colours on the walls, their corridor going back and back."""
    B.SKY = dict(ramp=[(0, '#2a2438'), (.42, '#5a4a60')])
    hall('#c9bc98', '#3f7a80', '#2f4a58', '#8a8478', '#6d6a66', gap=[(0, 9.6, 6.9)], dado=3.0)
    tl = mat('#3f7a80', .6, wear=.8); nv = mat('#2f4a58', .55, wear=.7); st = mat('#7d8a92', .45, .25, wear=.8); cr = mat('#c9bc98', .75, wear=.8); fl = mat('#8a8478', .6, wear=.9); wd = mat('#a8703f', .7, wear=.8)
    # the corridor
    for s in (-1, 1): box(s * 5.2, 71, 0, .8, 58, 8, cr, 0); box(s * 4.76, 71, 0, .1, 58, 3, tl, 0); box(s * 4.7, 71, 3, .24, 58, .22, nv, .05); pipe([(s * 4.4, 42, 6.1), (s * 4.4, 100, 6.1)], .2, mat('#c0693c' if s < 0 else '#6f9a8f', .4, .3)); pipe([(s * 4.45, 42, 5.55), (s * 4.45, 100, 5.55)], .12, st)
    box(0, 71, -.4, 10.4, 58, .4, fl, 0); box(0, 71, 6.9, 10.4, 58, .4, mat('#6d6a66', .8), 0); box(0, 100, 0, 10.4, .8, 8, cr, 0); box(0, 99.4, 0, 5.4, .6, 5.6, nv, .1); box(0, 99, .1, 4.2, .4, 5.0, mat('#d9a441', .6), .1)
    for i in range(9):
        y = 42.2 + i * 6.6; f = mat('#d9a441', .6, wear=.8) if i == 0 else nv; d = 1.2 if i == 0 else .7
        for s in (-1, 1): box(s * 4.75, y, 0, .7, d, 6.9, f, .1)
        box(0, y, 6.35, 10.2, d, .7, f, .1)
        for s in (-1, 1): slab([(s * 4.5, 5.0), (s * 4.5, 6.5), (s * 3.0, 6.5)], y - d / 2, d, f, .06)
        if i < 8: box(0, y + 3.3, 6.75, 3.6, .7, .2, nv, .05); cyl(0, y + 3.3, 6.68, .13, 3.2, glow('#ffe2ae', 9), axis='x'); light(0, y + 3.3, 6.4, 1100, '#ffd9a0', 3, size_y=.6)
        for s in (-1, 1):
            if i % 2 == 0 and i < 8: box(s * 4.72, y + 3.4, 0, .3, 2.6, 5, nv, .1); box(s * 4.6, y + 3.4, .1, .3, 2.0, 4.5, mat('#b5602f', .55, wear=.8), .1); cyl(s * 4.42, y + 3.4, 3.5, .4, .1, glow('#ffd79a', 3), axis='x')
        box(0, y + 3.3, 0, 10, .08, .015, nv, 0)
    box(0, 71, 0, 3.0, 58, .02, mat('#a8503a', .9, wear=.7), 0)
    # left: a door, a board of notices, a bench
    def door(x, c, lit='#ffd79a'):
        box(x, 41.6, 0, 4.2, .7, 6.0, nv, .16); box(x, 41.2, .1, 3.2, .4, 5.3, mat(c, .55, wear=.9), .16); box(x, 40.95, .5, 2.4, .12, 1.7, mat(mixc(c, '#ffffff', .14), .55, wear=.8), .08); cyl(x, 40.95, 3.9, .7, .14, 'brass', axis='y'); cyl(x, 40.85, 3.9, .52, .08, glow(lit, 4), axis='y'); box(x + 1.2, 40.85, 2.4, .14, .16, .7, 'brass', .05)
        box(x, 41.2, 6.2, 1.8, .4, .7, nv, .08); box(x, 40.98, 6.32, 1.5, .08, .46, glow('#7fd0b8', 3), .05)
    door(-14.6, '#b5602f'); door(14.8, '#b5602f')
    box(-9.0, 41.7, 3.7, 4.0, .2, 2.4, wd, .06); box(-9.0, 41.58, 3.85, 3.7, .1, 2.1, mat('#b98a5a', .9, wear=.5), 0); rnd = random.Random(5)
    for i, c in enumerate(('#f1efe8', '#efe2c4', '#9fd3b6', '#f0c24a', '#f1efe8', '#e2947a')): o = box(-10.3 + (i % 3) * 1.25, 41.5, 4.9 - (i // 3) * .95, .85, .04, .75, mat(c, .9), .01); o.rotation_euler.y = rnd.uniform(-.08, .08)
    box(-9.0, 40.8, 1.0, 4.2, 1.1, .2, wd, .06); [box(-9 + s * 1.7, 40.8, 0, .2, .9, 1.0, nv, .04) for s in (-1, 1)]
    # right: a window on their pump room, and the valves outside it
    box(8.9, 41.7, 3.3, 4.2, .5, 2.9, nv, .16); box(8.9, 41.46, 3.55, 3.6, .1, 2.4, glow('#8fd0c4', 1.5), .08); [box(8.9 + s * .9, 41.36, 3.5, .1, .1, 2.5, nv, .02) for s in (-1, 0, 1)]; cyl(8.2, 41.4, 3.6, .55, 1.5, mat('#2f5a60', .6)); cyl(9.9, 41.4, 3.6, .4, 1.9, mat('#2f5a60', .6))
    pipe([(6.7, 41.2, 9.4), (6.7, 41.2, 1.3), (11.4, 41.2, 1.3), (11.4, 41.2, 0)], .24, mat('#c0693c', .4, .3, wear=.6), bend=.7); ring(9.0, 40.75, 1.3, .55, .09, mat('#c8402f', .4)); cyl(9.0, 41, 1.3, .14, .5, st, axis='y')
    # banners in the colours of whoever lives here
    for x in (-19.0, -5.9 - .35, 5.9 + .35, 19.0):
        if abs(x) < 7: continue
        slab([(x - 1.3, 8.6), (x - 1.3, 3.8), (x, 3.1), (x + 1.3, 3.8), (x + 1.3, 8.6)], 41.5, .1, mat('#7a4a78', .9, wear=.4), .03); cyl(x, 41.42, 6.6, .75, .06, mat('#efd9a4', .8), axis='y'); cyl(x, 41.36, 6.6, .48, .06, mat('#7a4a78', .9), axis='y'); pipe([(x - 1.6, 41.4, 8.65), (x + 1.6, 41.4, 8.65)], .08, 'brass')
    for i, (c, z, r) in enumerate((('#c0693c', 8.5, .26), ('#8f9aa3', 7.95, .16))): pipe([(-34, 41.35, z), (34, 41.35, z)], r, mat(c, .4, .3, wear=.7))
    # lamps, a barricade thrown up in a hurry, stores
    for x in (-14.6, -5.4, 5.4, 14.6): big_lamp(x, 36.5, 7.7, power=1000)
    box(-17.2, 38.4, 0, 3.6, .3, 2.0, wd, .06, 14, tilt=0); [box(-17.2 + s * 1.5, 38.9, .2, .2, 1.2, .2, nv, .04, 14) for s in (-1, 1)]
    sandbags(-14.6, -10.2, 38.5, 3, seed=8, m='#a8946c'); sandbags(10.6, 15.0, 38.3, 3, seed=9, m='#a8946c')
    for x, y, s, r, z in ((17.6, 38.8, 1.7, 8, 0), (19.4, 39.2, 1.5, -6, 0), (17.9, 38.9, 1.1, 20, 1.7)): box(x, y, z, s, s, s, mat('#6f8a5a', .8, wear=1), .06, r); box(x, y, z + s * .42, s + .06, s + .06, .16, mat('#46583a', .8), .03, r)
    drum(-19.4, 37.2, 0, '#4f8f8a'); drum(-20.2, 38.2, 0, '#c8402f'); potplant(-6.3, 41.0, 0, 2.2, pot='rust'); potplant(6.5 - 13, 41, 0, .1)
    # their side of the floor is marked out
    hazard(0, 38.9, 9.4, .6, n=12, m='#c8b48a')
    return dict(ambient=('#a8a0b0', .55), air=(60, 130, 1.1, .55), exposure=.2)


# ---------------------------------------------------------- in front of it all ---
def _front(m, seed):
    """Two heaps, one for each bottom corner. Only the corners are ever seen."""
    B.SKY = dict(ramp=[(0, '#d9b48a'), (.6, '#f2dcb4')])
    sun(50, 50, 3.6, '#ffe6bc', .1); sun(60, -140, 1.6, '#ffbe8a', .3)


def front_rubble():
    _front(0, 0); con = ('concrete', 'concrete_warm', 'brick'); st = mat('#8a4a34', .8, .2, wear=1.0)
    for s in (-1, 1):
        rubble(s * 9.6, 18.6, 3.0, 46, con, 5 + s, h=1.25, size=(.2, .7)); o = box(s * 9.2, 19.3, .1, 2.6, .5, 1.5, mat('concrete_warm', .9, wear=1), .08, tilt=s * 24); o.rotation_euler.x = -.3
        for i in range(4): x = s * (7.9 + i * .5); limb([(x, 19, .3), (x - s * .1, 19, 1.2 + (i % 2) * .5), (x - s * (.5 + i * .12), 18.9, 1.7 + (i % 2) * .5)], .06, .05, st)
        for i in range(5): tuft(s * (6.2 + i * .75), 18.3, mat('#b98a48', .9), .6, i)
    tyre(-6.9, 18.8, 0, .55); drum(7.3, 19.2, 0, '#c8402f', lying=1, rot=28)
    return dict(ambient=('#c3a9b4', .55), air=None, alpha=True)


def front_bags():
    _front(0, 0)
    for s in (-1, 1):
        a, b = sorted((s * 5.9, s * 12)); sandbags(a, b, 18.0, 3, seed=4 + s, bag=1.15); a, b = sorted((s * 7.6, s * 12)); sandbags(a, b, 17.5, 2, seed=9 + s, bag=1.15)
    g = mat('#6f8a5a', .7, wear=1); box(-6.6, 17.2, 0, 1.5, .8, .7, g, .06, 8); box(-6.6, 17.2, .5, 1.56, .86, .1, mat('#46583a', .7), .03, 8); box(-6.6, 16.78, .22, .3, .05, .22, 'brass', .02, 8)
    dome(8.0, 17.9, .98, .58, mat('#6c7142', .5, wear=.6), .85); ring(8.0, 17.9, 1.0, .58, .06, mat('#565a34', .5), axis='z')
    return dict(ambient=('#c3a9b4', .55), air=None, alpha=True)


def front_hall():
    """What stands about in our own hall: a crash rail, a bucket, a reel of cable, a box of tools. For the Gate while the player has put no sandbags there."""
    _front(0, 0); dk = mat('#3b4a56', .45, .3, wear=.6); yl = mat('yellow', .45, wear=.6); br = mat('brass', .3, .5)

    def rail(s):
        a, b = sorted((s * 6.35, s * 12)); m = (a + b) / 2
        for x in (6.9, 9.0): box(s * x, 18.2, 0, .3, .3, 1.1, dk, .06)
        box(m, 18.0, .62, b - a, .16, .42, yl, .07); n = 9; w = (b - a) / n
        for i in range(n): slab([(a + i * w, .64), (a + (i + .5) * w, .64), (a + (i + 1) * w, 1.02), (a + (i + .5) * w, 1.02)], 17.905, .03, 'ink', 0)

    def sand():
        cyl(-7.75, 17.2, 0, .36, .62, mat('#c8402f', .45, wear=.6), r2=.46, bevel=.03); ball(-7.75, 17.2, .6, .42, mat('#c9a870', .95), sz=.35); pipe([(-8.18, 17.1, .58), (-7.95, 16.95, .2), (-7.55, 16.95, .2), (-7.32, 17.1, .58)], .03, 'steel', .2)

    def reel_and_tools():
        for x in (7.3, 8.05): cyl(x, 17.3, .56, .56, .12, mat('#a8703f', .7, wear=.8), axis='x', bevel=.03)
        for k in range(5): ring(7.42 + k * .125, 17.3, .56, .33, .075, mat('#2f7f78', .5), axis='x')
        box(8.95, 17.2, 0, 1.2, .6, .5, mat('#b5502b', .5, wear=.7), .06); box(8.95, 17.2, .48, 1.24, .64, .12, mat('#8f3d22', .5, wear=.6), .04); pipe([(8.65, 17.2, .6), (8.65, 17.2, .82), (9.25, 17.2, .82), (9.25, 17.2, .6)], .04, 'steel', .08); box(8.95, 16.88, .38, .16, .05, .2, br, .02)
    # half as large again, out of the corner far enough to be seen on a phone
    for s in (-1, 1): place(group(rail, s) + group(sand if s < 0 else reel_and_tools), -s * 4.5, -8.8, 0, 0, 1.5)
    return dict(ambient=('#c3a9b4', .55), air=None, alpha=True)


def front_roots():
    _front(0, 0); bark = mat('#5a4350', .95, wear=.9); rnd = random.Random(4)
    for s in (-1, 1):
        for i in range(5): x = s * (10.8 - i * .35); limb([(x + s * 1.5, 19.4, 1.9 - i * .3), (x - s * .8, 19 - i * .15, 1.2 - i * .16), (x - s * 2.3, 18.7, .3), (x - s * (3.2 + i * .35), 18.4, -.2)], .42 - i * .05, .08, bark)
        for i in range(4): rock(s * (7.0 + i * 1.2), 18.4 + rnd.random() * .5, .05, rnd.uniform(.35, .75), mat('#7d7480', .9, wear=.8), 1.2, 1, .7, seed=i + s * 3)
        for i in range(8): tuft(s * (5.9 + i * .62), 18.2 + rnd.random() * .5, mat('#9a8058', .95), rnd.uniform(.6, 1.0), i)
    for x, k in ((-6.6, .8), (-6.1, .5), (6.8, .65)): cyl(x, 18.1, 0, .11 * k, .8 * k, 'bone', bevel=0); dome(x, 18.1, .7 * k, .45 * k, mat('#c86f4c', .6, wear=.5), .7)
    return dict(ambient=('#a9a4c4', .7), air=None, alpha=True)


DOOR_CUT = _door_cut()
PLACES = dict(front_rubble=front_rubble, front_hall=front_hall, **{f'door_{n}': (lambda n=n: gate_door(n)) for n in (1, 2, 3, 4)}, front_bags=front_bags, front_roots=front_roots, near=near, mid=mid, deep=deep, approach=approach, scar=scar, airlock=airlock, silo=silo, door_shade=gate_shut)


def finish(src, dst, quality=80, bloom=.35, vig=.16):
    """A little bloom round the lights and a darker rim, then webp."""
    from PIL import Image, ImageFilter
    import numpy as np
    if 'front_' in os.path.basename(src): # a strip: cut to what is there, a little soft and a little dark
        im = Image.open(src).convert('RGBA'); top = im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()[1]; im = im.crop((0, top, im.width, im.height)).filter(ImageFilter.GaussianBlur(im.width / 1600)); a = np.asarray(im).astype('f4')
        a[..., :3] = a[..., :3] * .78 + np.array([42, 20, 38]) * .22; Image.fromarray(a.astype('u1')).save(dst, quality=quality, method=6); return os.path.getsize(dst)
    if 'door_' in os.path.basename(src) and 'shade' not in src: # laid over the hall: the hall's own light, and cut round where the frame begins
        im = Image.open(src).convert('RGBA').filter(ImageFilter.UnsharpMask(1.2, 45, 2)); a = np.asarray(im).astype('f4'); h, w = a.shape[:2]; yy, xx = np.mgrid[0:h, 0:w]; d = np.hypot(xx + .5 - w / 2, yy + .5 - h / 2)
        a[..., 3] *= np.clip(w / 2 - d, 0, 1); Image.fromarray(a.astype('u1')).save(dst, quality=quality, method=6, alpha_quality=90); return os.path.getsize(dst)
    im = Image.open(src).convert('RGB'); a = np.asarray(im).astype('f4') / 255; h, w = a.shape[:2]
    lum = a.max(axis=2, keepdims=True); hot = Image.fromarray((np.clip((lum - .72) / .28, 0, 1) * a * 255).astype('u1'))
    soft = sum(np.asarray(hot.filter(ImageFilter.GaussianBlur(w * r))).astype('f4') / 255 for r in (.006, .02, .05)) / 3
    a = 1 - (1 - a) * (1 - soft * bloom)
    yy, xx = np.mgrid[0:h, 0:w]; d = np.hypot((xx / w - .5) * 1.25, (yy / h - .5) * 1.1); k = np.clip((d - .38) / .4, 0, 1)[..., None] ** 1.5 * vig
    a = a * (1 - k) + np.array([.10, .05, .09]) * k
    out = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')).filter(ImageFilter.UnsharpMask(1.2, 45, 2)); out.save(dst, quality=quality, method=6) if dst.endswith('webp') else out.save(dst)
    return os.path.getsize(dst)


def shade(shut, wide, dst):
    """What the hall loses in light while the door is shut, as a dark veil to lay over the open hall and take away as the door goes."""
    from PIL import Image, ImageFilter
    import numpy as np
    A, B_ = (np.asarray(Image.open(f).convert('RGB').resize((400, 200), Image.LANCZOS)).astype('f4') for f in (wide, shut)); c = np.array([38, 22, 28], 'f4')
    a = np.clip(((A - B_) / np.maximum(20, A - c)).mean(axis=2), 0, .8); u0, v0, u1, v1 = DOOR_CUT; yy, xx = np.mgrid[0:200, 0:400]; q = (u1 - u0) * 200
    hole = np.hypot(xx + .5 - (u0 + u1) * 200, yy + .5 - (v0 + v1) * 100) < q; a[hole] = 0; m = np.asarray(Image.fromarray(((~hole) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(5))).astype('f4') / 255
    a = np.asarray(Image.fromarray((a * 255).astype('u1')).filter(ImageFilter.GaussianBlur(5))).astype('f4') / np.maximum(.3, m); out = np.zeros((200, 400, 4), 'u1'); out[..., :3] = c; edge = np.asarray(Image.fromarray(((~hole) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(1))).astype('f4') / 255; out[..., 3] = np.clip(a, 0, 255) * edge
    Image.fromarray(out).save(dst, quality=60, method=6, alpha_quality=100); return os.path.getsize(dst)       # with any less for the alpha the floor has steps in it


if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if '=' not in x]; kw = dict(x.split('=', 1) for x in sys.argv[1:] if '=' in x)
    from one import slot
    out = os.path.abspath(kw.get('out', '/tmp/art3d')); os.makedirs(out, exist_ok=True)
    for name in PLACES if a[0] == 'all' else a[0].split(','):
        lock = slot(); t = time.time(); kit.reset(); opts = PLACES[name]() or {}; built = time.time() - t
        shoot(name, out, samples=int(kw.get('samples', 12)), scale=float(kw.get('scale', .5)), **opts); lock.close()
        n = finish(f'{out}/{name}.png', f'{kw["pics"]}/battle_{name}.webp' if 'pics' in kw and name != 'door_shade' else f'{out}/{name}_f.png')
        if name == 'door_shade': n = shade(f'{out}/{name}_f.png', f'{kw["pics"]}/battle_airlock.webp' if 'pics' in kw else f'{out}/airlock_f.png', f'{kw["pics"]}/battle_door_shade.webp' if 'pics' in kw else f'{out}/door_shade_v.png')     # airlock first
        print(name, f'built {built:.1f}s, all {time.time() - t:.1f}s', len(bpy.data.objects), 'objects', n, 'bytes', flush=True)
