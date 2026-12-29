"""
kit.py - the toy box every room, stair and prop in Deepwater is built from.

Rooms are small stage sets. World: x runs right from the left wall, y runs back
from the glass, z runs up from the floor. One bay is 6.4 wide, a room is 4.4
high and DEPTH deep. A grown person is 2.4 tall and walks between y = 0.25 and
y = 1.25, so that strip of floor stays clear.

Everything returned is a Blender object. Everything has a bevel: nothing in
this game has a razor edge.
"""
import math
import random

import bpy
import bmesh
from mathutils import Vector

BAY, H, DEPTH = 6.4, 4.4, 4.2
CAM_D, CAM_Z = 13.5, 2.75          # how far the glass is from the eye, and how high the eye is
LEVEL = 6                          # bays in a whole level, which is seen from further off so that its ends are not pulled out of shape
LEVEL_D, LEVEL_Z = 23.0, 3.0
STAIR = (LEVEL * BAY / 2 - 1.5, LEVEL * BAY / 2 + 1.5)   # the spiral stair stands in front of this much of a level
PX = 60                            # pixels per unit: 384 x 264 for one bay

# ---------------------------------------------------------------- colours ---
# Warm paint over cold concrete. sRGB hex, converted where a shader wants it.
C = dict(
    ink='#1d1a22', concrete='#8b8a86', concrete_dark='#55565a', concrete_warm='#a3988a',
    steel='#8f9aa3', steel_dark='#4b555e', steel_blue='#5f7d92', chrome='#c9d2d6',
    cream='#efe2c4', bone='#e6dccb', white='#f1efe8',
    amber='#f0a53a', orange='#e2742f', rust='#b5502b', red='#c8402f', brick='#96503c',
    teal='#2f9b8f', verdigris='#4fa088', mint='#9fd3b6', green='#5fa04a', leaf='#6cbf4b', moss='#4f7a3c', olive='#7c8246',
    blue='#3f7fb8', navy='#2f4668', sky='#8cc4e0', violet='#7a5fa8', plum='#6d3f5c', pink='#e08a94',
    wood='#a8703f', wood_dark='#6d4527', leather='#7a4a32', paper='#efe6cf', rubber='#2b2b30', soil='#4a3226',
    brass='#c99a3f', copper='#c0693c', yellow='#f2c53d',
)


def rgb(c, a=1.0):
    """'#rrggbb' or a name in C, to linear RGBA."""
    c = C.get(c, c).lstrip('#')
    v = [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in v) + (a,)


def mixc(a, b, t):
    """Two colours, t of the way from a to b, as hex."""
    a, b = (C.get(k, k).lstrip('#') for k in (a, b))
    return '#' + ''.join(f'{round(int(a[i:i+2], 16) * (1 - t) + int(b[i:i+2], 16) * t):02x}' for i in (0, 2, 4))


# -------------------------------------------------------------- materials ---
_mats = {}
GLOWS = []          # (node, strength): every lit surface, so a dark room can put them out


