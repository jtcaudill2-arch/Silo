"""
brass.py - the front of a Grand floor: a slim frame of brass and warm wood round both of
its storeys, with little lamps down the outer edges and a belt where the slab is.

  python brass.py [out=DIR] [samples=48]      # brass.webp and brass_dark.webp, into assets/pics

One picture of 384 x 96 units, six pixels to a unit, for any place there is. It lies over the
whole floor, people too, with its top left corner where the floor begins: the rooms are at 2 to
46 and 50 to 94 and the slab between them at 46 to 50. The stair, 177 to 207, is left open.
"""
import os, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import kit
from kit import *
from PIL import Image, ImageChops, ImageFilter

WIDE, HIGH, GAP = 38.4, 9.6, (17.7, 20.7)
SIDE, EDGE, POST, BELT, ROUND = .46, .3, .2, .29, .55      # how thick: outer columns, top and bottom, beside the stair, half the belt, and how round the corners are
LAMPS_AT = [.92 + k * (HIGH - 1.84) / 8 for k in range(9)]


def rounded(x0, x1, z0, z1, r, n=10):
    return [(cx + r * math.cos(math.radians(a + 90 * i / n)), cz + r * math.sin(math.radians(a + 90 * i / n))) for cx, cz, a in ((x1 - r, z1 - r, 0), (x0 + r, z1 - r, 90), (x0 + r, z0 + r, 180), (x1 - r, z0 + r, 270)) for i in range(n + 1)]


