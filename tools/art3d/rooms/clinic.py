"""clinic: white beds with mint covers, a round lamp on a long arm, a wall of coloured bottles and a scanner."""
import kit
from props import *
from rooms.residences import books, bulbs, drape, many, mug, oval, picture

LOOK = dict(wall='#e9efe4', dado='#7cc0ab', trim='#4a8b80', floor='#d9e2d6', plan='tiles', ceil='#b9c9c2', fill='#f6f4e6')
MEDS = ('#d9694f', '#e8a743', '#3f8fb8', '#5fae6a', '#8a68b0', '#efe2c4')


def cross(x, y, z, r, m, thick=.05):
    """A green cross, for a sign or a tin."""
    many([(x, y, z, r * 2, thick, r * .68, 0, 0), (x, y - .001, z, r * .68, thick, r * 2, 0, 0)], [as_mat(m)], .02)


def ward_bed(x, tier, flip=False, y=2.85, cover='mint'):
    """An iron bed on wheels, its head raised a little. Head to the left, or right when flipped."""
    d = -1 if flip else 1; w = 2.7; fr = mat('white', .35, wear=.5 if tier == 1 else .2, coat=.3); z = .72
    for s, h in ((-1, 1.62), (1, 1.2)):
        px = x + s * d * w / 2
        pipe([(px, y - .58, .12), (px, y - .58, h), (px, y + .58, h), (px, y + .58, .12)], .055, fr, .22)
        for k in (-.3, 0, .3): cyl(px, y + k, z, .025, h - z - .02, fr)
        for yy in (-.58, .58): cyl(px, y + yy, .1, .1, .06, 'rubber', axis='x')
    box(x, y, z - .1, w - .06, 1.1, .12, fr, .03); cloth(x, y, z, w - .12, 1.14, mat('white', .9), .2, .08)
    cloth(x - d * .95, y - .04, z + .22, .66, .95, mat('white', .9), .16, .14)
    c = mat(cover, .92, wear=.4 if tier == 1 else .15); cloth(x + d * .36, y - .02, z + .18, 1.85, 1.24, c, .12, .1)
    drape(x + d * .36 - .9, x + d * .36 + .9, y - .62, z - .22, z + .22, c, folds=8, amp=.018); box(x - d * .5, y - .635, z - .2, .12, .03, .42, 'white', .01)
    # the chart at the foot
    q = x + d * (w / 2 - .02); o = box(q - d * .3, y - .67, z - .28, .36, .04, .46, 'wood', .015); box(q - d * .3, y - .695, z - .25, .3, .02, .38, 'paper', 0); pipe([(q - d * .42, y - .71, z - .08), (q - d * .36, y - .71, z - .02), (q - d * .3, y - .71, z - .14), (q - d * .24, y - .71, z), (q - d * .18, y - .71, z - .05)], .012, 'red', .01)
    bed(x, y - .1, z + .28, flip)


def arm_lamp(x, tier, y=2.5, z=3.1, reach=1.0, flip=False):
    """The big round lamp over the bed. This is what the room is, from across the silo."""
    d = -1 if flip else 1; fr = mat('white', .3, wear=.3 if tier == 1 else .1, coat=.4); jt = mat('steel', .3, .4); bx = x - d * reach
    cyl(bx, y + .4, H - .12, .28, .12, fr); cyl(bx, y + .4, H - .55, .07, .5, jt); ball(bx, y + .4, H - .55, .13, fr)
    pipe([(bx, y + .4, H - .55), (x - d * .1, y + .2, z + .72)], .065, fr); ball(x - d * .1, y + .2, z + .72, .12, jt); pipe([(x - d * .1, y + .2, z + .72), (x, y, z + .25)], .055, fr)
    # the head tips towards the glass so its face shows
    t = math.radians(24); n = Vector((0, -math.sin(t), -math.cos(t))); up = Vector((0, math.cos(t), -math.sin(t))); c = Vector((x, y, z))
    def disc(r, h, off, m, r2=None): o = cyl(0, 0, 0, r, h, m, r2=r2, bevel=.03, seg=56); p = c + n * off; o.location = p; o.rotation_euler = (-t, 0, 0); return o
    disc(.72, .2, 0, fr, .62); disc(.74, .06, .09, mat('mint', .35, coat=.4)); disc(.62, .03, .12, 'chrome')
    for k in range(7):
        a = k * math.pi / 3; r = .4 if k else 0; p = c + n * .15 + Vector((math.cos(a) * r, 0, 0)) + up * math.sin(a) * r; ball(p.x, p.y, p.z, .145, glow('#fff4d6', 9), sz=.6)
    light(x, y - .25, z - .35, 85 - 10 * tier, '#fff0d2', .9, aim=(x, y, 0)); mark('lamp', x, y - .1, z - .1, .7, '#fff4d6')
    pipe([(x + .7, y - .1, z), (x + .92, y - .15, z - .1), (x + .92, y - .15, z - .32)], .03, 'mint', .08)


