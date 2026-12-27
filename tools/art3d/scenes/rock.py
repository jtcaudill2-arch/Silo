"""
rock.py - the ground the silo is cut into: one tile for each of the six tiers.

  python rock.py OUT [tier,tier] [samples]     (rock0.webp .. rock5.webp)

A tile is 128 x 192 world units (four floors) and repeats both ways. It is a
real relief: a height map worked out on a wrapped grid, lit by Cycles, with its
neighbours standing round it so shadows cross the edge.
"""
import math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import numpy as np
import bpy
import kit
from kit import rgb, glow, mixc

TW, TH = 12.8, 19.2          # ten world units to one of these
PXU = 50                     # pixels to one of these: 640 x 960
NX, NY = 384, 576            # grid cells across the tile


def lerp3(a, b, t):
    return a * (1 - t[..., None]) + b * t[..., None]


class Wrap:
    """Noise and cells that repeat over the tile."""
    def __init__(self, seed):
        self.r = np.random.default_rng(seed)
        self.x, self.y = np.meshgrid((np.arange(NX) + .5) / NX * TW, (np.arange(NY) + .5) / NY * TH)

    def noise(self, cells, x=None, y=None, stretch=1.0):
        """Smooth value noise, `cells` across the width."""
        x = self.x if x is None else x; y = self.y if y is None else y
        cx = max(1, round(cells)); cy = max(1, round(cells * TH / TW * stretch))
        g = self.r.random((cy, cx)); u = x / TW * cx; v = y / TH * cy
        i, j = np.floor(u).astype(int), np.floor(v).astype(int); a, b = u - i, v - j
        a = a * a * a * (a * (a * 6 - 15) + 10); b = b * b * b * (b * (b * 6 - 15) + 10)
        p = lambda di, dj: g[(j + dj) % cy, (i + di) % cx]
        return (p(0, 0) * (1 - a) + p(1, 0) * a) * (1 - b) + (p(0, 1) * (1 - a) + p(1, 1) * a) * b

    def fbm(self, cells, n=4, gain=.5, stretch=1.0):
        out = 0; amp = 1; tot = 0
        for _ in range(n):
            out = out + self.noise(cells, stretch=stretch) * amp; tot += amp; amp *= gain; cells *= 2
        return out / tot

    def cells(self, n, flat=1.0, warp=.35, relax=6):
        """Voronoi stones. flat > 1 makes them long and low. Returns id, edge distance and offset from the middle."""
        px, py = self.r.random(n) * TW, self.r.random(n) * TH
        for _ in range(relax):      # push them apart so no two sit on top of each other
            dx = (px[:, None] - px[None] + TW / 2) % TW - TW / 2; dy = ((py[:, None] - py[None] + TH / 2) % TH - TH / 2) * flat
            d2 = dx * dx + dy * dy + 1e-3 + np.eye(n) * 1e9; s = TW * TH / n * flat
            f = np.exp(-d2 / s * 2.2)
            px = (px + (dx * f / np.sqrt(d2)).sum(1) * .4) % TW; py = (py + (dy * f / np.sqrt(d2)).sum(1) * .4 / flat) % TH
        wx = self.x + (self.fbm(5, 3) - .5) * 2 * warp; wy = self.y + (self.fbm(5, 3) - .5) * 2 * warp
        D = np.full((3, NY, NX), 1e9); I = np.zeros((NY, NX), int); OX = np.zeros((NY, NX)); OY = np.zeros((NY, NX))
        for k in range(n):
            dx = (wx - px[k] + TW / 2) % TW - TW / 2; dy = (wy - py[k] + TH / 2) % TH - TH / 2
            d = np.sqrt(dx * dx + (dy * flat) ** 2)
            near = d < D[0]
            D[1] = np.where(near, D[0], np.minimum(D[1], d)); D[0] = np.where(near, d, D[0])
            I[near] = k; OX[near] = dx[near]; OY[near] = dy[near]
        return I, (D[1] - D[0]) / 2, OX, OY


def dome(edge, w, p=2.4):
    """Height across a stone from its crack: steep at the rim, flat on top."""
    return 1 - (1 - np.clip(edge / w, 0, 1)) ** p


