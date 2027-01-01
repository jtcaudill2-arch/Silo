"""
build.py - render every room and pack them for the game.

  python build.py render [place,place] [v=1,2,3,4,d,1n,2n,3n] [jobs=3] [samples=12]
  python build.py pack            # what is in the cache -> assets/rooms/*.pack and assets/art.json

Every place is a whole level, drawn in the three finishes of its three ranks and
once in the dark, and those with a sky once more in each finish for the night. The
Gate has a fourth rank. A render is kept in tools/art3d/.cache (or in ART_CACHE)
under a hash of the files it came from, so only what changed is drawn again. Some
places borrow shapes from another's file; after changing those, render the borrowers
with their cache folder deleted. Pictures not in the cache are left as they are.
"""
import hashlib, io, json, os, subprocess, sys, tempfile, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path.insert(0, HERE)
CACHE = os.environ.get('ART_CACHE') or f'{HERE}/.cache'; ASSETS = f'{ROOT}/assets'
PLACES = json.load(open(f'{HERE}/places.json'))  # every place there is, and the level with nothing on it
BAYS = 6  # a level, from wall to wall
NIGHTS = ('park', 'orchard')  # places with a sky
FOURTH = ('airlock',)  # places with a fourth rank
HALLS = ('empty', 'empty_b', 'empty_c')  # a storey with nothing on it yet: waiting, and being built
variants = lambda room: ('1', '2') + (() if room in HALLS else ('3',)) + (('4',) if room in FOURTH else ()) + ('d',) + (('1n', '2n', '3n') if room in NIGHTS else ())
QUALITY = 78


def source_hash(room):
    h = hashlib.sha256()
    for f in ('kit.py', 'props.py', f'rooms/{room}.py'): h.update(open(f'{HERE}/{f}', 'rb').read())
    return h.hexdigest()[:16]


def path(room, v): return f'{CACHE}/{room}/{BAYS}_{v}'


def fresh(room, v, samples, h):
    try: j = json.load(open(path(room, v) + '.json'))
    except (OSError, ValueError): return False
    return j['hash'] == h and j['samples'] >= samples


def work(jobs, samples):
    """Render these, one after another, in this process."""
    import importlib, random
    from PIL import Image
    import kit
    tmp = tempfile.mkdtemp()
    for room, v in jobs:
        t = time.time(); h = source_hash(room); night = dict(night=True) if v.endswith('n') else {}
        try:
            kit.reset(); random.seed(12)
            importlib.import_module('rooms.' + room).build(BAYS, 1 if v == 'd' else int(v[0]), **night)
            marks = kit.render_room('r', tmp, BAYS, v == 'd', samples=samples, **night)
        except Exception as e:
            print('FAILED', room, v, repr(e), flush=True); continue
        os.makedirs(f'{CACHE}/{room}', exist_ok=True); p = path(room, v)
        Image.open(f'{tmp}/r.png').convert('RGB').save(p + '.webp', quality=QUALITY, method=6)
        fg = None
        if os.path.exists(f'{tmp}/r_fg.png'):
            im = Image.open(f'{tmp}/r_fg.png').convert('RGBA'); box = im.getchannel('A').point(lambda a: 255 if a > 6 else 0).getbbox()
            if box:
                im.crop(box).save(p + '.fg.webp', quality=QUALITY, method=6); fg = [round(n / 6, 2) for n in (box[0], box[1], box[2] - box[0], box[3] - box[1])]
            os.remove(f'{tmp}/r_fg.png')
        json.dump(dict(hash=h, samples=samples, fg=fg, marks=marks), open(p + '.json', 'w'))
        print(f'{room} {v} {time.time() - t:.1f}s', flush=True)


def render(rooms, vs, jobs, samples):
    todo = []
    for room in rooms:
        h = source_hash(room)
        todo += [(room, v) for v in vs or variants(room) if not fresh(room, v, samples, h)]
    print(len(todo), 'to render', flush=True)
    batches = [todo[i:i + 8] for i in range(0, len(todo), 8)]; live = []  # a fresh process now and then: Blender hoards memory
    while batches or live:
        live = [p for p in live if p.poll() is None]
        while batches and len(live) < jobs:
            live.append(subprocess.Popen([sys.executable, __file__, 'work', json.dumps(batches.pop(0)), str(samples)]))
        time.sleep(0.3)


def tidy(marks, v):
    """Only what the picture is asked for: in the dark things drip, and by night other lamps are lit. The rest is where it is by day."""
    kind = {'d': 'drip', 'n': 'lamp'}.get(v[-1])
    return [m for m in marks if not kind or m['k'] == kind]


