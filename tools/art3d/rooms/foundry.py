"""foundry: a dark brick room lit by its own work: a crucible pouring orange metal, and a furnace with the door open."""
import kit
from props import *

THEME = dict(wall='#664b5a', dado='#443142', trim='#271d28', floor='#514650', plan='plates', ceil='#302734', fill='#ffb070')
W1 = {1: .9, 2: .45, 3: .2}
HOT, HOTTER, WARM = '#ff7a1c', '#ffb52e', '#e8481c'


class _Out:
    """Stands in for a shader node in GLOWS: putting its strength to nothing makes the thing vanish, not just go dull."""

    def __init__(self, mix): self.mix = mix; self.inputs = {'Emission Strength': self}

    default_value = property(lambda s: s.mix.inputs[0].default_value, lambda s, v: setattr(s.mix.inputs[0], 'default_value', 1.0 if v else 0.0))


def fire(color, strength):
    """Flame, or metal in the air. In a dead room there is none, where glow() would leave a cold grey shape."""
    key = ('fire', color, strength)
    if key not in kit._mats:
        m = kit._mats[key] = bpy.data.materials.new('fire'); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links
        e = n.new('ShaderNodeEmission'); e.inputs[0].default_value = rgb(color); e.inputs[1].default_value = strength; mx = n.new('ShaderNodeMixShader'); mx.inputs[0].default_value = 1.0
        l.new(n.new('ShaderNodeBsdfTransparent').outputs[0], mx.inputs[1]); l.new(e.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n['Material Output'].inputs[0]); GLOWS.append((_Out(mx), strength))
    return kit._mats[key]


def joined(make, m, bevel=0, smooth=True):
    o = bpy.data.objects.new('j', bpy.data.meshes.new('j')); bm = bmesh.new(); make(bm); bm.to_mesh(o.data); bm.free()
    bpy.context.scene.collection.objects.link(o); o.data.materials.append(as_mat(m)); o['fg'] = Room.fg
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 2
    return o


def ring(x, y, z, r, t, m='steel', axis='y'):
    """kit's ring, built by hand: many times quicker when a room has a hundred of them."""
    def make(bm):
        rows = [[bm.verts.new(((r + t * math.cos(b)) * math.cos(a), (r + t * math.cos(b)) * math.sin(a), t * math.sin(b))) for b in (j * math.tau / 10 for j in range(10))] for a in (i * math.tau / 36 for i in range(36))]
        for a, b in zip(rows, rows[1:] + rows[:1]):
            for j in range(10): bm.faces.new((a[j], b[j], b[(j + 1) % 10], a[(j + 1) % 10]))
    o = joined(make, m); o.location = (x, y, z); o.rotation_euler = {'z': (0, 0, 0), 'y': (math.pi / 2, 0, 0), 'x': (0, math.pi / 2, 0)}[axis]
    return o


def turned(prof, m, seg=48, caps=True):
    """A pot thrown on a wheel, at the origin: prof is [(radius, height), ...]."""
    def make(bm):
        rows = [[bm.verts.new((r * math.cos(a), r * math.sin(a), h)) for a in (i * math.tau / seg for i in range(seg))] for r, h in prof]
        for a, b in zip(rows, rows[1:]):
            for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
        if caps: bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])
    return joined(make, m)


def bricks(x0, x1, z0, z1, y, colors=('#74505a', '#634450', '#825a5c'), bw=.42, bh=.2, seed=1, skip=None, d=.05):
    """A brick face, a few patches of it standing proud of the plaster."""
    rnd = random.Random(seed); by = {c: [] for c in colors}
    for j in range(int((z1 - z0) / bh)):
        for i in range(int((x1 - x0) / bw) + 1):
            cx = x0 + (i + (.5 if j % 2 else 0)) * bw; cz = z0 + (j + .5) * bh
            lo, hi = max(x0, cx - bw / 2), min(x1, cx + bw / 2)
            if hi - lo < .08 or (skip and skip(cx, cz)): continue
            by[rnd.choice(colors)].append(((lo + hi) / 2, cz, hi - lo))
    for c, cells in by.items():
        def make(bm):
            for cx, cz, q in cells:
                for v in bmesh.ops.create_cube(bm, size=1)['verts']: v.co = Vector((v.co.x * (q - .035) + cx, v.co.y * d + y, v.co.z * (bh - .035) + cz))
        joined(make, mat(c, .8, wear=.7), .012, False)


