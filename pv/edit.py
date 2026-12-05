# 紹介動画を組み立てる（審査員に見せる用。YouTubeに限定公開する）
#   node pv/capture_chat.mjs … 「AIに質問する」で再生する本物の回答（pv/chat_events.json）
#   node pv/record.mjs       … 場面の素材（pv/clips。公開しているページを録る）
#   python pv/narration.py   … ナレーション（pv/narr。VOICEVOX:No.7）
#   python pv/edit.py        … これ。pv/lod-mcp-jp_紹介.mp4 を作る
#
# 前半「どう使う？」、後半「公開と、つながり」の2部。場面ごとにナレーションと字幕、左上に札をつけ、切り替え効果でつなぐ。
# BGM は pv/bgm_path.txt に音のファイルの場所を1行で書くと敷く（素材の場所は公開しないので、git には入れない）
import glob, json, os, subprocess, sys, wave
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "clips")
NARR = os.path.join(ROOT, "narr")
OUT = os.path.join(ROOT, sys.argv[1] if len(sys.argv) > 1 else "lod-mcp-jp_紹介.mp4")  # 名前を変えて書き出すとき：python pv/edit.py 別名.mp4
TMP = os.path.join(ROOT, "_edit")
W, H, FPS = 1280, 720, 30
FB = "C:/Windows/Fonts/meiryob.ttc"
FR = "C:/Windows/Fonts/meiryo.ttc"
FM = "C:/Windows/Fonts/consola.ttf"
INK = (34, 34, 38)
ACCENT = (42, 138, 74)  # ページの「公開中」の緑

_bgmtxt = os.path.join(ROOT, "bgm_path.txt")
BGM = open(_bgmtxt, encoding="utf-8").read().strip() if os.path.exists(_bgmtxt) else ""
# 効果音は pv/se_dir.txt に「ゆめかわSE素材集」の m4a のフォルダを1行で書くと付ける（BGMと同じく git には入れない）
_setxt = os.path.join(ROOT, "se_dir.txt")
SE_DIR = open(_setxt, encoding="utf-8").read().strip() if os.path.exists(_setxt) else ""
SE = {  # 場面の出来事 → 効果音（ファイル名の頭）と音量。ボタンを押す音だけにする
    "click": ("006myuu", 0.45),
}
TITLE = "lod-mcp-jp"
SUB = "日本のLinked Open DataをAIから検索するMCPサーバー"
URL = "https://lod-mcp-jp.subara3.workers.dev/mcp"

# ("clip", 素材, [(はじめ, 長さ), ...], ナレーション, 左上の札)
# ("slide", 種類, [ナレーション, ...]) … 1文ごとに項目が1つずつ現れる図
# ("card", 見出し, 番号, 秒)　("end", 秒)
PLAN = [
    ("clip", "top", [(0.0, 5.0)], "op", None),
    ("slide", "mcp", ["m0", "m1", "m2", "m3"]),
    ("clip", "top", [(1.6, 9.0)], "a", "公開中のMCPサーバー"),
    ("slide", "strong", ["s0", "s1", "s2", "s3"]),
    ("card", "どう使う？", "1", 2.6),
    ("clip", "carousel", [(1.6, 6.0), (19.0, 6.0)], "b", "8つのデータから選んで検索"),
    ("clip", "chat", [(0.8, 9.0)], "c", "AIに質問する（審査用）"),
    ("clip", "chat", [(9.8, 10.0)], "c2", "ツールを使って検索"),
    ("clip", "chat", [(22.0, 12.0)], "c3", "出典つきの回答"),
    ("clip", "eval", [(1.7, 11.5)], "d", "MCPのあり・なしで比べる"),
    ("slide", "can", ["u0", "u1", "u2", "u3", "u4"]),
    ("clip", "search", [(1.9, 5.5), (10.0, 7.7)], "e", "キーワードで検索"),
    ("clip", "tools", [(1.9, 12.0)], "f", "MCPのツールを試す"),
    ("card", "公開と、つながり", "2", 2.6),
    ("clip", "data", [(1.9, 9.7)], "g", "対応データとステータス"),
    ("clip", "use", [(1.9, 9.7)], "h", "ClaudeやChatGPTで使う"),
    ("end", 7.0),
]
XF = ["fade", "smoothleft", "smoothup", "wipeleft", "fade", "smoothright", "smoothdown", "fade"]
XD = 0.5