def mat(color, rough=0.55, metal=0.0, wear=0.0, coat=0.0, scale=1.0):
    """Painted or bare surface. wear: 0..1, how much the paint is dirtied and mottled."""
    key = ('mat', color, rough, metal, wear, coat, scale)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(str(key)[:60])
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = rgb(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    if wear:
        co = n.new('ShaderNodeTexCoord')
        big = n.new('ShaderNodeTexNoise'); big.inputs['Scale'].default_value = 0.9 * scale; big.inputs['Detail'].default_value = 6; big.inputs['Roughness'].default_value = 0.62
        ramp = n.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.28; ramp.color_ramp.elements[1].position = 0.72
        dark = mixc(color, '#3a2a30', 0.34 * wear + 0.04); light = mixc(color, '#fff3dc', 0.20 * wear)
        ramp.color_ramp.elements[0].color = rgb(dark); ramp.color_ramp.elements[1].color = rgb(light)
        mid = ramp.color_ramp.elements.new(0.5); mid.color = rgb(color)
        l.new(co.outputs['Object'], big.inputs['Vector']); l.new(big.outputs['Fac'], ramp.inputs['Fac']); l.new(ramp.outputs['Color'], b.inputs['Base Color'])
        bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.10 * wear; bump.inputs['Distance'].default_value = 0.05
        fine = n.new('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 7 * scale; fine.inputs['Detail'].default_value = 4
        l.new(co.outputs['Object'], fine.inputs['Vector']); l.new(fine.outputs['Fac'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
    _mats[key] = m
    return m


def glow(color, strength=6.0, dark=None):
    """A lit surface: a lamp, a screen, a gauge. Goes out in the dark version."""
    key = ('glow', color, strength, dark)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('glow' + color)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = rgb(dark or mixc(color, '#20242a', 0.7))
    b.inputs['Emission Color'].default_value = rgb(color)
    b.inputs['Emission Strength'].default_value = strength
    b.inputs['Roughness'].default_value = 0.25
    GLOWS.append((b, strength))
    _mats[key] = m
    return m


def glass(color='#bfe0e4', alpha=0.25, rough=0.05):
    """Thin glass that light goes straight through. Cheap and clean."""
    key = ('glass', color, alpha, rough)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('glass')
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    out = n['Material Output']
    t = n.new('ShaderNodeBsdfTransparent'); t.inputs['Color'].default_value = rgb(mixc(color, '#ffffff', 0.35))
    g = n['Principled BSDF']; g.inputs['Base Color'].default_value = rgb(color); g.inputs['Roughness'].default_value = rough
    mx = n.new('ShaderNodeMixShader'); mx.inputs['Fac'].default_value = alpha
    l.new(t.outputs[0], mx.inputs[1]); l.new(g.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], out.inputs['Surface'])
    _mats[key] = m
    return m


def liquid(color, strength=0.6):
    """Coloured water or gel in a tank, faintly lit from inside."""
    return glow(color, strength, dark=mixc(color, '#12161c', 0.55))


def as_mat(m):
    return mat(m) if isinstance(m, str) else m


# ------------------------------------------------------------- primitives ---
class Room:
    """The set under construction. `fg` objects are drawn in front of people."""
    fg = False
    marks = []
    w = BAY


def _add(obj, m, bevel=0.0, seg=3, smooth=True, fg=None):
    bpy.context.scene.collection.objects.link(obj)
    if m is not None and obj.data and hasattr(obj.data, 'materials'):
        obj.data.materials.append(as_mat(m))
    if bevel:
        b = obj.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(40)
        b.harden_normals = False
    if smooth and obj.type == 'MESH':
        for p in obj.data.polygons:
            p.use_smooth = True
        if bevel or True:
            e = obj.modifiers.new('wn', 'WEIGHTED_NORMAL'); e.keep_sharp = True
    obj['fg'] = Room.fg if fg is None else fg
    return obj


def _mesh(name, make):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); make(bm); bm.to_mesh(me); bm.free()
    return bpy.data.objects.new(name, me)


def box(x, y, z, w, d, h, m='steel', bevel=0.05, rot=0.0, tilt=0.0, seg=3, **kw):
    """Box standing on z. x, y is the middle of its foot. rot turns it about z, tilt about y (degrees)."""
    o = _mesh('box', lambda bm: bmesh.ops.create_cube(bm, size=1))
    for v in o.data.vertices:
        v.co = (v.co.x * w, v.co.y * d, v.co.z * h)
    o.location = (x, y, z + h / 2); o.rotation_euler = (0, math.radians(tilt), math.radians(rot))
    return _add(o, m, min(bevel, w * .45, d * .45, h * .45), seg, **kw)


def cyl(x, y, z, r, h, m='steel', axis='z', r2=None, bevel=0.04, seg=40, **kw):
    """Cylinder (or cone, with r2). Standing on z for axis 'z'; centred on x,y,z along 'x' or 'y'."""
    o = _mesh('cyl', lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h))
    if axis == 'z':
        o.location = (x, y, z + h / 2)
    else:
        o.location = (x, y, z); o.rotation_euler = (0, math.pi / 2, 0) if axis == 'x' else (math.pi / 2, 0, 0)
    return _add(o, m, min(bevel, r * .4, h * .4), 3, **kw)


def ball(x, y, z, r, m='steel', sx=1, sy=1, sz=1, **kw):
    """Sphere centred on x,y,z, stretched by sx, sy, sz."""
    o = _mesh('ball', lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=36, v_segments=20, radius=r))
    o.location = (x, y, z); o.scale = (sx, sy, sz)
    return _add(o, m, **kw)


