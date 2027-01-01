"""
extras.py - what is laid over a level while the game runs: the train that calls at
the Station, and the things on the Armory's racks.

  python extras.py [train] [front] [racks] [samples=16]

train   a round nose with two lamps and three coaches, seen from the side and facing
        right, on nothing: 900 x 180 pixels, 150 x 30 units, wheels on the line WHEELS.
front   what stands on the platform of the Station, for each rank once more by itself,
        to be laid over the train. The room pictures have all of it already.
racks   one of everything a squad can carry, as it hangs in the Armory. The racks in
        the room pictures are empty.
All of it goes to .cache/extras, six pixels to a unit, with extras.json, which says
where everything belongs in a level's 384 x 44 units.
"""
import json, math, os, random, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import bpy
from PIL import Image

import build, kit
from props import *
from rooms import armory, station
from rooms.airlock import frame
from rooms.things import cat, drape, many, suitcase

LONG, HIGH, WHEELS = 150, 30, 29.0      # units
K = kit.LEVEL_D / (kit.LEVEL_D + station.NEAR) * 10    # units to a metre where the near rail is
RED, CREAM, ROOF = '#8a1f24', '#fbeccb', '#43202e'


def rounded(x0, x1, z0, z1, r=.12, n=6):
    """A pane with soft corners, as a list of points."""
    P = []
    for cx, cz, a0 in ((x1 - r, z1 - r, 0), (x0 + r, z1 - r, 90), (x0 + r, z0 + r, 180), (x1 - r, z0 + r, 270)): P += [(cx + r * math.cos(math.radians(a0 + 90 * i / n)), cz + r * math.sin(math.radians(a0 + 90 * i / n))) for i in range(n + 1)]
    return P


def wheel(x, y, r=.3):
    for d, q, m in ((0, r, 'steel_dark'), (-.05, r * .82, '#d8dde2'), (-.08, r * .62, RED), (-.11, r * .24, 'brass')): cyl(x, y + d, r, q, .1, mat(m, .35, .4 if m != RED else 0), axis='y', bevel=.02)


def body(P, y0, depth, m, bevel=.1): return slab(P, y0, depth, m, bevel, seg=5)


def pane(x0, x1, z0, z1, y, r=.12, who=None, curtain='#c8453a'):
    """A window with a light behind it, and somebody on the way somewhere."""
    frame(rounded(x0 - .055, x1 + .055, z0 - .055, z1 + .055, r + .04), rounded(x0, x1, z0, z1, r), y - .035, .06, mat('brass', .3, .5), .01); slab(rounded(x0, x1, z0, z1, r), y - .01, .02, glow('#ffd58a', .95), 0); c = (x0 + x1) / 2; w = x1 - x0
    for s in (-1, 1): slab([(c + s * w * .49, z1 - .03), (c + s * w * .16, z1 - .03), (c + s * w * .4, z0 + (z1 - z0) * .42), (c + s * w * .49, z0 + (z1 - z0) * .3)], y - .022, .012, mat(curtain, .8), 0)
    if who:                 # a shape against the lamp, no more
        kind, col = who; f = y - .03; m = mat(mixc(col, '#6b3a2a', .35), .9)
        if kind == 'plant': slab([(c - .09, z0 + .02), (c + .09, z0 + .02), (c + .12, z0 + .2), (c - .12, z0 + .2)], f, .012, m, 0); [slab([(c, z0 + .18), (c + .3 * math.sin(a) - .05, z0 + .2 + .34 * math.cos(a)), (c + .34 * math.sin(a), z0 + .2 + .42 * math.cos(a)), (c + .3 * math.sin(a) + .06, z0 + .2 + .3 * math.cos(a))], f, .012, mat('#4f7f42', .8), 0) for a in (-.8, -.3, .25, .75)]
        elif kind == 'cat': ball(c, f, z0 + .16, .17, m, sy=.05); ball(c + .06, f - .005, z0 + .36, .12, m, sy=.05); [slab([(c + .06 + s * .1, z0 + .4), (c + .06 + s * .02, z0 + .46), (c + .06 + s * .1, z0 + .54)], f - .005, .01, m, 0) for s in (-1, 1)]
        else:
            slab([(c - .24, z0 + .01), (c + .24, z0 + .01), (c + .2, z0 + .2), (c + .08, z0 + .27), (c - .08, z0 + .27), (c - .2, z0 + .2)], f, .012, m, 0); ball(c, f, z0 + .42, .155, mat('#8a5236' if col != 'teal' else '#d09a72', .9), sy=.05)
            [ball(c + s * .055, f - .012, z0 + .41, .02, 'ink', sy=.3) for s in (-1, 1)]
            if kind == 'hat': slab([(c - .27, z0 + .5), (c + .27, z0 + .5), (c + .13, z0 + .54), (c + .11, z0 + .68), (c - .11, z0 + .68), (c - .13, z0 + .54)], f - .012, .012, mat('#e2b04a', .9), 0)
            else: dome(c, f - .005, z0 + .43, .175, mat('#3a2422', .9)).scale = (1, .05, 1)