def drip(x, y=3.0, c='#e2574c', d=1):
    """A bag on a pole."""
    ch = mat('chrome', .25, .5)
    for a in (.3, 2.4, 4.5): pipe([(x, y, .1), (x + math.cos(a) * .3, y + math.sin(a) * .3, .05)], .03, ch)
    cyl(x, y, .05, .03, 2.65, ch); pipe([(x - .2, y, 2.58), (x - .2, y, 2.7), (x + .2, y, 2.7), (x + .2, y, 2.58)], .02, ch, .05)
    box(x - d * .2, y - .02, 2.02, .3, .12, .52, glow(c, .9, dark=mixc(c, '#20242a', .5)), .05); box(x - d * .2, y - .09, 2.32, .22, .02, .14, 'white', .01); cyl(x + d * .2, y, 2.2, .07, .3, glass('#d8f0f0', .35)); cyl(x + d * .2, y, 2.2, .05, .16, mat('sky', .2))
    pipe([(x - d * .2, y, 2.02), (x - d * .2, y - .1, 1.6), (x - d * .5, y - .2, 1.35), (x - d * .85, y - .3, 1.12)], .016, c, .2); mark('drip', x - d * .2, y - .1, 1.9, .1, c)


def bottles(x0, x1, y, z, h, seed=1):
    rnd = random.Random(seed); x = x0
    while x < x1 - .1:
        r = rnd.uniform(.07, .115); hh = min(h, rnd.uniform(.3, .5)); c = rnd.choice(MEDS); k = rnd.random(); x += r
        if k < .7: cyl(x, y, z, r, hh * .72, mat(c, .2, coat=.6), bevel=.02); cyl(x, y, z + hh * .72, r * .45, hh * .14, mat(c, .2)); cyl(x, y, z + hh * .84, r * .55, hh * .14, 'white' if c != '#efe2c4' else 'ink'); box(x, y - r, z + hh * .18, r * 1.3, .02, hh * .32, 'paper', .005)
        else: box(x + .05, y, z, .24, .2, hh * .7, 'white', .015); cross(x + .05, y - .1, z + hh * .35, .055, 'green', .02); x += .1
        x += r + .035


def cabinet(x, tier, w=1.5, z=0.0):
    """Glass doors, a hundred bottles, and a light inside once there is power to spare."""
    y = 3.82; h = 3.0; fr = mat('white', .4, wear=.5 if tier == 1 else .2, coat=.2); lit = {1: .12, 2: .3, 3: .5}[tier]
    box(x, y + .28, z, w, .1, h, fr, .03); box(x, y + .21, z + 1.1, w - .1, .03, h - 1.2, glow('#bfe8d2', lit, dark='#6fa392'), 0)
    for s in (-1, 1): box(x + s * w / 2, y, z, .09, .66, h, fr, .03)
    box(x, y, z + h - .04, w + .16, .72, .12, mat('mint', .4, coat=.3), .04); box(x, y, z, w, .64, 1.08, fr, .03)
    for i in range(2):
        for s in (-1, 1): box(x + s * w / 4, y - .33, z + .14 + i * .46, w / 2 - .1, .04, .4, mat('mint', .4, wear=.3), .025); box(x + s * w / 4, y - .37, z + .3 + i * .46, .16, .04, .04, 'chrome', .01)
    for i in range(3): zz = z + 1.1 + i * .62; box(x, y, zz, w - .06, .6, .05, fr, .01); bottles(x - w / 2 + .1, x + w / 2 - .08, y - .08, zz + .05, .5, seed=round(x * 3) + i)
    for s in (-1, 1): box(x + s * .04, y - .34, z + 1.12, .05, .05, h - 1.2, 'chrome', .01); ball(x + s * .1, y - .37, z + 1.9, .04, 'brass')
    if tier > 1: light(x, y - .5, z + 2.1, 3 * tier, '#f2ffe8', .8)


