"""clinic: a ward of white beds between mint curtains, a round scanner that hums, and a desk under a green cross."""
from rooms.things import *

LOOK = {1: dict(wall='#c9ccba', dado='#8fa394', trim='#5f7268', floor='#a9ad9f', plan='tiles', ceil='#8f988e', fill='#f6f4e6'),
        2: dict(wall='#dbeade', dado='#7cc0ab', trim='#4a8b80', floor='#d9e2d6', plan='tiles', ceil='#b9c9c2', fill='#f6f4e6'),
        3: dict(wall='#f2f1e2', dado='#54b698', trim='#2f7f6d', floor='#eae6d6', plan='tiles', ceil='#cfe2d8', fill='#f6f4e6')}
WEAR = {1: .9, 2: .4, 3: .15}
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


def tiles(W, tier):
    """White tiles to head height. Some have come off in the old one."""
    n = round(W / .4); rnd = random.Random(3); gone = .13 if tier == 1 else 0
    many([(W * (i + .5) / n, DEPTH - .02, 1.47 + .22 + j * .4, W / n - .035, .035, .365, 0, 1 if tier == 3 and j == 1 and i % 2 else 0) for i in range(n) for j in range(2) if rnd.random() >= gone], [mat({1: '#dcdccb', 2: '#f4f5ec', 3: '#fbfcf4'}[tier], .25, wear={1: .6, 2: .1, 3: .05}[tier], coat=.4), mat('mint', .25, coat=.4)], .012)
    box(W / 2, DEPTH - .04, 2.28, W, .08, .09, mat({1: '#7f9488', 2: 'teal', 3: 'brass'}[tier], .4), .02)
    if tier == 3: box(W / 2, DEPTH - .02, 3.8, W, .04, H - 3.8, mat('#8fd8b8', .6), 0); box(W / 2, DEPTH - .05, 3.76, W, .1, .07, mat('brass', .35, .4), .015)


def ward(x, i, tier, n=4, pitch=3.4):
    """Four beds in a row with a curtain between each two, and what belongs beside a bed."""
    c = {1: ['#a9b8a4', '#b8b49c'], 2: ['#6cc4a0', '#8fd4c8'], 3: ['#3fbf92', '#6fd0c4']}[tier][i % 2]
    ward_bed(x, tier, cover={1: ['#a3b39a', '#b3a58a'], 2: ['mint', 'sky'], 3: ['#7fd8b4', '#8fd4ea']}[tier][i % 2])
    y = DEPTH; c0 = 19.2 + (x + .05 - 19.2) * 1.063; nx = c0 - .95 if tier < 3 else c0 - 1.0      # the middle of what shows between two curtains
    box(nx, y - .05, 2.55, .56, .06, .5, 'white', .04); text(str(i + 1), nx, y - .09, 2.67, .36, mat('teal', .6), .006)
    if i < n - 1: screen_curtain(x + 1.3, x + 2.2, 2.55, 3.35, c, WEAR[tier])
    # a locker by the head, and something on it
    lx = x + 1.72 if i < n - 1 else x + 1.75
    if tier > 1 or i % 2 == 0: box(lx, 3.75, 0, .66, .6, 1.0, mat('white', .4, wear=WEAR[tier]), .04); box(lx, 3.43, .56, .5, .04, .34, mat('mint', .4), .02)
    # over the bed: a lamp on the wall, a picture, a drip
    if tier == 2: cyl(c0 - .1, y - .1, 2.62, .05, .12, 'brass' if tier == 3 else 'chrome', axis='y'); pipe([(c0 - .1, y - .12, 2.62), (c0 - .1, y - .45, 2.75)], .03, 'brass' if tier == 3 else 'chrome'); cyl(c0 - .1, y - .5, 2.62, .26, .22, mat('teal' if tier == 2 else 'brass', .35, coat=.4), r2=.1); ball(c0 - .1, y - .5, 2.63, .1, glow('#fff0c8', 10)); light(c0 - .1, y - .75, 2.5, 13, '#ffeccc', .3, 'POINT'); mark('lamp', c0 - .1, y - .5, 2.62, .24, '#fff0c8')
    if tier == 2 and i % 2 == 0: picture(c0 + .75, 2.6, .85, .66, ['flower', 'hills', 'boat', 'flower'][i], 'white')
    if tier == 3: window(c0 + .3, 2.42, 1.35, .98, 3, '#f2c53d' if i % 2 else '#e08a94', i)
    if i in (0, 2): drip(x - 1.2, 3.55, ['#e2574c', '', '#e8a743'][i])