def coach(x0, w, y, kinds, seed=0):
    """Cream above, red below, and a door in the middle."""
    x1 = x0 + w; d = 1.5; zb, zm, zt = .42, 1.42, 2.66; r = .34
    body([(x0, zb + .1), (x0 + .1, zb), (x1 - .1, zb), (x1, zb + .1), (x1, zm), (x0, zm)], y, d, mat(RED, .28, wear=.08, coat=.7))
    top = [(x0, zm), (x1, zm)] + [(x1 - r + r * math.cos(a), zt - r + r * math.sin(a)) for a in (math.pi / 2 * i / 8 for i in range(9))] + [(x0 + r - r * math.sin(a), zt - r + r * math.cos(a)) for a in (math.pi / 2 * i / 8 for i in range(9))]
    body(top, y, d, mat(CREAM, .3, wear=.08, coat=.7)); body([(x0 + .14, zt - .1), (x1 - .14, zt - .1), (x1 - .22, zt + .06), (x1 - .5, zt + .17), (x0 + .5, zt + .17), (x0 + .22, zt + .06)], y - .05, d + .1, mat(ROOF, .4, coat=.3), .05)
    box((x0 + x1) / 2, y - .01, zm - .035, w - .02, .05, .07, mat('brass', .25, .5), .015); box((x0 + x1) / 2, y - .01, .66, w - .02, .03, .035, mat('brass', .25, .5), .005)
    for i in range(3): cyl(x0 + w * (.2 + .3 * i), y + .5, zt + .12, .1, .12, mat('brass', .3, .5), r2=.13)
    c = (x0 + x1) / 2; f = y - .02
    # the door
    frame(rounded(c - .36, c + .36, .5, 2.42, .14), rounded(c - .32, c + .32, .54, 2.38, .11), f - .02, .05, mat('brass', .3, .5), .008); slab(rounded(c - .32, c + .32, .54, 2.38, .11), f - .012, .02, mat('#701a20', .35, coat=.6), 0); pane(c - .19, c + .19, 1.5, 2.2, f - .015, .1); box(c + .22, f - .04, 1.12, .035, .05, .22, 'brass', .01); box(c, y - .1, .34, .8, .3, .06, 'steel_dark', .02)
    n = 2; a = (w / 2 - .36 - .3) / n
    for s in (0, 1):
        for i in range(n):
            q = (x0 + .2 if not s else c + .46) + i * (a + .04); pane(q, q + a - .1, 1.56, 2.28, f, .13, kinds[s * 2 + i])
    for s in (-1, 1):
        q = c + s * (w / 2 - .78); box(q, y + .25, .26, 1.2, .4, .22, mat('#2b2b34', .5), .05); [wheel(q + e * .34, y + .12) for e in (-1, 1)]


