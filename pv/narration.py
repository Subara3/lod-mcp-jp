# 紹介動画のナレーションを VOICEVOX（No.7 アナウンス）で作る
#   VOICEVOX を起動しておいてから  python pv/narration.py
#   → pv/narr/<記号>.wav。文を変えたら、もう一度動かす（変わったものだけ作りなおす）
# 字幕に出す文（左）と、読み上げる文（右。読みまちがえやすい語をかなにしたもの。None なら左と同じ）
import json, os, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "narr")
ENGINE = "http://127.0.0.1:50021"
SPEAKER = 30  # No.7（アナウンス）

LINES = {
    "op": ("lod-mcp-jp。日本のLinked Open Dataを、AIから検索できるようにするMCPサーバーです。",
           "ロッド・エムシーピー・ジェイピー。日本のリンクト・オープン・データを、エーアイから検索できるようにする、エムシーピーサーバーです。"),
    "a":  ("MCPサーバーを公開しています。このURLをClaudeやChatGPTに追加するだけで、誰でも無料で使えます。",
           "エムシーピーサーバーを公開しています。このユーアールエルを、クロードやチャットジーピーティーに追加するだけで、誰でも無料で使えます。"),
    "b":  ("教科書、学習指導要領、国立国会図書館、ジャパンサーチなど8つのデータから、AIが質問に合うものを選んで検索します。",
           "教科書、学習指導要領、国立国会図書館、ジャパンサーチなど、やっつのデータから、エーアイが質問に合うものを選んで検索します。"),
    "c":  ("審査用の窓口では、Claudeに質問できます。北斎の作品を使った授業の教材を探してみます。",
           "審査用の窓口では、クロードに質問できます。ほくさいの作品を使った、授業の教材を探してみます。"),
    "c2": ("AIはデータの構造を確かめてからSPARQLを書き、結果をたどって答えます。使ったツールとその結果も、順に表示されます。",
           "エーアイは、データの構造を確かめてからスパークルを書き、結果をたどって答えます。使ったツールとその結果も、順に表示されます。"),
    "c3": ("発問や学習指導要領の項目も、データから取り出しています。回答には、根拠にしたデータの名前とURIが付きます。",
           "発問や、学習指導要領の項目も、データから取り出しています。回答には、根拠にしたデータの名前と、ユーアールアイが付きます。"),
    "d":  ("同じ質問をこのサーバーなしで答えさせると、教科書の収録状況や典拠の関係で、データと食い違う回答がありました。",
           "同じ質問を、このサーバーなしで答えさせると、教科書の収録状況や、てんきょの関係で、データと食い違う回答がありました。"),
    "e":  ("キーワードで検索すると、どのデータで見つかったかと、データどうしのつながりを図で示します。", None),
    "f":  ("AIが使うのと同じ7つのツールを、ページの上で試すこともできます。",
           "エーアイが使うのと同じ、ななつのツールを、ページの上で試すこともできます。"),
    "g":  ("8つのデータのうち3つは、過去のLODチャレンジの受賞作品です。各データの応答は、10分ごとに確かめています。",
           "やっつのデータのうち、みっつは、過去のエルオーディーチャレンジの受賞作品です。各データの応答は、じっぷんごとに確かめています。"),
    "h":  ("MCPの公式レジストリとnpmにも登録しています。お使いのAIに追加して、試してみてください。",
           "エムシーピーの公式レジストリと、エヌピーエムにも登録しています。お使いのエーアイに追加して、試してみてください。"),
}


def post(url, data=None, ctype=None):
    req = urllib.request.Request(url, data=data or b"", method="POST")
    if ctype: req.add_header("Content-Type", ctype)
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def main():
    os.makedirs(OUT, exist_ok=True)
    for key, (cap, read) in LINES.items():
        text = read or cap
        stamp = os.path.join(OUT, key + ".txt")
        wav = os.path.join(OUT, key + ".wav")
        if os.path.exists(wav) and os.path.exists(stamp) and open(stamp, encoding="utf-8").read() == text:
            continue
        q = json.loads(post(ENGINE + "/audio_query?speaker=%d&text=%s" % (SPEAKER, urllib.parse.quote(text))))
        q["speedScale"] = 1.08
        q["postPhonemeLength"] = 0.2
        q["outputSamplingRate"] = 48000
        raw = post(ENGINE + "/synthesis?speaker=%d" % SPEAKER, json.dumps(q).encode("utf-8"), "application/json")
        open(wav, "wb").write(raw)
        open(stamp, "w", encoding="utf-8").write(text)
        print("made", key)
    # 字幕に出す文を、まとめて書いておく（edit.py が読む）
    json.dump({k: v[0] for k, v in LINES.items()}, open(os.path.join(OUT, "captions.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


main()
