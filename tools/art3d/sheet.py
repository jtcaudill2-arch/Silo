"""sheet.py - put pictures side by side:  python sheet.py out.png 2 a.png b.png c.png  (2 = columns)"""
import sys
from PIL import Image
out, cols, files = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
ims = [Image.open(f).convert('RGB') for f in files]; rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]
W = max(sum(i.width + 6 for i in r) for r in rows); H = sum(max(i.height for i in r) + 6 for r in rows); S = Image.new('RGB', (W, H), '#141014'); y = 0
for r in rows:
    x = 0
    for i in r: S.paste(i, (x, y)); x += i.width + 6
    y += max(i.height for i in r) + 6
if S.width > 1900: S = S.resize((1900, round(S.height * 1900 / S.width)), Image.LANCZOS)
S.save(out)