def engine(x0, y):
    """All curve. Two lamps in front, a bell, and one seat."""
    d = 1.5; w = 3.42; x1 = x0 + w; zb = .42
    nose = lambda k: [(x1 - 1.45 + (1.45 - k) * math.sin(a), zb + .02 + k * .5 + (2.3 - k) * math.cos(a) ** .82) for a in (math.pi / 2 * i / 20 for i in range(21))]
    P = nose(0); hull = [(x0, zb), (x1 - .12, zb)] + [p for p in P[::-1] if p[1] > zb + .1] + [(x0 + .2, zb + 2.32), (x0, zb + 2.12)]
    body(hull, y, d, mat(RED, .25, wear=.06, coat=.9), .16)
    # a cream stripe that begins at the coaches and runs out over the nose
    S = [(x0 + .0, 1.42), (x1 - 1.6, 1.42), (x1 - .75, 1.3), (x1 - .2, 1.0), (x1 - .24, 1.2), (x1 - .5, 1.72), (x1 - .95, 2.16), (x1 - 1.35, 2.36), (x1 - 1.6, 2.42), (x0 + .0, 2.42)]; slab(S, y - .035, .05, mat(CREAM, .3, coat=.8), .015); pipe([(x0, y - .05, 1.42), (x1 - 1.6, y - .05, 1.42), (x1 - .72, y - .05, 1.28), (x1 - .16, y - .05, .96)], .035, mat('brass', .25, .5), .5)
    body([(x0 + .12, zb + 2.22), (x1 - 1.5, zb + 2.26), (x1 - 1.62, zb + 2.42), (x0 + .5, zb + 2.42), (x0 + .22, zb + 2.36)], y - .02, d + .04, mat(ROOF, .4, coat=.3), .05)
    # the cab: a window to lean out of, and one that follows the nose
    pane(x0 + .62, x0 + 1.28, 1.58, 2.24, y - .05, .13, ('cap', 'teal'), '#2f7a78'); g = [(x0 + 1.55, 1.6), (x0 + 2.55, 1.6), (x0 + 2.32, 1.96), (x0 + 1.98, 2.24), (x0 + 1.55, 2.24)]; slab([(x0 + 2.05 + (a - x0 - 2.05) * 1.1, 1.92 + (b - 1.92) * 1.14) for a, b in g], y - .06, .03, mat('brass', .3, .5), .01); slab(g, y - .075, .02, glow('#bfe6f0', .55), 0); slab([(x0 + 1.7, 1.6), (x0 + 1.95, 1.6), (x0 + 1.78, 2.24), (x0 + 1.55, 2.24)], y - .085, .02, glow('#e8f8fb', .8), 0)
    frame(rounded(x0 + .12, x0 + .5, .54, 2.3, .1), rounded(x0 + .155, x0 + .465, .575, 2.265, .08), y - .06, .05, mat('brass', .3, .5), .006)
    for k in range(5): box(x0 + 1.0 + k * .16, y - .02, .78, .07, .05, .4, mat('#641519', .5), .02)
    # lamps, bumper, bell
    for e in (0, 1): X = x1 - .22 - .0 * e; Y = y + .1 + e * 1.0; cyl(X, Y, 1.02, .2, .3, mat('brass', .25, .6), axis='x', r2=.25); ball(X + .15, Y, 1.02, .2, glow('#fff3cf', 5), sx=.55)
    cyl(x1 - .1, y + .1, .56, .09, .3, 'steel_dark', axis='x'); cyl(x1 + .04, y + .1, .56, .17, .07, 'steel', axis='x'); slab([(x1 - .75, .42), (x1 + .02, .42), (x1 - .1, .1), (x1 - .7, .16)], y + .02, 1.2, mat('#2b2b34', .5), .04)
    X = x0 + 1.55; [pipe([(X + s * .16, y + .5, zb + 2.4), (X + s * .16, y + .5, zb + 2.62), (X, y + .5, zb + 2.72)], .02, 'brass', .08) for s in (-1, 1)]; cyl(X, y + .5, zb + 2.46, .13, .16, mat('brass', .2, .6), r2=.06); ball(X, y + .5, zb + 2.45, .035, 'ink')
    box(x0 + 1.35, y + .25, .26, 2.0, .4, .22, mat('#2b2b34', .5), .05); [wheel(x0 + q, y + .1, .36) for q in (.62, 1.4, 2.18)]


