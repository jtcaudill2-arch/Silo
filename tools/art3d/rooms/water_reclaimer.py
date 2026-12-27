"""water_reclaimer: blue tanks of lit water, a settling pool with a spout running into it, and a fish to prove it is clean."""
import bpy

import kit
from props import *
from rooms.generator_hall import paint, rivets, stripes, plate, mug, extinguisher, toolbox

LOOK = dict(wall='#d6c8a8', dado='#3d7fa3', trim='#2b4c69', floor='#8ba0a8', plan='tiles', ceil='#6c7c84', fill='#fff0d6')


def water(deep, light_, strength, scale=2.2, up=True, top=1.0):
    """Lit water: deep at the bottom, pale at the top, a web of light moving through it. Goes dark with the lamps."""
    m = glow(light_, strength + .0007 * scale + (.0003 if up else 0), dark=mixc(deep, '#12202c', .45))
    if m.get('water'): return m
    m['water'] = 1; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = .08
    co = n.new('ShaderNodeTexCoord'); warp = n.new('ShaderNodeTexNoise'); warp.inputs['Scale'].default_value = 1.6
    mx = n.new('ShaderNodeMixRGB'); mx.inputs['Fac'].default_value = .28; l.new(co.outputs['Object'], warp.inputs['Vector']); l.new(co.outputs['Object'], mx.inputs[1]); l.new(warp.outputs['Color'], mx.inputs[2])
    v = n.new('ShaderNodeTexVoronoi'); v.feature = 'SMOOTH_F1'; v.inputs['Scale'].default_value = scale; v.inputs['Smoothness'].default_value = .35; l.new(mx.outputs[0], v.inputs['Vector'])
    r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .46; r.color_ramp.elements[1].position = .85; r.color_ramp.elements[0].color = (0, 0, 0, 1); l.new(v.outputs['Distance'], r.inputs['Fac'])
    g = n.new('ShaderNodeValToRGB'); g.color_ramp.elements[0].color = kit.rgb(deep); g.color_ramp.elements[1].color = kit.rgb(light_)
    if up:
        sep = n.new('ShaderNodeSeparateXYZ'); mp = n.new('ShaderNodeMapRange'); mp.inputs['From Min'].default_value = -top; mp.inputs['From Max'].default_value = top
        l.new(co.outputs['Object'], sep.inputs[0]); l.new(sep.outputs['Z'], mp.inputs['Value']); l.new(mp.outputs[0], g.inputs['Fac'])
    else: g.inputs['Fac'].default_value = .45
    add = n.new('ShaderNodeMixRGB'); add.blend_type = 'SCREEN'; add.inputs['Fac'].default_value = .55; l.new(g.outputs[0], add.inputs[1]); l.new(r.outputs[0], add.inputs[2])
    lw = n.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = .32; edge = n.new('ShaderNodeMixRGB'); edge.inputs[2].default_value = kit.rgb(deep)   # deeper at the rim, so it reads as round
    l.new(lw.outputs['Facing'], edge.inputs['Fac']); l.new(add.outputs[0], edge.inputs[1]); l.new(edge.outputs[0], b.inputs['Emission Color'])
    return m


def fish(x, y, z, s=1.0, flip=1, m='#ff8a2a'):
    f = glow(m, 1.9); ball(x, y, z, .13 * s, f, sx=1.35, sy=.6, sz=.85); slab([(x - flip * .14 * s, z), (x - flip * .32 * s, z + .13 * s), (x - flip * .27 * s, z), (x - flip * .32 * s, z - .13 * s)], y - .02, .04, f, .01)
    slab([(x - flip * .06 * s, z + .09 * s), (x + flip * .04 * s, z + .09 * s), (x - flip * .08 * s, z + .2 * s)], y - .02, .03, f, .01); ball(x + flip * .1 * s, y - .07 * s, z + .025 * s, .028 * s, 'ink')