def screen_curtain(x0, x1, y=3.5, z=2.95, c='mint', wear=.3):
    """A curtain on a rail, half drawn."""
    cyl((x0 + x1) / 2, y, z, .03, x1 - x0 + .1, 'chrome', axis='x'); n = max(2, round((x1 - x0) / .25))
    for s in (x0, x1): cyl(s, y, z, .02, H - z, 'chrome')
    drape(x0, x1, y, .3, z, mat(c, .9, wear=wear), folds=round((x1 - x0) / .2), amp=.07); drape(x0, x1, y - .012, .55, .8, mat('white', .9), folds=round((x1 - x0) / .2), amp=.066)


def xray(x, z=1.95, w=1.1, h=1.3, kind='ribs'):
    """A light box with somebody's ribs on it."""
    y = DEPTH; box(x, y - .07, z, w + .2, .14, h + .2, mat('steel_blue', .4, wear=.3), .05); box(x, y - .15, z + .1, w, .03, h, glow('#4aa6c4', 1.5, dark='#24414e'), .01); b = glow('#e8fbff', 2.4, dark='#6f8a92'); g = y - .18; c = z + .1
    if kind == 'ribs':
        cyl(x, g, c + .12, .035, h * .82, b, bevel=0)
        for k in range(5):
            q = c + h * (.78 - k * .13); a = w * (.24 + .05 * math.sin(k * .8))
            for s in (-1, 1): pipe([(x, g, q), (x + s * a * .7, g, q + .05), (x + s * a, g, q - .1), (x + s * a * .6, g, q - .17)], .025, b, .12)
        for s in (-1, 1): pipe([(x, g, c + h * .9), (x + s * w * .36, g, c + h * .94)], .028, b)
        o = ball(x + .1, g - .01, c + h * .55, .1, glow('#ff8a7a', 1.8, dark='#7a4a48'), sy=.1)
    else:
        for k in range(5): a = math.radians(-34 + k * 17); L = h * (.36 if k else .26) * (1.12 if k == 2 else 1); p = (x + math.sin(a) * .16, g, c + h * .42); [pipe([(p[0] + math.sin(a) * L * u, g, p[2] + math.cos(a) * L * u), (p[0] + math.sin(a) * L * v, g, p[2] + math.cos(a) * L * v)], .03, b) for u, v in ((0, .4), (.48, .74), (.82, 1))]
        ball(x, g, c + h * .32, .1, b, sy=.2); ball(x + .1, g, c + h * .3, .07, b, sy=.2); ball(x - .1, g, c + h * .3, .07, b, sy=.2)
        for s in (-1, 1): pipe([(x + s * .06, g, c + h * .2), (x + s * .06, g, c + .04)], .03, b)
    light(x, y - .6, z + h / 2, 9, '#8fdcf0', w * .8, aim=(x, 0, 1)); mark('screen', x, g, z + .1 + h / 2, w / 2, 'sky')


def monitor(x, y, z=0, tier=1, stand=True):
    """Beep. Beep. Beep."""
    if stand: cyl(x, y, .08, .3, .05, 'steel_dark'); cyl(x, y, .1, .045, 1.25, 'chrome'); z = 1.35
    box(x, y, z, .86, .42, .66, mat('mint', .4, wear=.3), .09); box(x, y - .21, z + .12, .66, .04, .42, glow('#1f5a4a', .8, dark='#16241f'), .05); mark('screen', x, y - .23, z + .33, .33, 'mint'); g = glow('#a8ffcf', 5, dark='#3a5a4c')
    pipe([(x - .3, y - .24, z + .3), (x - .14, y - .24, z + .3), (x - .08, y - .24, z + .46), (x, y - .24, z + .18), (x + .06, y - .24, z + .34), (x + .1, y - .24, z + .3), (x + .3, y - .24, z + .3)], .014, g, .01)
    for k, c in enumerate(('red', 'amber', 'mint')): cyl(x - .22 + k * .13, y - .22, z + .06, .03, .04, glow(c, 3), axis='y')
    mark('blink', x - .22, y - .24, z + .06, .05, 'red')