def ffmpeg():
    base = os.path.join(os.environ["LOCALAPPDATA"], "Microsoft", "WinGet", "Packages")
    return glob.glob(os.path.join(base, "**", "ffmpeg.exe"), recursive=True)[0]


def wav_len(p):
    with wave.open(p) as w:
        return w.getnframes() / w.getframerate()


def bg():
    im = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(im)
    for y in range(H):
        c = y * 24 // 720
        d.line([(0, y), (W - 1, y)], fill=(250 - c, 250 - c, 248 - c))
    # ページの背景と同じ、点と線の網
    pts = [(80 + (i * 197) % 1150, 60 + (i * 131) % 620) for i in range(26)]
    for i, p in enumerate(pts):
        for q in pts[i + 1:i + 3]:
            d.line([p, q], fill=(226, 226, 222), width=1)
        d.ellipse([p[0] - 3, p[1] - 3, p[0] + 3, p[1] + 3], outline=(205, 205, 200), width=1)
    return im


def card_png(path, title, num):
    im = bg()
    d = ImageDraw.Draw(im)
    fb = ImageFont.truetype(FB, 64)
    fn = ImageFont.truetype(FB, 30)
    fp = ImageFont.truetype(FB, 24)
    tw = d.textlength(title, font=fb)
    bx0, by0 = (W - tw) / 2 - 64, 290
    d.rounded_rectangle([bx0, by0, bx0 + tw + 128, by0 + 124], 14, fill=(255, 255, 255), outline=(206, 206, 206), width=2)
    d.rectangle([bx0, by0, bx0 + 8, by0 + 124], fill=INK)
    d.text(((W - tw) / 2, by0 + 24), title, font=fb, fill=INK)
    d.ellipse([bx0 + tw + 128 - 30, by0 - 30, bx0 + tw + 128 + 30, by0 + 30], fill=ACCENT)
    d.text((bx0 + tw + 128 - d.textlength(num, font=fn) / 2, by0 - 22), num, font=fn, fill=(255, 255, 255))
    pt = "PART " + num
    d.text(((W - d.textlength(pt, font=fp)) / 2, by0 - 50), pt, font=fp, fill=ACCENT)
    im.save(path)


def end_png(path):
    im = bg()
    d = ImageDraw.Draw(im)
    fb = ImageFont.truetype(FM, 76)
    fm = ImageFont.truetype(FB, 28)
    fu = ImageFont.truetype(FM, 26)
    fs = ImageFont.truetype(FR, 18)
    tw = d.textlength(TITLE, font=fb)
    d.text(((W - tw) / 2, 120), TITLE, font=fb, fill=INK)
    sw = d.textlength(SUB, font=fm)
    d.text(((W - sw) / 2, 222), SUB, font=fm, fill=(80, 80, 84))
    # 公開中のURL
    label = "公開中のMCPサーバー（パスワード不要・無料）"
    fl = ImageFont.truetype(FB, 22)
    uw = d.textlength(URL, font=fu)
    bx = (W - uw) / 2 - 30
    d.ellipse([bx, 298, bx + 12, 310], fill=ACCENT)
    d.text((bx + 22, 290), label, font=fl, fill=INK)
    d.rounded_rectangle([bx, 326, bx + uw + 60, 380], 8, fill=(255, 255, 255), outline=(200, 200, 200), width=2)
    d.text((bx + 30, 338), URL, font=fu, fill=INK)
    credit = [
        "MCP公式レジストリ：io.github.Subara3/lod-mcp-jp　／　npm：lod-mcp-jp　／　ソース：github.com/Subara3/lod-mcp-jp",
        "データ：教科書LOD、学習指導要領LOD、Web NDL Authorities、ジャパンサーチ、DBpedia Japanese、",
        "メディア芸術データベース、Wikidata、S×UKILAM教育メタデータLOD",
        "「AIに質問する」の場面は、2026年12月5日に記録した実際の回答を再生しています",
        "ナレーション：VOICEVOX:No.7　／　BGM：Audiostock　／　効果音：びーみゅ（ゆめかわSE素材集）",
        "作者 subara3　／　プログラムの作成に生成AI（Claude）を使用",
    ]
    for i, t in enumerate(credit):
        cw = d.textlength(t, font=fs)
        d.text(((W - cw) / 2, 452 + i * 34), t, font=fs, fill=(100, 100, 106))
    im.save(path)


