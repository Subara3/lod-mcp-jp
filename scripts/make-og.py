# 共有用の画像（site/og.png、1200×630）とファビコン（site/favicon.svg）を作る。python scripts/make-og.py
import math, pathlib
from PIL import Image, ImageDraw, ImageFont

root = pathlib.Path(__file__).resolve().parent.parent
W, H, S = 1200, 630, 2  # 2倍で描いて縮める
img = Image.new('RGB', (W * S, H * S), 'white')
d = ImageDraw.Draw(img)
F = 'C:/Windows/Fonts/'
mono = lambda n: ImageFont.truetype(F + 'consola.ttf', n * S)
jp = lambda n, w=400: (lambda f: (f.set_variation_by_axes([w]), f)[1])(ImageFont.truetype(F + 'NotoSansJP-VF.ttf', n * S))

# 右側：キーワードから7つのデータへの線（ページの図と同じ配置）
cx, cy, rx, ry = 880, 330, 230, 170
names = ['教科書', '学習指導要領', '国立国会図書館', 'ジャパンサーチ', 'DBpedia', 'メディア芸術', 'Wikidata']
pts = []
for i, n in enumerate(names):
    a = -math.pi / 2 + (i - 1.5) * 2 * math.pi / 7
    pts.append((cx + rx * math.cos(a), cy + ry * math.sin(a), n))
P = lambda x, y: (x * S, y * S)
for x, y, _ in pts: d.line([P(cx, cy), P(x, y)], fill='#d8d8d8', width=2 * S)
# データ同士のリンク（中心へ寄せた2次ベジェ曲線）
for a, b in [(2, 6), (2, 3), (0, 6)]:
    (x1, y1, _), (x2, y2, _) = pts[a], pts[b]
    mx, my = (x1 + x2) / 2 + (cx - (x1 + x2) / 2) * .55, (y1 + y2) / 2 + (cy - (y1 + y2) / 2) * .55
    curve = [((1 - t) ** 2 * x1 + 2 * (1 - t) * t * mx + t * t * x2, (1 - t) ** 2 * y1 + 2 * (1 - t) * t * my + t * t * y2) for t in [i / 60 for i in range(61)]]
    d.line([P(x, y) for x, y in curve], fill='#222', width=2 * S, joint='curve')
for i, (x, y, n) in enumerate(pts):
    r = 9
    d.ellipse([P(x - r, y - r), P(x + r, y + r)], fill='#222' if i != 1 else 'white', outline='#222', width=2 * S)
    f = jp(19); tw = d.textlength(n, font=f) / S
    ty = y - 40 if y < cy else y + 16
    d.text(P(x - tw / 2, ty), n, font=f, fill='#333')
# 中心のキーワード
f = jp(22, 700); kw = '質問'; tw = d.textlength(kw, font=f) / S
d.rounded_rectangle([P(cx - tw / 2 - 18, cy - 22), P(cx + tw / 2 + 18, cy + 22)], radius=8 * S, fill='white', outline='#222', width=2 * S)
d.text(P(cx - tw / 2, cy - 17), kw, font=f, fill='#111')

# 左側：題と説明
d.text(P(72, 150), 'lod-mcp-jp', font=mono(68), fill='#111')
d.line([P(72, 250), P(140, 250)], fill='#111', width=3 * S)
for i, t in enumerate(['日本で公開されている7つの', 'Linked Open Dataを、', 'ClaudeなどのAIから検索する', 'MCPサーバー']):
    d.text(P(72, 285 + i * 46), t, font=jp(30, 500), fill='#222')
d.text(P(72, 520), 'lod-mcp-jp.subara3.workers.dev', font=mono(22), fill='#777')
img.resize((W, H), Image.LANCZOS).save(root / 'site' / 'og.png', optimize=True)

(root / 'site' / 'favicon.svg').write_text('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#fff"/><g stroke="#1c1c1c" stroke-width="2.2" fill="none"><path d="M16 16 8 8M16 16l9-5M16 16l-2 10M8 8c6-3 12-1 17 3"/></g><g fill="#1c1c1c"><circle cx="16" cy="16" r="3.6"/><circle cx="8" cy="8" r="2.8"/><circle cx="25" cy="11" r="2.8"/><circle cx="14" cy="26" r="2.8"/></g></svg>
''', encoding='utf-8')
print('site/og.png と site/favicon.svg を作りました')