def train(out, samples):
    kit.reset(); random.seed(4); L = LONG / K; y = 0; w = 4.02; gap = .2; x = .1
    for i, kinds in enumerate(((('hat', 'amber'), None, ('hair', 'teal'), ('plant', 'rust')), (('hair', 'plum'), ('hair', 'teal'), None, ('hat', 'navy')), (('cat', 'orange'), ('hat', 'moss'), ('hair', 'red'), None))):
        coach(x, w, y, kinds, i); X = x + w + gap / 2; box(X, y + .15, .62, gap + .1, 1.1, 1.75, mat('#33303c', .8), .02); [box(X + (k - 1) * .07, y + .13, .64, .03, 1.1, 1.7, mat('#4b4756', .8), .01) for k in range(3)]; cyl(X, y + .1, .5, .05, gap + .3, 'steel', axis='x'); x += w + gap
    engine(x, y); print('long', round(x + 3.42 + .1, 2), 'of', round(L, 2))
    sc = bpy.context.scene; r = sc.render; cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = L; cam.data.clip_end = 200
    tilt = math.radians(3.4); high = HIGH / K; z = (WHEELS - HIGH / 2) / K; cam.rotation_euler = (math.pi / 2 - tilt, 0, 0); cam.location = (L / 2, -40 * math.cos(tilt), z / math.cos(tilt) + 40 * math.sin(tilt))
    r.engine = 'CYCLES'; r.resolution_x, r.resolution_y = LONG * 6, HIGH * 6; r.film_transparent = True; r.image_settings.color_mode = 'RGBA'; r.threads_mode = 'FIXED'; r.threads = 2
    c = sc.cycles; c.samples = samples * 3; c.use_denoising = True; c.max_bounces = 4; sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = .38
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; b = sc.world.node_tree.nodes['Background']; b.inputs['Color'].default_value = rgb('#ffe9cf'); b.inputs['Strength'].default_value = .5
    light(L / 2, -6, 5.5, 560, '#fff0d8', L, aim=(L / 2, 0, 1.4), size_y=3); [light(L * (i + .5) / 5, -1.2, 4.6, 60, '#ffe2b0', 1.4) for i in range(5)]
    r.filepath = f'{out}/train.png'; bpy.ops.render.render(write_still=True)


def fronts(out, tier, samples):
    kit.reset(); random.seed(12); station.build(6, tier); kit.render_room('x', out, 6, samples=samples, layers=()); sc = bpy.context.scene; sc.render.threads_mode = 'FIXED'; sc.render.threads = 2
    for o in sc.objects: o.type not in ('CAMERA', 'LIGHT') and (setattr(o, 'visible_camera', bool(o.get('over') or o.get('before'))), setattr(o, 'is_holdout', bool(o.get('before'))))
    sc.render.filepath = f'{out}/front_{tier}.png'; bpy.ops.render.render(write_still=True)


def bag(x, y, z, better=False):
    """A doctor's bag: a wide mouth, a brass frame, and a sign that says it is that one."""
    m = mat('#2f7a78' if better else '#8a4a2c', .45, wear=.25, coat=.4); g = 'brass'; w = .36
    slab([(x - w, z), (x + w, z), (x + w * .98, z + .3), (x + w * .72, z + .52), (x - w * .72, z + .52), (x - w * .98, z + .3)], y - .2, .4, m, .09, seg=5)
    box(x, y, z + .5, w * 1.5, .16, .05, mat(g, .25, .6), .02); [ball(x + s * .07, y - .1, z + .55, .04, mat(g, .25, .6)) for s in (-1, 1)]; pipe([(x - .17, y, z + .53), (x - .14, y, z + .7), (x + .14, y, z + .7), (x + .17, y, z + .53)], .03, 'wood_dark', .08)
    cyl(x, y - .22, z + .24, .15, .04, mat('#fff6e4', .5), axis='y', bevel=.01); [box(x, y - .25, z + .24 - b / 2, a, .02, b, mat('#3f9a52', .5), .005) for a, b in ((.18, .06), (.06, .18))]
    if better: [box(x + s * w * .66, y - .215, z + .02, .07, .03, .44, mat(g, .25, .6), .01) for s in (-1, 1)]; box(x, y + .02, z + .02, w * 2 + .05, .43, .06, mat(g, .25, .6), .015)