def wrap(text, font, d, maxw):
    # 1行に入るならそのまま。入らなければ、まんなかに近い「、」「。」のあとで折り返す（語の途中で切らない）
    if d.textlength(text, font=font) <= maxw:
        return [text]
    cuts = [i + 1 for i, ch in enumerate(text[:-1]) if ch in "、。"]
    best = None
    for c in cuts:
        a, b = text[:c], text[c:]
        if d.textlength(a, font=font) <= maxw and d.textlength(b, font=font) <= maxw:
            score = abs(len(a) - len(b))
            if best is None or score < best[0]: best = (score, c)
    if best:
        return [text[:best[1]], text[best[1]:]]
    lines, cur = [], ""
    for ch in text:
        if d.textlength(cur + ch, font=font) > maxw and cur:
            lines.append(cur); cur = ch
        else:
            cur += ch
    if cur: lines.append(cur)
    return lines


def caption_png(path, text, label):
    # 下の字幕（ナレーションの文）と、左上の札（場面の名前）
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if text:
        f = ImageFont.truetype(FB, 29)
        lines = wrap(text, f, d, 1140)
        lh = 44
        bh = lh * len(lines) + 26
        y0 = H - bh - 26
        bw = max(d.textlength(l, font=f) for l in lines) + 56
        sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle([(W - bw) / 2, y0 + 4, (W + bw) / 2, y0 + bh + 4], 12, fill=(0, 0, 0, 60))
        im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(6)))
        d.rounded_rectangle([(W - bw) / 2, y0, (W + bw) / 2, y0 + bh], 12, fill=(34, 34, 38, 228))
        for i, l in enumerate(lines):
            lw = d.textlength(l, font=f)
            d.text(((W - lw) / 2, y0 + 12 + i * lh), l, font=f, fill=(255, 255, 255))
    if label:
        f = ImageFont.truetype(FB, 23)
        lw = d.textlength(label, font=f)
        x0, y0 = W - lw - 92, 74
        d.rounded_rectangle([x0, y0, x0 + lw + 64, y0 + 46], 23, fill=(255, 255, 255, 240), outline=(200, 200, 200, 255), width=2)
        d.ellipse([x0 + 14, y0 + 16, x0 + 28, y0 + 30], fill=ACCENT)
        d.text((x0 + 40, y0 + 8), label, font=f, fill=INK)
    im.save(path)


def title_png(path):
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    fb = ImageFont.truetype(FM, 70)
    fm = ImageFont.truetype(FB, 30)
    tw = d.textlength(TITLE, font=fb)
    sw = d.textlength(SUB, font=fm)
    bw = max(tw, sw) + 100
    y0 = 420
    d.rounded_rectangle([(W - bw) / 2, y0, (W + bw) / 2, y0 + 190], 16, fill=(255, 255, 255, 246), outline=(200, 200, 200, 255), width=2)
    d.text(((W - tw) / 2, y0 + 26), TITLE, font=fb, fill=INK)
    d.text(((W - sw) / 2, y0 + 120), SUB, font=fm, fill=ACCENT)
    im.save(path)