def dome(x, y, z, r, m='steel', squash=1.0, **kw):
    """Top half of a sphere, sitting on z."""
    def make(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=24, radius=r)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, -1), clear_outer=True)
    o = _mesh('dome', make); o.location = (x, y, z); o.scale = (1, 1, squash)
    return _add(o, m, **kw)


def ring(x, y, z, r, t, m='steel', axis='y', **kw):
    """Torus centred on x,y,z. t is the thickness of the tube."""
    # By hand and not with the operator, which redraws the whole scene each time it is called.
    def make(bm):
        A, B = 48, 14
        rows = [[bm.verts.new(((r + t * math.cos(j * math.tau / B)) * math.cos(i * math.tau / A), (r + t * math.cos(j * math.tau / B)) * math.sin(i * math.tau / A), t * math.sin(j * math.tau / B))) for j in range(B)] for i in range(A)]
        for p, q in zip(rows, rows[1:] + rows[:1]):
            for j in range(B): bm.faces.new((p[j], q[j], q[(j + 1) % B], p[(j + 1) % B]))
    o = _mesh('ring', make); o.location = (x, y, z)
    if axis != 'z':
        o.rotation_euler = (math.pi / 2, 0, 0) if axis == 'y' else (0, math.pi / 2, 0)
    return _add(o, m, **kw)


def pipe(points, r=0.08, m='steel', bend=0.3, flange=False, **kw):
    """A pipe or a cable through these points, corners rounded by `bend`."""
    pts = [Vector(p) for p in points]
    path = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, p, b = pts[i - 1], pts[i], pts[i + 1]
        k = min(bend, (a - p).length * .48, (b - p).length * .48)
        s, e = p + (a - p).normalized() * k, p + (b - p).normalized() * k
        for j in range(9):
            t = j / 8
            path.append(s * (1 - t) ** 2 + p * 2 * t * (1 - t) + e * t * t)
    path.append(pts[-1])
    cu = bpy.data.curves.new('pipe', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 6; cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(path) - 1)
    for i, p in enumerate(path):
        sp.points[i].co = (*p, 1)
    o = _add(bpy.data.objects.new('pipe', cu), m, smooth=False, **kw)
    if flange:
        for a, b in ((pts[0], pts[1]), (pts[-1], pts[-2])):
            ax = max(range(3), key=lambda i: abs((b - a)[i])); c = a + (b - a).normalized() * r * .6
            if ax == 2: cyl(c.x, c.y, c.z - r * .35, r * 1.6, r * .7, m)
            else: cyl(c.x, c.y, c.z, r * 1.6, r * .7, m, axis='xy'[ax])
    return o


def slab(outline, y, thick, m='steel', bevel=0.04, **kw):
    """A flat shape cut from sheet: outline is [(x, z), ...] seen from the front, y its front face."""
    def make(bm):
        vs = [bm.verts.new((x, 0, z)) for x, z in outline]
        f = bm.faces.new(vs); r = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, vec=(0, thick, 0), verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = _mesh('slab', make); o.location = (0, y, 0)
    return _add(o, m, bevel, **kw)