def aquarium(x, tier, r=1.12, y=2.95, z=.5, h=2.35, swim=True):
    """The hero: a glass column of clean water in a blue iron frame."""
    blue = paint('#2f7fc0', tier, dull='#4a5a66'); br = mat('brass', .28, .7, wear=.2) if tier > 1 else mat('copper', .4, .5, wear=.5); st = (1.0, 1.25, 1.5)[tier - 1]
    cyl(x, y, 0, r + .28, .2, mat('concrete_dark', .8, wear=.6)); cyl(x, y, .18, r + .14, z - .08, blue, bevel=.1); cyl(x, y, z + .08, r + .18, .1, br)
    cyl(x, y, z + .12, r * .93, h - .32, water('#0f72b6', '#7df0ea', st, 1.7), bevel=0); cyl(x, y, z + h - .2, r * .93, .025, glow('#d8fbff', 1.6), bevel=0)
    cyl(x, y, z + .1, r, h, glass('#dff8ff', .07), bevel=0); box(x - r * .46, y - r * .84, z + .4, .07, .02, h - .9, glow('#e9fdff', 1.9), .01, 30); box(x - r * .33, y - r * .9, z + .75, .035, .02, h - 1.5, glow('#e9fdff', 1.6), .01, 20)
    for k in range(6):
        a = math.radians(-8 - k * 33); cyl(x + math.cos(a) * (r + .05), y + math.sin(a) * (r + .05), z + .1, .06, h, blue) if k in (0, 5) or r > 1.3 and k in (2, 3) else None
    ring(x, y, z + h * .52, r + .03, .045, br, axis='z')
    cyl(x, y, z + h + .02, r + .18, .12, br); cyl(x, y, z + h + .1, r + .1, .26, blue, bevel=.08); dome(x, y, z + h + .33, r + .02, blue, .36); cyl(x, y, z + h + .66, .22, 1.2, blue)
    rivets([(x + (r + .19) * math.cos(q), y - (r + .19) * math.sin(q), k) for k in (z + .13, z + h + .08) for q in [i * .3 + .1 for i in range(10)]], .035, 'steel')
    rnd = random.Random(int(x * 7)); bub = glow('#e6feff', 2.0)
    for i in range(12): ball(x + rnd.uniform(-.7, .7) * r, y - r * .78 - .1 * rnd.random(), z + rnd.uniform(.3, h - .4), rnd.uniform(.02, .055), bub)
    if swim: fish(x + .2, y - r * .9, z + h * .62, 1.6); fish(x - .38, y - r * .9, z + h * .36, 1.2, -1, '#ffd34d') if tier > 1 else None; fish(x + .45, y - r * .8, z + h * .27, 1.1, -1) if tier > 2 else None
    light(x, y - r - .5, z + h * .55, (14, 20, 28)[tier - 1], '#86dcf4', .8, 'POINT'); mark('bubble', x, y - r, z + .3, r * .75, 'sky')


def steel_tank(x, tier, c='teal', r=.78, h=2.35, y=3.05):
    """A riveted tank with a slot of water showing and a wheel to turn."""
    m = paint(c, tier, dull='#5a5a56'); br = mat('brass', .28, .7) if tier == 3 else mat('steel_dark', .4, .4, wear=.4)
    for a in (.7, 2.44): box(x + math.cos(a) * r * .8, y - math.sin(a) * r * .75, 0, .18, .18, .6, 'steel_dark', .03)
    dome(x, y, .62, r, m, .35).rotation_euler = (math.pi, 0, 0); cyl(x, y, .55, r, h, m, bevel=.03); dome(x, y, .54 + h, r, m, .5)
    for z in (.62, .5 + h): cyl(x, y, z - .05, r + .045, .12, br)
    rivets([(x + (r + .05) * math.cos(q), y - (r + .05) * math.sin(q), z) for z in (.63, .51 + h) for q in [i * .39 for i in range(9)]], .035, 'steel')
    box(x, y - r + .04, 1.15, .42, .16, h - .85, mat('brass', .3, .7, wear=.3), .09); box(x, y - r - .03, 1.23, .25, .06, h - 1.01, water('#1478b4', '#8ff0ea', 1.3, 3.1, top=.7), .05); [box(x + .19, y - r - .05, 1.35 + i * .2, .07, .02, .03, 'ink', 0) for i in range(6)]
    cyl(x, y, .5 + h + r * .45, .16, 1.3, mat('steel', .3, .5, wear=.3)); mark('bubble', x, y - r - .05, 1.3, .3, 'sky')