# ---- スライド（強み／これでできること）。step 番目までの項目を出し、いま話している項目を緑の枠で示す
STRONG = [
    ("URLを追加するだけ", ["インストール不要", "パスワード不要・無料"], "+ …workers.dev/mcp"),
    ("SPARQLはAIが書く", ["ふだんの言葉で質問するだけ", "8つのLODをまたいで調べる"], "SELECT ?s WHERE { … }"),
    ("根拠のURIつき", ["回答の根拠をたどれる", "データにないことは補わない"], "w3id.org/jp-cos/8220…"),
]
CAN = [
    ("授業の準備", "北斎の作品を使った教材と、対応する学習指導要領の項目を探して", "S×UKILAM教育メタデータLOD ＋ 学習指導要領LOD"),
    ("データをまたぐ", "いまの国語の教科書に載っている漱石の作品と、その発表年は？", "教科書LOD ＋ Wikidata"),
    ("図書館・資料探し", "件名「人形劇」の上位語と下位語から、関連する資料を探して", "Web NDL Authorities ＋ ジャパンサーチ"),
    ("開発者", "自分のAIエージェントやアプリに、LODの検索を組み込む", "npx -y lod-mcp-jp　／　MCP公式レジストリ"),
]


def mcp_diagram(im, d, step):
    # 人 → AI → MCPサーバー → 8つのLOD。step ごとに要素を足し、足した要素を緑で示す
    fb = ImageFont.truetype(FB, 27)
    fs = ImageFont.truetype(FR, 18)
    fm = ImageFont.truetype(FM, 19)
    fa = ImageFont.truetype(FB, 17)
    bw, bh, y0 = 196, 124, 232
    xs = [96 + k * (196 + 100) for k in range(4)]
    nodes = [
        ("あなた", "ふだんの言葉で質問", FR),
        ("AI", "Claude・ChatGPT", FR),
        ("MCPサーバー", "lod-mcp-jp" if step >= 2 else "ツールを持つ", FM if step >= 2 else FR),
        ("8つのLOD", "教科書・図書館など", FR),
    ]
    shown = {0: [1, 2], 1: [0, 1, 2], 2: [0, 1, 2, 3], 3: [0, 1, 2, 3]}[step]
    new = {0: [1, 2], 1: [0], 2: [3], 3: []}[step]
    for k in shown:
        x = xs[k]
        cur = k in new
        fill = (232, 245, 236) if k == 2 else (255, 255, 255)
        d.rounded_rectangle([x, y0, x + bw, y0 + bh], 16, fill=fill, outline=ACCENT if cur else (195, 195, 195), width=4 if cur else 2)
        t, sub, sf = nodes[k]
        d.text((x + (bw - d.textlength(t, font=fb)) / 2, y0 + 26), t, font=fb, fill=INK)
        f2 = fm if sf == FM else fs
        d.text((x + (bw - d.textlength(sub, font=f2)) / 2, y0 + 76), sub, font=f2, fill=(90, 90, 96) if sf != FM else ACCENT)

    def arrow(x1, x2, y, label, right, hot):
        col = ACCENT if hot else (120, 120, 126)
        d.line([x1 + 8, y, x2 - 8, y], fill=col, width=3)
        if right:
            d.polygon([(x2 - 8, y), (x2 - 20, y - 7), (x2 - 20, y + 7)], fill=col)
        else:
            d.polygon([(x1 + 8, y), (x1 + 20, y - 7), (x1 + 20, y + 7)], fill=col)
        lw = d.textlength(label, font=fa)
        d.text(((x1 + x2 - lw) / 2, y - 28 if right else y + 8), label, font=fa, fill=col)

    links = [(0, "質問", "回答"), (1, "ツール", "結果"), (2, "SPARQL", "データ")]
    for k, top, bottom in links:
        if k in shown and k + 1 in shown:
            hot = (k + 1 in new) or (k in new)
            x1, x2 = xs[k] + bw, xs[k + 1]
            arrow(x1, x2, y0 + 44, top, True, hot)
            arrow(x1, x2, y0 + 84, bottom, False, hot)
    if step >= 3:
        y = 418
        d.rounded_rectangle([96, y, W - 96, y + 92], 16, fill=(255, 255, 255), outline=ACCENT, width=4)
        fl = ImageFont.truetype(FB, 22)
        fc = ImageFont.truetype(FB, 25)
        d.rounded_rectangle([118, y + 27, 118 + 112, y + 65], 19, fill=ACCENT)
        d.text((118 + (112 - d.textlength("使い方", font=fl)) / 2, y + 31), "使い方", font=fl, fill=(255, 255, 255))
        t = "① AIの設定に、MCPサーバーのURLを追加　→　② ふだんどおり質問する"
        d.text((256, y + 29), t, font=fc, fill=INK)