def cloth(x, y, z, w, d, m, sag=0.12, puff=0.1, rot=0.0, **kw):
    """A soft pad: mattress, pillow, sack, blanket. Fat in the middle, round at the edge."""
    o = _mesh('cloth', lambda bm: bmesh.ops.create_cube(bm, size=1))
    for v in o.data.vertices:
        v.co = (v.co.x * w, v.co.y * d, v.co.z * (sag + puff))
    o.location = (x, y, z + (sag + puff) / 2); o.rotation_euler = (0, 0, math.radians(rot))
    s = o.modifiers.new('s', 'SUBSURF'); s.levels = s.render_levels = 3
    for e in o.data.edges:
        pass
    c = o.data.attributes.new('crease_edge', 'FLOAT', 'EDGE')
    for i in range(len(o.data.edges)):
        c.data[i].value = 0.55
    return _add(o, m, **kw)


def text(s, x, y, z, size=0.4, m='cream', depth=0.02, **kw):
    """Lettering on a wall, centred on x, standing on z, facing the glass."""
    cu = bpy.data.curves.new('text', 'FONT'); cu.body = s; cu.size = size; cu.extrude = depth; cu.align_x = 'CENTER'
    o = bpy.data.objects.new('text', cu); o.location = (x, y, z); o.rotation_euler = (math.pi / 2, 0, 0)
    return _add(o, m, smooth=False, **kw)


def move(o, dx=0, dy=0, dz=0, rot=0, scale=1):
    o.location += Vector((dx, dy, dz)); o.rotation_euler.z += math.radians(rot); o.scale = [s * scale for s in o.scale]
    return o


# ------------------------------------------------------- anchors for the engine ---
def mark(kind, x, y, z, r=0.3, color=None):
    """
    Tell the game something moves here. It is projected onto the picture and
    written to rooms.json. Kinds: 'lamp' (light breathes), 'screen' (flickers),
    'steam', 'spark', 'bubble', 'drip', 'blink' (a small light), 'fan' (blades
    of radius r are drawn turning), 'fire'.
    """
    Room.marks.append((kind, x, y, z, r, C.get(color, color) if color else None, {}))


def spot(x, action='idle', y=0.75, z=0.0, flip=False):
    """The same, for somebody who does not work here: a visitor, a customer, a pupil, whoever is at home. Actions as for post, and dance."""
    Room.marks.append(('spot', x, y, z, 0, None, dict(a=action, **({'f': 1} if flip else {}))))


def post(x, action='work', y=0.75, z=0.0, flip=False):
    """
    Where somebody on shift stands, and what they do there. They face right;
    flip=True faces left. Actions: work (hands at a bench or desk, waist high),
    tend (reaching up in front at head height), hammer (swinging a tool), read
    (a clipboard), carry, talk, idle, sit (on a seat about 0.5 high: y and z are
    the seat's middle and the floor under it), type (sitting, hands on a desk).
    Keep y between 0.5 and 1.4 so nothing in the room is in front of them.
    """
    Room.marks.append(('post', x, y, z, 0, None, dict(a=action, **({'f': 1} if flip else {}))))


def bed(x, y, z, flip=False):
    """Where somebody lies down: the middle of the mattress, z its top. Head to the left; flip for the right."""
    Room.marks.append(('bed', x, y, z, 0, None, {'f': 1} if flip else {}))


# ------------------------------------------------------------------ lights ---
LAMPS = []


def light(x, y, z, power=60, color='#ffd9a0', size=0.8, kind='AREA', aim=None, size_y=None):
    """A light with no lamp drawn. Power in Blender watts; 60 is a ceiling lamp."""
    d = bpy.data.lights.new('l', kind); d.energy = power; d.color = rgb(color)[:3]
    if kind == 'AREA':
        d.size = size
        if size_y: d.shape = 'RECTANGLE'; d.size_y = size_y
    else:
        d.shadow_soft_size = size
    o = bpy.data.objects.new('l', d); o.location = (x, y, z)
    if aim: o.rotation_euler = (Vector(aim) - Vector((x, y, z))).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o); LAMPS.append(o); o['fg'] = False
    return o