def racks(out, samples):
    """One of each in the middle place of its row, lit as the second rank is, with nothing round it."""
    A = armory; R, S, B = A.RACK, A.STANDS, A.SHELF; yb = DEPTH - .1; J = {}; at = {}
    pt = lambda x, y, z: (lambda k: (192 + (x - 19.2) * k, (kit.H - kit.LEVEL_Z) * 10 + (kit.LEVEL_Z - z) * k))(kit.LEVEL_D / (kit.LEVEL_D + y) * 10)
    P = [(n, lambda n=n, z=z, q=q: A.rifle(R['x'][1], yb - .16, z, R['s'], q), [(x, yb - .16, z) for x in R['x']], 1) for (n, z), q in zip(R['z'].items(), (1, 4, 2))]
    P += [(n, lambda c=c: A.armour(S['x'][0], S['y'], S['z'], *c, stand=False), [(x, S['y'], S['z']) for x in S['x']], 0) for n, c in (('armor', ('#46525f', '#8c9caa', 'yellow')), ('plate', ('#3a2f3a', '#d9a63e', 'red')))]
    P += [(n, lambda b=b: bag(B['x'][1], B['y'], B['z'], b), [(x, B['y'], B['z']) for x in B['x']], 1) for n, b in (('bag', False), ('bags', True))]
    for n, make, places, own in P:
        kit.reset(); random.seed(12); armory.build(6, 2); was = set(bpy.context.scene.objects); make(); new = set(bpy.context.scene.objects) - was
        kit.render_room('x', out, 6, samples=samples, layers=()); sc = bpy.context.scene; sc.render.threads_mode = 'FIXED'; sc.render.threads = 2
        for o in was:
            if o.type not in ('CAMERA', 'LIGHT'): o.visible_camera = False
        sc.render.filepath = f'{out}/{n}.png'; bpy.ops.render.render(write_still=True); x0, y0 = pt(*places[own]); J[f'rack_{n}'] = (f'{out}/{n}.png', [(round(a - x0, 2), round(b - y0, 2)) for a, b in (pt(*p) for p in places)])
    return J


PLATFORM = (14, 0, 370, 43)     # where the front of the Station is, in every finish: render/places.js lays them all there


def crop(png, to, quality=84, at=None):
    """Only the part with something in it, or the part named, on whole units. Returns where that was."""
    im = Image.open(png).convert('RGBA'); a = im.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox(); a = at or (a[0] // 6, a[1] // 6, -(-a[2] // 6), -(-a[3] // 6)); im.crop(tuple(q * 6 for q in a)).save(to, quality=quality, method=6)
    return [a[0], a[1], a[2] - a[0], a[3] - a[1]]


if __name__ == '__main__':
    kw = dict(a.split('=', 1) for a in sys.argv[1:] if '=' in a); what = [a for a in sys.argv[1:] if '=' not in a] or ['train', 'front', 'racks']; n = int(kw.get('samples', 16)); to = f'{build.CACHE}/extras'; os.makedirs(to, exist_ok=True); tmp = tempfile.mkdtemp()
    try: J = json.load(open(f'{to}/extras.json'))
    except OSError: J = {}
    if 'train' in what:
        train(tmp, n); Image.open(f'{tmp}/train.png').convert('RGBA').save(f'{to}/train.webp', quality=88, method=6)
        mouth = kit.LEVEL_D / (kit.LEVEL_D + station.MOUTH[0] - station.MOUTH[1]) * 192; rail = kit.H - (kit.LEVEL_Z + (.17 - kit.LEVEL_Z) * K / 10)
        J['train'] = dict(w=LONG, h=HIGH, wheels=WHEELS, y=round(rail * 10 - WHEELS, 1), rail=round(rail * 10, 1), clip=[round(192 - mouth, 1), round(192 + mouth, 1)])
    if 'front' in what:
        for t in [int(q) for q in kw.get('tier', '1,2,3').split(',')]:
            fronts(tmp, t, n); J[f'station_front_{t}'] = crop(f'{tmp}/front_{t}.png', f'{to}/station_front_{t}.webp', 80, PLATFORM)
    if 'racks' in what:
        for name, (png, off) in racks(tmp, n).items(): x, y, w, h = crop(png, f'{to}/{name}.webp', 88); J[name] = dict(w=w, h=h, at=[[round(x + a, 1), round(y + b, 1)] for a, b in off])
    json.dump(J, open(f'{to}/extras.json', 'w')); print(J)