def slide_png(path, kind, step, caption):
    im = bg().convert("RGBA")
    d = ImageDraw.Draw(im)
    fh = ImageFont.truetype(FB, 44)
    fk = ImageFont.truetype(FM, 22)
    head = {"strong": "3つの強み", "can": "これでできること", "mcp": "MCPサーバーとは"}[kind]
    d.text((96, 58), "lod-mcp-jp", font=fk, fill=ACCENT)
    d.text((96, 88), head, font=fh, fill=INK)
    d.rectangle([96, 152, 96 + d.textlength(head, font=fh), 156], fill=ACCENT)
    if kind == "mcp":
        mcp_diagram(im, d, step)
    elif kind == "strong":
        ft = ImageFont.truetype(FB, 29)
        fd = ImageFont.truetype(FR, 21)
        fc = ImageFont.truetype(FM, 16)
        fn = ImageFont.truetype(FB, 26)
        cw, gap, y0, y1 = 340, 34, 196, 548
        x0 = (W - 3 * cw - 2 * gap) // 2
        for k, (title, desc, code) in enumerate(STRONG[:step]):
            x = x0 + k * (cw + gap)
            cur = k == step - 1
            d.rounded_rectangle([x, y0, x + cw, y1], 16, fill=(255, 255, 255), outline=ACCENT if cur else (205, 205, 205), width=4 if cur else 2)
            d.ellipse([x + 28, y0 + 30, x + 76, y0 + 78], fill=ACCENT)
            n = str(k + 1)
            d.text((x + 52 - d.textlength(n, font=fn) / 2, y0 + 36), n, font=fn, fill=(255, 255, 255))
            d.text((x + 28, y0 + 104), title, font=ft, fill=INK)
            for j, line in enumerate(desc):
                d.text((x + 28, y0 + 168 + j * 36), "・" + line, font=fd, fill=(70, 70, 76))
            d.rounded_rectangle([x + 28, y1 - 78, x + cw - 28, y1 - 36], 8, fill=(242, 242, 238))
            d.text((x + 42, y1 - 68), code, font=fc, fill=(90, 90, 96))
    else:
        ft = ImageFont.truetype(FB, 22)
        fq = ImageFont.truetype(FB, 25)
        fs = ImageFont.truetype(FR, 18)
        y0, rh, gap = 180, 86, 12
        for k, (who, q, src) in enumerate(CAN[:step]):
            y = y0 + k * (rh + gap)
            cur = k == step - 1
            d.rounded_rectangle([96, y, W - 96, y + rh], 14, fill=(255, 255, 255), outline=ACCENT if cur else (205, 205, 205), width=4 if cur else 2)
            tw = d.textlength(who, font=ft)
            d.rounded_rectangle([118, y + 24, 118 + 196, y + rh - 24], 19, fill=ACCENT)
            d.text((118 + (196 - tw) / 2, y + 28), who, font=ft, fill=(255, 255, 255))
            qq = q if k == 3 else "「" + q + "」"
            d.text((340, y + 12), qq, font=fq, fill=INK)
            d.text((342, y + 52), "使うデータ：" + src if k < 3 else src, font=fs, fill=(100, 100, 106))
    if caption:
        cp = path + ".cap.png"
        caption_png(cp, caption, None)
        im.alpha_composite(Image.open(cp))
        os.remove(cp)
    im.convert("RGB").save(path)