def tube_lamp(x, y=1.9, w=2.2, color='#ffe2ae', power=55, z=H - 0.2):
    """A strip light on the ceiling, in a metal tray."""
    box(x, y, z, w + 0.3, 0.5, 0.14, 'steel_dark', 0.05)
    cyl(x, y, z - 0.03, 0.09, w, glow(color, 11), axis='x')
    for s in (-1, 1): box(x + s * (w / 2 + 0.05), y, z - 0.12, 0.12, 0.26, 0.2, 'steel')
    light(x, y, z - 0.18, power, color, w, size_y=0.3)
    mark('lamp', x, y, z - 0.03, w / 2, color)


def bell_lamp(x, y=1.9, drop=0.9, color='#ffca7a', power=50, shade='teal', r=0.42):
    """An enamel shade on a cord."""
    z = H - drop
    pipe([(x, y, H), (x, y, z + 0.3)], 0.025, 'rubber')
    cyl(x, y, z, r, 0.32, mat(shade, 0.35, coat=0.5), r2=0.12)
    cyl(x, y, z + 0.3, 0.12, 0.12, 'brass')
    ball(x, y, z + 0.02, 0.16, glow(color, 16))
    light(x, y, z - 0.08, power, color, r * 1.4)
    mark('lamp', x, y, z, r, color)


def cage_lamp(x, z=3.3, color='#ffb45a', power=22, y=None):
    """A bulkhead lamp on the back wall."""
    y = DEPTH if y is None else y
    cyl(x, y - 0.06, z, 0.24, 0.12, 'steel_dark', axis='y')
    ball(x, y - 0.18, z, 0.17, glow(color, 12), sy=0.8)
    ring(x, y - 0.2, z, 0.19, 0.02, 'steel'); ring(x, y - 0.24, z, 0.12, 0.018, 'steel')
    light(x, y - 0.5, z, power, color, 0.3, kind='POINT')
    mark('lamp', x, y - 0.2, z, 0.3, color)


# --------------------------------------------------------------- the shell ---
THEMES = dict(
    # wall, lower wall, trim, floor, floor pattern, ceiling
    civic=dict(wall='#d9b98a', dado='#8a4f3a', trim='#5b3426', floor='#9a6b45', plan='boards', ceil='#8c7a66', fill='#ffdcae'),
    life=dict(wall='#a9c2b0', dado='#4d7f74', trim='#2e5550', floor='#7f8f8a', plan='tiles', ceil='#6f7f7b', fill='#f2ecd0'),
    production=dict(wall='#b09a80', dado='#7a5b45', trim='#43352d', floor='#75706a', plan='plates', ceil='#5d5650', fill='#ffd29a'),
    security=dict(wall='#8f98a5', dado='#4e5a70', trim='#2c3546', floor='#6a6c72', plan='plates', ceil='#555c66', fill='#ffe0b8'),
    science=dict(wall='#dfe4df', dado='#7fa7b5', trim='#3f6374', floor='#a9b6b8', plan='tiles', ceil='#93a2a6', fill='#eef6f4'),
    surface=dict(wall='#9a9c92', dado='#6b6f63', trim='#33383a', floor='#6d6b66', plan='plates', ceil='#555a5a', fill='#ffe3b4'),
    storage=dict(wall='#b7a386', dado='#7d6a52', trim='#453a30', floor='#80776b', plan='slab', ceil='#5f584f', fill='#ffd9a4'),
)