TIERS = [
    dict(seed=3, name='earth', stones=170, flat=1.25, w=.55, depth=.42, tilt=.10, rough=.16, crack='#2b1b17',
         pal=['#6d4a33', '#7a5539', '#60402d', '#83603f', '#6a4731', '#8f7355'], strata=.0, soil=.78),
    dict(seed=5, name='slate', stones=95, flat=3.1, w=.42, depth=.75, tilt=.16, rough=.10, crack='#1f1f27',
         pal=['#5d6068', '#6a6b70', '#50545e', '#747270', '#5a5a66', '#63605f'], strata=.35, soil=0),
    dict(seed=8, name='rust', stones=70, flat=1.55, w=.50, depth=.95, tilt=.22, rough=.13, crack='#2a1519',
         pal=['#6f4739', '#7a4f3d', '#62403a', '#886049', '#67413c', '#573b38'], strata=.25, soil=0),
    dict(seed=13, name='blue', stones=46, flat=1.15, w=.55, depth=1.25, tilt=.30, rough=.10, crack='#141a28',
         pal=['#46566b', '#3f4d63', '#51637a', '#3a465c', '#4b5870', '#5b6d80'], strata=.12, soil=0),
    dict(seed=21, name='violet', stones=60, flat=.62, w=.40, depth=1.35, tilt=.34, rough=.07, crack='#150f1e',
         pal=['#463e58', '#3d364e', '#4e4662', '#38324a', '#574c6a', '#423a50'], strata=0, soil=0),
    dict(seed=34, name='black', stones=52, flat=1.0, w=.46, depth=1.45, tilt=.38, rough=.06, crack='#07060c',
         pal=['#262331', '#2e2a3b', '#201e2a', '#353145', '#2a2837', '#1d1b26'], strata=0, soil=0, crystals=9),
]


def relief(t):
    """Height and colour over the tile."""
    W = Wrap(t['seed']); I, e, ox, oy = W.cells(t['stones'], t['flat'])
    n = t['stones']; r = W.r
    col = np.array([rgb(c)[:3] for c in t['pal']]); base = col[r.integers(0, len(col), n)] * (.86 + r.random((n, 1)) * .3)
    lift = r.random(n); tx, ty = (r.random(n) - .5) * 2, (r.random(n) - .5) * 2
    fine = W.fbm(9, 5); broad = W.fbm(3, 3)
    top = dome(e, t['w'])
    h = top * (.45 + .55 * lift[I]) * t['depth'] + (tx[I] * ox + ty[I] * oy) * t['tilt'] * top
    # a flat chipped off some of the stones, which is what stops them reading as pebbles
    chip = (fine - .5) * t['rough'] * 2.2
    h = h + chip + (W.noise(46) - .5) * t['rough'] * .35
    c = base[I] * (.82 + .36 * fine[..., None])
    dark = np.array(rgb(t['crack'])[:3]); c = lerp3(np.broadcast_to(dark, c.shape), c, np.clip(e / .10, 0, 1) ** .8)
    if t['strata']:
        band = np.sin((W.y + (broad - .5) * 1.6) / TH * 2 * math.pi * 9) * .5 + .5
        c = c * (1 - t['strata'] * .45 * band[..., None]); h = h + band * .05
    if t['soil']:
        # earth: most of it is packed soil, and only the hard lumps stand out of it
        stone = r.random(n) < 1 - t['soil']; s = stone[I].astype(float)
        for _ in range(2): s = (s + np.roll(s, 1, 0) + np.roll(s, -1, 0) + np.roll(s, 1, 1) + np.roll(s, -1, 1)) / 5
        soil = W.fbm(6, 5, .55); sh = (soil - .5) * .5 + top * .10
        sc = lerp3(np.broadcast_to(np.array(rgb('#4c3226')[:3]), c.shape), np.broadcast_to(np.array(rgb('#7c573c')[:3]), c.shape), np.clip((soil - .3) / .42, 0, 1))
        sc = sc * (.9 + .25 * broad[..., None])
        grey = np.array([rgb(k)[:3] for k in ('#9a8468', '#87735f', '#a8957a', '#7b6a5e')])[r.integers(0, 4, n)]
        c = lerp3(sc, grey[I] * (.8 + .4 * fine[..., None]), s); h = sh * (1 - s) + (top * .62 + chip) * s
        peb = Wrap(t['seed'] + 1); J, f, _, _ = peb.cells(420, 1.2, .1, 3); few = (peb.r.random(420) < .16)[J] * (1 - s)
        ph = dome(f, .22); on = np.clip(few * ph * 3, 0, 1); h = h + few * ph * .16
        c = lerp3(c, np.array([rgb(k)[:3] for k in ('#a08a6c', '#8c7660', '#b39c78')])[peb.r.integers(0, 3, 420)][J], on * .85)
    return h, c