def slide_seg(ff, i, kind, keys, caps, out, venc, aenc, last_extra):
    # 1文ごとに画像を1枚。画像は 0.25秒で溶かして切り替え、声は文ごとに 0.35秒あけて並べる
    XS = 0.25
    durs, ins, fc, narr = [], [], [], []
    for j, key in enumerate(keys):
        wav = os.path.join(NARR, key + ".wav")
        nl = wav_len(wav)
        dj = 0.35 + nl + 0.5 + (last_extra if j == len(keys) - 1 else 0)
        png = os.path.join(TMP, "sl%02d_%d.png" % (i, j))
        slide_png(png, kind, j, caps.get(key, ""))
        vlen = dj + (XS if j < len(keys) - 1 else 0)
        ins += ["-loop", "1", "-t", "%.2f" % vlen, "-i", png]
        narr.append((sum(durs) + 0.35, nl))
        durs.append(dj)
    n = len(keys)
    for j, key in enumerate(keys):
        ins += ["-i", os.path.join(NARR, key + ".wav")]
    prev, acc = "[0:v]", 0.0
    for j in range(1, n):
        acc += durs[j - 1]
        fc.append("%s[%d:v]xfade=transition=fade:duration=%.2f:offset=%.3f[sx%d]" % (prev, j, XS, acc, j))
        prev = "[sx%d]" % j
    fc.append("%sfps=%d,setsar=1,format=yuv420p[vout]" % (prev, FPS))
    for j in range(n):
        fc.append("[%d:a]aresample=48000,aformat=channel_layouts=stereo,adelay=350|350,apad=whole_dur=%.3f,atrim=0:%.3f[a%d]" % (n + j, durs[j], durs[j], j))
    fc.append("".join("[a%d]" % j for j in range(n)) + "concat=n=%d:v=0:a=1[aout]" % n)
    total = sum(durs)
    run(ff, ins + ["-filter_complex", ";".join(fc), "-map", "[vout]", "-map", "[aout]", "-t", "%.2f" % total] + venc + aenc + [out])
    return total, narr


def run(ff, args):
    subprocess.run([ff, "-y", "-loglevel", "error"] + args, check=True)


