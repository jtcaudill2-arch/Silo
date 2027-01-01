"""props.py - furniture and machinery used in more than one room. Built from kit.py."""
import math
import random

import kit
from kit import *


def crate(x, y, z=0, s=0.9, m='wood', rot=0, band='wood_dark'):
    box(x, y, z, s, s, s, mat(m, 0.7, wear=0.7), 0.04, rot)
    for dz in (0.04, s - 0.16): box(x, y, z + dz, s + 0.05, s + 0.05, 0.12, mat(band, 0.7, wear=0.5), 0.02, rot)


def barrel(x, y, z=0, r=0.42, h=1.15, m='teal', band='steel_dark'):
    cyl(x, y, z, r, h, mat(m, 0.45, wear=0.6), bevel=0.05)
    for k in (0.04, 0.36, 0.64, 0.93): cyl(x, y, z + h * k, r + 0.03, 0.06, mat(m, 0.45, wear=0.6), bevel=0.03)
    cyl(x, y, z + h, r * 0.82, 0.02, band); cyl(x + r * .4, y - r * .2, z + h, 0.07, 0.05, 'brass')


def shelf(x, y=DEPTH - 0.45, w=2.0, h=2.8, rows=4, m='steel_dark', fill=None, seed=1):
    """Open racking. fill(x, y, z, i, rnd) puts something on a shelf; leave it out for boxes and tins."""
    rnd = random.Random(seed)
    for sx in (-1, 1):
        for dy in (-0.3, 0.3): box(x + sx * (w / 2 - 0.05), y + dy, 0, 0.09, 0.09, h, m, 0.02)
    for i in range(rows):
        z = 0.15 + i * (h - 0.2) / (rows - 1 if rows > 1 else 1)
        box(x, y, z, w, 0.7, 0.07, m, 0.02)
        if i == rows - 1 and h > 2.6 and not fill: continue
        px = x - w / 2 + 0.3
        gap = (h - 0.2) / max(1, rows - 1) - 0.12
        while px < x + w / 2 - 0.25:
            if fill: px += fill(px, y, z + 0.07, i, rnd, gap) or 0.4
            else:
                s = rnd.uniform(0.28, 0.5); k = rnd.random(); hh = min(gap, rnd.uniform(0.25, 0.6))
                if k < 0.55: box(px + s / 2 - .1, y, z + 0.07, s, 0.45, hh, mat(rnd.choice(['wood', 'cream', 'rust', 'teal', 'olive', 'steel_blue']), 0.65, wear=0.6), 0.04, rnd.uniform(-6, 6))
                else: cyl(px + s / 2 - .1, y, z + 0.07, s * 0.42, hh, mat(rnd.choice(['steel', 'amber', 'red', 'mint', 'copper']), 0.4, wear=0.4))
                px += s + 0.08


def locker(x, y=DEPTH - 0.4, m='steel_blue', w=0.8, h=2.6, n=1, open_=False):
    for i in range(n):
        cx = x + (i - (n - 1) / 2) * (w + 0.02)
        box(cx, y, 0.08, w, 0.7, h, mat(m, 0.45, wear=0.5), 0.05)
        box(cx, y - 0.36, 0.18, w - 0.12, 0.05, h - 0.2, mat(mixc(m, '#ffffff', 0.12), 0.4, wear=0.4), 0.03)
        for k in range(4): box(cx, y - 0.39, h - 0.35 - k * 0.11, w * .5, 0.03, 0.04, 'ink', 0.01)
        box(cx + w * .28, y - 0.41, h * .5, 0.06, 0.06, 0.25, 'chrome', 0.02)


def table(x, y, w=1.8, d=0.9, h=1.05, m='wood', leg='steel_dark'):
    box(x, y, h - 0.1, w, d, 0.1, mat(m, 0.5, wear=0.5), 0.03)
    for sx in (-1, 1):
        for sy in (-1, 1): box(x + sx * (w / 2 - 0.12), y + sy * (d / 2 - 0.12), 0, 0.1, 0.1, h - 0.1, leg, 0.02)


def stool(x, y, m='red', h=0.65):
    cyl(x, y, 0, 0.22, 0.05, 'steel_dark'); cyl(x, y, 0, 0.05, h, 'chrome'); cyl(x, y, h, 0.24, 0.12, mat(m, 0.4), bevel=0.05)


def chair(x, y, m='wood', face=0):
    """face 0 looks at the glass, 90 to the right."""
    a = math.radians(face); bx, by = math.sin(a) * -0.24, math.cos(a) * 0.24
    box(x, y, 0.55, 0.55, 0.55, 0.08, mat(m, .5, wear=.4), 0.03, face)
    for sx in (-1, 1):
        for sy in (-1, 1): box(x + sx * .2, y + sy * .2, 0, 0.07, 0.07, 0.55, 'steel_dark', 0.02)
    box(x + bx, y + by, 0.6, 0.55, 0.07, 0.7, mat(m, .5, wear=.4), 0.03, face)


