"""pool: a long pool of clear water cut open at the glass, a slide into the deep end, and a deck with striped cabins and sun chairs.

The water reaches from the glass to the back wall, and half of it is in the front
layer: whoever walks through that stretch wades, and is seen in it to the chest."""
import bpy
from mathutils import Vector, noise

import kit
from props import *
from rooms.park import Green, lin, smooth
from rooms.things import bulbs, drape, many

X0, X1 = 22.35, 36.35                   # the pool, inside its walls
TOP, BACK = 1.3, 3.25                   # how deep it is, and where it ends towards the wall
WEAR = {1: .9, 2: .3, 3: .1}
TURQ = {1: '#4fa9ab', 2: '#1fb0ba', 3: '#0aa6bc'}
PALE = {1: '#cfd6c8', 2: '#e4f6f4', 3: '#def4f1'}
DEEP = {1: '#2f93a0', 2: '#0f9fb8', 3: '#07a3c4'}
SEA = {1: '#8fdcd6', 2: '#7feaea', 3: '#8ffaf6'}
CORAL = {1: '#b9705c', 2: '#f0705a', 3: '#ff6f59'}
SUN = {1: '#c9ab62', 2: '#f8c63f', 3: '#ffcf45'}


# ---------------------------------------------------------------- surfaces ---
def tiles(c0, c1, size=.3, plane='xz', grout='#ffffff', wear=0.0, web=0.0, shine=0.0, wet=False):
    """Square tiles in two shades, on a wall or a floor. web: light off the water, moving over them. shine: how much they light themselves."""
    key = ('tiles', c0, c1, size, plane, grout, wear, web, shine, wet)
    if key in kit._mats: return kit._mats[key]
    m = bpy.data.materials.new('tiles'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Roughness'].default_value = .28; b.inputs['Coat Weight'].default_value = .3
    co = n.new('ShaderNodeNewGeometry'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(co.outputs['Position'], sep.inputs[0]); cm = n.new('ShaderNodeCombineXYZ')
    for i, a in enumerate(plane): l.new(sep.outputs[a.upper()], cm.inputs[i])
    k = n.new('ShaderNodeTexBrick'); k.offset = 0; k.inputs['Scale'].default_value = 1; k.inputs['Brick Width'].default_value = k.inputs['Row Height'].default_value = size; k.inputs['Mortar Size'].default_value = size * .045; k.inputs['Mortar Smooth'].default_value = .2
    for i, c in (('Color1', c0), ('Color2', c1), ('Mortar', mixc(c0, grout, .5))): k.inputs[i].default_value = rgb(c)
    l.new(cm.outputs[0], k.inputs['Vector']); out = k.outputs['Color']
    if wear:
        no = n.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = .8; no.inputs['Detail'].default_value = 6; l.new(co.outputs['Position'], no.inputs['Vector']); r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .35; r.color_ramp.elements[1].position = .7; r.color_ramp.elements[0].color = rgb('#b9ad9b'); r.color_ramp.elements[1].color = (1, 1, 1, 1); l.new(no.outputs['Fac'], r.inputs['Fac'])
        mu = n.new('ShaderNodeMixRGB'); mu.blend_type = 'MULTIPLY'; mu.inputs['Fac'].default_value = wear * .8; l.new(out, mu.inputs[1]); l.new(r.outputs[0], mu.inputs[2]); out = mu.outputs[0]
    l.new(out, b.inputs['Base Color'])
    if web or shine:
        e = n.new('ShaderNodeMixRGB'); e.blend_type = 'ADD'; e.inputs['Fac'].default_value = 1; l.new(ripples(n, l, co.outputs['Position'], web), e.inputs[1])
        q = n.new('ShaderNodeMixRGB'); q.blend_type = 'MULTIPLY'; q.inputs['Fac'].default_value = 1; q.inputs[2].default_value = (shine, shine, shine, 1); l.new(out, q.inputs[1]); l.new(q.outputs[0], e.inputs[2])
        l.new(e.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1; kit.GLOWS.append((Faint(b.inputs['Emission Strength'], .14 if wet else 0), 1))
    kit._mats[key] = m; return m


def ripples(n, l, at, k, scale=1.7):
    """The net of light at the bottom of a pool, as a colour."""
    warp = n.new('ShaderNodeTexNoise'); warp.inputs['Scale'].default_value = 1.1; mx = n.new('ShaderNodeMixRGB'); mx.inputs['Fac'].default_value = .3; l.new(at, warp.inputs['Vector']); l.new(at, mx.inputs[1]); l.new(warp.outputs['Color'], mx.inputs[2])
    v = n.new('ShaderNodeTexVoronoi'); v.feature = 'DISTANCE_TO_EDGE'; v.inputs['Scale'].default_value = scale; l.new(mx.outputs[0], v.inputs['Vector'])
    r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = 0; r.color_ramp.elements[1].position = .12; r.color_ramp.elements[0].color = tuple(k * c for c in rgb('#d8fff6')[:3]) + (1,); r.color_ramp.elements[1].color = (0, 0, 0, 1); l.new(v.outputs['Distance'], r.inputs['Fac'])
    return r.outputs[0]


class Faint:
    """In the list of lights the kit puts out in the dark, one that keeps a little of itself: there is water there still."""
    def __init__(self, sock, k=.035): self.__dict__.update(sock=sock, k=k, inputs={'Emission Strength': self})
    def __setattr__(self, name, v): self.sock.default_value = v or self.k


def clear(at, col, nu, nv, shine=1.0):
    """A sheet of water that is seen through. col(point) gives a colour and how much of it there is. Only light and glass, nothing a ray could choose between, so there is no grain in it."""
    key = ('clear', shine)
    if key not in kit._mats:
        m = bpy.data.materials.new('clear'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; a = n.new('ShaderNodeVertexColor'); a.layer_name = 'c'; e = n.new('ShaderNodeEmission'); e.inputs['Strength'].default_value = shine; kit.GLOWS.append((Faint(e.inputs['Strength']), shine))
        l.new(a.outputs['Color'], e.inputs['Color']); t = n.new('ShaderNodeBsdfTransparent'); mx = n.new('ShaderNodeMixShader'); l.new(a.outputs['Alpha'], mx.inputs['Fac']); l.new(t.outputs[0], mx.inputs[1]); l.new(e.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n['Material Output'].inputs['Surface']); kit._mats[key] = m
    v = [Vector(at(i / nu, j / nv)) for j in range(nv + 1) for i in range(nu + 1)]; k = nu + 1; me = bpy.data.meshes.new('clear'); me.from_pydata(v, [], [(j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i) for j in range(nv) for i in range(nu)])
    a = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', [q for p in v for c, o in (col(p),) for q in (c[0], c[1], c[2], o)]); me.update(); o = kit._add(bpy.data.objects.new('clear', me), kit._mats[key]); o.visible_shadow = False; return o


def wave(u, k=0): return .5 + .5 * math.sin(u * 1.45 + k) * (.75 + .25 * math.sin(u * .4 + k * 2))


# ------------------------------------------------------------------- the hall ---
def walls(W, tier):
    """Tiled to the shoulder, with a sea painted along the top of the tiles."""
    t, p = TURQ[tier], PALE[tier]; y = DEPTH - .05
    for x, w, web in ((X0 / 2 - .5, X0 - 1, 0), ((X0 - 1 + W) / 2, W - X0 + 1, (.12, .28, .42)[tier - 1])):         # over the pool the light of the water is on the wall
        box(x, y, 0, w, .04, H, tiles(p, mixc(p, t, .1), .42, wear=WEAR[tier], web=web, shine=.04 if web else 0), 0)
    for s in (0, 1): box(.02 if not s else W - .02, DEPTH / 2, 0, .04, DEPTH, H, tiles(p, mixc(p, t, .1), .42, 'yz', wear=WEAR[tier]), 0)
    tops = ((2.3, .17, mixc(t, 'white', .45)), (2.02, .16, t), (1.62, .15, mixc(t, DEEP[tier], .75))) if tier > 1 else ((1.8, .1, t),)
    for k, (z, a, c) in enumerate(tops):
        f = lambda q: z + a * (2 * wave(q * 1.6, k * 1.7) - 1); d = .075 + .02 * k; c1 = mixc(c, DEEP[tier], .3) if k < 2 else mixc(c, 'navy', .12)
        def strip(u0, u1, at, plane, n):
            q = [u0 + (u1 - u0) * i / n for i in range(n + 1)]
            def make(bm):
                v = [(bm.verts.new(at(u, 0)), bm.verts.new(at(u, f(u)))) for u in q]
                for e, g in zip(v, v[1:]): bm.faces.new((e[0], g[0], g[1], e[1]))
            kit._add(kit._mesh('wave', make), tiles(c, c1, .21, plane, wear=WEAR[tier] * .8), smooth=False)
        strip(0, W, lambda u, z_: (u, DEPTH - d, z_), 'xz', 260)
        for s in (0, 1): strip(W if s else -DEPTH, W + DEPTH if s else 0, lambda u, z_: ((W - d, DEPTH - (u - W), z_) if s else (d, DEPTH + u, z_)), 'yz', 30)
        if tier == 3 and not k: pipe([(W * i / 260, DEPTH - .08, f(W * i / 260)) for i in range(261)], .026, mat('#fffaf0', .3), .01)
    if tier == 1:           # where tiles have come off
        r = random.Random(4)
        for x, z in ((8.1, 2.7), (12.6, 3.3), (16.0, 1.5), (26.6, 3.2), (32.0, 2.4)): many([(x + i * .21 + r.uniform(-.02, .02), DEPTH - .085, z + j * .21, .2, .02, .2, 0, 0) for i in range(5) for j in range(3) if r.random() < .75], [mat('#8f897e', .95, wear=.9)], 0)


def arch_window(x, w, h, z, tier, scene=0):
    """A bay seen from under an arch. Somebody painted it who had been there."""
    y = DEPTH - .1; g = {2: .42, 3: .62}[tier]; f = lambda c, s=1.0: glow(c, g * s, dark=mixc(c, '#53606a', .4)); r = w / 2; n = 18; A = [(math.cos(math.pi * i / n), math.sin(math.pi * i / n)) for i in range(n + 1)]
    full = lambda q, b=0: [(x - r - q, z - q + b), (x + r + q, z - q + b)] + [(x + a * (r + q), z + h - r + c * (r + q)) for a, c in A]
    slab(full(.16), y, .06, mat('white' if tier == 2 else '#fffaf0', .35, coat=.4), .02); slab(full(0), y - .03, .02, f('#9fe0f2'), 0); slab([(x + a * r, z + h - r + c * r) for a, c in A], y - .035, .02, f('#7fd2f0'), 0)
    sea, sand = z + h * .4, z + h * .15; slab([(x - r, z), (x + r, z), (x + r, sea), (x - r, sea)], y - .05, .02, f('#1f9fd0'), 0); slab([(x - r, z)] + [(x + r, z)] + [(x + r - w * i / 16, sand + .1 * math.sin(i * .5 + scene)) for i in range(17)], y - .07, .02, f('#ffdf9a'), 0); slab([(x - r + w * i / 16, sand + .1 * math.sin((16 - i) * .5 + scene)) for i in range(17)] + [(x + r - w * i / 16, sand + .07 + .1 * math.sin(i * .5 + scene)) for i in range(17)], y - .075, .02, f('#eafffb'), 0)
    if scene == 0: cyl(x + r * .35, y - .06, z + h * .72, .24, .02, f('#ffd75e', 1.7), axis='y')
    if scene == 1:          # one boat
        slab([(x - .34, sea + .02), (x + .34, sea + .02), (x + .22, sea - .16), (x - .24, sea - .16)], y - .09, .02, f(CORAL[3]), 0); slab([(x - .02, sea + .08), (x - .02, sea + .82), (x + .42, sea + .08)], y - .09, .02, f('#ffffff', 1.2), 0); slab([(x - .08, sea + .08), (x - .08, sea + .62), (x - .34, sea + .08)], y - .09, .02, f(SUN[3]), 0)
    if scene == 2:          # an island with a palm on it
        slab([(x - .52 + 1.04 * i / 12, sea + .3 * math.sin(math.pi * i / 12)) for i in range(13)][::-1], y - .08, .02, f('#8fcf6a'), 0); slab([(x - .03, sea + .2), (x + .04, sea + .2), (x + .16, sea + .78), (x + .1, sea + .8)], y - .09, .02, f('#a8703f'), 0)
        for a in (.35, 1.2, 2.1, 2.9): slab([(x + .13, sea + .76), (x + .13 + math.cos(a) * .22 - .03, sea + .8 + math.sin(a) * .22), (x + .13 + math.cos(a) * .42, sea + .74 + math.sin(a) * .22), (x + .13 + math.cos(a) * .24, sea + .7 + math.sin(a) * .16)], y - .1, .02, f('#3f9f4a'), 0)
    box(x, y - .06, z - .2, w + .5, .24, .1, mat('white', .35, coat=.4), .03)
    if tier == 3: light(x, y - .8, z + h * .5, 10, '#d8f4ff', w * .8, aim=(x, 0, .8))


def porthole(x, z, r=.56):
    """Round, white, and a wave going past."""
    y = DEPTH - .1; cyl(x, y, z, r + .13, .1, mat('white', .35, coat=.4), axis='y'); cyl(x, y - .06, z, r, .03, glow('#a8e4f4', .42, dark='#5f7f8c'), axis='y', bevel=0); A = [math.pi * (1 + i / 24) for i in range(25)]
    slab([(x + math.cos(a) * r, z + math.sin(a) * r * .98) for a in A] + [(x + r - 2 * r * i / 16, z + .08 * math.sin(i * .78)) for i in range(17)], y - .085, .02, glow('#1f9fd0', .42, dark='#2c5a70'), 0); [cyl(x + math.cos(a) * (r + .07), y - .06, z + math.sin(a) * (r + .07), .03, .04, 'steel', axis='y', bevel=.01) for a in (k * math.pi / 4 for k in range(8))]


# ------------------------------------------------------------------- the pool ---
def basin(tier):
    """What is behind the swimmers: the tiled end walls and the far one, lamps under water, the ledge to sit on."""
    d, s = DEEP[tier], SEA[tier]; x, w = (X0 + X1) / 2, X1 - X0; web = (.12, .36, .5)[tier - 1]; sh = (.26, .34, .42)[tier - 1]
    box(x, BACK + .03, 0, w, .06, TOP + .1, tiles(mixc(s, d, .32), mixc(s, d, .5), .32, grout='#eafffb', web=web, shine=sh, wear=.5 if tier == 1 else 0, wet=True), 0)
    box(x, BACK / 2, .012, w, BACK, .02, tiles(mixc(s, 'white', .25), mixc(s, d, .12), .5, 'xy', grout='#ffffff', web=web, shine=sh, wear=.5 if tier == 1 else 0, wet=True), 0)
    rim = mat({1: '#cbc4ae', 2: '#f4f3e8', 3: '#fffaf0'}[tier], .35, wear=WEAR[tier] * .7, coat=.4); side = tiles(TURQ[tier], mixc(TURQ[tier], 'white', .3), .2, wear=WEAR[tier] * .6)
    box(x, (BACK + DEPTH) / 2, 0, w + .7, DEPTH - BACK, TOP + .1, side, .02); box(x, (BACK + DEPTH) / 2 - .03, TOP + .1, w + .8, DEPTH - BACK + .06, .1, rim, .03)
    for q in (X0 - .14, X1 + .14): box(q, BACK / 2 + .1, 0, .28, BACK - .2, TOP + .1, side, .02); box(q, BACK / 2 + .12, TOP + .1, .4, BACK - .2, .1, rim, .03)
    for k in range(4 if tier > 1 else 2):          # a dark line to keep to, and a lamp in every other bay
        q = X0 + w * (k + .5) / (4 if tier > 1 else 2)
        if tier > 1: cyl(q, BACK - .02, .72, .24, .06, rim, axis='y'); cyl(q, BACK - .06, .72, .18, .04, glow('#fff1b8', 5), axis='y'); light(q, BACK - .5, .75, 14, '#c9fff6', .4, 'POINT')
    box(x, BACK - .02, 1.02, w, .03, .16, mat(mixc(d, 'navy', .35), .4), 0)
    # the top of the water, from where the front layer leaves off
    c0, c1, c2 = lin(mixc(d, s, .55)), lin(s), lin('#ffffff')
    def col(p): q = noise.noise(Vector((p.x * 1.3, p.y * 7, 2))); return (c0.lerp(c1, .5 + q).lerp(c2, .85 * smooth(.24, .42, noise.noise(Vector((p.x * 2.1, p.y * 12, 9)))))), .93
    clear(lambda u, v: (X0 + u * w, .7 + v * (BACK - .7), TOP - .01), col, 220, 30, (.66, .85, .95)[tier - 1])


def water(tier):
    """In front of the swimmers: clear enough to see their feet, with the light on top of it."""
    x, w = (X0 + X1) / 2, X1 - X0; d, s = lin(DEEP[tier]), lin(SEA[tier]); hi = lin('#ffffff'); a0 = (.44, .36, .33)[tier - 1]; r = random.Random(3)
    def front_(p):
        u = p.z / TOP; q = noise.noise(Vector((p.x * .9 + p.z * .8, p.z * 2.2, 5))); g = smooth(.2, .4, noise.noise(Vector((p.x * .7 + p.z * .5, p.z * 1.1, 11)))); return d.lerp(s, .15 + .7 * u + .25 * q), a0 + .14 * (1 - u) + .1 * g
    clear(lambda u, v: (X0 + u * w, .03, v * TOP), front_, 200, 26, (.62, .8, .9)[tier - 1])
    def top(p): q = noise.noise(Vector((p.x * 2.1, p.y * 12, 9))); return s.lerp(hi, .25 + .7 * smooth(.1, .4, q)), .8 * smooth(1.15, .1, p.y)
    clear(lambda u, v: (X0 + u * w, .03 + v * 1.15, TOP), top, 220, 12, (.66, .85, .95)[tier - 1])
    pipe([(X0 + w * i / 160, .02, TOP - .012 + .012 * math.sin(i * .9)) for i in range(161)], .024, glow('#f2fffc', (.5, 1.2, 1.6)[tier - 1], dark='#86a6ac'), .01)
    rim = mat({1: '#cbc4ae', 2: '#f4f3e8', 3: '#fffaf0'}[tier], .35, wear=WEAR[tier] * .7, coat=.4); side = tiles(TURQ[tier], mixc(TURQ[tier], 'white', .3), .2, wear=WEAR[tier] * .6)
    for q in (X0 - .14, X1 + .14): box(q, .1, 0, .28, .2, TOP + .1, side, .02); box(q, .11, TOP + .1, .4, .24, .1, rim, .03)
    bub = glow('#f4fffd', 1.0, dark='#7f9aa0')
    for i in range(16): ball(r.uniform(X0 + .4, X1 - .4), .0, r.uniform(.1, 1.0), r.uniform(.012, .03), bub)


def steps(tier):
    """Up to the edge and down into the water, with a rail to hold."""
    rim = mat({1: '#a87a4e', 2: '#f4f3e8', 3: '#fffaf0'}[tier], .5, wear=WEAR[tier], coat=.3); x = X0 - .28; r = mat('steel' if tier == 1 else 'chrome' if tier == 2 else 'brass', .2, .7)
    for k in range(3): box(x - .2 - .26 * (2 - k) / 1.0, 2.75, 0, .3, .8, .45 * (k + 1) - .06, rim, .03)
    for y in (2.3, 3.15): pipe([(x - .75, y, 0), (x - .75, y, 1.0), (x - .1, y, 2.15), (x + .55, y, 2.1), (x + .72, y, 1.3), (x + .72, y, .1)], .045, r, .35)


def board(tier, x=X0 + .1, y=2.8):
    """The diving board, no higher than anybody would dare."""
    st = mat('steel' if tier == 1 else 'white', .35, .2, wear=WEAR[tier] * .6); z = 1.98; c = mat(CORAL[tier] if tier > 1 else '#a8784a', .45, wear=WEAR[tier], coat=.3)
    for dy in (-.3, .3): pipe([(x + .3, 3.6 + dy * .4, TOP), (x + .3, 3.6 + dy * .4, 3.0), (x + 1.1, 3.6 + dy * .4, 3.0), (x + 1.35, 3.6 + dy * .4, z)], .04, mat('brass', .3, .5) if tier == 3 else st, .18)
    box(x + .5, 3.6, TOP + .1, .7, .5, z - TOP - .12, st, .06); box(x + 1.55, 3.6, z, 3.1, .56, .09, c, .03)
    if tier > 1: [box(x + .55 + k * .55, 3.6, z + .003, .16, .57, .092, 'white', .02) for k in range(5)]


def slide(tier):
    """In at the top by the wall, round twice, and out over the deep end."""
    c = CORAL[tier] if tier > 1 else '#7f9aa6'; m = mat(c, .25, wear=WEAR[tier] * .8, coat=.6); inner = mat(mixc(c, 'white', .22), .25, wear=WEAR[tier] * .6, coat=.6); st = mat('steel' if tier == 1 else 'white', .35, .2, wear=WEAR[tier] * .5)
    top, y = 3.2, 3.1; tx = 37.35
    # the tower: a floor on four posts, a ladder up it, a roof on the best one
    for dx in (-.55, .55):
        for dy in (-.45, .45): cyl(tx + dx, y + dy, 0, .06, top + (.75 if tier > 1 else .55), st)
    box(tx, y, top - .1, 1.3, 1.1, .1, st if tier == 1 else mat(SUN[tier], .4, wear=WEAR[tier], coat=.3), .03)
    for z in (.62, .95) if tier == 1 else (.4, .72): [pipe([(tx - .1, y + dy, top + z - .1), (tx + .55, y + dy, top + z - .1)], .035, st) for dy in (-.45, .45)]
    for dx in (-.22, .22): pipe([(tx + dx, y - .95, 0), (tx + dx, y - .52, top + .1)], .045, st)
    for k in range(9): t = (k + .6) / 9.4; cyl(tx, y - .95 + .43 * t, top * t, .035, .44, st, axis='x')
    # the chute: half a pipe bent along a line
    P = [(37.0, 3.1, 3.18), (36.3, 3.0, 3.1), (35.2, 2.55, 2.78), (34.0, 2.35, 2.5), (32.9, 2.75, 2.24), (31.8, 3.0, 1.98), (30.8, 2.75, 1.74), (30.0, 2.45, 1.62), (29.5, 2.35, 1.62)] if tier > 1 else [(37.0, 3.0, 3.18), (36.3, 2.95, 3.08), (35.0, 2.8, 2.5), (33.6, 2.7, 1.92), (32.7, 2.65, 1.66), (32.2, 2.65, 1.62)]
    V = [Vector(p) for p in P]; V = [V[0] * 2 - V[1]] + V + [V[-1] * 2 - V[-2]]; path = []
    for a, b, d, e in zip(V, V[1:], V[2:], V[3:]):
        for i in range(8): t = i / 8; path.append(.5 * ((2 * b) + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t ** 3))
    path.append(V[-2]); R = .44; n = 12
    def sweep(r0, a0, a1, lift=0.0):
        def make(bm):
            rows = []
            for i, p in enumerate(path):
                d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized(); s = d.cross(Vector((0, 0, 1))).normalized(); u = s.cross(d); rows.append([bm.verts.new(p + s * math.cos(q) * r0 - u * math.sin(q) * r0 + u * lift) for q in (a0 + (a1 - a0) * j / n for j in range(n + 1))])
            for a, b in zip(rows, rows[1:]):
                for j in range(n): bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
        return kit._mesh('chute', make)
    o = kit._add(sweep(R, -.12, math.pi + .12), m); o.modifiers.new('t', 'SOLIDIFY').thickness = .05; o.data.materials.append(inner)
    for e in (-.12, math.pi + .12): pipe([p + ((path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized().cross(Vector((0, 0, 1))).normalized()) * math.cos(e) * R + Vector((0, 0, .05)) for i, p in enumerate(path)], .05, mat(SUN[tier], .3, wear=WEAR[tier] * .5, coat=.5) if tier > 1 else m, .01)
    kit._add(sweep(R - .06, .9, math.pi - .9, .02), glow('#d8fffa', .7, dark='#6f98a0'))
    for i in (14, 30, 46) if tier > 1 else (18,): p = path[min(i, len(path) - 1)]; cyl(p.x, p.y, .02, .06, p.z - R - .02, st)
    e = path[-1]; foam = glow('#ffffff', .8, dark='#8fb0b4'); r = random.Random(2)
    pipe([(e.x + .1, e.y, e.z - R + .06), (e.x - .25, e.y, e.z - R - .02), (e.x - .4, e.y, TOP)], .13, glow('#c9f8f6', .8, dark='#6f98a0'), .2)
    for i in range(16): ball(e.x - .4 + r.gauss(0, .3), e.y + r.uniform(-.3, .1), TOP + r.uniform(-.02, .12), r.uniform(.05, .13), foam, sz=.7)
    mark('bubble', e.x - .4, e.y - .4, .5, .4, '#f2fffd'); mark('steam', e.x - .4, e.y - .2, TOP + .05, .25, '#eafffd') if tier > 1 else None


def light_of_water(tier):
    """It is never still: on the wall over the pool, and on the ceiling."""
    p = PALE[tier]; box((X0 + X1) / 2 + .6, DEPTH / 2, H - .03, X1 - X0 + 3, DEPTH, .02, tiles(mixc(p, TURQ[tier], .2), mixc(p, TURQ[tier], .28), .42, 'xy', web=(.12, .4, .6)[tier - 1], shine=.05, wear=WEAR[tier] * .7), 0)
    for i in range(5): x = X0 + 1.4 + i * 2.8; light(x, 1.7, TOP + .15, (5, 13, 14)[tier - 1], '#8ffaf0', 2.0, aim=(x, 3.4, 4.4))
    for i, x in enumerate((X0 + 1.6, X0 + 4.6, X0 + 7.6, X0 + 10.4, X0 + 12.9)[:: 2 if tier == 1 else 1]): mark('lamp', x, 3.6, 3.95 - .5 * (i % 2), 1.5, SEA[tier])


def ring_buoy(x, z, y, r=.4, m=None):
    """A lifebuoy, in quarters."""
    m = m or CORAL[3]; n = 48; a_ = lambda i: math.tau * i / n
    for k, c in enumerate((m, '#fffdf4')):
        def make(bm):
            for q in range(4):
                g = [[bm.verts.new((x + (r + r * .3 * math.cos(b)) * math.cos(a), y - r * .3 * math.sin(b), z + (r + r * .3 * math.cos(b)) * math.sin(a))) for b in (math.tau * j / 12 for j in range(12))] for a in (math.pi / 4 * (2 * q + k) - math.pi / 8 + math.pi / 4 * i / 8 for i in range(9))]
                for e, f in zip(g, g[1:]):
                    for j in range(12): bm.faces.new((e[j], f[j], f[(j + 1) % 12], e[(j + 1) % 12]))
        kit._add(kit._mesh('buoy', make), mat(c, .35, coat=.4))


def swim_ring(x, y, r, c0, c1, z=TOP):
    """Somebody has let go of it."""
    n = 12
    for k, c in enumerate((c0, c1)):
        def make(bm):
            for q in range(k, n, 2):
                g = [[bm.verts.new((x + (r + r * .34 * math.cos(b)) * math.cos(a), y + (r + r * .34 * math.cos(b)) * math.sin(a), z + r * .3 * math.sin(b))) for b in (math.tau * j / 12 for j in range(12))] for a in (math.tau * (q + i / 4) / n for i in range(5))]
                for e, f in zip(g, g[1:]):
                    for j in range(12): bm.faces.new((e[j], f[j], f[(j + 1) % 12], e[(j + 1) % 12]))
        kit._add(kit._mesh('ring', make), mat(c, .3, coat=.5))


def duck(x, y, z, s=1.0):
    yel = mat('#ffd02e', .4, coat=.5); ball(x, y, z + .06 * s, .24 * s, yel, sx=1.3, sz=.8); ball(x + .19 * s, y - .02, z + .32 * s, .16 * s, yel); cyl(x + .38 * s, y - .02, z + .3 * s, .06 * s, .13 * s, 'orange', axis='x', r2=.02); ball(x + .24 * s, y - .16 * s, z + .36 * s, .026 * s, 'ink')


# ------------------------------------------------------------------- the deck ---
def cabin(x, c, tier, y=3.35, w=1.42, h=2.75):
    """Somewhere to change. Striped, with a wave for a window."""
    n = 7; a, b = mat(c, .45, wear=WEAR[tier] * .6, coat=.2), mat({2: '#f6f3e6', 3: '#fffaf0'}[tier], .45, wear=WEAR[tier] * .5, coat=.2); d = 1.3; f = y - d / 2
    box(x, y, 0, w, d, h - .05, b, .02); many([(x - w / 2 + (i + .5) * w / n, f - .015, h / 2, w / n * .99, .04, h, 0, i % 2) for i in range(n)], [a, b], .008)
    slab([(x - w / 2 - .14, h - .02), (x + w / 2 + .14, h - .02), (x, h + .62)], f - .06, d + .1, b, .03); slab([(x - w / 2 - .2, h - .06), (x - w / 2 + .02, h - .06), (x, h + .5), (x + w / 2 - .02, h - .06), (x + w / 2 + .2, h - .06), (x, h + .72)], f - .12, d + .2, a, .03)
    ball(x, f - .08, h + .82, .1, mat('brass', .3, .5)); cyl(x, f - .1, h + .2, .13, .04, mat(SUN[tier], .4), axis='y')
    box(x, f - .05, .12, .86, .06, 1.95, mat('white', .4, wear=.2), .03); box(x, f - .09, .2, .72, .04, 1.78, a, .02); [box(x, f - .115, .36 + k * .17, .5, .03, .05, b, .01) for k in range(5)]; cyl(x, f - .12, 1.62, .17, .03, b, axis='y'); cyl(x, f - .135, 1.62, .125, .03, glow('#ffe6a8', 1.3), axis='y'); ball(x + .27, f - .14, 1.1, .045, mat('brass', .3, .5))


def cubicle(x, tier, y=3.3):
    """Four posts and two old curtains."""
    m = mat('#9a7248', .7, wear=.9)
    for dx in (-.95, .95): box(x + dx, y - .5, 0, .1, .1, 2.5, m, .02)
    pipe([(x - 1.15, y - .5, 2.42), (x + 1.15, y - .5, 2.42)], .035, m); box(x, y + .3, 0, 1.8, .08, 2.3, mat('#a98a62', .8, wear=.9), .02)
    drape(x - .92, x + .12, y - .52, .35, 2.4, mat('#6fa3a0', .95, wear=.8), folds=6); drape(x + .3, x + .92, y - .52, .35, 2.4, mat('#c9b58c', .95, wear=.8), folds=4)


def parasol(x, y, tier, c, r=1.35, z=2.72, tip=.55):
    """A striped shade on a pole."""
    n = 16; b = '#fffaf0'; pole = mat('wood' if tier < 3 else 'white', .4, wear=WEAR[tier] * .5); cyl(x, y, 0, .3, .12, mat('concrete' if tier < 3 else 'white', .6)); cyl(x, y, 0, .045, z + tip, pole)
    ms = [mat(c, .8, wear=WEAR[tier] * .6), mat(b, .8, wear=WEAR[tier] * .6)]; at = lambda a, q, h: Vector((x + math.cos(a) * r * q, y + math.sin(a) * r * q * .85, h))
    def make(bm):
        for i in range(n):
            a0, a1 = math.tau * i / n, math.tau * (i + 1) / n; k = i // 1 % 2; rows = [[bm.verts.new(at(a, q, z + tip * (1 - q ** 1.5))) for a in (a0, a1)] for q in (.03, .35, .7, 1)]
            for p, q in zip(rows, rows[1:]): bm.faces.new((p[0], p[1], q[1], q[0])).material_index = k
            bm.faces.new([bm.verts.new(at(a0, 1, z)), bm.verts.new(at(a1, 1, z))] + [bm.verts.new(at(a1 + (a0 - a1) * j / 5, 1.01, z - .13 - .1 * math.sin(math.pi * j / 5))) for j in range(6)]).material_index = k
    o = kit._add(kit._mesh('parasol', make), ms[0]); o.data.materials.append(ms[1]); o.modifiers.new('t', 'SOLIDIFY').thickness = .025; ball(x, y, z + tip + .04, .07, mat('brass', .3, .5))


def lounger(x, y, tier, c, flip=False):
    """A deck chair to put your feet up on. The seat is 0.5 high."""
    d = -1 if flip else 1; fr = mat('#b98a58' if tier < 3 else '#d9a566', .5, wear=WEAR[tier] * .7)
    for s in (-1, 1):
        q = y + s * .36; pipe([(x - d * .95, q, 1.32), (x - d * .3, q, .46), (x + d * 1.15, q, .42)], .045, fr, .12); pipe([(x + d * .85, q, .44), (x + d * .95, q, 0)], .04, fr); pipe([(x - d * .2, q, .46), (x - d * .35, q, 0)], .04, fr); pipe([(x - d * .8, q, 1.1), (x - d * .95, q, 0)], .035, fr)
    P = [(-.95, 1.32), (-.62, .88), (-.3, .48), (.1, .42), (.6, .42), (1.13, .42)]; n = 9; w = .66; cs = [mat(c, .85, wear=WEAR[tier] * .5), mat('#fffaf0', .85, wear=WEAR[tier] * .5)]
    def make(bm):
        g = [[bm.verts.new((x + d * px, y - w / 2 + w * j / 5, pz + .03)) for j in range(6)] for px, pz in P]
        for a, b in zip(g, g[1:]):
            for j in range(5): bm.faces.new((a[j], b[j], b[j + 1], a[j + 1])).material_index = j % 2
    o = kit._add(kit._mesh('canvas', make), cs[0]); o.data.materials.append(cs[1]); o.modifiers.new('t', 'SOLIDIFY').thickness = .04
    p = cloth(x - d * .74, y, 1.0, .34, .5, mat(SUN[tier], .9), .07, .09); p.rotation_euler.y = d * math.radians(53)


def little_table(x, y, tier):
    cyl(x, y, 0, .2, .05, 'white'); cyl(x, y, 0, .04, .62, 'white'); cyl(x, y, .6, .34, .05, mat('white', .35, coat=.4)); cyl(x - .1, y - .05, .65, .075, .26, glass('#ffd0a0', .35), r2=.1); cyl(x - .1, y - .05, .66, .06, .18, liquid('#ff9a3a', 1.0), r2=.085); pipe([(x - .1, y - .05, .7), (x - .02, y - .05, 1.05)], .012, CORAL[3]); cyl(x + .14, y + .05, .65, .14, .05, SUN[3]); [ball(x + .14 + dx, y + .05, .74, .06, c) for dx, c in ((-.06, 'red'), (.06, 'leaf'))]


def towels(x, tier, y=3.55):
    """Rolled up and stacked, a different one for everybody. Before that, a rope."""
    cs = [CORAL[tier], TURQ[tier], SUN[tier], '#fffaf0', '#f7a8a0']
    if tier == 1:
        pipe([(x - 1.0, y, 2.35), (x, y, 2.24), (x + 1.0, y, 2.35)], .02, '#d8c090'); [box(x + s * 1.0, y, 0, .1, .1, 2.45, mat('#9a7248', .7, wear=.9), .02) for s in (-1, 1)]
        for i, c in enumerate(cs[:3]): drape(x - .82 + i * .56, x - .36 + i * .56, y - .02, 1.2 + .15 * (i % 2), 2.28, mat(c, .95, wear=.7), folds=2, amp=.03)
        return
    m = mat('white' if tier == 2 else '#d9a566', .45, wear=.15, coat=.2); w = 1.7
    for s in (-1, 1): box(x + s * w / 2, y, 0, .08, .6, 2.15, m, .02)
    for i in range(4): z = .12 + i * .62; box(x, y, z, w, .6, .06, m, .02); i < 3 and [cyl(x - w / 2 + .2 + k * .265, y - .02, z + .19 + .0 * j, .125, .5, mat(cs[(k + i * 2) % 5], .95, wear=.15), axis='y', bevel=.04) for j in (0,) for k in range(6)] and [cyl(x - w / 2 + .33 + k * .265, y - .02, z + .4, .125, .5, mat(cs[(k * 2 + i + 1) % 5], .95, wear=.15), axis='y', bevel=.04) for k in range(5)]
    potplant(x - .35, y, 2.04, .8, 'white', seed=3); [cyl(x + .35 + d, y, 2.04, .1, .3, mat(c, .4), r2=.08) for d, c in ((0, TURQ[tier]), (.25, CORAL[tier]))]


def palm(x, y, G, s=1.0, pot='white', seed=0, z=0):
    """In a tub, and quite sure it is by the sea."""
    r = random.Random(seed + 3); h = 1.75 * s; lean = r.uniform(-.22, .22); g = [lin(c) for c in ('#1f7a4a', '#3fae58', '#a5e06a')]; cyl(x, y, z, .3 * s, .5 * s, mat(pot, .45, wear=.2, coat=.3), r2=.38 * s); cyl(x, y, z + .47 * s, .34 * s, .03, 'soil')
    T = [Vector((x + lean * (t * t), y, z + .45 * s + h * t)) for t in (i / 9 for i in range(10))]
    for i, p in enumerate(T[:-1]): cyl(p.x, p.y, p.z, (.085 - .003 * i) * s, h / 9 + .01, mat('#a87a4a' if i % 2 else '#96693d', .8, wear=.4), r2=(.1 - .003 * i) * s)
    c = T[-1]
    for k in range(11):
        a = k * math.tau / 11 + r.uniform(-.15, .15); L = r.uniform(.95, 1.25) * s; up = r.uniform(.25, .75); o = Vector((math.cos(a), math.sin(a) * .7, 0)); P = [c + o * L * t + Vector((0, 0, L * (up * t * 1.5 - 1.25 * t * t))) for t in (i / 14 for i in range(15))]
        for i in range(1, 15):
            d = (P[i] - P[i - 1]).normalized(); side = d.cross(Vector((0, 0, 1))).normalized(); t = i / 14; q = .34 * s * math.sin(math.pi * min(1, t * .85 + .12)); col = g[0].lerp(g[1], t).lerp(g[2], .5 * max(0, math.sin(a) * -.5 + .4))
            for e in (-1, 1): v = (side * e + d * .75 + Vector((0, 0, -.35))).normalized(); G.leaf(P[i], v, d.cross(v).normalized(), q, .035 * s, col * .85, col)


def whale(x, y, tier, s=1.0):
    """It has been smiling since it was finished."""
    m = mat({2: '#3f8fd0', 3: '#2f86d8'}[tier], .3, wear=.12, coat=.5); be = mat('#f4fbff', .35, coat=.4); z = .34
    ball(x, y, z + .34 * s, .62 * s, m, sx=1.3, sy=.95, sz=.82); ball(x - .06 * s, y - .12 * s, z + .16 * s, .55 * s, be, sx=1.24, sy=.92, sz=.55)
    pipe([(x + .6 * s, y, z + .3 * s), (x + 1.02 * s, y, z + .5 * s), (x + 1.12 * s, y, z + .95 * s)], .17 * s, m, .3)
    for d in (-1, 1): o = ball(x + (1.12 + d * .22) * s, y, z + 1.08 * s, .24 * s, m, sx=1.1, sy=.4, sz=.5); o.rotation_euler.y = d * -.55
    for e in (-.3,): ball(x + (e - .22) * s, y - .5 * s, z + .46 * s, .075 * s, 'white', sy=.5); ball(x + (e - .24) * s, y - .54 * s, z + .46 * s, .045 * s, 'ink', sy=.5)
    pipe([(x - .62 * s, y - .42 * s, z + .3 * s), (x - .42 * s, y - .54 * s, z + .2 * s), (x - .16 * s, y - .58 * s, z + .27 * s)], .022 * s, 'ink', .15); o = ball(x + .2 * s, y - .56 * s, z + .2 * s, .2 * s, m, sx=1.0, sy=.3, sz=.55); o.rotation_euler.y = .6
    w = glow('#dffcff', .9, dark='#7fa4b0'); q = x - .1 * s; t = z + .82 * s
    pipe([(q, y, t), (q, y, t + .55 * s)], .06 * s, w); [pipe([(q, y, t + .4 * s), (q + math.cos(a) * .12, y + math.sin(a) * .08, t + .85 * s), (q + math.cos(a) * .36, y + math.sin(a) * .22, t + .72 * s), (q + math.cos(a) * .5, y + math.sin(a) * .3, t + .25 * s)], .032 * s, w, .22) for a in (k * math.tau / 8 + .2 for k in range(8))]; mark('drip', q + .42, y - .3, t + .3, .2, '#dffcff'); mark('steam', q, y, t + .9 * s, .2, '#eafffd')


def paddling(x, tier, y=3.0, r=1.95):
    """The small one, for the small ones. Its edge is a bench 0.5 high."""
    s = SEA[tier]; d = DEEP[tier]
    if tier == 1:           # a tin bath and a hose
        o = cyl(x, y, 0, 1.0, .5, mat('steel', .4, .4, wear=.8), r2=1.1, bevel=.03); o.scale = (1.3, .75, 1); o = cyl(x, y, .4, 1.0, .06, liquid('#8fd0cc', .4), bevel=0); o.scale = (1.3, .75, 1); o = ring(x, y, .5, 1.1, .04, mat('steel', .4, .4, wear=.5), axis='z'); o.scale = (1.3, .75, 1)
        pipe([(x + 1.9, DEPTH, 1.5), (x + 1.9, y + .4, 1.5), (x + 1.75, y, .9), (x + 1.4, y, .95), (x + 1.1, y, .75)], .05, mat('#5f8a5a', .6), .3); wheel(x + 1.9, DEPTH - .1, 1.5, .13); mark('drip', x + 1.05, y, .72, .2, 'sky'); duck(x - .3, y - .3, .46, .8); return
    rim = mat('#fffaf0' if tier == 3 else '#f1efe2', .35, wear=.1, coat=.4); n = 30; cs = [mat(c, .35, coat=.3) for c in (CORAL[tier], '#fffaf0', TURQ[tier], '#fffaf0', SUN[tier], '#fffaf0')]
    o = cyl(x, y, 0, r, .4, mat(TURQ[tier], .4, coat=.3), bevel=.02); o.scale.y = .62
    for i in range(n): a = -math.pi * i / (n - 1); q = box(x + math.cos(a) * (r + .01), y + math.sin(a) * (r + .01) * .62, .03, .19, .06, .36, cs[i % 6], .01); q.rotation_euler.z = math.atan2(-math.cos(a) * .62, -math.sin(a)) * -1
    o = cyl(x, y, .4, r + .1, .1, rim, bevel=.03); o.scale.y = .62; o = cyl(x, y, .47, r - .22, .045, glow(s, .55, dark=mixc(d, '#12202c', .4)), bevel=0); o.scale.y = .62; o = cyl(x, y, .48, r * .62, .045, glow(mixc(s, 'white', .4), .6, dark=mixc(d, '#12202c', .4)), bevel=0); o.scale.y = .62
    whale(x + .05, y + .05, tier, 1.0 if tier == 3 else .82); light(x, y - 1.2, 1.3, 8, '#bffcf6', 1.0, aim=(x, y, .5)); mark('bubble', x - .9, y - .5, .45, .4, '#f2fffd')
    if tier == 3: duck(x - 1.25, y - .5, .5, .62)


# ------------------------------------------------------------------- the level ---
def build(bays, tier):
    p, t = PALE[tier], TURQ[tier]; look = dict(wall=p, dado=t, trim={1: '#6d8482', 2: '#177f8e', 3: '#0f8296'}[tier], floor={1: '#b3a78c', 2: '#e2cfa2', 3: '#f0d9a4'}[tier], plan='tiles', ceil={1: '#8b9a94', 2: '#a5d8d6', 3: '#b4ebe8'}[tier], fill='#fff6e0')
    look['dado'] = {1: '#a08d70', 2: '#dcb482', 3: '#f3c283'}[tier]                 # the floor's second colour: warm underfoot
    W, _ = shell(bays, look, tier, dado=0, panels=False, beams=False); G = Green(tier); walls(W, tier)
    # left: somewhere to change, somewhere to lie, and the small pool
    if tier == 1: cubicle(3.2, tier); towels(6.6, tier)
    else: [cabin(x, c, tier) for x, c in ((2.35, t), (4.0, CORAL[tier]), (5.65, SUN[tier]))[:tier]]; towels(7.65 if tier == 3 else 6.9, tier)
    if tier == 1: box(10.6, 2.6, .36, 1.9, .7, .1, mat('#a8784a', .7, wear=.9), .02); [crate(10.6 + s * .7, 2.6, 0, .38) for s in (-1, 1)]; parasol(12.1, 3.1, tier, '#8fb0a5', 1.1, 2.6, .45)
    else: lounger(9.9, 2.75, tier, TURQ[tier]); lounger(12.6, 2.75, tier, CORAL[tier], flip=True); parasol(11.25, 3.2, tier, '#7fd0cc' if tier == 2 else CORAL[3], 1.45 if tier == 2 else 1.75); little_table(11.25, 2.45, tier)
    paddling(15.15, tier)
    # right: the pool
    basin(tier); front(water, tier); steps(tier); board(tier); slide(tier); light_of_water(tier)
    if tier > 1:
        for i, x in enumerate((26.5, 29.5, 32.5)): arch_window(x, 2.2, 1.95, 2.2, tier, i) if tier == 3 else porthole(x, 3.05)
        ring_buoy(21.5, 2.75, DEPTH - .16); ring_buoy(8.95 if tier == 3 else 9.0, 2.95, DEPTH - .16, .34, t)
        palm(21.35, 3.7, G, .8, CORAL[tier], seed=5); swim_ring(33.6, 1.9, .34, CORAL[tier], '#fffaf0'); text('NO RUNNING', 14.9, DEPTH - .14, 2.95, .36, mat(DEEP[tier], .4), .015)
    else: ring_buoy(21.4, 2.7, DEPTH - .16, .36, '#c0705c'); text('NO RUNNING', 14.8, DEPTH - .14, 2.75, .36, mat('#4f8a8c', .9), .004); potplant(.9, 3.4, 0, 1.5, 'rust', seed=3)
    if tier == 2: potplant(1.0, 3.4, 0, 1.5, 'white', seed=3)
    if tier == 3:
        palm(.95, 3.45, G, .95, seed=1); palm(24.45, 3.85, G, .95, 'white', seed=20, z=TOP + .2); palm(34.75, 3.85, G, .95, 'white', seed=21, z=TOP + .2); palm(8.75, 3.75, G, 1.05, SUN[3], seed=8); palm(17.6, 3.7, G, 1.0, CORAL[3], seed=12); swim_ring(24.9, 2.2, .3, SUN[3], '#fffaf0'); duck(27.7, 2.4, TOP, .8); duck(28.5, 2.7, TOP, .5)
        bulbs(.6, 9.4, 2.3, 4.25, 14, .32, ('#ffd27a', '#ffe9b8')); bulbs(9.4, 17.4, 2.3, 4.25, 13, .32, ('#ffd27a', '#ffe9b8')); bulbs(21.4, 36.6, 2.0, 4.3, 24, .22, ('#ffd27a', '#ffe9b8'))
    if tier == 3: garland(W)
    G.done()
    from rooms.things import bulb, globe_lamp
    for x in (1.6, 7.6, 13.4, 19.2, 24.6, 31.0, 36.9) if tier < 3 else (3.2, 7.6, 14.6, 19.2, 25.1, 31.1): bulb(x, 1.8, .55, 74) if tier == 1 else bell_lamp(x, 1.7, .55, '#ffeccc', 54, SUN[2], .4) if tier == 2 else globe_lamp(x, 1.7, .55, .26, 46, '#ffeccb')
    for b in range(6): light(b * 6.4 + 3.2, 1.3, H - .15, {1: 42, 2: 42, 3: 38}[tier], '#fbfaf0', 3.2, size_y=1.0)
    front(potplant, .6, .3, 0, .85, CORAL[tier] if tier > 1 else 'rust', seed=2)
    # who looks after it, on dry land; then everybody else, wet or not
    for x, a, f in ((8.6, 'work', 1), (21.5, 'idle', 0), (37.35, 'idle', 1), (5.75, 'tend', 0), (17.1, 'read', 1), (1.4, 'carry', 0), (7.15, 'read', 0), (11.25, 'carry', 0))[:{1: 4, 2: 6, 3: 8}[tier]]: post(x, a, .75, flip=bool(f))
    for x, f in ((23.9, 0), (25.4, 1), (28.7, 0), (30.3, 1), (33.4, 0), (35.0, 1)): spot(x, 'talk', 1.2, flip=bool(f))
    for x, f in ((27.05, 0), (31.95, 1)): spot(x, 'sit', BACK + .1, TOP - .3, flip=bool(f))
    d = 0 if tier > 1 else .15; spot(10.0 + d, 'sit', 1.95 if tier > 1 else 2.2); spot(12.5 - d * 8, 'sit', 1.95 if tier > 1 else 2.2, flip=True)
    if tier > 1: spot(14.2, 'sit', 1.72); spot(15.75, 'sit', 1.72, flip=True)
    spot(2.85, 'talk', .7); spot(4.3, 'talk', .7, flip=True)
