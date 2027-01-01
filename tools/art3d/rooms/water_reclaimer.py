"""water_reclaimer: a copper globe of lit water, a row of tanks, and a long pool with falls and a water wheel turning over it."""
import bpy

import kit
from props import *
from rooms.generator_hall import paint, rivets, toolbox
from rooms.residences import many

TEAL = '#238f92'
DULL = '#5f625a'
SEA = {1: ('#2d6f68', '#86c9ae'), 2: ('#0e7a96', '#72ecdf'), 3: ('#0a86a4', '#8dfff0')}      # deep and pale water: cloudy, clean, bright


def sea(tier, scale=2.0, up=True, top=1.0, k=1.0): return water(*SEA[tier], (.75, 1.15, 1.4)[tier - 1] * k, scale, up, top)


def copper(tier): return mat({1: '#97664c', 2: '#c4703f', 3: '#d57d42'}[tier], .42 - .06 * tier, .3, wear=(.9, .45, .2)[tier - 1], coat=.12 * tier)


def brass(tier): return mat('#8a8066' if tier == 1 else 'brass', .32, .55, wear=(.8, .3, .1)[tier - 1])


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


def globe(x, tier, r=1.92, y=3.0, z=2.3):
    """The landmark: a riveted copper ball with a great round window, and what swims behind it."""
    cu, br = copper(tier), brass(tier); te = paint(TEAL, tier, dull=DULL)
    cyl(x, y, 0, 1.55, .22, mat('concrete_dark', .8, wear=.6)); cyl(x, y, .2, 1.3, .42, te, r2=1.0, bevel=.06)
    for a in (-2.6, -.54): pipe([(x + math.cos(a) * 1.75, y + math.sin(a) * .9, 0), (x + math.cos(a) * 1.35, y + math.sin(a) * .7, 1.3)], .1, te); cyl(x + math.cos(a) * 1.75, y + math.sin(a) * .9, 0, .2, .1, te)
    ball(x, y, z, r, cu); ring(x, y, z, r + .01, .07, br, axis='z')
    cyl(x, y, z + r - .16, .52, .2, te); cyl(x, y, z + r - .02, .3, .5, cu)
    # the window: a lens of water standing a little proud of the ball
    R = (.98, 1.38, 1.5)[tier - 1]; d = .45; a = math.sqrt(r * r - R * R); q = math.sqrt((a - d) ** 2 + R * R); wy = y - d
    ball(x, wy, z, q, sea(tier, 1.5, top=1.1)); ring(x, y - a, z, R + .06, .13, br); ring(x, y - a + .03, z, R + .2, .07, te if tier < 3 else cu)
    rivets([(x + math.cos(k * math.tau / 20) * (R + .07), y - a - .11, z + math.sin(k * math.tau / 20) * (R + .07)) for k in range(20)], .045, 'steel' if tier < 3 else 'cream')
    f = lambda dx, dz: wy - math.sqrt(max(.05, q * q - dx * dx - dz * dz)) - .05      # just in front of the water
    hi = glow('#eefffb', 1.8); pipe([(x + math.cos(t) * R * .8, f(math.cos(t) * R * .8, math.sin(t) * R * .8), z + math.sin(t) * R * .8) for t in [math.radians(118 + 7 * i) for i in range(8)]], .035, hi, .01)
    rnd = random.Random(4); bub = glow('#e6fffb', 1.8)
    for i in range((7, 13, 18)[tier - 1]): dx, dz = rnd.uniform(-.6, .6) * R, rnd.uniform(-.75, .75) * R; ball(x + dx, f(dx, dz), z + dz, rnd.uniform(.025, .065), bub)
    if tier == 1:     # a patch, and bars over the glass
        for k in (-1, 1): box(x + k * .36, y - a - .12, z - R, .07, .06, R * 2, 'steel_dark', .02)
        box(x + 1.05, y - 1.42, z + .75, .62, .08, .46, mat('steel', .5, .3, wear=.9), .03, rot=40, tilt=14)
    else:
        for dx, dz, k, fl, c in ((.38, .38, 1.9, 1, '#ff8a2a'), (-.42, -.34, 1.5, -1, '#ffd34d'), (.55, -.55, 1.3, -1, '#ff6f4a'), (-.5, .5, 1.1, 1, '#ffb04a'))[:2 if tier == 2 else 4]: fish(x + dx, f(dx, dz) - .06, z + dz, k, fl, c)
        if tier == 3:
            for dx, h, c in ((-.75, .55, '#5fc46a'), (-.55, .8, '#3f9b58'), (.72, .6, '#5fc46a'), (.9, .4, '#3f9b58')): pipe([(x + dx + .06 * math.sin(t * 2.2), f(dx, -1.05 + t * h * .25), z - 1.12 + t * h * .25) for t in range(5)], .045, glow(c, .8), .05)
    light(x, y - r - .9, z + .1, (12, 24, 32)[tier - 1], '#8fefe2', .9, 'POINT'); mark('bubble', x, y - r, z - .3, R * .7, SEA[tier][1])
    lx = x + 2.12        # a ladder up to the hatch
    for s in (-1, 1): box(lx + s * .2, 2.75, 0, .07, .07, 3.5, br, .02)
    for k in range(8): cyl(lx, 2.75, .35 + k * .42, .035, .4, br, axis='x')