def screen(x, y, z, w=0.7, h=0.5, color='mint', frame='steel_dark', strength=3.0, lines=True, tilt=0):
    """A picture tube in a chunky case, facing the glass."""
    box(x, y, z, w + 0.18, 0.4, h + 0.18, mat(frame, 0.45, wear=0.3), 0.07)
    box(x, y - 0.2, z + 0.09, w, 0.05, h, glow(color, strength), 0.06)
    if lines:
        for i in range(3): box(x - w * .08 * i, y - 0.235, z + 0.09 + h * (0.22 + 0.24 * i), w * (0.7 - 0.16 * i), 0.012, 0.03, glow('#ffffff', strength * .8), 0)
    mark('screen', x, y - 0.22, z + 0.09 + h / 2, w / 2, color)


def gauge(x, y, z, r=0.2, needle=40):
    cyl(x, y - 0.04, z, r, 0.12, 'brass', axis='y'); cyl(x, y - 0.11, z, r * .82, 0.02, glow('#fff1cf', 0.8), axis='y')
    a = math.radians(needle); L = r * .62
    pipe([(x, y - 0.13, z), (x + math.sin(a) * L, y - 0.13, z + math.cos(a) * L)], 0.018, 'red')


def wheel(x, y, z, r=0.28, m='red'):
    ring(x, y - 0.12, z, r, 0.045, mat(m, 0.35)); cyl(x, y - 0.06, z, 0.07, 0.2, 'steel', axis='y')
    for k in range(3):
        a = k * math.pi / 3; pipe([(x - math.cos(a) * r, y - 0.12, z - math.sin(a) * r), (x + math.cos(a) * r, y - 0.12, z + math.sin(a) * r)], 0.028, mat(m, 0.35))


def console(x, y=DEPTH - 0.6, w=2.0, m='steel_blue', screens=1, color='mint', h=1.15):
    """A desk of switches with a sloping top."""
    box(x, y, 0, w, 0.8, h - 0.2, mat(m, 0.45, wear=0.4), 0.06)
    slope = box(x, y - 0.12, h - 0.28, w, 0.9, 0.16, mat(mixc(m, '#ffffff', 0.15), 0.4, wear=0.3), 0.04); slope.rotation_euler.x = math.radians(20)
    rnd = random.Random(round(x * 10 + w))
    n = int(w / 0.22)
    for i in range(n):
        c = rnd.choice(['amber', 'red', 'mint', 'cream', 'cream'])
        cyl(x - w / 2 + 0.16 + i * 0.22, y - 0.32, h - 0.17, 0.05, 0.07, glow(c, 1.6) if c != 'cream' else mat('cream'), bevel=0.02)
    for i in range(screens): screen(x + (i - (screens - 1) / 2) * 0.98, y + 0.2, h - 0.05, 0.72, 0.52, color)


def tank(x, y, r=0.7, h=2.8, m='steel', z=0.3, band='brass', window=None, legs=True):
    """A standing pressure tank with domed ends. window: colour of the liquid behind a sight glass."""
    mt = mat(m, 0.35, 0.25, wear=0.5)
    cyl(x, y, z, r, h, mt, bevel=0.03); dome(x, y, z + h, r, mt, 0.55)
    for k in (0.12, 0.88): cyl(x, y, z + h * k - 0.05, r + 0.03, 0.1, mat(band, 0.35, 0.5), bevel=0.02)
    if legs:
        for a in (0.6, 2.5, 3.8, 5.6): box(x + math.cos(a) * r * .8, y + math.sin(a) * r * .8, 0, 0.12, 0.12, z + 0.1, 'steel_dark', 0.02)
    if window:
        box(x, y - r + 0.02, z + h * .24, r * .5, 0.12, h * .52, 'steel_dark', 0.05); box(x, y - r - 0.03, z + h * .27, r * .34, 0.06, h * .46, liquid(window, 1.8), 0.04)
        mark('bubble', x, y - r - 0.05, z + h * .3, h * .4, window)


def fan(x, z, r=0.6, y=DEPTH - 0.1, m='steel_dark'):
    """A wall fan behind a guard. The game turns the blades."""
    cyl(x, y, z, r + 0.12, 0.2, mat(m, 0.5, wear=0.4), axis='y'); cyl(x, y - 0.1, z, r, 0.05, 'ink', axis='y')
    ring(x, y - 0.14, z, r + 0.02, 0.05, 'steel')
    mark('fan', x, y - 0.14, z, r)


def potplant(x, y, z=0, s=1.0, pot='rust', leaf='leaf', seed=0):
    rnd = random.Random(seed + round(x * 7))
    cyl(x, y, z, 0.2 * s, 0.32 * s, mat(pot, 0.7, wear=0.4), r2=0.26 * s); cyl(x, y, z + 0.3 * s, 0.23 * s, 0.03, 'soil')
    for i in range(9):
        a = i * 2.4; ln = rnd.uniform(0.3, 0.55) * s
        o = ball(x + math.cos(a) * ln * .45, y + math.sin(a) * ln * .3, z + (0.35 + 0.1 * (i % 3)) * s + ln * .5, ln * .5, mat(rnd.choice([leaf, 'green', 'moss']), 0.55), sx=0.35, sy=0.18, sz=1)
        o.rotation_euler = (0, math.cos(a) * 0.8, a)