def trolley(x, y=2.3, tier=1):
    """Bandages, a kidney dish, lollipops for the brave."""
    ch = mat('chrome', .25, .5)
    for sx in (-1, 1):
        for sy in (-1, 1): cyl(x + sx * .4, y + sy * .24, .1, .025, .95, ch); ball(x + sx * .4, y + sy * .24, .07, .06, 'rubber')
    for z in (.36, .96): box(x, y, z, .92, .58, .05, mat('white', .3, coat=.4), .02); pipe([(x - .45, y - .29, z + .12), (x + .45, y - .29, z + .12)], .015, ch)
    for k, c in enumerate(('white', '#f3e3d0', 'white')): cyl(x - .28 + k * .2, y, .41, .1, .16, mat(c, .9)); ball(x - .28 + k * .2, y - .02, .49, .02, 'ink')
    cyl(x + .24, y, 1.01, .1, .2, glass('#d8f0f0', .3)); [(cyl(x + .24 + math.cos(a) * .05, y + math.sin(a) * .05, 1.04, .01, .28, 'white'), ball(x + .24 + math.cos(a) * .08, y + math.sin(a) * .06, 1.36 + .04 * (i % 2), .065, mat(c, .25, coat=.6))) for i, (a, c) in enumerate(((0, 'red'), (1.6, 'yellow'), (3.1, 'teal'), (4.6, 'orange')))]
    o = cyl(x - .16, y - .08, 1.01, .14, .06, 'chrome', r2=.18); o.scale = (1.2, .7, 1); cyl(x - .16, y - .08, 1.05, .035, .3, 'white', axis='x'); bottles(x - .42, x - .22, y + .16, 1.01, .3, 3)


def bones(x, tier, y=3.55, s=1.0):
    """Everybody calls him Clive."""
    b = mat('bone', .5, coat=.2); cyl(x, y, 0, .3, .06, 'wood_dark'); cyl(x, y + .1, 0, .025, 2.4, 'steel_dark')
    ball(x, y, 2.3, .22, b, sz=1.05, sy=.95); box(x, y - .05, 2.02, .22, .26, .14, b, .05); [ball(x + k * .085, y - .19, 2.29, .06, 'ink', sy=.4) for k in (-1, 1)]; ball(x, y - .21, 2.18, .025, 'ink', sy=.4); many([(x + k * .045, y - .18, 2.09, .03, .02, .07, 0, 0) for k in (-2, -1, 0, 1, 2)], [mat('ink')], 0)
    cyl(x, y, .98, .035, 1.05, b)
    for k in range(4): o = ring(x, y, 1.76 - k * .13, .2 + .025 * (k in (1, 2)), .026, b, axis='z'); o.scale.y = .7
    pipe([(x - .3, y, 1.88), (x + .3, y, 1.88)], .032, b); ball(x, y, .98, .18, b, sz=.55, sy=.6)
    for k in (-1, 1):
        pipe([(x + k * .3, y, 1.88), (x + k * .36, y, 1.4), (x + k * .32, y - .08, .98)], .03, b, .03); ball(x + k * .32, y - .08, .92, .06, b); ball(x + k * .36, y, 1.42, .045, b)
        pipe([(x + k * .12, y, .96), (x + k * .15, y, .5), (x + k * .14, y, .12)], .035, b, .03); ball(x + k * .15, y, .52, .055, b); ball(x + k * .15, y - .08, .1, .06, b, sy=1.8, sz=.7)
    if tier > 1: cyl(x, y, 2.45, .33, .04, mat('amber', .8)); cyl(x, y, 2.46, .19, .17, mat('amber', .8), r2=.16); cyl(x, y, 2.48, .195, .05, 'red')