def drum(x, r, h, tier, c='copper', y=3.1, window=True):
    """A standing tank with a slot of water showing."""
    m = copper(tier) if c == 'copper' else paint(c, tier, dull=DULL); br = brass(tier) if c == 'copper' else copper(tier)
    cyl(x, y, 0, r + .1, .16, 'concrete_dark'); cyl(x, y, .14, r, h, m, bevel=.04); dome(x, y, .13 + h, r, m, .5)
    for z in (.3, h * .97): cyl(x, y, z, r + .05, .13, br)
    rivets([(x + (r + .06) * math.cos(q), y - (r + .06) * math.sin(q), z) for z in (.37, h * .97 + .07) for q in [i * .39 for i in range(9)]], .038, 'steel')
    if window: box(x, y - r + .04, .62, .52, .16, h - .85, br, .1); box(x, y - r - .03, .71, .33, .06, h - 1.03, sea(tier, 2.6, top=.8), .06); mark('bubble', x, y - r - .05, .9, .3, SEA[tier][1])
    cyl(x, y, .13 + h + r * .45, .15, H - .1 - h - r * .45, copper(tier) if c != 'copper' else mat('teal', .35, .3, wear=.4))


def pool(x0, x1, tier, y0=2.2, y1=4.05, h=.86):
    """A long tiled pool, windows along its front so the water shows."""
    w = x1 - x0; x = (x0 + x1) / 2; tile = paint(TEAL, tier, dull=DULL); rim = mat('#c9bfa2' if tier == 1 else 'cream', .4, wear=.7 if tier == 1 else .25, coat=.3)
    box(x, y0 + .1, 0, w, .22, h, tile, .04)
    for q in (x0 + .1, x1 - .1): box(q, (y0 + y1) / 2, 0, .22, y1 - y0, h, tile, .04); box(q, (y0 + y1) / 2, h, .36, y1 - y0 + .1, .1, rim, .04)
    n = round(w / .3); c = [mat(mixc(TEAL, 'cream', k), .4, wear=(.7, .3, .15)[tier - 1]) for k in (.7, .12)]
    many([(x0 + w * (i + .5) / n, y0 - .02, .075 + j * .71, w / n * .94, .03, .13, 0, (i + j) % 2) for i in range(n) for j in range(2)], c, .008)
    n = round(w / 1.45); pw = (w - .3) / n; bub = glow('#e6fffb', 1.8)
    for i in range(n):
        q = x0 + .15 + pw * (i + .5); box(q, y0, .16, pw - .16, .1, h - .28, copper(tier), .1)
        if tier == 1 and i % 3 == 1: box(q, y0 - .06, .22, pw - .3, .05, h - .4, mat('steel', .5, .3, wear=.9), .03); continue
        box(q, y0 - .045, .22, pw - .3, .05, h - .4, sea(tier, 2.0, top=.3), .07); rnd = random.Random(i)
        for k in range(4): ball(q + rnd.uniform(-.4, .4) * pw * .8, y0 - .075, .32 + rnd.random() * .3, rnd.uniform(.02, .045), bub)
        if tier == 3 and i % 2 == 0: fish(q + .1, y0 - .08, .5, 1.05, 1 if i % 4 else -1, ('#ff8a2a', '#ffd34d')[i % 4 // 2])
    box(x, y0 + .05, h, w + .1, .28, .1, rim, .04); box(x, (y0 + y1) / 2, h - .16, w - .3, y1 - y0 - .2, .24, sea(tier, 1.5, False), 0)
    light(x - w / 4, y0 + .7, h + .9, 3 * w, '#8fefe2', w * .4, aim=(x - w / 4, 4.2, 1.6)); light(x + w / 4, y0 + .7, h + .9, 3 * w, '#8fefe2', w * .4, aim=(x + w / 4, 4.2, 1.6)); mark('bubble', x, (y0 + y1) / 2, h, w * .3, SEA[tier][1])


def duck(x, y, z, s=1.0):
    yel = mat('#ffd02e', .4, coat=.5); ball(x, y, z + .03 * s, .19 * s, yel, sx=1.3, sz=.75); ball(x + .15 * s, y - .02, z + .22 * s, .12 * s, yel); cyl(x + .29 * s, y - .02, z + .21 * s, .045 * s, .11 * s, 'orange', axis='x', r2=.015); ball(x + .19 * s, y - .12 * s, z + .25 * s, .02 * s, 'ink')


def lily(x, y, z, s=1.0, bloom=True):
    for dx, dy, r in ((0, 0, .3), (.4, .16, .22), (-.34, .2, .2)): cyl(x + dx * s, y + dy * s, z, r * s, .03, mat('#5fb04f', .5, coat=.3), bevel=.01)
    if bloom: [ball(x + math.cos(k * 1.05) * .09 * s, y - .05 + math.sin(k * 1.05) * .07 * s, z + .1 * s, .085 * s, mat('#f7b6c8', .5), sx=.6, sy=.6, sz=1.3) for k in range(6)]; ball(x, y - .05, z + .13 * s, .06 * s, 'yellow')


def pour(x, z0, z1, y, tier, r=.17):
    """Water falling from a spout."""
    f = glow(SEA[tier][1], 1.35); cyl(x, y, z1, r * 1.3, z0 - z1, f, r2=r, bevel=0); foam = glow('#f0fffb', 1.9)
    for dx, q in ((-.45, .2), (.3, .12)): cyl(x + r * dx, y - r * .95, z1, r * q, z0 - z1, foam, bevel=0)
    rnd = random.Random(int(x * 9)); [ball(x + math.cos(i * .7) * r * rnd.uniform(1.0, 2.4), y - abs(math.sin(i * .7)) * r * 2, z1 + rnd.uniform(0, .12), rnd.uniform(.05, .11), foam) for i in range(11)]
    mark('drip', x, y - r, z0, .15, SEA[tier][1])


def header(x0, x1, tier, spouts, z=3.3, y=3.3, r=.52):
    """A long tank slung under the ceiling, spouts beneath it."""
    b = copper(tier); br = brass(tier); te = paint(TEAL, tier, dull=DULL); x = (x0 + x1) / 2; w = x1 - x0; cyl(x, y, z, r, w, b, axis='x', bevel=.18)
    for k in range(3): s = x0 + .45 + (w - .9) * k / 2; cyl(s, y, z, r + .05, .16, te, axis='x'); box(s, y, z + r - .05, .12, .12, H - z - r + .1, 'steel_dark', .02)
    for k in (-1, 1): q = x + k * w * .235; box(q, y - r + .03, z - .14, w * .32, .12, .3, br, .1); box(q, y - r - .025, z - .08, w * .32 - .14, .05, .18, sea(tier, 2.7, False), .06)
    for q in spouts: cyl(q, y - .15, z - r - .22, .2, .35, br); cyl(q, y - .15, z - r - .3, .25, .1, br); wheel(q, y - .36, z - r + .02, .2); pour(q, z - r - .26, .88, y - .15, tier)


def mill(x, tier, z=1.98, y=3.0, r=1.62):
    """A water wheel, fed from a trough above it. Buckets all round, turning in the pool."""
    wd = mat({1: '#86694e', 2: '#a8703f', 3: '#b87a42'}[tier], .55, wear=(.9, .45, .2)[tier - 1]); br = brass(tier); cu = copper(tier); n = 14
    for s in (-1, 1):
        yy = y + s * .42; ring(x, yy, z, r, .1, wd); ring(x, yy, z, r * .7, .06, wd); cyl(x, yy, z, .3, .12, br, axis='y')
        for k in range(8): a = k * math.pi / 4 + .2; pipe([(x + math.cos(a) * .2, yy, z + math.sin(a) * .2), (x + math.cos(a) * r, yy, z + math.sin(a) * r)], .065, wd)
    cyl(x, y, z, .13, 1.7, 'steel_dark', axis='y'); cyl(x, y - .56, z, .16, .1, cu, axis='y')
    for k in range(n):
        a = k * math.tau / n
        if tier == 1 and k in (3, 9): continue
        o = box(x + math.cos(a) * r, y, z + math.sin(a) * r - .035, .44, .86, .07, wd, .02); o.rotation_euler.y = -a - .5
    for s in (-1, 1): pipe([(x + s * 1.0, 2.35, .9), (x, 2.42, z)], .1, paint(TEAL, tier, dull=DULL))
    cyl(x, 2.36, z, .24, .1, br, axis='y')
    for q, w_ in ((-.2, .1), (.1, .12)): pipe([(x + math.cos(t) * (r + .13), y + q, z + math.sin(t) * (r + .13)) for t in [math.radians(78 - 9 * i) for i in range(13)]], w_, glow(SEA[tier][1], 1.35), .01)      # water on its way round
    foam = glow('#f0fffb', 1.8); rnd = random.Random(8); [ball(x + rnd.uniform(-1.0, 1.3), 2.75 + rnd.uniform(-.2, .3), .92 + rnd.random() * .1, rnd.uniform(.05, .12), foam) for _ in range(16)]
    mark('drip', x + r, y - .4, z, .2, SEA[tier][1])


def flume(x0, x1, tier, z=3.78, y=3.0):
    """The trough that carries water from the long tank to the wheel."""
    cu = copper(tier); box((x0 + x1) / 2, y, z, x1 - x0, .6, .06, cu, .02); [box((x0 + x1) / 2, y + s * .3, z, x1 - x0, .06, .26, cu, .02) for s in (-1, 1)]; box((x0 + x1) / 2, y, z + .14, x1 - x0, .54, .04, sea(tier, 2.0, False), 0)
    for q in (x0 + .3, x1 - .3): box(q, y, z + .2, .06, .7, H - z - .2, 'steel_dark', .02)
    f = glow(SEA[tier][1], 1.35); pipe([(x1 - .05, y - .1, z + .13), (x1 + .22, y - .1, z + .08), (x1 + .3, y - .1, z - .35)], .12, f, .2)


def drop_sign(x, z, tier, r=.5):
    """An enamel plate with a drop of water on it."""
    y = DEPTH - .05; cyl(x, y, z, r, .1, paint(TEAL, tier, dull=DULL), axis='y'); ring(x, y - .06, z, r * .92, .035, brass(tier)); m = glow('#a8fff2', 1.9, dark='#8ab8b0') if tier == 3 else mat('#d8f2ea', .4)
    slab([(x + r * .42 * math.cos(t), z - r * .16 + r * .42 * math.sin(t)) for t in [math.radians(158 + 224 * i / 18) for i in range(19)]] + [(x, z + r * .72)], y - .1, .04, m, .02)
    if tier == 3: light(x, y - .7, z, 9, '#8fefe2', .5); mark('blink', x, y - .1, z, r, '#a8fff2')


def valves(x0, x1, tier):
    """Copper pipe up, over and down, with wheels big enough to need both hands."""
    cu, br = copper(tier), brass(tier); te = paint(TEAL, tier, dull=DULL); y = 3.72; xs = [x0 + (x1 - x0) * k / 2 for k in range(3)]
    pipe([(xs[0] - 1.3, y, .62), (xs[0], y, .62), (xs[0], y, 2.9), (xs[1], y, 2.9), (xs[1], y, .62), (xs[2], y, .62), (xs[2], y, 2.9), (xs[2] + 1.0, y, 2.9)], .2, cu, .4)
    for i, q in enumerate(xs):
        for z in (1.0, 2.2): cyl(q, y, z, .28, .12, br)
        cyl(q, y - .1, 1.72, .27, .5, te, axis='y'); wheel(q, y - .36, 1.72, .44, 'red' if tier > 1 or i != 1 else 'steel')
        box(q, DEPTH - .1, .34, .5, .16, .12, 'steel_dark', .03)
    for i, q in enumerate(((xs[0] + xs[1]) / 2, (xs[1] + xs[2]) / 2)): gauge(q, y - .05, 2.9, .27, (-50, 40)[i]); cyl(q, y, 2.9, .24, .1, br, axis='x')


def pump(x, y=2.7, tier=1, flip=1):
    p = paint('red', tier); d = mat('steel_dark', .4, .4, wear=.4); box(x, y, 0, 1.3, .7, .16, 'concrete_dark', .04); cyl(x - flip * .25, y, .55, .3, .75, p, axis='x', bevel=.08)
    for k in range(4): cyl(x - flip * (.5 - k * .14), y, .55, .33, .05, d, axis='x')
    cyl(x + flip * .4, y, .55, .38, .28, brass(tier), axis='y', bevel=.08); cyl(x + flip * .4, y - .16, .55, .16, .1, 'steel', axis='y')


def jars(x, tier, z=1.85, y=DEPTH - .25):
    """The same water four times over, brown to clear."""
    box(x, y, z, 1.7, .45, .08, mat('wood', .6, wear=.5), .02); [box(x + s * .7, y + .1, z - .2, .07, .25, .2, 'steel_dark', .02) for s in (-1, 1)]
    for i, c in enumerate(('#8a6a35', '#9fa04a', '#6cc3b0', '#8fffee')): q = x - .6 + i * .4; cyl(q, y - .04, z + .08, .14, .38, liquid(c, 1.1 + .25 * i), bevel=.03); cyl(q, y - .04, z + .46, .11, .08, 'wood_dark')


def reeds(x, y, s=1.0):
    cyl(x, y, 0, .3 * s, .45 * s, mat('copper', .4, .4, wear=.3), r2=.36 * s); cyl(x, y, .42 * s, .32 * s, .03, 'soil')
    for i in range(9): a = i * 2.4; pipe([(x + math.cos(a) * .1, y + math.sin(a) * .1, .4 * s), (x + math.cos(a) * .16 * s, y + math.sin(a) * .1, (1.1 + .12 * (i % 3)) * s), (x + math.cos(a) * .45 * s, y + math.sin(a) * .2, (1.7 + .2 * (i % 3)) * s)], .035, mat(['green', 'leaf', 'moss'][i % 3], .6), .4)
    for dx, h in ((-.1, 2.0), (.13, 2.25), (.02, 1.75)): cyl(x + dx, y - .05, .4, .018, (h - .4) * s, 'moss'); cyl(x + dx, y - .05, h * s, .06, .34 * s, mat('#7a4a2c', .8), bevel=.05)


def build(bays, tier):
    look = dict(wall=('#97aaa9', '#84c3cc', '#9fdde0')[tier - 1], dado=('#55707a', '#24717f', '#22808c')[tier - 1], trim=('#3b525c', '#1c4c5c', '#1c5766')[tier - 1], floor=('#747f80', '#86aeb0', '#a6cfcf')[tier - 1], plan='tiles', ceil=('#5f6c70', '#5b969f', '#78b5bc')[tier - 1], fill='#f2ecd0')
    W, t = shell(bays, look, tier, dado=1.1, beams=False)
    if tier == 3: best(W, ('#e6f3ee', '#2f9aa6'))
    for x in (.14, W - .14): box(x, DEPTH - .16, 0, .28, .32, H, mat(t['trim'], .6, wear=.4), .05)
    cu, br = copper(tier), brass(tier)       # two mains run the whole length of the floor
    pipe([(.2, 3.85, 4.12), (W - .2, 3.85, 4.12)], .15, cu); pipe([(.2, 4.0, 3.72), (W - .2, 4.0, 3.72)], .08, mat('teal' if tier > 1 else 'steel', .35, .3, wear=.4))
    for i in range(18): cyl(1.2 + i * 2.13, 3.85, 4.12, .2, .12, br, axis='x')
    if tier > 1:      # a band of tiles along the wall, and lamps over it at the last
        n = round(W / .26); k = tier - 1
        many([(W * (i + .5) / n, DEPTH - .03, 1.36 + j * .25, .23, .05, .22, 0, (i + j) % 2 if tier == 2 else (0 if (i // 2 + j) % 3 else 2)) for i in range(n) for j in range(k)], [mat('#dff3ea', .3, coat=.4), mat(TEAL, .3, coat=.4), mat('copper', .35, .3)], .01)
    if tier == 3: [cage_lamp(q, 2.7, power=16) for q in (1.7, 7.65, 28.68 - 7.4, 36.9)]
    globe(4.6, tier); valves(8.7, 11.1, tier); drop_sign(28.68, 3.05, tier, .44); pump(9.9, 2.75, tier)
    drum(13.0, .82, 2.75, tier, TEAL); drum(14.85, .74, 2.2, tier); drum(16.5, .66, 1.65, tier, TEAL)
    x0, x1 = 21.4, 33.6; pool(x0, x1, tier); header(21.7, 27.9, tier, {1: (24.8,), 2: (22.9, 26.7), 3: (22.7, 24.8, 26.9)}[tier]); mill(31.0, tier); flume(27.6, 30.55, tier)
    drum(35.55, 1.05, 2.55, tier, 'copper'); jars(28.75, tier)
    duck(28.4, 2.75, .97, 1.0)
    if tier > 1: lily(29.3, 2.5, .95, .8, tier == 3)
    if tier == 3:
        duck(27.75, 2.62, .96, .62); duck(28.95, 2.95, .96, .6); lily(23.8, 2.55, .95, 1.0); lily(33.0, 2.5, .95, .8)
        for q in (.95, 7.6, 12.0, 37.3): reeds(q, 2.75 if q != 7.6 else 3.3, .95)
    for q, c in ((7.35, 'amber'), (12.0, 'amber'), (33.7, 'amber')): bell_lamp(q, 1.6, .62, power=(50, 66, 72)[tier - 1], shade='steel_dark' if tier == 1 else 'copper' if tier == 2 else 'brass')
    for q in (3.6, 9.8, 14.6, 23.6, 28.6, 34.4): light(q, 1.0, H - .25, (40, 44, 54)[tier - 1], '#fff2da', 3.2, size_y=.6, aim=(q, 3.8, 1.4))
    A = [(1.6, 'tend', 1), (8.3, 'work', 1), (11.4, 'work', 1), (15.0, 'read', 1), (22.2, 'read', 1), (26.0, 'work', 1), (30.0, 'work', 1), (35.0, 'tend', 1),
         (6.7, 'tend', 2), (13.2, 'tend', 2), (24.0, 'work', 2), (33.2, 'read', 2), (3.6, 'read', 3), (16.8, 'work', 3), (28.0, 'work', 3), (36.8, 'tend', 3)]
    for q, a, least in A:
        if tier >= least: post(q, a, flip=q in (6.7, 11.4, 26.0, 33.2, 36.8, 16.8))
    front(toolbox, .9, .35, 0, 'red', .85)
