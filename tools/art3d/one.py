"""
one.py - look at a room while making it.

  python one.py <room> [w=6] [tier=1] [dark] [night] [out=DIR] [samples=12] [people=0]

Writes <out>/<room>_w<w>_t<tier>.png (or _dark.png, _t<tier>_night.png): the room as the game shows
it, front layer on, with people standing at its posts and lying in its beds.
Several rooms at once: python one.py workshop,foundry w=1,2 tier=1,3
"""
import fcntl, importlib, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)


def slot():
    """Three renders at a time on this machine, whoever is asking."""
    while True:
        for i in range(3):
            f = open(f'/tmp/art3d-slot-{i}', 'w')
            try: fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB); return f
            except OSError: f.close()
        time.sleep(0.3)


def compose(out, name, marks, people=True):
    from PIL import Image
    im = Image.open(f'{out}/{name}.png').convert('RGBA'); fg = f'{out}/{name}_fg.png'; P = f'{HERE}/people'
    if people and os.path.isdir(P):
        who = 0
        for m in marks:
            if m['k'] not in ('post', 'spot', 'bed'): continue
            a = 'sleep' if m['k'] == 'bed' else m['a']; who += 1
            f = f'{P}/{a}_{who % 4}.png'
            if not os.path.exists(f): f = f'{P}/idle_{who % 4}.png'
            p = Image.open(f).convert('RGBA'); p = p.resize((round(p.width * m['s']), round(p.height * m['s'])), Image.LANCZOS)
            if m.get('f'): p = p.transpose(Image.FLIP_LEFT_RIGHT)
            top = Image.new('RGBA', im.size); top.paste(p, (round(m['x'] * 6 - p.width / 2), round(m['y'] * 6 - p.height * 220 / 240))); im.alpha_composite(top)
    if os.path.exists(fg): im.alpha_composite(Image.open(fg).convert('RGBA')); os.remove(fg)
    im.convert('RGB').save(f'{out}/{name}.png')


if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if '=' not in x]; kw = dict(x.split('=', 1) for x in sys.argv[1:] if '=' in x)
    out = os.path.abspath(kw.get('out', '/tmp/art3d')); os.makedirs(out, exist_ok=True); dark = 'dark' in a; night = dict(night=True) if 'night' in a else {}
    import kit
    for room in a[0].split(','):
        for w in kw.get('w', '6').split(','):
            for tier in kw.get('tier', '1').split(','):
                lock = slot(); t = time.time(); kit.reset()
                importlib.import_module('rooms.' + room).build(int(w), int(tier), **night)
                name = f'{room}_w{w}_' + ('dark' if dark else f't{tier}') + ('_night' if night else '')
                marks = kit.render_room(name, out, int(w), dark, samples=int(kw.get('samples', 12)), **night)
                compose(out, name, marks, not dark and kw.get('people') != '0'); lock.close()
                print(f'{out}/{name}.png', f'{time.time() - t:.1f}s', 'posts', sum(m["k"] == "post" for m in marks), 'spots', sum(m["k"] == "spot" for m in marks), 'beds', sum(m["k"] == "bed" for m in marks), flush=True)