def scanner(x, tier, y=3.25):
    """The big ring. It takes the poison out of you, slowly, and it hums."""
    z = 1.62; sh = mat('white', .3, wear=.45 if tier == 1 else .15, coat=.5); ac = mat('teal', .35, coat=.4)
    box(x, y + .1, 0, 2.5, 1.1, .5, ac, .1); box(x, y + .1, .4, 1.9, .95, .5, sh, .12)
    o = ring(x, y + .1, z, 1.06, .4, sh); o.scale = (1, 1, 1.35); cyl(x, y + .12, z, 1.0, .9, sh, axis='y', bevel=.1); cyl(x, y - .34, z, .86, .03, mat('steel_dark', .4), axis='y')
    ring(x, y - .4, z, .8, .055, glow('#5fe8b0', {1: 1.2, 2: 1.6, 3: 2.2}[tier])); cyl(x, y - .36, z, .72, .03, glow('#2c7f78', .8, dark='#1b2f33'), axis='y'); ring(x, y - .38, z, .52, .02, glow('#8ff0c8', 2)); mark('lamp', x, y - .4, z, .85, '#8ff0c8'); light(x, y - .8, z, 20, '#9ff5d0', .9)
    for k in range(12): a = k * math.pi / 6; ball(x + math.cos(a) * 1.22, y - .42, z + math.sin(a) * 1.22, .045, glow(['#8ff0c8', 'amber'][k % 3 == 0], 4))
    for a in (0, math.pi / 2, math.pi): mark('blink', x + math.cos(a) * 1.22, y - .44, z + math.sin(a) * 1.22, .06, 'amber')
    box(x, y - .75, .72, .92, 1.1, .1, sh, .04); cloth(x, y - .75, .8, .84, 1.05, mat('mint', .9), .12, .08); cloth(x, y - .55, .94, .6, .4, mat('white', .9), .12, .1); box(x, y - .7, .1, .5, .8, .64, ac, .06)
    pipe([(x + .9, y + .2, 2.7), (x + 1.0, y + .2, 3.3), (x + 1.0, y + .2, H)], .1, ac); pipe([(x - .9, y + .2, 2.7), (x - 1.0, y + .2, 3.4), (x - 1.0, y + .2, H)], .1, mat('steel', .3, .4))


def poster(x, z=2.0, kind='eyes'):
    y = DEPTH; box(x, y - .02, z, .84, .03, 1.15, 'white', .005); g = y - .045
    if kind == 'eyes': [text(s, x, g, z + q, h, 'ink', .004) for s, q, h in (('E', .72, .42), ('F P', .44, .28), ('T O Z', .24, .2), ('L P E D', .09, .13))]
    else:
        ball(x - .1, g, z + .62, .15, 'red', sy=.06); ball(x + .1, g, z + .62, .15, 'red', sy=.06); slab([(x - .235, z + .58), (x + .235, z + .58), (x, z + .28)], g - .005, .012, 'red', 0); text('WASH', x, g, z + .9, .2, 'teal', .004); text('HANDS', x, g, z + .08, .19, 'teal', .004)


def basin(x):
    y = 3.85; box(x, y - .05, 1.0, .8, .6, .3, mat('white', .2, coat=.6), .1); oval(x, y - .1, 1.29, .28, .02, mat('sky', .2), 1, .7); cyl(x, y + .05, 0, .09, 1.0, 'white'); pipe([(x, y + .25, 1.3), (x, y + .25, 1.6), (x, y - .05, 1.6), (x, y - .05, 1.5)], .035, 'chrome', .1); ball(x + .15, y + .2, 1.36, .05, 'red'); ball(x - .15, y + .2, 1.36, .05, 'blue')
    f = cyl(x, DEPTH - .05, 2.3, .42, .06, 'chrome', axis='y', seg=56); f = cyl(x, DEPTH - .09, 2.3, .36, .03, mat('#d4e8ea', .08, .5), axis='y', seg=56); box(x + .55, DEPTH - .06, 1.72, .4, .05, .05, 'chrome', .01); drape(x + .4, x + .7, DEPTH - .1, 1.0, 1.75, mat('mint', .9), folds=3, amp=.025)


def green_sign(x, tier, y=3.6, z=3.62):
    """The cross over the door to the medicines."""
    box(x, y, z, .66, .16, .66, mat('white', .35, coat=.4), .08); cross(x, y - .1, z + .33, .22, glow('#1fc46c', {1: .7, 2: .9, 3: 1.1}[tier], dark='#3f8a5c')); mark('blink', x, y - .12, z + .33, .28, '#5fe09a'); cyl(x, y, z + .6, .025, H - z - .6, 'chrome')