def chain(x, y, z1, z0, s=.05, m='steel'):
    """Links, as one object."""
    n = max(2, int((z1 - z0) / (s * 2.3))); k = (z1 - z0) / n
    def make(bm):
        for i in range(n):
            c = z1 - (i + .5) * k; rows = []
            for a in (j * math.tau / 12 for j in range(12)):
                u, w = math.cos(a) * s, math.sin(a) * k * .66; q = s * .36
                rows.append([bm.verts.new((x + (u * (1 + q / s * math.cos(b)) if i % 2 else q * math.sin(b)), y + (q * math.sin(b) if i % 2 else u * (1 + q / s * math.cos(b))), c + w * (1 + q / k * math.cos(b)))) for b in (g * math.tau / 6 for g in range(6))])
            for a, b in zip(rows, rows[1:] + rows[:1]):
                for g in range(6): bm.faces.new((a[g], a[(g + 1) % 6], b[(g + 1) % 6], b[g]))
    return joined(make, m)


def flames(x, y, z, w, h, n=7, seed=1):
    """A row of fire, orange with a yellow heart."""
    rnd = random.Random(seed)
    for lay, (c, st, k, dy) in enumerate((('#ea4312', 1.0, 1.0, .06), ('#ff8412', 1.15, .72, 0), ('#ffc93a', 1.35, .42, -.06))):
        def make(bm):
            for i in range(n):
                px = x - w / 2 + w * (i + .5) / n + rnd.uniform(-.03, .03); hh = h * k * rnd.uniform(.7, 1.1) * (1 - .45 * abs(2 * (i + .5) / n - 1)); r = w / n * (.75 - .12 * lay); lean = rnd.uniform(-.1, .1); rows = []
                for q in range(8):
                    t = q / 7; rr = r * (math.sin(math.pi * min(1, t * .75 + .25)) ** .8) * (1 - t * .3) + .003; rows.append([bm.verts.new((px + lean * t * t + math.sin(t * 5 + i) * .03 * t + rr * math.cos(a), y + dy + rr * .5 * math.sin(a), z + hh * t)) for a in (g * math.tau / 10 for g in range(10))])
                for a, b in zip(rows, rows[1:]):
                    for g in range(10): bm.faces.new((a[g], a[(g + 1) % 10], b[(g + 1) % 10], b[g]))
        joined(make, fire(c, st))


