"""
build.py - render every room and pack them for the game.

  python build.py render [room,room] [w=1,2] [v=1,2,3,d] [jobs=3] [samples=12]
  python build.py pack            # what is in the cache -> assets/rooms/*.pack and assets/art.json

Every room is drawn at each width it can grow to, in three finishes (levels 1-2,
3-4 and 5) and dark. A render is kept in tools/art3d/.cache under a hash of the
files it came from, so only what changed is drawn again. Some rooms borrow
shapes from another room's file; after changing those, render the borrowers with
their cache folder deleted. Pictures not in the cache are left as they are.
"""
import hashlib, io, json, os, subprocess, sys, tempfile, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path.insert(0, HERE)
CACHE = f'{HERE}/.cache'; ASSETS = f'{ROOT}/assets'
BASE = json.load(open(f'{HERE}/widths.json'))  # room type -> widest it can be, one if it cannot be joined
VARIANTS = ('1', '2', '3', 'd')
QUALITY = 78


def source_hash(room):
    h = hashlib.sha256()
    for f in ('kit.py', 'props.py', f'rooms/{room}.py'): h.update(open(f'{HERE}/{f}', 'rb').read())
    return h.hexdigest()[:16]


def path(room, w, v): return f'{CACHE}/{room}/{w}_{v}'


def fresh(room, w, v, samples, h):
    try: j = json.load(open(path(room, w, v) + '.json'))
    except (OSError, ValueError): return False
    return j['hash'] == h and j['samples'] >= samples


def widths(room): return [w for w in range(1, BASE[room]['max'] + 1) if w >= BASE[room]['min']]


def work(jobs, samples):
    """Render these, one after another, in this process."""
    import importlib, random
    from PIL import Image
    import kit
    tmp = tempfile.mkdtemp()
    for room, w, v in jobs:
        t = time.time(); h = source_hash(room)
        try:
            kit.reset(); random.seed(12)
            importlib.import_module('rooms.' + room).build(w, 1 if v == 'd' else int(v))
            marks = kit.render_room('r', tmp, w, v == 'd', samples=samples)
        except Exception as e:
            print('FAILED', room, w, v, repr(e), flush=True); continue
        os.makedirs(f'{CACHE}/{room}', exist_ok=True); p = path(room, w, v)
        Image.open(f'{tmp}/r.png').convert('RGB').save(p + '.webp', quality=QUALITY, method=6)
        fg = None
        if os.path.exists(f'{tmp}/r_fg.png'):
            im = Image.open(f'{tmp}/r_fg.png').convert('RGBA'); box = im.getchannel('A').point(lambda a: 255 if a > 6 else 0).getbbox()
            if box:
                im.crop(box).save(p + '.fg.webp', quality=QUALITY, method=6); fg = [round(n / 6, 2) for n in (box[0], box[1], box[2] - box[0], box[3] - box[1])]
            os.remove(f'{tmp}/r_fg.png')
        json.dump(dict(hash=h, samples=samples, fg=fg, marks=marks), open(p + '.json', 'w'))
        print(f'{room} {w} {v} {time.time() - t:.1f}s', flush=True)


def render(rooms, ws, vs, jobs, samples):
    todo = []
    for room in rooms:
        h = source_hash(room)
        todo += [(room, w, v) for w in widths(room) for v in vs if (not ws or w in ws) and not fresh(room, w, v, samples, h)]
    todo.sort(key=lambda j: -j[1])
    print(len(todo), 'to render', flush=True)
    batches = [todo[i:i + 8] for i in range(0, len(todo), 8)]; live = []  # a fresh process now and then: Blender hoards memory
    while batches or live:
        live = [p for p in live if p.poll() is None]
        while batches and len(live) < jobs:
            live.append(subprocess.Popen([sys.executable, __file__, 'work', json.dumps(batches.pop(0)), str(samples)]))
        time.sleep(0.3)


# What each mark is worth keeping for: the dark version only drips.
def tidy(marks, dark):
    return [m for m in marks if not dark or m['k'] == 'drip']


DARK = (9, 24)  # how bright a room with the lights out may be on average, out of 255


def dim(files):
    """Pale walls stay bright with the lights out and dark ones vanish, so bring every dark picture to much the same level."""
    from PIL import Image, ImageStat
    mean = max(1, ImageStat.Stat(Image.open(io.BytesIO(files['bg'])).convert('L')).mean[0]); k = min(max(mean, DARK[0]), DARK[1]) / mean
    if k == 1: return files
    out = {}
    for key, data in files.items():
        im = Image.open(io.BytesIO(data)); lut = [min(255, round(i * k)) for i in range(256)]
        im = im.point(lut * 3 + (list(range(256)) if im.mode == 'RGBA' else [])); b = io.BytesIO(); im.save(b, 'WEBP', quality=QUALITY, method=6); out[key] = b.getvalue()
    return out


def pack():
    try: index = json.load(open(f'{ASSETS}/art.json'))
    except OSError: index = dict(rooms={}, pics={})
    os.makedirs(f'{ASSETS}/rooms', exist_ok=True); total = 0
    for room in BASE:
        if not os.path.isdir(f'{CACHE}/{room}'): print('no pictures yet:', room); continue
        blob = io.BytesIO(); pics = {}; same = {}
        try: had = index['rooms'][room]['pics']; was = open(f'{ASSETS}/rooms/{room}.pack', 'rb').read()
        except (KeyError, OSError): had, was = {}, b''  # a fresh clone has no cache: whatever is not in it stays as it was
        for w in widths(room):
            for v in VARIANTS:
                p = path(room, w, v)
                entry = {}; old = had.get(f'{w}:{v}')
                if os.path.exists(p + '.json'):
                    j = json.load(open(p + '.json')); marks = tidy(j['marks'], v == 'd'); at = j['fg']
                    files = {key: open(p + ext, 'rb').read() for key, ext in (('bg', '.webp'), ('fg', '.fg.webp')) if key == 'bg' or at}
                    if v == 'd': files = dim(files)
                elif old:
                    marks = old['marks']; at = old['fg'][2:] if 'fg' in old else []
                    files = {key: was[old[key][0]:old[key][0] + old[key][1]] for key in ('bg', 'fg') if key in old}
                else: print('missing', room, w, v); continue
                for key, data in files.items():
                    d = hashlib.sha256(data).hexdigest()
                    if d not in same: same[d] = [blob.tell(), len(data)]; blob.write(data)
                    entry[key] = same[d] + (at if key == 'fg' else [])
                entry['marks'] = marks; pics[f'{w}:{v}'] = entry
        if not pics: continue
        index['rooms'][room] = dict(max=max(int(k.split(':')[0]) for k in pics), pics=pics)
        open(f'{ASSETS}/rooms/{room}.pack', 'wb').write(blob.getvalue()); total += blob.tell()
        print(f'{room}: {len(pics)} pictures, {blob.tell() / 1024:.0f} KB')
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
        rooms = names[0].split(',') if names else [r for r in BASE if os.path.exists(f'{HERE}/rooms/{r}.py')]
        render(rooms, [int(w) for w in kw['w'].split(',')] if 'w' in kw else [], kw.get('v', '1,2,3,d').split(','), int(kw.get('jobs', 3)), int(kw.get('samples', 12)))