def build(bays, tier):
    W, t = shell(bays, dict(LOOK, wall='#e9efe4' if tier == 1 else '#dbeade'), tier, panels=False)
    n = round(W / .4); many([(W * (i + .5) / n, DEPTH - .02, 1.47 + .22 + j * .4, W / n - .035, .035, .365, 0, 0) for i in range(n) for j in range(2)], [mat('#f4f5ec', .25, wear=.35 if tier == 1 else .1, coat=.4)], .012); box(W / 2, DEPTH - .04, 2.28, W, .08, .09, mat('teal', .4), .02)
    if bays == 1:
        ward_bed(2.35, tier); arm_lamp(2.55, tier, reach=1.05); drip(4.05); cabinet(5.15, tier, 1.3); poster(1.15, 2.5); green_sign(5.1, tier)
        post(2.85, 'tend', flip=True); post(4.2, 'read'); post(5.55, 'work', flip=True)
    elif bays == 2:
        screen_curtain(.3, .95); ward_bed(2.55, tier); arm_lamp(2.7, tier); drip(4.25); poster(4.0, 2.85, 'wash'); cabinet(5.35, tier, 1.5); green_sign(5.35, tier, z=3.4)
        post(1.0, 'read'); post(3.5, 'tend', flip=True); post(4.95, 'work')
        xray(7.75, 1.9); monitor(8.85, 3.6, tier=tier); scanner(10.45, tier); bones(12.2, tier); tube_lamp(9.9, 1.9, 2.4, '#f2fff2', 62)
        trolley(8.0, 2.4, tier); post(7.55, 'talk'); post(8.95, 'work'); post(11.95, 'read', flip=True)
    elif bays == 3:
        screen_curtain(.3, 1.0); ward_bed(2.6, tier); arm_lamp(2.75, tier); drip(4.3); poster(4.15, 2.85, 'wash'); xray(5.35, 1.9)
        post(1.1, 'read'); post(3.75, 'tend', flip=True); post(5.4, 'work')
        cabinet(7.6, tier, 1.6); scanner(9.9, tier); monitor(11.6, 3.5, tier=tier); green_sign(7.4, tier, z=3.4); trolley(7.5, 2.3, tier); tube_lamp(9.6, 1.9, 3.0, '#f2fff2', 68); post(7.1, 'work'); post(8.55, 'talk', flip=True); post(11.4, 'work', flip=True)
        bones(12.85, tier); poster(13.75, 2.0); ward_bed(16.1, tier, True, cover='sky'); arm_lamp(15.9, tier, flip=True); drip(14.35, c='#e8a743', d=-1); screen_curtain(18.0, 18.9, c='sky'); post(13.3, 'read'); post(14.75, 'tend'); post(17.75, 'talk', flip=True)
    else:
        screen_curtain(.3, 1.0); ward_bed(2.6, tier); arm_lamp(2.75, tier); drip(4.3); poster(4.15, 2.85, 'wash'); xray(5.35, 1.9)
        post(1.1, 'read'); post(4.0, 'tend', flip=True); post(5.5, 'work')
        cabinet(7.55, tier, 1.6); scanner(9.85, tier); monitor(11.55, 3.5, tier=tier); green_sign(7.4, tier, z=3.4); trolley(7.5, 2.3, tier); tube_lamp(10.1, 1.9, 2.8, '#f2fff2', 68); post(7.1, 'work'); post(8.55, 'talk', flip=True); post(11.3, 'work', flip=True)
        basin(13.6); cabinet(15.0, tier, 1.3); ward_bed(17.35, tier, cover='sky'); arm_lamp(17.5, tier); drip(18.95, c='#e8a743'); post(14.3, 'work', flip=True); post(17.6, 'tend', flip=True); post(19.0, 'read')
        bones(20.0, tier); xray(21.1, 2.05, kind='hand'); ward_bed(22.95, tier, True); arm_lamp(22.7, tier, flip=True); screen_curtain(24.6, 25.3, c='sky'); post(20.7, 'tend'); post(24.5, 'read', flip=True)
    for b in range(bays): light(b * BAY + 3.2, 1.1, H - .3, {1: 42, 2: 36, 3: 32}[tier], '#fbf6e4', 2.8)
    if tier == 3:       # a line of soft light round the wall, and something green
        cyl(W / 2, DEPTH - .1, 2.4, .03, W - .6, glow('#6fe8b4', 1.3), axis='x'); [light(b * BAY + 3.2, DEPTH - .5, 2.5, 3, '#c8ffe4', 5, size_y=.2, aim=(b * BAY + 3.2, DEPTH, 3.4)) for b in range(bays)]
        for b in range(bays): potplant(*((5.9, 2.9) if b == 0 and bays > 1 else (b * BAY + .45, 3.0)), 0, 1.3, 'teal', seed=b)