def shell(bays, theme, tier=1, dado=1.35, panels=True, beams=True, doors=True):
    """Back wall, side walls, floor and ceiling. Returns (width, theme dict)."""
    t = dict(THEMES[theme] if isinstance(theme, str) else theme)
    W = bays * BAY; Room.w = W
    wear = {1: 0.9, 2: 0.55, 3: 0.3}[tier]
    wall, low, trim, floor, ceil = (mat(t[k], 0.7, wear=wear) for k in ('wall', 'dado', 'trim', 'floor', 'ceil'))
    T = 0.4
    box(W / 2, DEPTH + T / 2, 0, W + 2 * T, T, H, wall, 0)
    for s in (0, 1): box(-T / 2 if not s else W + T / 2, DEPTH / 2 - 0.1, 0, T, DEPTH + 0.6, H, wall, 0)
    box(W / 2, DEPTH / 2 - 0.1, -0.3, W + 2 * T, DEPTH + 0.6, 0.3, floor, 0)
    box(W / 2, DEPTH / 2 - 0.1, H, W + 2 * T, DEPTH + 0.6, 0.3, ceil, 0)
    # lower wall with a rail along the top of it, and a skirting
    if dado:
        box(W / 2, DEPTH - 0.04, 0, W, 0.08, dado, low, 0)
        for s in (0, 1): box(0.04 if not s else W - 0.04, DEPTH / 2, 0, 0.08, DEPTH, dado, low, 0)
        box(W / 2, DEPTH - 0.09, dado, W, 0.18, 0.12, trim, 0.04)
        for s in (0, 1): box(0.09 if not s else W - 0.09, DEPTH / 2, dado, 0.18, DEPTH, 0.12, trim, 0.04)
    box(W / 2, DEPTH - 0.08, 0, W, 0.16, 0.2, trim, 0.05)
    for s in (0, 1): box(0.08 if not s else W - 0.08, DEPTH / 2, 0, 0.16, DEPTH, 0.2, trim, 0.05)
    # floor pattern: shallow grooves catch the light and give the floor its depth
    groove = mat(mixc(t['floor'], '#1d1a22', 0.55), 0.9)
    if t['plan'] == 'boards':
        for i in range(1, 9): box(W / 2, DEPTH * i / 9, 0, W, 0.03, 0.012, groove, 0)
    elif t['plan'] == 'tiles':
        n = max(4, round(W / 0.8))
        for i in range(1, n): box(W * i / n, DEPTH / 2, 0, 0.03, DEPTH, 0.01, groove, 0)
        for i in range(1, 5): box(W / 2, DEPTH * i / 5, 0, W, 0.03, 0.01, groove, 0)
        alt = mat(mixc(t['floor'], t['dado'], 0.35), 0.45, wear=wear * 0.6)
        for i in range(n):
            for j in range(5):
                if (i + j) % 2: box(W * (i + .5) / n, DEPTH * (j + .5) / 5, 0, W / n - 0.03, DEPTH / 5 - 0.03, 0.008, alt, 0)
    elif t['plan'] == 'plates':
        n = max(2, round(W / 2.1))
        for i in range(1, n): box(W * i / n, DEPTH / 2, 0, 0.05, DEPTH, 0.012, groove, 0)
        box(W / 2, DEPTH * .48, 0, W, 0.05, 0.012, groove, 0)
        for i in range(n):
            for sx in (-1, 1):
                for yy in (0.18, DEPTH * .48 - 0.2): cyl(W * (i + .5) / n + sx * (W / n / 2 - 0.18), yy, 0, 0.05, 0.02, 'steel', bevel=0.01)
    # wall panels, so a long wall is not a blank one
    if panels:
        n = max(2, round(W / 2.13)); seam = mat(mixc(t['wall'], '#1d1a22', 0.4), 0.9)
        for i in range(1, n): box(W * i / n, DEPTH - 0.01, dado, 0.05, 0.03, H - dado, seam, 0)
        box(W / 2, DEPTH - 0.01, H - 0.75, W, 0.03, 0.05, seam, 0)
    # ribs where the bays meet, and the frame of the cut at the glass
    if beams:
        for i in range(bays + 1):
            x = min(max(i * BAY, 0.14), W - 0.14)
            box(x, DEPTH - 0.16, 0, 0.28, 0.32, H, trim, 0.05)
            box(x, DEPTH / 2, H - 0.26, 0.28, DEPTH, 0.26, trim, 0.05)
    # a bulkhead door in each side wall
    if doors:
        for s in (0, 1):
            x = 0.0 if not s else W; d = 1 if not s else -1
            box(x + d * .06, 1.35, 0, .2, 1.75, 3.0, trim, .06)
            box(x + d * .13, 1.35, 0.06, .14, 1.35, 2.72, mat(mixc(t['dado'], '#8f9aa3', .35), .45, .15, wear=wear * .7), .08)
            cyl(x + d * .21, 1.35, 2.05, .24, .06, 'steel', axis='x'); cyl(x + d * .24, 1.35, 2.05, .17, .05, glow('#ffd9a0', 1.6), axis='x')
            box(x + d * .22, .85, 1.1, .08, .1, .4, 'brass', .03)
    return W, t


