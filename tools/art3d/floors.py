"""
floors.py - every place as a whole floor, two storeys high, at each of its five levels.

  python floors.py out.png [place,place] [levels=1,2,3,4,5] [dark=both|no|only] [scale=1] [from=cache]

Put together from assets as the game does it: the storey above is the same picture with its
halves changed over, unfinished until level 3, and a Grand floor has its front of brass.
With from=cache it takes what build.py has rendered but not packed yet. At scale 1 a floor is
384 x 96 dots, much as it is on a phone: nobody should have to look twice to see the level.
"""
import io, json, os, sys
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); ASSETS = f'{ROOT}/assets'; CACHE = os.environ.get('ART_CACHE') or f'{HERE}/.cache'
PLACES = json.load(open(f'{HERE}/places.json')); HALLS = [p for p in PLACES if p.startswith('empty')]; INDEX = json.load(open(f'{ASSETS}/art.json'))
DOWN, UP = {1: '1', 2: '2', 3: '2', 4: '3', 5: '3'}, {3: '2', 4: '3', 5: '3'}      # which finish is below and which above, at each level
HALL = {1: '1', 2: '2'}                                                           # which finish of the unfinished storey is above before level 3
SLAB, K = (74, 62, 58), 3                                                         # K: dots to a unit while it is put together


def room(place, v, cache=False):
    """A picture with what belongs in front of it."""
    p = f'{CACHE}/{place}/6_{v}'
    if cache and os.path.exists(p + '.json'):
        import build
        at = json.load(open(p + '.json'))['fg']; files = {k: open(p + ext, 'rb').read() for k, ext in (('bg', '.webp'), ('fg', '.fg.webp')) if k == 'bg' or at}; files = build.dim(files, place) if v == 'd' else files
    else:
        e = INDEX['rooms'][place]['pics'][v]; b = open(f'{ASSETS}/rooms/{place}.pack', 'rb').read(); files = {k: b[e[k][0]:e[k][0] + e[k][1]] for k in ('bg', 'fg') if k in e}; at = e['fg'][2:] if 'fg' in e else None
    im = Image.open(io.BytesIO(files['bg'])).convert('RGBA').resize((384 * K, 44 * K), Image.LANCZOS)
    if at: x, y, w, h = at; f = Image.open(io.BytesIO(files['fg'])).convert('RGBA').resize((round(w * K), round(h * K)), Image.LANCZOS); im.alpha_composite(f, (max(0, round(x * K)), max(0, round(y * K))))
    return im


def over(im): w, h = im.size; o = Image.new('RGBA', im.size); o.paste(im.crop((w // 2, 0, w, h)), (0, 0)); o.paste(im.crop((0, 0, w // 2, h)), (w // 2, 0)); return o
def loose(name, w, h): return Image.open(f'{ASSETS}/pics/{name}.webp').convert('RGBA').resize((round(w * K), round(h * K)), Image.LANCZOS)


def floor(place, level, dark=False, cache=False, turn=False):
    """One floor, 384 x 96 units. The Gate is one storey and has four levels. turn: the unfinished storey the other way round."""
    one = place == 'airlock'; o = Image.new('RGBA', (384 * K, (48 if one else 96) * K), SLAB); pick = lambda v: 'd' if dark else v; y = 2 if one else 50
    o.paste(room(place, pick(str(level) if one else DOWN[level]), cache), (0, y * K))
    if not one:
        if level in UP: top = over(room(place, pick(UP[level]), cache))
        else: top = room(HALLS[PLACES.index(place) % 3], pick(HALL[level]), cache); top = top if turn else over(top)
        o.paste(top, (0, 2 * K))
    for y in range(0, o.height // K, 48): o.alpha_composite(loose('stair_dark' if dark else 'stair', 26, 48), (179 * K, y * K))
    if level == 5: o.alpha_composite(loose('brass_dark' if dark else 'brass', 384, 96))
    return o


def sheet(rows, scale=1.0, gap=6, names=True):
    """rows of floors, as one picture."""
    w = round(384 * scale); S = Image.new('RGB', (max(len(r) for _, r in rows) * (w + gap) + gap, sum(round(r[0].height / K * scale) + gap for _, r in rows) + gap), '#140d12'); y = gap
    for name, r in rows:
        for i, f in enumerate(r): S.paste(f.convert('RGB').resize((w, round(f.height / K * scale)), Image.LANCZOS), (gap + i * (w + gap), y))
        if names and name: d = ImageDraw.Draw(S); d.rectangle((gap, y, gap + 7 * len(name) + 6, y + 13), fill='#140d12'); d.text((gap + 3, y + 1), name, fill='#f0d8b0')
        y += round(r[0].height / K * scale) + gap
    return S


if __name__ == '__main__':
    kw = dict(x.split('=', 1) for x in sys.argv[1:] if '=' in x); a = [x for x in sys.argv[1:] if '=' not in x]; cache = kw.get('from') == 'cache'
    places = a[1].split(',') if len(a) > 1 else [p for p in PLACES if p not in HALLS]; levels = [int(v) for v in kw.get('levels', '1,2,3,4,5').split(',')]; rows = []
    for p in places:
        if not cache and p not in INDEX['rooms']: print('not packed yet:', p); continue
        for dark in {'both': (False, True), 'no': (False,), 'only': (True,)}[kw.get('dark', 'both')]: rows.append((p if not dark else '', [floor(p, v, dark, cache) for v in levels if p != 'airlock' or v < 5]))
    sheet(rows, float(kw.get('scale', 1))).save(a[0]); print(a[0])