def pool(x0, x1, tier, y0=2.25, y1=4.05, h=.84):
    """The settling pool: tiled sides, bright water, a grating over one end, a duck on it."""
    w = x1 - x0; x = (x0 + x1) / 2; tile = paint('#3f93bd', tier, dull='#5f7076'); rim = mat('cream', .4, wear=.4, coat=.3)
    box(x, y0 + .1, 0, w, .22, h, tile, .04); box(x0 + .1, (y0 + y1) / 2, 0, .22, y1 - y0, h, tile, .04); box(x1 - .1, (y0 + y1) / 2, 0, .22, y1 - y0, h, tile, .04)
    seam = mat('#24506e', .8); n = round(w / .42)
    for i in range(1, n): box(x0 + w * i / n, y0 - .012, .02, .025, .02, h - .06, seam, 0)
    for z in (.32, .62): box(x, y0 - .012, z, w - .04, .02, .025, seam, 0)
    n = max(2, round(w / 1.5)); pw = (w - .3) / n                # windows in the front, so the water shows
    for i in range(n):
        q = x0 + .15 + pw * (i + .5); box(q, y0 + .0, .17, pw - .16, .1, h - .3, rim, .1); box(q, y0 - .045, .23, pw - .3, .05, h - .42, water('#0f72b6', '#7df0ea', (1.0, 1.2, 1.4)[tier - 1], 2.0, top=.3), .07)
        rnd = random.Random(i)
        for k in range(4): ball(q + rnd.uniform(-.4, .4) * pw * .8, y0 - .075, .32 + rnd.random() * .3, rnd.uniform(.015, .04), glow('#e6feff', 2.0))
    box(x, y0 + .05, h, w + .1, .26, .1, rim, .04); [box(q, (y0 + y1) / 2, h, .34, y1 - y0 + .1, .1, rim, .04) for q in (x0 + .1, x1 - .1)]
    box(x, (y0 + y1) / 2, h - .18, w - .3, y1 - y0 - .2, .24, water('#1f8ac4', '#7ff0ec', (1.0, 1.2, 1.4)[tier - 1], 1.5, up=False), 0)
    g = mat('steel', .35, .5, wear=.4)
    for i in range(7): box(x1 - .3 - i * .16, (y0 + y1) / 2, h + .06, .05, y1 - y0 - .1, .05, g, .01)
    for yy in (y0 + .3, (y0 + y1) / 2, y1 - .2): box(x1 - .8, yy, h + .05, 1.2, .05, .05, g, .01)
    dx = x0 + w * .3; dy = y0 + .45; yel = mat('#ffd02e', .4, coat=.5); ball(dx, dy, h + .03, .17, yel, sx=1.25, sz=.75); ball(dx + .13, dy - .02, h + .2, .11, yel); cyl(dx + .25, dy - .02, h + .19, .04, .1, 'orange', axis='x', r2=.015); ball(dx + .17, dy - .11, h + .23, .018, 'ink')
    light(x, y0 + .7, h + .9, 5 * w, '#8fe2f6', w * .6, aim=(x, 4.2, 1.6)); mark('bubble', x, (y0 + y1) / 2, h, w * .35, 'sky')