def furnace(x, tier, y=3.35, w=2.3, h=2.9, seed=2):
    """A brick furnace, its iron door swung open on the fire."""
    f = y - .7; ax, r, zb = x, w * .29, .78; zc = zb + .55; iron = mat('#3f3942', .45, .4, wear=W1[tier])
    trim = mat({1: '#4d4650', 2: '#b5502b', 3: 'brass'}[tier], .35, .4, wear=W1[tier] * .7)
    inside = lambda cx, cz: abs(cx - ax) < r + .1 and zb - .05 < cz < zc or (cx - ax) ** 2 + (cz - zc) ** 2 < (r + .12) ** 2 and cz >= zc
    for s in (-1, 1): box(x + s * (w / 2 - (w / 2 - r) / 2), y, 0, w / 2 - r, 1.4, h, mat('#8e4636', .85, wear=.6), .05)
    box(x, y, 0, w - .1, 1.4, zb, mat('#8e4636', .85, wear=.6), .04); box(x, y, zc + r, w - .1, 1.4, h - zc - r, mat('#8e4636', .85, wear=.6), .04)
    slab([(x + math.cos(a) * (r + .14), zc + math.sin(a) * (r + .14)) for a in (i * math.pi / 16 for i in range(17))] + [(x - r - .14, zb - .1), (x - r + .0, zb - .1)] + [(x - r, zc)] + [(x + math.cos(a) * r, zc + math.sin(a) * r) for a in (math.pi - i * math.pi / 16 for i in range(17))] + [(x + r, zb - .1), (x + r + .14, zb - .1)], f - .1, .16, trim, .02)
    bricks(x - w / 2, x + w / 2, .1, h, f - .01, ('#b05a40', '#9c4c3a', '#c06a48') if tier < 3 else ('#c4603f', '#ad5038', '#d27a50'), .4, .2, seed, inside)
    # the fire
    box(x, y + .5, zb - .1, r * 2.2, .1, 1.5, glow('#b52c10', .7), 0); box(x, y, zb - .12, r * 2, 1.2, .14, glow('#ff5a10', 1.0), 0)
    flames(x, f + .3, zb, r * 1.9, 1.05, 6, seed)
    for i in range(6): ball(x - r * .8 + i * r * .32, f + .14, zb + .05, .11, glow(('#ff5a1a', '#ffab30', '#c93818')[i % 3], 1.1), sz=.7)
    for i in range(5): cyl(x - r + .12 + i * (r * 2 - .24) / 4, f + .02, zb - .02, .03, .26, iron, seg=12)
    mark('fire', x, f, zb + .4, r, '#ff8a2a'); mark('lamp', x, f - .1, zb + .5, r * 1.4, '#ff8a2a'); light(x, f - .35, zc, 46, '#ff8436', .9, aim=(x, -.5, .4)); light(x, f - 1.0, zc + .5, 14, '#ff9040', .8)
    # door, on its hinge; bands; hood and flue
    q = box(x + r + .2, f - .42, zb - .1, .1, .8, 1.32, iron, .06); q.rotation_euler.z = math.radians(12); wheel(x + r + .32, f - .72, zc, .01, 'red')
    for z in (zb + .15, zb + .85): cyl(x + r + .16, f - .06, z, .06, .2, trim)
    for z in (.32, h - .22): box(x, y - .03, z, w + .1, 1.5, .13, trim, .03)
    for z in (.385, h - .155):
        for i in range(6): ball(x - w / 2 + .2 + i * (w - .4) / 5, f - .1, z, .04, 'steel')
    slab([(x - w / 2, h - .02), (x + w / 2, h - .02), (x + .4, h + .72), (x - .4, h + .72)], y - .5, 1.0, iron, .05); cyl(x, y, h + .6, .36, 1.2, mat('rust', .5, .2, wear=.7)); cyl(x, y, h + .8, .41, .12, trim)
    gauge(x - w / 2 + .28, f - .08, 2.45, .15, 70)
    # bellows pipe
    pipe([(x - w / 2 + .1, y - .2, .5), (x - w / 2 - .3, y - .2, .5), (x - w / 2 - .3, y + .3, 1.2), (x - w / 2 - .3, y + .5, 4.4)], .1, mat('copper', .35, .5, wear=.5))


