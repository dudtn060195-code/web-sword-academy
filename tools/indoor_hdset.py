#!/usr/bin/env python3
"""2026-11-28 — 실내 고품질 그림(indoor/manifest.json)을 public/hdset.js에 합칩니다.

hd_build.py가 만든 기존 목록은 그대로 두고, 표시 주석 사이의 '실내' 묶음만
통째로 갈아 끼웁니다(여러 번 돌려도 결과가 같습니다).

  python3 tools/indoor_extract.py && python3 tools/indoor_build.py && python3 tools/indoor_hdset.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
HD = os.path.join(ROOT, "public", "hdset.js")
MAN = os.path.join(ROOT, "public", "assets", "tileset-hd", "indoor", "manifest.json")

BEGIN = "  /* ── 실내(건물 안) — tools/indoor_build.py가 만든 목록 ── */"
END = "  /* ── 실내 목록 끝 ── */"


def main():
    with open(MAN) as fp:
        man = json.load(fp)
    with open(HD) as fp:
        text = fp.read()

    if BEGIN in text:
        head = text[:text.index(BEGIN)]
        tail = text[text.index(END) + len(END):]
        text = head + tail

    lines = [BEGIN]
    for name, m in man.items():
        lines.append("  %s: { src: %s, w: %d, h: %d, ax: %s, label: %s }," % (
            json.dumps(name), json.dumps(m["src"]), m["w"], m["h"],
            json.dumps(m["ax"]), json.dumps(m["label"], ensure_ascii=False)))
    lines.append(END)
    block = "\n".join(lines)

    close = text.rindex("};")
    text = text[:close] + block + "\n" + text[close:]
    with open(HD, "w") as fp:
        fp.write(text)
    print("hdset.js ← 실내 그림 %d개" % len(man))


if __name__ == "__main__":
    main()