def main():
    ff = ffmpeg()
    os.makedirs(TMP, exist_ok=True)
    caps = json.load(open(os.path.join(NARR, "captions.json"), encoding="utf-8"))
    parts, durs, narr_at, se_at = [], [], [], []
    venc = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-r", str(FPS)]
    aenc = ["-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "192k"]
    for i, seg in enumerate(PLAN):
        out = os.path.join(TMP, "s%02d.mp4" % i)
        if seg[0] == "clip":
            _, key, ranges, nk, label = seg
            nwav = os.path.join(NARR, nk + ".wav")
            nl = wav_len(nwav)
            total = sum(r[1] for r in ranges)
            # ナレーションが言いおわるまで場面を続ける（始まるまでの間＋声の長さ＋余韻＋次の場面との重なり）。足りない分は最後のコマで止める
            start = 3.7 if i == 0 else 0.35
            need = start + nl + 0.8 + XD
            hold = max(0.0, need - total)
            total = max(total, need)
            capp = os.path.join(TMP, "c%02d.png" % i)
            caption_png(capp, caps.get(nk, ""), label)
            src = os.path.join(SRC, key + ".mp4")
            ins, fc = [], []
            for k, (ss, dd) in enumerate(ranges):
                ins += ["-ss", "%.2f" % ss, "-t", "%.2f" % dd, "-i", src]
                fc.append("[%d:v]setpts=PTS-STARTPTS,fps=%d,setsar=1[v%d]" % (k, FPS, k))
            n = len(ranges)
            if n > 1:
                # 2つの範囲は、短く溶かしてつなぐ
                acc, prev = ranges[0][1], "[v0]"
                for k in range(1, n):
                    fc.append("%s[v%d]xfade=transition=fade:duration=0.4:offset=%.2f[vj%d]" % (prev, k, acc - 0.4, k))
                    prev = "[vj%d]" % k; acc += ranges[k][1] - 0.4
                total = max(total - 0.4 * (n - 1), need); hold = max(0.0, need - acc)
                fc.append("%snull[vc0]" % prev)
            else:
                fc.append("[v0]null[vc0]")
            fc.append("[vc0]tpad=stop_mode=clone:stop_duration=%.2f[vc]" % (hold + 0.1))
            ci = n; ni = n + 1
            ins += ["-loop", "1", "-t", "%.2f" % total, "-i", capp, "-i", nwav]
            if i == 0:
                tp = os.path.join(TMP, "title.png"); title_png(tp)
                ins += ["-loop", "1", "-t", "%.2f" % total, "-i", tp]
            cap_on = 3.6 if i == 0 else 0.3
            fc.append("[%d:v]format=rgba,fade=t=in:st=%.2f:d=0.35:alpha=1[cap]" % (ci, cap_on))
            fc.append("[vc][cap]overlay=0:0[vcap]")
            if i == 0:
                fc.append("[%d:v]format=rgba,fade=t=in:st=0.3:d=0.5:alpha=1,fade=t=out:st=3.2:d=0.4:alpha=1[tt]" % (n + 2))
                fc.append("[vcap][tt]overlay=0:0[vout]")
            else:
                fc.append("[vcap]null[vout]")
            nd = int((cap_on + 0.1) * 1000) if i == 0 else 350
            fc.append("[%d:a]aresample=48000,aformat=channel_layouts=stereo,adelay=%d|%d,apad[aout]" % (ni, nd, nd))
            run(ff, ins + ["-filter_complex", ";".join(fc), "-map", "[vout]", "-map", "[aout]", "-t", "%.2f" % total] + venc + aenc + [out])
            durs.append(total)
            narr_at.append([(nd / 1000.0, nl)])
            # 録画でクリックした所に、押す音を置く
            ev = [(0.3, "title")] if i == 0 else []
            cj = os.path.join(SRC, key + ".clicks.json")
            clicks = json.load(open(cj)) if os.path.exists(cj) else []
            ro = 0.0
            for k, (ss, dd) in enumerate(ranges):
                for tc in clicks:
                    if ss <= tc < ss + dd and ro + tc - ss < total - XD:
                        ev.append((ro + tc - ss, "click"))
                ro += dd - 0.4
            se_at.append(ev)
        elif seg[0] == "slide":
            total, narr = slide_seg(ff, i, seg[1], seg[2], caps, out, venc, aenc, XD + 0.3)
            durs.append(total)
            narr_at.append(narr)
            se_at.append([(0.15, "cutin")] + [(a0 - 0.3, "pop") for a0, _ in narr[1:]])
        else:
            if seg[0] == "card":
                title, num, dur = seg[1], seg[2], seg[3]
                png = os.path.join(TMP, "k%02d.png" % i); card_png(png, title, num)
            else:
                dur = seg[1]
                png = os.path.join(TMP, "k%02d.png" % i); end_png(png)
            run(ff, ["-loop", "1", "-t", "%.2f" % dur, "-i", png, "-f", "lavfi", "-t", "%.2f" % dur, "-i", "anullsrc=r=48000:cl=stereo",
                     "-filter_complex", "[0:v]setsar=1[v]", "-map", "[v]", "-map", "1:a", "-t", "%.2f" % dur] + venc + aenc + [out])
            durs.append(dur)
            narr_at.append(None)
            se_at.append([(0.2, "cutin")] if seg[0] == "card" else [(0.5, "end")])
        parts.append(out)
        print("part", i, "%.1fs" % durs[-1])
    # 切り替え効果でつなぐ（映像は xfade、音は acrossfade）
    ins = []
    for p in parts: ins += ["-i", p]
    fc = []
    vprev, aprev, acc = "[0:v]", "[0:a]", durs[0]
    starts = [0.0]
    for k in range(1, len(parts)):
        tr = XF[(k - 1) % len(XF)]
        xd = XD
        if PLAN[k][0] in ("card", "end"): tr = "fadeblack" if PLAN[k][0] == "card" else "fade"; xd = 0.8
        elif PLAN[k - 1][0] == "card": tr = "circleopen"; xd = 0.8
        elif PLAN[k][0] == "slide" or PLAN[k - 1][0] == "slide": tr = "fade"; xd = 0.6
        elif PLAN[k][1] == PLAN[k - 1][1]: tr = "fade"; xd = 0.4  # 同じ素材の続きは、静かにつなぐ
        off = acc - xd
        fc.append("%s[%d:v]xfade=transition=%s:duration=%.2f:offset=%.3f[vx%d]" % (vprev, k, tr, xd, off, k))
        fc.append("%s[%d:a]acrossfade=d=%.2f[ax%d]" % (aprev, k, xd, k))
        vprev, aprev = "[vx%d]" % k, "[ax%d]" % k
        starts.append(off)
        acc = off + durs[k]
    # 効果音を、それぞれの時刻に置いて重ねる
    if SE_DIR and os.path.isdir(SE_DIR):
        files = {k: glob.glob(os.path.join(SE_DIR, v[0] + "*"))[0] for k, v in SE.items()}
        labels = []
        for k, ev in enumerate(se_at):
            for t, name in ev:
                if name not in SE: continue
                at = starts[k] + t
                if at < 0 or at > acc - 0.3: continue
                idx = len(ins) // 2
                ins += ["-i", files[name]]
                ms = int(at * 1000)
                fc.append("[%d:a]aresample=48000,aformat=channel_layouts=stereo,volume=%.2f,adelay=%d|%d[se%d]" % (idx, SE[name][1], ms, ms, idx))
                labels.append("[se%d]" % idx)
        if labels:
            fc.append("%s%samix=inputs=%d:normalize=0:duration=first[amain]" % (aprev, "".join(labels), len(labels) + 1))
            aprev = "[amain]"
        print("SE", len(labels))
    if BGM and os.path.exists(BGM):
        win = []
        for k, na in enumerate(narr_at):
            for a0, al in (na or []):
                win.append("between(t,%.2f,%.2f)" % (starts[k] + a0 - 0.25, starts[k] + a0 + al + 0.35))
        duck = "1-0.6*min(1,%s)" % ("+".join(win) if win else "0")
        bi = len(ins) // 2
        ins += ["-stream_loop", "-1", "-i", BGM]
        fc.append("[%d:a]atrim=0:%.2f,asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=0.30,volume='%s':eval=frame,afade=t=in:st=0:d=1.5,afade=t=out:st=%.2f:d=3.5[bgd]" % (bi, acc, duck, max(0, acc - 3.5)))
        fc.append("%s[bgd]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-16:TP=-1.5:LRA=11[af]" % aprev)
    else:
        print("BGM なしで作ります")
        fc.append("%sloudnorm=I=-16:TP=-1.5:LRA=11[af]" % aprev)
    run(ff, ins + ["-filter_complex", ";".join(fc), "-map", vprev, "-map", "[af]"] + venc + aenc + ["-movflags", "+faststart", OUT])
    for f in glob.glob(os.path.join(TMP, "*")): os.remove(f)
    os.rmdir(TMP)
    print("starts", " ".join("%d:%04.1f" % (s // 60, s % 60) for s in starts))
    print("PV:", OUT, "%.1fs" % acc, "%.1f MB" % (os.path.getsize(OUT) / 1e6))


main()