def crucible(x, z, tier, y=2.9, tilt=48, mz=.66, s=1.0, gx=None):
    """The hero: a bucket of molten metal on chains, tipped into a mould. Returns where the metal lands."""
    iron = mat('#4b434d', .45, .4, wear=W1[tier]); band = mat({1: 'rust', 2: 'amber', 3: 'brass'}[tier], .35, .3, wear=W1[tier] * .6, coat=.2); a = math.radians(tilt); parts = []
    wall = [(.42, -.62), (.52, -.6), (.62, -.2), (.70, .5), (.76, .56), (.72, .62), (.62, .6), (.56, .3), (.5, .22)]
    parts.append(turned([(r * s, h * s) for r, h in wall], iron)); parts[-1].data.materials[0] = iron
    parts.append(turned([(.01, .44 * s), (.60 * s, .44 * s), (.60 * s, .46 * s), (.01, .5 * s)], glow(HOTTER, 1.25)))
    for h, r in ((-.3, .625), (.22, .69)): parts.append(turned([(r * s, h * s), ((r + .035) * s, (h + .02) * s), ((r + .035) * s, (h + .11) * s), (r * s, (h + .13) * s)], band, caps=False))
    parts.append(turned([(.66 * s, .58 * s), (.74 * s, .6 * s), (.68 * s, .645 * s), (.62 * s, .61 * s)], glow(HOT, 1.0), caps=False))
    for o in parts: o.location = (x, y, z); o.rotation_euler = (math.radians(24), a, 0)
    # lip, stream, splash
    d = lambda u, w: (x + (math.cos(a) * u + math.sin(a) * w) * s, z + (-math.sin(a) * u + math.cos(a) * w) * s)
    lx, lz = d(.70, .56); ly = y - .24
    ball(lx, ly, lz - .02, .15 * s, fire('#ffa822', 1.3), sx=1.3)
    lx2 = lx + .30 * s; pipe([(lx - .12, ly, lz + .1), (lx + .1, ly, lz + .03), (lx2 - .06, ly, lz - .28), (lx2, ly, lz - .7), (lx2, ly, mz)], .095 * s, fire('#ff9a1e', 1.3), bend=.3); pipe([(lx - .05, ly - .06, lz + .1), (lx + .12, ly - .07, lz + .02), (lx2 - .05, ly - .07, lz - .28), (lx2, ly - .07, lz - .7), (lx2, ly - .07, mz)], .045 * s, fire('#ffe06a', 1.7), bend=.3)
    # yoke and chains to the hoist
    top = z + 1.05 * s
    for e in (-1, 1): cyl(x, y + e * .74 * s, z + .1, .12, .14, band, axis='y'); pipe([(x, y + e * .8 * s, z + .1), (x, y + e * .8 * s, top - .1), (x, y, top + .12)], .055, iron, bend=.12)
    ring(x, y, top + .2, .11, .04, iron); chain(x, y, H - .5, top + .28, .065)
    light(x + .5, y - 1.0, z + .2, 24, '#ff9a3c', .8); light(lx2, ly - .7, mz + .5, 22, '#ff8a30', .4); mark('spark', lx2, ly - .1, mz + .1, .4, '#ffc04a'); mark('lamp', x + .35 * s, y - .5, z + .35 * s, .8, '#ff9a3c'); mark('steam', lx2, ly, mz + .3, .3)
    return lx2, ly


def beam(x, x0, x1, tier, y=2.9, z=3.98):
    m = mat({1: 'rust', 2: 'amber', 3: 'amber'}[tier], .4, .1, wear=W1[tier], coat=.2); box((x0 + x1) / 2, y, z, x1 - x0, .34, .07, m, .02); box((x0 + x1) / 2, y, z + .06, x1 - x0, .1, .24, m, .01); box((x0 + x1) / 2, y, z + .28, x1 - x0, .34, .07, m, .02)
    box(x, y - .02, z - .24, .7, .5, .34, mat('#4b434d', .4, .3, wear=.5), .06); cyl(x, y - .3, z - .07, .1, .06, 'brass', axis='y')
    for s in (-1, 1): cyl(x + s * .24, y - .24, z + .12, .1, .06, 'steel', axis='y')
    chain(x + .5, y - .1, z - .1, 1.9, .035)


def mould(x, y, tier, w=1.0, z=.26):
    """An iron-bound sand box with a pool of light in it."""
    box(x, y, 0, w + .1, .9, z - .06, mat('wood_dark', .7, wear=.6), .03); box(x, y, z - .08, w, .82, .42, mat('#6d5a50', .9, wear=.7), .04)
    for s in (-1, 1): box(x + s * (w / 2 - .08), y - .42, z - .08, .1, .04, .42, 'steel_dark', .01)
    box(x, y, z + .3, w - .2, .56, .06, glow(HOTTER, 1.25), .02); ball(x, y, z + .36, .15, glow('#ffe06a', 1.7), sz=.4)