def pour(x, z0, z1, y, r=.1):
    """Water falling from a spout."""
    f = glow('#a9ecfa', 1.7); cyl(x, y, z1, r * 1.25, z0 - z1, f, r2=r, bevel=0); cyl(x - r * .35, y - r * .9, z1, r * .25, z0 - z1, glow('#f2feff', 2.6), bevel=0)
    rnd = random.Random(int(x * 9))
    for i in range(9): a = i * .7; ball(x + math.cos(a) * r * rnd.uniform(1.2, 2.6), y - abs(math.sin(a)) * r * 2, z1 + rnd.uniform(0, .12), rnd.uniform(.04, .09), glow('#dffaff', 1.6))
    mark('drip', x, y - r, z0, .15, 'sky')


def header(x0, x1, tier, z=3.2, y=3.3, r=.5, spouts=(.3,)):
    """A long tank slung under the ceiling, spouts beneath it."""
    b = paint('#2f7fc0', tier, dull='#4a5a66'); br = mat('brass', .28, .7, wear=.3); x = (x0 + x1) / 2
    cyl(x, y, z, r, x1 - x0, b, axis='x', bevel=.16)
    for s in (x0 + .5, x1 - .5): cyl(s, y, z, r + .04, .14, br, axis='x'); box(s, y, z + r - .05, .12, .12, H - z - r + .1, 'steel_dark', .02)
    box(x, y - r + .03, z - .13, (x1 - x0) * .42, .12, .3, br, .08); box(x, y - r - .025, z - .07, (x1 - x0) * .42 - .14, .05, .18, water('#1478b4', '#8ff0ea', 1.3, 2.7, up=False), .05)
    for f in spouts:
        q = x0 + (x1 - x0) * f; cyl(q, y - .15, z - r - .22, .15, .35, br); cyl(q, y - .15, z - r - .28, .19, .1, br); wheel(q, y - .32, z - r - .02, .17); pour(q, z - r - .26, .86, y - .15)


def jars(x, tier, z=1.75, y=DEPTH - .25):
    """The same water four times over, brown to clear."""
    box(x, y, z, 1.7, .45, .08, mat('wood', .6, wear=.5), .02); [box(x + s * .7, y + .1, z - .2, .07, .25, .2, 'steel_dark', .02) for s in (-1, 1)]
    for i, c in enumerate(('#8a6a35', '#9fa04a', '#6cc3b0', '#8fe6ff')):
        q = x - .6 + i * .4; cyl(q, y - .04, z + .08, .13, .34, liquid(c, 1.1 + .25 * i), bevel=.03); cyl(q, y - .04, z + .42, .1, .08, 'wood_dark')


def pump(x, y=2.6, tier=1, c='red', flip=1):
    p = paint(c, tier); d = mat('steel_dark', .4, .4, wear=.4); box(x, y, 0, 1.3, .7, .16, 'concrete_dark', .04); cyl(x - flip * .25, y, .55, .3, .75, p, axis='x', bevel=.08)
    for k in range(4): cyl(x - flip * (.5 - k * .14), y, .55, .33, .05, d, axis='x')
    cyl(x + flip * .4, y, .55, .38, .28, mat('steel', .3, .5, wear=.3), axis='y', bevel=.08); cyl(x + flip * .4, y - .16, .55, .16, .1, 'brass', axis='y')
    pipe([(x + flip * .4, y, .8), (x + flip * .4, y, 1.25), (x + flip * .4, DEPTH, 1.25)], .11, d, bend=.2)


def mains(W, tier, wheels):
    """Blue mains high on the wall, a red wheel here and there."""
    b = mat('#2f7fc0', .35, .3, wear=.35); pipe([(0, 3.8, 3.98), (W, 3.8, 3.98)], .12, b); pipe([(0, 3.95, 3.62), (W, 3.95, 3.62)], .07, mat('copper', .3, .6, wear=.3))
    for i in range(round(W / 1.6)): cyl(.8 + i * 1.6, 3.8, 3.98, .17, .1, 'brass', axis='x')
    for x in wheels: cyl(x, 3.75, 3.62, .16, .2, 'brass', axis='x'); wheel(x, 3.72, 3.62, .24)