def board(outline, holes, y, thick, m, bevel=.03):
    """A flat board with holes in it, its front at y."""
    cu = bpy.data.curves.new('board', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = thick / 2 - bevel; cu.bevel_depth = bevel; cu.bevel_resolution = 4
    for pts in (outline, *holes):
        s = cu.splines.new('POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = True
        for p, (x, z) in zip(s.points, pts): p.co = (x, z, 0, 1)
    o = bpy.data.objects.new('board', cu); o.location = (0, y + thick / 2, 0); o.rotation_euler.x = math.pi / 2; return kit._add(o, m, smooth=False)


def bead(pts, y, r, m):
    """A brass rod bent all the way round."""
    cu = bpy.data.curves.new('bead', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 6; s = cu.splines.new('POLY'); s.points.add(len(pts) - 1); s.use_cyclic_u = True
    for p, (x, z) in zip(s.points, pts): p.co = (x, y, z, 1)
    return kit._add(bpy.data.objects.new('bead', cu), m, smooth=False)


def half(flip):
    """One side of the stair. Drawn for the left, and turned over for the right."""
    X = lambda x: WIDE - x if flip else x; P = lambda pts: [(X(x), z) for x, z in pts]; x1 = GAP[0]
    wood = mat('#7a3f28', .42, wear=.35, coat=.35); brass = mat('#dcb673', .26, .72, coat=.2); deep = mat('#552c1e', .5, wear=.3)
    mid = HIGH / 2; rooms = [(SIDE, x1 - POST, EDGE, mid - BELT), (SIDE, x1 - POST, mid + BELT, HIGH - EDGE)]
    board(P(rounded(0, x1, 0, HIGH, .34)), [P(rounded(*q, ROUND)) for q in rooms], 0, .3, wood)
    for a, b, c, d in rooms: bead(P(rounded(a - .03, b + .03, c - .03, d + .03, ROUND + .03)), -.02, .06, brass)
    bead(P(rounded(.05, x1 - .05, .05, HIGH - .05, .3)), 0, .05, brass)
    # a lamp for every foot of the outer edge, each in its own cup
    for z in LAMPS_AT:
        cyl(X(SIDE / 2), -.03, z, .165, .07, brass, axis='y', bevel=.02); cyl(X(SIDE / 2), -.07, z, .12, .05, deep, axis='y', bevel=.01); ball(X(SIDE / 2), -.11, z, .105, glow('#ffdf9e', 5.5, dark='#8d8474'), sy=.8)
    # the belt: a band of brass let into the wood, and a stud now and then
    L = x1 - SIDE - POST; n = 8
    for k in range(n):
        a = SIDE + .3 + (L - .6) * k / n; w = (L - .6) / n; cx = X(a + w / 2); slab(rounded(cx - w / 2 + .2, cx + w / 2 - .2, mid - .085, mid + .085, .084, 5), -.02, .06, deep, .01); bead(rounded(cx - w / 2 + .2, cx + w / 2 - .2, mid - .085, mid + .085, .084, 5), -.02, .022, brass)
    for k in range(n + 1): cyl(X(SIDE + .3 + (L - .6) * k / n), -.03, mid, .095, .08, brass, axis='y', bevel=.02)


def shoot(name, out, dark, samples):
    sc = bpy.context.scene; cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = WIDE; cam.location = (WIDE / 2, -20, HIGH / 2); cam.rotation_euler = (math.pi / 2, 0, 0)
    r = sc.render; r.engine = 'CYCLES'; r.resolution_x = round(WIDE * PX); r.resolution_y = round(HIGH * PX); r.film_transparent = True; r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'
    sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = 1.3 if dark else .2
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']
    if dark:
        for node, _ in GLOWS: node.inputs['Emission Strength'].default_value = 0
    bg.inputs['Color'].default_value = rgb('#2c4668' if dark else '#ffe6c4'); bg.inputs['Strength'].default_value = .2 if dark else .7
    c, k = ('#7fa6d8', .28) if dark else ('#fff0d8', 1.0)
    light(WIDE / 2, -6, HIGH + 5, 2300 * k, c, WIDE, aim=(WIDE / 2, 0, HIGH / 2), size_y=2.5); light(-4, -7, HIGH / 2, 500 * k, c, 5, aim=(8, 0, HIGH / 2)); light(WIDE + 4, -7, HIGH / 2, 300 * k, c, 5, aim=(WIDE - 8, 0, HIGH / 2))
    r.filepath = f'{out}/{name}.png'; bpy.ops.render.render(write_still=True); return Image.open(f'{out}/{name}.png').convert('RGBA')


def finish(im, dark):
    """The shade the front throws on the room behind it, and by day what its lamps add."""
    a = im.getchannel('A'); under = ImageChops.offset(a, 0, 5).filter(ImageFilter.GaussianBlur(6)); under.paste(0, (0, 0, im.width, 5)); under = under.point(lambda v: round(v * .22))      # light: the lamps along the ceiling of the best rooms are just below the rail
    gap = Image.new('L', im.size, 255); gap.paste(0, (round(GAP[0] * PX), 0, round(GAP[1] * PX), im.height)); under = ImageChops.multiply(under, gap)
    out = Image.merge('RGBA', (*Image.new('RGB', im.size, '#1d1014').split(), under)); out.alpha_composite(im)
    if not dark:
        g = 46; halo = Image.new('L', (g * 2, g * 2)); halo.putdata([round(150 * max(0, 1 - math.hypot(x - g, y - g) / g) ** 2.1) for y in range(g * 2) for x in range(g * 2)])
        for x in (SIDE / 2, WIDE - SIDE / 2):
            for z in LAMPS_AT:
                spot_ = Image.new('RGBA', im.size); spot_.paste(Image.merge('RGBA', (*Image.new('RGB', halo.size, '#ffd58c').split(), halo)), (round(x * PX) - g, round((HIGH - z) * PX) - g)); out.alpha_composite(spot_)
    return out


if __name__ == '__main__':
    kw = dict(x.split('=', 1) for x in sys.argv[1:]); out = kw.get('out') or f'{os.path.dirname(os.path.dirname(HERE))}/assets/pics'; tmp = tempfile.mkdtemp()
    for dark in (False, True):
        kit.reset(); half(False); half(True); name = 'brass_dark' if dark else 'brass'
        finish(shoot(name, tmp, dark, int(kw.get('samples', 48))), dark).save(f'{out}/{name}.webp', quality=82, method=6, exact=False); print(f'{out}/{name}.webp', os.path.getsize(f'{out}/{name}.webp') // 1024, 'KB')