def rack_pipes(W, z=3.75, y=DEPTH - 0.35, colors=('copper', 'steel', 'teal'), r=0.09):
    """A run of pipes along the top of the back wall."""
    for i, c in enumerate(colors):
        pipe([(0, y - i * 0.05, z - i * 0.26), (W, y - i * 0.05, z - i * 0.26)], r, mat(c, 0.35, 0.4, wear=0.4))
    n = max(2, round(W / 2))
    for i in range(n): box(W * (i + .5) / n, y + 0.12, z - 0.65, 0.1, 0.3, 0.85, 'steel_dark', 0.02)


def rail(x0, x1, y=0.16, h=0.85, m='amber'):
    """A guard rail at the glass, in front of people."""
    was, Room.fg = Room.fg, True
    pipe([(x0, y, h), (x1, y, h)], 0.045, mat(m, 0.4, wear=0.3)); pipe([(x0, y, h * .55), (x1, y, h * .55)], 0.03, mat(m, 0.4, wear=0.3))
    n = max(2, round((x1 - x0) / 1.2) + 1)
    for i in range(n): cyl(x0 + (x1 - x0) * i / (n - 1), y, 0, 0.045, h, mat(m, 0.4, wear=0.3))
    Room.fg = was


def front(make, *a, **kw):
    """Build something in front of people: front(crate, 5.6, 0.2, s=0.6). Keep it low and to the side."""
    was, Room.fg = Room.fg, True
    try: return make(*a, **kw)
    finally: Room.fg = was


def best(W, tiles, band='#f8ead0', fringe=None, lamp='#ffdc98', every=1.2):
    """
    What tells the best of a kind from across the room: a pale cornice along the glass with a row of
    lamps in it, and a polished floor of two colours. fringe is the colour of the scallops under it.
    """
    y, z = -.1, H - .4; b = mat(band, .4, wear=.08, coat=.4); br = mat('brass', .28, .65); n = round(W / every)
    box(W / 2, y + .1, z, W, .3, .42, b, .05); cyl(W / 2, y - .06, z, .05, W, br, axis='x', bevel=0); cyl(W / 2, y - .06, H - .05, .03, W, br, axis='x', bevel=0)
    for i in range(n):
        x = W * (i + .5) / n; cyl(x, y - .07, z + .2, .125, .06, br, axis='y', bevel=.015); ball(x, y - .13, z + .2, .095, glow(lamp, 9), sy=.8)
    if fringe:
        q = W / (n * 2); slab([(0, z + .04), *[(q * (k + .5 - .5 * math.cos(math.pi * t / 8)), z - .3 * math.sin(math.pi * t / 8)) for k in range(n * 2) for t in range(9)], (W, z + .04)][::-1], y + .02, .05, mat(fringe, .8, wear=.1), .01)
    light(W / 2, .9, H - .5, 26 * W / 6.4, '#ffe6bc', W, aim=(W / 2, 3.2, 1.2), size_y=.4)
    if not tiles: return
    m = round(W / .96); pair = [mat(c, .22, wear=.08, coat=.6) for c in tiles]
    for k in (0, 1):
        def make(bm):
            for i in range(m):
                for j in range(4):
                    if (i + j) % 2 != k: continue
                    a, c = W * i / m + .012, W * (i + 1) / m - .012; d, e = DEPTH * j / 4 + .012, DEPTH * (j + 1) / 4 - .012; bm.faces.new([bm.verts.new(v) for v in ((a, d, .016), (c, d, .016), (c, e, .016), (a, e, .016))])
        kit._add(kit._mesh('best', make), pair[k], smooth=False)


def garland(W, colours=('#f2542e', '#ffc53d', '#2fb0a0', '#f58fb0', '#6a8fe8'), y=.3, top=H - .06, sag=.3, n=24, spans=6):
    """The same for places under the sky, where a cornice would be wrong: big paper lanterns on a line, from wall to wall."""
    at = lambda x: top - sag * (1 - (2 * ((x / W * spans) % 1) - 1) ** 2) * .9; pipe([(W * i / 96, y, at(W * i / 96)) for i in range(97)], .018, 'rubber')
    for i in range(n):
        x = W * (i + .5) / n; z = at(x) - .34; c = colours[i % len(colours)]; ball(x, y, z, .27, glow(c, .9, dark=mixc(c, '#20182a', .5)), sz=.86); [cyl(x, y, z + s * .24 - .03, .1, .06, mat('brass', .3, .6), bevel=.01) for s in (-1, 1)]; cyl(x, y, z + .25, .012, .1, 'rubber', bevel=0)