def build(bays, tier):
    W, t = shell(bays, LOOK, tier); lamp = dict(color='#ffe3b4', power=(62, 72, 84)[tier - 1])
    if bays == 1:
        mains(W, tier, [3.85]); aquarium(2.35, tier); steel_tank(4.75, tier, r=.72); bell_lamp(3.75, 1.7, .55, shade='blue', power=80)
        post(1.15, 'tend'); post(3.75, 'read', flip=True); post(5.3, 'tend', flip=True)
    elif bays == 2:
        mains(W, tier, [3.75, 6.15]); aquarium(2.5, tier); steel_tank(4.95, tier)
        pool(7.75, 11.75, tier); header(8.0, 11.5, tier, spouts=(.22,) if tier < 3 else (.22, .62))
        bell_lamp(3.8, 1.7, .55, shade='blue', power=80); bell_lamp(7.1, 1.7, .55, shade='blue', power=70); tube_lamp(10.2, 1.4, 1.8, **lamp) if tier == 3 else None
        jars(6.75, tier, 1.75, DEPTH - .5); plate('WATER', 6.4, DEPTH - .4, 2.75, .26, 'white', 'blue')
        post(1.2, 'tend'); post(3.7, 'read', flip=True); post(5.1, 'tend'); post(7.5, 'work'); post(10.0, 'read', flip=True); post(11.6, 'work', flip=True)
        front(toolbox, 4.4, .3, 0, 'red', .85)
    elif bays == 3:
        mains(W, tier, [3.75, 6.1, 13.0]); aquarium(2.5, tier); steel_tank(4.95, tier); pool(6.95, 12.25, tier); header(7.3, 11.9, tier, spouts=(.2, .8) if tier > 1 else (.2,))
        steel_tank(14.0, tier, '#2f7fc0' if tier > 1 else 'olive', .7); aquarium(16.75, tier)
        for x in (3.8, 15.4): bell_lamp(x, 1.7, .55, shade='blue', power=80)
        tube_lamp(9.6, 1.4, 2.6, **lamp)
        post(1.2, 'tend'); post(3.75, 'read'); post(5.4, 'tend', flip=True); post(7.1, 'work'); post(9.6, 'read'); post(12.0, 'work', flip=True); post(13.9, 'tend'); post(15.35, 'read', flip=True); post(18.0, 'tend', flip=True)
        front(toolbox, 4.6, .3, 0, 'red', .85)
    else:
        mains(W, tier, [3.75, 6.1, 19.5, 21.9]); aquarium(2.5, tier); steel_tank(4.95, tier); pool(7.0, 11.6, tier); header(7.3, 11.3, tier, spouts=(.2, .75) if tier > 1 else (.2,))
        steel_tank(12.8, tier, 'steel_blue', .75, y=2.95); pool(14.0, 18.6, tier); header(14.3, 18.3, tier, spouts=(.8, .25) if tier > 1 else (.8,)); steel_tank(20.65, tier, r=.78); aquarium(23.1, tier)
        for x in (3.8, 21.85): bell_lamp(x, 1.7, .55, shade='blue', power=80)
        for x in (9.3, 16.3): tube_lamp(x, 1.4, 2.6, **lamp)
        post(1.2, 'tend'); post(3.75, 'read'); post(5.4, 'tend', flip=True); post(7.1, 'work'); post(9.2, 'read'); post(11.2, 'work', flip=True)
        post(14.3, 'work'); post(16.2, 'talk'); post(18.4, 'work', flip=True); post(20.2, 'tend'); post(21.8, 'read', flip=True); post(24.4, 'tend', flip=True)