def front_desk(x, tier, y=2.75):
    """Take a number. Or just sit down, she will see you."""
    w = 3.1; m = mat({1: '#b9bdae', 2: 'white', 3: 'white'}[tier], .4, wear=WEAR[tier], coat=.3); g = mat({1: '#93a596', 2: 'mint', 3: '#54b698'}[tier], .4, wear=WEAR[tier], coat=.3); h = 1.1
    box(x, y, 0, w, .85, h - .08, m, .08); box(x, y, h - .1, w + .16, 1.02, .12, g, .05)
    for i in range(3): box(x + (i - 1) * 1.0, y - .44, .16, .86, .05, .72, g, .04)
    cross(x, y - .49, .52, .2, mat('white', .5), .03)
    books(x - 1.35, x - .75, y + .15, h, .36, .3, seed=4, colors=('white', 'teal', 'mint', 'cream')); mug(x - .5, y - .2, h, 'teal', 1.2); box(x + .05, y - .15, h, .5, .4, .03, 'paper', .005, rot=6)
    if tier == 1: cyl(x + .9, y, h, .1, .26, glow('#ffd27a', 4)); cyl(x + .9, y, h + .26, .13, .06, 'steel_dark', r2=.05); light(x + .9, y - .3, h + .4, 9, '#ffcf80', .2, 'POINT')
    else: screen(x + .85, y + .1, h, .56, .4, 'mint', 'white')
    if tier == 3: cyl(x - .2, y + .2, h, .1, .26, mat('sky', .2, coat=.5), r2=.13); [(pipe([(x - .2, y + .2, h + .24), (x - .2 + q * .16, y + .15, h + .56 + .06 * (k % 2))], .012, 'green'), ball(x - .2 + q * .16, y + .13, h + .6 + .06 * (k % 2), .085, c)) for k, (q, c) in enumerate(((-1, 'red'), (-.3, 'yellow'), (.4, 'white'), (1, 'pink')))]


def big_cross(x, tier, z=3.62, y=3.3, r=.42):
    """What you look for from the stairs when somebody is bleeding."""
    box(x, y, z - r - .16, r * 2 + .32, .22, r * 2 + .32, mat('white', .35, wear=WEAR[tier] * .6, coat=.4), .1); cross(x, y - .13, z, r, glow('#1fc46c', {1: .5, 2: 1.0, 3: 1.6}[tier], dark='#3f8a5c')); [cyl(x + s * r * .7, y, z + r + .1, .025, max(.05, H - z - r - .1), 'chrome') for s in (-1, 1)]
    if tier > 1: mark('blink', x, y - .14, z, r * 1.1, '#5fe09a'); light(x, y - .6, z, 5 * tier, '#8ff0bc', .5, 'POINT')


def build(bays, tier):
    W, t = shell(bays, LOOK[tier], tier, panels=False, beams=False); tr = mat(t['trim'], .7, wear=WEAR[tier]); ribs((0, 8.05, 17.6, 20.8, W), tr); wash({1: 24, 2: 32, 3: 40}[tier], '#fbf8ea'); tiles(W, tier)
    if tier == 3: best(W, ('#fbf8ea', '#5cc0a0'))
    # treatment: two beds under the round lamps, and the scanner
    for i, x in enumerate((2.95, 6.35)):
        ward_bed(x, tier, cover={1: '#a3b39a', 2: 'mint', 3: '#7fd8b4'}[tier])
        if tier > 1 or i == 0: arm_lamp(x + .15, tier)
        else: bulb(x, 2.2, .7, 90, '#ffe6b8')
    screen_curtain(4.3, 5.0, 2.6, 3.35, {1: '#b8b49c', 2: '#6cc4a0', 3: '#3fbf92'}[tier], WEAR[tier]); drip(7.85, 3.3)
    scanner(10.45, tier); monitor(12.3, 3.4, tier=tier)
    # the desk, the medicines, the cross
    front_desk(15.3, tier); cabinet(14.4, tier, 1.5); cabinet(16.55, tier, 1.5) if tier > 1 else xray(16.4, 1.9); big_cross(15.45, tier)
    # waiting, with the letters to read
    settle(22.1, 1.4, 2.7, {1: '#8f8a74', 2: 'white', 3: 'white'}[tier], {1: None, 2: 'mint', 3: '#54b698'}[tier], back=tier > 1); poster(21.6, 2.45); poster(22.75, 2.45, 'wash') if tier > 1 else None
    for i in range(4): ward(25.2 + i * 3.4, i, tier)
    if tier == 1:
        for x in (10.4, 15.3, 22.2, 26.9, 33.7): bulb(x, 1.8, .6, 88, '#ffe0a8')
        box(12.9, 3.3, 0, .7, .7, .4, 'wood', .03)
    elif tier == 2:
        for x in (10.45, 22.2, 28.6, 34.0): tube_lamp(x, 1.8, 2.3, '#f6fff2', 78)
    else:
        for x in (10.45, 13.2, 21.5, 23.6, 26.9, 30.3, 33.7, 36.8): globe_lamp(x, 1.8, .62, .27, 62, '#fff2d6')
        for x, y, k in ((1.0, 3.2, 1.6), (8.35, 3.5, 1.9), (21.0, 3.4, 2.0), (37.6, 3.0, 1.9)): potplant(x, y, 0, k, '#54b698', seed=round(x))
        bones(13.0, tier)
    if tier == 2: potplant(37.4, 3.1, 0, 1.7, 'teal', seed=2); potplant(8.4, 3.5, 0, 1.6, 'teal', seed=5)
    front(potplant, 1.0, .25, 0, .8, 'teal' if tier < 3 else 'white', seed=3) if tier > 1 else None
    post(4.55, 'tend', flip=True); post(13.7, 'work'); post(26.85, 'tend'); post(33.6, 'read', flip=True)
    if tier > 1: post(12.05, 'work', flip=True); post(37.1, 'read', flip=True)
    if tier > 2: post(1.4, 'work'); post(16.9, 'talk', flip=True)
    spot(21.4, 'sit', 1.3); spot(22.9, 'sit', 1.3, flip=True); spot(8.6, 'idle'); spot(30.2, 'talk')
