"""stair.py - the spiral stair down the middle of the silo: one floor of it, made to tile."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit
from kit import *

W, F = 2.6, 4.8            # 26 x 48 world pixels to a floor
TILT = math.radians(13)


def build():
    f = F / math.cos(TILT)
    wall = mat('#7d756b', 0.8, wear=0.8); post = mat('#4a4e58', 0.45, 0.2, wear=0.4); tread = mat('#c98a3a', 0.5, wear=0.6); rim = mat('#8f9aa3', 0.35, 0.4)
    box(0, 1.5, -2 * f, W + .4, .3, 5 * f, wall, 0)
    cyl(0, 0, -2 * f, .13, 5 * f, mat('#aab4ba', .3, .5), bevel=0)
    for k in range(-2, 3):
        z0 = k * f
        for s in (-1, 1): box(s * (W / 2 - .1), 1.2, z0, .2, .7, f, post, .04)
        box(0, 1.35, z0 + f - .55, W, .1, .5, mat('#5f5a56', .8), .03)
        n = 16
        for i in range(n):
            a = 2 * math.pi * i / n - math.pi / 2; z = z0 + f * i / n
            o = box(0, 0, z, .98, .36, .07, tread, .02)
            for v in o.data.vertices: v.co.x += .5; v.co.y *= .55 + v.co.x * .55
            o.rotation_euler.z = a
        pts = [(math.cos(2 * math.pi * i / 48 - math.pi / 2) * .98, math.sin(2 * math.pi * i / 48 - math.pi / 2) * .98, z0 + f * i / 48) for i in range(49)]
        pipe(pts, .05, rim, bend=.01); pipe([(x, y, z + .82) for x, y, z in pts], .035, mat('#d9702f', .4), bend=.01)
        for i in range(0, 48, 6): pipe([pts[i], (pts[i][0], pts[i][1], pts[i][2] + .82)], .022, rim)
        # a lamp on the back wall at every floor
        for s in (-1, 1):
            cyl(s * .78, 1.3, z0 + 3.75, .13, .1, 'steel_dark', axis='y'); ball(s * .78, 1.2, z0 + 3.75, .1, glow('#ffc067', 9)); light(s * .78, .9, z0 + 3.75, 13, '#ffbe70', .2, 'POINT')


def shoot(out, dark):
    sc = bpy.context.scene; f = F / math.cos(TILT)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = F; cam.data.sensor_fit = 'VERTICAL'
    mid = f / 2; d = 20; cam.location = (0, -d * math.cos(TILT), mid + d * math.sin(TILT)); cam.rotation_euler = (math.pi / 2 - TILT, 0, 0)
    r = sc.render; r.engine = 'CYCLES'; r.resolution_x = round(W * PX); r.resolution_y = round(F * PX); r.film_transparent = False
    sc.cycles.samples = 96; sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.exposure = .9 if dark else .2
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']
    if dark:
        for node, _ in GLOWS: node.inputs['Emission Strength'].default_value = 0
        for o in LAMPS: o.data.energy = 0
        bg.inputs['Color'].default_value = rgb('#2c4668'); bg.inputs['Strength'].default_value = .16
    else: bg.inputs['Color'].default_value = rgb('#ffe9cf'); bg.inputs['Strength'].default_value = .55
    s = bpy.data.lights.new('s', 'SUN'); s.energy = .25 if dark else .9; s.color = rgb('#7fa6d8' if dark else '#fff0d8')[:3]; s.angle = .5
    so = bpy.data.objects.new('s', s); so.rotation_euler = (math.radians(55), math.radians(-18), 0); sc.collection.objects.link(so)
    r.filepath = f'{out}/stair{"_dark" if dark else ""}.png'; bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    kit.reset(); build(); shoot(sys.argv[1], len(sys.argv) > 2 and sys.argv[2] == 'dark')