def ingot(x, y, z, heat=0, s=1.0, rot=0):
    """Trapezoid bar. heat 0 cold silver .. 3 just out of the mould."""
    m = [mat('#cfd6da', .22, .75), glow('#a8240c', .6, dark='#2a100c'), glow('#ff4e08', 1.0, dark='#30140a'), glow('#ffa012', 1.2, dark='#3a1c0a')][heat]
    def make(bm):
        lo = [bm.verts.new((sx * .3 * s, sy * .15 * s, 0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; hi = [bm.verts.new((sx * .23 * s, sy * .1 * s, .17 * s)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        bm.faces.new(lo[::-1]); bm.faces.new(hi)
        for i in range(4): bm.faces.new((lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]))
    o = joined(make, m, .03, False); o.location = (x, y, z); o.rotation_euler.z = math.radians(rot)


def pallet(x, y, tier, rows=3, n=3):
    """The finished alloy, stacked and shining."""
    box(x, y, .1, n * .62 + .1, .95, .08, mat('wood', .7, wear=.6), .02)
    for s in (-1, 0, 1): box(x + s * (n * .28), y, 0, .14, .9, .1, mat('wood_dark', .7), .02)
    for r in range(rows):
        for i in range(max(1, n - r)):
            for dy in (-.2, .2): ingot(x + (i - (n - r - 1) / 2) * .62, y + dy, .18 + r * .175, 0, 1.0)


def line(x0, x1, y, tier, z=.72, n=None):
    """Bars cooling on rollers: white hot at one end, silver at the other."""
    L = x1 - x0; iron = mat('#4b434d', .45, .3, wear=W1[tier]); n = n or int(L / .82)
    for dy in (-.4, .4): box((x0 + x1) / 2, y + dy, z - .18, L, .1, .2, iron, .03)
    for i in range(int(L / .28)): cyl(x0 + .14 + i * .28, y, z - .08, .085, .72, 'steel', axis='y', bevel=.02, seg=20)
    for i in range(max(2, round(L / 1.6))): lx = x0 + .25 + (L - .5) * i / (max(2, round(L / 1.6)) - 1); [box(lx, y + dy, 0, .13, .13, z - .16, iron, .02) for dy in (-.4, .4)]
    for i in range(n):
        h = 3 - min(3, int(4 * i / n)); px = x0 + .4 + i * (L - .8) / max(1, n - 1)
        if tier > 1 and i == n - 1: eggs(px - .1, y - .05, z + .02); continue
        ingot(px, y - .02, z + .01, h, 1.32, (i * 7) % 5 - 2)
        if h >= 2: light(px, y - .5, z + .5, 3 * h, '#ff8a30', .3)
    mark('steam', x0 + L * .7, y, z + .3, .4)


def anvil(x, y, tier):
    b = mat('#4c4854', .35, .55, wear=.4); cyl(x, y, 0, .36, .62, mat('wood', .7, wear=.7), r2=.32); ring(x, y, .5, .345, .025, 'steel_dark', axis='z'); box(x, y, .62, .5, .36, .14, b, .04); box(x, y, .74, .3, .24, .2, b, .04); box(x + .04, y, .92, .74, .32, .2, b, .04); o = cyl(x - .5, y, 1.03, .13, .42, b, axis='x', r2=.02, bevel=.01); o.rotation_euler.y = -math.pi / 2
    ingot(x + .08, y, 1.12, 2, .72, 8); light(x, y - .4, 1.4, 4, '#ff8a30', .2); mark('spark', x + .08, y - .1, 1.2, .3, '#ffc04a')


def hammer(x, tier, y=3.25):
    """A power hammer: a C of cast iron with a fist in it."""
    m = mat('#3c6f86', .38, .1, wear=W1[tier], coat=.3); t = mat('steel' if tier < 3 else 'brass', .3, .55, wear=.3)
    slab([(x - .75, 0), (x + .85, 0), (x + .85, .5), (x + .7, .8), (x + .7, 2.9), (x + .45, 3.2), (x - .65, 3.2), (x - .75, 3.05), (x - .75, 2.35), (x - .05, 2.35), (x + .1, 2.1), (x + .1, 1.0), (x - .02, .85), (x - .75, .8)], y - .4, .85, m, .09)
    box(x - .42, y, 1.72, .46, .6, .72, t, .05); cyl(x - .42, y, 2.35, .13, .3, 'chrome'); box(x - .42, y, 1.6, .56, .66, .16, 'steel_dark', .03); box(x - .42, y, .8, .62, .72, .22, 'steel_dark', .04); ingot(x - .42, y - .1, 1.02, 3, 1.15); light(x - .42, y - .7, 1.4, 9, '#ff9a3c', .3); mark('spark', x - .42, y - .3, 1.15, .4, '#ffc04a')
    cyl(x + .32, y - .46, 2.62, .5, .14, t, axis='y', bevel=.04); cyl(x + .32, y - .54, 2.62, .38, .04, m, axis='y'); cyl(x + .32, y - .57, 2.62, .12, .1, 'brass', axis='y')
    for k in range(5): a = k * math.tau / 5; cyl(x + .32 + math.cos(a) * .25, y - .57, 2.62 + math.sin(a) * .25, .06, .03, 'ink', axis='y')
    box(x + .42, y - .42, 1.2, .3, .05, .5, 'yellow', .03); slab([(x + .46, 1.27), (x + .32, 1.45), (x + .41, 1.45), (x + .37, 1.63), (x + .52, 1.42), (x + .43, 1.42)], y - .47, .02, 'ink', 0); cyl(x - .2, y - .43, 2.85, .06, .05, glow('red', 4), axis='y'); mark('blink', x - .2, y - .46, 2.85, .07, 'red')


def tools(x, z=2.5, w=1.5, tier=1):
    """Tongs, a ladle, a rake, on hooks."""
    y = DEPTH - .12; box(x, y, z + .95, w, .1, .12, mat('wood_dark', .6), .02); st = mat('#8d8790', .4, .5)
    for i in range(4):
        px = x - w / 2 + .2 + i * (w - .4) / 3; ball(px, y - .08, z + .98, .035, 'brass')
        if i == 1: pipe([(px, y - .1, z + .95), (px, y - .1, z + .1)], .03, st); q = dome(px, y - .1, z + .12, .16, st); q.rotation_euler.x = math.pi
        elif i == 3: pipe([(px, y - .1, z + .95), (px, y - .1, z + .05)], .03, mat('wood', .6)); box(px, y - .1, z - .02, .36, .05, .12, st, .02)
        else:
            for s in (-1, 1): pipe([(px + s * .02, y - .1, z + .95), (px + s * .07, y - .1, z + .45), (px - s * .07, y - .1, z + .25), (px - s * .02, y - .1, z - .05)], .022, st, bend=.1)


def eggs(x, y, z):
    """Lunch, on the hottest plate in the silo."""
    cyl(x, y, z, .24, .06, 'ink', r2=.28); pipe([(x + .26, y, z + .05), (x + .62, y - .02, z + .1)], .03, 'wood_dark')
    for s in (-1, 1): ball(x + s * .09, y - .02 * s, z + .07, .12, 'white', sz=.22); ball(x + s * .09, y - .02 * s, z + .09, .055, mat('#ffb21e', .3, coat=.6), sz=.7)


def quench(x, y, tier):
    cyl(x, y, 0, .42, .95, mat('wood', .7, wear=.7), r2=.46); [ring(x, y, z, .455, .03, 'steel_dark', axis='z') for z in (.2, .72)]; cyl(x, y, .86, .4, .04, liquid('#4f93a8', .5)); mark('steam', x, y, 1.05, .4)
    for i in range(3): o = pipe([(x - .1 + i * .12, y, .7), (x - .25 + i * .24, y + .1, 1.75 + .1 * i)], .025, 'steel')


def channel(x0, x1, y, z, tier):
    """A river of it, in a brick gutter."""
    m = mat('#7a4a42', .85, wear=.6); L = x1 - x0; cx = (x0 + x1) / 2
    box(cx, y + .34, z - .16, L, .16, .5, m, .03); box(cx, y - .02, z - .16, L, .62, .14, m, .03)
    box(cx, y - .02, z - .02, L - .02, .56, .2, glow('#ff8a1a', 1.2), .06)
    for i in range(int(L / .42)): ball(x0 + .25 + i * .42, y - .24 + .1 * (i % 2), z + .16, .13, glow('#ffd24a', 1.5), sx=1.7, sz=.35)
    for i in range(max(2, round(L / 1.5))): box(x0 + .3 + (L - .6) * i / (max(2, round(L / 1.5)) - 1), y, 0, .34, .6, z - .1, m, .04)
    for i in range(max(1, round(L / 1.6))): light(x0 + L * (i + .5) / max(1, round(L / 1.6)), y - .5, z + .6, 13, '#ff8230', 1.0)
    pipe([(x1 - .1, y - .02, z + .08), (x1 + .16, y - .02, z + .04), (x1 + .2, y - .02, .5)], .1, fire('#ff9a1e', 1.3), bend=.14); mould(x1 + .2, y - .02, tier, .8, .2); mark('lamp', cx, y, z + .1, L / 2, HOT)


def blast(x, tier, y=3.1):
    """The big one: a furnace the height of the room."""
    iron = mat('#5b4a52', .45, .35, wear=W1[tier]); t = mat({1: 'rust', 2: 'amber', 3: 'brass'}[tier], .35, .35, wear=W1[tier] * .6)
    for z, r, h, r2 in ((0, 1.5, .7, 1.45), (.7, 1.45, 1.2, 1.3), (1.9, 1.3, 1.7, .95), (3.6, .95, 1.0, .9)): cyl(x, y, z, r, h, iron, r2=r2, bevel=.03, seg=56)
    for z, r in ((.62, 1.49), (1.84, 1.33), (2.75, 1.14), (3.5, .98)): cyl(x, y, z, r + .03, .16, t, bevel=.04, seg=56)
    for z, r in ((.7, 1.52), (1.92, 1.36), (2.83, 1.17)):
        for k in range(11): a = math.pi * (1.06 + .88 * k / 10); ball(x + math.cos(a) * (r + .02), y + math.sin(a) * (r + .02), z, .04, 'steel')
    f = y - 1.42     # the tapping arch and its fire
    slab([(x + math.cos(a) * .66, 1.05 + math.sin(a) * .66) for a in (i * math.pi / 18 for i in range(19))] + [(x - .66, .34), (x + .66, .34)], f - .06, .3, t, .04); slab([(x + math.cos(a) * .5, 1.05 + math.sin(a) * .5) for a in (i * math.pi / 18 for i in range(19))] + [(x - .5, .4), (x + .5, .4)], f - .09, .06, glow('#b52c10', .7), .01)
    flames(x, f - .1, .42, .92, 1.0, 5, 4); mark('fire', x, f - .1, .85, .5, '#ff8a2a'); mark('lamp', x, f - .1, 1.0, .8, '#ff8a2a'); light(x, f - .5, 1.1, 50, '#ff8436', .9, aim=(x, -1, .3)); light(x, f - .9, 1.9, 14, '#ff9040', .9)
    for s in (-1, 1):       # sight glasses, blast pipes
        a = math.radians(270 + s * 34); px, py = x + math.cos(a) * 1.24, y + math.sin(a) * 1.24; cyl(px, py, 2.35, .19, .12, t, axis='y'); cyl(px, py - .07, 2.35, .14, .03, glow(HOTTER, 1.4), axis='y')
        pipe([(x + s * 1.35, y - .2, 1.25), (x + s * 2.0, y - .1, 1.25), (x + s * 2.0, y + .3, 3.3), (x + s * 2.0, y + .3, H)], .2, mat('copper', .35, .5, wear=.5)); cyl(x + s * 1.5, y - .2, 1.25, .27, .14, t, axis='x')
    gauge(x, y - 1.24, 2.35, .24, 65); box(x, y - 1.14, 2.98, .9, .05, .28, 'cream', .03).rotation_euler.x = math.radians(-9); text('HOT', x, y - 1.17, 3.03, .24, 'red', .01)


def build(bays, tier):
    W, t = shell(bays, THEME, tier, panels=False); o = BAY; d = tier == 3
    for b in range(bays): bricks(b * o + .35, (b + 1) * o - .35, 1.5, 4.3, DEPTH - .01, seed=b + 3, skip=lambda cx, cz, b=b: math.sin(cx * 1.9 + b) + math.sin(cz * 2.3 + cx) < (.35 if tier < 3 else -.4))
    if bays == 1:
        furnace(1.75, tier, w=2.1); beam(4.05, 3.0, 6.2, tier); lx, ly = crucible(4.0, 2.55, tier, tilt=46); mould(lx, ly, tier, .95)
    elif bays == 2:
        furnace(1.85, tier); beam(4.35, 3.1, 9.6, tier); lx, ly = crucible(4.3, 2.55, tier); mould(lx, ly, tier)
        line(6.9, 10.2, 3.2, tier); tools(8.2, 2.3, 1.9, tier); hammer(11.35, tier)
        if d: sign(8.2, 3.6)
    elif bays == 3:
        furnace(1.85, tier); beam(4.35, 3.1, 6.3, tier); lx, ly = crucible(4.3, 2.55, tier); mould(lx, ly, tier)
        blast(o + 3.2, tier); quench(o + .75, 2.9, tier); anvil(o + 5.65, 2.9, tier)
        line(2 * o + .5, 2 * o + 3.3, 3.2, tier); tools(2 * o + 1.8, 2.3, 1.9, tier); hammer(2 * o + 4.85, tier)
    else:
        furnace(1.85, tier); beam(4.35, 3.1, 6.3, tier); lx, ly = crucible(4.3, 2.55, tier); mould(lx, ly, tier)
        blast(o + 3.0, tier); quench(o + .55, 2.9, tier); channel(o + 4.35, 2 * o + 1.1, 3.0, .95, tier); tools(2 * o - .1, 2.4, 1.6, tier)
        beam(2 * o + 3.6, 2 * o + .6, 3 * o - .4, tier); lx, ly = crucible(2 * o + 3.3, 2.55, tier); mould(lx, ly, tier); pallet(2 * o + 5.5, 3.4, tier, 3, 2)
        line(3 * o + .4, 3 * o + 3.2, 3.2, tier); tools(3 * o + 1.7, 2.3, 1.9, tier); hammer(3 * o + 4.8, tier)
    for b in range(bays):
        x = b * BAY; cage_lamp(x + 3.15 if bays == 1 or b == 0 else x + .75, 3.45, '#ffb45a', 26)
        cage_lamp(x + 5.6, 3.45, '#ffb45a', 26); light(x + 3.2, 1.0, H - .25, 34, '#ffc48a', 3.5, size_y=.6)
        if b == 0: spots = (1.2, 'work', 0), (2.75, 'read', 0), (4.15, 'tend', 0)
        elif bays > 2 and b == 1: spots = (1.3, 'work', 1), (4.1, 'read', 1), (5.4, 'hammer', 0)
        elif bays == 4 and b == 2: spots = (1.4, 'read', 0), (2.9, 'tend', 0), (5.4, 'carry', 1)
        else: spots = (1.4, 'work', 0), (2.95, 'read', 1), (4.6, 'hammer', 0)
        for px, a, back in spots: post(x + px, a, flip=bool(back))
    was, Room.fg = Room.fg, True; pallet(W - .75, .3, tier, 2 if tier == 1 else 3, 2); Room.fg = was


def sign(x, z):
    """Bulbs round an arrow: somebody was proud of this."""
    y = DEPTH - .1; slab([(x - .8, z), (x + .45, z), (x + .45, z - .14), (x + .85, z + .2), (x + .45, z + .54), (x + .45, z + .4), (x - .8, z + .4)], y - .1, .1, mat('red', .35, coat=.4), .03); text('ALLOY', x - .2, y - .13, z + .09, .3, 'cream', .01)