DARK = (9, 24)  # how bright a room with the lights out may be on average, out of 255
HALL = 12       # and the unfinished storey, which lies over other rooms and is not to be the first thing seen


def dim(files, room):
    """Pale walls stay bright with the lights out and dark ones vanish, so bring every dark picture to much the same level."""
    from PIL import Image, ImageEnhance, ImageStat
    hall = room in HALLS; mean = max(1, ImageStat.Stat(Image.open(io.BytesIO(files['bg'])).convert('L')).mean[0]); k = min(max(mean, DARK[0]), HALL if hall else DARK[1]) / mean
    if k == 1: return files
    out = {}
    for key, data in files.items():
        im = Image.open(io.BytesIO(data)); im = ImageEnhance.Color(im).enhance(.6) if hall else im; lut = [min(255, round(i * k)) for i in range(256)]
        im = im.point(lut * 3 + (list(range(256)) if im.mode == 'RGBA' else [])); b = io.BytesIO(); im.save(b, 'WEBP', quality=QUALITY, method=6); out[key] = b.getvalue()
    return out


def pack():
    try: index = json.load(open(f'{ASSETS}/art.json'))
    except OSError: index = dict(rooms={}, pics={})
    os.makedirs(f'{ASSETS}/rooms', exist_ok=True); total = 0; was = index['rooms']; index['rooms'] = {}
    for room in PLACES:
        blob = io.BytesIO(); pics = {}
        try: had = was[room]['pics']; old = open(f'{ASSETS}/rooms/{room}.pack', 'rb').read()
        except (KeyError, OSError): had, old = {}, b''  # a fresh clone has no cache: whatever is not in it stays as it was
        for v in variants(room):
            p = path(room, v); entry = {}
            if os.path.exists(p + '.json'):
                j = json.load(open(p + '.json')); marks = tidy(j['marks'], v); at = j['fg']
                files = {key: open(p + ext, 'rb').read() for key, ext in (('bg', '.webp'), ('fg', '.fg.webp')) if key == 'bg' or at}
                if v == 'd': files = dim(files, room)
            elif v in had:
                e = had[v]; marks = e['marks']; at = e['fg'][2:] if 'fg' in e else []
                files = {key: old[e[key][0]:e[key][0] + e[key][1]] for key in ('bg', 'fg') if key in e}
            else: print('missing', room, v); continue
            for key, data in files.items():
                entry[key] = [blob.tell(), len(data)] + (at if key == 'fg' else []); blob.write(data)
            entry['marks'] = marks; pics[v] = entry
        if not pics: continue
        index['rooms'][room] = dict(pics=pics)
        open(f'{ASSETS}/rooms/{room}.pack', 'wb').write(blob.getvalue()); total += blob.tell()
        print(f'{room}: {len(pics)} pictures, {blob.tell() / 1024:.0f} KB')
    for f in os.listdir(f'{ASSETS}/rooms'):
        if f[:-5] not in index['rooms']: os.remove(f'{ASSETS}/rooms/{f}')  # a place that is no longer in the game
    # Loose pictures: assets/pics/<name>.webp with its size in world units, one to six pixels unless sizes.json says so.
    from PIL import Image
    sizes = json.load(open(f'{HERE}/sizes.json')) if os.path.exists(f'{HERE}/sizes.json') else {}
    index['pics'] = {}
    for f in sorted(os.listdir(f'{ASSETS}/pics')) if os.path.isdir(f'{ASSETS}/pics') else []:
        if not f.endswith('.webp'): continue
        n = f[:-5]; w, h = Image.open(f'{ASSETS}/pics/{f}').size; index['pics'][n] = sizes.get(n) or [round(w / 6, 1), round(h / 6, 1)]; total += os.path.getsize(f'{ASSETS}/pics/{f}')
    json.dump(index, open(f'{ASSETS}/art.json', 'w'), separators=(',', ':'))
    print(f'{total / 1048576:.2f} MB, index {os.path.getsize(f"{ASSETS}/art.json") / 1024:.0f} KB')


if __name__ == '__main__':
    kw = dict(x.split('=', 1) for x in sys.argv[2:] if '=' in x); names = [x for x in sys.argv[2:] if '=' not in x]
    if sys.argv[1] == 'work': work([tuple(j) for j in json.loads(sys.argv[2])], int(sys.argv[3]))
    elif sys.argv[1] == 'pack': pack()
    else:
        rooms = names[0].split(',') if names else [r for r in PLACES if os.path.exists(f'{HERE}/rooms/{r}.py')]
        render(rooms, kw['v'].split(',') if 'v' in kw else None, int(kw.get('jobs', 3)), int(kw.get('samples', 12)))