def render_room(name, out, bays, dark=False, samples=24, layers=('bg', 'fg'), scale=1.0, night=False):
    """Render what has been built. night: with nothing but its own lamps and a little blue. Writes <out>/<name>.png and <name>_fg.png. Returns the anchors."""
    global CAM_D, CAM_Z
    if bays == LEVEL: CAM_D, CAM_Z = LEVEL_D, LEVEL_Z
    sc = bpy.context.scene; W = bays * BAY
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = (W / 2, -CAM_D, CAM_Z); cam.rotation_euler = (math.pi / 2, 0, 0)
    big = max(W, H); cam.data.sensor_fit = 'HORIZONTAL' if W >= H else 'VERTICAL'
    cam.data.angle = 2 * math.atan(big / 2 / CAM_D); cam.data.shift_y = (H / 2 - CAM_Z) / big; cam.data.clip_start = 0.1
    r = sc.render; r.engine = 'CYCLES'; r.resolution_x = round(W * PX * scale); r.resolution_y = round(H * PX * scale); r.resolution_percentage = 100
    r.film_transparent = True; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
    cy = sc.cycles; cy.samples = samples; cy.use_denoising = True; cy.max_bounces = 4; cy.adaptive_threshold = 0.05; cy.sample_clamp_indirect = 4; cy.caustics_reflective = cy.caustics_refractive = False
    sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = 0.38 if not dark else 1.0
    world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    if dark:
        for node, _ in GLOWS: node.inputs['Emission Strength'].default_value = 0
        for o in LAMPS: o.data.energy = 0
        bg.inputs['Color'].default_value = rgb('#2c4668'); bg.inputs['Strength'].default_value = 0.10
        light(W * .5, -5.5, 6.5, 190 * (0.55 + 0.45 * bays), '#7fa6d8', max(5, W), aim=(W * .5, 3, 0.8), size_y=5)
        light(W * .12, 0.6, H - 0.4, 14, '#6f9ad0', 1.4, aim=(W * .5, 3, 0))
    elif night:
        bg.inputs['Color'].default_value = rgb('#5f78b8'); bg.inputs['Strength'].default_value = 0.34
        light(W / 2, -6, 5.5, 85 * (0.6 + 0.4 * bays), '#9fb4ee', W, aim=(W / 2, 3, 1.4), size_y=3)
    else:
        bg.inputs['Color'].default_value = rgb('#ffe9cf'); bg.inputs['Strength'].default_value = 0.55
        light(W / 2, -6, 5.5, 210 * (0.6 + 0.4 * bays), '#fff0d8', W, aim=(W / 2, 3, 1.4), size_y=3)
    objs = [o for o in sc.objects if o.type not in ('CAMERA', 'LIGHT')]
    out_marks = [_project(m, W) for m in Room.marks]
    for layer in layers:
        front = layer == 'fg'
        if front and not any(o.get('fg') for o in objs): continue
        for o in objs: o.visible_camera = bool(o.get('fg')) == front
        r.filepath = f'{out}/{name}{"_fg" if front else ""}.png'
        bpy.ops.render.render(write_still=True)
    return out_marks


def _project(m, W):
    kind, x, y, z, r, color, more = m
    k = CAM_D / (CAM_D + y)
    # in world pixels, 10 to the unit, from the room's top left corner
    return dict(k=kind, x=round((W / 2 + (x - W / 2) * k) * 10, 1), y=round((H - (CAM_Z + (z - CAM_Z) * k)) * 10, 1), s=round(k, 3), **({'r': round(r * k * 10, 1)} if r else {}), **({'c': color} if color else {}), **more)


def reset():
    """An empty stage."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear(); GLOWS.clear(); LAMPS.clear(); Room.marks = []; Room.fg = False
    random.seed(12)