def grid(h, c, reps):
    """The relief as one mesh, with a margin of its own neighbours round it."""
    m = 60; hh = np.pad(h, m, 'wrap'); cc = np.pad(c, ((m, m), (m, m), (0, 0)), 'wrap'); ny, nx = hh.shape
    xs = (np.arange(nx) - m + .5) / NX * TW; ys = (np.arange(ny) - m + .5) / NY * TH
    X, Y = np.meshgrid(xs, ys)
    v = np.stack([X, -hh, TH - Y], -1).reshape(-1, 3)
    i = np.arange((ny - 1) * nx).reshape(ny - 1, nx)[:, :-1].ravel()
    f = np.stack([i, i + nx, i + nx + 1, i + 1], 1)
    me = bpy.data.meshes.new('rock'); me.from_pydata(v.tolist(), [], f.tolist()); me.update()
    a = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.concatenate([cc.reshape(-1, 3), np.ones((nx * ny, 1))], 1).astype(np.float32).ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    o = bpy.data.objects.new('rock', me); bpy.context.scene.collection.objects.link(o)
    mt = bpy.data.materials.new('rock'); mt.use_nodes = True; nt = mt.node_tree; b = nt.nodes['Principled BSDF']
    at = nt.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'c'; nt.links.new(at.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .62; b.inputs['Specular IOR Level'].default_value = .35
    me.materials.append(mt); return o


def crystals(t, h):
    """Six sided points growing out of the cracks, faintly lit from inside."""
    r = np.random.default_rng(t['seed'] + 9); cols = ['#58e0c8', '#6fb8ff', '#b48cff', '#58e0c8']
    for k in range(t['crystals']):
        x, z = r.random() * TW, r.random() * TH; col = cols[k % 4]
        y = -h[int((1 - z / TH) * NY) % NY, int(x / TW * NX) % NX]
        for j in range(r.integers(4, 7)):
            a = (r.random() - .5) * 1.9 + (.4 if x < TW / 2 else -.4); L = .35 + r.random() * .75; rad = .07 + r.random() * .08
            for dx in (-TW, 0, TW):
                for dz in (-TH, 0, TH):
                    px, pz = x + dx + math.sin(a) * L * .45 + (r.random() - .5) * 0, z + dz + math.cos(a) * L * .45
                    if not (-3 < px < TW + 3 and -3 < pz < TH + 3): continue
                    g = glow(col, 1.15, dark=mixc(col, '#101018', .4))
                    o = kit.cyl(px + j * .05, y - .15, pz - L / 2, rad, L, g, seg=6, bevel=.01, smooth=False); o.rotation_euler = (-.35, a, .3 * j)
                    o = kit.cyl(px + j * .05 + math.sin(a) * (L / 2 + rad * .8), y - .15 - .35 * L * .5, pz + math.cos(a) * (L / 2 + rad * .8) - rad * .8, rad, rad * 1.7, g, r2=.004, seg=6, bevel=0, smooth=False); o.rotation_euler = (-.35, a, .3 * j)
                    if dx == 0 == dz and j == 0: kit.light(px, y - 1.1, pz, 9, col, .5, 'POINT')


def shoot(path, samples):
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.sensor_fit = 'VERTICAL'; cam.data.ortho_scale = TH; cam.location = (TW / 2, -30, TH / 2); cam.rotation_euler = (math.pi / 2, 0, 0)
    r = sc.render; r.engine = 'CYCLES'; r.resolution_x = round(TW * PXU); r.resolution_y = round(TH * PXU); r.film_transparent = False
    sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 3
    sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = 0
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = rgb('#e8d8d0'); bg.inputs['Strength'].default_value = .5
    s = bpy.data.lights.new('s', 'SUN'); s.energy = 2.2; s.color = rgb('#ffe7c8')[:3]; s.angle = .35
    so = bpy.data.objects.new('s', s); so.rotation_euler = (math.radians(38), math.radians(-36), 0); sc.collection.objects.link(so)
    r.filepath = path; bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    out = sys.argv[1]; which = [int(k) for k in sys.argv[2].split(',')] if len(sys.argv) > 2 else range(6); samples = int(sys.argv[3]) if len(sys.argv) > 3 else 24
    for k in which:
        kit.reset(); t = TIERS[k]; h, c = relief(t); grid(h, c, 1)
        if t.get('crystals'): crystals(t, h)
        shoot(f'{out}/rock{k}.png', samples)
        from PIL import Image; Image.open(f'{out}/rock{k}.png').convert('RGB').save(f'{out}/rock{k}.webp', quality=76, method=6); print('rock', k, t['name'], os.path.getsize(f'{out}/rock{k}.webp') // 1024, 'KB', flush=True)
